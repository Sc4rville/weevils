// Which connected machine takes a new session nobody placed. The user's machines are one pool (2026-12-01: a task that
// needs a machine goes there, anything else to whichever machine is free, many sessions spread across all of them): a
// session asked on a machine goes there (core.ts startOn); one with nowhere asked goes to the least busy machine that
// can run it, read now, never to the main machine by habit. Pure: the caller gathers the facts.
//
// 2026-12-02 (« pourquoi t'ouvres pas juste des sessions dans les autres machines dispo quand y a plus de place ») the
// rules are hard, not a score to weigh: a saturated machine (the HOT signal, server/infra.ts isHot) is never picked
// while another machine can take the session; a cool machine that must first clone the repo comes before a saturated
// one that holds it; only when every machine is saturated does the session go to the least busy of them.

export interface Candidate {
  /** The machine's id, as its sessions carry it. */
  id: string
  name: string
  /** This machine (no hop): it wins a tie. */
  here: boolean
  /** Its sessions working right now. */
  working: number
  /** What its own weevilsd says (GET /api/jobs/capacity); null when it did not answer in time (an older weevils).
   *  hot: saturated by the HOT signal (absent: a weevils from before 2026-12-02, judged by its load). */
  cap: { cores: number; load: number; memMb: number; hot?: boolean; cpu?: number; mem?: number } | null
  /** It does not hold the session's repo and would clone it first. */
  clone?: boolean
}

/** Busy-ness, lower is freer: CPU load plus the sessions working, per core; a machine short of memory (under 2 GB
 *  free) or that did not say its load only comes after every machine that did. */
export function busy(c: Candidate): number {
  if (!c.cap) return 1000 + c.working
  const cores = Math.max(1, c.cap.cores)
  return (c.cap.load + c.working) / cores + (c.cap.memMb < 2048 ? 100 : 0)
}

/** A weevils that does not say whether it is hot: saturated when its load passes this × its cores (the heavy queue's
 *  « no room », server/heavy/queue.ts). */
export const HOT_LOAD = 1.5

/** Saturated: what the machine says (the HOT signal), else its load against its cores. A machine that said nothing is
 *  not called saturated: it already comes after every machine that answered (busy). */
export function hot(c: Candidate): boolean {
  if (!c.cap) return false
  return c.cap.hot ?? c.cap.load >= HOT_LOAD * Math.max(1, c.cap.cores)
}

/** A remote machine must be freer than this one by this much to be worth the hop (two idle machines: stay here). */
export const HOP_MARGIN = 0.15

const fmt = (c: Candidate) =>
  c.cap
    ? `${c.name} ${hot(c) ? 'saturated, ' : ''}load ${Math.round(c.cap.load * 10) / 10}/${c.cap.cores} cores, ${c.working} working, ${(c.cap.memMb / 1024).toFixed(1)} GB free${c.clone ? ', repo cloned there first' : ''}`
    : `${c.name} did not say its load`

export interface Pick {
  pick: Candidate
  /** Why, in one line (for the log and the CLI's answer). */
  why: string
  /** Every machine that could take it is saturated: it went to the least busy of them. */
  full: boolean
}

/** The machine to start on, and why in one line. Empty list: undefined. */
export function pickMachine(cands: Candidate[]): Pick | undefined {
  if (!cands.length) return undefined
  const holders = cands.filter((c) => !c.clone)
  const cool = cands.filter((c) => !hot(c))
  // A cool machine that holds the repo, else a cool one that clones it; every machine saturated: the holders only (a
  // clone takes time and lands on a machine just as full).
  const coolHolders = cool.filter((c) => !c.clone)
  const tier = coolHolders.length ? coolHolders : cool.length ? cool : holders.length ? holders : cands
  const full = !cool.length
  if (cands.length === 1) return { pick: cands[0], why: `${fmt(cands[0])}: the only connected machine that can run it`, full }
  const score = (c: Candidate) => busy(c) - (c.here ? HOP_MARGIN : 0)
  const sorted = [...tier].sort((a, b) => score(a) - score(b) || Number(b.here) - Number(a.here))
  const pick = sorted[0]
  const rest = cands.filter((c) => c !== pick).sort((a, b) => score(a) - score(b))
  const head = full ? 'every machine is saturated, least busy' : rest.some(hot) ? 'least busy, saturated machines skipped' : 'least busy'
  return { pick, why: `${head}: ${[pick, ...rest].map(fmt).join(' · ')}`, full }
}
