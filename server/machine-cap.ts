// What this machine says of its room (GET /api/jobs/capacity, the hub's own candidate in placement, Tempo's seats):
// the heavy queue's capacity, the HOT signal, someone's own computer or not, and the cores its sessions may use
// (WEEVILS_GENTLE cores:<n>, server/gentle.ts). `hot` here is the one placement judges by (server/machine-pick.ts hot):
// the CPU or memory signal, or a load at 1.5 × the cores it lends. 2026-12-17: a desktop whose sessions ran on 6 of
// its 18 cores read « 54 % CPU, not hot » at load 47, so it never sent a test away nor said it was full.
import { gentleOf } from './gentle.ts'
import { capacity } from './heavy/jobs.ts'
import { pressure } from './infra.ts'
import { hot } from './machine-pick.ts'
import { personalHere } from './setup.ts'

export function capHere() {
  const personal = personalHere()
  const lent = gentleOf(process.env.WEEVILS_GENTLE, personal).cores
  const cap = { ...capacity(), ...pressure(), personal, ...(lent ? { lent } : {}) }
  return { ...cap, hot: hot({ id: '', name: '', here: true, working: 0, cap }) }
}
