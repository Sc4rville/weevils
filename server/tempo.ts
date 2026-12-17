// Tempo's arithmetic, every number named in shared/tempo.ts (docs/product/tempo.md). Pure: the meters, the machines
// and the sessions are read elsewhere (server/tempo-service.ts) and handed in; nothing here reads a file or a clock.
//
// A brief reserves only work before the relevant reset. The background planner also distributes
// work between projects. Explicit starts skip forecasting and go straight to live limits.

import fs from 'node:fs'
import path from 'node:path'
import {
  BOOK_HOURS, CALM_MIN, CORES_PER_SEAT, CPU_KEEP, EFFORT_FOR, GENTLE_CORES, GLOBAL_DEFAULT, MEM_KEEP, MEM_PER_SEAT_GB, MODEL_FOR,
  MODEL_WEIGHT, MONEY_CAP_DEFAULT, PER_REPO, REFILL_MIN, SEAT_MIN, SEAT_SHARE, WORD_LINE, fromLegacy, isPriority, rankOf,
  type ClaudeModel, type Effort, type MeterView, type MeterWindow, type ModelId, type Priority, type Provider, type TaskKind, type TempoMode,
} from '../shared/tempo.ts'

const MIN = 60_000
const HOUR = 3600_000
const DAY = 86400_000
const WEEK = 7 * DAY
const FIVE_H = 5 * HOUR

// ================================================================ 1. meters and their unit

/** Meter percent per agent-hour of each model, per window: the unit Tempo counts in. */
export type Rates = Record<MeterWindow, Partial<Record<ModelId, number>>>

/** A meter as read from the provider (pct null: unreadable now). */
export interface MeterRead {
  window: MeterWindow
  pct: number | null
  resetsAt: number | null
  at: number
}

/** One subscription account, as Tempo counts it. */
export interface Account {
  provider: Provider
  /** The account's label ('' for the only one). */
  id: string
  plan?: string
  /** Each window's percent now (estimated when unreadable), its reset, and whether it was read. Fable's cap only
   *  where the plan has one; the 5-hour window only where the provider has one. */
  meters: Partial<Record<MeterWindow, { pct: number; resetsAt: number | null; read: 'live' | 'estimated' }>>
  rates: Rates
  /** Observed agent-hours per wall hour on this account, by model. */
  activity?: Partial<Record<ModelId, number>>
}

/** The plan's size, as a careful default until it is learned: percent of each window an hour of Opus (Codex: of its
 *  own model) takes. A plan weevils does not know is taken for a small one: fewer starts, never a meter run dry. */
export function defaultRates(provider: Provider, plan?: string): Rates {
  const p = (plan ?? '').toLowerCase()
  let week: number
  let fableShare = 0.25
  if (provider === 'codex') week = /pro/.test(p) ? 1.7 : /plus|team|business/.test(p) ? 6 : 4
  else if (/20x|ultra/.test(p)) week = 0.5
  else if (/5x|max/.test(p)) week = 2
  else if (/pro/.test(p)) (week = 5), (fableShare = 0)
  else week = 2
  const per = (k: number): Partial<Record<ModelId, number>> =>
    provider === 'codex' ? { gpt: week * k } : { haiku: week * k * MODEL_WEIGHT.haiku, sonnet: week * k * MODEL_WEIGHT.sonnet, opus: week * k, fable: week * k * MODEL_WEIGHT.fable }
  return {
    week: per(1),
    // A 5-hour window holds about an eighth of the week.
    five: per(8),
    // Fable's own cap holds a share of the week's Fable hours (none on a plan where Fable is paid apart).
    fable: provider === 'claude' && fableShare > 0 ? { fable: (week * MODEL_WEIGHT.fable) / fableShare } : {},
  }
}

/** One stretch between two readings of the same meter inside one window, and the work done meanwhile on every
 *  machine, in hours per model. */
export interface RateSample {
  provider: Provider
  window: MeterWindow
  plan?: string
  dPct: number
  hours: Partial<Record<ModelId, number>>
}

