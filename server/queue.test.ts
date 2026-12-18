// A message sent while an agent works waits in that agent's own queue: the app is told which ones wait from the
// runtime's real state (never a guess), and a stop never leaves one unread. tmux is simulated (mux.ts), with the real
// screen reading.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Tool } from '../shared/api.ts'

const mux = vi.hoisted(() => ({
  clearRestoredQueue: vi.fn(async (_pane: string) => {}),
  sendText: vi.fn(async (_name: string, _text: string, _submit?: 'Enter' | 'Tab') => {}),
  sendKey: vi.fn(async (_name: string, _key: string) => {}),
  capture: vi.fn(async (_name: string) => ''),
  spawnWv: vi.fn(async (..._args: unknown[]) => {}),
  killWv: vi.fn(async (_name: string) => {}),
  listWv: vi.fn(async () => [] as unknown[]),
  setOpt: vi.fn(async (..._args: unknown[]) => {}),
}))
vi.mock('./mux.ts', async (orig) => ({ ...(await orig<typeof import('./mux.ts')>()), ...mux }))
const fakePump = vi.hoisted(() => vi.fn(async (_pane: string, _req: Record<string, unknown>) => ({ ready: true, working: false, question: null, exited: null })))
vi.mock('./pump.ts', async (orig) => ({ ...(await orig<typeof import('./pump.ts')>()), pumpCall: fakePump }))
vi.mock('./voicepipe.ts', () => ({ keepWarm() {}, warmCues() {} }))
vi.mock('./fast.ts', () => ({ setCartesiaVoice() {} }))
vi.mock('./titles.ts', async (orig) => ({ ...(await orig<typeof import('./titles.ts')>()), llmTitles: async () => [] }))

const { Weevils } = await import('./core.ts')
const { DATA_DIR, HOME } = await import('./config.ts')
const { codexQueue } = await import('./terminal.ts')
const { personalInput } = await import('./boss-origins.ts')
const { deliveryContext } = await import('./outbox.ts')
const { readLine } = await import('./transcripts.ts')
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
    for (const q of t.inQueue!) if (q.m) (w as any).sessionInputs.remember(t.id, q.text, personalInput)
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
    for (const text of w.panes[0].screenQueuedTexts!) (w as any).sessionInputs.remember(t.id, text, personalInput)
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

