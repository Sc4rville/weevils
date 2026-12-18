// weevboss as stateless turns (server/boss-view.ts builds what each turn sees). One message = one `claude -p` run in the
// orchestrator's folder (same CLAUDE.md, same tools: Bash, weevils, Read…), launched in a tmux pane so it survives a
// restart of weevilsd. Messages that arrive during a turn wait their turn here, persisted on disk.

import { speedMode } from './request-handling.ts'
import { parseSigned } from './authors.ts'
import { withoutContext } from './setup.ts'
import { maintenanceOnly, repairOnly, wakeContext, type Waiting, type WakeEvent } from './boss-wakeups.ts'
import { recentTail, turnWeight } from './boss-live.ts'
import { bossPolicy, type BossPolicy, type Complexity } from './boss-policy.ts'
import { bossTiming } from './boss-timing.ts'
import { OutboxDeferred } from './outbox.ts'
import { tr } from './i18n.ts'
import ModelM from './i18n/model-controls.ts'
import fs from 'node:fs'
import { detectLang } from '../shared/detect-lang.ts'
import path from 'node:path'
import { CLAUDE_DIR, DATA_DIR, ORCH_DIR } from './config.ts'
import { BossJournal, BossSummaries, buildView, groupKey, GROUP, recall, tokensOf, type Summarize, type ViewState } from './boss-view.ts'

export const BOSS_DIR = path.join(DATA_DIR, 'boss')
/** On by default; WEEVILS_BOSS_TURNS=0 keeps the former single interactive conversation. */
export const BOSS_TURNS = process.env.WEEVILS_BOSS_TURNS !== '0'
/** Size of the view each turn receives, in tokens (stable ladder + word-for-word part). */
// The thread's history read on every message (17 Dec: ~30k tokens, most of it old; now ~12k): the ladder of summaries
// gets 40% of it, the latest exchanges word for word the rest.
export const BOSS_VIEW_TOKENS = Math.max(8000, Number(process.env.WEEVILS_BOSS_VIEW_TOKENS ?? 18_000) || 18_000)
/** The claude.ai connectors and MCP servers in weevboss's turns (off: they weigh ~15k tokens on every message). */
export const BOSS_MCP = process.env.WEEVILS_BOSS_MCP === '1'
/** The models weevboss's turns can run on (Claude Code aliases, always the latest of each family) and their efforts. */
const EFFORTS = ['low', 'medium', 'high', 'max']
export const BOSS_MODELS = [
  { id: 'opus', label: 'Opus', efforts: EFFORTS, defaultEffort: 'medium' },
  { id: 'fable', label: 'Fable', efforts: EFFORTS, defaultEffort: 'medium' },
  { id: 'sonnet', label: 'Sonnet', efforts: EFFORTS, defaultEffort: 'medium' },
]
/** weevboss's default when nothing was chosen in the app (Scarville, 2026-11-14: Opus, medium effort). */
export const BOSS_MODEL = process.env.WEEVILS_BOSS_MODEL || 'opus'
export const BOSS_EFFORT = process.env.WEEVILS_BOSS_EFFORT || 'medium'
const readOr = (file: string) => { try { return fs.readFileSync(file, 'utf8') } catch { return '' } }
/** Where Claude Code keeps the orchestrator's transcripts and its memory folder. */
export const orchTranscriptsDir = (claudeDir = CLAUDE_DIR, orchDir = ORCH_DIR) => path.join(claudeDir, orchDir.replace(/[^a-zA-Z0-9]/g, '-'))

/** The weevils subcommands weevboss's instructions call (server/orchestrator.*.md). */
export const BOSS_WEEVILS = ['sessions', 'read', 'recall', 'boss', 'send', 'resume', 'question', 'decisions', 'new', 'do', 'project', 'projects', 'setup', 'config', 'engine', 'memory', 'post', 'show', 'capture', 'link', 'react', 'page', 'pages', 'asks', 'ask', 'goals', 'goal', 'trace', 'mem', 'docs', 'talk', 'talks', 'connector', 'weevbook', 'downloads', 'fetch', 'results', 'work'] as const
/** Keys and secrets weevboss never reads: the ones an automation may not read (server/optimizers.ts), .env files anywhere. */
const SECRET_READS = ['~/.ssh/**', '~/.aws/**', '~/.config/gh/**', '~/.config/weevils/**', '~/.claude.json', '~/.claude/.credentials.json', '~/.netrc', '~/.git-credentials', '~/.npmrc', '~/.docker/config.json', '//**/.env', '//**/.env.*']
/**
 * weevboss's permission profile, the way automations get theirs. In ask mode (the global « Ask me », WEEVILS_SAFE=1) a
 * turn is a `claude -p` run that nobody can answer, so whatever is not allowed here is refused: allowed by name, the weevils
 * subcommands it calls, the read-only tools, the repo list, and edits in its own folder and its memory folder only; no
 * other shell command, no write anywhere else. Denied in every mode: the secrets above and its instructions, which
 * follow the repo. A path rule starting with // is absolute (a bare one is relative to the folder it runs in); Edit
 * rules cover every tool that writes a file.
 */
