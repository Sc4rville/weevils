// The edge report (server/edge-report.ts): what GitHub is told about the commit an edge install runs, and the
// maintainer's release controls. gh and git are stand-ins that record what they were asked.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { CLEAN_MS, EdgeReporter, againstFromUpdate, decide, nextSlot, releaseControls, repoOf, startClock, type Run } from './edge-report.ts'

const A = 'a'.repeat(40)
const B = 'b'.repeat(40)
const C = 'c'.repeat(40)
const H = 3600_000
const T0 = Date.parse('2026-12-07T10:00:00Z')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-edge-'))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

describe('what to say', () => {
  it('pending once, then nothing until the 48 hours, then success once', () => {
    const c = { commit: A, since: T0 }
    expect(decide(c, T0)).toEqual({ state: 'pending', description: 'running on edge since 2026-12-07T10:00:00.000Z' })
    expect(decide({ ...c, reported: 'pending' }, T0 + 47 * H)).toBeNull()
    expect(decide({ ...c, reported: 'pending' }, T0 + CLEAN_MS)).toEqual({ state: 'success', description: '48 h clean on edge' })
    expect(decide({ ...c, reported: 'success' }, T0 + 60 * H)).toBeNull()
  })
  it('a crash is a failure, even after a success; a failure stays', () => {
    expect(decide({ commit: A, since: T0, crashed: true, reported: 'success' }, T0 + 50 * H)).toEqual({ state: 'failure', description: 'crashed on edge' })
    expect(decide({ commit: A, since: T0, reported: 'failure' }, T0 + 50 * H)).toBeNull()
  })
})

describe('what weevils-update says', () => {
  it('a rollback counts against the version it tried; going back by hand against the version left', () => {
    expect(againstFromUpdate({ last_outcome: 'rolled-back', last_from: A, last_to: B })).toEqual({ sha: B, description: 'rolled back on edge' })
    expect(againstFromUpdate({ last_outcome: 'went-back', last_from: A, last_to: B })).toEqual({ sha: A, description: 'gone back from by hand on edge' })
  })
  it('anything else, or a file that is not what it should be: nothing', () => {
    for (const u of [{ last_outcome: 'updated', last_to: B }, { last_outcome: 'rolled-back', last_to: 'abc' }, { last_outcome: 'rolled-back', last_to: 42 }, null]) expect(againstFromUpdate(u as never)).toBeNull()
  })
})

describe('the clock at a start', () => {
  const dead = () => false
  it('the same commit keeps its clock (a restart); another commit starts a new one', () => {
    expect(startClock({ commit: A, since: T0, reported: 'pending' }, null, A, T0 + 5 * H, 2, dead).clock).toEqual({ commit: A, since: T0, reported: 'pending' })
    expect(startClock({ commit: A, since: T0 }, null, B, T0 + 5 * H, 2, dead).clock).toEqual({ commit: B, since: T0 + 5 * H })
  })
  it('a marker left by a dead process of this commit: a crash of this commit', () => {
    expect(startClock({ commit: A, since: T0 }, { commit: A, pid: 1, start: T0 }, A, T0 + H, 2, dead).clock.crashed).toBe(true)
  })
  it('the marker of a process still alive is no crash', () => {
    expect(startClock({ commit: A, since: T0 }, { commit: A, pid: 1, start: T0 }, A, T0 + H, 2, () => true).clock.crashed).toBeUndefined()
  })
  it('a marker left by a dead process of another commit: that commit crashed', () => {
    const r = startClock({ commit: A, since: T0 }, { commit: A, pid: 1, start: T0 }, B, T0 + H, 2, dead)
    expect(r).toEqual({ clock: { commit: B, since: T0 + H }, crashedOther: A })
  })
})

