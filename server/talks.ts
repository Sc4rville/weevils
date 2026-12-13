// Talks (docs/talks.md, shared/talks.ts): the important conversations a person's team brings them in For you. The
// store (DATA_DIR/talks.json), the calm rules applied to what the scout finds (server/talks-scout.ts) or an agent
// brings (`weevils talk`), the room (the team's lines, the person's, the model in between) and the settle step that
// writes the outcome into the project's documentation (server/talk-outcomes.ts). Main machine only.

import crypto from 'node:crypto'
import fs from 'node:fs'
import type http from 'node:http'
import path from 'node:path'
import type { ForYouItem } from '../shared/foryou.ts'
import { ACTION_KINDS, TALK_FADE_MS, TALKS_OPEN_MAX, type Talk, type TalkAct, type TalkCard, type TalkExits, type TalkHandled, type TalkKind, type TalkLine, type TalkOption, type TalkOutcome, type TalkRole } from '../shared/talks.ts'
import { LANG_NAMES } from '../shared/i18n.ts'
import { similar, terms } from './boss-ledger.ts'
import { DATA_DIR } from './config.ts'
import { isLocal } from './http.ts'
import { jailedPeer } from './jail-peer.ts'
import { lang, readerLang, tr, withLang, type Lang } from './i18n.ts'
import M from './i18n/talks.ts'
import type { OutcomeWriter, PurposeSection } from './talk-outcomes.ts'
import type { TalkContext } from './talks-context.ts'
import { HISTORY_MS, admit, agreeRule, allowedSetting, candidates, forever, refusal, roleOf, type CalmState, type Candidate, type Facts, type Refusal } from './talks-scout.ts'

type Handler = (req: http.IncomingMessage, res: http.ServerResponse, url: URL, params: string[]) => Promise<void> | void
type Json = (res: http.ServerResponse, status: number, body: unknown) => void
type ReadBody = (req: http.IncomingMessage) => Promise<any>

const KINDS: readonly TalkKind[] = ['first', 'briefing', 'pattern', 'next', 'fork', 'pushback', 'plain', 'idea', 'milestone', 'worth', 'agree']
/** Kinds an agent may bring with `weevils talk` (the others come from the state only: they need its facts). */
export const AGENT_KINDS: readonly TalkKind[] = ['fork', 'pushback', 'plain', 'pattern', 'next']
export const LINE_MAX = 600
export const HEAD_MAX = 110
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

interface Stored extends Omit<Talk, 'voices' | 'thinking'> {
  key: string
  /** True facts the room's model may use. */
  facts: string[]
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
}

export interface TalksDeps {
  file?: string
  now?: () => number
  /** The scout's input, read from the live server (server/talks-facts.ts). */
  facts?: () => Promise<Facts>
  /** A considered answer from the AI the person runs (fast.ts smart: Claude or Codex). */
  model?: (prompt: string, schema?: object) => Promise<string>
  writer?: OutcomeWriter
  /** A short excerpt of the project's PURPOSE and STATUS documents, for the room's model. */
  docs?: (projectId: string) => string
  /** The voice each role speaks with (absent: no speech here). */
  voiceOf?: (role: TalkRole) => string | undefined
  /** Applies a whitelisted setting (talks-scout.ts AGREE_SETTINGS). */
  applySetting?: (key: string, value: string) => boolean
  projectName?: (id: string) => string | undefined
  /** The person said « do it now » about one of their own requests: weevboss takes it. */
  doNow?: (askId: string) => void | Promise<void>
  /** What the room's model knows beyond the talk's facts (server/talks-context.ts): docs, memory, requests, sessions. */
  context?: (t: { projectId?: string; topic: string; heard?: string }) => TalkContext
  /** Hands an action (or the talk) to weevboss as the person's message: it lands in the request ledger (core sendMain). */
  act?: (said: string, brief: string) => Promise<unknown>
  onChange?: () => void
}

