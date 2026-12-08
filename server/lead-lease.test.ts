// The leader lease (docs/project/core-everywhere.md): one holder at a time, the term as fencing token, a free lease
// only once expired past its grace, and a start that leads only when the witness confirms it.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { cpuTimes, GRACE_MS, LEASE_MS, NO_LEASE, parseLeaseArgs, preferenceOrder, saturated, stealBetween, Streak, witnessApply, witnessAt, type WitnessOp } from './lead-lease.ts'
import { decideStart, leadStart, readRole } from './lead-role.ts'

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lead-'))

describe('the witness', () => {
  it('gives a free lease to one taker, at term + 1, and refuses the second', () => {
    const a = witnessApply(NO_LEASE, { op: 'take', member: 'vps', term: 0 }, 1000)
    expect(a.ok).toBe(true)
    expect(a.lease).toMatchObject({ term: 1, holder: 'vps', expires: 1000 + LEASE_MS })
    const b = witnessApply(a.lease, { op: 'take', member: 'pc', term: 0 }, 1001)
    expect(b).toMatchObject({ ok: false, why: 'term' })
    const c = witnessApply(a.lease, { op: 'take', member: 'pc', term: 1 }, 1001)
    expect(c).toMatchObject({ ok: false, why: 'held' })
  })

  it('lets a lease be taken only once expired for longer than the grace', () => {
    const l = witnessApply(NO_LEASE, { op: 'take', member: 'vps', term: 0 }, 0).lease
    expect(witnessApply(l, { op: 'take', member: 'pc', term: 1 }, l.expires + GRACE_MS).ok).toBe(false)
    const t = witnessApply(l, { op: 'take', member: 'pc', term: 1 }, l.expires + GRACE_MS + 1)
    expect(t.lease).toMatchObject({ holder: 'pc', term: 2 })
  })

  it('renews, gives and releases for the holder at its term only', () => {
    const l = witnessApply(NO_LEASE, { op: 'take', member: 'vps', term: 0 }, 0).lease
    expect(witnessApply(l, { op: 'renew', member: 'pc', term: 1 }, 5).why).toBe('not-holder')
    expect(witnessApply(l, { op: 'renew', member: 'vps', term: 2 }, 5).why).toBe('term')
    expect(witnessApply(l, { op: 'renew', member: 'vps', term: 1 }, 5).lease.expires).toBe(5 + LEASE_MS)
    // An old holder whose lease expired but nobody took it: renewing is still safe (same holder, same term).
    expect(witnessApply(l, { op: 'renew', member: 'vps', term: 1 }, l.expires + 10 * GRACE_MS).ok).toBe(true)
    const g = witnessApply(l, { op: 'give', member: 'vps', term: 1, to: 'pc' }, 7)
    expect(g.lease).toMatchObject({ holder: 'pc', term: 2, from: 'vps', expires: 7 + LEASE_MS })
    // The old holder, after giving: refused everything.
    expect(witnessApply(g.lease, { op: 'renew', member: 'vps', term: 1 }, 8).ok).toBe(false)
    const r = witnessApply(g.lease, { op: 'release', member: 'pc', term: 2 }, 9)
    expect(r.lease.expires).toBe(0)
    expect(witnessApply(r.lease, { op: 'take', member: 'vps', term: 2 }, 10).lease).toMatchObject({ holder: 'vps', term: 3 })
  })

  it('refuses names that are not member ids', () => {
    expect(witnessApply(NO_LEASE, { op: 'take', member: '../x', term: 0 }, 1).why).toBe('bad')
    expect(parseLeaseArgs('pc', ['take', '-1'])).toBeNull()
    expect(parseLeaseArgs('pc', ['give', '3'])).toBeNull()
    expect(parseLeaseArgs('pc', ['give', '3', 'vps'])).toEqual({ op: 'give', member: 'pc', term: 3, to: 'vps' })
  })

  it('keeps one holder when many processes race for the same file', async () => {
    const dir = tmp()
    const file = path.join(dir, 'lease.json')
    const script = path.join(import.meta.dirname, 'lead-witness.ts')
    const runs = Array.from({ length: 8 }, (_, i) => new Promise<string>((resolve) => {
      const p = spawn(process.execPath, [script, `m${i}`, 'take', '0'], { env: { ...process.env, WEEVILS_LEAD_WITNESS: file } })
      let out = ''
      p.stdout.on('data', (d) => (out += d))
      p.on('close', () => resolve(out))
    }))
    const answers = (await Promise.all(runs)).map((o) => JSON.parse(o))
    expect(answers.filter((a) => a.ok)).toHaveLength(1)
    const winner = answers.find((a) => a.ok).lease.holder
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toMatchObject({ holder: winner, term: 1 })
  }, 60_000)
})