describe('small parts', () => {
  it('the repository from a remote URL', () => {
    expect(repoOf('https://github.com/owner/repo.git\n')).toBe('owner/repo')
    expect(repoOf('git@github.com:owner/re.po.git')).toBe('owner/re.po')
    expect(repoOf('https://github.com/owner/repo')).toBe('owner/repo')
    expect(repoOf('https://gitlab.com/owner/repo.git')).toBeNull()
  })
  it('the next run of the workflow (every 6 hours at :17, UTC)', () => {
    expect(new Date(nextSlot(Date.parse('2026-12-07T10:00:00Z'))).toISOString()).toBe('2026-12-07T12:17:00.000Z')
    expect(new Date(nextSlot(Date.parse('2026-12-07T12:17:00Z'))).toISOString()).toBe('2026-12-07T12:17:00.000Z')
    expect(new Date(nextSlot(Date.parse('2026-12-07T23:00:00Z'))).toISOString()).toBe('2026-12-08T00:17:00.000Z')
  })
})

/** An install: its data folder, its checkout (dist/build.json), gh and git answering from a table. */
function install(o: { commit?: string; ghOk?: boolean; refuse?: (args: string[]) => boolean; answers?: Record<string, string> } = {}) {
  const home = fs.mkdtempSync(path.join(root, 'i-'))
  const data = path.join(home, 'data')
  const app = path.join(home, 'app')
  fs.mkdirSync(path.join(app, 'dist'), { recursive: true })
  fs.mkdirSync(data)
  const build = (c: string) => fs.writeFileSync(path.join(app, 'dist', 'build.json'), JSON.stringify({ commit: c, at: 1 }))
  build(o.commit ?? A)
  const calls: string[][] = []
  const run: Run = async (cmd, args) => {
    calls.push([cmd, ...args])
    if (cmd === 'git' && args.includes('get-url')) return { ok: true, out: 'https://github.com/owner/repo.git\n' }
    if (cmd === 'git' && args.includes('rev-parse')) return { ok: true, out: `${B}\n` }
    if (cmd === 'git' && args.includes('merge-base')) return { ok: false, out: '' }
    if (cmd === 'gh' && args[0] === 'auth') return { ok: o.ghOk !== false, out: '' }
    if (o.refuse?.(args)) return { ok: false, out: '' }
    const key = Object.keys(o.answers ?? {}).find((k) => args.join(' ').includes(k))
    return { ok: true, out: key ? o.answers![key] : '{}' }
  }
  let now = T0
  const logs: string[] = []
  const mk = (pid = 100) => new EdgeReporter({ dataDir: data, appDir: app, run, now: () => now, pid, alive: () => false, log: (m) => logs.push(m) })
  const statuses = () => calls.filter((c) => c[0] === 'gh' && c[1] === 'api' && c[3] === 'POST').map((c) => `${c[4].split('/').pop()!.slice(0, 1)} ${c.find((x) => x.startsWith('state='))} ${c.find((x) => x.startsWith('description='))}`)
  return { data, app, calls, logs, statuses, build, mk, at: (t: number) => { now = t } }
}

