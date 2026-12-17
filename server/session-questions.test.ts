// A session's question is never its state (D-47). When a turn ends on what looks like a question for the person,
// weevboss reads the conversation (server/session-questions.ts), keeps only what is still open, and brings it to its
// thread and For you, one card each; an answer goes back into the session. Here: what is read and when, what the
// session carries (never a mark), and the For you cards with their answers.
// Same harness as lifecycle.test.ts: tmux is simulated, the timers are fake, the model is a stub.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session, Snapshot, Tool } from '../shared/api.ts'

const mux = vi.hoisted(() => ({
  sendText: vi.fn(async (_name: string, _text: string) => {}),
  sendKey: vi.fn(async (_name: string, _key: string) => {}),
  capture: vi.fn(async (_name: string) => ''),
  spawnWv: vi.fn(async (..._args: unknown[]) => {}),
  killWv: vi.fn(async (_name: string) => {}),
  listWv: vi.fn(async () => [] as unknown[]),
  setOpt: vi.fn(async (..._args: unknown[]) => {}),
}))
/** The light model weevboss reads with: each call is recorded, its answer is the test's. */
const model = vi.hoisted(() => ({ haiku: vi.fn(async (_prompt: string, _timeout?: number) => '{"open":[]}') }))
vi.mock('./mux.ts', async (orig) => ({ ...(await orig<typeof import('./mux.ts')>()), ...mux }))
vi.mock('./voicepipe.ts', () => ({ keepWarm() {}, warmCues() {} }))
vi.mock('./fast.ts', () => ({ setCartesiaVoice() {}, haiku: model.haiku }))
vi.mock('./titles.ts', async (orig) => ({ ...(await orig<typeof import('./titles.ts')>()), llmTitles: async () => [] }))

const { Weevils } = await import('./core.ts')
const { DATA_DIR, HOME } = await import('./config.ts')
const { setLang } = await import('./i18n.ts')
const { ForYou } = await import('./foryou.ts')
const { FRESH_MS, SessionQuestions, asksSomething, parseRead, promptOf } = await import('./session-questions.ts')
type Transcript = import('./transcripts.ts').Transcript
type Message = Transcript['messages'][number]

const NOW = Date.parse('2026-11-09T12:00:00Z')
const MIN = 60_000
const cwd = path.join(HOME, 'projects', 'shop-app')
fs.mkdirSync(cwd, { recursive: true })
const DEAD = spawnSync('true').pid
const QFILE = path.join(DATA_DIR, 'session-questions.json')

/** The agent's two questions at the end of its turn; the person already settled the first one earlier on. */
const TWO = '**Done:** both covers are ready and the store page is drafted.\n\nWhich cover goes on the store page, the dark one or the light one? And should I publish the page today?'
const conversation = (last = TWO): Message[] => [
  { id: 'u1', role: 'user', text: 'make two covers for the store page and draft it', at: NOW - 30 * MIN },
  { id: 'a1', role: 'assistant', text: 'Working on it. Should the page go out today once ready?', at: NOW - 25 * MIN },
  { id: 'u2', role: 'user', text: 'no, never publish anything today, I will do it myself on Monday', at: NOW - 20 * MIN },
  { id: 'a2', role: 'assistant', text: last, at: NOW - MIN },
]

