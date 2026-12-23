// Which repos the side bar shows (factory.tsx): the pinned ones always, any other while one of its conversations works
// and 15 minutes after (2026-12-23, shared/side-bar-projects.ts); weevils itself always. A flip shows at once and holds until
// the server agrees. Your factory's Projects keeps an off project listed, in place, to switch it back on.
import { afterEach, expect, it } from 'vitest'
import type { Project, Snapshot } from '../../shared/api.ts'
import { factoryProjects, flipProject, inSideBar, mothersOf, pinnedProject, shownNow } from './factory.tsx'

const p = (id: string, repos = [id]): Project => ({ id, name: id, kind: 'repo', repos, where: {}, lastActivityAt: 0 })
const snap = (over: Partial<Snapshot>) => ({ pinnedRepos: [], hiddenProjects: [], sessions: [], projects: [], ...over }) as unknown as Snapshot
afterEach(() => { flipProject('shop', null) })

it('shows a pinned project even with no conversation', () => {
  expect(inSideBar(snap({ pinnedRepos: ['shop'] }), p('shop'))).toBe(true)
  expect(inSideBar(snap({}), p('shop'))).toBe(false)
})
it('a repo not pinned stays out of the pin rule, and comes back while its conversation works or needs you', () => {
  const s = { id: 's', projectId: 'shop', status: 'done', archived: false }
  for (const status of ['done', 'working', 'needs_user', 'interrupted']) {
    expect(inSideBar(snap({ sessions: [{ ...s, status }] as never }), p('shop', ['shop-web']))).toBe(false)
    expect(inSideBar(snap({ sessions: [{ ...s, status }] as never, pinnedRepos: ['shop-web'], hiddenProjects: ['shop'] }), p('shop', ['shop-web']))).toBe(false)
  }
  for (const status of ['done', 'interrupted', 'idle']) expect(shownNow(snap({ sessions: [{ ...s, status }] as never }), p('shop', ['shop-web']))).toBe(false)
})
it('a project with a working session always has its band: unpinned, switched off, or from another machine (2026-12-22)', () => {
  const site = p('site', ['site-web', 'site-api'])
  const work = { id: 's1', projectId: 'site', status: 'working', archived: false, machineId: 'other' }
  expect(shownNow(snap({ sessions: [work] as never, pinnedRepos: ['weevils', 'notes'] }), site)).toBe(true)
  expect(shownNow(snap({ sessions: [{ ...work, status: 'needs_user', live: true }] as never }), site)).toBe(true)
  expect(shownNow(snap({ sessions: [work] as never, hiddenProjects: ['site'] }), site)).toBe(true)
  flipProject('site', false)
  expect(shownNow(snap({ sessions: [work] as never }), site)).toBe(true)
  flipProject('site', null)
  // An archived conversation, or an automation's run (shown under Autonomous), does not bring the band.
  expect(shownNow(snap({ sessions: [{ ...work, archived: true }] as never }), site)).toBe(false)
  expect(shownNow(snap({ sessions: [work] as never, optimizers: [{ id: 'a', state: 'running', sessionId: 's1' }] as never }), site)).toBe(false)
  // Shown because it works, it never carries a pin.
  expect(pinnedProject(snap({ sessions: [work] as never }), site)).toBe(false)
})
it('not pinned, it stays 15 minutes after its last conversation finished, then leaves; a cut one never keeps it', () => {
  const site = p('site', ['site-web'])
  const NOW = 1_800_000_000_000
  const done = (ago: number, status = 'done') => snap({ sessions: [{ id: 's1', projectId: 'site', status, archived: false, lastActivityAt: NOW - ago }] as never })
  expect(shownNow(done(10 * 60_000), site, NOW)).toBe(true)
  expect(shownNow(done(16 * 60_000), site, NOW)).toBe(false)
  expect(shownNow(done(2 * 86_400_000, 'interrupted'), site, NOW)).toBe(false)
  expect(pinnedProject(done(10 * 60_000), site)).toBe(false)
})
it('weevils itself is always there, pinned or not', () => {
  expect(inSideBar(snap({}), { ...p('weevils'), installation: {} } as never)).toBe(true)
})
it('a flipped switch shows at once and is not undone by a snapshot that does not know it yet', () => {
  const s = snap({ pinnedRepos: ['shop'], sessions: [{ id: 's', projectId: 'shop', status: 'done', archived: false }] as never })
  flipProject('shop', false)
  expect(shownNow(s, p('shop'))).toBe(false)
  flipProject('shop', true)
  expect(shownNow(snap({ hiddenProjects: ['shop'] }), p('shop'))).toBe(true)
})
it('keeps an off project listed in Projects, in a fixed order, even once its last pin is gone', () => {
  const rows = factoryProjects(snap({ projects: [p('weevils'), p('shop', ['shop-web']), p('auto')], hiddenProjects: ['shop', 'notes'] }))
  expect(rows.map((r) => r.id)).toEqual(['notes', 'shop', 'weevils'])
})
it('Projects never lists an automation folder, even one switched off', () => {
  const rows = factoryProjects(snap({ projects: [p('auto', ['auto-084b98e88f'])], hiddenProjects: ['auto-2061533ece', 'auto', 'ants'] }))
  expect(rows.map((r) => r.id)).toEqual(['ants'])
})
it('an older machine’s plain folder list still comes out as one band per product', () => {
  expect(mothersOf(['game', 'game-gpu', 'game-v3-drop-fin', 'auto-2061533ece', 'automations', 'shop-site'])).toEqual([
    { id: 'game', name: 'game', repos: ['game', 'game-gpu', 'game-v3-drop-fin'] },
    { id: 'shop', name: 'shop', repos: ['shop-site'] },
  ])
})

it('Machines lists the active ones only: online or being plugged in, and switched on; the rest fold away', async () => {
  const { activeMachine } = await import('./factory.tsx')
  const mm = (o: object) => ({ id: 'x', name: 'x', kind: null, online: true, off: false, here: false, load: null, level: 'ok', ...o }) as never
  expect(activeMachine(mm({}))).toBe(true)
  expect(activeMachine(mm({ here: true, online: true }))).toBe(true)
  expect(activeMachine(mm({ online: false, away: { why: 'joining', since: 1 } }))).toBe(true)
  expect(activeMachine(mm({ online: false, away: { why: 'link', since: 1 } }))).toBe(false)
  expect(activeMachine(mm({ off: true }))).toBe(false)
})
