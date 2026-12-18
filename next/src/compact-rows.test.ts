import { expect, it } from 'vitest'
import type { Session } from '../../shared/api.ts'
import { compactBandRows, isBold } from './side-rows.ts'
const session = (id: string, status = 'done', at = 1, extra = {}) => ({ id, projectId: 'shop', title: id, status, lastActivityAt: at, openedAt: at, tool: 'codex', ...extra }) as Session
const list = (sessions: Session[]) => compactBandRows({ sessions, optimizers: [] }, 'shop', 1000)
for (const n of [0, 1, 2, 3, 5]) it(`${n} active sessions take priority, only filling to three`, () => {
  const active = Array.from({ length: n }, (_, i) => session(`work-${i}`, 'working', i + 1, { workStartedAt: i + 1, tool: i % 2 ? 'claude' : 'codex' }))
  const recent = Array.from({ length: 60 }, (_, i) => session(`past-${i}`, 'done', 100 + i))
  const { compact, older } = list([...recent, ...active])
  expect(compact).toHaveLength(Math.max(3, n))
  expect(compact.slice(0, n).every(r => r.state === 'working')).toBe(true)
  expect(compact.slice(n).map(r => r.key)).toEqual(recent.slice().reverse().slice(0, Math.max(0, 3 - n)).map(s => s.id))
  expect(new Set([...compact, ...older].map(r => r.key)).size).toBe(n + 60)
})
it('sparse and empty histories have no invented rows or extra toggle', () => {
  expect(list([])).toEqual({ compact: [], older: [] })
  expect(list([session('only')]).compact.map(r => r.key)).toEqual(['only'])
  expect(list([session('only')]).older).toEqual([])
})
it('open, idle, paused, finished, offline and genuine attention keep their status without counting as work', () => {
  const { compact, older } = list([
    session('idle', 'idle', 50, { live: true }), session('paused', 'interrupted', 40), session('done', 'done', 30),
    session('question', 'needs_user', 20, { attention: 'Allow access?' }), session('offline', 'working', 10, { offline: true }),
  ])
  expect(compact.map(r => r.key)).toEqual(['idle', 'paused', 'done'])
  expect(older.find(r => r.key === 'question')).toMatchObject({ state: 'needs_user', sub: 'Allow access?' })
  expect(isBold(older[0])).toBe(true)
})
it('deduplicates conversation carriers and ids, preferring actual work across both providers', () => {
  const a = session('old-carrier', 'done', 100, { thread: 'thread-1', tool: 'claude' })
  const b = session('new-carrier', 'working', 1, { thread: 'thread-1', tool: 'codex' })
  expect(list([a, b, b]).compact.map(r => r.key)).toEqual(['thread-1'])
})
it('transitions recompute membership instead of retaining old selected/unread rows', () => {
  const history = Array.from({ length: 6 }, (_, i) => session(`past-${i}`, 'done', i))
  const working = session('work', 'working', 1)
  expect(list([...history, working]).compact.map(r => r.key)).toEqual(['work', 'past-5', 'past-4'])
  expect(list([...history, { ...working, status: 'idle' }]).compact.map(r => r.key)).toEqual(['past-5', 'past-4', 'past-3'])
  const snap = { sessions: [...history, working], optimizers: [] }
  expect(compactBandRows(snap, 'shop', 1000, [], { unread: () => true, current: 'past-0', shown: new Set(['past-0']) }).compact.map(r => r.key)).toEqual(['work', 'past-5', 'past-4'])
})

it('every concurrently working automation run is visible, while past runs keep their history group', () => {
  const sessions = [session('a', 'working', 4), session('b', 'working', 3), session('c', 'working', 2), session('old', 'done', 1)]
  const optimizers = [{ id: 'check', title: 'Checks', state: 'running', runs: sessions.map(s => ({ sessionId: s.id, at: 1, startedAt: 1, ok: true })) }] as never
  const result = compactBandRows({ sessions, optimizers }, 'shop', 1000)
  expect(result.compact.map(r => r.key)).toEqual(['a', 'b', 'c'])
  expect(result.older.map(r => r.key)).toEqual(['auto:check'])
})