let w: InstanceType<typeof Weevils>
function transcript(over: Partial<Transcript> = {}): Transcript {
  const id = over.id ?? 's1'
  return { id, tool: 'claude', file: `/nowhere/${id}.jsonl`, cwd, openedAt: NOW - 30 * MIN, lastActivityAt: NOW - MIN, workStartedAt: null, phase: 'idle', firstPrompt: 'make two covers for the store page and draft it', messages: conversation(), subagents: [], offset: 0, partial: '', queued: [], ...over }
}
const add = (t: Transcript) => (w.store.byFile.set(t.file, t), t)
/** Its process is gone: the session is over. */
const over = (t: Transcript) => (w.hooks.set(t.id, { event: 'Stop', at: t.lastActivityAt, pid: DEAD }), add(t))
const pane = (o: Partial<(typeof w.panes)[number]> = {}) => ({ name: 'wv-shop-abc123', tool: 'claude' as Tool, sessionId: 's1', title: 't', cwd, createdAt: NOW - MIN, ...o })
const one = (id = 's1'): Session | undefined => w.sessions(Date.now()).find((s) => s.id === id)
/** The read in flight answers (the model's promise and what follows it). */
const settle = async () => { for (let i = 0; i < 5; i++) await Promise.resolve() }
/** The model keeps the publishing question out (settled earlier: « never publish today »), and keeps the cover. */
const READ = '{"open":[{"question":"Which cover should go on the store page?","options":["The dark one","The light one"]}]}'

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  setLang('en')
  for (const f of Object.values(mux)) f.mockReset()
  mux.capture.mockResolvedValue('')
  mux.listWv.mockResolvedValue([])
  model.haiku.mockReset()
  model.haiku.mockResolvedValue(READ)
  fs.rmSync(path.join(DATA_DIR, 'state.json'), { force: true })
  fs.rmSync(QFILE, { force: true })
  w = new Weevils()
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('what counts as a candidate, what weevboss is given, what it keeps', () => {
  it('only a last message that asks the person is read: a report, an offer, a technical step never cost a call', () => {
    expect(asksSomething(TWO)).toBe(true)
    expect(asksSomething('**Done:** two covers are ready.\n\n**Needs you:** which cover goes on the store page, the dark one or the light one?')).toBe(true)
    expect(asksSomething('Open this link to approve the billing: https://example.com/billing')).toBe(true)
    expect(asksSomething('**Done:** the prices are in the table.')).toBe(false)
    expect(asksSomething('**Done:** checked.\n\n**Needs you:** nothing.')).toBe(false)
    expect(asksSomething('Done. Want me to add the dark theme too?')).toBe(false)
    expect(asksSomething('**Done:** checked.\n\n**Needs you:** merge the branch when you like.')).toBe(false)
  })

  it('the reader sees the brief, the exchange before, the last message whole, and what the person told weevboss since', () => {
    const p = promptOf({ session: 'Store covers', where: 'shop-app', brief: 'make two covers', messages: conversation(), since: ['the dark one is nicer, I think'] })
    expect(p).toContain('Store covers')
    expect(p).toContain('make two covers')
    expect(p).toContain('person: no, never publish anything today, I will do it myself on Monday')
    expect(p).toContain('agent: Working on it.')
    expect(p).toContain('should I publish the page today?')
    expect(p).toContain('- the dark one is nicer, I think')
    expect(p).toMatch(/already answered or decided/)
  })

  it('what it keeps: plain questions, three at most, answers to tap only for a real choice', () => {
    expect(parseRead('Sure: {"open":[{"question":"**Needs you:** pick a cover?","options":["Dark","Light","Dark"]},{"question":"Spend $5 on ads?","options":["Yes"]}]}')).toEqual([
      { question: 'Pick a cover?', options: ['Dark', 'Light'] },
      { question: 'Spend $5 on ads?' },
    ])
    expect(parseRead('{"open":[{"question":"A?"},{"question":"B?"},{"question":"C?"},{"question":"D?"}]}')).toHaveLength(3)
    expect(parseRead('{"open":[]}')).toEqual([])
    expect(() => parseRead('no json here')).toThrow()
  })
})