describe('reporting', () => {
  it('pending at the first look, nothing more until 48 hours, then success; a restart keeps the clock', async () => {
    const i = install()
    let r = i.mk()
    r.start()
    await r.tick()
    await r.tick()
    expect(i.statuses()).toEqual(['a state=pending description=running on edge since 2026-12-07T10:00:00.000Z'])
    expect(i.calls.find((c) => c[3] === 'POST')).toContain('context=weevils/edge')
    // A clean restart 30 hours in (the marker went with the stop signal).
    r.clearMarker()
    i.at(T0 + 30 * H)
    r = i.mk(101)
    r.start()
    await r.tick()
    expect(i.statuses()).toHaveLength(1)
    i.at(T0 + 48 * H)
    await r.tick()
    await r.tick()
    expect(i.statuses()[1]).toBe('a state=success description=48 h clean on edge')
    expect(i.statuses()).toHaveLength(2)
  })

  it('a process that ended without a stop signal: crashed, and that commit never gets success', async () => {
    const i = install()
    i.mk(100).start()
    // pid 100 died without clearing its marker; the same commit starts again.
    i.at(T0 + H)
    const r = i.mk(101)
    r.start()
    await r.tick()
    i.at(T0 + 60 * H)
    await r.tick()
    expect(i.statuses()).toEqual(['a state=failure description=crashed on edge'])
  })

  it('weevils-update rolled a commit back: failure on it, once', async () => {
    const i = install({ commit: A })
    fs.writeFileSync(path.join(i.data, 'update.json'), JSON.stringify({ last_outcome: 'rolled-back', last_from: A, last_to: C, last_at: '1' }))
    const r = i.mk()
    r.start()
    await r.tick()
    await r.tick()
    expect(i.statuses()).toEqual(['c state=failure description=rolled back on edge', 'a state=pending description=running on edge since 2026-12-07T10:00:00.000Z'])
  })

  it('an update rolled back: the version tried gets failure, the version before keeps its clock and its success', async () => {
    const i = install({ commit: A })
    const r = i.mk()
    r.start()
    await r.tick()
    i.at(T0 + 50 * H)
    await r.tick()
    expect(i.statuses()).toEqual(['a state=pending description=running on edge since 2026-12-07T10:00:00.000Z', 'a state=success description=48 h clean on edge'])
    // weevils-update installs C, it does not start well, back to A.
    i.build(C)
    await r.tick()
    i.build(A)
    fs.writeFileSync(path.join(i.data, 'update.json'), JSON.stringify({ last_outcome: 'rolled-back', last_from: A, last_to: C }))
    await r.tick()
    await r.tick()
    expect(i.statuses().slice(2)).toEqual(['c state=pending description=running on edge since 2026-12-09T12:00:00.000Z', 'c state=failure description=rolled back on edge'])
    expect(r.clock).toEqual({ commit: A, since: T0, reported: 'success' })
  })

  it('a deploy rebuilds the app without a restart: the new commit gets its own clock', async () => {
    const i = install({ commit: A })
    const r = i.mk()
    r.start()
    await r.tick()
    i.build(B)
    i.at(T0 + 2 * H)
    await r.tick()
    expect(i.statuses()[1]).toBe('b state=pending description=running on edge since 2026-12-07T12:00:00.000Z')
    expect(JSON.parse(fs.readFileSync(path.join(i.data, 'edge-alive.json'), 'utf8')).commit).toBe(B)
  })

  it('gh missing or signed out: nothing said, logged once', async () => {
    const i = install({ ghOk: false })
    const r = i.mk()
    r.start()
    await r.tick()
    await r.tick()
    expect(i.statuses()).toEqual([])
    expect(i.logs.filter((l) => /signed out/.test(l))).toHaveLength(1)
  })

  it('a status GitHub refuses (a commit not on GitHub): tried again an hour later, not at every look', async () => {
    const i = install({ refuse: (a) => a[2] === 'POST' })
    const r = i.mk()
    r.start()
    await r.tick()
    i.at(T0 + 10 * 60_000)
    await r.tick()
    expect(i.calls.filter((c) => c[3] === 'POST')).toHaveLength(1)
    i.at(T0 + 61 * 60_000)
    await r.tick()
    expect(i.calls.filter((c) => c[3] === 'POST')).toHaveLength(2)
  })

  it('no data yet, no commit: nothing at all', async () => {
    const i = install()
    fs.rmSync(path.join(i.app, 'dist', 'build.json'))
    const r = i.mk()
    r.start('')
    await r.tick()
    expect(i.calls.filter((c) => c[0] === 'gh')).toEqual([])
  })
})

