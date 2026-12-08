// The leader lease of a fleet (docs/project/core-everywhere.md). Every machine runs the core; one of them, the leader,
// holds the lease and is the only one that acts for the person (weevboss, For you, automations, the app's state). The
// lease lives in one place, the witness: a small file on the hub (the machine the others reach over SSH), changed only
// under a lock, by compare-and-swap on its term. The term is the fencing token: it grows by one at every change of
// holder, every beat and every piece of mirrored state carries it, and a core that sees a higher term than its own
// stops leading at once.
//
// No side effect but the witness file itself, and no import of config.ts (config.ts reads the role through this at
// start): testable alone (server/lead-lease.test.ts).
import fs from 'node:fs'
import path from 'node:path'

/** How long a lease lasts after each renewal (witness clock). */
export const LEASE_MS = Number(process.env.WEEVILS_LEAD_LEASE_MS) || 30_000
/** An expired lease may be taken by another member only this long after it expired (clock rates, a slow renewal). */
export const GRACE_MS = Number(process.env.WEEVILS_LEAD_GRACE_MS) || 10_000
/** The leader renews this often. */
export const RENEW_MS = Number(process.env.WEEVILS_LEAD_RENEW_MS) || 10_000
/** The leader stops leading this long before its lease ends by its own clock, counted from when it asked. */
export const MARGIN_MS = Number(process.env.WEEVILS_LEAD_MARGIN_MS) || 5_000

export interface Lease {
  v: 1
  /** Grows by one at every change of holder: the fencing token. 0: never held. */
  term: number
  /** The member that may lead; '' when nobody does. */
  holder: string
  /** Witness clock, ms. */
  renewed: number
  expires: number
  /** Why the last change happened (take, give, release…), for the log and the app. */
  why?: string
  /** The member that gave the lease, on a handover. */
  from?: string
}

export const NO_LEASE: Lease = { v: 1, term: 0, holder: '', renewed: 0, expires: 0 }

export type WitnessOp =
  | { op: 'read' }
  /** Take a free or long-expired lease: `term` is the term the taker read; it gets term + 1. */
  | { op: 'take'; member: string; term: number }
  /** The holder, again: same term. */
  | { op: 'renew'; member: string; term: number }
  /** The holder hands the lease to `to` (a planned move, a saturated leader): term + 1, held by `to` for LEASE_MS. */
  | { op: 'give'; member: string; term: number; to: string }
  /** The holder lets it go at once: anyone may take it. */
  | { op: 'release'; member: string; term: number }

export interface WitnessAnswer {
  ok: boolean
  lease: Lease
  /** The witness clock when it answered. */
  now: number
  /** Why it said no. */
  why?: 'held' | 'term' | 'not-holder' | 'bad'
}

const MEMBER_RE = /^[a-z0-9][a-z0-9-]{0,39}$/

/** A lease nobody may still be using: free, released by its holder, or expired for longer than the grace. */
export const leaseFree = (l: Lease, now: number) => !l.holder || l.expires === 0 || now > l.expires + GRACE_MS

/** The witness's one decision: what the lease becomes after `op`, by its own clock. Pure. */
export function witnessApply(cur: Lease, o: WitnessOp, now: number): WitnessAnswer {
  if (o.op === 'read') return { ok: true, lease: cur, now }
  if (!MEMBER_RE.test(o.member) || !Number.isInteger(o.term) || o.term < 0) return { ok: false, lease: cur, now, why: 'bad' }
  if (o.op === 'take') {
    if (o.term !== cur.term) return { ok: false, lease: cur, now, why: 'term' }
    if (!leaseFree(cur, now)) return { ok: false, lease: cur, now, why: 'held' }
    return { ok: true, lease: { v: 1, term: cur.term + 1, holder: o.member, renewed: now, expires: now + LEASE_MS, why: 'take' }, now }
  }
  // Every other operation is the holder's, at the term it holds.
  if (cur.holder !== o.member) return { ok: false, lease: cur, now, why: 'not-holder' }
  if (o.term !== cur.term) return { ok: false, lease: cur, now, why: 'term' }
  if (o.op === 'renew') return { ok: true, lease: { ...cur, renewed: now, expires: now + LEASE_MS, why: 'renew' }, now }
  if (o.op === 'release') return { ok: true, lease: { ...cur, expires: 0, why: 'release' }, now }
  if (!MEMBER_RE.test(o.to) || o.to === o.member) return { ok: false, lease: cur, now, why: 'bad' }
  return { ok: true, lease: { v: 1, term: cur.term + 1, holder: o.to, renewed: now, expires: now + LEASE_MS, why: 'give', from: o.member }, now }
}

function readLease(file: string): Lease {
  try {
    const l = JSON.parse(fs.readFileSync(file, 'utf8')) as Lease
    if (l && l.v === 1 && Number.isInteger(l.term) && typeof l.holder === 'string') return l
  } catch {
    /* none yet */
  }
  return NO_LEASE
}

