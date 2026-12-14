// Tempo, wired: reads every meter of every account and every machine online, keeps the person's choices and the
// bookings of the agents weevils started, answers the app (GET/POST /api/tempo), admits each new agent (core.ts
// create(), the one door every start goes through) and tells weevboss which queued requests to start (core.ts,
// intake wake-ups). The arithmetic is in server/tempo.ts; this file only gathers its inputs and remembers.

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Session } from '../shared/api.ts'
import type { Ask } from '../shared/ledger.ts'
import { projectOfAsk } from '../shared/ask-project.ts'
import {
  LINE, MAX_WAIT_MS, TEMPO_MODES, isClaudeModel,
  type ClaudeModel, type Effort, type MeterView, type MeterWindow, type ModelId, type Priority, type Provider, type TaskKind, type TempoMode, type TempoView,
} from '../shared/tempo.ts'
import {
  TempoStore, adjustSeats, baseSeatsOf, book, brakes, effortOf, estimatePct, learnRate, mainMeter, modeSeats, modelOf, namedModelOf, plan, providerError, ratesOf,
  refill, relax, rollDay, seatsNow, seatsOf, todayOf, admit,
  type Account, type Backoff, type Booking, type Bucket, type MachineSeats, type MeterRead, type PlannedStart, type Queued, type RateSample, type Refusal, type RepoState, type SeatAdjust, type TempoState,
} from './tempo.ts'

const MIN = 60_000
const HOUR = 3600_000
/** Requests about no repo (a question to weevboss, the machine) are weevboss's own queue, on the global mode. */
export const NO_REPO = 'weevboss'
/** A start handed to weevboss and not made yet is forgotten after this (it is raised again later). */
const PENDING_MS = 20 * MIN
/** An agent no longer working this long gives its booking back. */
const IDLE_MS = 2 * MIN

// ---------------------------------------------------------------- inputs (read in server/tempo-meters.ts, server/tempo-fleet.ts)

/** One account's meters: what was read now, and the last good reading of each window (to estimate an unreadable one). */
export interface AccountMeters {
  provider: Provider
  /** The account's label ('' for the only one). */
  id: string
  plan?: string
  reads: MeterRead[]
  last: MeterRead[]
}
/** One machine as Tempo counts its seats. */
export interface MachineReading {
  id: string
  name: string
  online: boolean
  cores: number
  memGb: number
  /** Memory its own work takes (everything but agents), GB, when known. */
  baseMemGb?: number
  gentle: boolean
  /** Agents working there now. */
  working: number
  hot: boolean
}

export interface TempoDeps {
  dir: string
  accounts: () => Promise<AccountMeters[]>
  /** Stretches between meter readings with the work done meanwhile on every machine (the last 4 weeks). */
  rateSamples: (now: number) => RateSample[]
  /** Hours of work per model since a time on every machine, for one provider (estimates an unreadable meter). */
  hoursSince?: (provider: Provider, since: number, now: number) => Partial<Record<ModelId, number>>
  /** What an hour of each model weighs against an hour of Opus, measured (dollars per agent-hour); defaults otherwise. */
  modelWeight?: () => Partial<Record<ModelId, number>>
  machines: () => Promise<MachineReading[]>
  sessions: () => Session[]
  projects: () => { id: string; name: string }[]
  /** A line to a running agent (the brake, the resume): typed between its steps. */
  nudge?: (session: string, text: string) => Promise<unknown>
  /** Fable's own cap reached: the agent carries on with Opus. */
  switchModel?: (session: string, model: ClaudeModel) => Promise<unknown>
  /** Dollars spent this month beyond the plans (fast mode, GPU pods, extra usage): server/money.ts. */
  moneySpent?: () => number
}

// ---------------------------------------------------------------- the queue, from the request ledger