describe('the maintainer’s controls', () => {
  it('hold and resume: the workflow disabled and enabled on the repository', async () => {
    const i = install()
    const r = i.mk()
    r.start()
    const c = releaseControls(r, { run: (cmd, a) => (i.calls.push([cmd, ...a]), Promise.resolve({ ok: true, out: '' })) })
    expect(await c.hold()).toEqual({ ok: true })
    expect(await c.resume()).toEqual({ ok: true })
    expect(i.calls.filter((x) => x[1] === 'workflow')).toEqual([['gh', 'workflow', 'disable', 'promote.yml', '-R', 'owner/repo'], ['gh', 'workflow', 'enable', 'promote.yml', '-R', 'owner/repo']])
  })

  it('skip: failure « skipped by the maintainer », and this install says nothing more about that commit', async () => {
    const i = install()
    const r = i.mk()
    r.start()
    // The status goes through the reporter's own gh (the stand-in that records it).
    expect(await releaseControls(r, { run: async () => ({ ok: true, out: '' }) }).skip(A)).toEqual({ ok: true })
    expect(i.statuses()).toEqual(['a state=failure description=skipped by the maintainer'])
    i.at(T0 + 60 * H)
    await r.tick()
    expect(i.statuses()).toHaveLength(1)
  })

  it('promote now: the workflow run on the full commit (a short one resolved, the running one by default)', async () => {
    const i = install()
    const r = i.mk()
    r.start()
    const asked: string[][] = []
    const c = releaseControls(r, { run: async (cmd, a) => { asked.push([cmd, ...a]); return cmd === 'git' ? { ok: true, out: `${B}\n` } : { ok: true, out: '' } } })
    expect(await c.promoteNow('bbbbbbb')).toEqual({ ok: true })
    expect(await c.promoteNow()).toEqual({ ok: true })
    expect(asked.filter((x) => x[1] === 'workflow')).toEqual([['gh', 'workflow', 'run', 'promote.yml', '-R', 'owner/repo', '-f', `sha=${B}`], ['gh', 'workflow', 'run', 'promote.yml', '-R', 'owner/repo', '-f', `sha=${A}`]])
    expect(await c.act('promote', 'not a commit')).toEqual({ ok: false, error: 'no_commit' })
    expect(await c.act('format the disk')).toEqual({ ok: false, error: 'unknown_op' })
  })

  it('the next release: when it should go out, held or not, the last release', async () => {
    const i = install({ answers: { 'actions/workflows/promote.yml': '{"state":"active"}', 'releases/latest': '{"tag_name":"v0.4.0"}', 'commits/v0.4.0': `{"sha":"${C}"}` } })
    const r = i.mk()
    r.start()
    await r.tick()
    const asked: string[][] = []
    const run: Run = async (cmd, a) => {
      asked.push([cmd, ...a])
      const j = a.join(' ')
      if (j.includes('actions/workflows')) return { ok: true, out: '{"state":"active"}' }
      if (j.includes('releases/latest')) return { ok: true, out: '{"tag_name":"v0.4.0"}' }
      if (j.includes('commits/v0.4.0')) return { ok: true, out: `{"sha":"${C}"}` }
      return { ok: false, out: '' }
    }
    const n = await releaseControls(r, { run, now: () => T0 + H }).nextRelease()
    expect(n).toEqual({ sha: A, since: T0, state: 'pending', promotesAt: Date.parse('2026-12-09T12:17:00Z'), held: false, lastRelease: { version: 'v0.4.0', sha: C } })
    // Held: no date.
    const held: Run = async (cmd, a) => (a.join(' ').includes('actions/workflows') ? { ok: true, out: '{"state":"disabled_manually"}' } : run(cmd, a))
    expect(await releaseControls(r, { run: held, now: () => T0 + H }).nextRelease()).toMatchObject({ held: true, promotesAt: null })
    // Already in the last release.
    const released: Run = async (cmd, a) => (a.join(' ').includes('commits/v0.4.0') ? { ok: true, out: `{"sha":"${A}"}` } : run(cmd, a))
    expect(await releaseControls(r, { run: released, now: () => T0 + H }).nextRelease()).toMatchObject({ state: 'released', promotesAt: null })
    // The workflow not installed on GitHub: held unknown.
    const none: Run = async (cmd, a) => (a.join(' ').includes('actions/workflows') ? { ok: false, out: '' } : run(cmd, a))
    expect(await releaseControls(r, { run: none, now: () => T0 + H }).nextRelease()).toMatchObject({ held: null })
  })
})
