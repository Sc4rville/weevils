// The side bar's projects (2026-12-23): pinned always; not pinned, only while it works and 15 minutes after.
import { expect, it } from 'vitest'
import type { Snapshot } from './api.ts'
import { PROJECT_GRACE, pinnedProject, projectBusy, projectInSideBar } from './side-bar-projects.ts'

const NOW = 1_800_000_000_000
const thesis = { id: 'thesis', repos: ['thesis-web'] }
const session = (over: Record<string, unknown>) => ({ id: 's', projectId: 'thesis', status: 'done', archived: false, live: false, lastActivityAt: NOW - 3600_000, cwd: '/home/u/projects/thesis-web', ...over })
const snap = (over: Partial<Snapshot> = {}) => ({ pinnedRepos: [], hiddenProjects: [], sessions: [], optimizers: [], ...over }) as unknown as Snapshot

it('a pinned project is always there, with nothing running', () => {
  expect(projectInSideBar(snap({ pinnedRepos: ['thesis-web'] }), thesis, NOW)).toBe(true)
  expect(pinnedProject(snap({ pinnedRepos: ['thesis'] }), thesis)).toBe(true)
})

it('a project not pinned shows while one of its conversations works, or waits on the person in a live dialog', () => {
  expect(projectInSideBar(snap({ sessions: [session({ status: 'working', lastActivityAt: NOW - 86_400_000 })] as never }), thesis, NOW)).toBe(true)
  expect(projectInSideBar(snap({ sessions: [session({ status: 'needs_user', live: true, lastActivityAt: NOW - 86_400_000 })] as never }), thesis, NOW)).toBe(true)
})

it('then 15 minutes after its last conversation finished, then it leaves for Your factory', () => {
  for (const status of ['done', 'idle', 'needs_user']) {
    expect(projectBusy(snap({ sessions: [session({ status, lastActivityAt: NOW - PROJECT_GRACE + 60_000 })] as never }), 'thesis', NOW)).toBe(true)
    expect(projectBusy(snap({ sessions: [session({ status, lastActivityAt: NOW - PROJECT_GRACE - 1 })] as never }), 'thesis', NOW)).toBe(false)
  }
})

it('a cut-off, archived, old or automation conversation never keeps it there (a run cut two days ago)', () => {
  const cut = session({ title: 'Forged diploma', status: 'interrupted', lastActivityAt: NOW - 2 * 86_400_000 })
  expect(projectInSideBar(snap({ sessions: [cut] as never }), thesis, NOW)).toBe(false)
  expect(projectBusy(snap({ sessions: [session({ status: 'interrupted', lastActivityAt: NOW - 60_000 })] as never }), 'thesis', NOW)).toBe(false)
  expect(projectBusy(snap({ sessions: [session({ status: 'working', archived: true })] as never }), 'thesis', NOW)).toBe(false)
  expect(projectBusy(snap({ sessions: [session({ status: 'working' })] as never, optimizers: [{ id: 'a', state: 'running', sessionId: 's' }] as never }), 'thesis', NOW)).toBe(false)
})

it('shown because it works, it is never pinned: the pin says only what the person pinned', () => {
  const s = snap({ sessions: [session({ status: 'working' })] as never })
  expect(projectInSideBar(s, thesis, NOW)).toBe(true)
  expect(pinnedProject(s, thesis)).toBe(false)
  // Switched off by the person: not pinned, even with its repo still in the pins.
  expect(pinnedProject(snap({ pinnedRepos: ['thesis-web'], hiddenProjects: ['thesis'] }), thesis)).toBe(false)
})
