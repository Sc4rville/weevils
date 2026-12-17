// Blocking questions in weevboss's thread (Scarville, 2026-12-01: « quand il y a des questions bloquantes obligatoires
// pour moi, il faut qu'elles arrivent sur le fil weevboss aussi, d'une manière friendly » · « comme ça je les rate pas,
// on dépend pas de la For you »).
//
// Whenever a session, an automation run or a For you decision waits on a question only the person can answer, weevils
// writes one plain line in weevboss's thread, in its name, and the phone gets it as a notification. No model decides:
// what counts as blocking is what the rest of the app already shows (a session in needs_user, the questions a finished
// turn left open once weevboss read its conversation, Session.openQuestions, an unanswered For you decision); core.ts
// gathers it.
// This file keeps the dedup ledger and writes the words:
//
// - never twice for the same question (by its key: the session's notice, its last activity, the decision's id), even
//   after a restart; a question gone before its line was written is never written;
// - several within a short time are one message; a lone one waits QUIET_MS for company, never more than MAX_WAIT_MS;
// - once answered or settled, its line says so in place (« answered ✓ ») and its answer links go;
// - an answer to tap, right in the line, when the question has clear choices (a dialog's options, a decision's
//   choices, a read question's answers): /#ans=… links the app turns into the same answer the session or For you
//   would send.
import fs from 'node:fs'
import path from 'node:path'
import { clip } from '../shared/asks.ts'
import { tr } from './i18n.ts'
import M from './i18n/blocking-asks.ts'

export interface Blocking {
  /** Stable per question: never written twice. */
  key: string
  kind: 'session' | 'decision' | 'page'
  /** The session's (or the run's) title; a decision's « from ». */
  title: string
  /** The question, one plain sentence. */
  question: string
  session?: string
  /** A proposal page (server/proposals.ts): its path; the choice is made there, never by a tap in the line. */
  path?: string
  /** A proposal page: how many options wait on it (its line says that, never the page's long why). */
  options?: number
  /** A For you decision: its post and its id. A session's read question: its card (its answers are that card's). */
  item?: string
  decision?: string
  /** One tap answers: a live dialog's options, a decision's choices (never a list to tick). */
  choices?: { id: string; label: string }[]
  /** A live question (needs_user): the session's own notification shares its tag. */
  live?: boolean
  /** When it was asked. */
  at: number
}

interface Pending extends Blocking { firstAt: number }
interface Posted { id: string; at: number; items: Blocking[]; settled: string[] }
interface State {
  initialized: boolean
  /** Keys already written (or found already open on the very first start): never written again. */
  seen: string[]
  pending: Pending[]
  posted: Posted[]
  /** A written question no longer open since then: settled once it stays away SETTLE_MS (a flicker is not an answer). */
  gone: Record<string, number>
}

/** A lone question waits this long for others to join it in one message. */
export const QUIET_MS = 45_000
/** …and never longer than this after the first one. */
export const MAX_WAIT_MS = 2 * 60_000
/** Away this long: answered. */
export const SETTLE_MS = 15_000
/** On the very first start, questions asked this recently are still news; older ones are the baseline. */
export const FIRST_START_MS = 30 * 60_000
/** At most this many questions in one message (the rest follow in the next). */
export const BATCH_MAX = 8
const DAY = 86400_000

export class BlockingAsks {
  private s: State = { initialized: false, seen: [], pending: [], posted: [], gone: {} }
  private file: string
  constructor(dir: string) {
    this.file = path.join(dir, 'blocking-asks.json')
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      if (saved && Array.isArray(saved.seen) && Array.isArray(saved.pending) && Array.isArray(saved.posted)) this.s = { ...this.s, ...saved, gone: saved.gone ?? {} }
    } catch {
      /* first start */
    }
  }
  private save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.s), { mode: 0o600 })
      fs.renameSync(`${this.file}.tmp`, this.file)
    } catch {
      /* disk full: kept in memory */
    }
  }
  get pending(): readonly Blocking[] { return this.s.pending }
  get posted(): readonly Posted[] { return this.s.posted }

  /**
   * The questions open right now. Returns the written lines whose questions were answered since: their text changes.
   */
  observe(open: readonly Blocking[], now = Date.now()): Posted[] {
    const before = JSON.stringify(this.s)
    const seen = new Set(this.s.seen)
    const byKey = new Map(open.map((b) => [b.key, b]))
    if (!this.s.initialized) {
      this.s.initialized = true
      for (const b of open) if (now - b.at >= FIRST_START_MS) seen.add(b.key)
    }
    // Waiting to be written: gone means answered before anyone had to hear of it; still open, its latest words.
    this.s.pending = this.s.pending.filter((p) => byKey.has(p.key)).map((p) => ({ ...byKey.get(p.key)!, firstAt: p.firstAt }))
    for (const b of open) if (!seen.has(b.key) && !this.s.pending.some((p) => p.key === b.key)) this.s.pending.push({ ...b, firstAt: now })
    // Written: away long enough, answered.
    const changed: Posted[] = []
    for (const p of this.s.posted) {
      let moved = false
      for (const b of p.items) {
        if (p.settled.includes(b.key)) continue
        if (byKey.has(b.key)) { delete this.s.gone[b.key]; continue }
        this.s.gone[b.key] ??= now
        if (now - this.s.gone[b.key] < SETTLE_MS) continue
        p.settled.push(b.key)
        delete this.s.gone[b.key]
        moved = true
      }
      if (moved) changed.push(p)
    }
    this.s.posted = this.s.posted.filter((p) => now - p.at < 3 * DAY)
    this.s.seen = [...seen].slice(-3000)
    if (JSON.stringify(this.s) !== before) this.save()
    return changed
  }

  /** What to write now, if anything: the waiting questions once they had time to gather. Nothing in Pause or Standby. */
  due(now = Date.now(), allowed = true): Blocking[] | null {
    if (!allowed || !this.s.pending.length) return null
    const times = this.s.pending.map((p) => p.firstAt)
    if (now - Math.max(...times) < QUIET_MS && now - Math.min(...times) < MAX_WAIT_MS) return null
    return this.s.pending.slice(0, BATCH_MAX).map(({ firstAt: _, ...b }) => b)
  }

  /** Written as message `id`: never again. */
  wrote(id: string, items: readonly Blocking[], now = Date.now()) {
    const keys = new Set(items.map((b) => b.key))
    this.s.pending = this.s.pending.filter((p) => !keys.has(p.key))
    this.s.seen = [...this.s.seen.filter((k) => !keys.has(k)), ...keys].slice(-3000)
    this.s.posted.push({ id, at: now, items: [...items], settled: [] })
    this.save()
  }
}

