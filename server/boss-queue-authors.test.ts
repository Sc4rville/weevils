import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { describe, expect, it } from 'vitest'
import { InputOrigins, personalInput, readOrigins, recordOrigin } from './boss-origins.ts'
import { BossTurns } from './boss-turns.ts'
import { BossJournal } from './boss-view.ts'
import { CodexBridge } from './codex-bridge.ts'
import { Weevils } from './core.ts'
import { PUMP_DIR } from './pump.ts'
import { emptyTranscript, readMore, type Transcript } from './transcripts.ts'
import { codexQueue } from './terminal.ts'

const now = Date.now()
const agent = { role: 'agent' as const, id: 'codex', sourceThreadId: 'atelier' }
const report = '[from:codex;thread:atelier] Les maquettes sont prêtes.'
const quote = '[from:codex;thread:atelier] est un exemple que je veux citer.'
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'boss-queue-'))
const id = '11111111-2222-4333-8444-555555555555'
function record(dir: string) {
  recordOrigin(dir, report, 'server', now, { thread: id, author: agent, delivery: 'report', projectionOnly: true })
  recordOrigin(dir, quote, 'device', now, { thread: id, author: personalInput, delivery: 'person' })
}
function fixture(dir: string, tool: 'codex' | 'claude' = 'codex') {
  const file = path.join(dir, tool === 'claude' ? id + '.jsonl' : 'rollout-2026-12-01T10-00-00-' + id + '.jsonl')
  const t = emptyTranscript(file, tool)
  t.id = id
  t.lastActivityAt = now
  const pane = { name: 'queue-fixture', sessionId: id, createdAt: now - 1000, tool }
  const w = Object.assign(Object.create(Weevils.prototype), {
    bossInputs: new InputOrigins(dir), codexQueuedAt: new Map(), store: { get: () => t, authorOfThread: () => 'weevboss' },
    codexBridge: {}, orchestratorWorking: () => true, bossConversation: () => id, orchestratorPane: () => pane,
    orchestratorMessages: () => [], claudeBossPane: () => pane, turnOver: () => false,
  })
  return { w, t, pane }
}
function append(t: Transcript, rows: object[]) {
  fs.appendFileSync(t.file, rows.map(r => JSON.stringify(r) + '\n').join(''))
  readMore(t, fs.statSync(t.file).size)
}
const native = (text: string, key: string) => ({ id: 'weevils:' + key, clientId: 'weevils:' + key, queuedId: 'row-' + key, text, at: now })

