// The rows of one project band in the side bar (main.tsx ProjectGroup), computed from the snapshot. Read like a
// mailbox (D-47, r1319): every row newest first, whatever its state; what works, waits on you or wrote since you last
// opened it is bold; rows carry no question mark (open questions go to weevboss, server/blocking-asks.ts). An
// automation that reruns is one row under its own name: each of its runs is a session with a freshly written title, so
// a job that runs every three hours would otherwise fill the band with rows that all look new.
// Pure (no React), tested in side-rows.test.ts.
import type { AutoRun, Optimizer, Session, SessionStatus, Snapshot } from '../../shared/api.ts'
import { runLine } from '../../shared/run-line.ts'
import { at } from '../../src/ui/auto-model.ts'

/** What a row says: its session's status (an automation's: the one of the run that tells most). */
export type RowState = SessionStatus

export interface SideRow {
  /** Stable from one snapshot to the next: the session's id, or `auto:<automation id>`. */
  key: string
  /** An automation's row: its id (what the unfolded state is kept under). Absent on an ordinary session's row. */
  autoId?: string
  /** The session's title, or the automation's (the same at every run). Empty when the session has none yet. */
  title: string
  /** What it holds, newest first: the session itself, or the runs of the automation in this band. A tap on a row
   *  holding one opens it; on a row holding several, it unfolds them. */
  runs: Session[]
  state: RowState
  /** It wrote since this device last opened it (unread.ts): bold, like an unread message. Never an automation's row:
   *  what its runs bring reaches you through its own line and For you. */
  unread: boolean
  /** The small line under the title: what waits for you, what it is doing, or (an automation) what came out and when. */
  sub?: string
}

/** One run under its unfolded automation: its own title and mark, and when it last moved. */
export interface RunRow {
  session: Session
  state: RowState
  sub: string
}

/** The line under a session's title: what waits for you, or what it is doing. A session at rest says nothing more. */
export const sessionSub = (s: Pick<Session, 'status' | 'attention' | 'now' | 'startup'>): string | undefined =>
  s.startup || (s.status === 'needs_user' ? s.attention : s.status === 'working' ? s.now : undefined) || undefined

/** Bold: it works, it waits on you, or it wrote since you last opened it. */
export const isBold = (r: Pick<SideRow, 'state' | 'unread'>): boolean => r.state === 'working' || r.state === 'needs_user' || r.unread

/** When a session last moved, for « newest first »: while it works, when that turn started (its row holds still while
 *  it reads and writes, instead of trading places every second with another one at work); otherwise its last move,
 *  so one that just finished comes up, like a message that just arrived. */
export const movedAt = (s: Pick<Session, 'status' | 'workStartedAt' | 'lastActivityAt'>): number =>
  (s.status === 'working' && s.workStartedAt) || s.lastActivityAt
const rowMoved = (r: SideRow) => Math.max(...r.runs.map(movedAt))
const newestRowFirst = (a: SideRow, b: SideRow) => rowMoved(b) - rowMoved(a) || b.runs[0].openedAt - a.runs[0].openedAt

/** An unread row that has finished stays on show for a day after it last moved, or until it is opened; then it joins
 *  « N done » (still bold there): a few days away never leave a band with a dozen rows of news. */
export const NEWS_SHOWN_MS = 24 * 60 * 60_000
const over = (st: RowState) => st === 'done' || st === 'idle'

/** An automation's own work folder: `.auto/<repo>/<automation id>`, or `.auto/.<automation id>` without a repo. */
const WORK_DIR = /\/\.auto\/(?:[^/]+\/([^/]+)|\.([^/]+))\/?$/

interface Jobs {
  byId: Map<string, Optimizer>
  /** Session id to the automation that ran it, and the line that run left in its list. */
  bySession: Map<string, { auto: Optimizer; run?: AutoRun }>
  /** Runs the person took over: ordinary sessions of theirs from then on, never folded. */
  handedOver: Set<string>
}

