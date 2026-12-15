// A message sent while an agent works waits in that agent's own queue: the app is told which ones wait from the
// runtime's real state (never a guess), and a stop never leaves one unread. tmux is simulated (mux.ts), with the real
// screen reading.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Tool } from '../shared/api.ts'

const mux = vi.hoisted(() => ({
  sendText: vi.fn(async (_name: string, _text: string, _submit?: 'Enter' | 'Tab') => {}),
  sendKey: vi.fn(async (_name: string, _key: string) => {}),
  capture: vi.fn(async (_name: string) => ''),
  spawnWv: vi.fn(async (..._args: unknown[]) => {}),
  killWv: vi.fn(async (_name: string) => {}),
  listWv: vi.fn(async () => [] as unknown[]),
  setOpt: vi.fn(async (..._args: unknown[]) => {}),
}))
vi.mock('./mux.ts', async (orig) => ({ ...(await orig<typeof import('./mux.ts')>()), ...mux }))
vi.mock('./voicepipe.ts', () => ({ keepWarm() {}, warmCues() {} }))
vi.mock('./fast.ts', () => ({ setCartesiaVoice() {} }))
vi.mock('./titles.ts', async (orig) => ({ ...(await orig<typeof import('./titles.ts')>()), llmTitles: async () => [] }))

const { Weevils } = await import('./core.ts')
const { DATA_DIR, HOME } = await import('./config.ts')
const { codexQueue } = await import('./terminal.ts')
type Transcript = import('./transcripts.ts').Transcript

const NOW = Date.parse('2026-11-09T12:00:00Z')
const PANE = 'wv-demo-abc123'
const cwd = path.join(HOME, 'projects', 'demo')
fs.mkdirSync(cwd, { recursive: true })

let w: InstanceType<typeof Weevils>
let t: Transcript

function setup(tool: Tool = 'claude', over: Partial<Transcript> = {}) {
  fs.rmSync(path.join(DATA_DIR, 'state.json'), { force: true })
  w = new Weevils()
  t = {
    id: 's1', tool, file: '/nowhere/s1.jsonl', cwd, openedAt: NOW - 120_000, lastActivityAt: NOW - 1000, workStartedAt: NOW - 30_000, phase: 'working',
    messages: [{ id: 'm0', role: 'user', text: 'earlier', at: NOW - 30_000 }], delegationSources: new Map(), subagents: [], offset: 0, partial: '', queued: [], ...over,
  } as Transcript
  w.store.byFile.set(t.file, t)
  w.panes = [{ name: PANE, tool, sessionId: 's1', title: 't', cwd, createdAt: NOW - 60_000, screenWorking: true }]
}
const queued = (text: string, at: number, i = 0) => ({ text, at, m: { id: `s1-q${at}-${i}`, role: 'user' as const, text, at, queued: true as const } })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  for (const f of Object.values(mux)) f.mockClear()
  mux.capture.mockResolvedValue('')
})
afterEach(() => vi.useRealTimers())

describe('Claude Code: what waits in its own queue', () => {
  it('the thread\'s detail lists the messages that wait, in order, apart from its messages, and the session counts them', () => {
    setup('claude', { inQueue: [queued('skip the newsletter', NOW - 5000), { text: '<task-notification>x</task-notification>', at: NOW - 4000 }, queued('and open on Thursday', NOW - 3000, 2)] })
    const d = w.detail('s1')!
    expect(d.messages.map((m) => m.text)).toEqual(['earlier'])
    expect(d.waiting).toMatchObject([{ text: 'skip the newsletter', queued: true }, { text: 'and open on Thursday', queued: true }])
    expect(d.session.queued).toBe(2)
  })

  it('a queue dies with its process: what an earlier process left in the file is not waiting', () => {
    setup('claude', { inQueue: [queued('from before the restart', NOW - 3_600_000)] })
    expect(w.detail('s1')!.waiting).toBeUndefined()
    expect(w.detail('s1')!.session.queued).toBe(0)
  })

  it('nothing waits in a session that has been at rest for a while, or that has no process', () => {
    setup('claude', { phase: 'idle', lastActivityAt: NOW - 60_000, inQueue: [queued('left over', NOW - 50_000)] })
    w.panes = [{ ...w.panes[0], screenWorking: false }]
    expect(w.detail('s1')!.waiting).toBeUndefined()
    setup('claude', { inQueue: [queued('no process', NOW - 5000)] })
    w.panes = []
    expect(w.detail('s1')?.waiting).toBeUndefined()
  })
})

