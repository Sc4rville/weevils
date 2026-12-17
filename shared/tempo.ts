// Tempo: how much of what the person has weevils' own work may use (docs/product/tempo.md). Each mode is a line on
// every real usage meter; how many agents run at once comes from the seats of the machines online.
// Shared by the server (server/tempo.ts decides) and the app (next/src/factory.tsx shows). Every constant is here,
// in one place: the lines, the seats, the steps, the model table.

import type { SpeedMode } from './ledger.ts'

export type TempoMode = 'pause' | 'standby' | 'cruise' | 'turbo' | 'max' | 'off'

/** Slowest first. Nothing is locked: each mode is a share of what the person has. */
export const TEMPO_MODES: readonly TempoMode[] = ['pause', 'standby', 'cruise', 'turbo', 'max', 'off']

export const isTempoMode = (x: unknown): x is TempoMode => typeof x === 'string' && (TEMPO_MODES as readonly string[]).includes(x)
export const rankOf = (m: TempoMode) => TEMPO_MODES.indexOf(m)
export const lowerOf = (a: TempoMode, b: TempoMode): TempoMode => (rankOf(a) <= rankOf(b) ? a : b)

/** The global mode, never set: Cruise, today's pace (the line at half of every meter). */
export const GLOBAL_DEFAULT: TempoMode = 'cruise'

// ---------------------------------------------------------------- the line

/** The line each mode draws on every meter, in percent: weevils' own work never takes a meter past it. */
export const LINE: Record<TempoMode, number> = { pause: 0, standby: 25, cruise: 50, turbo: 75, max: 90, off: 100 }
/** The person's own words (« use Opus », « use Fable », « now ») go up to the real limit. */
export const WORD_LINE = 100

// ---------------------------------------------------------------- seats

/** Share of the seats of the machines online a mode may fill, and the least it gets when there is any seat. */
export const SEAT_SHARE: Record<TempoMode, number> = { pause: 0, standby: 0.1, cruise: 0.4, turbo: 0.7, max: 1, off: 1 }
export const SEAT_MIN: Record<TempoMode, number> = { pause: 0, standby: 1, cruise: 2, turbo: 2, max: 1, off: 1 }
/** One seat: what a working agent takes with its tests and builds (measured: 3 working agents fill a 4-vCPU VPS). */
export const CORES_PER_SEAT = 1
export const MEM_PER_SEAT_GB = 0.6
/** Kept free on every machine: 20 % of its cores, 15 % of its memory. A gentle machine counts half its cores. */
export const CPU_KEEP = 0.8
export const MEM_KEEP = 0.85
export const GENTLE_CORES = 0.5

// ---------------------------------------------------------------- steps (no runaway agents)

/** New agents start in steps of a quarter of the mode's seats, refilled every this many minutes. */
export const REFILL_MIN: Record<TempoMode, number> = { pause: 60, standby: 60, cruise: 30, turbo: 15, max: 10, off: 1 }
/** At most this many agents at once in one repo (sub-agents count); uncapped with Tempo off. */
export const PER_REPO: Record<TempoMode, number> = { pause: 0, standby: 1, cruise: 2, turbo: 3, max: 4, off: Infinity }
/** After a provider error its agents are halved, then come back one per this many calm minutes. */
export const CALM_MIN = 15

// ---------------------------------------------------------------- the time guarantee, inside the line

const HOUR = 3600_000
/**
 * Every mode but Pause takes requests. The longest the oldest request of a free repo waits, while its mode's line has
 * room: Standby 4 hours, Cruise 1 hour, Turbo and Max at once. Once the line is reached, requests wait for the window
 * to reopen or for the person's « now ».
 */
export const MAX_WAIT_MS: Record<TempoMode, number> = { pause: Infinity, standby: 4 * HOUR, cruise: HOUR, turbo: 0, max: 0, off: 0 }

// ---------------------------------------------------------------- models

/** How hard a task is, as weevboss rates it. */
export type TaskKind = 'light' | 'usual' | 'hard'
export const TASK_KINDS: readonly TaskKind[] = ['light', 'usual', 'hard']
export const isTaskKind = (x: unknown): x is TaskKind => typeof x === 'string' && (TASK_KINDS as readonly string[]).includes(x)

export type ClaudeModel = 'haiku' | 'sonnet' | 'opus' | 'fable'
/** Codex's work counts as one model on its own meter. */
export type ModelId = ClaudeModel | 'gpt'
export const CLAUDE_MODELS: readonly ClaudeModel[] = ['haiku', 'sonnet', 'opus', 'fable']
export const isClaudeModel = (x: unknown): x is ClaudeModel => typeof x === 'string' && (CLAUDE_MODELS as readonly string[]).includes(x)

/**
 * The one table: the model a start gets, by mode and task kind. Opus is never blocked: a hard task gets Opus or
 * better in every mode. Standby and Cruise never pick Fable themselves. A model the person names always wins.
 */
