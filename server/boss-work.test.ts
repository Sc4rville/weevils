import { describe, expect, it } from 'vitest'
import type { Session } from '../shared/api.ts'
import type { Ask } from '../shared/ledger.ts'
import { delivered, deltaLine, stuckLines, workDigest, workLine, workReport, type WorkFacts } from './boss-work.ts'
import type { WorkRecord } from './session-work.ts'
import { clock } from './user-time.ts'

const H = 3600_000
const NOW = Date.UTC(2026, 11, 17, 22, 0)
const session = (id: string, over: Partial<Session> = {}): Session => ({ id: `${id}-0000-0000`, projectId: 'weevils', repo: null, machineId: 'vps', tool: 'claude', title: `work ${id}`, status: 'idle', cwd: '/w', openedAt: NOW - 10 * H, lastActivityAt: NOW - H, workStartedAt: null, origin: 'weevils', controllable: true, live: true, hasScreen: true, subagents: [], background: 0, messageCount: 4, queued: 0, ...over })
const rec = (over: Partial<WorkRecord>): WorkRecord => ({ commits: [], scanned: 0, activity: 0, readAt: 0, ...over })
const ask = (id: string, over: Partial<Ask> = {}): Ask => ({ id, text: `request ${id}`, quote: '', src: 'c1', from: 'user', at: NOW - 5 * H, kind: 'task', status: 'dispatched', dispatches: [], progressAt: NOW - 5 * H, ...over })

describe('delivered', () => {
  it('live, not live with what is left, a failed push, a push nobody saw', () => {
    const idle = session('a')
    expect(delivered(rec({ commits: [{ at: NOW - 2 * H, ids: ['11aa22bb'] }], land: { at: NOW, id: '11aa22bb', known: true, on: 'next', install: true } }), idle, NOW)).toEqual({ text: '1 commit on next, live' })
    expect(delivered(rec({ commits: [{ at: NOW - 2 * H, ids: ['11aa22bb', '33cc44dd'] }], land: { at: NOW, id: '33cc44dd', known: true, on: 'main' } }), idle, NOW).text).toBe('2 commits on main')
    const notLive = delivered(rec({ commits: [{ at: NOW - 2 * H, ids: ['11aa22bb'] }], land: { at: NOW, id: '11aa22bb', known: true, on: 'next', install: true, missing: ['server'] } }), idle, NOW)
    expect(notLive.text).toBe('1 commit on next, NOT live: server not restarted on it')
    expect(notLive.stuck).toMatch(/11aa22bb on next for 2 h, not live/)
    const failed = delivered(rec({ commits: [{ at: NOW - 15 * H, ids: ['978b9b52'] }], push: { at: NOW - 15 * H, ok: false, target: 'next', error: "could not read Username for 'https://github.com'" } }), idle, NOW)
    expect(failed.text).toBe('1 commit NOT pushed (push failed)')
    expect(failed.stuck).toMatch(/not pushed, push failed 15 h ago: could not read Username/)
    // Still at work: not stuck yet, it may be retrying.
    expect(delivered(rec({ commits: [{ at: NOW - 15 * H, ids: ['978b9b52'] }], push: { at: NOW - 15 * H, ok: false } }), session('w', { status: 'working' }), NOW).stuck).toBeUndefined()
    // No push seen, nothing else known (another machine, a repository with no remote): said, never flagged.
    expect(delivered(rec({ commits: [{ at: NOW - 3 * H, ids: [] }] }), idle, NOW)).toEqual({ text: '1 commit, no push seen' })
    // git on this machine sees no remote holding it, on a side branch: flagged once the session stopped.
    expect(delivered(rec({ commits: [{ at: NOW - 3 * H, ids: ['aa11bb22'] }], land: { at: NOW, id: 'aa11bb22', known: true, pushed: false } }), idle, NOW)).toMatchObject({ text: '1 commit, pushed nowhere', stuck: expect.stringMatching(/pushed nowhere; the session stopped/) })
    // A commit made after a failed push is still not pushed; a push sent to the background later says nothing.
    expect(delivered(rec({ commits: [{ at: NOW - 15 * H, ids: ['978b9b52'] }], push: { at: NOW - 15 * H - 5, ok: false, error: 'could not read Username' } }), idle, NOW).stuck).toMatch(/push failed 15 h ago/)
    expect(delivered(rec({ commits: [{ at: NOW - H, ids: ['aa11bb22'] }], push: { at: NOW - H + 1, ok: true, target: 'feat/x', tip: 'aa11bb22' }, land: { at: NOW, id: 'aa11bb22', known: true } }), idle, NOW).text).toBe('1 commit, pushed to feat/x, on no branch that ships')
    expect(delivered(undefined, idle, NOW)).toEqual({})
    // A commit printed twice counts once; on the local branch only, it is pushed nowhere.
    const here = delivered(rec({ commits: [{ at: NOW - 2 * H, ids: ['11aa22bb'] }, { at: NOW - 2 * H + 5, ids: ['11aa22bb'] }], land: { at: NOW, id: '11aa22bb', known: true, on: 'next', install: true, pushed: false } }), idle, NOW)
    expect(here.text).toBe('1 commit on next here, pushed nowhere')
    expect(here.stuck).toMatch(/pushed nowhere; the session stopped 60 min ago/)
  })
})