/**
 * The unit, learned: percent of the window per Opus-hour (Codex: per hour of its model), from the meter's rise over
 * the work done on all machines meanwhile; the other models by their measured weight (what an hour of each costs
 * against an hour of Opus). Needs 3 weighted hours of work at least; otherwise null (the default holds).
 */
export function learnRate(samples: readonly RateSample[], weight: Partial<Record<ModelId, number>> = MODEL_WEIGHT): number | null {
  let pct = 0
  let hours = 0
  for (const s of samples) {
    if (s.dPct < 0) continue
    let h = 0
    for (const [m, x] of Object.entries(s.hours)) h += (x ?? 0) * (weight[m as ModelId] ?? MODEL_WEIGHT[m as ModelId] ?? 1)
    if (h <= 0) continue
    pct += s.dPct
    hours += h
  }
  return hours >= 3 && pct > 0 ? pct / hours : null
}

/** Rates from a learned unit per window (null keeps the default), spread between models by their weight. */
export function ratesOf(provider: Provider, plan: string | undefined, learned: Partial<Record<MeterWindow, number | null>>, weight: Partial<Record<ModelId, number>> = MODEL_WEIGHT): Rates {
  const d = defaultRates(provider, plan)
  const out: Rates = { week: { ...d.week }, five: { ...d.five }, fable: { ...d.fable } }
  for (const w of ['week', 'five'] as const) {
    const u = learned[w]
    if (u == null) continue
    out[w] = provider === 'codex' ? { gpt: u } : Object.fromEntries((['haiku', 'sonnet', 'opus', 'fable'] as const).map((m) => [m, u * (weight[m] ?? MODEL_WEIGHT[m])]))
  }
  if (provider === 'claude' && learned.fable != null) out.fable = { fable: learned.fable }
  return out
}

/**
 * A window's percent now: the live reading; unreadable, the last reading plus the work done since at the learned
 * rate (none if the window reset meanwhile); never read, the work counted at the plan's careful default rate.
 * Never above 100.
 */
export function estimatePct(o: { read: MeterRead | null; last?: MeterRead | null; workPct?: number; window: MeterWindow; now: number }): { pct: number; resetsAt: number | null; read: 'live' | 'estimated' } {
  const clamp = (x: number) => Math.max(0, Math.min(100, x))
  if (o.read && o.read.pct != null) return { pct: clamp(o.read.pct), resetsAt: o.read.resetsAt, read: 'live' }
  const last = o.last
  const len = o.window === 'five' ? FIVE_H : WEEK
  if (last && last.pct != null && (last.resetsAt == null || last.resetsAt > o.now)) return { pct: clamp(last.pct + (o.workPct ?? 0)), resetsAt: last.resetsAt, read: 'estimated' }
  if (last?.resetsAt != null && last.resetsAt <= o.now) {
    // The window reset since: the next reset is a window later.
    const next = last.resetsAt + Math.ceil((o.now - last.resetsAt + 1) / len) * len
    return { pct: clamp(o.workPct ?? 0), resetsAt: next, read: 'estimated' }
  }
  // Never read: the work counted (the last 7 days at the plan's careful default rate); nothing known at all: half.
  return { pct: clamp(o.workPct ?? 50), resetsAt: null, read: 'estimated' }
}

// ================================================================ bookings: each start books its likely cost

export interface Booking {
  id: string
  /** The request it serves, when Tempo started it from the queue. */
  ask?: string
  /** The session, once it exists. */
  session?: string
  repo: string
  provider: Provider
  account: string
  model: ModelId
  kind: TaskKind
  /** Hours of work booked. */
  hours: number
  /** Started on the person's own word: skips the line (up to 100 %), the steps and the per-repo limit. */
  word: boolean
  /** Started from inside another agent's session (a sub-agent). */
  parent?: string
  at: number
}

/** A running agent always holds at least its next minutes of work, even past its booking (some run longer). */
const HOLD_MIN_H = 5 / 60
const accountKey = (provider: Provider, id: string) => `${provider}:${id}`

interface Budget {
  hours: number
  pace: number
  committed: number
}
export type Room = Partial<Record<MeterWindow, Budget>>

/** Compare points per wall hour. The normal workload and the outstanding reservations
 * describe overlapping work, so use the larger estimate. Never charge post-reset hours. */