// ---------------------------------------------------------------- the words

/** A path segment of an answer link: nothing that would end a Markdown link. */
const seg = (x: string) => encodeURIComponent(x).replace(/[()']/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
/** Words inside a Markdown link label. */
const label = (x: string) => clip(x.replace(/[[\]\n]+/g, ' ').replace(/\s+/g, ' ').trim(), 60)

/** The link that answers: /#ans=s/<session>/<choice> (a dialog's option), /#ans=d/<post>/<decision>/<choice>, or
 *  /#ans=f/<post>/<action> (an answer of a read question's card, sent into its session). */
export function answerHref(b: Blocking, choice: string): string {
  if (b.kind === 'decision') return `/#ans=d/${seg(b.item!)}/${seg(b.decision!)}/${seg(choice)}`
  return b.item ? `/#ans=f/${seg(b.item)}/${seg(choice)}` : `/#ans=s/${seg(b.session!)}/${seg(choice)}`
}

function who(b: Blocking): string {
  const t = tr(M)
  const name = label(b.title) || t.session
  return b.session ? `[${name}](/#s=${b.session})` : `**${name}**`
}

/** One question: who waits, the question, then the answers to tap or where to answer. */
function line(b: Blocking, settled: boolean, alone: boolean): string {
  const t = tr(M)
  // A proposal page: its name is the link that opens it, its one line of why says what is to choose.
  if (b.kind === 'page') {
    const page = `[${label(b.title)}](${b.path})`
    if (settled) return alone ? `${t.pageSettled(page)}` : `${page} (${t.answered})`
    return alone ? t.page(page, b.options ?? 0) : `${page}: ${t.pageOptions(b.options ?? 0)}`
  }
  const q = clip(b.question.replace(/\s+/g, ' ').trim(), 300)
  const forYou = `[${t.forYou}](/#foryou)`
  if (settled) {
    if (alone) return `${t.settled(b.kind === 'decision' ? forYou : who(b))} ${q}`
    return `${b.kind === 'decision' ? forYou : who(b)}: ${q} (${t.answered})`
  }
  const head = b.kind === 'decision' ? t.choice(forYou, b.session ? who(b) : label(b.title)) : t.waits(who(b))
  // Nothing to tap: the session's link is where to answer (or a word to weevboss right here), no extra sentence.
  const answers = b.choices?.length ? b.choices.map((c) => `[${label(c.label)}](${answerHref(b, c.id)})`).join(' · ') : b.kind === 'decision' ? t.pickThere(forYou) : ''
  if (alone) return `${head} ${q} ${answers}`.trim()
  return `${b.kind === 'decision' ? forYou : who(b)}: ${q} ${answers}`.trim()
}

/** The whole message: one line for one question, a short list for several; the answered ones say so. */
export function blockingText(items: readonly Blocking[], settled: readonly string[] = []): string {
  const t = tr(M)
  const done = new Set(settled)
  if (items.length === 1) return line(items[0], done.has(items[0].key), true)
  const head = items.every((b) => done.has(b.key)) ? t.allSettled(items.length) : t.several(items.length)
  return [head, ...items.map((b) => `- ${line(b, done.has(b.key), false)}`)].join('\n')
}

/** The same words for a notification: no links, no Markdown. */
export function blockingPush(items: readonly Blocking[]): string {
  return blockingText(items).replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*|__/g, '').replace(/^- /gm, '').replace(/\s+/g, ' ').trim()
}
