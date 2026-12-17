// A session's question is never its state (D-47, 17 Dec: « ? » marks stayed stuck on sessions whose questions were long
// settled). When a turn ends on what looks like a question for the person, weevboss reads the conversation again (the
// brief, the exchange before, the last message, what the person told weevboss since), drops what is already answered
// or decided, offers and steps the agent owns, and keeps only what is truly open. Those few questions go to weevboss's
// thread and For you, one card each (server/blocking-asks.ts, server/foryou.ts); an answer goes back into the session.
//
// - Only a candidate is read: the last message's end asks something by the local detectors (shared/asks.ts, a real
//   « Needs you: » line in shared/run-line.ts), so a plain report never costs a call.
// - One read per message, kept on disk: a restart reads nothing again; the session's next message speaks for itself.
// - Read on the person's own connected AI, the light model weevils already uses for this (server/fast.ts haiku).
//   Unreachable or unreadable: nothing is shown (in doubt, no question), tried again later, a few times.
// - Only fresh questions are news: a message older than FRESH_MS when first seen is never read nor brought.
import fs from 'node:fs'
import path from 'node:path'
import type { SessionQuestion } from '../shared/api.ts'
import { ASK_MAX, asksUser, cleanAsk, clip } from '../shared/asks.ts'
import { openQuestion, realQuestion } from '../shared/run-line.ts'
import { haiku } from './fast.ts'
import { readerLang, tr, user, withLang } from './i18n.ts'
import M, { type QuestionsPrompt } from './i18n/session-questions.ts'

/** A message older than this when first met is history: never read, never brought. */
export const FRESH_MS = 24 * 3600_000
/** A read that failed (model unreachable, nothing readable) is tried again after this… */
export const RETRY_MS = 10 * 60_000
/** …this many times at most; then the message is left with no question. */
export const TRIES = 3
/** Reads at once, at most: the rest wait for the next look. */
export const PARALLEL = 2
/** Questions kept from one message. */
export const MAX_OPEN = 3
export const OPTIONS_MAX = 4
const OPTION_MAX = 60
/** Reads kept on disk (newest), and for how long. */
const KEEP = 400
const KEEP_MS = 7 * 86400_000

/** Does a session's last message look like it asks the person something? Cheap and local: only these are read. */
export function asksSomething(text: string): boolean {
  const ask = asksUser(text)
  if (ask && (ask.kind !== 'question' || realQuestion(ask.text))) return true
  return !!openQuestion(text)
}

/** One message of the conversation, as the reader sees it. */
export interface Said { role: 'user' | 'assistant' | 'orchestrator' | 'event'; text: string; at: number }

/** What a read is given. */
export interface ReadInput {
  session: string
  where: string
  brief: string
  /** The conversation up to and including the last message (events are left out here). */
  messages: Said[]
  /** The person's own words to weevboss after the last message. */
  since: string[]
}

export interface Read { question: string; options?: string[] }
export type Reader = (i: ReadInput) => Promise<Read[]>

/** The exchange before the last message: its last few turns, each cut short, labelled by who speaks. */
const BEFORE = 6
const TURN_MAX = 500
const LAST_MAX = 3000

/** The prompt for one read (exported for the test: what the reader sees). */
export function promptOf(i: ReadInput): string {
  const t = tr(M)
  const talk = i.messages.filter((m) => m.role !== 'event' && m.text.trim())
  const last = talk.at(-1)?.text ?? ''
  const who = (r: Said['role']) => (r === 'assistant' ? t.agent : r === 'orchestrator' ? t.boss : t.person)
  const before = talk.slice(-1 - BEFORE, -1).map((m) => `${who(m.role)}: ${clip(m.text.replace(/\s+/g, ' ').trim(), TURN_MAX)}`).join('\n')
  const p: QuestionsPrompt = {
    user: user(),
    session: i.session,
    where: i.where || '-',
    brief: clip(i.brief.replace(/\s+/g, ' ').trim(), 1200) || '-',
    before,
    last: last.length > LAST_MAX ? `…${last.slice(-LAST_MAX)}` : last,
    since: i.since.map((s) => `- ${clip(s.replace(/\s+/g, ' ').trim(), 300)}`).join('\n'),
  }
  return t.prompt(p)
}