export function roomOf(a: Account, bookings: readonly Booking[], now: number): Room {
  const mine = bookings.filter(b => b.provider === a.provider && b.account === a.id)
  const room: Room = {}
  for (const w of ['week', 'five', 'fable'] as const) {
    const m = a.meters[w]
    if (!m?.resetsAt || m.resetsAt <= now) continue
    const hours = (m.resetsAt - now) / HOUR
    const rates = a.rates[w]
    const normal = Object.entries(a.activity ?? {}).reduce((sum, [model, share]) =>
      sum + (rates[model as ModelId] ?? 0) * share, 0)
    const booked = mine.reduce((sum, b) => {
      const left = Math.max(HOLD_MIN_H, b.hours - Math.max(0, now - b.at) / HOUR)
      return sum + (rates[b.model] ?? 0) * Math.min(hours, left)
    }, 0)
    room[w] = { hours, pace: (WORD_LINE - m.pct) / hours, committed: Math.max(normal, booked / hours) }
  }
  return room
}

function exhausted(a: Account, w: MeterWindow, now: number) {
  const m = a.meters[w]
  return m?.read === 'live' && m.pct >= WORD_LINE && (m.resetsAt == null || m.resetsAt > now)
}

function fits(a: Account, room: Room, model: ModelId, hours: number, now: number): boolean {
  if (model === 'fable' && !a.rates.fable.fable) return false
  for (const w of ['week', 'five', 'fable'] as const) {
    if (w === 'fable' && model !== 'fable') continue
    if (exhausted(a, w, now)) return false
    const budget = room[w]
    if (!budget) continue
    const added = (a.rates[w][model] ?? 0) * Math.min(hours, budget.hours) / budget.hours
    if (budget.committed + added > budget.pace + 1e-9) return false
  }
  return true
}

export interface MachineSeats {
  id: string
  name: string
  online: boolean
  cores: number
  memGb: number
  /** Memory the machine's own work takes (everything but agents), GB; unknown: a third of it, at most 6 GB. */
  baseMemGb?: number
  /** A personal computer kept gentle counts half its cores. */
  gentle: boolean
  /** Agents working there now. */
  working: number
  /** The self-correction: one fewer when it got hot, one more after half an hour of calm. */
  adjust?: number
}

/** Seats a machine gives from its size alone: about 1 core and 0.6 GB per working agent, a margin kept free. */
export function baseSeatsOf(m: Pick<MachineSeats, 'cores' | 'memGb' | 'baseMemGb' | 'gentle'>): number {
  const base = m.baseMemGb ?? Math.min(6, m.memGb / 3)
  const byCpu = (m.cores * (m.gentle ? GENTLE_CORES : 1) * CPU_KEEP) / CORES_PER_SEAT
  const byMem = (m.memGb * MEM_KEEP - base) / MEM_PER_SEAT_GB
  return Math.max(1, Math.floor(Math.min(byCpu, byMem)))
}

/** Seats a machine gives now: none when it is offline or asleep. */
export function seatsOf(m: MachineSeats): number {
  if (!m.online) return 0
  return Math.max(0, baseSeatsOf(m) + (m.adjust ?? 0))
}

/** The self-correction of one machine: hot, one seat fewer (at most every 10 minutes, never below one); calm for
 *  half an hour since the last change, one back (at most a quarter of its size above it). */
export interface SeatAdjust {
  adjust: number
  changedAt: number
  calmSince: number | null
}
export function adjustSeats(prev: SeatAdjust | undefined, o: { hot: boolean; base: number; now: number }): SeatAdjust {
  const s: SeatAdjust = prev ?? { adjust: 0, changedAt: 0, calmSince: null }
  if (o.hot) {
    if (o.now - s.changedAt >= 10 * MIN && o.base + s.adjust > 1) return { adjust: s.adjust - 1, changedAt: o.now, calmSince: null }
    return { ...s, calmSince: null }
  }
  const calmSince = s.calmSince ?? o.now
  const top = Math.max(1, Math.floor(o.base / 4))
  if (o.now - calmSince >= 30 * MIN && o.now - s.changedAt >= 30 * MIN && s.adjust < top) return { adjust: s.adjust + 1, changedAt: o.now, calmSince: o.now }
  return { ...s, calmSince }
}

