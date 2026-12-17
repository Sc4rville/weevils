// Which connected machine takes a new session nobody placed. The user's machines are one pool (2026-12-01: a task that
// needs a machine goes there, anything else to whichever machine is free, many sessions spread across all of them): a
// session asked on a machine goes there (core.ts startOn); one with nowhere asked goes to the machine this install
// prefers (WEEVILS_PLACEMENT) while it has room, else to the least busy machine that can run it, read now. Pure: the
// caller gathers the facts.
//
// 2026-12-02 (« pourquoi t'ouvres pas juste des sessions dans les autres machines dispo quand y a plus de place ») the
// rules are hard, not a score to weigh: a saturated machine (the HOT signal, server/infra.ts isHot) is never picked
// while another machine can take the session; a cool machine that must first clone the repo comes before a saturated
// one that holds it; only when every machine is saturated does the session go to the least busy of them.
//
// 2026-12-07 (the owner: « [mon PC] lag, on moi vps par défaut »): three sessions started at once all landed on a
// just-rebooted 18-core desktop, which looked four times freer per core than a 4-core server at load 2; their tests
// then took it to load 40 under its owner's hands. Now:
// - placement is a per-install setting, WEEVILS_PLACEMENT: `balanced` (the default for everyone: the least busy rule)
//   or `prefer:<machine>` (the owner's install: `prefer:vps`, the always-on server; « VPS by default » is a taste,
//   never a product default; a talk with the user writes it, no onboarding step). The preferred machine takes every
//   session nobody placed while it is not saturated (HOT) and has room in this minute's burst (BURST_CORES); only then
//   does the least busy rule pick across the pool, that machine included. A fresh install, or one machine, changes
//   nothing;
// - sessions just placed on a machine (the last minute) count as working there before they spin up, so a burst never
//   piles onto one machine;
// - someone's own computer (a laptop, a desktop, a Mac: `personal`, said by its weevilsd) that is not the preferred
//   machine is judged as if it had at most PERSONAL_CORES cores: its idle cores are its owner's, not long work's.
//
// 2026-12-17 (the owner, 05:00: « where does it all land? there are a lot of sessions »): his desktop ran 11
// sessions at load 47 on 18 cores with 2 GB free while a 12-core server sat at load 0. A machine over its cores (its
// load above the cores it lends: all of them, PERSONAL_CORES on someone's own computer, the WEEVILS_GENTLE cap when
// it says one) or short of memory has no room: it is never picked, the preferred machine included, while another
// machine has room. Only « saturated » (HOT) still means « every machine full, the session waits ».

export interface Candidate {
  /** The machine's id, as its sessions carry it. */
  id: string
  name: string
  /** This machine (no hop): it wins a tie. */
  here: boolean
  /** Its sessions working right now. */
  working: number
  /** Sessions placed there in the last minute (BURST_MS), counted before they show as working. */
  recent?: number
  /** What its own weevilsd says (GET /api/jobs/capacity); null when it did not answer in time (an older weevils).
   *  hot: saturated by the HOT signal (absent: a weevils from before 2026-12-02, judged by its load). personal: someone's
   *  own computer, a laptop, a desktop, a Mac (absent: not known yet, or a weevils from before 2026-12-07). lent: the
   *  cores its sessions may use (WEEVILS_GENTLE cores:<n>, server/gentle.ts; absent: all of them, or an older weevils). */
  cap: { cores: number; load: number; memMb: number; hot?: boolean; cpu?: number; mem?: number; personal?: boolean; lent?: number } | null
  /** It does not hold the session's repo and would clone it first. */
  clone?: boolean
}

/** Someone's own computer lends the pool at most this many cores' worth of work (the rest is its owner's). */
export const PERSONAL_CORES = 4

/** A burst: sessions placed within this long of each other count where they went before they show as working. */
export const BURST_MS = 60_000

/** The default machine takes one new session per this many of its cores in a burst (a 4-core server: two a minute),
 *  then the least busy rule shares the rest. */
export const BURST_CORES = 2

/** Busy-ness, lower is freer: CPU load plus the sessions working or just placed, per core (someone's own computer:
 *  per core it lends, PERSONAL_CORES at most, unless `owned` says it is the preferred machine); a machine short of
 *  memory (under 2 GB free) or that did not say its load only comes after every machine that did. */
export function busy(c: Candidate, owned = false): number {
  const sessions = c.working + (c.recent ?? 0)
  if (!c.cap) return 1000 + sessions
  return (c.cap.load + sessions) / seats(c, owned) + (c.cap.memMb < LOW_MEM_MB ? 100 : 0)
}

/** Under this much free memory a machine has no room for a new session. */
export const LOW_MEM_MB = 2048

/** The cores a machine lends new work: all of them; on someone's own computer PERSONAL_CORES at most (unless `owned`:
 *  it is the preferred machine); never more than its WEEVILS_GENTLE cap. 1 at least. */
export function seats(c: Candidate, owned = false): number {
  if (!c.cap) return 1
  const cores = Math.max(1, c.cap.cores)
  const mine = c.cap.personal && !owned ? Math.min(cores, PERSONAL_CORES) : cores
  return Math.max(1, Math.min(mine, c.cap.lent && c.cap.lent > 0 ? c.cap.lent : cores))
}

/** Room for a new session: it said its load, is not saturated, its load is not above the cores it lends, and it has
 *  memory left. A machine without room is never picked while another has some. */
export function roomy(c: Candidate, owned = false): boolean {
  return !!c.cap && !hot(c) && c.cap.load <= seats(c, owned) && c.cap.memMb >= LOW_MEM_MB
}