describe('the start', () => {
  const fake = () => {
    let l = NO_LEASE
    let clock = 1_000_000
    return {
      at: (t: number) => (clock = t),
      lease: () => l,
      witness: (o: WitnessOp) => {
        const a = witnessApply(l, o, clock)
        if (a.ok) l = a.lease
        return a
      },
    }
  }

  it('the main machine leads first; a spoke follows', () => {
    const w = fake()
    expect(decideStart({ me: 'vps', was: null, main: true, witness: w.witness })).toMatchObject({ role: 'leader', term: 1 })
    expect(decideStart({ me: 'pc', was: null, main: false, witness: w.witness })).toMatchObject({ role: 'follower', term: 1, why: 'vps leads' })
  })

  it('a leader that restarts after another took over follows; one still holding leads again', () => {
    const w = fake()
    decideStart({ me: 'vps', was: null, main: true, witness: w.witness })
    expect(decideStart({ me: 'vps', was: { role: 'leader', term: 1, at: 0 }, main: true, witness: w.witness })).toMatchObject({ role: 'leader', term: 1 })
    w.at(1_000_000 + LEASE_MS + GRACE_MS + 10)
    expect(decideStart({ me: 'pc', was: { role: 'leader', term: 1, at: 0 }, main: false, witness: w.witness })).toMatchObject({ role: 'leader', term: 2 })
    expect(decideStart({ me: 'vps', was: { role: 'leader', term: 1, at: 0 }, main: true, witness: w.witness })).toMatchObject({ role: 'follower', term: 2, why: 'pc leads' })
  })

  it('never leads without an answer from the witness', () => {
    expect(decideStart({ me: 'vps', was: { role: 'leader', term: 4, at: 0 }, main: true, witness: () => null })).toEqual({ role: 'follower', term: 4, why: 'witness unreachable' })
  })

  it('reads the witness file on the hub at start, and writes the role', () => {
    const dataDir = tmp()
    const configDir = tmp()
    const env = { WEEVILS_LEAD: '1', WEEVILS_ORCHESTRATOR: '1', WEEVILS_REMOTES: 'pc=http://127.0.0.1:4193' }
    const s = leadStart({ dataDir, configDir, me: 'vps', env })
    expect(s).toMatchObject({ on: true, role: 'leader', term: 1, hubAlias: '', members: 'pc=http://127.0.0.1:4193' })
    expect(readRole(dataDir)).toMatchObject({ role: 'leader', term: 1 })
    expect(leadStart({ dataDir, configDir, me: 'vps', env: { ...env, WEEVILS_LEAD: '0' } })).toMatchObject({ on: false })
  })

  it('a spoke reaches the witness through ssh to its hub, and leads only with its answer', () => {
    const dataDir = tmp()
    const configDir = tmp()
    const bin = tmp()
    // A fake ssh: runs the witness locally on a file of the test, as the hub's weevils-service would.
    const witness = path.join(tmp(), 'lease.json')
    fs.writeFileSync(path.join(bin, 'ssh'), `#!/bin/sh\nwhile [ "$1" = -o ]; do shift 2; done\nshift\n[ "$1" = weevils-service ] && [ "$2" = lease ] || exit 9\nshift 2\nWEEVILS_LEAD_WITNESS=${witness} exec "${process.execPath}" "${path.join(import.meta.dirname, 'lead-witness.ts')}" "$@"\n`, { mode: 0o755 })
    const PATH = `${bin}:${process.env.PATH}`
    fs.writeFileSync(path.join(configDir, 'service.conf'), "WEEVILS_ROLE=secondary\nWEEVILS_MAIN_HOST='weevils-vps'\n")
    const old = process.env.PATH
    process.env.PATH = PATH
    try {
      execFileSync(process.execPath, [path.join(import.meta.dirname, 'lead-witness.ts'), 'vps', 'take', '0'], { env: { ...process.env, WEEVILS_LEAD_WITNESS: witness } })
      expect(leadStart({ dataDir, configDir, me: 'pc', env: { WEEVILS_LEAD: '1', WEEVILS_MACHINE: 'pc' } })).toMatchObject({ role: 'follower', term: 1, hubAlias: 'weevils-vps' })
      // It was leading before (its role file): the lease is held by the hub, so it follows.
      fs.writeFileSync(path.join(dataDir, 'lead', 'role.json'), JSON.stringify({ role: 'leader', term: 1, at: 0 }))
      expect(leadStart({ dataDir, configDir, me: 'pc', env: { WEEVILS_LEAD: '1', WEEVILS_MACHINE: 'pc' } })).toMatchObject({ role: 'follower', why: 'vps leads' })
      // The hub released it: the spoke that was leading takes it.
      execFileSync(process.execPath, [path.join(import.meta.dirname, 'lead-witness.ts'), 'vps', 'release', '1'], { env: { ...process.env, WEEVILS_LEAD_WITNESS: witness } })
      fs.writeFileSync(path.join(dataDir, 'lead', 'role.json'), JSON.stringify({ role: 'leader', term: 1, at: 0 }))
      // Released means expired at 0: past its grace at once.
      expect(leadStart({ dataDir, configDir, me: 'pc', env: { WEEVILS_LEAD: '1', WEEVILS_MACHINE: 'pc' } })).toMatchObject({ role: 'leader', term: 2 })
    } finally {
      process.env.PATH = old
    }
  }, 60_000)
})

