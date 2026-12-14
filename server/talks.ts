// Talks (docs/talks.md, shared/talks.ts): the important conversations a person's team brings them in For you. The
// store (DATA_DIR/talks.json), the calm rules applied to what the scout finds (server/talks-scout.ts) or an agent
// brings (`weevils talk`), the thread that lives in the card (the person's lines, the team's answers written by the
// model while the app shows them, server/talk-model.ts and talk-stream.ts), the « mental age » each talk is told at,
// and the settle step that writes the outcome into the project's documentation (server/talk-outcomes.ts). Main
// machine only.

import crypto from 'node:crypto'
import fs from 'node:fs'
import type http from 'node:http'
import path from 'node:path'
import type { ForYouItem } from '../shared/foryou.ts'
import { ACTION_KINDS, AGE_DEFAULT, TALK_FADE_MS, TALKS_OPEN_MAX, clampAge, talkDraftKey, tellingDraftKey, type Talk, type TalkAct, type TalkCard, type TalkExits, type TalkHandled, type TalkKind, type TalkLine, type TalkOption, type TalkOutcome, type TalkTelling } from '../shared/talks.ts'
import { LANG_NAMES } from '../shared/i18n.ts'
import { similar, terms } from './boss-ledger.ts'
import { DATA_DIR } from './config.ts'
import { isLocal } from './http.ts'
import { jailedPeer } from './jail-peer.ts'
import { isLang } from '../shared/i18n.ts'
import { lang, readerLang, tr, withLang, type Lang } from './i18n.ts'
import M, { PROMPTS } from './i18n/talks.ts'
import { parseReply, parseTelling, spokenLine, tellingDraft, type Reply } from './talk-stream.ts'
import type { OutcomeWriter, PurposeSection } from './talk-outcomes.ts'
import type { TalkContext } from './talks-context.ts'
import { HISTORY_MS, admit, agreeRule, allowedSetting, candidates, forever, refusal, roleOf, type CalmState, type Candidate, type Facts, type Refusal } from './talks-scout.ts'

type Handler = (req: http.IncomingMessage, res: http.ServerResponse, url: URL, params: string[]) => Promise<void> | void
type Json = (res: http.ServerResponse, status: number, body: unknown) => void
type ReadBody = (req: http.IncomingMessage) => Promise<any>

const KINDS: readonly TalkKind[] = ['first', 'briefing', 'pattern', 'next', 'fork', 'pushback', 'plain', 'idea', 'milestone', 'worth', 'agree', 'news']
/** Kinds an agent may bring with `weevils talk` (the others come from the state only: they need its facts). */
export const AGENT_KINDS: readonly TalkKind[] = ['fork', 'pushback', 'plain', 'pattern', 'next', 'news']
/** A line of the thread: room for an answer told in depth (mental age 13 and 14: up to seven sentences). */
export const LINE_MAX = 1600
export const HEAD_MAX = 110
/** A telling's text, at most (the deepest level: seven to nine sentences). */
export const TELLING_MAX = 1800
/** Sentences an answer may have, by mental age: what the model is asked for (4, or 7 from age 13) and one of slack. */
export const answerMax = (age: number) => (age >= 13 ? 8 : 5)
/** The words being written reach the app at most this often. */
const DRAFT_MS = 150
/** A talk the person wrote in and then left this long is wrapped up by itself: nothing said is lost. */
export const SETTLE_IDLE_MS = 30 * 60_000
/** A wrap-up the model failed is tried again this much later, this many times at most. */
export const SETTLE_RETRY_MS = 10 * 60_000
export const SETTLE_TRIES = 3
/** What the person writes in a talk, at most: room for a long dictated line, kept with its line breaks. */
export const SAID_MAX = 6000
/** News nobody wrote in leaves this long after the person saw it: it said what it had to say. */
export const NEWS_SEEN_MS = 6 * 3_600_000
/** A telling the model failed is not asked of it again for this long (the card shows the plain headline meanwhile). */
export const TELLING_RETRY_MS = 60_000
/** Test talks open at once, at most (the oldest leaves). */
const TESTS_MAX = 3
const MAX_LINES = 80
const MAX_KEPT = 120
/** A round of the scout at most this often. */
export const SCOUT_MS = 30 * 60_000
/** The context a talk's model read is rebuilt after this. */
const CONTEXT_MS = 5 * 60_000
/** An open talk's subject is re-read against live state at most this often (« Fresh »: already in hand?). */
export const CHECK_MS = 5 * 60_000
/** A talk whose subject is in hand and was never opened leaves the stream this soon (it said so meanwhile). */
export const HANDLED_FADE_MS = 6 * 3_600_000
/** How long a talk an agent brings waits for that check before it comes anyway (the command's answer stays quick). */
const VET_MS = 25_000

interface Stored extends Omit<Talk, 'thinking' | 'writing' | 'age' | 'telling'> {
  key: string
  /** True facts the model may use. */
  facts: string[]
  /** What the team would say first (the scout's opening, an agent's --line): the model reads it before the thread and
   *  a telling is written from it. Never shown as lines: the card's announcement says it. */
  opening?: string[]
  /** The talk told at each mental age asked so far (the key is the age). */
  tellings?: Record<string, TalkTelling>
  /** Wrap-ups by itself that the model failed: how many, and when the last one was. */
  settleTries?: { n: number; at: number }
  /** When the person first saw the card (POST …/open). */
  seenAt?: number
  /** Who brought it: 'scout' or the agent's name. */
  by: string
  /** The last line (a talk left mid-way also fades). */
  lastAt: number
  lang: Lang
  asks?: string[]
  propose?: boolean
  meta?: Record<string, string>
  /** The project's name when it was made (the model's prompt, the recap's places). */
  projectName?: string
  /** The ways out offered under the team's last line. */
  exits?: TalkExits
  /** The last « already in hand? » read: when, and on what (a talk is re-read only when its context changed). */
  checked?: { at: number; sig: string }
}

interface State {
  talks: Stored[]
  history: CalmState['history']
  /** What the scout saw over time: when the main AI ran out (episode starts), when a computer worked while a server idled. */
  obs: { outs: number[]; machines: number[]; outOn?: boolean }
  next: number
  /** The person's mental age (shared/talks.ts): how every talk is told. Absent: never set (AGE_DEFAULT). */
  age?: number
}

/** What is asked of the model that writes (server/talk-model.ts). */
export interface WriteAsk {
  /** answer: the team's line in a thread · propose: a next step's first line · telling: a talk told at an age. */
  kind: 'answer' | 'propose' | 'telling'
  /** The talk whose process started ahead may write this (its next answer, or its telling when the dial moved). */
  warm?: string
  /** All the words so far, each time some come. */
  onWords?: (all: string) => void
}

export interface TalksDeps {
  file?: string
  now?: () => number
  /** The scout's input, read from the live server (server/talks-facts.ts). */
  facts?: () => Promise<Facts>
  /** A considered, structured read from the AI the person runs (fast.ts smart: Claude or Codex): a briefing's
   *  position, « already in hand? », what a wrap-up keeps. */
  model?: (prompt: string, schema?: object) => Promise<string>
  /** The words the person reads, written by a strong, fast model and handed over while they are written
   *  (server/talk-model.ts): the team's answers and the tellings. */
  write?: (prompt: string, o: WriteAsk) => Promise<string>
  /** The person put the caret in a talk's field: its answer may be started ahead (server/talk-model.ts warm). */
  warm?: (id: string) => void
  /** The words being written under a draft key (talk:<id>, telling:<id>), each time they grow (undefined: done), for
   *  the live stream. */
  drafted?: (key: string, text: string | undefined) => void
  /** Closer material for a telling in depth (server/talk-material.ts): the commit a fact names, a request's words. */
  material?: (t: { projectId?: string; text: string; asks?: string[]; deep?: boolean }) => Promise<string> | string
  writer?: OutcomeWriter
  /** A short excerpt of the project's PURPOSE and STATUS documents, for the model. */
  docs?: (projectId: string) => string
  /** Applies a whitelisted setting (talks-scout.ts AGREE_SETTINGS). */
  applySetting?: (key: string, value: string) => boolean
  projectName?: (id: string) => string | undefined
  /** The person said « do it now » about one of their own requests: weevboss takes it. */
  doNow?: (askId: string) => void | Promise<void>
  /** What the model knows beyond the talk's facts (server/talks-context.ts): docs, memory, requests, sessions. */
  context?: (t: { projectId?: string; topic: string; heard?: string }) => TalkContext
  /** Hands an action (or the talk) to weevboss as the person's message: it lands in the request ledger (core sendMain). */
  act?: (said: string, brief: string) => Promise<unknown>
  onChange?: () => void
}

const clip = (s: string, k: number) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > k ? `${t.slice(0, k - 1).trimEnd()}…` : t }
/** What the person wrote, kept as they wrote it: its line breaks stay (one blank line at most between two), runs of
 *  spaces become one, and a text past `k` characters is cut there. */
