// Tempo, wired: reads every meter of every account and every machine online, keeps the person's choices and the
// bookings of the agents weevils started, answers the app (GET/POST /api/tempo), admits each new agent (core.ts
// create(), the one door every start goes through) and tells weevboss which queued requests to start (core.ts,
// intake wake-ups). The arithmetic is in server/tempo.ts; this file only gathers its inputs and remembers.
//
// The unit (meter percent per agent-hour, per plan and model) is learned here from what the meters do while agents
// work on every machine: each tick counts the agents working on every machine of the snapshot (sub-agents included),
// by account and model; two readings of the same window give the meter's rise over the hours worked meanwhile. An
// account-wide meter is never divided by one machine's spend any more.

import { explicitTiming } from './request-handling.ts'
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
  TempoStore, adjustSeats, admit, baseSeatsOf, book, brakes, effortOf, estimatePct, learnRate, mainMeter, modeSeats, namedModelOf, placeStart, plan,
  providerError, ratesOf, refill, relax, seatsNow, seatsOf, todayOf,
  type Account, type Backoff, type Booking, type Bucket, type MachineSeats, type MeterRead, type PlannedStart, type Queued, type RateSample, type Refusal, type RepoState,
  type SeatAdjust, type TempoState,
} from './tempo.ts'

const MIN = 60_000
const HOUR = 3600_000
const DAY = 86400_000
/** Requests about no repo (a question to weevboss, the machine) are weevboss's own queue, on the global mode. */
export const NO_REPO = 'weevboss'
/** A start handed to weevboss and not made yet is forgotten after this (it is raised again later). */
const PENDING_MS = 20 * MIN
/** An agent no longer working this long gives its booking back. */
const IDLE_MS = 2 * MIN
/** Work counted between two ticks, at most (a sleeping server does not count its sleep as work). */
const ACCRUE_MAX = 10 * MIN
/** Samples of the unit kept: four weeks. */
const SAMPLES_MS = 28 * DAY

// ---------------------------------------------------------------- inputs

/** One account's meters as read now (pct null: unreadable now). */
export interface AccountReading {
  provider: Provider
  /** The account's label ('' for the only one). */
  id: string
  plan?: string
  reads: MeterRead[]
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
  held?: (ask: string) => boolean
  /** Count seats from the current snapshot between the less frequent machine capacity reads. */
  localMachine?: string
  dir: string
  accounts: () => Promise<AccountReading[]>
  machines: () => Promise<MachineReading[]>
  /** Every session on every machine (the snapshot). */
  sessions: () => Session[]
  projects: () => { id: string; name: string }[]
  /** The Claude account a session runs under ('' with one account). */
  accountOf?: (s: Session) => string
  /** A line to a running agent (the brake, the resume): typed between its steps. */
  nudge?: (session: string, text: string) => Promise<unknown>
  /** Fable's own cap reached: the agent carries on with Opus. */
  switchModel?: (session: string, model: ClaudeModel) => Promise<unknown>
  /** Dollars spent beyond the plans since a time (fast mode, GPU pods, extra usage): index.ts. */
  paidSince?: (since: number, now: number) => Promise<number> | number
}

// ---------------------------------------------------------------- what a session is, for Tempo

/** The model a session runs, from its settings (a full id or an alias); unknown: Opus (the costlier guess). */
export function modelIdOf(model: string | undefined, tool: string | undefined): ModelId {
  if (tool === 'codex') return 'gpt'
  const m = (model ?? '').toLowerCase()
  if (/fable|mythos/.test(m)) return 'fable'
  if (/haiku/.test(m)) return 'haiku'
  if (/sonnet/.test(m)) return 'sonnet'
  return 'opus'
}
export const providerOf = (tool: string | undefined): Provider => (tool === 'codex' ? 'codex' : 'claude')
/** Agents a working session counts for: itself and its sub-agents still working. */
export const agentsIn = (s: Pick<Session, 'status' | 'subagents'>): number =>
  s.status === 'working' ? 1 + (s.subagents ?? []).filter((a) => a.kind !== 'shell' && a.status === 'working').length : 0

// ---------------------------------------------------------------- the queue, from the request ledger

export interface RepoQueue {
  id: string
  priority: Priority
  queued: { ask: string; since: number; text: string; word: boolean }[]
  /** Agents working in the repo now (any: the person's own, sub-agents). */
  running: number
  /** Since when nothing has run there (null: something runs). */
  freeSince: number | null
}