describe('the session: at rest, never a mark; its open questions once read', () => {
  it('a turn that ends on questions stays at rest; weevboss reads the conversation and only the open one is carried', async () => {
    over(transcript())
    const first = one()!
    expect(first.status).toBe('done')
    expect(first.attention).toBeUndefined()
    expect(first.ask).toBeUndefined()
    expect(first.noticeId).toBeUndefined()
    expect(first.openQuestions).toBeUndefined()
    expect(model.haiku).toHaveBeenCalledTimes(1)
    // What it read: the person's own « never publish today » is in it, so the reader can drop that question.
    expect(model.haiku.mock.calls[0][0]).toContain('never publish anything today')
    await settle()
    expect(one()).toMatchObject({ status: 'done', openQuestions: [{ key: 's1:a2:0', text: 'Which cover should go on the store page?', options: ['The dark one', 'The light one'] }] })
    expect(one()?.attention).toBeUndefined()
    // Read once: drawn again and again, no second call.
    one()
    one()
    expect(model.haiku).toHaveBeenCalledTimes(1)
  })

  it('an idle one too, its screen still open: idle, never « waits on you »', async () => {
    add(transcript())
    w.panes = [pane()]
    one()
    await settle()
    expect(one()).toMatchObject({ status: 'idle', openQuestions: [{ text: 'Which cover should go on the store page?' }] })
  })

  it('nothing left open once read: no question at all', async () => {
    model.haiku.mockResolvedValue('{"open":[]}')
    over(transcript())
    one()
    await settle()
    expect(one()).toMatchObject({ status: 'done' })
    expect(one()).not.toHaveProperty('openQuestions')
  })

  it('a plain report is never read; neither is a question older than a day when first met', () => {
    over(transcript({ messages: conversation('**Done:** both covers are in the folder.') }))
    expect(one()).not.toHaveProperty('openQuestions')
    w.store.byFile.clear()
    const old = conversation().map((m) => ({ ...m, at: m.at - FRESH_MS - MIN }))
    over(transcript({ messages: old, lastActivityAt: old.at(-1)!.at }))
    expect(one()).not.toHaveProperty('openQuestions')
    expect(model.haiku).not.toHaveBeenCalled()
  })

  it('never while it works or once it was cut; never for a test brief', () => {
    add(transcript({ phase: 'working' }))
    w.panes = [pane({ screenWorking: true })]
    expect(one()).toMatchObject({ status: 'working' })
    w.panes = []
    w.store.byFile.clear()
    over(transcript({ phase: 'working' }))
    expect(one()).toMatchObject({ status: 'interrupted' })
    w.store.byFile.clear()
    over(transcript({ firstPrompt: '[test] make two covers' }))
    expect(one()).toMatchObject({ status: 'done' })
    expect(model.haiku).not.toHaveBeenCalled()
  })

  it('the model unreachable: nothing shown, tried again later, never a guess', async () => {
    model.haiku.mockRejectedValueOnce(new Error('offline'))
    over(transcript())
    one()
    await settle()
    expect(one()).not.toHaveProperty('openQuestions')
    expect(model.haiku).toHaveBeenCalledTimes(1)
    vi.setSystemTime(NOW + 11 * MIN)
    one()
    await settle()
    expect(model.haiku).toHaveBeenCalledTimes(2)
    expect(one()?.openQuestions?.[0].text).toBe('Which cover should go on the store page?')
  })

  it('kept across a restart; the session\'s next message speaks for itself', async () => {
    const t = over(transcript())
    one()
    await settle()
    ;(w as unknown as { questions: { saveNow(): void } }).questions.saveNow()
    w = new Weevils()
    over(t)
    expect(one()?.openQuestions?.[0].key).toBe('s1:a2:0')
    expect(model.haiku).toHaveBeenCalledTimes(1)
    // The person answered (the card sent it): the agent's next words are a report, nothing asked any more.
    t.messages = [...t.messages, { id: 'u3', role: 'user', text: '> Which cover should go on the store page?\n\nThe dark one', at: NOW }, { id: 'a3', role: 'assistant', text: '**Done:** the dark cover is on the page.', at: NOW }]
    expect(one()).not.toHaveProperty('openQuestions')
  })

  it('told from outside: settled leaves nothing, a plain sentence replaces it, reset reads it again', async () => {
    over(transcript())
    one()
    await settle()
    expect(await w.question('s1', 'settled')).toEqual({ ok: true })
    expect(one()).not.toHaveProperty('openQuestions')
    expect(mux.sendText).not.toHaveBeenCalled()
    expect(await w.question('s1', { text: ' Dark or light cover?\n' })).toEqual({ ok: true, questions: ['Dark or light cover?'] })
    expect(await w.question('s1', 'reset')).toEqual({ ok: true })
    one()
    await settle()
    expect(model.haiku).toHaveBeenCalledTimes(2)
    expect(one()?.openQuestions?.[0].text).toBe('Which cover should go on the store page?')
    over(transcript({ id: 's2', file: '/nowhere/s2.jsonl', messages: conversation('**Done:** the prices are in the table.') }))
    await expect(w.question('s2', 'settled')).rejects.toMatchObject({ status: 409 })
    await expect(w.question('nobody', 'settled')).rejects.toMatchObject({ status: 404 })
  })
})