export function ownWords(s: unknown, k = SAID_MAX): string {
  const t = String(s ?? '').replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  return t.length > k ? `${t.slice(0, k - 1).trimEnd()}…` : t
}
const stem = (w: string) => (w.length > 4 ? w.replace(/(?:ing|ed|es|s|e)$/, '') : w)
/** A mental age as a number, or null when what was sent is not one (nothing, null, a word, NaN). */
const numberOf = (raw: unknown): number | null => {
  const v = typeof raw === 'string' && raw.trim() ? Number(raw) : raw
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/** Words that only acknowledge (« nice, thanks », « ok », « top, merci »): nothing asked, nothing to act on. */
const ACK = /^(?:(?:ok(?:ay)?|k|thanks?(?: you)?(?: (?:a lot|so much|very much|team|all))?|thx|ty|nice(?: (?:one|work|job))?|great(?: (?:news|work|job))?|good(?: (?:news|work|job|to know))?|cool|perfect|awesome|super|top|excellent|wonderful|lovely|amazing|brilliant|fantastic|bravo|well done|love it|got it|noted|yay|merci(?: (?:beaucoup|bien|à tous|l['’]équipe))?|parfait|génial|bien(?: (?:joué|vu|reçu|noté))?|très bien|bonne nouvelle|beau travail|bon travail|nickel|impeccable|chouette|noté|vu|reçu|d['’]accord|ça marche|c['’]est (?:top|super|génial|parfait|noté|bien|cool))(?: |$))+$/u // i18n-ignore : detection vocabulary
export function acknowledges(said: string): boolean {
  if (said.includes('?')) return false
  const w = said.toLowerCase().replace(/[^\p{L}\p{N}'’\s]/gu, ' ').replace(/\s+/g, ' ').trim()
  return !!w && w.split(' ').length <= 6 && ACK.test(w)
}

/** The share of a claim's words found in what the person said: what may be written in their name. */
export function groundedIn(claim: string, said: string): number {
  const c = [...new Set(terms(claim).map(stem))]
  if (!c.length) return 0
  const s = new Set(terms(said).map(stem))
  // « We should not ship it » never grounds « Ship it » (terms() drops the negations as stop words): the sentence of
  // what was said that matches the claim best must say no exactly when the claim does.
  const hits = (x: string) => { const w = new Set(terms(x).map(stem)); return c.filter((k) => w.has(k)).length }
  const best = said.split(/[.!?;\n]+/).reduce((top, x) => (hits(x) > hits(top) ? x : top), '')
  if (best && negated(claim) !== negated(best)) return 0
  return c.filter((w) => s.has(w)).length / c.length
}
/** A sentence that says no: not, never, no, don't… (and the French ne… pas, jamais, aucun). */
const NEGATION = /(?<!\p{L})(?:not|no|never|none|nothing|pas|jamais|aucun\p{L}*|rien)(?!\p{L})|n['’]t(?!\p{L})/iu // i18n-ignore : detection vocabulary
const negated = (s: string) => NEGATION.test(s)
export const GROUNDED = 0.5
/** Words that answer a question, not a deferral: four words or more, and not « I don't know » / « later ». */
export const substantive = (s: string) => s.trim().split(/\s+/).length >= 4 && !/^\W*(?:i\s+don['’]?t\s+know|not\s+sure|later|ask\s+me\s+later|je\s+(?:ne\s+)?sais\s+pas|plus\s+tard|aucune\s+idée)\b/i.test(s) // i18n-ignore : detection vocabulary

export class Talks {
  private s: State
  private file: string
  private d: TalksDeps
  private thinking = new Set<string>()
  /** The words being written, per draft key (memory only: a restart loses the answer anyway). */
  private drafts = new Map<string, string>()
  /** Draft keys whose words grew since the last tick. */
  private grown = new Set<string>()
  private draftTimer: NodeJS.Timeout | null = null
  /** Tellings being written, per « talk:age » (a second call waits for the same one). */
  private tellingRuns = new Map<string, Promise<TalkTelling>>()
  /** The age whose telling streams under each talk's draft key (the last one asked). */
  private tellingShown = new Map<string, number>()
  /** The words so far of each telling being written, per « talk:age »: what the key takes when that age is asked again. */
  private tellingWords = new Map<string, string>()
  /** Tellings the model failed, per « talk:age », and when: not asked of it again at once. */
  private tellingFails = new Map<string, number>()
  /** The closer material of each talk (server/talk-material.ts), kept a few minutes: a telling in depth and the answers
   *  under it read the same one. */
  private materials = new Map<string, { at: number; text: Promise<string> }>()
  /** Talks being wrapped up right now. */
  private settling = new Set<string>()
  private chain = new Map<string, Promise<unknown>>()
  private lastScout = 0
  /** The context each talk's model read, kept a few minutes (built from live state, never a transcript). */
  private contexts = new Map<string, { at: number; c: TalkContext }>()
  /** The scout's first round since weevils started fills the stream up to the cap (calm-rules). */
  private filled = false
  /** Talks being re-read against live state right now (a second call waits for the same read). */
  private checking = new Map<string, Promise<void>>()
  /** The round that wraps up by itself the talks the person left, while it runs, and the talks it holds. */
  private leftRun: Promise<void> | null = null
  private leftIds = new Set<string>()
  /** Talks that round itself marked as being wrapped up (a mark a fast exit set meanwhile is never its to remove). */
  private leftMarks = new Set<string>()

  constructor(deps: TalksDeps = {}) {
    this.d = deps
    this.file = deps.file ?? path.join(DATA_DIR, 'talks.json')
    this.s = { talks: [], history: [], obs: { outs: [], machines: [] }, next: 1 }
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Partial<State>
      this.s = { talks: Array.isArray(raw.talks) ? raw.talks : [], history: Array.isArray(raw.history) ? raw.history : [], obs: { outs: [], machines: [], ...(raw.obs ?? {}) }, next: Number(raw.next) || 1, ...(raw.age !== undefined ? { age: clampAge(raw.age) } : {}) }
      // Kept from when a talk had a room: its opening lines were the first lines of its thread. The card's
      // announcement says them now; they stay as what the model reads first.
      for (const t of this.s.talks) {
        if (t.opening || !Array.isArray(t.lines)) continue
        const first = t.lines.filter((l) => l.id.startsWith(`${t.id}-o`))
        t.opening = first.map((l) => l.text)
        t.lines = t.lines.filter((l) => !first.includes(l))
      }
    } catch { /* a first start */ }
  }

  private now() { return this.d.now?.() ?? Date.now() }

  private save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 })
      const tmp = `${this.file}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(this.s), { mode: 0o600 })
      fs.renameSync(tmp, this.file)
    } catch (e) { console.error('[talks] save', (e as Error).message) }
  }
  private changed() {
    this.save()
    this.d.onChange?.()
  }

  private get(id: string): Stored | undefined { return this.s.talks.find((t) => t.id === id) }

  // ---------------------------------------------------------------- calm

  /** Unopened talks fade after a few days, a talk left mid-way too: nothing piles up. True when one did. */
  fade(now = this.now()): boolean {
    let any = false
    for (const t of this.s.talks) {
      if (t.state !== 'open') continue
      // An automation's failures are never a talk anymore (weevils retries them itself): one raised before, gone.
      if (t.key.startsWith('pattern:auto:')) { t.state = 'faded'; any = true; continue }
      // What the person wrote is never dropped unread: a talk left mid-way waits for its wrap-up by itself (settleLeft,
      // which gives up after a few failed reads), however long weevils was not running.
      if ((!t.opened && now > t.fadesAt) || (t.opened && now - t.lastAt > TALK_FADE_MS && !this.wrapDue(t))) { t.state = 'faded'; any = true }
    }
    const keep = this.s.history.filter((h) => forever(h.key) || now - h.at <= HISTORY_MS)
    if (keep.length !== this.s.history.length) { this.s.history = keep; any = true }
    if (this.s.talks.length > MAX_KEPT) { this.s.talks = this.s.talks.filter((t) => t.state === 'open').concat(this.s.talks.filter((t) => t.state !== 'open').slice(-(MAX_KEPT - TALKS_OPEN_MAX))); any = true }
    if (any) this.save()
    return any
  }

  /** The person wrote in it and its wrap-up by itself was not tried to the end yet. */
  private wrapDue(t: Stored): boolean {
    return t.lines.some((l) => l.who === 'you') && (t.settleTries?.n ?? 0) < SETTLE_TRIES
  }

  private calm(projects: CalmState['projects']): CalmState {
    return { now: this.now(), open: this.open().map((t) => ({ kind: t.kind, projectId: t.projectId })), history: this.s.history, projects }
  }

  /** The open talks the calm rules count: at most three, newest first (a test talk is never one of them). */
  open(): Stored[] {
    return this.s.talks.filter((t) => t.state === 'open' && !t.test).sort((a, b) => b.at - a.at).slice(0, TALKS_OPEN_MAX)
  }
  /** Everything the stream shows: the open talks, and the test talks. */
  shown(): Stored[] {
    return [...this.open(), ...this.s.talks.filter((t) => t.state === 'open' && t.test)].sort((a, b) => b.at - a.at)
  }

  // ---------------------------------------------------------------- mental age

  /** The person's mental age: how every talk is told. */
  age(): number { return this.s.age ?? AGE_DEFAULT }
  /** Throws when what was sent is not a number (a field read before it had a value): the setting is never moved by
   *  an empty or a broken request. */
  setAge(raw: unknown): { age: number } {
    const n = numberOf(raw)
    if (n === null) throw new Error(tr(M).badAge)
    const age = clampAge(n)
    if (age !== this.age() || this.s.age === undefined) {
      this.s.age = age
      this.changed()
    }
    return { age }
  }

  /**
   * The talk told at a mental age (the person's own when none is given): the one kept, or written now by the model,
   * its words streaming under the talk's telling key, then kept for good. One write at a time per talk and age: a
   * second call waits for the same one. Written in the talk's own language. The age asked last is the one the card
   * shows: the talk's telling key carries its words and no other's. A write the model failed is not tried again for a
   * minute, and the reason stays in the server's log: the caller gets a plain sentence.
   */
  telling(id: string, age?: unknown): Promise<TalkTelling> {
    const t = this.get(id)
    if (!t || t.state === 'faded') return Promise.reject(new Error(tr(M).notFound))
    const a = clampAge(numberOf(age) ?? this.age())
    const key = tellingDraftKey(id)
    const kept = t.tellings?.[a]
    if (kept) {
      // The card is back at an age already told: one still being written for another age goes on in silence.
      if (this.tellingShown.delete(id)) this.landed(key)
      return Promise.resolve(kept)
    }
    if (!this.d.write) return Promise.reject(new Error(tr(M).noModel))
    const k = `${id}:${a}`
    let run = this.tellingRuns.get(k)
    if (run) {
      // Asked again while it is written (the dial came back to it): its words so far take the key back.
      if (this.tellingShown.get(id) !== a) { this.tellingShown.set(id, a); this.redraft(key, this.tellingWords.get(k) ?? '') }
    } else {
      const failed = this.tellingFails.get(k)
      if (failed !== undefined && this.now() - failed < TELLING_RETRY_MS) return Promise.reject(new Error(tr(M).noModel))
      run = this.tell(t, a).finally(() => { this.tellingRuns.delete(k); this.tellingWords.delete(k) })
      this.tellingRuns.set(k, run)
    }
    return run.catch(() => { throw new Error(tr(M).noModel) })
  }

  /** The closer material a talk told in depth is written from (and its answers read): the commit a fact names, the own
   *  words of its requests. '' when there is none at hand. */
  private material(t: Stored, age: number): Promise<string> {
    // All the way down (13, 14) the change itself is read too (talk-material.ts `deep`).
    const deep = age >= 13
    const key = `${t.id}${deep ? ':deep' : ''}`
    const hit = this.materials.get(key)
    if (hit && this.now() - hit.at < CONTEXT_MS) return hit.text
    const topic = { projectId: t.projectId, text: [t.headline, t.dek ?? '', ...t.facts].join('\n'), ...(t.asks?.length ? { asks: t.asks } : {}), ...(deep ? { deep } : {}) }
    const text = Promise.resolve().then(() => this.d.material?.(topic) ?? '').catch(() => '')
    if (this.materials.size > MAX_KEPT) this.materials.clear()
    this.materials.set(key, { at: this.now(), text })
    return text
  }

  /** What the model is told a talk is: its kind, except a next step an agent brings, which is a proposal to state (the
   *  scout's own « X is done. What's next? » says what was finished, its proposal comes apart, under it). */
  private kindFor(t: Stored): string { return t.kind === 'next' && t.by !== 'scout' ? 'proposal' : t.kind }

  private async tell(t: Stored, age: number): Promise<TalkTelling> {
    const key = tellingDraftKey(t.id)
    const k = `${t.id}:${age}`
    // One draft per talk: the age asked last is the one the card shows being written (an earlier one, still being
    // written, finishes in silence and is kept).
    if (this.tellingShown.has(t.id)) this.redraft(key, '')
    this.tellingShown.set(t.id, age)
    // Over: words that still come (a process cut at its time limit) are nobody's.
    let over = false
    const mine = () => !over && this.tellingShown.get(t.id) === age
    try {
      const m = withLang(t.lang, () => tr(M))
      // More real material from age 10, when it is at hand; never needed below.
      const material = age >= 10 ? await this.material(t, age) : ''
      const prompt = PROMPTS.telling({
        age, kind: this.kindFor(t), role: t.role, headline: t.headline, dek: t.dek ?? '', opening: (t.opening ?? []).join('\n'),
        options: (t.options ?? []).map((o) => (o.detail ? `${o.label} (${o.detail})` : o.label)).join(' / '), against: t.against ?? '', quote: t.quote?.text ?? '',
        action: t.exits?.action ?? '', handled: t.handled?.line ?? '', facts: t.facts.map((f) => `- ${f}`).join('\n'), context: this.context(t).text, material,
        lang: LANG_NAMES[t.lang] ?? t.lang, you: m.modelYou,
      })
      const raw = await withLang(t.lang, () => this.d.write!(prompt, { kind: 'telling', warm: t.id, onWords: (all) => {
        if (over) return
        const words = tellingDraft(all, { limit: TELLING_MAX, final: false })
        this.tellingWords.set(k, words)
        if (mine()) this.grow(key, words)
      } }))
      const telling: TalkTelling = { age, ...parseTelling(raw, { limit: TELLING_MAX, headMax: HEAD_MAX }) }
      ;(t.tellings ??= {})[age] = telling
      this.tellingFails.delete(k)
      if (mine()) { this.tellingShown.delete(t.id); this.landed(key) }
      over = true
      // The card carries it when it is the age the person reads at.
      if (age === this.age() && t.state === 'open') this.changed()
      else this.save()
      return telling
    } catch (e) {
      if (mine()) { this.tellingShown.delete(t.id); this.landed(key) }
      over = true
      this.tellingFails.set(k, this.now())
      console.error('[talks] telling', (e as Error).message)
      throw e
    }
  }

  /** What the scout saw, recorded here so the record outlives a restart. */
  observe(o: { engineOut?: boolean; imbalance?: boolean }, now = this.now()) {
    let any = false
    if (o.engineOut !== undefined) {
      if (o.engineOut && !this.s.obs.outOn) { this.s.obs.outs = [...this.s.obs.outs, now].slice(-20); any = true }
      if (!!o.engineOut !== !!this.s.obs.outOn) { this.s.obs.outOn = o.engineOut; any = true }
    }
    if (o.imbalance) { this.s.obs.machines = [...this.s.obs.machines, now].slice(-40); any = true }
    if (any) this.save()
  }
  observed(): { outs: number[]; machines: number[] } { return { outs: [...this.s.obs.outs], machines: [...this.s.obs.machines] } }

  /** First talks already answered or raised: the person is not new anymore. */
  firstRaised(): boolean { return this.s.history.some((h) => h.key.startsWith('first:')) }

  // ---------------------------------------------------------------- making a talk

  /** order: its place in the round (talks made together keep the order they were found in: the newest leads). */
  private create(c: Candidate, by: string, order = 0, test = false): Stored {
    const now = this.now() - order
    const id = `t${this.s.next++}${crypto.randomBytes(2).toString('hex')}`
    const role = c.role
    const opening = c.opening.split('\n').map((x) => clip(x, 600)).filter(Boolean)
    const t: Stored = {
      id, kind: c.kind, role, headline: clip(c.headline, HEAD_MAX), ...(c.dek ? { dek: clip(c.dek, 200) } : {}), ...(c.projectId ? { projectId: c.projectId } : {}),
      ...(c.figure ? { figure: c.figure } : {}), ...(c.quote ? { quote: c.quote } : {}), ...(c.options?.length ? { options: c.options } : {}),
      ...(c.figures?.length ? { figures: c.figures } : {}), ...(c.picture ? { picture: c.picture } : {}), ...(c.mediaId ? { mediaId: c.mediaId } : {}),
      ...(c.against ? { against: c.against } : {}), ...(c.action ? { exits: { action: c.action } } : {}),
      ...(test ? { test: true } : {}),
      at: now, fadesAt: now + TALK_FADE_MS, state: 'open', lines: [], opening, key: c.key, facts: c.facts.slice(0, 20), by, lastAt: now, lang: lang(),
      ...(c.asks?.length ? { asks: c.asks } : {}), ...(c.propose ? { propose: true } : {}), ...(c.meta ? { meta: c.meta } : {}),
      ...(c.projectId && this.d.projectName?.(c.projectId) ? { projectName: this.d.projectName(c.projectId) } : {}),
    }
    this.s.talks.push(t)
    // A test talk is never counted: the calm rules do not know it came.
    if (!test) this.s.history.push({ key: c.key, at: now, kind: c.kind, ...(c.projectId ? { projectId: c.projectId } : {}), by })
    // Told at the person's mental age as soon as it is raised, in the background: the card shows its plain headline
    // meanwhile.
    if (this.d.write) void this.telling(id).catch(() => undefined)
    return t
  }

  /** One round: what the state says is worth a talk, through the calm rules. Returns the talks made. */
  async scout(force = false): Promise<Stored[]> {
    const now = this.now()
    if (!force && now - this.lastScout < SCOUT_MS) return []
    this.lastScout = now
    if (!this.d.facts) return []
    const faded = this.fade(now)
    const facts = await this.d.facts()
    if (this.firstRaised()) facts.noGoals = false
    // Written in the language the person reads weevils in (their app's), not the installation's.
    const fill = !this.filled
    this.filled = true
    const made = await withLang(readerLang(), async () => {
      const picked = admit(candidates(facts, lang()), this.calm(facts.projects), { fill })
      const out: Stored[] = []
      for (const [i, c] of picked.entries()) {
        const ready = c.write ? await this.writePosition(c) : c
        if (ready) out.push(this.create(ready, 'scout', i))
      }
      return out
    })
    if (made.length || faded) this.changed()
    return made
  }

  /** `weevils talk`: an agent brings a topic. The calm rules refuse politely (the message is the command's answer). */
  post(raw: any, by = 'weevboss', projects: CalmState['projects'] = []): Stored {
    const t = tr(M)
    const kind: TalkKind = AGENT_KINDS.includes(raw?.kind) ? raw.kind : 'fork'
    const test = raw?.test === true
    // Every kind shows its own headline, a « we need to talk » too: the card is the talk, nowhere to keep a topic for.
    const headline = clip(String(raw?.headline ?? ''), HEAD_MAX)
    if (!headline) throw new Error(t.refusedEmpty)
    const options: TalkOption[] = (Array.isArray(raw?.options) ? raw.options : []).slice(0, 3).map((o: any, i: number) => {
      const label = clip(typeof o === 'string' ? o : String(o?.label ?? ''), 80)
      // An option an agent brings never changes a setting: only weevils' own « let's agree » talks do (their label
      // and their setting are written together, from talks-scout.ts AGREE_SETTINGS).
      if (o && typeof o === 'object' && o.setting) throw new Error(t.refusedSetting(String(o.setting.key ?? '')))
      return { id: `o${i + 1}`, label, ...(o?.detail ? { detail: clip(String(o.detail), 120) } : {}) }
    }).filter((o: TalkOption) => o.label)
    const facts: string[] = (Array.isArray(raw?.facts) ? raw.facts : []).map((f: unknown) => clip(String(f), 300)).filter(Boolean).slice(0, 12)
    // News is something that happened: it comes with what shows it.
    if (kind === 'news' && !facts.length) throw new Error(t.refusedNewsFact)
    const said: string[] = (Array.isArray(raw?.lines) ? raw.lines : []).map((f: unknown) => clip(String(f), 600)).filter(Boolean).slice(0, 4)
    const dek = raw?.dek ? clip(String(raw.dek), 200) : undefined
    // A pushback names what it pushes back on (« You said the Mac install is ready. »), or states no stance at all.
    const against = kind === 'pushback' && raw?.against ? plainLine(clip(String(raw.against), 140)) : undefined
    // No generic opener (« What do you think? »): the headline and its dek say it; the options are the ways forward.
    // What an agent adds with --line is what the team would say first: the model reads it, a telling is written from it.
    const opening = said.join('\n')
    const projectId = typeof raw?.project === 'string' && raw.project.trim() ? raw.project.trim() : undefined
    const c: Candidate = {
      key: `${kind}:${crypto.createHash('sha256').update(`${headline}|${projectId ?? ''}|${raw?.headline ?? ''}`).digest('hex').slice(0, 10)}`,
      kind, role: roleOf(kind, raw?.role), headline, ...(dek ? { dek } : {}), ...(projectId ? { projectId } : {}), ...(options.length ? { options } : {}),
      ...(against ? { against } : {}),
      opening, facts,
    }
    this.fade()
    if (test) {
      // To try the feature on a real install: no calm rule, no history, no place taken from a real talk. A few at most.
      const tests = this.s.talks.filter((x) => x.state === 'open' && x.test).sort((x, y) => x.at - y.at)
      for (const old of tests.slice(0, Math.max(0, tests.length - TESTS_MAX + 1))) old.state = 'faded'
      const made = this.create(c, by, 0, true)
      this.changed()
      return made
    }
    // The same topic, reworded or brought by another agent: already open, or raised in the last 60 days.
    const topic = `${raw?.headline ?? ''} ${dek ?? ''}`
    // A test talk is never counted: trying the feature never keeps the real talk on that topic away.
    if (this.s.talks.some((x) => !x.test && x.at > this.now() - HISTORY_MS && sameTopic(`${x.headline} ${x.dek ?? ''}`, topic))) throw new Error(t.refusedSeen)
    // The one-a-day gap is the scout's: a topic an agent grounds in facts may come at once (still capped).
    let why = refusal(c, this.calm(projects), { gap: !facts.length })
    // A full stream: a topic an agent grounds in facts takes the place of the oldest talk that can step aside: one of
    // the scout's not opened yet (never a new user's first questions), which may come back another day, or news nobody
    // wrote in (it asked nothing and said what it had to say; it does not come back). Never another agent's question.
    const aside = why === 'open' && facts.length ? this.open().filter((x) => !x.opened && (x.kind === 'news' || (x.by === 'scout' && x.kind !== 'first'))).sort((x, y) => x.at - y.at)[0] : undefined
    if (aside) {
      aside.state = 'faded'
      why = refusal(c, this.calm(projects), { gap: false })
      if (why) aside.state = 'open'
      else if (aside.by === 'scout') this.s.history = this.s.history.filter((h) => !(h.key === aside.key && h.at === aside.at))
    }
    if (why) throw new Error(refusalText(why))
    const made = this.create(c, by)
    this.changed()
    return made
  }

  /** `weevils talk` through the route: the topic is first re-read against live state. A subject someone is already on
   *  (a session working on it, a request moving) or that is already done is not raised: the answer says who has it.
   *  News is never read that way: it tells what was done, so « already done » is the news itself, not a reason to
   *  keep it back. */
  async bring(raw: any, by = 'weevboss', projects: CalmState['projects'] = []): Promise<Stored> {
    const facts: string[] = (Array.isArray(raw?.facts) ? raw.facts : []).map((f: unknown) => String(f)).filter(Boolean)
    const probe = { headline: clip(String(raw?.headline ?? ''), HEAD_MAX), dek: raw?.dek ? String(raw.dek) : undefined, facts, projectId: typeof raw?.project === 'string' && raw.project.trim() ? raw.project.trim() : undefined }
    // A test talk skips the fresh check like every calm rule.
    if (probe.headline && raw?.test !== true && raw?.kind !== 'news') {
      const timeout = new Promise<null>((ok) => { const k = setTimeout(() => ok(null), VET_MS); k.unref?.() })
      const h = await Promise.race([this.inHand(probe, this.buildContext(probe)), timeout]).catch(() => null)
      if (h) throw new Error(tr(M).refusedHandled(h.line, h.session?.name))
    }
    return this.post(raw, by, projects)
  }

  /** The topic the context and the « in hand » read look for. */
  private topicOf(t: { headline: string; dek?: string; facts: string[] }) { return `${t.headline} ${t.dek ?? ''} ${t.facts.slice(0, 3).join(' ')}` }

  private buildContext(t: { headline: string; dek?: string; facts: string[]; projectId?: string }, heard = ''): TalkContext {
    let c: TalkContext = { text: t.projectId ? this.d.docs?.(t.projectId) ?? '' : '', sessions: [], live: false }
    try { if (this.d.context) c = this.d.context({ projectId: t.projectId, topic: this.topicOf(t), ...(heard ? { heard } : {}) }) } catch (e) { console.error('[talks] context', (e as Error).message) }
    return c
  }

  /** A briefing written like a CEO who did the homework, from live state (goals and their open requests, the requests
   *  moving, the sessions at work, the project's docs): one headline that is the position, two or three checked facts,
   *  a recommendation with its trade-off, one closed question. null when no real position can be backed by facts (no
   *  card then), or when an answer breaks the bar (a placeholder, a cut sentence, the person in the third person). */
  async writePosition(c: Candidate): Promise<Candidate | null> {
    if (!this.d.model) return null
    const m = tr(M)
    const ctx = this.buildContext({ headline: c.headline, facts: c.facts, projectId: c.projectId })
    // Two tries: an answer that breaks the bar (an estimate, a placeholder, a cut sentence) is asked once more, then
    // there is no card.
    let r: Position | null = null
    for (let k = 0; k < 2 && !r; k++) {
      try {
        const got = parsePosition(await this.d.model(m.positionPrompt({ facts: c.facts.join('\n'), context: ctx.text, lang: LANG_NAMES[lang()] ?? lang() }), POSITION_SCHEMA))
        if (!got.position) return null
        if (positionOk(got)) r = got
      } catch (e) {
        console.error('[talks] position', (e as Error).message)
        return null
      }
    }
    if (!r) return null
    const facts = r.facts.slice(0, 3)
    return {
      ...c, headline: r.headline, dek: r.recommendation, write: undefined,
      opening: [...facts, r.recommendation, r.question].join('\n'),
      facts: [...c.facts, ...facts],
      ...(r.action ? { action: r.action } : {}),
      ...(r.options.length === 2 ? { options: r.options.map((label, k) => ({ id: `o${k + 1}`, label })) } : {}),
    }
  }

  /** Is this subject already in hand (someone on it now, or already done)? Read by the model from live state, only when
   *  something moves on the project. null: not in hand, or no way to tell. */
  private async inHand(t: { headline: string; dek?: string; facts: string[] }, c: TalkContext, l: Lang = lang()): Promise<Omit<TalkHandled, 'at'> | null> {
    if (!c.live || !c.text || !this.d.model) return null
    const prompt = withLang(l, () => tr(M).handledPrompt({ headline: t.headline, dek: t.dek ?? '', facts: t.facts.map((f) => `- ${f}`).join('\n'), context: c.text, lang: LANG_NAMES[l] ?? l }))
    const raw = await this.d.model(prompt, HANDLED_SCHEMA)
    const r = parseHandled(raw)
    if (!r.handled || !r.line) return null
    const session = r.session ? c.sessions.find((x) => x.id === r.session || (r.session.length >= 6 && x.id.startsWith(r.session))) : undefined
    return { line: plainLine(spokenLine(r.line, { max: 3 })), ...(session ? { session: { id: session.id, name: clip(session.name, 60) } } : {}) }
  }

  /** Re-reads the open talks against live state (at most every few minutes each, and only when their context changed):
   *  a subject now in hand says so on its card; one never opened then leaves the stream soon. */
  recheck(now = this.now()): Promise<void> {
    // Never news: what it tells is done already, which is no reason to mark it « in hand » and send it away.
    const due = this.open().filter((t) => !this.checking.has(t.id) && !this.settling.has(t.id) && t.kind !== 'first' && t.kind !== 'news' && (!t.checked || now - t.checked.at >= CHECK_MS))
    const running = [...this.checking.values()]
    return Promise.all([...running, ...due.map((t) => this.checkOne(t, now))]).then(() => undefined)
  }

  private checkOne(t: Stored, now: number): Promise<void> {
    const run = (async () => {
      await null // registered below before any of it runs
      try {
        const c = this.context(t)
        // What changes the answer, not the clock: times and what a session is doing this minute are left out, so a
        // talk is read again only when a session starts or stops, a request moves, the docs or memory change.
        const sig = crypto.createHash('sha256').update(`${c.live}|${steady(c.text)}`).digest('hex').slice(0, 16)
        const same = t.checked?.sig === sig
        t.checked = { at: now, sig }
        if (same) return
        const h = await this.inHand(t, c, t.lang)
        if (t.state !== 'open') return
        const before = JSON.stringify(t.handled ? { ...t.handled, at: 0 } : null)
        if (h) {
          t.handled = { ...h, at: t.handled && t.handled.line === h.line ? t.handled.at : now }
          if (!t.opened) t.fadesAt = Math.min(t.fadesAt, now + HANDLED_FADE_MS)
        } else delete t.handled
        if (JSON.stringify(t.handled ? { ...t.handled, at: 0 } : null) !== before) this.changed()
        else this.save()
      } catch (e) {
        console.error('[talks] recheck', (e as Error).message)
      } finally {
        this.checking.delete(t.id)
      }
    })()
    this.checking.set(t.id, run)
    return run
  }

  // ---------------------------------------------------------------- reading

  card(t: Stored): TalkCard {
    const { lines: _l, key: _k, facts: _f, by: _b, lastAt: _a, lang: _g, asks: _s, propose: _p, meta: _m, projectName: _n, outcome: _o, exits: _e, checked: _c, opening: _i, tellings, settleTries: _r, ...card } = t
    const age = this.age()
    const telling = tellings?.[age]
    return { ...card, age, ...(telling ? { telling } : {}) }
  }
  /** The whole talk: its card and its thread, as it rides in its For you item. */
  view(id: string): Talk | null {
    const t = this.get(id)
    if (!t) return null
    // A subject already in hand offers the session doing it, even before the team said a word.
    const exits = t.exits ?? (t.handled?.session ? { session: t.handled.session } : undefined)
    const thinking = this.thinking.has(id)
    return { ...this.card(t), lines: t.lines, ...(exits && t.state === 'open' ? { exits } : {}), ...(thinking ? { thinking: true, writing: this.drafts.get(talkDraftKey(id)) ?? '' } : {}), ...(t.outcome ? { outcome: t.outcome } : {}) }
  }
  has(id: string) { return !!this.get(id) }
  /** A talk made to try the feature (`weevils talk --test`): any signed-in device may write in it. */
  isTest(id: string) { return !!this.get(id)?.test }

  /** The For you items: the open talks, at most three, newest first (and the test talks), each one whole. */
  items(now = this.now()): ForYouItem[] {
    // A talk that faded just leaves the list: For you sees its ids change (never a bump while the snapshot is built).
    this.fade(now)
    // Each card's subject is re-read against live state before it is shown again (in the background: a change comes
    // back through onChange).
    void this.recheck(now)
    // A talk the person wrote in and then left is wrapped up by itself.
    void this.settleLeft(now).catch((e: unknown) => console.error('[talks] wrap-up by itself', (e as Error).message))
    return this.shown().map((t): ForYouItem => ({
      id: `talk:${t.id}`, kind: 'talk', tone: 'neutral', at: t.at, who: 'weevboss', ...(t.projectId ? { projectId: t.projectId } : {}),
      title: t.headline, text: t.dek ?? t.headline, talk: this.view(t.id)!, live: true,
      // A test talk is never news: no count, no notification.
      ...(t.test ? { seen: true } : {}),
    }))
  }

  // ---------------------------------------------------------------- the thread in the card

  /** What the model reads as the conversation: what the team says first, then the thread. */
  private thread(t: Stored) {
    return [...(t.opening ?? []).map((text) => `team: ${text}`), ...t.lines.map((l) => `${l.who === 'team' ? 'team' : 'you'}: ${l.text}`)].join('\n')
  }

  private serial<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const run = (this.chain.get(id) ?? Promise.resolve()).catch(() => undefined).then(fn)
    this.chain.set(id, run)
    return run
  }

  private line(t: Stored, l: Omit<TalkLine, 'id' | 'at'>) {
    const now = this.now()
    t.lines.push({ ...l, id: `${t.id}-${t.lines.length}${crypto.randomBytes(2).toString('hex')}`, at: now, text: l.who === 'team' ? l.text : ownWords(l.text) })
    if (t.lines.length > MAX_LINES) t.lines.splice(0, t.lines.length - MAX_LINES)
    t.lastAt = now
  }

  /** The words being written under a draft key: kept for the talk's view, and sent to the live stream at most every
   *  150 ms. The For you stream itself is not touched: the app has the growth from the live stream. */
  private grow(key: string, text: string) {
    if (!text || this.drafts.get(key) === text) return
    this.drafts.set(key, text)
    this.grown.add(key)
    if (!this.draftTimer) {
      this.draftTimer = setTimeout(() => {
        this.draftTimer = null
        for (const k of this.grown) if (this.drafts.has(k)) this.d.drafted?.(k, this.drafts.get(k))
        this.grown.clear()
      }, DRAFT_MS)
      this.draftTimer.unref?.()
    }
  }
  /** Other words take the key at once (another age's telling): '' is a clean start for what comes next. */
  private redraft(key: string, text: string) {
    if (this.drafts.get(key) === text || (!text && !this.drafts.has(key))) return
    this.drafts.set(key, text)
    this.grown.delete(key)
    this.d.drafted?.(key, text)
  }
  /** The draft under this key ended: the line (or the telling) that lands takes its place. */
  private landed(key: string) {
    this.grown.delete(key)
    if (this.drafts.delete(key)) this.d.drafted?.(key, undefined)
  }

  /** The card came into view. A next move gets its proposal now, from the facts, once, written under their eyes. News
   *  nobody writes in leaves a few hours after the person saw it (it asks nothing: left alone it would hold a place of
   *  the three for days). person: it was their own browser, not a capture or another device looking at the stream. */
  seen(id: string, o: { person?: boolean } = {}): Talk | null {
    const t = this.get(id)
    if (!t) return null
    if (t.state === 'open' && !t.seenAt && o.person !== false) {
      t.seenAt = this.now()
      if (t.kind === 'news' && !t.opened && !t.test) t.fadesAt = Math.min(t.fadesAt, t.seenAt + NEWS_SEEN_MS)
      this.save()
    }
    if (t.propose && t.state === 'open') {
      delete t.propose
      this.save()
      void this.serial(id, () => this.propose(t))
    }
    return this.view(id)
  }

  /** The person put the caret in the talk's field (or opened the dial over it): what is written next for this talk,
   *  its answer or its telling, may start now. */
  warm(id: string): boolean {
    const t = this.get(id)
    if (!t || t.state !== 'open' || this.settling.has(id)) return false
    try { this.d.warm?.(id) } catch (e) { console.error('[talks] warm', (e as Error).message) }
    return true
  }

  /**
   * One line of the team, written by the model while the app shows it: `thinking` from now, its words so far under the
   * talk's draft key. null when the model gave nothing. The talk stays « being written » until the caller lands the
   * line (`wrote`), so nothing shown ever disappears between the last word and the line. A model that fails after
   * some of its words were shown: those words are the line (never taken back for another sentence), with no tail.
   */
  private async written(t: Stored, kind: 'answer' | 'propose', prompt: () => string | Promise<string>, max = answerMax(this.age())): Promise<Reply | null> {
    const key = talkDraftKey(t.id)
    const o = { max, limit: LINE_MAX }
    this.thinking.add(t.id)
    this.d.onChange?.()
    let r: Reply | null = null
    let shown = ''
    // Over: words that still come (a process cut at its time limit) never bring the draft back.
    let over = false
    try {
      if (this.d.write) {
        const p = await prompt()
        const raw = await withLang(t.lang, () => this.d.write!(p, { kind, ...(kind === 'answer' ? { warm: t.id } : {}), onWords: (all) => {
          if (over) return
          shown = all
          this.grow(key, spokenLine(all, { ...o, final: false }))
        } }))
        r = parseReply(raw, o)
      }
    } catch (e) {
      console.error(`[talks] ${kind}`, (e as Error).message)
      const line = spokenLine(shown, { ...o, final: true })
      if (line) r = { line, action: '', go: false, exit: 'none', session: '' }
    }
    over = true
    return r?.line ? r : null
  }
  /** The team's line landed (or was dropped): the talk is not being written any more, its draft is over. */
  private wrote(id: string) {
    this.thinking.delete(id)
    this.landed(talkDraftKey(id))
  }

  private async propose(t: Stored) {
    if (t.state !== 'open' || this.settling.has(t.id)) return
    const m = withLang(t.lang, () => tr(M))
    const r = await this.written(t, 'propose', () => PROMPTS.propose({ age: this.age(), shipped: t.headline, project: t.projectName ?? '', facts: t.facts.join('\n'), context: this.context(t).text, lang: LANG_NAMES[t.lang] ?? t.lang, you: m.modelYou }))
    this.wrote(t.id)
    // Settled or set aside while it wrote (a tap on a choice, « Not now »): its words are dropped, nothing lands
    // after the ending.
    if (t.state !== 'open' || this.settling.has(t.id)) { this.d.onChange?.(); return }
    this.line(t, { who: 'team', role: t.role, text: r?.line || m.nextFallback })
    this.changed()
    // The person did not speak yet: nothing here is ever a « yes ».
    if (r && (await this.offer(t, { ...r, go: false }))) this.changed()
  }

  /** The digest the model reads (server/talks-context.ts), rebuilt every few minutes. */
  /** heard: what the person just said, searched too (« what are the onboarding requests? » brings those requests). */
  private context(t: Stored, heard = ''): TalkContext {
    const hit = this.contexts.get(t.id)
    if (heard) return this.buildContext(t, heard)
    if (hit && this.now() - hit.at < CONTEXT_MS) return hit.c
    const c = this.buildContext(t)
    this.contexts.set(t.id, { at: this.now(), c })
    return c
  }

  /** The ways out after the team's line: an action (the default), the session on it, weevboss. Only what is real. An
   *  action another session already covers is not offered: the team says who has it and offers that session. True
   *  when something of the talk changed. */
  private async offer(t: Stored, r: Reply): Promise<boolean> {
    const before = JSON.stringify([t.exits ?? null, t.lines.length])
    const sessions = this.context(t).sessions
    let session = r.exit === 'session' ? sessions.find((x) => x.id === r.session || (r.session.length >= 6 && x.id.startsWith(r.session))) : undefined
    const said = t.lines.filter((l) => l.who === 'you').length
    let action = clip(r.action, 120)
    if (action) {
      const probe = { headline: action, facts: [] as string[], projectId: t.projectId }
      const h = await this.inHand(probe, this.buildContext(probe), t.lang).catch(() => null)
      if (t.state !== 'open') return false
      if (h) {
        this.line(t, { who: 'team', role: t.role, text: h.line })
        action = ''
        if (h.session) session = h.session
      }
    }
    // Without an action after a few exchanges, weevboss is always a way out: the talk never goes round in circles.
    const boss = r.exit === 'boss' || (!action && said >= 3)
    t.exits = { ...(action ? { action } : {}), ...(session ? { session: { id: session.id, name: clip(session.name, 60) } } : {}), ...(boss ? { boss: true } : {}) }
    if (!Object.keys(t.exits).length) delete t.exits
    return JSON.stringify([t.exits ?? null, t.lines.length]) !== before
  }

  /** The person wrote (or dictated, or tapped an option). The team answers; an option settles an agreement or a fork. */
  async say(id: string, raw: any): Promise<Talk> {
    const m = tr(M)
    const t = this.get(id)
    if (!t) throw new Error(m.notFound)
    if (t.state !== 'open' || this.settling.has(id)) throw new Error(m.notOpen)
    const option = typeof raw?.option === 'string' ? t.options?.find((o) => o.id === raw.option) : undefined
    // An option on a topic an agent brought (a pushback, a « we need to talk », a next step) is an action: it goes to
    // weevboss at once.
    if (option && !option.setting && ACTION_KINDS.includes(t.kind)) return this.act(id, { to: 'action', text: option.label })
    const text = option ? option.label : ownWords(raw?.text)
    if (!text) throw new Error(m.emptyLine)
    // A thank-you under news that asked nothing (« nice, thanks »): a few words back, and nothing to tap.
    const ack = !option && t.kind === 'news' && !t.exits?.action && !t.lines.some((l) => l.who === 'team') && acknowledges(text)
    this.line(t, { who: 'you', text, via: option ? 'text' : raw?.via === 'voice' ? 'voice' : 'text' })
    if (!t.opened) t.opened = true
    // The person answers the news themselves: the proposal that waited for their first look is not needed any more.
    delete t.propose
    delete t.settleTries
    this.changed()
    if (option && ['agree', 'fork', 'idea', 'pattern', 'worth'].includes(t.kind)) {
      this.line(t, { who: 'team', role: t.role, text: t.kind === 'fork' ? m.forkChoseLine(option.label) : m.choseLine(option.label) })
      await this.settle(id, option.id)
      return this.view(id)!
    }
    return this.serial(id, () => this.answer(t, text, ack, m).finally(() => this.wrote(id)))
  }

  /** The team's answer to the line the person just wrote (m: the catalog in the language of their request). */
  private async answer(t: Stored, text: string, ack: boolean, m: (typeof M)['fr']): Promise<Talk> {
    const id = t.id
    // Wrapped up (or set aside) while this line waited its turn: no answer after the recap.
    if (t.state !== 'open' || this.settling.has(id)) return this.view(id)!
    const pending = t.exits?.action
    const you = withLang(t.lang, () => tr(M).modelYou)
    const age = this.age()
    let r = await this.written(t, 'answer', async () => PROMPTS.answer({
      age, role: t.role, kind: this.kindFor(t), headline: t.headline, dek: t.dek ?? '', facts: t.facts.join('\n'), context: this.context(t, text).text,
      // What the person reads above the thread (the talk told at their age), and from age 10 the closer material it
      // was written from: a question about the card's own words can be answered.
      told: tellingText(t.tellings?.[age]), material: age >= 10 ? await this.material(t, age) : '',
      pending: pending ?? '', thread: this.thread(t), ack, lang: LANG_NAMES[t.lang] ?? t.lang, you,
    }), ack ? ACK_MAX : answerMax(age))
    // Wrapped up while it wrote: its words are dropped, the recap is the ending.
    if (t.state !== 'open' || this.settling.has(id)) { this.wrote(id); this.d.onChange?.(); return this.view(id)! }
    // A thank-you never leaves something to tap under it, whatever the model added.
    if (ack && r) r = { ...r, action: '', go: false, exit: 'none', session: '' }
    // The person said yes to the action on the table: that action, as it was offered to them, goes to weevboss, no
    // more talk. Only then: a « go » with no action on the table sends nothing (the model's tail alone never speaks
    // for the person), and an action the tail names is at most offered, for the person to tap.
    if (r?.go && pending) {
      try {
        // The team's short line lands once the action was handed over, never before: « On it. » is true when read.
        return await this.act(id, { to: 'action', text: pending }, { said: true, line: r.line })
      } catch (e) {
        console.error('[talks] hand-over', (e as Error).message)
        this.wrote(id)
        if (t.state !== 'open') return this.view(id)!
        // It did not go: the talk says so and stays open, the action still on the table.
        this.line(t, { who: 'team', role: t.role, text: m.notSentLine })
        this.changed()
        return this.view(id)!
      }
    }
    // The line lands as it was written, before anything else is worked out.
    this.wrote(id)
    this.line(t, { who: 'team', role: t.role, text: r?.line || m.fallbackLine })
    this.changed()
    if (r && (await this.offer(t, { ...r, go: false }))) this.changed()
    return this.view(id)!
  }

  /** Fast exit: an action (or the talk itself) handed to weevboss as the person's message, a request in the ledger;
   *  the talk is settled with it. said: the person already said yes in the thread (their line is there). A test talk
   *  just ends: nothing is sent anywhere. When the hand-over fails it throws and nothing of the talk changed. */
  async act(id: string, a: TalkAct, o: { said?: boolean; line?: string } = {}): Promise<Talk> {
    const m = tr(M)
    const t = this.get(id)
    if (!t) throw new Error(m.notFound)
    if (t.state !== 'open' || this.settling.has(id)) throw new Error(m.notOpen)
    const boss = a.to === 'boss'
    const action = boss ? '' : clip(String(a.text ?? t.exits?.action ?? ''), 160)
    if (!boss && !action) throw new Error(m.emptyLine)
    // line: the team's own short line (« On it. ») written while the person's yes was read; it lands with the hand-over.
    const landLine = () => { if (o.line) { this.wrote(id); this.line(t, { who: 'team', role: t.role, text: o.line }) } }
    if (t.test) {
      if (!o.said) this.line(t, { who: 'you', text: boss ? m.bossLine : action, via: 'text' })
      landLine()
      return this.endTest(t)
    }
    if (!this.d.act) throw new Error(m.noBoss)
    this.settling.add(id)
    try {
      const said = boss ? m.bossSaid(t.headline) : action
      const brief = m.actBrief({ headline: t.headline, project: t.projectName ?? t.projectId ?? '', thread: this.thread(t).split('\n').slice(-8).join('\n'), boss, id: t.id })
      await this.d.act(said, brief)
      if (!o.said) this.line(t, { who: 'you', text: boss ? m.bossLine : action, via: 'text' })
      landLine()
      if (!t.opened) t.opened = true
      t.outcome = { at: this.now(), summary: boss ? m.bossSummary : m.sentSummary(action), decisions: [], asks: boss ? [] : [{ text: action }], purpose: [], ...(boss ? { boss: true } : { sent: action }), written: [m.placeBoss] }
      t.state = 'settled'
      delete t.exits
      this.changed()
      return this.view(id)!
    } finally { this.settling.delete(id) }
  }

  /** A test talk's ending, whatever ended it: one line that says so. weevboss, the requests, the docs, the settings
   *  and the model are never reached. */
  private endTest(t: Stored): Talk {
    const m = withLang(t.lang, () => tr(M))
    if (!t.opened) t.opened = true
    this.line(t, { who: 'team', role: t.role, text: m.testEnded })
    t.outcome = { at: this.now(), summary: m.testEnded, decisions: [], asks: [], purpose: [], written: [] }
    t.state = 'settled'
    delete t.exits
    this.changed()
    return this.view(t.id)!
  }

  /** Sets a talk aside: it leaves the stream and never comes back (its topic stays in the history). */
  aside(id: string): boolean {
    const t = this.get(id)
    if (!t || t.state !== 'open') return false
    t.state = 'faded'
    this.changed()
    return true
  }

  /** Wraps the talk up: what the person decided, asked or set, written where it belongs; the recap as its last line. */
  async settle(id: string, picked?: string): Promise<Talk> {
    const m = tr(M)
    // Being wrapped up by itself right now: that one first, then this one sees what is left to do (nothing, usually).
    if (this.leftIds.has(id)) await this.leftRun?.catch(() => undefined)
    const t = this.get(id)
    if (!t) throw new Error(m.notFound)
    if (t.state !== 'open' || this.settling.has(id)) return this.view(id)!
    if (t.test) return this.endTest(t)
    // Marked before the first await: two devices (or a tap racing « wrap up ») never write it twice.
    this.settling.add(id)
    try { return await this.wrap(t, picked) } finally { this.settling.delete(id) }
  }

  /**
   * Talks the person wrote in and then left for half an hour are wrapped up by themselves (the same wrap as « Wrap
   * up »), so what they said is written even when they never came back. Checked where talks fade. A wrap-up needs the
   * model's read: when it fails the talk stays open and is tried again later, three times at most (then it waits for
   * the person, or fades like any talk left mid-way). The person may write again while the model reads: the talk goes
   * on, nothing is settled behind their back.
   */
  settleLeft(now = this.now()): Promise<void> {
    if (this.leftRun) return this.leftRun
    const left = (t: Stored) => t.state === 'open' && !this.settling.has(t.id) && !this.thinking.has(t.id) && t.lines.some((l) => l.who === 'you') && now - t.lastAt >= SETTLE_IDLE_MS
    const due = this.s.talks.filter((t) => left(t) && (t.settleTries?.n ?? 0) < SETTLE_TRIES && (!t.settleTries || now - t.settleTries.at >= SETTLE_RETRY_MS))
    if (!due.length) return Promise.resolve()
    for (const t of due) this.leftIds.add(t.id)
    this.leftRun = (async () => {
      for (const t of due) {
        try {
          if (!left(t)) continue
          if (t.test) this.endTest(t)
          else await withLang(t.lang, () => this.wrap(t, undefined, true))
        } catch (e) {
          t.settleTries = { n: (t.settleTries?.n ?? 0) + 1, at: now }
          this.save()
          console.error(`[talks] wrap-up by itself, try ${t.settleTries.n} of ${SETTLE_TRIES}:`, (e as Error).message)
        } finally {
          this.leftIds.delete(t.id)
          // Only the mark this round set itself: a fast exit tapped meanwhile keeps its own until it is through.
          if (this.leftMarks.delete(t.id)) this.settling.delete(t.id)
        }
      }
    })().finally(() => { this.leftRun = null })
    return this.leftRun
  }

  /** strict: without the model's read nothing is settled (it throws, the talk stays open). */
  private async wrap(t: Stored, picked?: string, strict = false): Promise<Talk> {
    const m = tr(M)
    const id = t.id
    const from = `talk ${t.id}` // i18n-ignore : the source id written beside the entry
    const said = t.lines.filter((l) => l.who === 'you').map((l) => l.text)
    const all = said.join('\n')
    const option = picked ? t.options?.find((o) => o.id === picked) : undefined
    const out: TalkOutcome = { at: this.now(), summary: '', decisions: [], asks: [], purpose: [], written: [] }
    const project = t.projectName ?? t.projectId ?? ''
    const places = new Set<string>()
    const writer = this.d.writer

    // What the model makes of the person's words, checked against them (nothing they did not say is written).
    let x: Extracted = { summary: '', decisions: [], asks: [], purpose: [] }
    let read = false
    if (strict && !option && !this.d.model) throw new Error('no model to read the talk') // i18n-ignore: internal
    if (said.length && this.d.model && !option) {
      try { x = parseExtract(await this.d.model(m.settlePrompt({ headline: t.headline, kind: t.kind, thread: this.thread(t), lang: LANG_NAMES[t.lang] ?? t.lang }), SETTLE_SCHEMA)); read = true } catch (e) {
        if (strict) throw e
        console.error('[talks] settle', (e as Error).message)
      }
    }
    if (strict) {
      // The person came back and wrote while the model read: the talk goes on, nothing is settled behind their back.
      if (t.state !== 'open' || this.settling.has(id) || this.thinking.has(id) || t.lines.filter((l) => l.who === 'you').length !== said.length) return this.view(id)!
      this.settling.add(id)
      this.leftMarks.add(id)
    }
    x.decisions = x.decisions.filter((d) => groundedIn(d.text, all) >= GROUNDED)
    x.asks = x.asks.filter((a) => groundedIn(a, all) >= GROUNDED)
    x.purpose = x.purpose.filter((p) => groundedIn(p.text, all) >= GROUNDED)

    // A first talk always writes the person's answer to its question (their words when the model gave nothing).
    const section = FIRST_SECTION[t.key]
    // A model that read the talk and found no answer (« I don't know, later ») writes nothing: only without a model are
    // the person's own words kept as they are, when they say something (a few words, not a deferral).
    if (section && !read && said.length && substantive(all) && !x.purpose.some((p) => p.section === section)) x.purpose.unshift({ section, text: clip(all.replace(/\n+/g, ' '), 400) })

    if (option) {
      out.choice = { option: option.id, label: option.label, ...(option.setting ? { setting: option.setting } : {}) }
      if (option.setting && allowedSetting(option.setting) && this.d.applySetting?.(option.setting.key, option.setting.value)) places.add(m.placeSettings)
      const rule = agreeRule({ key: t.key }, option.id, t.meta ?? {})
      if (rule && writer?.rule(rule, from)) places.add(m.placeNotes)
      if (t.kind === 'idea' && t.asks?.[0]) {
        if (option.id === 'drop' && writer?.drop(t.asks[0], t.headline)) places.add(m.placeRequests)
        if (option.id === 'now') void Promise.resolve(this.d.doNow?.(t.asks[0])).catch(() => undefined)
      }
      x.decisions.unshift({ text: `${t.headline.replace(/[.?!…]+$/, '')}: ${option.label}`, why: option.detail ?? '' })
    }

    for (const d of x.decisions.slice(0, 5)) {
      const r = await writer?.decide(t.projectId, { title: clip(d.text, 200), why: clip(d.why || t.headline, 300), from, requests: t.asks })
      if (r) { out.decisions.push({ text: d.text, ...(r.ref ? { ref: r.ref } : {}) }); places.add(m.placeDecisions(project)) }
    }
    for (const p of x.purpose.slice(0, 5)) {
      const r = await writer?.purpose(t.projectId, p.section, clip(p.text, 400), from)
      if (r) { out.purpose.push({ section: p.section, text: p.text }); places.add(r.to === 'docs' ? m.placePurpose(project) : m.placeNotes) }
    }
    for (const a of x.asks.slice(0, 5)) {
      const quote = said.reduce((best, l) => (groundedIn(a, l) > groundedIn(a, best) ? l : best), said[0] ?? a)
      const r = writer?.ask(a, quote, from)
      if (r) { out.asks.push({ text: a, ...(r.ref ? { ref: r.ref } : {}) }); places.add(m.placeRequests) }
      // With a project, the follow-up is an open thread in its docs, linked to the request.
      if (r && t.projectId && (await writer?.thread(t.projectId, { title: clip(a, 160), next: m.threadNext, ...(r.ref ? { requests: [r.ref] } : {}) }))) places.add(m.placeThreads(project))
    }
    out.written = [...places]
    const wrote = out.decisions.length + out.purpose.length + out.asks.length + (out.choice ? 1 : 0)
    out.summary = clip(x.summary, 300) || m.savedSummary(wrote)
    t.outcome = out
    t.state = 'settled'
    // The last line is the whole ending: what was decided, in one sentence (nothing under it; where it was written
    // stays in the outcome, unsaid).
    if (!option) this.line(t, { who: 'team', role: t.role, text: wrote ? spokenLine(clip(x.summary, 300), { max: 3 }) || m.settledLine : m.nothingToWrite })
    this.changed()
    return this.view(id)!
  }
}

/** First talks: which purpose section each one's answer fills (the documentation protocol's mapping). */
const FIRST_SECTION: Record<string, PurposeSection> = { 'first:building': 'summary', 'first:winning': 'winning', 'first:never': 'never' }

interface Extracted { summary: string; decisions: { text: string; why: string }[]; asks: string[]; purpose: { section: PurposeSection; text: string }[] }
const SECTIONS: PurposeSection[] = ['summary', 'forWhom', 'winning', 'never', 'principles']
export const SETTLE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['summary', 'decisions', 'asks', 'purpose'],
  properties: {
    summary: { type: 'string' },
    decisions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['text', 'why'], properties: { text: { type: 'string' }, why: { type: 'string' } } } },
    asks: { type: 'array', items: { type: 'string' } },
    purpose: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['section', 'text'], properties: { section: { type: 'string', enum: SECTIONS }, text: { type: 'string' } } } },
  },
}
export function parseExtract(raw: string): Extracted {
  let o: any = null
  try { o = JSON.parse(raw) } catch { const m = /\{[\s\S]*\}/.exec(raw); try { o = m ? JSON.parse(m[0]) : null } catch { o = null } }
  const str = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')
  return {
    summary: str(o?.summary),
    decisions: (Array.isArray(o?.decisions) ? o.decisions : []).map((d: any) => ({ text: str(d?.text), why: str(d?.why) })).filter((d: { text: string }) => d.text),
    asks: (Array.isArray(o?.asks) ? o.asks : []).map(str).filter(Boolean),
    purpose: (Array.isArray(o?.purpose) ? o.purpose : []).map((p: any) => ({ section: p?.section, text: str(p?.text) })).filter((p: { section: PurposeSection; text: string }) => SECTIONS.includes(p.section) && p.text),
  }
}

/** A thank-you is answered in a sentence or two. */
const ACK_MAX = 2
/** A telling as the model reads it back: what the card says above the thread. */
const tellingText = (g?: TalkTelling) => (g ? [g.headline, g.text].filter(Boolean).join('\n') : '')

/** A plain line: no markdown, no quotes around it, one paragraph. */
export function plainLine(s: string): string {
  return String(s ?? '').replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>]+/g, '').replace(/^\s*["“«]\s*|\s*["”»]\s*$/g, '').replace(/\s+/g, ' ').trim()
}

export { parseReply, spokenLine, type Reply }

/** A context without its clock: relative times (« 3 min ago », « for 40 min », « moved 1 h ago ») and a session's
 *  current step (after « · ») removed. */
export const steady = (text: string) => text.split('\n').map((l) => l.replace(/ · .*$/, '').replace(/,? ?(?:moved |for )?\d+ (?:min|h|d)(?: ago)?/g, '')).join('\n')

/** A CEO's briefing as the model writes it (POSITION_SCHEMA). */
export interface Position { position: boolean; headline: string; facts: string[]; recommendation: string; question: string; action: string; options: string[] }
export const POSITION_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['position', 'headline', 'facts', 'recommendation', 'question', 'action', 'options'],
  properties: {
    position: { type: 'boolean' }, headline: { type: 'string' }, facts: { type: 'array', items: { type: 'string' } },
    recommendation: { type: 'string' }, question: { type: 'string' }, action: { type: 'string' }, options: { type: 'array', items: { type: 'string' } },
  },
}
export function parsePosition(raw: string): Position {
  let o: any = null
  const text = String(raw ?? '').trim()
  try { o = JSON.parse(text) } catch {
    const j = /\{[\s\S]*\}/.exec(text)
    if (j) try { o = JSON.parse(j[0]) } catch { /* not JSON */ }
  }
  const str = (x: unknown) => (typeof x === 'string' ? plainLine(x.trim()) : '')
  const list = (x: unknown) => (Array.isArray(x) ? x.map(str).filter(Boolean) : [])
  if (!o || typeof o !== 'object') return { position: false, headline: '', facts: [], recommendation: '', question: '', action: '', options: [] }
  return { position: o.position === true, headline: str(o.headline).replace(/[.]+$/, ''), facts: list(o.facts), recommendation: str(o.recommendation), question: str(o.question), action: str(o.action), options: list(o.options).slice(0, 2) }
}
/** Placeholders, raw fields and the person spoken of in the third person: a briefing showing any of these is refused. */
const UNFIT = /\b(?:no date set|not set|the owner|the user|they gave|tbd|n\/a|undefined|null)\b|…|\.\.\.|\{|\}|\(r\d+\)|\b(?:about|around|roughly|some|environ|une? (?:dizaine|trentaine|vingtaine))\s+(?:\d+|a dozen|ten|twenty|thirty|forty|fifty|a hundred)\b/i // i18n-ignore : detection vocabulary
/** The bar a briefing must clear to be shown (docs/talks.md « A CEO who did the homework »). */
export function positionOk(r: Position): boolean {
  const all = [r.headline, ...r.facts, r.recommendation, r.question, r.action, ...r.options]
  return r.position && r.headline.length >= 12 && r.headline.length <= HEAD_MAX && r.facts.length >= 2
    && r.facts.every((f) => f.length <= 180) && !!r.recommendation && r.recommendation.length <= 220
    && /\?$/.test(r.question) && r.question.length <= 80 && !all.some((x) => UNFIT.test(x))
}

/** What the « already in hand? » read answers (HANDLED_SCHEMA). */
export const HANDLED_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['handled', 'line', 'session'],
  properties: { handled: { type: 'boolean' }, line: { type: 'string' }, session: { type: 'string' } },
}
export function parseHandled(raw: string): { handled: boolean; line: string; session: string } {
  let o: any = null
  const text = String(raw ?? '').trim()
  try { o = JSON.parse(text) } catch {
    const j = /\{[\s\S]*\}/.exec(text)
    if (j) try { o = JSON.parse(j[0]) } catch { /* not JSON */ }
  }
  if (!o || typeof o !== 'object') return { handled: false, line: '', session: '' }
  const str = (x: unknown) => (typeof x === 'string' ? x.trim() : '')
  return { handled: o.handled === true, line: str(o.line), session: str(o.session) }
}

export function refusalText(r: Refusal): string {
  const t = tr(M)
  return r === 'open' ? t.refusedOpen(TALKS_OPEN_MAX) : r === 'plain' ? t.refusedPlain : r === 'gap' ? t.refusedGap : r === 'seen' ? t.refusedSeen : r === 'quiet' ? t.refusedQuiet : t.refusedCooldown
}

/** Two texts on the same topic (an agent bringing again what is already open). */
export const sameTopic = (a: string, b: string) => similar(a, b, 0.6)

export interface TalksRoutesDeps {
  /** A tap or a word that speaks for the person: only their own signed-in browser (server/boss-door.ts speaksForUser). */
  speaksForUser: (req: http.IncomingMessage) => boolean
  /** Projects and their last activity (the calm rules for a talk an agent brings). */
  projects: () => CalmState['projects']
  /** The calling agent's name (http.ts trustedFrom). */
  from: (req: http.IncomingMessage, body: any) => string | undefined
}

export function talksRoutes(talks: Talks, json: Json, readBody: ReadBody, d: TalksRoutesDeps): [string, RegExp, Handler][] {
  const id = (raw: string) => { try { return decodeURIComponent(raw) } catch { return raw } }
  const langOf = (url: URL) => url.searchParams.get('lang') ?? undefined
  /** The language a talk brought by a command is written in: the one the call names, else the one the person reads
   *  weevils in (their app's), never just the installation's: its telling and its answers are for them to read. */
  const broughtIn = (req: http.IncomingMessage, url: URL) => {
    const named = req.headers?.['x-weevils-locale'] ?? langOf(url)
    return isLang(named) ? named : readerLang()
  }
  const run = async (res: http.ServerResponse, known: boolean, fn: () => unknown) => {
    if (!known) return json(res, 404, { error: tr(M).notFound })
    try { json(res, 200, (await fn()) ?? { ok: true }) } catch (e) { json(res, 400, { error: (e as Error).message }) }
  }
  // A word, a tap on an action or a wrap-up speaks for the person: only their own signed-in browser. A test talk
  // reaches nothing (no weevboss, no request, no doc, no setting): any signed-in device may write in it.
  const person = (req: http.IncomingMessage, res: http.ServerResponse, talk: string) => {
    if (talks.isTest(talk) || d.speaksForUser(req)) return true
    json(res, 403, { error: tr(M).personOnly })
    return false
  }
  return [
    ['GET', /^\/api\/talks$/, (req, res) => (isLocal(req) ? json(res, 200, { talks: talks.shown().map((t) => talks.card(t)) }) : json(res, 403, { error: tr(M).localOnly }))],
    // weevils talk: this machine only, never an automation's run, signed with the caller's name.
    ['POST', /^\/api\/talks\/post$/, async (req, res, url) => {
      const b = await readBody(req)
      if (!isLocal(req) || jailedPeer(req.socket)) return json(res, 403, { error: tr(M).localOnly })
      await run(res, true, () => withLang(broughtIn(req, url), async () => ({ talk: talks.card(await talks.bring(b, d.from(req, b) ?? 'weevboss', d.projects())) })))
    }],
    // The mental age says nothing in the person's name: any signed-in device. A body without a number is refused
    // (400): the setting is never moved by an empty request.
    ['POST', /^\/api\/talks\/age$/, async (req, res) => {
      const b = await readBody(req)
      await run(res, true, () => talks.setAge(b?.age))
    }],
    ['GET', /^\/api\/talks\/([^/]+)$/, (_req, res, _u, [raw]) => run(res, talks.has(id(raw)), () => talks.view(id(raw)))],
    // Seeing a card, putting the caret in its field, asking for its telling and setting it aside say nothing in the
    // person's name: any signed-in device (a capture included).
    ['POST', /^\/api\/talks\/([^/]+)\/open$/, async (req, res, _u, [raw]) => {
      await run(res, talks.has(id(raw)), () => talks.seen(id(raw), { person: d.speaksForUser(req) }))
    }],
    ['POST', /^\/api\/talks\/([^/]+)\/warm$/, async (_req, res, _u, [raw]) => {
      await run(res, talks.has(id(raw)), () => { talks.warm(id(raw)); return { ok: true } })
    }],
    ['POST', /^\/api\/talks\/([^/]+)\/telling$/, async (req, res, _u, [raw]) => {
      const b = await readBody(req)
      await run(res, talks.has(id(raw)), () => talks.telling(id(raw), b?.age))
    }],
    ['POST', /^\/api\/talks\/([^/]+)\/say$/, async (req, res, url, [raw]) => {
      const b = await readBody(req)
      if (!person(req, res, id(raw))) return
      await run(res, talks.has(id(raw)), () => withLang(langOf(url), () => talks.say(id(raw), b)))
    }],
    ['POST', /^\/api\/talks\/([^/]+)\/act$/, async (req, res, url, [raw]) => {
      const b = await readBody(req)
      if (!person(req, res, id(raw))) return
      await run(res, talks.has(id(raw)), () => withLang(langOf(url), () => talks.act(id(raw), { to: b?.to === 'boss' ? 'boss' : 'action', ...(typeof b?.text === 'string' ? { text: b.text } : {}) })))
    }],
    ['POST', /^\/api\/talks\/([^/]+)\/settle$/, async (req, res, url, [raw]) => {
      if (!person(req, res, id(raw))) return
      await run(res, talks.has(id(raw)), () => withLang(langOf(url), () => talks.settle(id(raw))))
    }],
    ['POST', /^\/api\/talks\/([^/]+)\/later$/, async (_req, res, _u, [raw]) => {
      await run(res, talks.has(id(raw)), () => ({ ok: talks.aside(id(raw)) }))
    }],
  ]
}

export { KINDS }
