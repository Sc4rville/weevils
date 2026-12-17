// @vitest-environment happy-dom
// Unread side bar rows (unread.ts): the first snapshot ever on this device makes everything read; from then on a
// session that wrote since it was last opened here is unread, one never opened here included.
import { expect, it } from 'vitest'
import type { Session } from '../../shared/api.ts'
import { markSeen } from '../../src/ui/seen.ts'
import { followUnread, isUnread, resetUnreadForTests } from './unread.ts'

const NOW = Date.parse('2026-12-17T12:00:00Z')
const MIN = 60_000
const s = (id: string, lastActivityAt: number, over: Partial<Session> = {}): Session =>
  ({ id, status: 'done', messageCount: 4, lastMessage: 'Done: the cart is fixed.', lastActivityAt, ...over }) as Session

it('the first snapshot makes everything read; what writes afterwards, or was never opened here and wrote since, is unread', () => {
  resetUnreadForTests()
  const old = s('u-old', NOW - 60 * MIN)
  // Opened here long ago, it wrote since: the first snapshot makes it read all the same.
  markSeen('u-opened', NOW - 120 * MIN)
  const opened = s('u-opened', NOW - 30 * MIN)
  // Before the first snapshot: nothing is unread.
  expect(isUnread(old)).toBe(false)
  followUnread([old, opened], NOW)
  expect(localStorage.getItem('weevils-seen-since')).toBe(String(NOW))
  expect(isUnread(old)).toBe(false)
  expect(isUnread(opened)).toBe(false)
  // It writes again: unread, until its page opens it.
  expect(isUnread({ ...old, lastActivityAt: NOW + MIN })).toBe(true)
  markSeen('u-old', NOW + MIN)
  expect(isUnread({ ...old, lastActivityAt: NOW + MIN })).toBe(false)
  // Never seen on this device: unread when it wrote after the first snapshot, read when before.
  expect(isUnread(s('u-new', NOW + 5 * MIN))).toBe(true)
  expect(isUnread(s('u-before', NOW - 5 * MIN))).toBe(false)
  // A later snapshot adopts nothing: what finished while the app was closed stays news.
  followUnread([s('u-away', NOW + 9 * MIN)], NOW + 10 * MIN)
  expect(isUnread(s('u-away', NOW + 9 * MIN))).toBe(true)
})

it('never while it works, never a session with nothing said yet', () => {
  resetUnreadForTests(NOW - 60 * MIN)
  expect(isUnread(s('u-works', NOW, { status: 'working' }))).toBe(false)
  expect(isUnread(s('u-empty', NOW, { messageCount: 0, lastMessage: undefined }))).toBe(false)
  expect(isUnread(s('u-waits', NOW, { status: 'needs_user' }))).toBe(true)
  resetUnreadForTests()
})
