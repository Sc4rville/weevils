// The core side of blocking questions in weevboss's thread: what counts (the app's own state), Pause and Standby, the
// notification, the line marked answered. Isolated: a throwaway HOME (test/setup-env.ts), a fake thread and push.
import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session } from '../shared/api.ts'

vi.mock('./voicepipe.ts', () => ({ keepWarm() {}, warmCues() {} }))
process.env.WEEVILS_ORCHESTRATOR = '1'
process.env.WEEVILS_BOSS_WARM = '0'
const { Weevils } = await import('./core.ts')
const { BOSS_DIR } = await import('./boss-turns.ts')
const { QUIET_MS, SETTLE_MS } = await import('./blocking-asks.ts')
const NOW = Date.UTC(2026, 11, 1, 12)

const row = (o: Partial<Session>): Session => ({ id: 'worker-1234', machineId: 'test', projectId: 'demo', cwd: '/demo', status: 'working', lastActivityAt: NOW, subagents: [], queued: 0, background: 0, controllable: true, repo: 'demo', tool: 'claude', title: 'Pli notes', openedAt: NOW, workStartedAt: null, origin: 'weevils', live: true, hasScreen: true, messageCount: 1, ...o } as Session)
let w: any, sessions: Session[], log: { id: string; text: string }[], send: ReturnType<typeof vi.fn>
beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  fs.rmSync(BOSS_DIR, { recursive: true, force: true })
  delete process.env.WEEVILS_BOSS_PROACTIVE; delete process.env.WEEVILS_SPEED_MODE
  w = new Weevils()
  sessions = []
  vi.spyOn(w, 'snapshot').mockImplementation(() => ({ sessions }))
  log = []
  w.setup = {
    say: vi.fn((text: string) => { const id = `setup-${log.length}`; log.push({ id, text }); return id }),
    edit: vi.fn((id: string, text: string) => { const m = log.find((x) => x.id === id); if (m) m.text = text }),
  }
  send = vi.fn(async () => undefined)
  w.push = { enabled: true, send }
  w.foryou = { openDecisions: () => [] }
  w.blockingTick(NOW - 1000)
})
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks() })
const tick = (at: number) => { vi.setSystemTime(at); w.blockingTick(at) }