/** The reader's answer, kept only as plain questions with at most a few short answers. Throws when unreadable. */
export function parseRead(out: string): Read[] {
  const j = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)) as { open?: unknown }
  if (!Array.isArray(j.open)) throw new Error('no open list') // i18n-ignore: a log line
  const reads: Read[] = []
  for (const q of j.open as { question?: unknown; options?: unknown }[]) {
    const text = typeof q?.question === 'string' ? clip(cleanAsk(q.question), ASK_MAX) : ''
    if (!text) continue
    const options = (Array.isArray(q.options) ? q.options : [])
      .filter((o): o is string => typeof o === 'string')
      .map((o) => clip(cleanAsk(o), OPTION_MAX))
      .filter(Boolean)
    const unique = [...new Set(options)].slice(0, OPTIONS_MAX)
    reads.push({ question: text, ...(unique.length >= 2 ? { options: unique } : {}) })
    if (reads.length >= MAX_OPEN) break
  }
  return reads
}

/** The default reader: one call to the light model, in the language the person reads weevils in. */
export const readWithModel: Reader = async (i) => {
  const l = readerLang()
  return parseRead(await haiku(withLang(l, () => promptOf(i)), 60_000))
}

interface Kept {
  /** `<session>:<message>`. */
  key: string
  readAt: number
  /** Read: what is still open (empty: nothing). Absent while unread. */
  open?: Read[]
  /** Failed reads so far, and when the last one failed. */
  failed?: number
  failedAt?: number
}

export class SessionQuestions {
  private kept = new Map<string, Kept>()
  private reading = new Set<string>()
  private saveTimer: ReturnType<typeof setTimeout> | null = null
  private file: string | null
  private read: Reader
  /** Something new to show: the snapshot is drawn again. */
  private changed: () => void

  constructor(file: string | null, read: Reader = readWithModel, changed: () => void = () => {}) {
    this.file = file
    this.read = read
    this.changed = changed
    if (!file) return
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8')) as { kept?: Kept[] }
      for (const k of saved.kept ?? []) if (k && typeof k.key === 'string') this.kept.set(k.key, k)
    } catch {
      /* first start */
    }
  }

  /**
   * The questions still open in this message of this session: read once (asked here the first time, answered by a
   * later look), then kept. Null while it is being read (or could not be): nothing to show yet.
   */
  open(session: string, message: string, at: number, input: () => ReadInput, now = Date.now()): SessionQuestion[] | null {
    const key = `${session}:${message}`
    const k = this.kept.get(key)
    if (k?.open) return k.open.map((r, n) => ({ key: `${key}:${n}`, text: r.question, ...(r.options ? { options: r.options } : {}) }))
    if (!k && now - at > FRESH_MS) return null
    if (k?.failed && (k.failed >= TRIES || now - (k.failedAt ?? 0) < RETRY_MS)) return null
    if (this.reading.has(key) || this.reading.size >= PARALLEL) return null
    this.start(key, input, now)
    return null
  }

  /** Read again (« reset »): its next look asks the reader once more. */
  forget(session: string, message: string) {
    if (this.kept.delete(`${session}:${message}`)) this.save()
  }

  private start(key: string, input: () => ReadInput, now: number) {
    this.reading.add(key)
    let i: ReadInput
    try {
      i = input()
    } catch {
      this.reading.delete(key)
      return
    }
    void this.read(i)
      .then((open) => this.kept.set(key, { key, readAt: Date.now(), open }))
      .catch((e) => {
        const was = this.kept.get(key)
        const failed = (was?.failed ?? 0) + 1
        console.error(`[questions] ${key.slice(0, 8)}: ${(e as Error).message.slice(0, 120)}`)
        // Too many tries: left with no question (in doubt, none), never read again.
        this.kept.set(key, failed >= TRIES ? { key, readAt: Date.now(), open: [], failed } : { key, readAt: was?.readAt ?? now, failed, failedAt: Date.now() })
      })
      .finally(() => {
        this.reading.delete(key)
        this.save()
        this.changed()
      })
  }

  private save() {
    if (!this.file || this.saveTimer) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.saveNow()
    }, 1000)
    this.saveTimer.unref?.()
  }

  /** Written at once (tests, shutdown). */
  saveNow(now = Date.now()) {
    if (!this.file) return
    const kept = [...this.kept.values()].filter((k) => now - k.readAt < KEEP_MS).sort((a, b) => a.readAt - b.readAt).slice(-KEEP)
    this.kept = new Map(kept.map((k) => [k.key, k]))
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      fs.writeFileSync(`${this.file}.tmp`, JSON.stringify({ kept }), { mode: 0o600 })
      fs.renameSync(`${this.file}.tmp`, this.file)
    } catch {
      /* disk full: kept in memory */
    }
  }
}