/** A machine is hot when its processor is nearly full for what it may give (a gentle one: half its cores). */
export const isHot = (o: { load1?: number | null; cpuPct?: number | null; cores: number; gentle: boolean }) =>
  (o.cpuPct ?? 0) >= 90 || (o.load1 ?? 0) >= o.cores * (o.gentle ? GENTLE_CORES : 1) * 0.95

/** The seats a mode may fill out of all of them. */
export function modeSeats(mode: TempoMode, total: number): number {
  if (!total || mode === 'pause') return 0
  return Math.min(total, Math.max(SEAT_MIN[mode], Math.floor(SEAT_SHARE[mode] * total)))
}

// ================================================================ 5. steps: the start bucket and the provider back-off

export interface Bucket {
  tokens: number
  at: number
}
/** A step: a quarter of the mode's seats (at least one). */
export const stepOf = (cap: number) => (cap > 0 ? Math.max(1, Math.ceil(cap / 4)) : 0)
/** The bucket refilled up to now: one step every REFILL_MIN minutes, never more than one step held. */
export function refill(b: Bucket | undefined, mode: TempoMode, cap: number, now: number): Bucket {
  const step = stepOf(cap)
  if (!b) return { tokens: step, at: now }
  const add = (step * Math.max(0, now - b.at)) / (REFILL_MIN[mode] * MIN)
  return { tokens: Math.min(step, b.tokens + add), at: now }
}

/** After a provider error: its agents halved, then one more per CALM_MIN calm minutes. */
export interface Backoff {
  limit: number
  calmSince: number
}
export function providerError(prev: Backoff | undefined, running: number, now: number): Backoff {
  const half = Math.max(1, Math.floor(running / 2))
  return { limit: prev ? Math.min(prev.limit, half) : half, calmSince: now }
}
/** One more agent per calm quarter of an hour; gone once it no longer holds anything back (null). */
export function relax(b: Backoff | undefined, seats: number, now: number): Backoff | undefined {
  if (!b) return undefined
  const steps = Math.floor((now - b.calmSince) / (CALM_MIN * MIN))
  if (steps <= 0) return b
  const limit = b.limit + steps
  return limit >= seats ? undefined : { limit, calmSince: b.calmSince + steps * CALM_MIN * MIN }
}

// ================================================================ 4. models: your word first

/** A model the person named in their own words (« use Opus », « avec Fable »…), or none. */
export function namedModelOf(text: string | undefined): ClaudeModel | undefined {
  if (!text) return undefined
  const m = /\b(?:use|using|with|on|via|run (?:it )?(?:on|with)|switch to|utilise[rz]?|avec|sur|en|passe sur|prends?)\s+(?:claude\s+)?(haiku|sonnet|opus|fable)\b/i.exec(text)
  return m ? (m[1].toLowerCase() as ClaudeModel) : undefined
}

/** The model a start gets: the one named wins; otherwise the table by mode and kind. */
export function modelOf(mode: TempoMode, kind: TaskKind, named?: ClaudeModel): ClaudeModel {
  return named ?? MODEL_FOR[mode][kind]
}
export const effortOf = (kind: TaskKind, named?: Effort | null): Effort | null => named ?? EFFORT_FOR[kind]

// ================================================================ the planner's state

export interface TempoState {
  mode: TempoMode
  accounts: readonly Account[]
  machines: readonly MachineSeats[]
  /** Every agent weevils started and still counts: running, or about to (a start handed to weevboss). */
  bookings: readonly Booking[]
  bucket: Bucket
  backoff: Partial<Record<Provider, Backoff>>
  /** Agents working now per provider (all of them, the person's own too: a provider error halves what runs there). */
  runningOn?: Partial<Record<Provider, number>>
  now: number
}

/** All the seats online and the mode's share. */
export function seatsNow(s: Pick<TempoState, 'mode' | 'machines'>): { total: number; cap: number; working: number } {
  const total = s.machines.reduce((n, m) => n + seatsOf(m), 0)
  const working = s.machines.reduce((n, m) => n + (m.online ? m.working : 0), 0)
  return { total, cap: modeSeats(s.mode, total), working }
}