export function bossPermissions(orchDir = ORCH_DIR, transcripts = orchTranscriptsDir(), platform: NodeJS.Platform = process.platform) {
  return {
    allow: [
      ...BOSS_WEEVILS.flatMap((c) => [`Bash(weevils ${c})`, `Bash(weevils ${c} *)`]),
      'Bash(gh repo list)', 'Bash(gh repo list *)',
      'Read', 'Glob', 'Grep', 'Agent',
      `Edit(/${orchDir}/**)`, `Edit(/${path.join(transcripts, 'memory')}/**)`,
    ],
    deny: [
      ...SECRET_READS.map((p) => `Read(${p})`), ...(platform === 'darwin' ? ['Read(~/Library/Keychains/**)'] : []),
      `Edit(/${path.join(orchDir, 'CLAUDE.md')})`, `Edit(/${path.join(orchDir, 'AGENTS.md')})`, `Edit(/${path.join(orchDir, 'guides')}/**)`,
    ],
  }
}

/** weevboss's guides in a language (server/orchestrator.<lang>.<topic>.md): [topic, file], read by a turn only when its
 *  topic comes up; its core instructions (orchestrator.<lang>.md) list them. */
export function bossGuides(lang: string, dir = import.meta.dirname): [string, string][] {
  const re = new RegExp(`^orchestrator\\.${lang}\\.([a-z-]+)\\.md$`)
  return fs.readdirSync(dir).flatMap((f) => { const m = re.exec(f); return m ? [[m[1], path.join(dir, f)] as [string, string]] : [] }).sort()
}

/**
 * The parts of weevboss's instructions that depend on the permission mode: `<!-- ask-mode -->…<!-- /ask-mode -->` stays
 * when agents ask before acting (its own turns then cannot install, create a repo or touch a folder: it hands that to a
 * session, which asks the user in the app), `<!-- bypass-mode -->…<!-- /bypass-mode -->` stays otherwise.
 */
export function modeSections(text: string, ask: boolean): string {
  return text.replace(/<!-- (ask|bypass)-mode -->\n([\s\S]*?)<!-- \/\1-mode -->\n/g, (_m, mode: string, body: string) => ((mode === 'ask') === ask ? body : ''))
}

/** The hidden blocks at the end of a message (« ⟦weevils — …⟧ »), peeled off so a turn can join them into one. */
export function peelContext(text: string): { text: string; parts: string[] } {
  const parts: string[] = []
  let rest = text
  for (;;) {
    const m = /\s*⟦weevils(?:\s*—\s*)?([^⟧]*)⟧\s*$/.exec(rest)
    if (!m) break
    if (m[1].trim()) parts.unshift(m[1].trim())
    rest = rest.slice(0, m.index)
  }
  return { text: rest.trim(), parts }
}

export interface Queued {
  text: string
  /** Trusted delivery envelope, when available. Quoted signatures do not classify a direct user. */
  authorRole?:'user'|'agent'|'automation'|'server'
  immutableInput?:boolean
  at: number
  tries?: number
  proactive?: boolean
  wakeClaimId?:string
  events?: WakeEvent[]
  /** Capture id of the message in the request ledger (server/boss-ledger.ts). */
  cid?: string
  /** Capture ids of the messages that joined it while it waited (a burst answered by one turn). */
  more?: string[]
  /** Each message of the person it holds, as sent, in order: one turn reads a burst as one, the thread shows every
   *  message waiting as its own (absent: a wake-up, or a queue written by an older version). */
  said?: Said[]
  /** Written before transport. An uncertain launch is reconciled by this exact id, never blindly retried. */
  dispatch?: { id: string; engine: 'claude' | 'codex'; at: number; uncertain?: boolean }
  retryAt?: number
}

/** A message of the person in weevboss's queue: its own identity (the delivery's id when it has one), words and time. */
export interface Said { id: string; text: string; at: number; authorRole?: Queued['authorRole'] }

/** Every capture id a queued turn answers. */
export const queuedCids = (q: Queued | undefined): string[] => (q ? [q.cid, ...(q.more ?? [])].filter((c): c is string => !!c) : [])

interface TurnsState {
  view: ViewState
  /** Session ids of the turns, newest last (bounded). */
  turns: string[]
  queue: Queued[]
  /** When the person stopped a turn (the stop sign), newest last (bounded): the thread shows a « Stopped » line there. */
  stops?: number[]
  model?: string
  effort?: string
  reasoningMode?: 'adaptive' | 'manual'
  effective?: BossPolicy
  deliveries?: string[]
  maintenance?: string[]
  /** When the newest turn started: its block said what moved since the one before (server/boss-work.ts). */
  lastAt?: number
  /** The turn launched last and not seen ending yet: one turn at a time, even across a restart of weevilsd. */
  live?: { id: string; at: number }
}

/** What the server sees of the turn it launched last (server/core.ts pumpTurns). */
export interface TurnSight {
  /** Its tmux pane is listed: the process is there. */
  pane: boolean
  /** Its Stop hook came after its last activity: the reply is written, the process only exits. */
  over: boolean
  /** Its SessionEnd hook came. */
  ended: boolean
  /** When the latest complete tmux listing started (0: none since weevilsd started). */
  listedAt: number
  /** When this weevilsd started: a turn it launched itself has its pane known from its launch. */
  bootAt: number
}
/** A turn never seen again after its launch is let go after this long. */
export const TURN_LOST_MS = 20 * 60_000
/**
 * Whether the turn launched last still runs, so the next message waits for it. Three turns started side by side on
 * 17 Dec, one per quick message, and answered each other in eight messages: right after a restart, or while tmux was
 * being listed, the running turn's pane was not known yet and the old guard read « nothing runs ». A turn launched
 * before this weevilsd started counts as gone only from a listing that started after its launch; until then it is
 * held to be running.
 */