describe('workLine and stuck', () => {
  it('one line carries its requests, its delivery, what blocks it and its unseen result', () => {
    const s = session('71a6b316', { machineId: 'contabo', title: 'Side bar shows real site', openQuestions: [{ key: 'k', text: 'Push from the VPS instead?' }] })
    const f: WorkFacts = { asks: ['r1390'], result: 'unseen', work: rec({ commits: [{ at: NOW - 15 * H, ids: ['978b9b52'] }], push: { at: NOW - 15 * H, ok: false, error: 'could not read Username' } }) }
    expect(workLine(s, f, NOW)).toBe('- 71a6b316 weevils @contabo · idle 60 min ago · Side bar shows real site · r1390 · 1 commit NOT pushed (push failed) · asked the person: Push from the VPS instead? · result not seen yet')
  })
  it('flags a session that stopped with nothing back, and a connector request never sent', () => {
    const quiet = session('b', { lastActivityAt: NOW - 2 * H })
    const facts = new Map<string, WorkFacts>([[quiet.id, { asks: ['r7'] }]])
    const asks = [ask('r9', { from: 'chatgpt', status: 'open', at: NOW - 18 * H, text: 'Build reply suggestions as discussed' }), ask('r10', { from: 'chatgpt', status: 'open', at: NOW - 5 * 60_000 }), ask('r11', { status: 'open', at: NOW - 18 * H })]
    const lines = stuckLines([quiet], facts, asks, NOW)
    expect(lines).toEqual([
      '- r9 from chatgpt, 18 h ago, never sent to a session: Build reply suggestions as discussed',
      '- b-0000-0 "work b": stopped 2 h ago on r7, nothing came back (no result card)',
    ])
  })
})

describe('one machine that cannot push', () => {
  it('several sessions failing the same way are one STUCK line', () => {
    const fail = (id: string, h: number) => session(id, { machineId: 'contabo', lastActivityAt: NOW - h * H })
    const rows = [fail('aa', 18), fail('bb', 1), session('cc', { lastActivityAt: NOW - 2 * H })]
    const work = (h: number) => ({ work: rec({ commits: [{ at: NOW - h * H - 1, ids: [] }], push: { at: NOW - h * H, ok: false, error: "could not read Username for 'https://github.com'" } }) })
    const facts = new Map<string, WorkFacts>([[rows[0].id, work(18)], [rows[1].id, work(1)], [rows[2].id, { work: rec({ commits: [{ at: NOW - 2 * H - 1, ids: [] }], push: { at: NOW - 2 * H, ok: false, error: 'denied' } }) }]])
    expect(stuckLines(rows, facts, [], NOW)).toEqual([
      "- aa-0000-, bb-0000- @contabo: 2 sessions' commits not pushed, every push failed since 18 h ago: could not read Username for 'https://github.com'",
      '- cc-0000- "work cc": 1 commit not pushed, push failed 2 h ago: denied',
    ])
  })
})