describe('health', () => {
  it('reads steal from /proc/stat between two readings', () => {
    const a = cpuTimes('cpu  100 0 100 700 0 0 0 100 0 0\ncpu0 1 2 3')
    const b = cpuTimes('cpu  150 0 150 750 0 0 0 250 0 0\n')
    expect(stealBetween(a, b)).toBeCloseTo(150 / 300)
    expect(cpuTimes('nothing')).toBeNull()
  })

  it('calls a machine saturated on steal, load or a stalled loop', () => {
    expect(saturated({ steal: 0.65, load: 0.2, lag: 10, canLead: true })).toBe(true)
    expect(saturated({ steal: 0.05, load: 4, lag: 10, canLead: true })).toBe(true)
    expect(saturated({ steal: null, load: 0.1, lag: 3000, canLead: true })).toBe(true)
    expect(saturated({ steal: 0.05, load: 0.5, lag: 30, canLead: true })).toBe(false)
  })

  it('needs a whole window of bad readings, and a healthy run to hand back', () => {
    const s = new Streak(1000)
    s.see(true, 0)
    s.see(true, 500)
    expect(s.long(900)).toBe(false)
    expect(s.long(1000)).toBe(true)
    s.see(false, 1100)
    expect(s.long(2000)).toBe(false)
    expect(s.healthyFor(500, 1500)).toBe(false)
    expect(s.healthyFor(500, 1600)).toBe(true)
  })

  it('orders members: the preferred, then the hub, then by name', () => {
    expect(preferenceOrder(['pc', 'vps', 'nas'], [], 'vps')).toEqual(['vps', 'nas', 'pc'])
    expect(preferenceOrder(['pc', 'vps', 'nas'], ['nas'], 'vps')).toEqual(['nas', 'vps', 'pc'])
  })
})

describe('the witness file', () => {
  it('survives a lock left by a process that died', () => {
    const file = path.join(tmp(), 'lease.json')
    fs.mkdirSync(`${file}.lock`)
    const old = new Date(Date.now() - 20_000)
    fs.utimesSync(`${file}.lock`, old, old)
    expect(witnessAt(file, { op: 'take', member: 'vps', term: 0 }).ok).toBe(true)
  })
})