const clip = (s: string, k: number) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > k ? `${t.slice(0, k - 1).trimEnd()}…` : t }
const stem = (w: string) => (w.length > 4 ? w.replace(/(?:ing|ed|es|s|e)$/, '') : w)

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

  constructor(deps: TalksDeps = {}) {
    this.d = deps
    this.file = deps.file ?? path.join(DATA_DIR, 'talks.json')
    this.s = { talks: [], history: [], obs: { outs: [], machines: [] }, next: 1 }
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Partial<State>
      this.s = { talks: Array.isArray(raw.talks) ? raw.talks : [], history: Array.isArray(raw.history) ? raw.history : [], obs: { outs: [], machines: [], ...(raw.obs ?? {}) }, next: Number(raw.next) || 1 }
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
      if ((!t.opened && now > t.fadesAt) || (t.opened && now - t.lastAt > TALK_FADE_MS)) { t.state = 'faded'; any = true }
    }
    const keep = this.s.history.filter((h) => forever(h.key) || now - h.at <= HISTORY_MS)
    if (keep.length !== this.s.history.length) { this.s.history = keep; any = true }
    if (this.s.talks.length > MAX_KEPT) { this.s.talks = this.s.talks.filter((t) => t.state === 'open').concat(this.s.talks.filter((t) => t.state !== 'open').slice(-(MAX_KEPT - TALKS_OPEN_MAX))); any = true }
    if (any) this.save()
    return any
  }

  private calm(projects: CalmState['projects']): CalmState {
    return { now: this.now(), open: this.open().map((t) => ({ kind: t.kind, projectId: t.projectId })), history: this.s.history, projects }
  }

  open(): Stored[] {
    return this.s.talks.filter((t) => t.state === 'open').sort((a, b) => b.at - a.at).slice(0, TALKS_OPEN_MAX)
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
  private create(c: Candidate, by: string, order = 0): Stored {
    const now = this.now() - order
    const id = `t${this.s.next++}${crypto.randomBytes(2).toString('hex')}`
    const role = c.role
    const opening = c.opening.split('\n').filter((x) => x.trim()).map((text, i): TalkLine => ({ id: `${id}-o${i}`, who: 'team', role, text: clip(text, LINE_MAX), at: now }))
    const t: Stored = {
      id, kind: c.kind, role, headline: clip(c.headline, HEAD_MAX), ...(c.dek ? { dek: clip(c.dek, 200) } : {}), ...(c.projectId ? { projectId: c.projectId } : {}),
      ...(c.figure ? { figure: c.figure } : {}), ...(c.quote ? { quote: c.quote } : {}), ...(c.options?.length ? { options: c.options } : {}),
      ...(c.figures?.length ? { figures: c.figures } : {}), ...(c.picture ? { picture: c.picture } : {}), ...(c.mediaId ? { mediaId: c.mediaId } : {}),
      ...(c.against ? { against: c.against } : {}), ...(c.action ? { exits: { action: c.action } } : {}),
      at: now, fadesAt: now + TALK_FADE_MS, state: 'open', lines: opening, key: c.key, facts: c.facts.slice(0, 20), by, lastAt: now, lang: lang(),
      ...(c.asks?.length ? { asks: c.asks } : {}), ...(c.propose ? { propose: true } : {}), ...(c.meta ? { meta: c.meta } : {}),
      ...(c.projectId && this.d.projectName?.(c.projectId) ? { projectName: this.d.projectName(c.projectId) } : {}),
    }
    this.s.talks.push(t)
    this.s.history.push({ key: c.key, at: now, kind: c.kind, ...(c.projectId ? { projectId: c.projectId } : {}), by })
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
    const headline = kind === 'plain' ? t.plainHead : clip(String(raw?.headline ?? ''), HEAD_MAX)
    if (!headline) throw new Error(t.refusedEmpty)
    const options: TalkOption[] = (Array.isArray(raw?.options) ? raw.options : []).slice(0, 3).map((o: any, i: number) => {
      const label = clip(typeof o === 'string' ? o : String(o?.label ?? ''), 80)
      // An option an agent brings never changes a setting: only weevils' own « let's agree » talks do (their label
      // and their setting are written together, from talks-scout.ts AGREE_SETTINGS).
      if (o && typeof o === 'object' && o.setting) throw new Error(t.refusedSetting(String(o.setting.key ?? '')))
      return { id: `o${i + 1}`, label, ...(o?.detail ? { detail: clip(String(o.detail), 120) } : {}) }
    }).filter((o: TalkOption) => o.label)
    const facts: string[] = (Array.isArray(raw?.facts) ? raw.facts : []).map((f: unknown) => clip(String(f), 300)).filter(Boolean).slice(0, 12)
    const said: string[] = (Array.isArray(raw?.lines) ? raw.lines : []).map((f: unknown) => clip(String(f), LINE_MAX)).filter(Boolean).slice(0, 4)
    const dek = raw?.dek ? clip(String(raw.dek), 200) : undefined
    // A pushback names what it pushes back on (« You said the Mac install is ready. »), or states no stance at all.
    const against = kind === 'pushback' && raw?.against ? plainLine(clip(String(raw.against), 140)) : undefined
    // No generic opener (« What do you think? »): the headline and its dek say it; the options are the ways forward.
    const opening = (said.length ? said : [...(kind === 'plain' ? [clip(String(raw?.headline ?? ''), LINE_MAX)].filter(Boolean) : [headline]), ...(kind !== 'plain' && dek ? [dek] : [])]).join('\n')
    const projectId = typeof raw?.project === 'string' && raw.project.trim() ? raw.project.trim() : undefined
    const c: Candidate = {
      key: `${kind}:${crypto.createHash('sha256').update(`${headline}|${projectId ?? ''}|${raw?.headline ?? ''}`).digest('hex').slice(0, 10)}`,
      kind, role: roleOf(kind, raw?.role), headline, ...(kind !== 'plain' && dek ? { dek } : {}), ...(projectId ? { projectId } : {}), ...(options.length ? { options } : {}),
      ...(against ? { against } : {}),
      opening, facts: [...(kind === 'plain' && raw?.headline ? [`Topic: ${raw.headline}`] : []), ...facts], // i18n-ignore : model facts
    }
    this.fade()
    // The same topic, reworded or brought by another agent: already open, or raised in the last 60 days.
    const topic = `${raw?.headline ?? ''} ${dek ?? ''}`
    if (this.s.talks.some((x) => x.at > this.now() - HISTORY_MS && sameTopic(`${x.headline} ${x.dek ?? ''}`, topic))) throw new Error(t.refusedSeen)
    // The one-a-day gap is the scout's: a topic an agent grounds in facts may come at once (still capped).
    let why = refusal(c, this.calm(projects), { gap: !facts.length })
    // A full stream: a topic an agent grounds in facts takes the place of the scout's oldest talk not opened yet (never
    // a new user's first questions, never another agent's). That talk steps aside and may come back another day.
    const aside = why === 'open' && facts.length ? this.open().filter((x) => x.by === 'scout' && !x.opened && x.kind !== 'first').sort((x, y) => x.at - y.at)[0] : undefined
    if (aside) {
      aside.state = 'faded'
      why = refusal(c, this.calm(projects), { gap: false })
      if (why) aside.state = 'open'
      else this.s.history = this.s.history.filter((h) => !(h.key === aside.key && h.at === aside.at))
    }
    if (why) throw new Error(refusalText(why))
    const made = this.create(c, by)
    this.changed()
    return made
  }

  /** `weevils talk` through the route: the topic is first re-read against live state. A subject someone is already on
   *  (a session working on it, a request moving) or that is already done is not raised: the answer says who has it. */
  async bring(raw: any, by = 'weevboss', projects: CalmState['projects'] = []): Promise<Stored> {
    const kind: TalkKind = AGENT_KINDS.includes(raw?.kind) ? raw.kind : 'fork'
    const facts: string[] = (Array.isArray(raw?.facts) ? raw.facts : []).map((f: unknown) => String(f)).filter(Boolean)
    const probe = { headline: clip(String(raw?.headline ?? ''), HEAD_MAX), dek: raw?.dek ? String(raw.dek) : undefined, facts, projectId: typeof raw?.project === 'string' && raw.project.trim() ? raw.project.trim() : undefined }
    if (probe.headline && kind !== 'plain') {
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
    return { line: spokenLine(r.line), ...(session ? { session: { id: session.id, name: clip(session.name, 60) } } : {}) }
  }

  /** Re-reads the open talks against live state (at most every few minutes each, and only when their context changed):
   *  a subject now in hand says so on its card; one never opened then leaves the stream soon. */
  recheck(now = this.now()): Promise<void> {
    const due = this.open().filter((t) => !this.checking.has(t.id) && !this.settling.has(t.id) && t.kind !== 'first' && (!t.checked || now - t.checked.at >= CHECK_MS))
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
    const { lines: _l, key: _k, facts: _f, by: _b, lastAt: _a, lang: _g, asks: _s, propose: _p, meta: _m, projectName: _n, outcome: _o, exits: _e, checked: _c, ...card } = t
    return card
  }
  view(id: string): Talk | null {
    const t = this.get(id)
    if (!t) return null
    const voices: Talk['voices'] = {}
    for (const r of new Set([t.role, ...t.lines.map((l) => l.role).filter((x): x is TalkRole => !!x)])) {
      const v = this.d.voiceOf?.(r)
      if (v) voices[r] = v
    }
    // A subject already in hand offers the session doing it, even before the team said a word.
    const exits = t.exits ?? (t.handled?.session ? { session: t.handled.session } : undefined)
    return { ...this.card(t), lines: t.lines, ...(exits && t.state === 'open' ? { exits } : {}), ...(this.thinking.has(id) ? { thinking: true } : {}), ...(t.outcome ? { outcome: t.outcome } : {}), ...(Object.keys(voices).length ? { voices } : {}) }
  }
  has(id: string) { return !!this.get(id) }

  /** The For you items: the open talks, at most three, newest first. */
  items(now = this.now()): ForYouItem[] {
    // A talk that faded just leaves the list: For you sees its ids change (never a bump while the snapshot is built).
    this.fade(now)
    // Each card's subject is re-read against live state before it is shown again (in the background: a change comes
    // back through onChange).
    void this.recheck(now)
    return this.open().map((t): ForYouItem => ({
      id: `talk:${t.id}`, kind: 'talk', tone: 'neutral', at: t.at, who: 'weevboss', ...(t.projectId ? { projectId: t.projectId } : {}),
      title: t.headline, text: t.dek ?? t.headline, talk: this.card(t), live: true,
    }))
  }

  // ---------------------------------------------------------------- the room

  private thread(t: Stored) { return t.lines.map((l) => `${l.who === 'team' ? 'team' : 'you'}: ${l.text}`).join('\n') }

  private serial<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const run = (this.chain.get(id) ?? Promise.resolve()).catch(() => undefined).then(fn)
    this.chain.set(id, run)
    return run
  }

  private line(t: Stored, l: Omit<TalkLine, 'id' | 'at'>) {
    const now = this.now()
    t.lines.push({ ...l, id: `${t.id}-${t.lines.length}${crypto.randomBytes(2).toString('hex')}`, at: now, text: clip(l.text, LINE_MAX) })
    if (t.lines.length > MAX_LINES) t.lines.splice(0, t.lines.length - MAX_LINES)
    t.lastAt = now
  }

  /** The person opened the room. A next move gets its proposal now, from the facts, once. */
  markOpen(id: string): Talk | null {
    const t = this.get(id)
    if (!t) return null
    if (!t.opened) { t.opened = true; this.changed() }
    if (t.propose && t.state === 'open') {
      delete t.propose
      this.save()
      void this.serial(id, () => this.propose(t))
    }
    return this.view(id)
  }

  private async propose(t: Stored) {
    const m = tr(M)
    this.thinking.add(t.id)
    this.d.onChange?.()
    let r: Reply | null = null
    try {
      if (this.d.model) r = parseReply(await withLang(t.lang, () => this.d.model!(m.nextPrompt({ shipped: t.headline, project: t.projectName ?? '', facts: t.facts.join('\n'), context: this.context(t).text, lang: LANG_NAMES[t.lang] ?? t.lang }), REPLY_SCHEMA)))
    } catch (e) { console.error('[talks] propose', (e as Error).message) }
    this.thinking.delete(t.id)
    this.line(t, { who: 'team', role: t.role, text: (r && spokenLine(r.line)) || withLang(t.lang, () => tr(M).nextFallback) })
    if (r) await this.offer(t, r)
    this.changed()
  }

  /** The digest the room's model reads (server/talks-context.ts), rebuilt every few minutes. */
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
   *  action another session already covers is not offered: the team says who has it and offers that session. */
  private async offer(t: Stored, r: Reply) {
    const sessions = this.context(t).sessions
    let session = r.exit === 'session' ? sessions.find((x) => x.id === r.session || (r.session.length >= 6 && x.id.startsWith(r.session))) : undefined
    const said = t.lines.filter((l) => l.who === 'you').length
    let action = clip(r.action, 120)
    if (action) {
      const probe = { headline: action, facts: [] as string[], projectId: t.projectId }
      const h = await this.inHand(probe, this.buildContext(probe), t.lang).catch(() => null)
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
  }

  /** The person spoke (or typed, or tapped an option). The team answers; an option settles an agreement or a fork. */
  async say(id: string, raw: any): Promise<Talk> {
    const m = tr(M)
    const t = this.get(id)
    if (!t) throw new Error(m.notFound)
    if (t.state !== 'open' || this.settling.has(id)) throw new Error(m.notOpen)
    const option = typeof raw?.option === 'string' ? t.options?.find((o) => o.id === raw.option) : undefined
    // An option on a topic an agent brought (a pushback, a « we need to talk », a next step) is an action: it goes to
    // weevboss at once.
    if (option && !option.setting && ACTION_KINDS.includes(t.kind)) return this.act(id, { to: 'action', text: option.label })
    const text = option ? option.label : clip(String(raw?.text ?? ''), LINE_MAX)
    if (!text) throw new Error(m.emptyLine)
    this.line(t, { who: 'you', text, via: option ? 'text' : raw?.via === 'voice' ? 'voice' : 'text' })
    if (!t.opened) t.opened = true
    this.changed()
    if (option && ['agree', 'fork', 'idea', 'pattern', 'worth'].includes(t.kind)) {
      this.line(t, { who: 'team', role: t.role, text: t.kind === 'fork' ? m.forkChoseLine(option.label) : m.choseLine(option.label) })
      await this.settle(id, option.id)
      return this.view(id)!
    }
    return this.serial(id, async () => {
      // Wrapped up (or set aside) while this line waited its turn: no answer after the recap.
      if (t.state !== 'open' || this.settling.has(id)) return this.view(id)!
      this.thinking.add(id)
      this.d.onChange?.()
      let r: Reply | null = null
      const pending = t.exits?.action
      try {
        if (this.d.model) {
          const prompt = m.roomPrompt({ role: m.roleName(t.role) || t.role, persona: m.persona(t.role), headline: t.headline, facts: t.facts.join('\n'), context: this.context(t, text).text, pending: pending ?? '', thread: this.thread(t), lang: LANG_NAMES[t.lang] ?? t.lang })
          r = parseReply(await this.d.model(prompt, REPLY_SCHEMA))
        }
      } catch (e) { console.error('[talks] room', (e as Error).message) }
      this.thinking.delete(id)
      // The person said yes to the action on the table: it goes to weevboss, no more talk.
      const go = r?.go ? clip(r.action || pending || '', 120) : ''
      if (go) return this.act(id, { to: 'action', text: go }, { said: true })
      this.line(t, { who: 'team', role: t.role, text: (r && spokenLine(r.line)) || m.fallbackLine })
      if (r) await this.offer(t, r)
      this.changed()
      return this.view(id)!
    })
  }

  /** Fast exit: an action (or the talk itself) handed to weevboss as the person's message, a request in the ledger;
   *  the talk is settled with it. said: the person already said yes aloud (their line is in the room). */
  async act(id: string, a: TalkAct, o: { said?: boolean } = {}): Promise<Talk> {
    const m = tr(M)
    const t = this.get(id)
    if (!t) throw new Error(m.notFound)
    if (t.state !== 'open' || this.settling.has(id)) throw new Error(m.notOpen)
    if (!this.d.act) throw new Error(m.noBoss)
    const boss = a.to === 'boss'
    const action = boss ? '' : clip(String(a.text ?? t.exits?.action ?? ''), 160)
    if (!boss && !action) throw new Error(m.emptyLine)
    this.settling.add(id)
    try {
      const said = boss ? m.bossSaid(t.headline) : action
      const brief = m.actBrief({ headline: t.headline, project: t.projectName ?? t.projectId ?? '', thread: this.thread(t).split('\n').slice(-8).join('\n'), boss, id: t.id })
      await this.d.act(said, brief)
      if (!o.said) this.line(t, { who: 'you', text: boss ? m.bossLine : action, via: 'text' })
      if (!t.opened) t.opened = true
      t.outcome = { at: this.now(), summary: boss ? m.bossSummary : m.sentSummary(action), decisions: [], asks: boss ? [] : [{ text: action }], purpose: [], ...(boss ? { boss: true } : { sent: action }), written: [m.placeBoss] }
      t.state = 'settled'
      delete t.exits
      this.changed()
      return this.view(id)!
    } finally { this.settling.delete(id) }
  }

  /** Sets a talk aside: it leaves the stream and never comes back (its topic stays in the history). */
  aside(id: string): boolean {
    const t = this.get(id)
    if (!t || t.state !== 'open') return false
    t.state = 'faded'
    this.changed()
    return true
  }

  /** Wraps the talk up: what the person decided, asked or set, written where it belongs; the recap in the room. */
  async settle(id: string, picked?: string): Promise<Talk> {
    const m = tr(M)
    const t = this.get(id)
    if (!t) throw new Error(m.notFound)
    if (t.state !== 'open' || this.settling.has(id)) return this.view(id)!
    // Marked before the first await: two devices (or a tap racing « wrap up ») never write it twice.
    this.settling.add(id)
    try { return await this.wrap(t, picked) } finally { this.settling.delete(id) }
  }

  private async wrap(t: Stored, picked?: string): Promise<Talk> {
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
    if (said.length && this.d.model && !option) {
      try { x = parseExtract(await this.d.model(m.settlePrompt({ headline: t.headline, kind: t.kind, thread: this.thread(t), lang: LANG_NAMES[t.lang] ?? t.lang }), SETTLE_SCHEMA)); read = true } catch (e) { console.error('[talks] settle', (e as Error).message) }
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
    // The last line is the whole ending: what was decided, in one sentence (the room shows nothing under it but a way
    // to close; where it was written stays in the outcome, unsaid).
    if (!option) this.line(t, { who: 'team', role: t.role, text: wrote ? spokenLine(clip(x.summary, 300)) || m.settledLine : m.nothingToWrite })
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

/** A spoken line: no markdown, no quotes around it, one paragraph. */
export function plainLine(s: string): string {
  return String(s ?? '').replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>]+/g, '').replace(/^\s*["“«]\s*|\s*["”»]\s*$/g, '').replace(/\s+/g, ' ').trim()
}

/** The room's line as it is said: no greeting, no name opening it, three sentences at most, one question at most. */
export function spokenLine(s: string): string {
  let t = plainLine(s)
  // « Hey Sam, … », « Hi! », « Salut Sam — … »: nobody greets at every line.
  for (let i = 0; i < 2; i++) t = t.replace(/^(?:hey|hi|hello|hiya|yo|salut|coucou|bonjour|bonsoir)\b[^,.!?:;—–-]{0,24}[,.!?:;—–-]+\s*/i, '') // i18n-ignore : detection vocabulary
  const sentences = t.match(/[^.!?…]+(?:[.!?…]+|$)/g)?.map((x) => x.trim()).filter(Boolean) ?? []
  const out: string[] = []
  let asked = false
  for (const x of sentences) {
    const q = /\?\s*$/.test(x)
    if (q && asked) continue
    asked ||= q
    out.push(x)
    if (out.length === 3) break
  }
  const line = out.join(' ')
  return line ? line[0].toLocaleUpperCase() + line.slice(1) : ''
}

/** What the room's model answers (REPLY_SCHEMA). */
export interface Reply { line: string; action: string; go: boolean; exit: 'none' | 'session' | 'boss'; session: string }
export const REPLY_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['line', 'action', 'go', 'exit', 'session'],
  properties: {
    line: { type: 'string' },
    action: { type: 'string' },
    go: { type: 'boolean' },
    exit: { type: 'string', enum: ['none', 'session', 'boss'] },
    session: { type: 'string' },
  },
}
export function parseReply(raw: string): Reply {
  let o: any = null
  const text = String(raw ?? '').trim()
  try { o = JSON.parse(text) } catch {
    const j = /\{[\s\S]*\}/.exec(text)
    if (j) try { o = JSON.parse(j[0]) } catch { /* not JSON */ }
  }
  // A model that answered in plain words: its words are the line, nothing else.
  if (!o || typeof o !== 'object') return { line: text, action: '', go: false, exit: 'none', session: '' }
  const str = (x: unknown) => (typeof x === 'string' ? x.trim() : '')
  return { line: str(o.line), action: plainLine(str(o.action)), go: o.go === true, exit: o.exit === 'session' || o.exit === 'boss' ? o.exit : 'none', session: str(o.session) }
}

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
  /** A tap or a word that speaks for the person: only a signed-in browser (server/boss-door.ts speaksForUser). */
  speaksForUser: (req: http.IncomingMessage) => boolean
  /** Projects and their last activity (the calm rules for a talk an agent brings). */
  projects: () => CalmState['projects']
  /** The calling agent's name (http.ts trustedFrom). */
  from: (req: http.IncomingMessage, body: any) => string | undefined
}