describe('regular project session queue ownership', () => {
  it('does not borrow a human identity from a matching item, thread, or queue id', () => {
    setup('codex')
    const text = 'The sample preview works.'
    const origins = (w as any).sessionInputs
    origins.remember(t.id, text, personalInput, 'device')
    origins.remember('other', text, personalInput, 'elsewhere')
    const rows = [
      { id: 'weevils:device', queuedId: 'weevils:device' },
      { id: 'q2', clientId: 'weevils:elsewhere' },
      { id: 'q3', clientId: 'weevils:different' },
      { id: 'q4', clientId: 'weevils:device', text: text + ' Additional detail.' },
    ].map(row => ({ text, at: NOW, ...row }))
    const bridge = (w as any).codexBridge
    vi.spyOn(bridge, 'queuedOf').mockReturnValue(rows.length)
    vi.spyOn(bridge, 'waitingOf').mockReturnValue(rows)
    const d = w.detail(t.id)!
    expect(d.waiting).toBeUndefined()
    expect(d.session.queued).toBe(rows.length)
  })

  it('only coalesces the same verified delivery, without changing native counts', () => {
    setup('codex')
    const text = 'Check both versions.'
    const origins = (w as any).sessionInputs
    for (const id of ['one', 'two']) origins.remember(t.id, text, personalInput, id)
    const rows = ['one', 'one', 'two'].map((id, i) => ({
      id: 'weevils:' + id, clientId: 'weevils:' + id, queuedId: 'row-' + i, at: NOW, text,
    }))
    const bridge = (w as any).codexBridge
    vi.spyOn(bridge, 'queuedOf').mockReturnValue(rows.length)
    vi.spyOn(bridge, 'waitingOf').mockReturnValue(rows)
    const d = w.detail(t.id)!
    expect(d.waiting?.map(m => m.deliveryId)).toEqual(['one', 'two'])
    expect(d.session.queued).toBe(3)
  })

  it('does not consume another screen input just because a recent message shares its first lines', () => {
    setup('codex')
    const prefix = 'The samples have different colors. '.repeat(8)
    t.messages.push({ id: 'past', role: 'user', text: prefix + 'First result.', at: NOW })
    const next = prefix + 'Second result.'
    w.panes[0].screenQueuedTexts = [next]
    ;(w as any).sessionInputs.remember(t.id, next, personalInput)
    expect(w.detail(t.id)!.waiting).toMatchObject([{ role: 'user', text: next }])
  })

  it('distinguishes an earlier report, pending coordination, and an identical human quote through reload', async () => {
    setup('codex')
    const text = 'The two sample builds differ.'
    const quote = '[from:codex;thread:studio] ' + text
    const entries: any[] = []
    const calls: string[] = []
    let active = true
    const rpc = async (method: string, p: any) => {
      calls.push(method)
      if (method === 'thread/loaded/list') return { data: [t.id] }
      if (method === 'thread/read') return { thread: { id: t.id, status: { type: active ? 'active' : 'idle' } } }
      if (method === 'thread/queue/list') return { data: [...entries] }
      if (method === 'thread/queue/add') {
        const queuedSubmission = { ...p, id: 'row-' + entries.length }
        entries.push(queuedSubmission)
        return { queuedSubmission }
      }
      if (method === 'thread/queue/start') {
        active = true
        return { turn: { id: 'turn-' + p.queuedSubmissionId } }
      }
      throw new Error('Unexpected provider request')
    }
    const connect = async () => {
      const bridge = Object.assign((w as any).codexBridge, {
        socket: '/fixture/socket', transport: (_s: string, run: (call: typeof rpc) => Promise<unknown>) => run(rpc),
      })
      await bridge.refresh()
    }
    const receive = (mid: string, turn: string, raw: string) => readLine(t, {
      type: 'response_item', timestamp: new Date().toISOString(),
      payload: { type: 'message', id: mid, role: 'user', content: [{ type: 'input_text', text: raw }],
        internal_chat_message_metadata_passthrough: { turn_id: turn } },
    })
    receive('earlier-report', 'turn-old', quote + ' Initial check.')
    await connect()
    await deliveryContext.run({ messageId: 'internal' }, () => w.send(t.id, text, 'codex', 'studio'))
    await deliveryContext.run({ messageId: 'personal' }, () => w.send(t.id, quote, undefined, undefined, 'user'))
    expect(entries.map(e => e.input[0].text)).toEqual([quote, quote])
    await connect() // next provider refresh invalidates the previously cached session summary
    const check = () => {
      const d = w.detail(t.id)!
      expect(d.session.queued).toBe(2)
      expect(d.messages.at(-1)).toMatchObject({ id: 'earlier-report', role: 'orchestrator', author: 'codex', sourceThreadId: 'studio' })
      expect(d.waiting).toMatchObject([
        { role: 'orchestrator', author: 'codex', sourceThreadId: 'studio', coordination: true, text, deliveryId: 'internal' },
        { role: 'user', text: quote, deliveryId: 'personal' },
      ])
    }
    check()
    const messages = t.messages
    setup('codex', { messages })
    await connect()
    check()
    // The provider confirms a turn but its next queue read is stale.
    active = false
    await connect()
    receive('accepted-agent', 'turn-row-0', quote)
    await connect()
    expect(w.detail(t.id)!.messages.at(-1)).toMatchObject({ id: 'accepted-agent', author: 'codex', deliveryId: 'internal' })
    expect(w.detail(t.id)!.waiting).toMatchObject([{ role: 'user', deliveryId: 'personal', text: quote }])
    expect(w.detail(t.id)!.session.queued).toBe(2)
    entries.shift() // the simulated provider now reflects the first receipt
    active = false
    await connect()
    receive('accepted-human', 'turn-row-1', quote)
    await connect()
    const after = w.detail(t.id)!
    expect(after.waiting).toBeUndefined()
    expect(after.session.queued).toBe(1)
    expect(after.messages.at(-1)).toMatchObject({ id: 'accepted-human', role: 'user', text: quote, deliveryId: 'personal' })
    expect(after.messages.at(-1)?.author).toBeUndefined()
    expect(calls.filter(c => !c.endsWith('/list') && !c.endsWith('/read'))).toEqual([
      'thread/queue/add', 'thread/queue/add', 'thread/queue/start', 'thread/queue/start',
    ])
  })

  it.each(['claude', 'codex'] as const)('projects %s file or screen rows from trusted authors without changing the technical count', tool => {
    const agent = { role: 'agent', id: 'claude', sourceThreadId: 'studio' }
    const report = '[from:claude;thread:studio] The sample is ready.'
    const quote = '[from:claude;thread:studio] is a header I am quoting.'
    const rows = [report, quote, 'Unknown provenance']
    setup(tool)
    if (tool === 'claude') t.inQueue = rows.map((s, i) => queued(s, NOW, i))
    else Object.assign(w.panes[0], { screenQueued: 3, screenQueuedTexts: rows })
    const origins = (w as any).sessionInputs
    origins.remember(t.id, report, agent)
    origins.remember(t.id, quote, personalInput)
    const d = w.detail(t.id)!
    expect(d.session.queued).toBe(3)
    expect(d.waiting).toMatchObject([
      { role: 'orchestrator', author: 'claude', sourceThreadId: 'studio', text: 'The sample is ready.' },
      { role: 'user', text: quote },
    ])
  })
})