export function turnStillRuns(live: { id: string; at: number } | undefined, s: TurnSight, now: number): boolean {
  if (!live || s.over || s.ended) return false
  if (s.pane) return true
  if (live.at >= s.bootAt || s.listedAt > live.at + 1000) return false
  return now - live.at < TURN_LOST_MS
}

export interface PreparedTurn {
  id: string
  command: string[]
  stableTokens: number
  recentTokens: number
  /** Size of the request ledger's digest joined to the message. */
  ledgerTokens?: number
  /** Size of the live part (date, machines, sessions) joined to the message. */
  liveTokens?: number
  policy?: BossPolicy
  queueMs?: number
  contextMs?: number
  /** Small talk: run at low effort (server/boss-live.ts). */
  fast?: boolean
  /** What the message needs (server/boss-live.ts turnWeight): `chat` also runs on a slim context. */
  weight?: 'chat' | 'ack'
  /** The effort a process started ahead (at the chosen effort) must switch to before it reads the message. */
  liveEffort?: string
  rebuilt: boolean
  /** The whole message as the turn reads it (hidden block included), for a turn started ahead (server/boss-warm.ts). */
  prompt: string
  /** Claude and its flags, without the prompt. */
  args: string[]
  /** What a process started ahead must have been started with to take this message (undefined: a wake-up, never). */
  key?: string
  /** How the turn started: in a process started ahead, or a fresh one (and why). Set by the caller. */
  start?: string
}
export interface BossFrozenContext {stableFile:string;stableText:string;stableTokens:number;recent:string;extras:string;rebuilt:boolean;preparedMs?:number}

/** What a light turn (a greeting, thanks, a word in passing) is told about what it was not given. */
export const LIGHT_TURN = 'a light turn (a greeting or a word in passing): answer in a line or two; your request ledger and the older thread are left out of this turn (weevils asks and weevils recall have them if you need them)' // i18n-ignore: model context, never shown

/** A turn's flags with its id left out: two turns with the same key can run in the same process started ahead. */
export const turnKey = (args: readonly string[], id: string) => JSON.stringify(args.filter((a) => a !== id))

export class BossTurns {
  readonly journal: BossJournal
  readonly summaries: BossSummaries
  private s: TurnsState = { view: {}, turns: [], queue: [] }
  private receiptIds = new Set<string>()
  private readonly file: string
  private warming = false
  /** The head a turn is being prepared for: its text is already read, so nothing joins it any more. */
  private sealed?: Queued

  readonly dir: string
  readonly transcripts: string
  readonly budget: number

  constructor(summarize: Summarize, dir = BOSS_DIR, transcripts = orchTranscriptsDir(), budget = BOSS_VIEW_TOKENS) {
    this.dir = dir
    this.transcripts = transcripts
    this.budget = budget
    this.journal = new BossJournal(transcripts, dir)
    this.summaries = new BossSummaries(dir, summarize)
    this.file = path.join(dir, 'turns.json')
    try { this.s = { view: {}, turns: [], queue: [], ...JSON.parse(fs.readFileSync(this.file, 'utf8')) } } catch { /* first run */ }
    try { for (const line of readOr(path.join(dir, 'input-receipts.jsonl')).split('\n')) { try { const r = JSON.parse(line); if (typeof r.turn === 'string') this.receiptIds.add(r.receipt ?? r.turn) } catch { /* torn record */ } } } catch { /* first run */ }
  }

