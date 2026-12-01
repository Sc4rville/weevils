// Which connected machine takes a new session nobody placed. The user's machines are one pool (2026-12-01: a task that
// needs a machine goes there, anything else to whichever machine is free, many sessions spread across all of them): a
// session asked on a machine goes there (core.ts startOn); one with nowhere asked goes to the least busy machine that
// can run it, read now, never to the main machine by habit. Pure: the caller gathers the facts.

export interface Candidate {
  /** The machine's id, as its sessions carry it. */
  id: string
  name: string
  /** This machine (no hop): it wins a tie. */
  here: boolean
  /** Its sessions working right now. */
  working: number
  /** What its own weevilsd says (GET /api/jobs/capacity); null when it did not answer in time (an older weevils). */
  cap: { cores: number; load: number; memMb: number } | null
}

/** Busy-ness, lower is freer: CPU load plus the sessions working, per core; a machine short of memory (under 2 GB
 *  free) or that did not say its load only comes after every machine that did. */
export function busy(c: Candidate): number {
  if (!c.cap) return 1000 + c.working
  const cores = Math.max(1, c.cap.cores)
  return (c.cap.load + c.working) / cores + (c.cap.memMb < 2048 ? 100 : 0)
}

/** A remote machine must be freer than this one by this much to be worth the hop (two idle machines: stay here). */
export const HOP_MARGIN = 0.15

const fmt = (c: Candidate) =>
  c.cap ? `${c.name} load ${Math.round(c.cap.load * 10) / 10}/${c.cap.cores} cores, ${c.working} working, ${(c.cap.memMb / 1024).toFixed(1)} GB free` : `${c.name} did not say its load`

/** The machine to start on, and why in one line (for the log and the answer). Empty list: undefined. */
export function pickMachine(cands: Candidate[]): { pick: Candidate; why: string } | undefined {
  if (!cands.length) return undefined
  if (cands.length === 1) return { pick: cands[0], why: `${cands[0].name}: the only connected machine that can run it` }
  const score = (c: Candidate) => busy(c) - (c.here ? HOP_MARGIN : 0)
  const sorted = [...cands].sort((a, b) => score(a) - score(b) || Number(b.here) - Number(a.here))
  const pick = sorted[0]
  return { pick, why: `least busy: ${[pick, ...sorted.slice(1)].map(fmt).join(' · ')}` }
}