describe('priority corrections', () => {
  const correct = () => w.send('s1', 'Use the approved logo', 'weevboss', undefined, undefined, false, true)
  const idle = (tool: Tool) => tool === 'codex' ? '› Ask Codex to do anything\n\n  gpt-5 high · ~/projects/demo' : '──────────────────────\n❯ \n──────────────────────'
  it.each(['claude', 'codex'] as const)('stops %s before the correction, without waiting behind the active turn', async tool => {
    setup(tool)
    let reads = 0
    mux.capture.mockImplementation(async () => ++reads <= 2 ? '• Working (42s • esc to interrupt)' : idle(tool))
    mux.sendText.mockImplementationOnce(async (_name, text) => {
      expect(mux.sendKey.mock.calls).toEqual([[PANE, 'esc']])
      expect(reads).toBeGreaterThan(2)
      expect(text).toContain('[from:weevboss]')
      t.messages.push({ id: 'new', role: 'user', text: 'Use the approved logo', at: Date.now() })
    })
    const result = correct()
    await vi.advanceTimersByTimeAsync(5000)
    await expect(result).resolves.toMatchObject({ id: 's1' })
    expect(mux.sendText).toHaveBeenCalledOnce()
    if (tool === 'codex') expect(mux.sendText.mock.calls[0][2]).toBe('Enter')
  })

  it('waits for structured Claude to finish interrupting before sending', async () => {
    setup('claude')
    w.panes[0].mode = 'structured'
    const busy = { ready: true, working: true, question: null, exited: null }
    fakePump.mockClear().mockResolvedValueOnce(busy).mockResolvedValueOnce(busy)
    const result = correct()
    await vi.advanceTimersByTimeAsync(500)
    await expect(result).resolves.toMatchObject({ id: 's1' })
    expect(fakePump.mock.calls.map(([, req]) => req.op)).toEqual(['state', 'interrupt', 'state', 'send'])
    expect(mux.sendKey).not.toHaveBeenCalled()
  })

  it('waits for the recorded stop instead of acknowledging Escape while Codex is still running', async () => {
    setup('codex', { codexTurn: 'original' })
    const { readLine } = await import('./transcripts.ts')
    let finished = false
    const stop = w.key('s1', 'esc').then(() => { finished = true })
    await vi.advanceTimersByTimeAsync(500)
    expect(finished).toBe(false)
    readLine(t, { type: 'event_msg', timestamp: new Date().toISOString(), payload: { type: 'turn_aborted', turn_id: 'original' } })
    await vi.advanceTimersByTimeAsync(300)
    await stop
    expect(w.sessions()[0].status).toBe('idle')
    expect(mux.sendKey).toHaveBeenCalledOnce()
  })

  it('does not mix the restored Codex queue with the correction', async () => {
    setup('codex')
    const after = '■ Conversation interrupted\n\n› Routine follow-up\n\n  gpt-5 high · ~/projects/demo'
    mux.capture.mockResolvedValueOnce('• Working (12s • esc to interrupt)\nQueued follow-up inputs\n ↳ Routine follow-up\n› ')
      .mockResolvedValueOnce(after).mockResolvedValue(idle('codex'))
    mux.sendText.mockImplementationOnce(async () => {
      t.messages.push({ id: 'correction', role: 'user', text: 'Use the approved logo', at: Date.now() })
      mux.capture.mockResolvedValue('• Working (12s • esc to interrupt)\n› ')
    }).mockImplementationOnce(async () => {
      mux.capture.mockResolvedValue('• Working (12s • esc to interrupt)\nQueued follow-up inputs\n ↳ Routine follow-up\n› ')
    })
    const result = correct()
    await vi.advanceTimersByTimeAsync(5000)
    await expect(result).resolves.toMatchObject({ id: 's1' })
    expect(mux.clearRestoredQueue).toHaveBeenCalledOnce()
    expect(mux.sendText.mock.calls.map(c => [c[1], c[2]])).toEqual([[expect.stringContaining('approved logo'), 'Enter'], ['Routine follow-up', 'Tab']])
  })

  it('does not send a correction when the stop never took effect', async () => {
    setup('codex')
    mux.capture.mockResolvedValue('• Working (42s • esc to interrupt)')
    const refused = expect(correct()).rejects.toThrow(/confirm the stop/)
    await vi.advanceTimersByTimeAsync(25_000)
    await refused
    expect(mux.sendText).not.toHaveBeenCalled()
  })

  it('keeps a Codex child distinct from its inherited parent history and lets the end event beat a stale spinner', async () => {
    setup('codex')
    const { readLine } = await import('./transcripts.ts')
    const event = (type: string, payload: object) => readLine(t, { type, timestamp: new Date(NOW).toISOString(), payload })
    event('session_meta', { id: 's1', cwd })
    event('session_meta', { id: 'parent', cwd: '/elsewhere' })
    expect(t.id).toBe('s1')
    expect(t.cwd).toBe(cwd)
    for (const type of ['turn_aborted','task_complete']) {
      event('event_msg', { type: 'task_started', turn_id: 'current' })
      event('event_msg', { type, turn_id: 'old' })
      expect(w.sessions()[0].status).toBe('working')
      event('event_msg', { type, turn_id: 'current' })
      expect(w.sessions()[0]).toMatchObject({ status: 'idle', turnWorking: false, workStartedAt: null })
    }
    event('event_msg', { type: 'task_started', turn_id: 'new' })
    expect(w.sessions()[0].status).toBe('working')
  })

  it.each(['codex', 'claude'] as const)('forwards a single signed interrupt to the remote %s owner', async tool => {
    setup(tool)
    const call = vi.fn(async () => ({ id: 's1' }))
    vi.spyOn(w as any, 'remoteFor').mockReturnValue({ call })
    await correct()
    expect(call).toHaveBeenCalledWith('POST', '/api/sessions/s1/send-interrupt', expect.objectContaining({ text: expect.stringContaining('[from:weevboss]') }), 50_000)
    expect(mux.sendKey).not.toHaveBeenCalled()
  })
})