/** The person's own word on a request: their « now », or a model they named. */
type Timing = Pick<Ask, 'why' | 'text'> & Partial<Pick<Ask, 'quote' | 'more' | 'from'>>
function timingOf(a: Timing) {
  const words = [a.from && a.from !== 'user' ? undefined : (a.quote || a.text), ...(a.more ?? []).filter(m => m.from === 'user').map(m => m.quote)]
  return words.map(w => w && explicitTiming(w)).filter(Boolean).at(-1)
}
export const asksLater = (a: Timing) => (timingOf(a) ?? (a.why === 'you-said-later' ? 'later' : undefined)) === 'later'
export const isWord = (a: Timing) => {
  const timing = timingOf(a)
  return timing ? timing === 'now' : a.why === 'you-said-now' || (a.why !== 'you-said-later' && !!namedModelOf(a.text))
}

/**
 * Each repo's queue: requests never sent (not « later » in the person's own words) and requests whose session was
 * cut; running: every agent working in the repo (any session, its sub-agents). Exported for tests.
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
    const word = isWord(a)
    if (!last) {
      if (asksLater(a)) continue
      r.queued.push({ ask: a.id, since: a.at, text: a.text, word })
    } else if (s?.status === 'interrupted') {
      r.queued.push({ ask: a.id, since: s.interrupted?.at ?? s.lastActivityAt, text: a.text, word })
    }
  }
  for (const s of sessions) {
    if (!s.projectId) continue
    const r = repos.get(s.projectId)
    if (!r) continue
    if (s.status === 'working') r.running += agentsIn(s)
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

export const BRAKE_TEXT =
  'Tempo: the provider reports that this subscription is exhausted. Finish the step you are on, write in two lines where you stopped and what is left, then end your turn. You will be told to carry on when the window reopens.' // i18n-ignore: model context
export const RESUME_TEXT = 'Tempo: the window has room again. Carry on where you stopped.' // i18n-ignore: model context

export interface IntakeStart extends PlannedStart {
  mode: TempoMode
  project: string
}
export type AdmitResult =
  | { ok: true; booking: string; provider: Provider; model: ModelId; claudeModel: ClaudeModel | null; effort: Effort | null; kind: TaskKind }
  | { ok: false; why: Refusal | 'hold'; retryAt: number | null }

/** One window's last live reading, with the work counted up to it (cum: hours per model since weevils started counting). */
interface LastRead {
  pct: number
  resetsAt: number | null
  at: number
  cum: Partial<Record<ModelId, number>>
}

interface Saved {
  bookings: Booking[]
  paused: { ask: string; session: string; repo: string; kind: TaskKind; at: number }[]
  backoff: Partial<Record<Provider, Backoff>>
  adjust: Record<string, SeatAdjust>
  /** Hours worked per account (provider:id) and model, since weevils started counting. */
  cum: Record<string, Partial<Record<ModelId, number>>>
  /** Hours worked per account, day (UTC) and model: the last 8 days (estimates a meter never read). */
  days: Record<string, Record<string, Partial<Record<ModelId, number>>>>
  /** Each account's last live reading per window. */
  last: Record<string, Partial<Record<MeterWindow, LastRead>>>
  /** The unit's samples: a meter's rise over the work done meanwhile. */
  samples: (RateSample & { at: number })[]
  accruedAt: number
  /** Provider errors already counted, by session (its interruption time). */
  errors: Record<string, number>
  /** Money spent beyond the plans this month (UTC month), and up to when it was counted. */
  money: { month: string; usd: number; at: number }
}