export interface RepoQueue {
  id: string
  priority: Priority
  queued: { ask: string; since: number; text: string; word: boolean }[]
  /** Sessions working in the repo now (any: the person's own, sub-agents). */
  running: number
  /** Since when nothing has run there (null: something runs). */
  freeSince: number | null
}

/**
 * Each repo's queue: requests never sent (not « later » in the person's own words) and requests whose session was
 * cut; running: every session working in the repo. Exported for tests.
 */
export function queuesOf(asks: readonly Ask[], sessions: readonly Session[], projects: readonly { id: string; name: string }[], priorityOf: (repo: string) => Priority): RepoQueue[] {
  const byId = new Map(sessions.map((s) => [s.id, s]))
  const repos = new Map<string, RepoQueue>()
  const repo = (id: string) => {
    let r = repos.get(id)
    if (!r) repos.set(id, (r = { id, priority: priorityOf(id), queued: [], running: 0, freeSince: 0 }))
    return r
  }
  for (const a of asks) {
    if (a.kind !== 'task' || a.status === 'done' || a.status === 'dropped') continue
    const r = repo(projectOfAsk(a, projects, byId) ?? NO_REPO)
    const last = a.dispatches.at(-1)
    const s = last ? byId.get(last.session) : undefined
    const word = a.why === 'you-said-now' || !!namedModelOf(a.text)
    if (!last) {
      if (a.why === 'you-said-later') continue
      r.queued.push({ ask: a.id, since: a.at, text: a.text, word })
    } else if (s?.status === 'interrupted') {
      r.queued.push({ ask: a.id, since: s.interrupted?.at ?? s.lastActivityAt, text: a.text, word })
    }
  }
  for (const s of sessions) {
    if (!s.projectId) continue
    const r = repos.get(s.projectId)
    if (!r) continue
    if (s.status === 'working') r.running++
    else r.freeSince = Math.max(r.freeSince ?? 0, s.lastActivityAt)
  }
  for (const r of repos.values()) if (r.running) r.freeSince = null
  return [...repos.values()]
}

/** How long before a start weevboss did not make is asked again: the mode's wait (an hour at least), doubled each time, a day at most. */
export function retryAfter(mode: TempoMode, times: number): number {
  const base = Math.max(HOUR, Number.isFinite(MAX_WAIT_MS[mode]) ? MAX_WAIT_MS[mode] : HOUR)
  return Math.min(24 * HOUR, base * 2 ** Math.max(0, times - 1))
}

// ---------------------------------------------------------------- what the brake and the resume say

const BRAKE_TEXT =
  'Tempo: this subscription reached the line of the current mode. Finish the step you are on, write in two lines where you stopped and what is left, then end your turn. You will be told to carry on when the window reopens.' // i18n-ignore: model context
const RESUME_TEXT = 'Tempo: the window has room again. Carry on where you stopped.' // i18n-ignore: model context

export interface IntakeStart extends PlannedStart {
  mode: TempoMode
  project: string
}
export type AdmitResult =
  | { ok: true; booking: string; provider: Provider; model: ModelId; claudeModel: ClaudeModel | null; effort: Effort | null; kind: TaskKind }
  | { ok: false; why: Refusal | 'hold'; retryAt: number | null }

interface Saved {
  bookings: Booking[]
  paused: { ask: string; session: string; repo: string; kind: TaskKind; at: number }[]
  dayStarts: Record<string, { daysLeft: number; pct: number }>
  backoff: Partial<Record<Provider, Backoff>>
  adjust: Record<string, SeatAdjust>
}

export class TempoService {
  readonly store: TempoStore
  private d: TempoDeps
  private accounts: Account[] = []
  private machines: MachineSeats[] = []
  private s: Saved
  private bucket: Bucket | undefined
  private file: string
  private last: TempoView | null = null
  /** Starts already handed to weevboss: when, and how many times. */
  private raised = new Map<string, { at: number; n: number }>()
  private braked = new Set<string>()
  constructor(d: TempoDeps, env: NodeJS.ProcessEnv = process.env) {
    this.d = d
    this.store = new TempoStore(d.dir, env)
    this.file = path.join(d.dir, 'tempo-state.json')
    this.s = { bookings: [], paused: [], dayStarts: {}, backoff: {}, adjust: {} }
    try {
      const j = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      this.s = { ...this.s, ...j }
    } catch {
      /* first start */
    }
  }