export interface StartWish {
  /** Direct automatic placement checks the chosen machine's live pressure before launch. */
  livePlacement?: boolean
  repo: string
  kind: TaskKind
  /** A model the person named. */
  named?: ClaudeModel
  /** The person's own word (« now », or a model they named): skips the line up to 100 %, the steps and the repo limit. */
  word: boolean
  /** Only on this provider (the person chose the engine). */
  provider?: Provider
  /** Started by another agent (a sub-agent): draws from the same steps. */
  parent?: string
}

export type Refusal = 'pause' | 'seats' | 'step' | 'repo' | 'line' | 'provider'

export type Admission =
  | { ok: true; provider: Provider; account: string; model: ModelId; hours: number }
  | { ok: false; why: Refusal; retryAt: number | null }

/** Agents counted per repo: the bookings still running (a sub-agent counts in its repo). */
function perRepo(bookings: readonly Booking[], now: number): Map<string, number> {
  const out = new Map<string, number>()
  for (const b of bookings) if (b.at <= now) out.set(b.repo, (out.get(b.repo) ?? 0) + 1)
  return out
}

/**
 * Which account and model can cover this start until reset: Claude accounts
 * first, least used first, then Codex for work that names no Claude model. Fable without room in its own cap falls
 * back to Opus, never lower.
 */
function place(s: TempoState, w: StartWish, rooms: Map<string, Room>): { a: Account; model: ModelId; hours: number } | null {
  const want = modelOf(s.mode, w.kind, w.named)
  const order = [...s.accounts].sort((x, y) => (x.provider === y.provider ? pctOf(x) - pctOf(y) : x.provider === 'claude' ? -1 : 1))
  for (const a of order) {
    if (w.provider && a.provider !== w.provider) continue
    if (a.provider === 'codex' && w.named) continue
    const bo = s.backoff[a.provider]
    if (w.parent && s.mode !== 'off' && bo && !w.word && (s.runningOn?.[a.provider] ?? 0) >= bo.limit) continue
    const key = accountKey(a.provider, a.id)
    let room = rooms.get(key)
    if (!room) rooms.set(key, (room = roomOf(a, s.bookings, s.now)))
    const candidates: ModelId[] = a.provider === 'codex' ? ['gpt'] : want === 'fable' && !w.named ? ['fable', 'opus'] : [want]
    for (const model of candidates) {
      const hours = BOOK_HOURS[w.kind]
      if (!fits(a, s.mode === 'off' || w.word ? {} : room, model, hours, s.now)) continue
      return { a, model, hours }
    }
  }
  return null
}
/** Where a start would go now (account and model), seats and steps aside: the pending start whose kind changed. */
export function placeStart(s: TempoState, w: StartWish): { a: Account; model: ModelId; hours: number } | null {
  return place(s, w, new Map())
}
const pctOf = (a: Account) => Math.max(a.meters.week?.pct ?? 0, a.meters.five?.pct ?? 0)
/** When the steps give the next start back. */
const nextStepAt = (s: TempoState, cap: number) => {
  const step = stepOf(cap)
  return step ? s.now + Math.ceil(((1 - s.bucket.tokens) * REFILL_MIN[s.mode] * MIN) / step) : null
}

/** Direct briefs use live machine placement. Only autonomous helpers draw on the burst allowance. */
export function admit(s: TempoState, w: StartWish, rooms = new Map<string, Room>()): Admission {
  const { total, cap, working } = seatsNow(s)
  const busy = Math.max(working, s.bookings.filter((b) => b.at <= s.now).length)
  if (s.mode === 'pause' && !w.word) return { ok: false, why: 'pause', retryAt: null }
  const helper = !!w.parent && s.mode !== 'off' && !w.word
  if ((!w.livePlacement || helper) && busy >= (helper ? cap : total)) return { ok: false, why: 'seats', retryAt: null }
  if (helper && (perRepo(s.bookings, s.now).get(w.repo) ?? 0) >= PER_REPO[s.mode]) return { ok: false, why: 'repo', retryAt: null }
  const p = place(s, w, rooms)
  if (!p) {
    const backedOff = helper && (Object.keys(s.backoff) as Provider[]).some(k => (s.runningOn?.[k] ?? 0) >= (s.backoff[k]?.limit ?? Infinity))
    return { ok: false, why: backedOff ? 'provider' : 'line', retryAt: null }
  }
  if (helper && s.bucket.tokens < 1) return { ok: false, why: 'step', retryAt: nextStepAt(s, cap) }
  return { ok: true, provider: p.a.provider, account: p.a.id, model: p.model, hours: p.hours }
}