const accKey = (provider: Provider, id: string) => `${provider}:${id}`
const monthOf = (t: number) => new Date(t).toISOString().slice(0, 7)
const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10)
const addHours = (into: Partial<Record<ModelId, number>>, model: ModelId, h: number) => void (into[model] = (into[model] ?? 0) + h)
const minus = (a: Partial<Record<ModelId, number>>, b: Partial<Record<ModelId, number>>) => {
  const out: Partial<Record<ModelId, number>> = {}
  for (const [m, x] of Object.entries(a)) {
    const d = (x ?? 0) - (b[m as ModelId] ?? 0)
    if (d > 0) out[m as ModelId] = d
  }
  return out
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
    this.s = { bookings: [], paused: [], backoff: {}, adjust: {}, cum: {}, days: {}, last: {}, samples: [], accruedAt: 0, errors: {}, money: { month: '', usd: 0, at: 0 } }
    try {
      const j = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      if (j && typeof j === 'object') this.s = { ...this.s, ...j }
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

  async readyForStart() {
    if (!this.last) await this.tick()
  }

  private refreshing?: Promise<TempoView>
  /** Held starts share one read across all lanes, including the first retry after a restart. */
  async refreshForStart(now = Date.now()) {
    if (!this.last || now - this.last.at >= 15_000) await this.tick(now)
  }

  tick(now = Date.now()): Promise<TempoView> {
    return this.refreshing ??= this.refresh(now).finally(() => { this.refreshing = undefined })
  }

  /** Every 2 minutes: the work done since the last tick, the meters of every account, the unit learned, the machines'
   *  seats, the provider errors, the money; the view recomputed. */
  private async refresh(now: number): Promise<TempoView> {
    this.accrue(now)
    const [acc, mach] = await Promise.all([this.d.accounts().catch(() => null), this.d.machines().catch(() => null)])
    if (acc) this.accounts = this.accountsOf(acc, now)
    if (mach) {
      this.machines = mach.map((m) => {
        const base = baseSeatsOf(m)
        const adj = adjustSeats(this.s.adjust[m.id], { hot: m.online && m.hot, base, now })
        this.s.adjust[m.id] = adj
        return { id: m.id, name: m.name, online: m.online, cores: m.cores, memGb: m.memGb, ...(m.baseMemGb != null ? { baseMemGb: m.baseMemGb } : {}), gentle: m.gentle, working: m.working, adjust: adj.adjust }
      })
    }
    this.watchErrors(now)
    await this.countMoney(now)
    this.settle(now)
    this.save()
    this.last = this.compute(now)
    return this.last
  }

  /** The agents working on every machine since the last tick, counted by account and model (sub-agents included). */
  private accrue(now: number) {
    const dt = this.s.accruedAt ? Math.min(ACCRUE_MAX, Math.max(0, now - this.s.accruedAt)) / HOUR : 0
    this.s.accruedAt = now
    if (dt <= 0) return
    const day = dayOf(now)
    for (const s of this.d.sessions()) {
      const n = agentsIn(s)
      if (!n) continue
      const provider = providerOf(s.tool)
      const key = accKey(provider, provider === 'claude' ? (this.d.accountOf?.(s) ?? '') : '')
      const model = modelIdOf(s.settings?.model, s.tool)
      addHours((this.s.cum[key] ??= {}), model, n * dt)
      addHours(((this.s.days[key] ??= {})[day] ??= {}), model, n * dt)
    }
    const keep = new Set(Array.from({ length: 8 }, (_, i) => dayOf(now - i * DAY)))
    for (const k of Object.keys(this.s.days)) for (const d of Object.keys(this.s.days[k])) if (!keep.has(d)) delete this.s.days[k][d]
  }

  /** The hours worked on an account over the last 7 days. */
  private weekHours(key: string, now: number): Partial<Record<ModelId, number>> {
    const out: Partial<Record<ModelId, number>> = {}
    const days = this.s.days[key] ?? {}
    for (let i = 0; i < 7; i++) for (const [m, h] of Object.entries(days[dayOf(now - i * DAY)] ?? {})) addHours(out, m as ModelId, h ?? 0)
    return out
  }

  /** The accounts as Tempo counts them: each window's percent (live, or estimated), the unit learned from every machine. */
  private accountsOf(list: AccountReading[], now: number): Account[] {
    // New live readings first: each against the last one of the same window gives a sample of the unit.
    for (const m of list) {
      const key = accKey(m.provider, m.id)
      const cum = { ...(this.s.cum[key] ?? {}) }
      const last = (this.s.last[key] ??= {})
      for (const r of m.reads) {
        if (r.pct == null) continue
        const prev = last[r.window]
        const same = prev && (prev.resetsAt == null || r.resetsAt == null || Math.abs(prev.resetsAt - r.resetsAt) < HOUR)
        if (prev && same && r.at > prev.at) {
          const hours = minus(cum, prev.cum)
          if (Object.keys(hours).length && r.pct >= prev.pct) this.s.samples.push({ provider: m.provider, window: r.window, ...(m.plan ? { plan: m.plan } : {}), dPct: r.pct - prev.pct, hours, at: now })
        }
        if (!prev || r.at > prev.at || !same) last[r.window] = { pct: r.pct, resetsAt: r.resetsAt, at: r.at, cum }
      }
    }
    this.s.samples = this.s.samples.filter((x) => now - x.at < SAMPLES_MS).slice(-600)
    return list.map((m) => {
      const key = accKey(m.provider, m.id)
      // The unit is learned per provider and plan (two accounts on the same plan teach each other).
      const mine = this.s.samples.filter((x) => x.provider === m.provider && (x.plan ?? '') === (m.plan ?? ''))
      const learned: Partial<Record<MeterWindow, number | null>> = {
        week: learnRate(mine.filter((x) => x.window === 'week')),
        five: learnRate(mine.filter((x) => x.window === 'five')),
        fable: learnRate(mine.filter((x) => x.window === 'fable'), { fable: 1 }),
      }
      const rates = ratesOf(m.provider, m.plan, learned)
      const meters: Account['meters'] = {}
      const cum = this.s.cum[key] ?? {}
      for (const w of ['week', 'five', 'fable'] as MeterWindow[]) {
        const read = m.reads.find((r) => r.window === w) ?? null
        const lr = this.s.last[key]?.[w]
        const last: MeterRead | null = lr ? { window: w, pct: lr.pct, resetsAt: lr.resetsAt, at: lr.at } : null
        if (!read && !last && w !== 'week') continue
        if (w === 'fable' && m.provider !== 'claude') continue
        let workPct = 0
        if (!read || read.pct == null) {
          // Unreadable: the work since the last reading at the learned rate; never read: the last 7 days' work.
          const since = lr ? minus(cum, lr.cum) : this.weekHours(key, now)
          for (const [model, x] of Object.entries(since)) workPct += (x ?? 0) * (rates[w][model as ModelId] ?? 0)
        }
        meters[w] = estimatePct({ read, last, workPct, window: w, now })
      }
      const activity = this.weekHours(key, now)
      for (const model of Object.keys(activity) as ModelId[]) activity[model] = activity[model]! / (7 * 24)
      return { provider: m.provider, id: m.id, ...(m.plan ? { plan: m.plan } : {}), meters, rates, activity }
    })
  }

  /** A session newly cut by its provider (a limit, an API error): that provider's agents are halved. */
  private watchErrors(now: number) {
    for (const s of this.d.sessions()) {
      const cut = s.interrupted
      if (!cut || (cut.reason !== 'quota' && cut.reason !== 'api') || now - cut.at > 30 * MIN) continue
      if (this.s.errors[s.id] === cut.at) continue
      this.s.errors[s.id] = cut.at
      // A model's own limit is not an outage of the whole provider. Its meter is handled by place/brakes.
      const a = this.accounts.find(a => a.provider === providerOf(s.tool) && a.id === (this.d.accountOf?.(s) ?? ''))
      const scoped = cut.reason === 'quota' && /fable|mythos|opus|sonnet|haiku/i.test(cut.detail ?? '')
      const commonFull = [a?.meters.week, a?.meters.five].some(m => m && m.pct >= 100)
      if (scoped && !commonFull) continue
      this.providerError(providerOf(s.tool), Math.max(cut.at, now - MIN), false)
    }
    for (const [k, at] of Object.entries(this.s.errors)) if (now - at > DAY) delete this.s.errors[k]
  }

  /** Money spent beyond the plans this month: what was spent since the last count, added; a new month starts at 0. */
  private async countMoney(now: number) {
    const month = monthOf(now)
    if (this.s.money.month !== month) this.s.money = { month, usd: 0, at: Math.max(this.s.money.at, Date.parse(`${month}-01T00:00:00Z`)) }
    if (!this.d.paidSince) return
    const since = this.s.money.at || now
    try {
      const usd = await this.d.paidSince(since, now)
      if (Number.isFinite(usd) && usd > 0) this.s.money.usd += usd
      this.s.money.at = now
    } catch {
      /* read again at the next tick */
    }
  }

  private state(now: number): TempoState {
    const mode = this.mode()
    const sessions = this.d.sessions()
    const local = this.d.localMachine
    const machines = local ? this.machines.map(m => ({ ...m, working: sessions.reduce((n, s) =>
      n + (!s.offline && (s.machineId ?? local) === m.id ? agentsIn(s) : 0), 0) })) : this.machines
    const st = { mode, machines }
    const { cap, total } = seatsNow(st)
    this.bucket = refill(this.bucket, mode, cap, now)
    for (const p of Object.keys(this.s.backoff) as Provider[]) {
      const r = relax(this.s.backoff[p], total, now)
      if (r) this.s.backoff[p] = r
      else delete this.s.backoff[p]
    }
    const runningOn: Partial<Record<Provider, number>> = {}
    for (const s of sessions) {
      const n = agentsIn(s)
      if (n) runningOn[providerOf(s.tool)] = (runningOn[providerOf(s.tool)] ?? 0) + n
    }
    return { mode, accounts: this.accounts, machines, bookings: this.s.bookings, bucket: this.bucket, backoff: this.s.backoff, runningOn, now }
  }

  /** Bookings given back: an agent that stopped working, a start weevboss never made. */
  private settle(now: number) {
    const byId = new Map(this.d.sessions().map((s) => [s.id, s]))
    this.s.bookings = this.s.bookings.filter((b) => {
      if (!b.session) return now - b.at < PENDING_MS
      const s = byId.get(b.session)
      if (!s) return now - b.at < PENDING_MS
      if (s.status === 'working') return true
      if (s.lastActivityAt >= b.at && s.status !== 'needs_user') return false
      if (s.status === 'needs_user') return true
      return now - Math.max(s.lastActivityAt, b.at) < IDLE_MS
    })
    this.s.paused = this.s.paused.filter((p) => now - p.at < 7 * DAY)
  }

  private compute(now: number): TempoView {
    const st = this.state(now)
    const mode = st.mode
    const meters: MeterView[] = []
    for (const a of this.accounts) {
      for (const w of ['week', 'five', 'fable'] as MeterWindow[]) {
        const m = a.meters[w]
        if (m) meters.push({ provider: a.provider, account: a.id, window: w, line: LINE[mode], pct: Math.round(Math.max(0, Math.min(100, m.pct))), resetsAt: m.resetsAt, read: m.read, ...(a.plan ? { plan: a.plan } : {}) })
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
      line: main == null ? LINE[mode] : meters[main].line!,
      meters,
      main,
      modes,
      seats: {
        total,
        mode: modeSeats(mode, total),
        working,
        machines: st.machines.map((m) => ({ id: m.id, name: m.name, seats: seatsOf(m), working: m.online ? m.working : 0, online: m.online, gentle: m.gentle })),
      },
      priorities: { ...this.store.choice.priorities },
      money: { capUsd: this.store.choice.moneyCapUsd, spentUsd: Math.round(this.moneySpent() * 100) / 100 },
      at: now,
    }
  }

  /** The view for the app; computed at the first call, then at every tick and every change. */
  async view(now = Date.now()): Promise<TempoView> {
    if (!this.last) await this.tick(now)
    return this.d.localMachine ? this.compute(now) : this.last!
  }

  async setMode(mode: TempoMode, now = Date.now()): Promise<TempoView> {
    this.store.setMode(mode, now)
    if (mode === 'off') this.raised.clear()
    this.bucket = undefined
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
  /** Dollars spent beyond the plans this month. */
  moneySpent(now = Date.now()): number {
    return this.s.money.month === monthOf(now) ? this.s.money.usd : 0
  }
  /** Dollars left this month under the person's cap (0: nothing paid may start). */
  moneyLeft(now = Date.now()): number {
    return Math.max(0, this.store.choice.moneyCapUsd - this.moneySpent(now))
  }

  /** A provider answered with an error or a limit: its agents are halved, then come back one per calm quarter hour. */
  providerError(provider: Provider, now = Date.now(), save = true) {
    const running = this.d.sessions().reduce((n, s) => n + (providerOf(s.tool) === provider ? agentsIn(s) : 0), 0)
    this.s.backoff[provider] = providerError(this.s.backoff[provider], running, now)
    if (save) this.save()
  }

  /** Recheck a planned reservation against the actual model, or book a new brief. */
  admitStart(o: { livePlacement?: boolean; repo: string; tool: Provider; kind?: TaskKind; model?: ClaudeModel; effort?: Effort; ask?: string; word: boolean; stepDue?: boolean; parent?: string }, now = Date.now()): AdmitResult {
    this.settle(now)
    const kind = o.kind ?? 'usual'
    const named = o.tool === 'claude' ? o.model : undefined
    const pending = o.ask ? this.s.bookings.find((b) => b.ask === o.ask && !b.session) : undefined
    const st = this.state(now)
    if (pending) {
      // Keep the paid step, but recheck the actual provider and model with this reservation removed.
      const word = pending.word || o.word
      const others = { ...st, bookings: st.bookings.filter(b => b.id !== pending.id) }
      const place = placeStart(others, { repo: o.repo, kind, named, word, provider: o.tool })
      if (!place) {
        this.cancel(pending.id)
        return { ok: false, why: 'line', retryAt: null }
      }
      const model = place.model
      Object.assign(pending, { kind, model, word, repo: o.repo, provider: o.tool, account: place.a.id, hours: place.hours })
      this.save()
      return { ok: true, booking: pending.id, provider: pending.provider, model, claudeModel: isClaudeModel(model) ? model : null, effort: effortOf(kind, o.effort), kind }
    }
    if (st.mode !== 'off' && !o.word && this.store.priorityOf(o.repo) === 'hold') return { ok: false, why: 'hold', retryAt: null }
    const running = o.parent ? this.d.sessions().reduce((n, s) => n + (s.projectId === o.repo ? agentsIn(s) : 0), 0) : 0
    const wish = { livePlacement: o.livePlacement, repo: o.repo, kind, ...(named ? { named } : {}), word: o.word, provider: o.tool, ...(o.parent ? { parent: o.parent } : {}) }
    const a = admit({ ...st, bucket: o.stepDue ? { ...st.bucket, tokens: Math.max(1, st.bucket.tokens) } : st.bucket, bookings: !o.parent || st.mode === 'off' ? st.bookings : padRepo(st.bookings, o.repo, running, now) }, wish)
    if (!a.ok) return a
    const b: Booking = { id: crypto.randomUUID(), ...(o.ask ? { ask: o.ask } : {}), repo: o.repo, provider: a.provider, account: a.account, model: a.model, kind, hours: a.hours, word: o.word, ...(o.parent ? { parent: o.parent } : {}), at: now }
    const next = book(st, b)
    this.bucket = next.bucket
    this.s.bookings = [...this.s.bookings, b]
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
  /** A start that did not happen after all (the launch failed): its booking and its step given back. */
  cancel(booking: string) {
    const before = this.s.bookings.length
    this.s.bookings = this.s.bookings.filter((x) => x.id !== booking || !!x.session)
    if (this.s.bookings.length !== before) {
      if (this.bucket) this.bucket = { ...this.bucket, tokens: this.bucket.tokens + 1 }
      this.save()
    }
  }

  /**
   * On intake, check actual provider limits (Fable at its own cap carries on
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
        if (booked.has(q.ask) || this.d.held?.(q.ask)) continue
        const raised = this.raised.get(q.ask)
        if (!q.word && raised && now - raised.at < retryAfter(this.mode(), raised.n)) continue
        const named = namedModelOf(q.text)
        queue.push({ ask: q.ask, repo: r.id, since: q.since, kind: paused.get(q.ask)?.kind ?? (named === 'fable' ? 'hard' : 'usual'), ...(named ? { named } : {}), word: q.word })
      }
    }
    for (const p of this.s.paused) {
      if (booked.has(p.ask) || this.d.held?.(p.ask) || queue.some((q) => q.ask === p.ask)) continue
      queue.push({ ask: p.ask, repo: p.repo, since: p.at, kind: p.kind, word: false })
      repos[p.repo] ??= { priority: this.store.priorityOf(p.repo), running: 0, freeSince: null }
    }
    const out = plan({ ...st0, bookings: this.s.bookings }, queue, repos, { newId: () => crypto.randomUUID(), livePlacement: !!this.d.localMachine })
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
      if (s.why !== 'word' && r && now - r.at < retryAfter(this.mode(), r.n)) {
        this.s.bookings = this.s.bookings.filter((x) => !(x.ask === s.ask && !x.session))
        continue
      }
      this.raised.set(s.ask, { at: now, n: (r?.n ?? 0) + 1 })
      res.push({ ...s, mode: this.mode(), project: names.get(s.repo) ?? s.repo })
    }
    for (const [k, r] of this.raised) if (now - r.at > 3 * DAY) this.raised.delete(k)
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