export const MODEL_FOR: Record<TempoMode, Record<TaskKind, ClaudeModel>> = {
  pause: { light: 'haiku', usual: 'sonnet', hard: 'opus' },
  standby: { light: 'haiku', usual: 'sonnet', hard: 'opus' },
  cruise: { light: 'sonnet', usual: 'opus', hard: 'opus' },
  turbo: { light: 'sonnet', usual: 'opus', hard: 'fable' },
  off: { light: 'sonnet', usual: 'opus', hard: 'opus' },
  max: { light: 'sonnet', usual: 'opus', hard: 'fable' },
}
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export const EFFORTS: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max']
export const isEffort = (x: unknown): x is Effort => typeof x === 'string' && (EFFORTS as readonly string[]).includes(x)
/** The effort by task kind (usual: the model's own default). */
export const EFFORT_FOR: Record<TaskKind, Effort | null> = { light: 'low', usual: null, hard: 'high' }

/**
 * What an hour of each model weighs against an hour of Opus, from what an hour costs at list prices on weevils' own
 * transcripts (Opus $9.4, Fable $26, Sonnet $1.6). The meters' own percent per hour is learned (server/tempo.ts); these
 * only spread it between models until each is measured.
 */
export const MODEL_WEIGHT: Record<ModelId, number> = { haiku: 0.01, sonnet: 0.17, opus: 1, fable: 2.8, gpt: 1 }
/** The hours a start books before it runs: the 75th percentile of its kind, measured on the request sessions. */
export const BOOK_HOURS: Record<TaskKind, number> = { light: 0.25, usual: 1, hard: 1.9 }
/** Room for this much work (hours) is enough to start: the brake stops the agent at the line after its step. */
export const START_HOURS = 0.25

// ---------------------------------------------------------------- meters

export type Provider = 'claude' | 'codex'
/** The 5-hour window, the week, and Fable's own weekly cap. */
export type MeterWindow = 'five' | 'week' | 'fable'

/** One usage meter of one account, as the app shows it. Never above 100. */
export interface MeterView {
  provider: Provider
  /** The account's label (several Claude accounts), '' for the only one. */
  account: string
  window: MeterWindow
  /** The effective threshold for this window, including its reset. */
  line?: number
  /** Percent used now, 0 to 100. */
  pct: number
  resetsAt: number | null
  /** Read from the provider now, or estimated (unreadable: last reading plus the work since, or a careful default). */
  read: 'live' | 'estimated'
  plan?: string
}

// ---------------------------------------------------------------- priority per repo

/** One global Tempo; each repo has a priority. Focus starts first and gets 3× the share when seats are short; Hold
 *  takes requests and starts nothing until the person's « now ». */
export type Priority = 'normal' | 'focus' | 'hold'
export const PRIORITIES: readonly Priority[] = ['normal', 'focus', 'hold']
export const isPriority = (x: unknown): x is Priority => typeof x === 'string' && (PRIORITIES as readonly string[]).includes(x)
export const PRIORITY_WEIGHT: Record<Priority, number> = { normal: 1, focus: 3, hold: 0 }
/** The star's cycle on a repo. */
export const nextPriority = (p: Priority): Priority => (p === 'normal' ? 'focus' : p === 'focus' ? 'hold' : 'normal')

// ---------------------------------------------------------------- money

/** Money weevils may spend in a month beyond the plans (fast mode, GPU pods, extra usage), in dollars. Starts at 0:
 *  only the person switches it on. */
export const MONEY_CAP_DEFAULT = 0
/** The highest cap the app accepts, dollars a month. */
export const MAX_MONEY_CAP_USD = 10_000

// ---------------------------------------------------------------- older words

/** The global mode in the older words the rest of the server still reads (request-handling.ts, boss-wakeups.ts). */
export function legacyOf(m: TempoMode): SpeedMode {
  return m === 'standby' ? 'veille' : m === 'off' ? 'max' : m
}

/** The older words, read back (WEEVILS_SPEED_MODE, an older tempo.json): Fleet and Swarm are Max now. */
export function fromLegacy(x: unknown): TempoMode | undefined {
  if (x === 'veille' || x === 'idle') return 'standby'
  if (x === 'fleet' || x === 'swarm') return 'max'
  return isTempoMode(x) ? x : undefined
}

// ---------------------------------------------------------------- figures (the spend ledger's)

/** How sure a figure is: measured over enough history, rough (little history), or a careful default. */
export type Confidence = 'measured' | 'rough' | 'default'

/** A number with its range, where it came from and when. */
export interface Figure {
  value: number
  lo: number
  hi: number
  confidence: Confidence
  /** Plain words: « Claude's usage meter », « 3 weeks of your sessions », « default ». */
  source: string
  at: number
  /** Days of history behind it. */
  days?: number
}

// ---------------------------------------------------------------- the view

export interface SeatMachineView {
  id: string
  name: string
  seats: number
  working: number
  online: boolean
  gentle: boolean
}

export interface TempoView {
  /** The global mode chosen. */
  mode: TempoMode
  /** Its line, percent. */
  line: number
  /** Every meter of every account, live or estimated, never above 100. */
  meters: MeterView[]
  /** The meter the bar shows: the one nearest its line (the week of the busiest Claude account, most often). */
  main: number | null
  /** What each mode would give now, for the cells' preview: its line, its seats, what it may still spend today on the
   *  main meter (points). */
  modes: Record<TempoMode, { line: number; seats: number; today: number | null }>
  seats: {
    /** Seats of the machines online. */
    total: number
    /** The mode's share of them. */
    mode: number
    /** Agents working now. */
    working: number
    machines: SeatMachineView[]
  }
  /** Each repo's priority (only the ones not Normal). */
  priorities: Record<string, Priority>
  money: { capUsd: number; spentUsd: number }
  at: number
}