describe('a blocking question reaches weevboss\'s thread', () => {
  it('a live question with choices: one line with its answers, one notification, then « answered » in place', () => {
    sessions = [row({ status: 'needs_user', attention: 'Publish version 1.2 to npm?', noticeId: 'n-1', choices: [{ id: 'y', label: 'Yes' }, { id: 'n', label: 'No' }] })]
    tick(NOW)
    expect(log).toEqual([])
    tick(NOW + QUIET_MS)
    expect(log).toHaveLength(1)
    expect(log[0].text).toBe('The session [Pli notes](/#s=worker-1234) needs you: Publish version 1.2 to npm? [Yes](/#ans=s/worker-1234/y) · [No](/#ans=s/worker-1234/n)')
    expect(send).toHaveBeenCalledTimes(1)
    // The session's own notification is replaced, not doubled; a tap opens the thread.
    expect(send.mock.calls[0][0]).toMatchObject({ title: 'weevboss', url: '/#boss', tag: 'worker-1234', category: 'question', body: 'The session Pli notes needs you: Publish version 1.2 to npm? Yes · No' })
    tick(NOW + QUIET_MS + 60_000)
    expect(log).toHaveLength(1)
    sessions = [row({ status: 'working' })]
    tick(NOW + QUIET_MS + 65_000)
    tick(NOW + QUIET_MS + 65_000 + SETTLE_MS)
    expect(log[0].text).toBe('✓ The session [Pli notes](/#s=worker-1234) has its answer: Publish version 1.2 to npm?')
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('a finished turn\'s open questions, as weevboss read them: one line with its card\'s answers; settled, it says so', () => {
    const q = { key: 'worker-1234:m9:0', text: 'Publish the release to npm, or keep it private?', options: ['Publish', 'Keep private'] }
    w.foryou = {
      openDecisions: () => [],
      questionCard: vi.fn((_s: Session, key: string) => (key === q.key ? { item: 's:worker-1234', choices: [{ id: 'opt:0:abc', label: 'Publish' }, { id: 'opt:1:abc', label: 'Keep private' }] } : null)),
    }
    sessions = [row({ status: 'done', openQuestions: [q], lastActivityAt: NOW - 5000 })]
    tick(NOW)
    tick(NOW + QUIET_MS)
    expect(log[0].text).toBe('The session [Pli notes](/#s=worker-1234) needs you: Publish the release to npm, or keep it private? [Publish](/#ans=f/s%3Aworker-1234/opt%3A0%3Aabc) · [Keep private](/#ans=f/s%3Aworker-1234/opt%3A1%3Aabc)')
    // The session's own notification (the turn that ended on it) is replaced, not doubled.
    expect(send.mock.calls[0][0].tag).toBe('worker-1234')
    // Answered on the card, settled by weevboss, or the session moved on: its question goes.
    sessions = [row({ status: 'done', lastActivityAt: NOW - 5000 })]
    tick(NOW + QUIET_MS + 5000)
    tick(NOW + QUIET_MS + 5000 + SETTLE_MS)
    expect(log[0].text).toMatch(/^✓ .*has its answer/)
  })

  it('a question its card no longer carries (dismissed) is still said, with the session to answer in', () => {
    w.foryou = { openDecisions: () => [], questionCard: () => null }
    sessions = [row({ status: 'idle', openQuestions: [{ key: 'worker-1234:m9:0', text: 'Which cover goes on the store page?' }], lastActivityAt: NOW - 5000 })]
    tick(NOW)
    tick(NOW + QUIET_MS)
    expect(log[0].text).toBe('The session [Pli notes](/#s=worker-1234) needs you: Which cover goes on the store page?')
  })

  it('never for a test, a scratch folder, an archived row, weevboss itself, or a plain done session', () => {
    w.store.get = (id: string) => (id === 'test-1234' ? { firstPrompt: '[test] check the dialog' } : undefined)
    w.orchestratorId = 'boss-1234'
    sessions = [
      row({ id: 'test-1234', status: 'needs_user', attention: 'Allow npm test?' }),
      row({ id: 'scratch-1234', status: 'needs_user', attention: 'Allow rm?', cwd: '/tmp/weevils-scratch/x' }),
      row({ id: 'archived-1234', status: 'needs_user', attention: 'Allow it?', archived: true }),
      row({ id: 'boss-1234', status: 'needs_user', attention: 'Allow it?' }),
      row({ id: 'calm-1234', status: 'done', lastMessage: 'Done, the tests pass.' }),
      row({ id: 'typed-1234', status: 'needs_user', attention: '› npm run build' }),
    ]
    vi.spyOn(w, 'blockingNow')
    tick(NOW)
    tick(NOW + 10 * QUIET_MS)
    expect(w.blockingNow.mock.results.at(-1).value).toEqual([])
    expect(log).toEqual([])
    expect(send).not.toHaveBeenCalled()
  })

  it.each(['pause', 'veille'])('holds in %s, writes what is still open once the pace is back', (mode) => {
    process.env.WEEVILS_SPEED_MODE = mode
    sessions = [row({ status: 'needs_user', attention: 'Spend $3 of GPU on the render?', noticeId: 'n-2' })]
    tick(NOW)
    tick(NOW + 10 * QUIET_MS)
    expect(log).toEqual([])
    process.env.WEEVILS_SPEED_MODE = 'cruise'
    tick(NOW + 10 * QUIET_MS + 5000)
    expect(log).toHaveLength(1)
  })

  it('follows the pace the person chose: their Standby holds, a machine too small for agents does not', () => {
    sessions = [row({ status: 'needs_user', attention: 'Spend $3 of GPU on the render?', noticeId: 'n-4' })]
    w.tempo = { chosenMode: () => 'standby' }
    tick(NOW)
    tick(NOW + 10 * QUIET_MS)
    expect(log).toEqual([])
    // Chosen Cruise, lowered to Standby by the machine alone (what speedMode() reads): the line goes.
    w.tempo = { chosenMode: () => 'cruise' }
    process.env.WEEVILS_SPEED_MODE = 'veille'
    tick(NOW + 10 * QUIET_MS + 5000)
    expect(log).toHaveLength(1)
  })

  it('a For you decision is one line with its choices; the session it stands for is not told twice', () => {
    w.foryou = { openDecisions: () => [{ item: 'q-7', id: 'domain', from: 'Shop', question: 'Buy shop.example for $12 a year?', session: 'worker-1234', choices: [{ id: 'c1', label: 'Buy it' }, { id: 'c2', label: 'Not now' }], at: NOW }] }
    sessions = [row({ status: 'done', openQuestions: [{ key: 'worker-1234:m1:0', text: 'Buy shop.example for $12 a year?' }] }), row({ id: 'other-1234', title: 'Landing page', status: 'needs_user', attention: 'Which logo, round or square?', noticeId: 'n-3' })]
    tick(NOW)
    tick(NOW + QUIET_MS)
    expect(log).toHaveLength(1)
    expect(log[0].text.split('\n')).toEqual([
      '2 questions are waiting for you:',
      '- [For you](/#foryou): Buy shop.example for $12 a year? [Buy it](/#ans=d/q-7/domain/c1) · [Not now](/#ans=d/q-7/domain/c2)',
      '- [Landing page](/#s=other-1234): Which logo, round or square?',
    ])
    expect(send.mock.calls[0][0].tag).toMatch(/^boss-ask-/)
  })
})