function jobsOf(snap: Pick<Snapshot, 'optimizers'>): Jobs {
  const jobs: Jobs = { byId: new Map(), bySession: new Map(), handedOver: new Set() }
  for (const auto of snap.optimizers ?? []) {
    // Not accepted, or refused: nothing of it ever ran under its name.
    if (auto.state === 'proposed' || auto.state === 'refused') continue
    jobs.byId.set(auto.id, auto)
    for (const id of auto.handedOver ?? []) jobs.handedOver.add(id)
    for (const run of auto.runs ?? []) {
      if (!run.sessionId) continue
      if (run.handedOver) jobs.handedOver.add(run.sessionId)
      // Newest first: the first line met for a session is the one that tells how it ended.
      else if (!jobs.bySession.has(run.sessionId)) jobs.bySession.set(run.sessionId, { auto, run })
    }
    // The run in progress is not in the list yet.
    if (auto.sessionId && !jobs.bySession.has(auto.sessionId)) jobs.bySession.set(auto.sessionId, { auto })
  }
  return jobs
}

/** The automation a session is a run of: named by a run of its list, else told by the folder it worked in (a run the
 *  list no longer holds). Null for a session of the person's, a run they took over included. */
function jobOf(jobs: Jobs, s: Session): { auto: Optimizer; run?: AutoRun } | null {
  if (jobs.handedOver.has(s.id)) return null
  const listed = jobs.bySession.get(s.id)
  if (listed) return listed
  const dir = WORK_DIR.exec(s.cwd ?? '')
  const auto = dir ? jobs.byId.get(dir[1] ?? dir[2]) : undefined
  return auto ? { auto } : null
}

const newestFirst = (a: Session, b: Session) => b.openedAt - a.openedAt || b.lastActivityAt - a.lastActivityAt

function sessionRow(s: Session, unread: (s: Session) => boolean): SideRow {
  const sub = sessionSub(s)
  return { key: s.id, title: s.title, runs: [s], state: s.status, unread: unread(s), ...(sub ? { sub } : {}) }
}

/** One automation's row over its runs in this band (newest first): a run that waits on you tells first, then one at
 *  work, then how its newest run ended. */
function autoRow(auto: Optimizer, runs: Session[], lines: Map<string, AutoRun | undefined>, now: number): SideRow {
  const newest = runs[0]
  const waits = runs.find((s) => s.status === 'needs_user')
  const works = runs.find((s) => s.status === 'working')
  const state: RowState = waits ? 'needs_user' : works ? 'working' : newest.status === 'interrupted' ? 'interrupted' : 'done'
  let sub: string | undefined
  if (waits) sub = waits.attention
  else if (works) sub = works.now
  else {
    // What came out: the line its run left (the list's note says how it ended), else the session's last words.
    const line = lines.get(newest.id)
    const said = (line?.note ? runLine(line.note, line.ok) : '') || runLine(newest.lastMessage ?? '')
    sub = [said, at(newest.lastActivityAt, now)].filter(Boolean).join(' · ')
  }
  return { key: `auto:${auto.id}`, autoId: auto.id, title: auto.title, runs, state, unread: false, ...(sub ? { sub } : {}) }
}

/** What the band needs from the screen: which sessions are unread here (unread.ts), the open session, and the rows
 *  that were on show last time (keys). The open session's row stays where it was: an unread row opened from the band
 *  does not vanish into « N done » under the pointer as it turns read, and one opened from « N done » stays there. */
export interface BandLook {
  unread?: (s: Session) => boolean
  current?: string | null
  shown?: ReadonlySet<string>
}

/**
 * The rows of a project's band, newest first. `active`: what works, waits on you or was cut, and what wrote since you
 * last opened it (for a day). `done`: what rests or is finished and read, behind « N done », every one (unfolded,
 * they scroll in a space of their own). `extra`: sessions of another project shown in this band too (weevboss's block:
 * the conversations with no repo while they work).
 */