describe('deltaLine', () => {
  it('says what moved since the last turn: sessions, deliveries, requests', () => {
    const since = NOW - 3 * H
    const rows = [session('a', { lastActivityAt: NOW - H }), session('b', { openedAt: NOW - H, status: 'working', lastActivityAt: NOW }), session('c', { lastActivityAt: NOW - 5 * H })]
    const facts = new Map<string, WorkFacts>([[rows[0].id, { work: rec({ commits: [{ at: NOW - 2 * H, ids: ['11aa22bb'] }], land: { at: NOW, id: '11aa22bb', known: true, on: 'next', install: true } }) }]])
    const asks = [ask('r1', { status: 'done', closedAt: NOW - H }), ask('r2', { at: NOW - H, status: 'dispatched', dispatches: [{ session: rows[1].id, at: NOW - H }] })]
    expect(deltaLine(rows, facts, asks, since, NOW)).toBe(`since your last turn (${clock(since)}, 3 h ago): sessions 1 started, 1 stopped, 1 delivered live · requests: 1 new; r1 done, r2→b-0000-0`)
    expect(deltaLine([rows[2]], new Map(), [], since, NOW)).toBe(`since your last turn (${clock(since)}, 3 h ago): nothing moved`)
  })
})

describe('workDigest', () => {
  const names = new Map([['weevils', 'weevils']])
  it('lists what is at work, stuck or moved, counts the quiet ones, and stays within its budget', () => {
    const many = Array.from({ length: 40 }, (_, i) => session(`q${String(i).padStart(2, '0')}`, { lastActivityAt: NOW - (30 + i) * H, status: 'done' }))
    const moved = Array.from({ length: 20 }, (_, i) => session(`m${String(i).padStart(2, '0')}`, { lastActivityAt: NOW - (i + 1) * 20 * 60_000 }))
    const stuck = session('stuck01', { lastActivityAt: NOW - 20 * H })
    const facts = new Map<string, WorkFacts>([[stuck.id, { work: rec({ commits: [{ at: NOW - 20 * H, ids: ['aa'] }], push: { at: NOW - 20 * H, ok: false, error: 'denied' } }) }]])
    const out = workDigest({ sessions: [...many, ...moved, stuck], facts, asks: [], since: NOW - 8 * H, now: NOW, names })
    const lines = out.split('\n')
    expect(lines[0]).toBe(`since your last turn (${clock(NOW - 8 * H)}, 8 h ago): sessions 20 stopped`)
    expect(out).toMatch(/STUCK[^\n]*\n- stuck01-[^\n]*push failed 20 h ago: denied/)
    // The stuck one first, then the newest; at most 12 rows; the rest counted, never listed.
    const rows = lines.slice(lines.findIndex((l) => l.startsWith('sessions ('))).filter((l) => /^- \S{8} /.test(l))
    expect(rows).toHaveLength(12)
    expect(rows[0]).toMatch(/^- stuck01-/)
    expect(out).toContain(`(9 more moved since ${clock(NOW - 8 * H)}, 40 quiet: weevils work [hours])`)
    expect(out.length).toBeLessThan(3200)
  })
  it('workReport lists everything in the window, with each session\'s last words', () => {
    const s = session('a', { lastActivityAt: NOW - 10 * H })
    const out = workReport({ sessions: [s, session('old', { lastActivityAt: NOW - 40 * H })], facts: new Map(), asks: [], since: NOW - 24 * H, now: NOW, names, results: new Map([[s.id, 'The side bar links to tryweevils.com.']]) })
    expect(out).toContain('sessions that moved (1):\n- a-0000-0 weevils @vps · idle 10 h ago · work a\n    said: The side bar links to tryweevils.com.')
    expect(out).not.toContain('old-0000')
  })
})
