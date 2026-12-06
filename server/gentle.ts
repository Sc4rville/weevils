// Sessions on someone's own computer stay gentle with it (2026-12-07, the owner: his desktop lagged at load 40 under three
// sessions' test suites, builds and browsers). A session weevils starts there runs, with every process it starts, at
// low priority: CPU niceness 10 and idle disk priority, so the desktop's own apps always come first. Nothing is
// refused and no machine is preferred: the work only yields. Optionally, on top, a core cap: the sessions of this
// machine run on a few of its cores only (CPU affinity, the last ones: on a hybrid Intel chip its efficiency cores),
// and the tools that size their workers by the cores they may use (Node's availableParallelism: Vitest, Playwright,
// tsc's builders; make, cargo) start fewer of them.
//
// WEEVILS_GENTLE, on the machine that runs the sessions (read at each start: `weevils config set` applies at once):
// - `auto` (the default, also when empty or unreadable): low priority on someone's own computer (a laptop, a desktop,
//   a Mac: server/setup.ts personalHere), normal on a server;
// - `on`: low priority on any machine; `off`: never;
// - `cores:<n>` or `cores:half`: low priority and at most n of its cores (half of them) for its sessions.
// weevboss's own session is never lowered: it is the one the user talks to.
import os from 'node:os'

export type Gentle = { low: boolean; cores?: number }

/** What WEEVILS_GENTLE asks on this machine. `personal`: someone's own computer (undefined: not known yet, not lowered). */
export function gentleOf(setting: string | undefined, personal: boolean | undefined, cores = os.availableParallelism()): Gentle {
  const v = (setting ?? '').trim().toLowerCase()
  if (v === 'off' || v === '0' || v === 'no') return { low: false }
  if (v === 'on' || v === '1' || v === 'yes') return { low: true }
  const m = /^cores\s*:\s*(half|\d+)$/.exec(v)
  if (m) {
    const n = m[1] === 'half' ? Math.floor(cores / 2) : Number(m[1])
    return { low: true, cores: Math.max(1, Math.min(cores, n)) }
  }
  return { low: !!personal }
}

/** The commands put before a session's own to make it gentle: nice and ionice (Linux), the core cap by taskset
 *  (Linux) or background QoS on a Mac (taskpolicy -b: no affinity there, its efficiency cores instead). Only the tools
 *  this machine has (`has`); [] when nothing is asked. */
export function gentlePrefix(g: Gentle, has: (bin: string) => boolean, platform: NodeJS.Platform = process.platform, cores = os.availableParallelism()): string[] {
  if (!g.low) return []
  const out: string[] = []
  if (has('nice')) out.push('nice', '-n', '10')
  if (platform === 'linux' && has('ionice')) out.push('ionice', '-c', '3')
  if (g.cores && g.cores < cores) {
    if (platform === 'linux' && has('taskset')) out.push('taskset', '-c', `${cores - g.cores}-${cores - 1}`)
    else if (platform === 'darwin' && has('taskpolicy')) out.push('taskpolicy', '-b')
  }
  return out
}

/** Environment hints for the core cap: the build tools that read a job count from the environment. */
export function gentleEnv(g: Gentle): Record<string, string> {
  if (!g.cores) return {}
  return { MAKEFLAGS: `-j${g.cores}`, CARGO_BUILD_JOBS: String(g.cores) }
}