describe('For you: one card per open question, answered there, the answer back into the session', () => {
  const S = 'aaaaaaaa-1111-4111-8111-111111111111'
  const questions = [
    { key: `${S}:m7:0`, text: 'Which cover should go on the store page?', options: ['The dark one', 'The light one'] },
    { key: `${S}:m7:1`, text: 'Spend $20 on the launch ads?' },
  ]
  const session = (over: Partial<Session> = {}): Session =>
    ({ id: S, projectId: 'shop', repo: 'shop', machineId: 'test', tool: 'claude', title: 'Store covers', status: 'done', cwd: '/home/u/projects/shop', lastActivityAt: NOW - MIN, origin: 'weevils', controllable: true, live: false, background: 0, subagents: [], openQuestions: questions, ...over }) as unknown as Session
  let snap: Snapshot
  const host = {
    snapshot: () => snap,
    bump: vi.fn(() => {}),
    detailAny: async () => undefined,
    send: vi.fn(async (id: string, _text: string, _from?: string, _thread?: string, _origin?: string) => ({ id })),
    sendMain: vi.fn(async (_text: string, _brief?: string) => ({ id: 'boss' })),
    resume: vi.fn(async (id: string) => ({ id })),
    close: vi.fn(async (): Promise<unknown> => ({ ok: true })),
    orchestratorId: 'boss' as string | null,
  }
  const make = () => new ForYou(host, { file: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'session-questions-')), 'foryou.json'), now: () => NOW, dataDir: '/home/u/.local/share/weevils', machineId: 'test', later: () => undefined })
  const cards = (fy: InstanceType<typeof ForYou>) => fy.feed().items.filter((i) => i.sessionId === S && i.tone === 'question')

  beforeEach(() => {
    host.send.mockClear()
    snap = { machines: [{ id: 'test', name: 'vps', online: true }], projects: [], sessions: [session()], optimizers: [], conversationCounts: { pending: 0 } } as unknown as Snapshot
  })

  it('two open questions are two cards, each its own question; a real choice has its answers to tap', () => {
    const list = cards(make())
    expect(list.map((i) => i.text)).toEqual(['Which cover should go on the store page?', 'Spend $20 on the launch ads?'])
    expect(list.every((i) => i.kind === 'session' && i.reply === 'session')).toBe(true)
    expect(list[0].actions?.map((a) => a.label)).toEqual(['The dark one', 'The light one'])
    expect(list[1].actions ?? []).toEqual([])
  })

  it('a tap on an answer goes into the session, the question quoted on top; the card leaves', async () => {
    const fy = make()
    const card = cards(fy)[0]
    await fy.act(card.id, card.actions![0].id, undefined, 'en', 'user')
    expect(host.send).toHaveBeenCalledWith(S, '> Which cover should go on the store page?\n\nThe dark one', undefined, undefined, 'user')
    expect(cards(fy).map((i) => i.text)).toEqual(['Spend $20 on the launch ads?'])
  })

  it('words written under a card go into the session, under its own question', async () => {
    const fy = make()
    const card = cards(fy)[1]
    await fy.reply(card.id, 'yes, but no more than $20', 'en', 'user')
    expect(host.send).toHaveBeenCalledWith(S, '> Spend $20 on the launch ads?\n\nyes, but no more than $20', undefined, undefined, 'user')
  })

  it('settled, answered elsewhere or moved on: its cards are gone, and a stale tap is refused', async () => {
    const fy = make()
    const card = cards(fy)[0]
    snap = { ...snap, sessions: [session({ openQuestions: undefined })] }
    expect(cards(fy)).toEqual([])
    await expect(fy.act(card.id, card.actions![0].id, undefined, 'en', 'user')).rejects.toThrow()
    expect(host.send).not.toHaveBeenCalled()
  })

  it('weevboss\'s thread gets the card and its answers to tap', () => {
    const fy = make()
    const got = fy.questionCard(session(), questions[0].key)
    expect(got?.item).toBe(`s:${S}`)
    expect(got?.choices.map((c) => c.label)).toEqual(['The dark one', 'The light one'])
    expect(got?.choices[0].id).toBe(cards(fy)[0].actions![0].id)
  })
})

it('the reader on its own: one read per message, a few at once, kept on disk', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'questions-')), 'q.json')
  const read = vi.fn(async () => [{ question: 'Dark or light?' }])
  const q = new SessionQuestions(file, read)
  const input = () => ({ session: 't', where: 'w', brief: 'b', messages: [], since: [] })
  expect(q.open('a', 'm1', NOW, input, NOW)).toBeNull()
  expect(q.open('b', 'm1', NOW, input, NOW)).toBeNull()
  // Two at once at most: the third waits for a later look.
  expect(q.open('c', 'm1', NOW, input, NOW)).toBeNull()
  expect(read).toHaveBeenCalledTimes(2)
  await settle()
  expect(q.open('a', 'm1', NOW, input, NOW)).toEqual([{ key: 'a:m1:0', text: 'Dark or light?' }])
  q.saveNow(NOW)
  const again = new SessionQuestions(file, read)
  expect(again.open('a', 'm1', NOW, input, NOW)).toEqual([{ key: 'a:m1:0', text: 'Dark or light?' }])
  expect(read).toHaveBeenCalledTimes(2)
})
