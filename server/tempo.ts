// Tempo's arithmetic, every number named in shared/tempo.ts (docs/product/tempo.md). Pure: the meters, the machines
// and the sessions are read elsewhere (server/tempo-service.ts) and handed in; nothing here reads a file or a clock.
//
// The controller, in the order it checks; each layer can only tighten the one above it:
//   1. reality   a meter at 100 % stops work on that account; no number is planned past what exists
//   2. seats     agents working <= the seats of the machines online (seatsOf)
//   3. the line  weevils' own work never takes a meter past its mode's line; each day it may spend the room left up
//                to the line divided by the days left (roomOf); each start books its likely cost first (Booking)
//   4. who first the person's own words, then Focus repos, then Normal; oldest first; Hold starts nothing
//   5. steps     a start bucket (a quarter of the mode's seats, refilled every REFILL_MIN), at most PER_REPO per repo,
//                a provider's agents halved after its error (Backoff)
// plan() decides which queued requests start now, admit() whether one more agent may start, brakes() which running
// agents stop after their current step. The simulation in server/tempo-sim.test.ts drives these three over 36
// fortnights and checks that weevils' own work never crossed its line nor ran more agents than seats.

import fs from 'node:fs'
import path from 'node:path'
import {
  BOOK_HOURS, CALM_MIN, CORES_PER_SEAT, CPU_KEEP, EFFORT_FOR, GENTLE_CORES, GLOBAL_DEFAULT, LINE, MAX_WAIT_MS, MEM_KEEP, MEM_PER_SEAT_GB, MODEL_FOR,
  MODEL_WEIGHT, MONEY_CAP_DEFAULT, PER_REPO, PRIORITY_WEIGHT, REFILL_MIN, SEAT_MIN, SEAT_SHARE, START_HOURS, WORD_LINE, fromLegacy, isPriority, rankOf,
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
  /** The week's percent at the start of today (today = until the number of days left to the reset changes). */
  dayStart?: { daysLeft: number; pct: number }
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

/** The account's week as it stood at the start of today; rolled when the number of days left changes. */
export function rollDay(a: Account, now: number): Account {
  const w = a.meters.week
  if (!w) return a
  const daysLeft = daysLeftOf(w.resetsAt, now)
  if (a.dayStart && a.dayStart.daysLeft === daysLeft && a.dayStart.pct <= w.pct) return a
  return { ...a, dayStart: { daysLeft, pct: w.pct } }
}
const daysLeftOf = (resetsAt: number | null, now: number) => (resetsAt == null ? 4 : Math.max(1, Math.ceil((resetsAt - now) / DAY)))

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
/** What a booking still holds of a window: its hours not yet worked, at the window's rate (its real use shows on the
 *  meter as it goes); a running one at least its next minutes. */
export function heldPct(b: Booking, rates: Rates, w: MeterWindow, now: number): number {
  const rate = rates[w][b.model] ?? 0
  return rate * Math.max(HOLD_MIN_H, b.hours - Math.max(0, now - b.at) / HOUR)
}

const accountKey = (provider: Provider, id: string) => `${provider}:${id}`

// ================================================================ 3. the line: room per window

export interface Room {
  /** Points the mode may still spend today on the week (paced), and in all on each window, after what is booked. */
  today: number
  week: number
  five: number
  fable: number
}

/** Estimate the time to spend the balance at this window’s average pace. Only a known,
 * upcoming reset can release its own reserve. Cap the horizon at 36h (1h for a 5h meter).
 * Even at a high pace the final few minutes are for using the balance. */
export function meterLine(line: number, window: MeterWindow, meter: { pct: number; resetsAt: number | null }, now: number) {
  if (line === 0 || !meter.resetsAt || meter.resetsAt <= now) return line
  const remaining = meter.resetsAt - now
  const short = window === 'five'
  if (remaining > (short ? HOUR : 36 * HOUR)) return line
  const elapsed = (short ? FIVE_H : WEEK) - remaining
  const timeToSpend = meter.pct > 0 ? (WORD_LINE - meter.pct) * elapsed / meter.pct : Infinity
  return remaining <= Math.max(short ? 5 * MIN : HOUR, timeToSpend) ? WORD_LINE : line
}

/**
 * Room left under a line on one account, after bookings. The week is paced: today's share is the room to the line at
 * the start of today divided by the days left, less what today already took. The 5-hour window and Fable's own cap
 * only hold the line. A window the account has not is no limit.
 */
export function roomOf(a: Account, line: number, bookings: readonly Booking[], now: number): Room {
  const mine = bookings.filter((b) => b.provider === a.provider && b.account === a.id)
  const held = (w: MeterWindow) => mine.reduce((s, b) => s + heldPct(b, a.rates, w, now), 0)
  const big = Number.POSITIVE_INFINITY
  const w = a.meters.week
  let week = big
  let today = big
  if (w) {
    const h = held('week')
    const limit = meterLine(line, 'week', w, now)
    week = limit - w.pct - h
    const daysLeft = daysLeftOf(w.resetsAt, now)
    const start = a.dayStart && a.dayStart.daysLeft === daysLeft ? Math.min(a.dayStart.pct, w.pct) : w.pct
    today = limit === WORD_LINE ? week : Math.max(0, limit - start) / daysLeft - (w.pct - start) - h
  }
  const f = a.meters.five
  const five = f ? meterLine(line, 'five', f, now) - f.pct - held('five') : big
  const fb = a.meters.fable
  const fable = fb ? meterLine(line, 'fable', fb, now) - fb.pct - held('fable') : a.provider === 'claude' && !Object.keys(a.rates.fable).length ? -big : big
  return { today: Math.min(today, week), week, five, fable }
}

/** Whether `hours` of `model` fit in the room, window by window (Fable also in its own cap). */
function fits(a: Account, room: Room, model: ModelId, hours: number, paced: boolean): boolean {
  const r = a.rates
  if (a.meters.week && (r.week[model] ?? 0) * hours > (paced ? room.today : room.week)) return false
  if (a.meters.five && (r.five[model] ?? 0) * hours > room.five) return false
  if (model === 'fable' && (Object.keys(r.fable).length ? (r.fable.fable ?? 0) * hours > room.fable : true)) return false
  return true
}

/** Hours of `model` the room still holds on this account (the tightest window). */
function hoursIn(a: Account, room: Room, model: ModelId, paced: boolean): number {
  const r = a.rates
  let h = Number.POSITIVE_INFINITY
  const take = (rate: number | undefined, pts: number) => {
    if (rate && rate > 0) h = Math.min(h, Math.max(0, pts) / rate)
  }
  if (a.meters.week) take(r.week[model], paced ? room.today : room.week)
  if (a.meters.five) take(r.five[model], room.five)
  if (model === 'fable') take(r.fable.fable, room.fable)
  return h
}

// ================================================================ 2. seats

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
 * Which account and model a start goes to, under the line (or up to 100 % on the person's word): Claude accounts
 * first, least used first, then Codex for work that names no Claude model. Fable without room in its own cap falls
 * back to Opus, never lower.
 */
function place(s: TempoState, w: StartWish, rooms: Map<string, Room>, line: number): { a: Account; model: ModelId; hours: number } | null {
  const want = modelOf(s.mode, w.kind, w.named)
  const order = [...s.accounts].sort((x, y) => (x.provider === y.provider ? pctOf(x) - pctOf(y) : x.provider === 'claude' ? -1 : 1))
  for (const a of order) {
    if (w.provider && a.provider !== w.provider) continue
    if (a.provider === 'codex' && w.named) continue
    const bo = s.backoff[a.provider]
    if (s.mode !== 'off' && bo && !w.word && (s.runningOn?.[a.provider] ?? 0) >= bo.limit) continue
    const key = accountKey(a.provider, a.id)
    let room = rooms.get(key)
    if (!room) rooms.set(key, (room = roomOf(a, line, s.bookings, s.now)))
    const candidates: ModelId[] = a.provider === 'codex' ? ['gpt'] : want === 'fable' && !w.named ? ['fable', 'opus'] : [want]
    for (const model of candidates) {
      if (s.mode === 'off') {
        // Only a live, unexpired provider limit can block a start. Estimated usage and
        // reservations are not denials. Never select a paid-only Fable plan.
        const exhausted = (key: MeterWindow) => {
          const m = a.meters[key]
          return m?.read === 'live' && m.pct >= WORD_LINE && (m.resetsAt == null || m.resetsAt > s.now)
        }
        if (exhausted('week') || exhausted('five')) continue
        if (model === 'fable' && (!a.rates.fable.fable || exhausted('fable'))) continue
        return { a, model, hours: BOOK_HOURS[w.kind] }
      }
      if (w.word) {
        // The person's word: up to the real limit, as long as the window has a little room left.
        const real = roomOf(a, WORD_LINE, [], s.now)
        if (fits(a, scaleRoom(real, 0.2), model, START_HOURS, false)) return { a, model, hours: BOOK_HOURS[w.kind] }
        continue
      }
      if (!fits(a, room, model, START_HOURS, true)) continue
      const hours = Math.max(START_HOURS, Math.min(BOOK_HOURS[w.kind], hoursIn(a, room, model, true)))
      return { a, model, hours }
    }
  }
  return null
}
/** Where a start would go now (account and model), seats and steps aside: the pending start whose kind changed. */
export function placeStart(s: TempoState, w: StartWish): { a: Account; model: ModelId; hours: number } | null {
  return place(s, w, new Map(), LINE[s.mode])
}
const pctOf = (a: Account) => Math.max(a.meters.week?.pct ?? 0, a.meters.five?.pct ?? 0)
/** Room seen through a looser check: the start needs only a fifth of its quarter hour (the person's word). */
const scaleRoom = (r: Room, k: number): Room => ({ today: r.today / k, week: r.week / k, five: r.five / k, fable: r.fable / k })

/** When the steps give the next start back. */
const nextStepAt = (s: TempoState, cap: number) => {
  const step = stepOf(cap)
  return step ? s.now + Math.ceil(((1 - s.bucket.tokens) * REFILL_MIN[s.mode] * MIN) / step) : null
}

/**
 * Whether one more agent may start now (weevils new: a request weevboss sends, a sub-agent an agent asks for). Pause
 * starts nothing but the person's word; nothing goes past the seats; the person's word skips the line, the steps and
 * the repo limit; everything else needs a step, room under the repo limit and room under the line.
 */
export function admit(s: TempoState, w: StartWish, rooms = new Map<string, Room>()): Admission {
  const { total, cap, working } = seatsNow(s)
  const busy = Math.max(working, s.bookings.filter((b) => b.at <= s.now).length)
  if (s.mode === 'pause' && !w.word) return { ok: false, why: 'pause', retryAt: null }
  if (!(s.mode === 'off' && w.livePlacement) && busy >= (w.word ? total : cap)) return { ok: false, why: 'seats', retryAt: null }
  if (!w.word && (perRepo(s.bookings, s.now).get(w.repo) ?? 0) >= PER_REPO[s.mode]) return { ok: false, why: 'repo', retryAt: null }
  const p = place(s, w, rooms, LINE[s.mode])
  if (!p) {
    const backedOff = s.mode !== 'off' && (Object.keys(s.backoff) as Provider[]).some((k) => (s.runningOn?.[k] ?? 0) >= (s.backoff[k]?.limit ?? Infinity))
    return { ok: false, why: backedOff ? 'provider' : 'line', retryAt: null }
  }
  // Only announce a time when the pacing step is all that is missing.
  if (s.mode !== 'off' && !w.word && s.bucket.tokens < 1) return { ok: false, why: 'step', retryAt: nextStepAt(s, cap) }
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
  /** The last time the time guarantee started something there. */
  lastFloor?: number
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
  /** Why now: the person's word, the mode's pace, or the time guarantee (the oldest waited its limit). */
  why: 'word' | 'pace' | 'floor'
}

/**
 * Each active repo's share of the mode's seats when they are short: by weight (Focus 3, Normal 1, Hold 0), never more
 * than it wants nor than PER_REPO; what one does not use goes to the others.
 */
export function shareOf(cap: number, mode: TempoMode, repos: readonly { id: string; priority: Priority; want: number }[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(repos.map((r) => [r.id, 0]))
  const want = new Map(repos.map((r) => [r.id, Math.min(PER_REPO[mode], r.want)]))
  let left = cap
  let open = repos.filter((r) => PRIORITY_WEIGHT[r.priority] > 0 && want.get(r.id)! > 0)
  while (left > 0 && open.length) {
    const total = open.reduce((n, r) => n + PRIORITY_WEIGHT[r.priority], 0)
    let gave = 0
    for (const r of open) {
      const share = Math.max(1, Math.floor((left * PRIORITY_WEIGHT[r.priority]) / total))
      const give = Math.min(share, want.get(r.id)! - out[r.id], left - gave)
      if (give <= 0) continue
      out[r.id] += give
      gave += give
    }
    if (!gave) break
    left -= gave
    open = open.filter((r) => out[r.id] < want.get(r.id)!)
  }
  return out
}

/**
 * The requests that start now, and the state after them. Pause: none. The person's word first, then Focus, then
 * Normal, oldest first; Hold repos start nothing. A start needs a seat of the mode, a step, room under its repo's
 * share and under the line. The time guarantee: the oldest request of a free repo starts once it has waited its
 * mode's limit, on a light model (a hard task: Opus), past the mode's seats but never past the machines' seats nor
 * the line. Once the line is reached, requests wait for the window or the person's « now ».
 */
export function plan(s0: TempoState, queue: readonly Queued[], repos: Readonly<Record<string, RepoState>>, opts: { newId: (q: Queued) => string } = { newId: (q) => q.ask }): { starts: PlannedStart[]; state: TempoState; floors: string[] } {
  let s = s0
  const starts: PlannedStart[] = []
  const floors: string[] = []
  if (s.mode === 'pause') {
    // Pause: only the person's own word goes.
    queue = queue.filter((q) => q.word)
    if (!queue.length) return { starts, state: s, floors }
  }
  const { total, cap } = seatsNow(s)
  const rank = (q: Queued) => (q.word ? 0 : (repos[q.repo]?.priority ?? 'normal') === 'focus' ? 1 : 2)
  const order = [...queue].sort((a, b) => rank(a) - rank(b) || a.since - b.since)
  // The share each repo gets of the mode's seats (Focus 3×), counting what already runs there.
  const wants = new Map<string, number>()
  for (const q of order) if (!q.word && repos[q.repo]?.priority !== 'hold') wants.set(q.repo, (wants.get(q.repo) ?? 0) + 1)
  const running = perRepo(s.bookings, s.now)
  for (const [id, r] of Object.entries(repos)) if (r.running > (running.get(id) ?? 0)) running.set(id, r.running)
  const share = shareOf(cap, s.mode, [...new Set([...wants.keys(), ...running.keys()])].map((id) => ({ id, priority: repos[id]?.priority ?? 'normal', want: (running.get(id) ?? 0) + (wants.get(id) ?? 0) })))
  const oldest = new Map<string, Queued>()
  for (const q of [...order].sort((a, b) => a.since - b.since)) if (!oldest.has(q.repo)) oldest.set(q.repo, q)
  const rooms = new Map<string, Room>()
  const failed = new Set<string>()
  for (const q of order) {
    const r = repos[q.repo] ?? { priority: 'normal' as Priority, running: 0, freeSince: null }
    if (s.mode !== 'off' && r.priority === 'hold' && !q.word) continue
    const busy = Math.max(s.machines.reduce((n, m) => n + (m.online ? m.working : 0), 0), s.bookings.filter((b) => b.at <= s.now).length)
    if (busy >= total) break
    const wait = MAX_WAIT_MS[s.mode]
    const floor =
      !q.word && s.mode !== 'pause' && oldest.get(q.repo) === q && r.running === 0 && (running.get(q.repo) ?? 0) === 0 && r.freeSince != null &&
      s.now - Math.max(q.since, r.freeSince) >= wait && s.now - (r.lastFloor ?? -Infinity) >= Math.max(HOUR, wait)
    const key = `${q.kind}:${q.named ?? ''}:${q.word}`
    let model: ModelId
    let provider: Provider
    let account: string
    let hours: number
    let why: PlannedStart['why'] = q.word ? 'word' : 'pace'
    const paceOk = !failed.has(key) && (s.mode === 'off' || q.word || (busy < cap && s.bucket.tokens >= 1 && (running.get(q.repo) ?? 0) < (share[q.repo] ?? 0)))
    const a = paceOk ? admit(s, { repo: q.repo, kind: q.kind, ...(q.named ? { named: q.named } : {}), word: q.word }, rooms) : null
    if (a?.ok) {
      ;({ provider, account, model, hours } = a)
    } else {
      if (a && !a.ok && a.why === 'line') failed.add(key)
      if (!floor || s.mode === 'off') continue
      // The time guarantee: a light start (a hard task: Opus), inside the line, past the mode's seats.
      const fl = floorPlace(s, q, rooms)
      if (!fl) continue
      ;({ provider, account, model, hours } = fl)
      why = 'floor'
      floors.push(q.repo)
    }
    const b: Booking = { id: opts.newId(q), ask: q.ask, repo: q.repo, provider, account, model, kind: q.kind, hours, word: q.word, at: s.now }
    s = book(s, why === 'floor' ? { ...b, word: false } : b)
    if (why === 'floor') s = { ...s, bucket: s0.bucket.tokens >= 1 ? s.bucket : { ...s.bucket, tokens: s0.bucket.tokens } }
    rooms.clear()
    running.set(q.repo, (running.get(q.repo) ?? 0) + 1)
    starts.push({ ask: q.ask, repo: q.repo, provider, account, model, effort: effortOf(q.kind), kind: q.kind, hours, why })
  }
  return { starts, state: s, floors }
}

function floorPlace(s: TempoState, q: Queued, rooms: Map<string, Room>): { provider: Provider; account: string; model: ModelId; hours: number } | null {
  const line = LINE[s.mode]
  const order = [...s.accounts].sort((x, y) => (x.provider === y.provider ? pctOf(x) - pctOf(y) : x.provider === 'claude' ? -1 : 1))
  for (const a of order) {
    const model: ModelId = a.provider === 'codex' ? 'gpt' : q.kind === 'hard' ? 'opus' : 'sonnet'
    const key = accountKey(a.provider, a.id)
    let room = rooms.get(key)
    if (!room) rooms.set(key, (room = roomOf(a, line, s.bookings, s.now)))
    if (fits(a, room, model, START_HOURS, false)) return { provider: a.provider, account: a.id, model, hours: Math.max(START_HOURS, Math.min(BOOK_HOURS[q.kind], hoursIn(a, room, model, false))) }
  }
  return null
}

// ================================================================ the brake

export interface Brake {
  booking: string
  session?: string
  /** stop: the agent stops after its current step (back in the queue until the window reopens);
   *  opus: Fable's own cap reached, it carries on with Opus. */
  action: 'stop' | 'opus'
}

/**
 * The running agents weevils started that would take a meter past the mode's line in the next minutes (the person's
 * word: past 100 %), counted together per account (the newest stop first): each stops after its current step. A Fable
 * agent whose own cap reached the line carries on with Opus instead.
 */
export function brakes(s: TempoState, aheadMin = 5): Brake[] {
  if (s.mode === 'off') return []
  const out: Brake[] = []
  const byKey = new Map(s.accounts.map((a) => [accountKey(a.provider, a.id), a]))
  const step = aheadMin / 60
  const brake = (b: Booking, action: Brake['action']) => out.push({ booking: b.id, ...(b.session ? { session: b.session } : {}), action })
  // Oldest first: what the older agents will take is counted before the newer ones.
  const running = s.bookings.filter((b) => b.at <= s.now).sort((x, y) => x.at - y.at)
  const projected = new Map<string, Record<MeterWindow, number>>()
  for (const b of running) {
    const key = accountKey(b.provider, b.account)
    const a = byKey.get(key)
    if (!a) continue
    const p = projected.get(key) ?? { week: a.meters.week?.pct ?? 0, five: a.meters.five?.pct ?? 0, fable: a.meters.fable?.pct ?? 0 }
    projected.set(key, p)
    const line = b.word ? WORD_LINE : LINE[s.mode]
    const add = (w: MeterWindow, model: ModelId) => (a.rates[w][model] ?? 0) * step
    const over = (w: MeterWindow, model: ModelId) => !!a.meters[w] && p[w] + add(w, model) > meterLine(line, w, a.meters[w]!, s.now) + 1e-9
    let model = b.model
    if (model === 'fable' && !b.word && over('fable', 'fable')) {
      brake(b, 'opus')
      model = 'opus'
    }
    if (over('week', model) || over('five', model)) {
      // Already braked to Opus: the stop replaces it.
      if (out.at(-1)?.booking === b.id) out.pop()
      brake(b, 'stop')
      continue
    }
    for (const w of ['week', 'five', 'fable'] as const) p[w] += add(w, model)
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
  return Math.max(0, Math.round(roomOf(a, LINE[mode], bookings, now).today))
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