/** The witness file `file`, changed under its lock (a directory made atomically; a lock left by a process that died
 *  goes after 10 s, the critical section lasts milliseconds). Synchronous: weevilsd on the hub calls it at start, before
 *  anything else runs, and the `weevils-service lease` command of the other members calls it through SSH. */
export function witnessAt(file: string, o: WitnessOp, now = Date.now()): WitnessAnswer {
  if (o.op === 'read') return witnessApply(readLease(file), o, now)
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const lock = `${file}.lock`
  const until = Date.now() + 5_000
  for (;;) {
    try {
      fs.mkdirSync(lock)
      break
    } catch {
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > 10_000) fs.rmSync(lock, { recursive: true, force: true })
      } catch {
        /* gone meanwhile */
      }
      if (Date.now() > until) return { ok: false, lease: readLease(file), now, why: 'held' }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20)
    }
  }
  try {
    const a = witnessApply(readLease(file), o, now)
    if (a.ok) {
      const tmp = `${file}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(a.lease), { mode: 0o600 })
      fs.renameSync(tmp, file)
    }
    return a
  } finally {
    fs.rmSync(lock, { recursive: true, force: true })
  }
}

/** `weevils-service lease <op> <term> [to]` as the hub reads it, for the member its key belongs to. */
export function parseLeaseArgs(member: string, args: string[]): WitnessOp | null {
  const [op, t, to] = args
  const term = Number(t)
  if (op === 'read') return { op: 'read' }
  if (!Number.isInteger(term) || term < 0) return null
  if (op === 'take' || op === 'renew' || op === 'release') return { op, member, term }
  if (op === 'give' && to) return { op, member, term, to }
  return null
}

// ---------------------------------------------------------------- health: when a leader should hand over

export interface Health {
  /** Share of CPU time the hypervisor took from this machine (steal), 0..1, over the last interval; null: unknown. */
  steal: number | null
  /** 1-minute load average per core. */
  load: number
  /** The core's event loop: 99th percentile delay, ms (leaders only; null on a follower). */
  lag: number | null
  /** This core can serve the app (its interface is built). */
  canLead: boolean
}

export const SATURATED = {
  steal: Number(process.env.WEEVILS_LEAD_STEAL) || 0.4,
  load: Number(process.env.WEEVILS_LEAD_LOAD) || 2.5,
  lag: Number(process.env.WEEVILS_LEAD_LAG_MS) || 1_000,
}

/** Saturated now: CPU taken by the hypervisor, a run queue far longer than the cores, or an event loop that stalls. */
export const saturated = (h: Health) => (h.steal ?? 0) > SATURATED.steal || h.load > SATURATED.load || (h.lag ?? 0) > SATURATED.lag

/** CPU counters of /proc/stat's first line (Linux), or null. */
export function cpuTimes(text: string): { total: number; steal: number } | null {
  const m = /^cpu\s+(.+)$/m.exec(text)
  if (!m) return null
  const n = m[1].trim().split(/\s+/).map(Number)
  if (n.length < 8 || n.some((x) => !Number.isFinite(x))) return null
  return { total: n.slice(0, 8).reduce((a, b) => a + b, 0), steal: n[7] }
}

/** Steal over the interval between two readings of /proc/stat. */
export function stealBetween(a: { total: number; steal: number } | null, b: { total: number; steal: number } | null): number | null {
  if (!a || !b || b.total <= a.total) return null
  return Math.max(0, Math.min(1, (b.steal - a.steal) / (b.total - a.total)))
}

/** A run of saturated readings: saturated for `window` ms without a healthy reading in between. */
export class Streak {
  private since: number | null = null
  private healthySince: number | null = null
  private window: number
  constructor(window: number) {
    this.window = window
  }
  see(bad: boolean, now: number) {
    if (bad) {
      this.since ??= now
      this.healthySince = null
    } else {
      this.since = null
      this.healthySince ??= now
    }
  }
  /** Saturated for the whole window. */
  long(now: number) {
    return this.since !== null && now - this.since >= this.window
  }
  /** Healthy for at least `ms`. */
  healthyFor(ms: number, now: number) {
    return this.healthySince !== null && now - this.healthySince >= ms
  }
  reset() {
    this.since = null
    this.healthySince = null
  }
}

/** Members in the order the person prefers them as leader (WEEVILS_LEAD_PREFER: ids, comma-separated), then the hub,
 *  then the rest by name. */
export function preferenceOrder(members: string[], prefer: string[], hub: string): string[] {
  const rank = (id: string) => {
    const i = prefer.indexOf(id)
    return i >= 0 ? i : id === hub ? prefer.length : prefer.length + 1
  }
  return [...new Set(members)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
}