export function bandRows(snap: Pick<Snapshot, 'sessions' | 'optimizers'>, projectId: string, now: number, extra: readonly Session[] = [], look: BandLook = {}): { active: SideRow[]; done: SideRow[] } {
  const also = new Set(extra.map((s) => s.id))
  const unread = look.unread ?? (() => false)
  const jobs = jobsOf(snap)
  const rows: SideRow[] = []
  const folds = new Map<string, { auto: Optimizer; runs: Session[] }>()
  const lines = new Map<string, AutoRun | undefined>()
  for (const s of snap.sessions) {
    if (s.archived || (s.projectId !== projectId && !also.has(s.id))) continue
    const job = jobOf(jobs, s)
    if (!job) {
      rows.push(sessionRow(s, unread))
      continue
    }
    lines.set(s.id, job.run)
    const fold = folds.get(job.auto.id)
    if (fold) fold.runs.push(s)
    else folds.set(job.auto.id, { auto: job.auto, runs: [s] })
  }
  for (const { auto, runs } of folds.values()) rows.push(autoRow(auto, runs.sort(newestFirst), lines, now))
  const shown = (r: SideRow) => !over(r.state) || (r.unread && now - rowMoved(r) < NEWS_SHOWN_MS) || (holds(r, look.current ?? null) && !!look.shown?.has(r.key))
  rows.sort(newestRowFirst)
  return { active: rows.filter(shown), done: rows.filter((r) => !shown(r)) }
}

/** The runs under an unfolded automation, newest first: each with its own mark and the time it last moved. */
export function runRows(row: SideRow, now: number): RunRow[] {
  return row.runs.map((s) => ({ session: s, state: s.status, sub: at(s.lastActivityAt, now) }))
}

/** Is the open session this row's, or one of its runs? */
export const holds = (row: SideRow, sessionId: string | null): boolean => !!sessionId && row.runs.some((s) => s.id === sessionId)

/** The machine a row runs on, by the name Your factory gives it: a quiet word at the row's right (main.tsx MachineTag,
 *  2026-12-07). None with a single machine (the same word on every row would say nothing), none for a machine this
 *  install does not know, and none for an automation whose runs went to different machines (each run, unfolded, names
 *  its own). */
export function rowMachine(snap: Pick<Snapshot, 'machines'>, runs: Pick<Session, 'machineId'>[]): string | undefined {
  const machines = snap.machines ?? []
  const id = runs[0]?.machineId
  if (machines.length < 2 || !id || runs.some((s) => s.machineId !== id)) return undefined
  return machines.find((m) => m.id === id)?.name || undefined
}

/** Compact sidebar: observed work first, then just enough recent conversations to fill three rows.
 * Waiting, interrupted, unread and selected rows retain their meaning but never count as work. */
export function compactBandRows(snap: Pick<Snapshot, 'sessions' | 'optimizers'>, projectId: string, now: number, extra: readonly Session[] = [], look: BandLook = {}) {
  const also = new Set(extra.map(s => s.id))
  const eligible = snap.sessions.filter(s => !s.archived && (s.projectId === projectId || also.has(s.id)))
  const seen = new Set<string>()
  const sessions = [...eligible].sort((a, b) => Number(b.status === 'working' && !b.offline) - Number(a.status === 'working' && !a.offline) || b.lastActivityAt - a.lastActivityAt)
    .filter(s => { const key = s.thread || s.id; if (seen.has(key)) return false; seen.add(key); return true })
  // Every working session gets its own row, including concurrent runs of one automation.
  const working = sessions.filter(s => s.status === 'working' && !s.offline)
  const grouped = bandRows({ ...snap, sessions: sessions.filter(s => !working.includes(s)) }, projectId, now, extra, look)
  const all = [...working.map(s => sessionRow(s, look.unread ?? (() => false))), ...grouped.active, ...grouped.done]
    .map(r => r.autoId ? r : { ...r, key: r.runs[0].thread || r.key })
  const works = (r: SideRow) => r.runs.some(s => s.status === 'working' && !s.offline)
  const active = all.filter(works).sort(newestRowFirst)
  const recent = all.filter(r => !works(r)).sort((a, b) => Math.max(...b.runs.map(s => s.lastActivityAt)) - Math.max(...a.runs.map(s => s.lastActivityAt)) || a.key.localeCompare(b.key))
  const fill = Math.max(0, 3 - active.length)
  return { compact: [...active, ...recent.slice(0, fill)], older: recent.slice(fill) }
}
