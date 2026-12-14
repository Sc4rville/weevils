// A session left « working » for hours after it finished (14/12, two sessions of a project never pushed): the turn's
// git checkpoint had no `repo` (the repository has no origin), the journal refused it, then refused the turn's end,
// and the thread said working forever. Three guards: the checkpoint is accepted, a shadow turn the provider moved on
// from is over, and a row only works while something runs.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { Session } from '../../shared/api.ts'
import { THREAD_WORKING_FRESH, rowState } from '../threads-app.ts'
import { ulid } from './adapters/adapter.ts'
import { takeCheckpoint } from './checkpoint.ts'
import { draft } from './hub.ts'
import { validateJournal, type EventDraft, type JournalEvent, type LegId } from './journal.ts'
import { visibleState } from './view.ts'

const T0 = Date.parse('2026-12-13T22:19:26Z')
const ENGINE = 'claude:abc123@server'
const roots: string[] = []
afterAll(() => {
  for (const d of roots) fs.rmSync(d, { recursive: true, force: true })
})

function journal(build: (e: (leg: LegId | null, x: Record<string, unknown>) => EventDraft) => EventDraft[]): JournalEvent[] {
  let t = T0
  return build((leg, x) => draft(t++, leg, x)).map((d, i) => ({ v: 1, seq: i + 1, ...d }) as JournalEvent)
}

/** A thread read from a Claude session's file: turn 1 opened, given to the engine, running. */
const opened = (e: (leg: LegId | null, x: Record<string, unknown>) => EventDraft, text = 'Make the clip') => {
  const msg = e('L1', { type: 'message', role: 'user', text, source: 'claude' })
  return [
    e(null, { type: 'meta', thread: ulid(T0), title: 't', project: 'video-lab' }),
    e('L1', { type: 'leg.start', engine: ENGINE, session: 's1', cwd: '/home/user/video-lab', rung: 0, epoch: 1 }),
    msg,
    e('L1', { type: 'turn', turn: 1, state: 'accepted', message: msg.id }),
    e('L1', { type: 'turn', turn: 1, state: 'assigned', engine: ENGINE, attempt: 1, rule: 'shadow', reason: 'read from the provider’s file' }),
    e('L1', { type: 'turn', turn: 1, state: 'running' }),
  ]
}

describe('a turn in a repository without a remote ends', () => {
  it('its git checkpoint (no origin, so no repo) is accepted, and so is the end of the turn', async () => {
    const home = fs.mkdtempSync(path.join(process.env.WEEVILS_TEST_ROOT || os.tmpdir(), 'weevils-stuck-'))
    roots.push(home)
    const repo = path.join(home, 'projects', 'video-lab')
    fs.mkdirSync(repo, { recursive: true })
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', ...args], { cwd: repo, env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } })
    git('init', '-q')
    fs.writeFileSync(path.join(repo, 'scene.py'), 'print(1)\n')
    git('add', '-A')
    git('commit', '-qm', 'first')
    fs.writeFileSync(path.join(repo, 'render.sh'), 'blender -b\n')
    const { fields } = await takeCheckpoint({ cwd: repo, thread: ulid(T0), turn: 1, home, dataDir: path.join(home, 'data') })
    expect(fields.kind).toBe('git')
    expect(fields).not.toHaveProperty('repo')
    const ev = journal((e) => [...opened(e), e('L1', { type: 'checkpoint', turn: 1, ...fields }), e('L1', { type: 'turn', turn: 1, state: 'done' })])
    expect(validateJournal(ev)).toEqual([])
    expect(visibleState(ev)).toEqual({ state: 'waiting' })
  })
})

describe('a journal already stuck says what is true', () => {
  it('a shadow turn left running, then later requests the journal could not give to the engine: not working', () => {
    // As written on 13/12: turn 1's end refused, turns 2 and 3 accepted, their « assigned » refused (THREAD-11).
    const ev = journal((e) => {
      const first = opened(e)
      const m2 = e('L1', { type: 'message', role: 'user', text: 'can I see it', source: 'claude' })
      const m3 = e('L1', { type: 'message', role: 'user', text: 'iPhone format', source: 'claude' })
      return [...first, m2, e('L1', { type: 'turn', turn: 2, state: 'accepted', message: m2.id }), m3, e('L1', { type: 'turn', turn: 3, state: 'accepted', message: m3.id })]
    })
    expect(visibleState(ev).state).not.toBe('working')
  })
  it('a shadow turn still running as the last one is working (the provider may be at it)', () => {
    expect(visibleState(journal((e) => opened(e)))).toEqual({ state: 'working' })
  })
})

describe('a session row works only while something runs', () => {
  const now = T0 + 4 * 3600_000
  const done = { id: 's1', tool: 'claude', status: 'done', live: false, lastActivityAt: T0 + 3600_000, workStartedAt: null } as unknown as Session
  it('a thread that says working but has not moved for longer than the window: the session’s own end wins', () => {
    expect({ ...done, ...rowState(done, 'working', now - THREAD_WORKING_FRESH - 1000, now) }).toMatchObject({ status: 'done' })
    const idle = { ...done, status: 'idle', live: true } as Session
    expect({ ...idle, ...rowState(idle, 'working', now - THREAD_WORKING_FRESH - 1000, now) }).toMatchObject({ status: 'idle' })
    const cut = { ...done, status: 'interrupted', interrupted: { at: T0, reason: 'died' } } as Session
    expect({ ...cut, ...rowState(cut, 'working', now - THREAD_WORKING_FRESH - 1000, now) }).toMatchObject({ status: 'idle', interrupted: undefined })
  })
  it('a thread that just moved (a request weevils gave, a turn placed again) still makes the row work', () => {
    expect({ ...done, ...rowState(done, 'working', now - 60_000, now) }).toMatchObject({ status: 'working' })
  })
  it('a session that runs works whatever its thread’s age', () => {
    const running = { ...done, status: 'working', live: true } as Session
    expect({ ...running, ...rowState(running, 'working', now - 5 * 3600_000, now) }).toMatchObject({ status: 'working' })
  })
})