/** The state once a start is admitted: its booking added, a step taken (not for the person's word). */
export function book(s: TempoState, b: Booking): TempoState {
  return { ...s, bookings: [...s.bookings, b], bucket: b.word ? s.bucket : { ...s.bucket, tokens: Math.max(0, s.bucket.tokens - 1) }, runningOn: { ...s.runningOn, [b.provider]: (s.runningOn?.[b.provider] ?? 0) + 1 } }
}

// ================================================================ the queue: which requests start now

export interface Queued {
  ask: string
  repo: string
  /** When it was asked, or went back to the queue. */
  since: number
  kind: TaskKind
  named?: ClaudeModel
  /** The person's « now » or a model they named. */
  word: boolean
}
export interface RepoState {
  priority: Priority
  /** Agents working in it now (any, the person's own included). */
  running: number
  /** Since when it has had nothing running (null: something runs). */
  freeSince: number | null

}
export interface PlannedStart {
  ask: string
  repo: string
  provider: Provider
  account: string
  model: ModelId
  effort: Effort | null
  kind: TaskKind
  hours: number
  why: 'word' | 'pace'
}

/** Priority determines order only. A request that fits never waits for a slot in
 * its project or for a refill of the autonomous helper allowance. */
export function plan(s0: TempoState, queue: readonly Queued[], repos: Readonly<Record<string, RepoState>>,
  opts: { newId: (q: Queued) => string; livePlacement?: boolean } = { newId: q => q.ask }) {
  let s = s0
  const starts: PlannedStart[] = []
  const rank = (q: Queued) => q.word ? 0 : repos[q.repo]?.priority === 'focus' ? 1 : 2
  const order = [...queue].sort((a, b) => rank(a) - rank(b) || a.since - b.since)
  const rooms = new Map<string, Room>()
  const failed = new Set<string>()
  for (const q of order) {
    if (!q.word && s.mode !== 'off' && (s.mode === 'pause' || repos[q.repo]?.priority === 'hold')) continue
    const key = `${q.kind}:${q.named ?? ''}:${q.word}`
    if (failed.has(key)) continue
    const a = admit(s, { ...q, livePlacement: q.word && opts.livePlacement }, rooms)
    if (!a.ok) {
      if (a.why === 'seats') break
      failed.add(key)
      continue
    }
    const { provider, account, model, hours } = a
    const { ask, repo, kind, word } = q
    s = book(s, { id: opts.newId(q), ask, repo, provider, account, model, kind, hours, word, at: s.now })
    rooms.clear()
    starts.push({ ask, repo, provider, account, model, effort: effortOf(kind), kind, hours, why: word ? 'word' : 'pace' })
  }
  return { starts, state: s }
}

// ================================================================ the brake

export interface Brake {
  booking: string
  session?: string
  /** stop: the agent stops after its current step (back in the queue until the window reopens);
   *  opus: Fable's own cap reached, it carries on with Opus. */
  action: 'stop' | 'opus'
}

/** Never interrupt work on a forecast. Only an actual, current provider limit counts. */
export function brakes(s: TempoState): Brake[] {
  if (s.mode === 'off') return []
  const out: Brake[] = []
  for (const b of s.bookings) {
    if (b.word || b.at > s.now) continue
    const a = s.accounts.find(a => a.provider === b.provider && a.id === b.account)
    if (!a) continue
    const full = exhausted(a, 'week', s.now) || exhausted(a, 'five', s.now)
    if (full || (b.model === 'fable' && exhausted(a, 'fable', s.now))) {
      out.push({ booking: b.id, ...(b.session ? { session: b.session } : {}), action: full ? 'stop' : 'opus' })
    }
  }
  return out
}