  private save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      const tmp = `${this.file}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(this.s), { mode: 0o600 })
      fs.renameSync(tmp, this.file)
    } catch {
      /* read-only disk */
    }
  }

  mode(): TempoMode {
    return this.store.choice.global
  }
  /** The older readers' mode (request handling, follow-up wake-ups): the global one; weevboss's queue follows it. */
  speedMode(): TempoMode {
    return this.mode()
  }
  globalMode(): TempoMode {
    return this.mode()
  }
  chosenMode(): TempoMode {
    return this.mode()
  }

  /** Every 2 minutes: the meters of every account, the unit learned, the machines' seats; the view recomputed. */
  async tick(now = Date.now()): Promise<TempoView> {
    const [acc, mach] = await Promise.all([this.d.accounts().catch(() => null), this.d.machines().catch(() => null)])
    if (acc) this.accounts = this.accountsOf(acc, now)
    else this.accounts = this.accounts.map((a) => rollDay(a, now))
    for (const a of this.accounts) if (a.dayStart) this.s.dayStarts[`${a.provider}:${a.id}`] = a.dayStart
    if (mach) {
      this.machines = mach.map((m) => {
        const base = baseSeatsOf(m)
        const adj = adjustSeats(this.s.adjust[m.id], { hot: m.online && m.hot, base, now })
        this.s.adjust[m.id] = adj
        return { id: m.id, name: m.name, online: m.online, cores: m.cores, memGb: m.memGb, ...(m.baseMemGb != null ? { baseMemGb: m.baseMemGb } : {}), gentle: m.gentle, working: m.working, adjust: adj.adjust }
      })
    }
    this.settle(now)
    this.save()
    this.last = this.compute(now)
    return this.last
  }

  /** The accounts as Tempo counts them: each window's percent (live, or estimated), the unit learned from every machine. */
  private accountsOf(list: AccountMeters[], now: number): Account[] {
    const samples = this.d.rateSamples(now)
    const weight = this.d.modelWeight?.()
    return list.map((m) => {
      const mine = samples.filter((x) => x.provider === m.provider)
      const learned: Partial<Record<MeterWindow, number | null>> = {
        week: learnRate(mine.filter((x) => x.window === 'week'), weight),
        five: learnRate(mine.filter((x) => x.window === 'five'), weight),
        fable: learnRate(mine.filter((x) => x.window === 'fable'), { fable: 1 }),
      }
      const rates = ratesOf(m.provider, m.plan, learned, weight)
      const meters: Account['meters'] = {}
      for (const w of ['week', 'five', 'fable'] as MeterWindow[]) {
        const read = m.reads.find((r) => r.window === w) ?? null
        const last = m.last.find((r) => r.window === w) ?? null
        if (!read && !last && w !== 'week') continue
        let workPct = 0
        if ((!read || read.pct == null) && last && this.d.hoursSince) {
          const h = this.d.hoursSince(m.provider, last.at, now)
          for (const [model, x] of Object.entries(h)) workPct += (x ?? 0) * (rates[w][model as ModelId] ?? 0)
        }
        meters[w] = estimatePct({ read, last, workPct, window: w, now })
      }
      const key = `${m.provider}:${m.id}`
      return rollDay({ provider: m.provider, id: m.id, ...(m.plan ? { plan: m.plan } : {}), meters, rates, ...(this.s.dayStarts[key] ? { dayStart: this.s.dayStarts[key] } : {}) }, now)
    })
  }

  private state(now: number): TempoState {
    const mode = this.mode()
    const st = { mode, machines: this.machines }
    const { cap, total } = seatsNow(st)
    this.bucket = refill(this.bucket, mode, cap, now)
    for (const p of Object.keys(this.s.backoff) as Provider[]) {
      const r = relax(this.s.backoff[p], total, now)
      if (r) this.s.backoff[p] = r
      else delete this.s.backoff[p]
    }
    const runningOn: Partial<Record<Provider, number>> = {}
    for (const s of this.d.sessions()) if (s.status === 'working') runningOn[s.tool === 'codex' ? 'codex' : 'claude'] = (runningOn[s.tool === 'codex' ? 'codex' : 'claude'] ?? 0) + 1
    return { mode, accounts: this.accounts, machines: this.machines, bookings: this.s.bookings, bucket: this.bucket, backoff: this.s.backoff, runningOn, now }
  }

  /** Bookings given back: an agent that stopped working, a start weevboss never made. */
  private settle(now: number) {
    const byId = new Map(this.d.sessions().map((s) => [s.id, s]))
    this.s.bookings = this.s.bookings.filter((b) => {
      if (!b.session) return now - b.at < PENDING_MS
      const s = byId.get(b.session)
      if (!s) return now - b.at < PENDING_MS
      if (s.status === 'working' || s.status === 'needs_user') return true
      return now - Math.max(s.lastActivityAt, b.at) < IDLE_MS
    })
    this.s.paused = this.s.paused.filter((p) => now - p.at < 7 * 24 * HOUR)
  }

  private compute(now: number): TempoView {
    const st = this.state(now)
    const mode = st.mode
    const meters: MeterView[] = []
    for (const a of this.accounts) {
      for (const w of ['week', 'five', 'fable'] as MeterWindow[]) {
        const m = a.meters[w]
        if (m) meters.push({ provider: a.provider, account: a.id, window: w, pct: Math.round(Math.max(0, Math.min(100, m.pct))), resetsAt: m.resetsAt, read: m.read, ...(a.plan ? { plan: a.plan } : {}) })
      }
    }
    const main = mainMeter(meters, LINE[mode])
    const mainAccount = main == null ? undefined : this.accounts.find((a) => a.provider === meters[main].provider && a.id === meters[main].account)
    const { total, working } = seatsNow(st)
    const modes = Object.fromEntries(
      TEMPO_MODES.map((m) => [m, { line: LINE[m], seats: modeSeats(m, total), today: mainAccount ? todayOf(mainAccount, m, st.bookings, now) : null }]),
    ) as TempoView['modes']
    return {
      mode,
      line: LINE[mode],
      meters,
      main,
      modes,
      seats: {
        total,
        mode: modeSeats(mode, total),
        working,
        machines: this.machines.map((m) => ({ id: m.id, name: m.name, seats: seatsOf(m), working: m.online ? m.working : 0, online: m.online, gentle: m.gentle })),
      },
      priorities: { ...this.store.choice.priorities },
      money: { capUsd: this.store.choice.moneyCapUsd, spentUsd: Math.round((this.d.moneySpent?.() ?? 0) * 100) / 100 },
      at: now,
    }
  }

  /** The view for the app; computed at the first call, then at every tick and every change. */
  async view(now = Date.now()): Promise<TempoView> {
    if (!this.last) await this.tick(now)
    return this.last!
  }

  async setMode(mode: TempoMode, now = Date.now()): Promise<TempoView> {
    this.store.setMode(mode, now)
    this.last = this.compute(now)
    return this.last
  }
  async setPriority(repo: string, p: Priority, now = Date.now()): Promise<TempoView> {
    this.store.setPriority(repo, p, now)
    this.last = this.compute(now)
    return this.last
  }
  async setMoneyCap(usd: number, now = Date.now()): Promise<TempoView> {
    this.store.setMoneyCap(usd, now)
    this.last = this.compute(now)
    return this.last
  }
  priorityOf(repo: string): Priority {
    return this.store.priorityOf(repo)
  }
  /** Dollars left this month under the person's cap (0: nothing paid may start). */
  moneyLeft(): number {
    return Math.max(0, this.store.choice.moneyCapUsd - (this.d.moneySpent?.() ?? 0))
  }

  /** A provider answered with an error or a limit: its agents are halved, then come back one per calm quarter hour. */
  providerError(provider: Provider, now = Date.now()) {
    const running = this.d.sessions().filter((s) => s.status === 'working' && (s.tool === 'codex' ? 'codex' : 'claude') === provider).length
    this.s.backoff[provider] = providerError(this.s.backoff[provider], running, now)
    this.save()
  }

  /**
   * One more agent, at the one door every start goes through (core.ts create): a start Tempo already planned (its
   * request handed to weevboss) takes its booking with the kind weevboss rated; any other needs a seat, a step, room
   * in its repo and under the line, unless it is the person's own word. A Hold repo starts nothing but their word.
   */
  admitStart(o: { repo: string; tool: Provider; kind?: TaskKind; model?: ClaudeModel; effort?: Effort; ask?: string; word: boolean; parent?: string; text?: string }, now = Date.now()): AdmitResult {
    const mode = this.mode()
    const kind = o.kind ?? 'usual'
    const named = o.model ?? (o.word ? namedModelOf(o.text) : undefined)
    const pending = o.ask ? this.s.bookings.find((b) => b.ask === o.ask && !b.session) : undefined
    if (pending) {
      const model: ModelId = pending.provider === 'codex' ? 'gpt' : (named ?? (pending.model === 'opus' && modelOf(mode, kind) === 'fable' ? 'opus' : modelOf(mode, kind)))
      Object.assign(pending, { kind, model })
      this.save()
      return { ok: true, booking: pending.id, provider: pending.provider, model, claudeModel: isClaudeModel(model) ? model : null, effort: effortOf(kind, o.effort), kind }
    }
    if (!o.word && this.store.priorityOf(o.repo) === 'hold') return { ok: false, why: 'hold', retryAt: null }
    const st = this.state(now)
    const running = this.d.sessions().filter((s) => s.status === 'working' && s.projectId === o.repo).length
    const wish = { repo: o.repo, kind, ...(named ? { named } : {}), word: o.word, provider: o.tool, ...(o.parent ? { parent: o.parent } : {}) }
    const a = admit({ ...st, bookings: padRepo(st.bookings, o.repo, running, now) }, wish)
    if (!a.ok) return a
    const b: Booking = { id: crypto.randomUUID(), ...(o.ask ? { ask: o.ask } : {}), repo: o.repo, provider: a.provider, account: a.account, model: a.model, kind, hours: a.hours, word: o.word, ...(o.parent ? { parent: o.parent } : {}), at: now }
    const next = book(st, b)
    this.bucket = next.bucket
    this.s.bookings = [...next.bookings]
    this.save()
    return { ok: true, booking: b.id, provider: a.provider, model: a.model, claudeModel: isClaudeModel(a.model) ? a.model : null, effort: effortOf(kind, o.effort), kind }
  }

  /** The session a booking became. */
  started(booking: string, session: string) {
    const b = this.s.bookings.find((x) => x.id === booking)
    if (!b) return
    b.session = session
    this.save()
  }

  /**
   * Once a minute: the brake (agents that would cross the line stop after their step; Fable at its own cap carries on
   * with Opus), the paused ones resumed when there is room, and the queued requests due now, each raised once and
   * again later and later (1 h, 2 h… a day at most) if weevboss could not start it.
   */
  intake(asks: readonly Ask[], now = Date.now()): IntakeStart[] {
    if (!this.last) return []
    this.settle(now)
    const st0 = this.state(now)
    for (const br of brakes(st0)) {
      const b = this.s.bookings.find((x) => x.id === br.booking)
      if (!b?.session || this.braked.has(b.id)) continue
      this.braked.add(b.id)
      if (br.action === 'opus') {
        b.model = 'opus'
        void this.d.switchModel?.(b.session, 'opus')
        continue
      }
      void this.d.nudge?.(b.session, BRAKE_TEXT)
      if (b.ask) this.s.paused.push({ ask: b.ask, session: b.session, repo: b.repo, kind: b.kind, at: now })
      this.s.bookings = this.s.bookings.filter((x) => x.id !== b.id)
    }
    const sessions = this.d.sessions()
    const projects = this.d.projects()
    const queues = queuesOf(asks, sessions, projects, (id) => this.store.priorityOf(id))
    const booked = new Set(this.s.bookings.map((b) => b.ask).filter(Boolean) as string[])
    const paused = new Map(this.s.paused.map((p) => [p.ask, p]))
    const queue: Queued[] = []
    const repos: Record<string, RepoState> = {}
    for (const r of queues) {
      repos[r.id] = { priority: r.priority, running: r.running, freeSince: r.freeSince }
      for (const q of r.queued) {
        if (booked.has(q.ask)) continue
        const named = namedModelOf(q.text)
        queue.push({ ask: q.ask, repo: r.id, since: q.since, kind: paused.get(q.ask)?.kind ?? (named === 'fable' ? 'hard' : 'usual'), ...(named ? { named } : {}), word: q.word })
      }
    }
    for (const p of this.s.paused) {
      if (booked.has(p.ask) || queue.some((q) => q.ask === p.ask)) continue
      queue.push({ ask: p.ask, repo: p.repo, since: p.at, kind: p.kind, word: false })
      repos[p.repo] ??= { priority: this.store.priorityOf(p.repo), running: 0, freeSince: null }
    }
    const st = { ...st0, bookings: this.s.bookings }
    const out = plan(st, queue, repos, { newId: () => crypto.randomUUID() })
    this.bucket = out.state.bucket
    this.s.bookings = [...out.state.bookings]
    const names = new Map(projects.map((p) => [p.id, p.name]))
    const res: IntakeStart[] = []
    for (const s of out.starts) {
      const p = paused.get(s.ask)
      if (p) {
        // Resumed in its own session, which keeps its booking.
        const b = this.s.bookings.find((x) => x.ask === s.ask && !x.session)
        if (b) b.session = p.session
        this.s.paused = this.s.paused.filter((x) => x.ask !== s.ask)
        this.braked.delete(b?.id ?? '')
        void this.d.nudge?.(p.session, RESUME_TEXT)
        continue
      }
      const r = this.raised.get(s.ask)
      if (r && now - r.at < retryAfter(this.mode(), r.n)) {
        this.s.bookings = this.s.bookings.filter((x) => !(x.ask === s.ask && !x.session))
        continue
      }
      this.raised.set(s.ask, { at: now, n: (r?.n ?? 0) + 1 })
      res.push({ ...s, mode: this.mode(), project: names.get(s.repo) ?? s.repo })
    }
    for (const [k, r] of this.raised) if (now - r.at > 3 * 86400_000) this.raised.delete(k)
    this.save()
    this.last = this.compute(now)
    return res
  }
}

/** Bookings padded so the repo counts every agent working there, not only the ones weevils booked. */
function padRepo(bookings: readonly Booking[], repo: string, running: number, now: number): Booking[] {
  const have = bookings.filter((b) => b.repo === repo && b.at <= now).length
  if (running <= have) return [...bookings]
  const pad: Booking[] = Array.from({ length: running - have }, (_, i) => ({ id: `pad-${i}`, repo, provider: 'claude', account: '\u0000', model: 'sonnet', kind: 'light', hours: 0, word: false, at: now }))
  return [...bookings, ...pad]
}