/** The default machine's room in a burst: how many sessions it takes within BURST_MS before the pool shares them. */
export const burstRoom = (c: Candidate) => Math.max(1, Math.floor((c.cap?.cores ?? 1) / BURST_CORES))

/** How this install places sessions nobody placed, WEEVILS_PLACEMENT (read at each call: `weevils config set` applies
 *  at once): `balanced` (the default, also when empty or unreadable), the least busy machine of the pool; or
 *  `prefer:<machine>` (a machine's name or id), that machine while it has room. Returns the preferred machine, '' for
 *  balanced. A per-install choice, never a product default: the user agrees on it in a talk, which writes it. */
export function defaultMachine(env: NodeJS.ProcessEnv = process.env): string {
  const m = /^\s*prefer\s*:\s*(\S.*?)\s*$/i.exec(env.WEEVILS_PLACEMENT ?? '')
  return m ? m[1] : ''
}

/** The candidate a default machine setting names, by its id or its name, in any case. */
export function findDefault(cands: Candidate[], name: string): Candidate | undefined {
  const n = name.trim().toLowerCase()
  if (!n) return undefined
  return cands.find((c) => c.id.toLowerCase() === n) ?? cands.find((c) => c.name.toLowerCase() === n)
}

/** Saturated when the load passes this × the core count (the heavy queue's
 *  « no room », server/heavy/queue.ts). */
export const HOT_LOAD = 1.5

/** Saturated when either signal is high. A CPU average can miss a long run queue. A machine that said nothing is
 *  not called saturated: it already comes after every machine that answered (busy). */
export function hot(c: Candidate): boolean {
  if (!c.cap) return false
  const cores = Math.max(1, Math.min(c.cap.cores, c.cap.lent && c.cap.lent > 0 ? c.cap.lent : c.cap.cores))
  return c.cap.hot === true || c.cap.load >= HOT_LOAD * cores
}

/** A remote machine must be freer than this one by this much to be worth the hop (two idle machines: stay here). */
export const HOP_MARGIN = 0.15

const fmt = (c: Candidate, owned = false) =>
  c.cap
    ? `${c.name} ${hot(c) ? 'saturated, ' : !roomy(c, owned) ? 'no room, ' : ''}load ${Math.round(c.cap.load * 10) / 10}/${c.cap.cores} cores${c.cap.personal ? ' (personal computer)' : ''}, ${c.working} working${c.recent ? `, ${c.recent} just started` : ''}, ${(c.cap.memMb / 1024).toFixed(1)} GB free${c.clone ? ', repo cloned there first' : ''}`
    : `${c.name} did not say its load`

export interface Pick {
  pick: Candidate
  /** Why, in one line (for the log and the CLI's answer). */
  why: string
  /** Every machine that could take it is saturated: it went to the least busy of them. */
  full: boolean
}

/** The machine to start on, and why in one line. Empty list: undefined. `prefer`: the default machine's name or id
 *  (defaultMachine()); it wins while it said its load, is not saturated and has room in this minute's burst. */
export function pickMachine(cands: Candidate[], prefer = ''): Pick | undefined {
  if (!cands.length) return undefined
  const holders = cands.filter((c) => !c.clone)
  const cool = cands.filter((c) => !hot(c))
  const full = !cool.length
  if (cands.length === 1) return { pick: cands[0], why: `${fmt(cands[0])}: the only connected machine that can run it`, full }
  const def = findDefault(cands, prefer)
  const score = (c: Candidate) => busy(c, c === def) - (c.here ? HOP_MARGIN : 0)
  const others = (pick: Candidate) => cands.filter((c) => c !== pick).sort((a, b) => score(a) - score(b))
  const room = cands.filter((c) => roomy(c, c === def))
  const show = (c: Candidate) => fmt(c, c === def)
  // The default machine first: cool, its load known, room left in this burst, and not over its cores while another
  // machine has room. Its repo missing there: cloned first (core.ts), and if that fails the pool picks among the others.
  if (def?.cap && !hot(def) && (def.recent ?? 0) < burstRoom(def) && (roomy(def, true) || !room.length)) {
    return { pick: def, why: `default machine: ${[def, ...others(def)].map(show).join(' · ')}`, full: false }
  }
  // A machine with room that holds the repo, else one with room that clones it; then a cool one (over its cores, but
  // not saturated) that holds it, else clones it; every machine saturated: the holders only (a clone takes time and
  // lands on a machine just as full).
  const roomHolders = room.filter((c) => !c.clone)
  const coolHolders = cool.filter((c) => !c.clone)
  const tier = roomHolders.length ? roomHolders : room.length ? room : coolHolders.length ? coolHolders : cool.length ? cool : holders.length ? holders : cands
  const sorted = [...tier].sort((a, b) => score(a) - score(b) || Number(b.here) - Number(a.here))
  const pick = sorted[0]
  const rest = others(pick)
  const skip = !def ? '' : !def.cap ? `default machine ${def.name} did not say its load, ` : hot(def) ? `default machine ${def.name} saturated, ` : !roomy(def, true) ? `default machine ${def.name} has no room, ` : `default machine ${def.name} took ${def.recent} this minute, `
  const head = full ? 'every machine is saturated, least busy' : `${skip}${rest.some((c) => c !== def && hot(c)) ? 'least busy, saturated machines skipped' : rest.some((c) => c !== def && !roomy(c)) && roomy(pick, pick === def) ? 'least busy, machines without room skipped' : 'least busy'}`
  return { pick, why: `${head}: ${[pick, ...rest].map(show).join(' · ')}`, full }
}