  private save() {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 })
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.s, null, 1), { mode: 0o600 })
    fs.renameSync(`${this.file}.tmp`, this.file)
  }

  get queue(): readonly Queued[] { return this.s.queue }
  privateTurn(id: string) { return this.s.maintenance?.includes(id) ?? false }
  isTurn(id: string | undefined) { return !!id && this.s.turns.includes(id) }
  /** The turn launched last and not seen ending yet (turnStillRuns). */
  get live(): { id: string; at: number } | undefined { return this.s.live }
  /** That turn is over: the next message can have its turn. */
  turnEnded(id: string) {
    if (this.s.live?.id !== id) return
    delete this.s.live
    this.save()
  }
  lastTurn(): string | undefined { return this.s.turns.at(-1) }
  get stops(): readonly number[] { return this.s.stops ?? [] }
  /** When the newest turn started (none yet: undefined). */
  get lastAt(): number | undefined { return this.s.lastAt }
  noteStop(at: number) {
    if (this.s.stops?.at(-1) === at) return
    this.s.stops = [...(this.s.stops ?? []), at].slice(-20)
    this.save()
  }

  /** The person's messages of the turn that just started, until the thread shows them (in memory: after a restart
   *  the thread simply shows them when the turn writes them). */
  private taking: { said: Said[]; at: number } | undefined
  /** The person's messages that are not in the thread yet, in order: those of the turn starting now (`waits` false),
   *  then those that wait behind it. `shown`: true when the thread already shows these words (then it is forgotten). */
  /** Whether any message of the person is out of the thread right now (cheap: asked at every snapshot). */
  get anyWaiting(): boolean { return !!this.taking || this.s.queue.some((q) => !q.proactive && !!q.said?.length) }
  waiting(shown: (text: string, at: number) => boolean, now = Date.now()): (Said & { waits: boolean })[] {
    if (this.taking) {
      this.taking.said = this.taking.said.filter((m) => !shown(m.text, m.at))
      if (!this.taking.said.length || now - this.taking.at > 90_000) this.taking = undefined
    }
    return [...(this.taking?.said ?? []).map((m) => ({ ...m, waits: false })),
      ...this.s.queue.flatMap(q => q.proactive ? [] : (q.said ?? []).map(m =>
        ({ ...m, authorRole: m.authorRole ?? q.authorRole, waits: true })))]
  }

  /** `id`: the message's own identity (its delivery's id), kept while it waits. */
  enqueue(text: string, cid?: string, events?: WakeEvent[], proactive = false, id?: string, authorRole?:Queued['authorRole']) {
    // The same delivery twice (its id already waits): once.
    if (id && (this.s.deliveries?.includes(id) || this.s.queue.some((q) => q.said?.some((m) => m.id === id)))) return
    if (id) this.s.deliveries = [...(this.s.deliveries ?? []), id].slice(-4000)
    const said: Said[] = !proactive && !events?.length && text.trim() ? [{ id: id ?? crypto.randomUUID(), text, at: Date.now(), ...(authorRole ? { authorRole } : {}) }] : []
    // A burst (dictated in pieces, a precision, « that's my question »): a message that arrives while the previous one
    // still waits joins it, so one turn reads them together and answers once, instead of one reply per piece.
    const last = this.s.queue.at(-1)
    // An agent's message (signed « [from:…] ») is its own turn: never joined to another, nor another to it, so each
    // send shows as its own bubble under its own name (17 Dec: four sends glued into one).
    const human = (x:string,role:Queued['authorRole'])=>role?role==='user':!parseSigned(withoutContext(peelContext(x).text).trim())
    if (!proactive && !events?.length && last && !last.proactive && !last.dispatch && !last.immutableInput && last !== this.sealed && human(text,authorRole) && human(last.text,last.authorRole)) {
      const a = peelContext(last.text)
      const b = peelContext(text)
      const parts = [...new Set([...a.parts, ...b.parts])]
      last.text = [a.text, b.text].filter(Boolean).join('\n') + (parts.length ? ` ⟦weevils — ${parts.join(' — ')}⟧` : '')
      if (cid) last.more = [...(last.more ?? []), cid]
      if (said.length) last.said = [...(last.said ?? []), ...said]
      this.save()
      return
    }
    this.s.queue.push({ text, at: Date.now(),...(authorRole?{authorRole}:{}), ...(cid ? { cid } : {}), ...(events?.length ? { events, proactive,...(proactive&&id?{wakeClaimId:id}:{}) } : {}), ...(said.length ? { said } : {}) })
    this.save()
  }

  /** The first message of the person still waiting for a turn, out of the queue (Claude out: it goes to Codex). */
  takeUser(): Queued | undefined {
    const i = this.s.queue.findIndex((q) => !q.proactive)
    if (i < 0) return undefined
    const [q] = this.s.queue.splice(i, 1)
    if (q === this.sealed) this.sealed = undefined
    this.save()
    return q
  }
  /** A message taken out that could not go: back first in line. */
  putBack(q: Queued) {
    this.s.queue.unshift(q)
    this.save()
  }

  reserveDispatch(q: Queued, id: string, engine: 'claude' | 'codex') {
    if (!this.s.queue.includes(q) || q.dispatch) throw new Error('dispatch already reserved') // i18n-ignore: internal guard
    q.dispatch = { id, engine, at: Date.now() }
    this.save()
  }
  dispatchFailed(q: Queued, safeToRetry: boolean) {
    if (safeToRetry) delete q.dispatch
    else if (q.dispatch) q.dispatch.uncertain = true
    this.save()
  }
  private receipt(q: Queued, turn: string, receipt = turn) {
    if (this.receiptIds.has(receipt)) return
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 })
    // Keep original delivery/capture ids and words when a burst becomes one provider input.
    fs.appendFileSync(path.join(this.dir, 'input-receipts.jsonl'), '\n' + JSON.stringify({ turn, receipt, at: q.at, said: q.said ?? [], captures: queuedCids(q) }) + '\n', { mode: 0o600 })
    this.receiptIds.add(receipt)
  }
  completeUser(q: Queued, turn = q.dispatch?.id) {
    if (turn) this.receipt(q, turn, turn + ':' + (q.said?.[0]?.id ?? q.cid ?? q.at))
    const index = this.s.queue.indexOf(q)
    if (index >= 0) this.s.queue.splice(index, 1)
    if (q === this.sealed) this.sealed = undefined
    this.save()
  }

  /** Input arriving during preparation is still before dispatch: rebuild one burst, with the correction last. */
  mergePrepared(q: Queued): boolean {
    const next = this.s.queue[1]
    if (this.s.queue[0] !== q || q.dispatch || q.proactive || q.immutableInput || !next || next.proactive || next.dispatch || next.immutableInput) return false
    if ((q.authorRole?q.authorRole!=='user':parseSigned(withoutContext(peelContext(q.text).text).trim())) || (next.authorRole?next.authorRole!=='user':parseSigned(withoutContext(peelContext(next.text).text).trim()))) return false
    const a = peelContext(q.text), b = peelContext(next.text)
    const parts = [...new Set([...a.parts, ...b.parts])]
    q.text = [a.text, b.text].filter(Boolean).join('\n') + (parts.length ? ` ⟦weevils — ${parts.join(' — ')}⟧` : '')
    q.more = [...(q.more ?? []), ...queuedCids(next)]
    q.said = [...(q.said ?? []), ...(next.said ?? [])]
    q.events = [...(q.events ?? []), ...(next.events ?? [])]
    this.s.queue.splice(1, 1)
    this.sealed = undefined
    this.save()
    return true
  }

  /** A human message received while an event-only turn was preparing gets the events and the next slot. */
  preferUser() {
    if (!this.s.queue[0]?.proactive) return false
    const index = this.s.queue.findIndex((q) => !q.proactive)
    if (index < 0) return false
    const [event] = this.s.queue.splice(0, 1)
    const [user] = this.s.queue.splice(index - 1, 1)
    if (maintenanceOnly(event.events)) this.s.queue.unshift(event)
    else user.events = [...(user.events ?? []), ...(event.events ?? [])]
    this.s.queue.unshift(user)
    this.save()
    return true
  }

  /** A superseded private review must never take a user message with it. */
  discardRepair(q: Queued) {
    if (q !== this.s.queue[0] || !q.proactive || !repairOnly(q.events)) return
    this.s.queue.shift()
    this.sealed = undefined
    this.save()
  }

  foldEvents(events: WakeEvent[]) {
    if (!events.length || !this.s.queue.length) return
    const q = this.s.queue[0]
    q.events = [...(q.events ?? []), ...events]
    this.save()
  }

  /** The head turn could not start: retried a few times, then dropped (said in the log). */
  failed(e: Error) {
    const q = this.s.queue[0]
    if (!q) return
    if (e instanceof OutboxDeferred) { q.retryAt = e.retryAt; this.sealed = undefined; this.save(); return }
    q.tries = (q.tries ?? 0) + 1
    console.error(`[weevboss] tour refusé (${q.tries}/3) : ${e.message}`)
    if (q.proactive || q.tries >= 3) this.s.queue.shift()
    this.sealed = undefined
    this.save()
  }

  /** The newest handoff note in the orchestrator's memory folder, when recent (the log covers the rest). */
  private handoff(now: number): string {
    const dir = path.join(this.transcripts, 'memory')
    try {
      const files = fs.readdirSync(dir).filter((f) => /^handoff-.*\.md$/.test(f)).map((f) => path.join(dir, f))
      const newest = files.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0]
      if (!newest || now - fs.statSync(newest).mtimeMs > 14 * 86400_000) return ''
      const body = fs.readFileSync(newest, 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '').trim()
      return body ? `## Handoff note (${path.basename(newest)}, written by your former single conversation)\n${body}` : ''
    } catch {
      return ''
    }
  }

  /** The model and effort of the next turns: the app's choice, else the default (never the global Claude Code setting). */
  get model() { return this.s.model || BOSS_MODEL }
  get effort() { return this.s.effort || BOSS_EFFORT }
  private get warmEffort() { return this.reasoningMode === 'adaptive' ? 'medium' : this.effort }
  get reasoningMode(): 'adaptive' | 'manual' { return this.s.reasoningMode ?? (this.s.effort || process.env.WEEVILS_BOSS_EFFORT ? 'manual' : 'adaptive') }

  policy(text: string, complexity?: Complexity) {
    const manual = this.reasoningMode === 'manual' ? { model: this.model, effort: this.effort } : undefined
    return bossPolicy('claude', text, BOSS_MODELS, { model: this.model, effort: this.effort }, manual, complexity)
  }

  /** Sets model and effort for the next turns (a running turn keeps its own), then reads them back from disk. */
  choose(model: string, effort: string, reasoningMode: 'adaptive' | 'manual' = 'manual'): { model: string; effort: string } {
    const m = BOSS_MODELS.find((x) => x.id === model)
    if (!m || !m.efforts.includes(effort)) throw new Error(`unknown model or effort: ${model} ${effort}`) // i18n-ignore
    this.s.model = model
    this.s.effort = effort
    this.s.reasoningMode = reasoningMode
    for (const q of this.s.queue) delete q.retryAt
    this.save()
    const disk = JSON.parse(fs.readFileSync(this.file, 'utf8')) as TurnsState
    if (disk.model !== model || disk.effort !== effort || disk.reasoningMode !== reasoningMode) throw new Error(tr(ModelM).unconfirmed)
    return { model: disk.model, effort: disk.effort }
  }

  /** The model the newest finished turn really ran on, read from its transcript. */
  lastModel(): string | undefined {
    for (const id of [...this.s.turns].reverse().slice(0, 3)) {
      const found = readOr(path.join(this.transcripts, `${id}.jsonl`)).match(/"model":"(claude-[^"]+)"/g)
      if (found?.length) return found[found.length - 1].slice(9, -1)
    }
    return undefined
  }

  /** Slash commands typed in weevboss's thread, in turn mode: model and effort stick to the next turns. */
  command(text: string): boolean {
    const [cmd, value] = text.trim().split(/\s+/)
    if (cmd === '/model' && value) { this.choose(value, this.effort); return true }
    else if (cmd === '/effort' && value) { this.choose(this.model, value); return true }
    // Nothing piles up any more: /compact and /clear rebuild the ladder, keeping only the last exchanges word for word.
    else if (cmd === '/compact' || cmd === '/clear' || cmd === '/new') this.s.view = {}
    else return false
    this.save()
    return true
  }

  /** One view built at a time: a side talk's turn and the main one never rebuild the ladder over each other. */
  private building: Promise<unknown> = Promise.resolve()

  /** The view of the next turn: the stable ladder (system prompt, cached) and the latest exchanges word for word. */
  private view(o: { memory: string; instructions?: string; summaryMs?: number; now?: number }) {
    const run = this.building.then(() => this.buildNow(o))
    this.building = run.catch(() => undefined)
    return run
  }

  private async buildNow(o: { memory: string; instructions?: string; summaryMs?: number; now?: number }) {
    const now = o.now ?? Date.now()
    this.journal.sync()
    const head = [this.handoff(now), o.memory ? `## What weevils remembers about the user (newest first; full list with ids: weevils memory)\n${o.memory}` : ''].filter(Boolean).join('\n\n')
    const instructions = o.instructions ?? readOr(path.join(ORCH_DIR, 'CLAUDE.md'))
    return buildView({ entries: this.journal.entries(), summaries: this.summaries, state: this.s.view, budget: this.budget, dataDir: this.dir, head, instructions, summaryMs: o.summaryMs ?? 0, now })
  }

  /** Same durable view for Codex resume, first turn and Claude. No summary model on the input path. */
  async context(o: { memory: string; instructions?: string; now?: number }) {
    const view = await this.view(o)
    this.save()
    const stable = readOr(view.stableFile)
    const at = stable.indexOf('# Your thread with the user so far')
    return [at >= 0 ? stable.slice(at) : stable, view.recent].filter(Boolean).join('\n\n')
  }
  /** One immutable shared view for a logical operation, including a retry on another engine. */
  async freezeContext(o:{memory:string;instructions?:string;text:string}):Promise<BossFrozenContext>{
    const view=await this.view(o);this.save()
    return{stableFile:view.stableFile,stableText:readOr(view.stableFile),stableTokens:view.stableTokens,recent:turnWeight(o.text)==='chat'?recentTail(view.recent):view.recent,extras:'',rebuilt:view.rebuilt}
  }

  /** Claude and the flags of a turn, without its prompt. */
  private turnArgs(claude: string[], id: string, stableFile: string, model: string, effort: string, proactive: boolean): string[] {
    const [bin, ...flags] = claude
    return [
      bin, ...flags, '-p', '--session-id', id,
      // Date, folder and git state out of the system prompt: the stable prefix stays byte for byte the same.
      '--exclude-dynamic-system-prompt-sections',
      '--append-system-prompt-file', stableFile,
      // Lean by construction: its CLAUDE.md (and the same AGENTS.md for Codex) is already in the cached prefix, not loaded again uncached, no
      // skill listing, and no MCP connectors (Bash, Read, weevils… are what it needs; WEEVILS_BOSS_MCP=1 brings them back).
      // Its permission profile rides along: what it may do with nobody there to answer.
      '--settings', JSON.stringify({ claudeMdExcludes: [path.join(ORCH_DIR, 'CLAUDE.md'), path.join(ORCH_DIR, 'AGENTS.md')], permissions: bossPermissions(ORCH_DIR, this.transcripts) }),
      '--disable-slash-commands',
      ...(BOSS_MCP ? [] : ['--strict-mcp-config']),
      '--model', model,
      '--effort', effort,
      ...(proactive ? ['--max-turns', '12'] : []),
    ]
  }

  /**
   * A turn started ahead of its message (server/boss-warm.ts): the same view and flags the next message would get, so
   * Claude Code has already started when it arrives. Its key says which messages it can take.
   */
  async ahead(o: { id: string; claude: string[]; memory: string; instructions?: string; summaryMs?: number; now?: number }): Promise<{ args: string[]; key: string }> {
    const view = await this.view(o)
    this.save()
    const args = this.turnArgs(o.claude, o.id, view.stableFile, this.model, this.warmEffort, false)
    return { args, key: turnKey(args, o.id) }
  }

  /** Builds the view and the command of the next turn (the head of the queue). */
  async prepare(o: { id: string; claude: string[]; memory: string; frozen?:BossFrozenContext; ledger?: string; live?: string; instructions?: string; summaryMs?: number; now?: number; waiting?: readonly Waiting[]; /** A wake-up writes in the language the person last wrote in (server/core.ts speakerLang). */ speaks?: 'fr' | 'en'; /** The chat behind a « The full chat » link in the message, already read (server/chat-digest.ts). */ chat?: (text: string) => Promise<string> }): Promise<PreparedTurn> {
    const q = this.s.queue[0]
    if (!q) throw new Error('empty queue') // i18n-ignore : internal guard, never shown
    this.sealed = q
    const preparingAt = Date.now()
    const view = o.frozen??await this.view(o)
    if(o.frozen){
      if(!fs.existsSync(view.stableFile))fs.writeFileSync(view.stableFile,o.frozen.stableText,{mode:0o600})
      if(readOr(view.stableFile)!==o.frozen.stableText)throw new Error('Frozen boss context changed') // i18n-ignore: storage invariant
    }
    const { text, parts } = peelContext(q.text)
    // What the message needs, by rule (server/boss-live.ts): ordinary conversation runs at medium effort unless manually pinned, a greeting also on a slim
    // context (the live part and the last exchanges, no ledger): ~20k fewer tokens to read before the first word.
    const weight = !q.proactive && !q.events?.length ? turnWeight(text) : 'full'
    const fast = weight !== 'full'
    const slim = weight === 'chat'
    const said = o.frozen?view.recent:slim ? recentTail(view.recent) : view.recent
    const recent = said ? `the latest exchanges of your thread before this message, word for word, oldest first (ids work with weevils recall)${slim ? ', the last ones only' : ''}:\n${said}` : ''
    // The request ledger's digest (fixed budget): open requests, stale first, goals, the user's rules.
    const ledger = !o.frozen&&!slim && o.ledger?.trim() ? `your request ledger right now (this message is not in it yet):\n${o.ledger.trim()}` : ''
    const light = slim ? LIGHT_TURN : ''
    const eventContext = q.events?.length ? wakeContext(q.events, speedMode(), o.waiting, o.speaks) : ''
    const chat = !o.frozen&&o.chat && text.includes('/t/') ? await o.chat(text).catch(() => '') : ''
    // The person's own message sets the language of the reply (41% of French messages got English back, 8–17 Dec: the
    // tool output, the English instructions and the app locale pulled it): said once, plainly, for this turn.
    const tongue = !q.proactive && text.trim() ? detectLang(text) ?? o.speaks : undefined
    const replyIn = tongue ? `reply in ${tongue === 'fr' ? 'French' : 'English'}, the language of this message, whatever language the tools or the log use` : ''
    // Date, machines and sessions as they are now: what the turn used to fetch with a tool call first (server/boss-live.ts).
    const live = o.frozen?'':o.live?.trim() ?? ''
    const block = [...parts, o.frozen?.extras, eventContext, chat, live, light, ledger, recent, replyIn].filter(Boolean).join(' — ').replace(/⟧/g, ']')
    const prompt = block ? `${text} ⟦weevils — ${block}⟧` : text
    const turns = path.join(this.dir, 'turns')
    fs.mkdirSync(turns, { recursive: true })
    const promptFile = path.join(turns, `${o.id}.txt`)
    fs.writeFileSync(promptFile, prompt, { mode: 0o600 })
    try {
      const old = fs.readdirSync(turns).map((f) => path.join(turns, f))
      old.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs).slice(30).forEach((f) => fs.rmSync(f, { force: true }))
    } catch { /* nothing to tidy */ }
    const policy = this.policy(text || eventContext)
    if (!policy.supported) throw new OutboxDeferred(Date.now() + 60_000, tr(ModelM).invalid)
    const effort = policy.effort
    const args = this.turnArgs(o.claude, o.id, view.stableFile, this.model, effort, !!q.proactive)
    // A process started ahead runs at the chosen effort: adaptive effort changes are acknowledged before the message.
    const key = q.proactive ? undefined : turnKey(this.turnArgs(o.claude, o.id, view.stableFile, this.model, this.warmEffort, false), o.id)
    const liveEffort = effort !== this.warmEffort ? effort : undefined
    // The prompt goes through a file (stdin): no tmux command-length limit, the whole message reaches the turn.
    const command = ['env', ...(BOSS_MCP ? [] : ['ENABLE_CLAUDEAI_MCP_SERVERS=false']), 'bash', '-c', 'f=$1; shift; exec "$@" < "$f"', 'weevboss-turn', promptFile, ...args]
    this.save()
    return { id: o.id, command, prompt, args, policy, queueMs: Math.max(0, preparingAt - q.at), contextMs: Date.now() - preparingAt, ...(key ? { key } : {}), stableTokens: view.stableTokens, recentTokens: tokensOf(said) + tokensOf(text) + tokensOf(eventContext) + tokensOf(chat), ledgerTokens: tokensOf(ledger), liveTokens: tokensOf(live), ...(fast ? { fast, weight: weight as 'chat' | 'ack' } : {}), ...(liveEffort ? { liveEffort } : {}), rebuilt: view.rebuilt }
  }

  /**
   * A side talk's turn (server/side-talks.ts): weevboss once more, beside the main thread. The same view, built the same
   * way, and the same flags as a main turn, so the long stable prefix is read from the prompt cache; its message is the
   * talk's brief, then the same live part, ledger and latest exchanges a main turn reads. It never enters the queue nor
   * the turns' list: its words stay in the side talk. It runs in stream-json (server/side-proc.ts): its words reach the
   * talk while they are written, and a process started ahead can take it (`key`, as a main turn's). `weight` is the
   * person's message's (server/boss-live.ts): small talk at low effort (`liveEffort` for a process started ahead), a
   * greeting without the ledger and the main thread.
   */
  async fork(o: { id: string; claude: string[]; memory: string; brief: string; weight?: 'chat' | 'ack' | 'full'; ledger?: string; live?: string; instructions?: string; summaryMs?: number; now?: number }): Promise<{ args: string[]; key: string; prompt: string; stableTokens: number; liveEffort?: string }> {
    const view = await this.view(o)
    this.save()
    const slim = o.weight === 'chat'
    const recent = !slim && view.recent ? `the latest exchanges of your main thread, word for word, oldest first (ids work with weevils recall):\n${view.recent}` : ''
    const ledger = !slim && o.ledger?.trim() ? `your request ledger right now:\n${o.ledger.trim()}` : ''
    const block = [o.live?.trim() ?? '', slim ? LIGHT_TURN : '', ledger, recent].filter(Boolean).join(' — ').replace(/⟧/g, ']')
    const prompt = block ? `${o.brief} ⟦weevils — ${block}⟧` : o.brief
    const dir = path.join(this.dir, 'side')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, `${o.id}.txt`), prompt, { mode: 0o600 })
    try {
      const old = fs.readdirSync(dir).filter((f) => f.endsWith('.txt')).map((f) => path.join(dir, f))
      old.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs).slice(30).forEach((f) => fs.rmSync(f, { force: true }))
    } catch { /* nothing to tidy */ }
    const policy = this.policy(o.brief, o.weight && o.weight !== 'full' ? 'ordinary' : undefined)
    if (!policy.supported) throw new OutboxDeferred(Date.now() + 60_000, tr(ModelM).invalid)
    const args = this.turnArgs(o.claude, o.id, view.stableFile, this.model, policy.effort, false)
    const key = turnKey(this.turnArgs(o.claude, o.id, view.stableFile, this.model, this.warmEffort, false), o.id)
    return { args, key, prompt, stableTokens: view.stableTokens, ...(policy.effort !== this.warmEffort ? { liveEffort: policy.effort } : {}) }
  }

  /** The flags of a side talk's turn started ahead of its message (same view and flags as the next fork). */
  async forkAhead(o: { id: string; claude: string[]; memory: string; instructions?: string; summaryMs?: number; now?: number }): Promise<{ args: string[]; key: string }> {
    const view = await this.view(o)
    this.save()
    const args = this.turnArgs(o.claude, o.id, view.stableFile, this.model, this.warmEffort, false)
    return { args, key: turnKey(args, o.id) }
  }

  /** The head turn is running: it leaves the queue (returned), its id joins the turns. */
  started(t: PreparedTurn): Queued | undefined {
    if (this.s.queue[0]) this.receipt(this.s.queue[0], t.id)
    const q = this.s.queue.shift()
    this.sealed = undefined
    if (q?.said?.length) this.taking = { said: [...(this.taking?.said ?? []),
      ...q.said.map(m => ({ ...m, authorRole: m.authorRole ?? q.authorRole }))], at: Date.now() }
    this.s.turns = [...this.s.turns, t.id].slice(-2000)
    if (q?.proactive && maintenanceOnly(q.events)) this.s.maintenance = [...(this.s.maintenance ?? []), t.id].slice(-2000)
    this.s.lastAt = Date.now()
    this.s.live = { id: t.id, at: Date.now() }
    this.s.effective = t.policy
    this.save()
    bossTiming(this.dir, t.id, 'claude', 'accepted', { inputAt: q?.at, complexity: t.policy?.complexity, queueMs: t.queueMs, contextMs: t.contextMs })
    fs.appendFileSync(path.join(this.dir, 'metrics.jsonl'), JSON.stringify({ id: t.id, at: Date.now(), stable: t.stableTokens, recent: t.recentTokens, ledger: t.ledgerTokens ?? 0, live: t.liveTokens ?? 0, ...(t.fast ? { fast: true, weight: t.weight } : {}), ...(t.start ? { start: t.start } : {}), proactive: !!q?.proactive, events: q?.events?.map((e) => e.key), rebuilt: t.rebuilt }) + '\n')
    return q
  }

  recall(id: string): string | null {
    this.journal.sync()
    return recall(this.journal.entries(), this.summaries, id)
  }

  /** Between turns: the summaries the next ladder will need, written ahead (Haiku, once per message). */
  async prewarm(deadlineMs = 10 * 60_000) {
    if (this.warming) return
    this.warming = true
    try {
      this.journal.sync()
      const conv = this.journal.entries().filter((e) => e.role !== 'event')
      const lines = conv.slice(0, -2)
      const full = Math.floor(conv.length / GROUP)
      const groups = Array.from({ length: full }, (_, k) => {
        const members = conv.slice(k * GROUP, k * GROUP + GROUP)
        return { key: groupKey(k, members), members }
      })
      await this.summaries.ensure({ lines, groups, days: [] }, Date.now() + deadlineMs)
    } finally {
      this.warming = false
    }
  }

  status() {
    const v = this.s.view
    let stable = 0
    try { if (v.stableFile) stable = tokensOf(fs.readFileSync(v.stableFile, 'utf8')) } catch { /* rebuilt next turn */ }
    return { mode: 'turns' as const, budget: this.budget, stableTokens: stable, rebuilds: v.rebuilds ?? 0, builtAt: v.builtAt, turns: this.s.turns.length, queued: this.s.queue.length, model: this.model, effort: this.effort, reasoningMode: this.reasoningMode, lastLaunch: this.s.effective, uncertainLaunches: this.s.queue.filter(q => q.dispatch).map(q => q.dispatch), lastModel: this.lastModel(), journal: this.journal.entries().length }
  }
}