// ================================================================ the view's numbers

/** The meter the bar shows: the one nearest its line among the live and estimated ones (week before 5-hour). */
export function mainMeter(meters: readonly MeterView[], line: number): number | null {
  let best = -1
  let gap = Number.POSITIVE_INFINITY
  meters.forEach((m, i) => {
    const g = line - m.pct + (m.window === 'week' ? 0 : m.window === 'five' ? 5 : 10) + (m.provider === 'claude' ? 0 : 20)
    if (g < gap) (gap = g), (best = i)
  })
  return best < 0 ? null : best
}

/** What a mode may still spend today on an account's week, in points (null: no week meter). */
export function todayOf(a: Account, mode: TempoMode, bookings: readonly Booking[], now: number): number | null {
  if (!a.meters.week) return null
  if (mode === 'pause') return 0
  const w = roomOf(a, bookings, now).week
  return w ? Math.max(0, Math.round((w.pace - w.committed) * Math.min(24, w.hours))) : null
}

// ================================================================ the chosen mode and priorities

export interface TempoChoice {
  global: TempoMode
  /** Each repo's priority (Normal is not stored). */
  priorities: Record<string, Priority>
  /** Monthly money cap, dollars (fast mode, GPU pods, extra usage). */
  moneyCapUsd: number
  at: number
}

/**
 * The person's choices, in DATA_DIR/tempo.json. An older file (a mode per repo) is moved over once: a repo set above
 * the global mode becomes Focus, Pause becomes Hold, the rest Normal; Fleet and Swarm become Max.
 */
export class TempoStore {
  private c: TempoChoice
  private file: string
  constructor(dir: string, env: NodeJS.ProcessEnv = process.env) {
    this.file = path.join(dir, 'tempo.json')
    this.c = { global: fromLegacy(env.WEEVILS_SPEED_MODE) ?? GLOBAL_DEFAULT, priorities: {}, moneyCapUsd: MONEY_CAP_DEFAULT, at: 0 }
    let saved: any
    try {
      saved = JSON.parse(fs.readFileSync(this.file, 'utf8'))
    } catch {
      return
    }
    const g = fromLegacy(saved?.global)
    if (g) this.c.global = g
    this.c.at = Number(saved?.at) || 0
    if (Number.isFinite(saved?.moneyCapUsd) && saved.moneyCapUsd >= 0) this.c.moneyCapUsd = saved.moneyCapUsd
    for (const [k, v] of Object.entries(saved?.priorities ?? {})) if (isPriority(v) && v !== 'normal') this.c.priorities[k] = v
    if (saved?.repos && typeof saved.repos === 'object' && !saved.priorities) {
      for (const [k, v] of Object.entries(saved.repos)) {
        const m = fromLegacy(v)
        if (!m) continue
        if (m === 'pause') this.c.priorities[k] = 'hold'
        else if (rankOf(m) > rankOf(this.c.global)) this.c.priorities[k] = 'focus'
      }
      this.save()
    }
  }
  get choice(): Readonly<TempoChoice> {
    return this.c
  }
  priorityOf(repo: string): Priority {
    return this.c.priorities[repo] ?? 'normal'
  }
  setMode(mode: TempoMode, now = Date.now()) {
    this.c.global = mode
    this.c.at = now
    this.save()
  }
  setPriority(repo: string, p: Priority, now = Date.now()) {
    if (p === 'normal') delete this.c.priorities[repo]
    else this.c.priorities[repo] = p
    this.c.at = now
    this.save()
  }
  setMoneyCap(usd: number, now = Date.now()) {
    this.c.moneyCapUsd = Math.max(0, Math.round(usd * 100) / 100)
    this.c.at = now
    this.save()
  }
  private save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      const tmp = `${this.file}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(this.c), { mode: 0o600 })
      fs.renameSync(tmp, this.file)
    } catch {
      /* read-only disk: holds until the restart */
    }
  }
}