export function talksRoutes(talks: Talks, json: Json, readBody: ReadBody, d: TalksRoutesDeps): [string, RegExp, Handler][] {
  const id = (raw: string) => { try { return decodeURIComponent(raw) } catch { return raw } }
  const langOf = (url: URL) => url.searchParams.get('lang') ?? undefined
  const run = async (res: http.ServerResponse, known: boolean, fn: () => unknown) => {
    if (!known) return json(res, 404, { error: tr(M).notFound })
    try { json(res, 200, (await fn()) ?? { ok: true }) } catch (e) { json(res, 400, { error: (e as Error).message }) }
  }
  const person = (req: http.IncomingMessage, res: http.ServerResponse) => {
    if (d.speaksForUser(req)) return true
    json(res, 403, { error: tr(M).personOnly })
    return false
  }
  return [
    ['GET', /^\/api\/talks$/, (req, res) => (isLocal(req) ? json(res, 200, { talks: talks.open().map((t) => talks.card(t)) }) : json(res, 403, { error: tr(M).localOnly }))],
    // weevils talk: this machine only, never an automation's run, signed with the caller's name.
    ['POST', /^\/api\/talks\/post$/, async (req, res, url) => {
      const b = await readBody(req)
      if (!isLocal(req) || jailedPeer(req.socket)) return json(res, 403, { error: tr(M).localOnly })
      await run(res, true, () => withLang(langOf(url), async () => ({ talk: talks.card(await talks.bring(b, d.from(req, b) ?? 'weevboss', d.projects())) })))
    }],
    ['GET', /^\/api\/talks\/([^/]+)$/, (_req, res, _u, [raw]) => run(res, talks.has(id(raw)), () => talks.view(id(raw)))],
    // Opening and setting aside say nothing in the person's name: any signed-in device (a capture included).
    ['POST', /^\/api\/talks\/([^/]+)\/open$/, async (_req, res, _u, [raw]) => {
      await run(res, talks.has(id(raw)), () => talks.markOpen(id(raw)))
    }],
    ['POST', /^\/api\/talks\/([^/]+)\/say$/, async (req, res, url, [raw]) => {
      const b = await readBody(req)
      if (!person(req, res)) return
      await run(res, talks.has(id(raw)), () => withLang(langOf(url), () => talks.say(id(raw), b)))
    }],
    ['POST', /^\/api\/talks\/([^/]+)\/act$/, async (req, res, url, [raw]) => {
      const b = await readBody(req)
      if (!person(req, res)) return
      await run(res, talks.has(id(raw)), () => withLang(langOf(url), () => talks.act(id(raw), { to: b?.to === 'boss' ? 'boss' : 'action', ...(typeof b?.text === 'string' ? { text: b.text } : {}) })))
    }],
    ['POST', /^\/api\/talks\/([^/]+)\/settle$/, async (req, res, url, [raw]) => {
      if (!person(req, res)) return
      await run(res, talks.has(id(raw)), () => withLang(langOf(url), () => talks.settle(id(raw))))
    }],
    ['POST', /^\/api\/talks\/([^/]+)\/later$/, async (_req, res, _u, [raw]) => {
      await run(res, talks.has(id(raw)), () => ({ ok: talks.aside(id(raw)) }))
    }],
  ]
}

export { KINDS }