describe('personal queue projection', () => {
  it('keeps a native row without a client id unassigned even beside an identical verified device input', async () => {
    const dir = tmp(), text = 'Same words'
    recordOrigin(dir, text, 'device', Date.now() - 10, { thread: id, author: personalInput, delivery: 'first' })
    const input = [{ type: 'text', text }]
    const rows = [
      { id: 'queue-2', input },
      { id: 'weevils:first', input }, // A provider row id is never a client id.
      { id: 'queue-1', clientUserMessageId: 'weevils:first', input },
    ]
    const calls: string[] = []
    const transport = async <T>(_socket: string, run: (rpc: any) => Promise<T>) => run(async (method: string) => {
      calls.push(method)
      if (method === 'thread/loaded/list') return { data: [id] }
      if (method === 'thread/read') return { thread: { id, status: { type: 'active' } } }
      if (method === 'thread/queue/list') return { data: rows }
      throw new Error('Unexpected provider operation')
    })
    for (let reload = 0; reload < 2; reload++) {
      const { w, t, pane } = fixture(dir)
      w.codexBridge = new CodexBridge('/fixture/socket', transport, () => {}, path.join(dir, 'names.json'))
      await w.codexBridge.refresh()
      const pending = w.codexBridge.waitingOf(id)
      expect(pending).toHaveLength(3)
      expect(w.pendingAuthor(id, pending[0])).toBeUndefined()
      expect(w.pendingAuthor(id, pending[1])).toBeUndefined()
      expect(w.pendingAuthor(id, pending[2])).toEqual(personalInput)
      const expected = [{ id: id + '-q-weevils:first', role: 'user', text, queued: true }]
      expect(w.mainWaiting(now)).toMatchObject(expected)
      expect(w.waitingIn(t, pane, true, now)).toMatchObject(expected)
      expect(w.orchestratorQueued(now)).toBe(3)
    }
    expect(calls).toEqual(Array(2).fill(['thread/loaded/list', 'thread/read', 'thread/queue/list']).flat())
  })
  it('does not borrow a matching personal input for a foreign client, a different delivery or a clipped legacy record', () => {
    const dir = tmp()
    record(dir)
    const prefix = 'x'.repeat(400)
    recordOrigin(dir, prefix + ' one', 'device', now)
    const { w } = fixture(dir)
    expect(w.pendingAuthor(id, { ...native(quote, 'person'), clientId: 'foreign:person' })).toBeUndefined()
    expect(w.pendingAuthor(id, native(quote, 'other'))).toBeUndefined()
    expect(w.bossInputs.snapshot()(prefix + ' two', now, id)).toBeUndefined()
    expect(w.bossInputs.snapshot()(quote, now, 'other')).toBeUndefined()
  })
  it('skips the live personal ledger for trusted agent reports but captures a literal human quotation', () => {
    const { w } = fixture(tmp())
    const calls: unknown[] = []
    w.ledger = { capture: (...args: unknown[]) => { calls.push(args); return 'ask' } }
    expect(w.captureAsk(report, undefined, agent)).toBeNull()
    expect(w.captureAsk(report, undefined, personalInput)).toBe('ask')
    expect(calls).toEqual([[report, personalInput]])
  })
  it('uses the exact client delivery in a mixed native queue, even with identical words after reconnect', () => {
    const dir = tmp()
    record(dir)
    recordOrigin(dir, report, 'device', now, { author: personalInput, delivery: 'literal' })
    const queue = [native(report, 'report'), native(report, 'literal'), native(quote, 'person')]
    for (let reload = 0; reload < 2; reload++) {
      const { w } = fixture(dir)
      w.codexBridge = { waitingOf: () => queue, queuedOf: () => queue.length }
      expect(w.mainWaiting(now)).toEqual([
        { id: id + '-q-weevils:literal', role: 'user', text: report, at: now, queued: true },
        { id: id + '-q-weevils:person', role: 'user', text: quote, at: now, queued: true },
      ])
      expect(w.orchestratorQueued(now)).toBe(3)
      expect(queue[0]).toEqual(native(report, 'report'))
    }
    expect(readOrigins(dir)).toHaveLength(2) // projection facts never grant permission to act for the person
  })
  it('binds native evidence to exact thread, client id, input and queue receipt', () => {
    const { w } = fixture(tmp())
    const attempt = { nativeId: id, binding: { tool: 'codex' }, input: quote, nativeQueueId: 'row-p', request: { requestIds: ['p'] } }
    w.bossOperations = { get: () => ({ id: 'p', attempts: [attempt], requests: [{ id: 'p', identity: { author: personalInput } }] }) }
    const q = native(quote, 'p')
    expect(w.pendingAuthor(id, q)).toEqual(personalInput)
    expect(w.pendingAuthor('other', q)).toBeUndefined()
    expect(w.pendingAuthor(id, { ...q, clientId: undefined })).toBeUndefined()
    expect(w.pendingAuthor(id, { ...q, queuedId: 'foreign' })).toBeUndefined()
    expect(w.pendingAuthor(id, { ...q, text: report })).toBeUndefined()
  })
  it('does not turn a clipped screen row or an unauthenticated queue id into a personal send', () => {
    const dir = tmp()
    record(dir)
    const { w, pane } = fixture(dir)
    const screenQueuedTexts = codexQueue('Queued follow-up inputs\n↳ ' + report + '\n↳ ' + quote + '\n↳ ' + quote.slice(0, 25) + '…\n› ')
    Object.assign(pane, { screenQueuedTexts })
    expect(w.mainWaiting(now)).toMatchObject([{ text: quote, role: 'user' }])
    w.codexBridge.waitingOf = () => []
    expect(w.mainWaiting(now)).toEqual([])
  })
  it('keeps structured Claude and file queue evidence, showing only verified personal rows', () => {
    const dir = tmp()
    record(dir)
    const { w, t, pane } = fixture(dir, 'claude')
    const waiting = [report, quote].map(text => ({ text, at: now }))
    append(t, waiting.map(q => ({ type: 'queue-operation', operation: 'enqueue', content: q.text, timestamp: new Date(now).toISOString() })))
    expect(t.inQueue).toHaveLength(2)
    expect(w.mainWaiting(now)).toMatchObject([{ text: quote, role: 'user' }])
    fs.mkdirSync(PUMP_DIR, { recursive: true })
    fs.writeFileSync(path.join(PUMP_DIR, pane.name + '.json'), JSON.stringify({ waiting }))
    Object.assign(pane, { mode: 'structured' })
    expect(w.mainWaiting(now)).toMatchObject([{ text: quote, role: 'user' }])
    expect(t.inQueue).toHaveLength(2)
  })
  it('matches old stateless ids only to unambiguous device or voice evidence', () => {
    const dir = tmp(), turns = new BossTurns(async () => '{}', dir, path.join(dir, 'claude'))
    recordOrigin(dir, quote, 'live', now)
    recordOrigin(dir, report, 'server', now)
    const { w } = fixture(dir, 'claude')
    w.bossMainLane = {}
    w.bossTurns = turns
    turns.enqueue(report)
    turns.enqueue(quote)
    expect(w.mainWaiting(now)).toMatchObject([{ text: quote, role: 'user' }])
    expect(turns.queue).toHaveLength(2)
  })
  it('preserves trusted stateless roles across restart, including reports without an envelope', () => {
    const home = tmp(), turns = () => new BossTurns(async () => '{}', home, path.join(home, 'claude'))
    const b = turns()
    b.enqueue('Report', undefined, undefined, false, 'a', 'agent')
    b.enqueue(quote, undefined, undefined, false, 'b', 'user')
    const { w } = fixture(home, 'claude')
    w.bossMainLane = {}
    w.bossTurns = turns()
    expect(w.mainWaiting(now)).toMatchObject([{ text: quote, id: 'q-b', role: 'user' }])
    expect(w.bossTurns.queue).toHaveLength(2)
  })
  it.each(['claude', 'codex'] as const)('keeps trusted %s input boundaries in history and the private journal', tool => {
    const dir = tmp(), data = path.join(dir, 'private')
    const literal = 'Voici deux exemples.\n' + quote + '\n' + report
    record(data)
    recordOrigin(data, literal, 'device', now, { author: personalInput })
    const { t } = fixture(dir, tool)
    const timestamp = new Date(now).toISOString()
    append(t, [report, quote, literal].map((text, i) => tool === 'claude'
      ? { type: 'user', uuid: 'm' + i, timestamp, message: { role: 'user', content: text } }
      : { type: 'response_item', timestamp, payload: { type: 'message', role: 'user', id: 'm' + i, content: [{ type: 'input_text', text }] } }))
    for (let reconnect = 0; reconnect < 2; reconnect++) {
      const { w } = fixture(data, tool)
      const journal = new BossJournal(dir, data)
      const messages = w.knownBossMessages(t)
      expect(messages).toMatchObject([{ role: 'orchestrator', author: 'codex', sourceThreadId: 'atelier' }, { role: 'user', text: quote }, { role: 'user', text: literal }])
      expect(w.bossShown(t).map((m: { text: string }) => m.text)).toEqual([quote, literal])
      if (tool === 'codex') journal.ingestCodex([{ id, messages }])
      else journal.sync()
      expect(journal.entries()).toMatchObject([{ role: 'agent', author: 'codex', source: { sourceThreadId: 'atelier' } }, { role: 'user', text: quote }, { role: 'user', text: literal }])
    }
  })
})