describe('Codex: what waits in its queue, and a stop', () => {
  const working = (lines: string[]) => `• Working (42s • esc to interrupt)\n\n  Queued follow-up inputs\n${lines.map((l) => `    ↳ ${l}`).join('\n')}\n    shift+← edit last queued message\n\n› Ask Codex to do anything\n\n  gpt-5 high · ~/projects/demo\n`
  const stopped = (box: string) => `■ Conversation interrupted - use /feedback if something went wrong\n\n› ${box}\n\n  gpt-5 high · ~/projects/demo\n`

  it('reads the queue its screen shows, each message once, a long one over several lines, never the hint under it', () => {
    expect(codexQueue(working(['skip the newsletter', 'and open on Thursday']))).toEqual(['skip the newsletter', 'and open on Thursday'])
    expect(codexQueue('• Working\n  Queued follow-up inputs\n    ↳ a long message that goes\n      over two lines\n    ⌥ + ↑ edit last queued message\n› ')).toEqual(['a long message that goes over two lines'])
    expect(codexQueue('• Working (2s)\n› Ask Codex to do anything')).toEqual([])
  })

  it('the detail lists what its screen says is queued', () => {
    setup('codex')
    w.panes = [{ ...w.panes[0], screenQueued: 2, screenQueuedTexts: ['skip the newsletter', 'and open on Thursday'] }]
    const d = w.detail('s1')!
    expect(d.waiting?.map((m) => [m.text, m.queued, m.role])).toEqual([['skip the newsletter', true, 'user'], ['and open on Thursday', true, 'user']])
    // The same ids while they wait (the app keeps each bubble).
    expect(w.detail('s1')!.waiting?.map((m) => m.id)).toEqual(d.waiting?.map((m) => m.id))
  })

  it('stopped with messages in its queue, Codex puts them back in its box: they are sent from there, once', async () => {
    setup('codex')
    let n = 0
    // Its screen: working with the queue, still working a moment after Escape, then the queue back in its box.
    mux.capture.mockImplementation(async () => (n++ < 2 ? working(['skip the newsletter', 'and open on Thursday']) : stopped('skip the newsletter\n  and open on Thursday')))
    await w.key('s1', 'esc')
    expect(mux.sendKey.mock.calls).toEqual([[PANE, 'esc']])
    await vi.advanceTimersByTimeAsync(3000)
    expect(mux.sendKey.mock.calls).toEqual([[PANE, 'esc'], [PANE, 'enter']])
    await vi.advanceTimersByTimeAsync(10_000)
    expect(mux.sendKey).toHaveBeenCalledTimes(2)
    expect(mux.sendText).not.toHaveBeenCalled()
  })

  it('never sends what else it finds in the box, and does nothing after a stop with an empty queue', async () => {
    setup('codex')
    let n = 0
    mux.capture.mockImplementation(async () => (n++ < 1 ? working(['skip the newsletter']) : stopped('something someone is typing here')))
    await w.key('s1', 'esc')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(mux.sendKey.mock.calls).toEqual([[PANE, 'esc']])
    mux.sendKey.mockClear()
    mux.capture.mockResolvedValue('• Working (42s • esc to interrupt)\n\n› Ask Codex to do anything\n\n  gpt-5 high · ~/projects/demo\n')
    await w.key('s1', 'esc')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(mux.sendKey.mock.calls).toEqual([[PANE, 'esc']])
  })
})
