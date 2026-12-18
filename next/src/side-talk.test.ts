import TM from '../../src/i18n/thread.ts'
import { describe, expect, it, vi } from 'vitest'
import { api, ApiError } from '../../src/api.ts'
import type { SideTalkView } from '../../shared/api.ts'
import { aheadIn, mergeTalks, persist, setTalkOwner, startTalk, talkTitle, type Talk } from './side-talk-data.ts'

const talk = (o: Partial<Talk>): Talk => ({ id: 'x', turns: [], at: 1, open: true, ...o })
const none = { shown: {}, drafts: [], pending: {}, gone: [], owner: null, seen: {} }

describe('side talks', () => {
  it('are named by their quote, else their first message, a few words', () => {
    expect(talkTitle(talk({ quote: 'one two three four five six' }), 'side talk')).toBe('one two three four five…')
    expect(talkTitle(talk({ turns: [{ who: 'you', text: 'hello there', at: 1 }] }), 'side talk')).toBe('hello there')
    expect(talkTitle(talk({}), 'side talk')).toBe('side talk')
  })
  it('come from the server, what you wrote showing at once until the server has it, and its weevboss answering', () => {
    const server: SideTalkView[] = [{ id: 'a', at: 1, open: true, turns: [{ who: 'you', text: 'c koi', at: 100 }], working: true, doing: 'running weevils decisions' }]
    const [a] = mergeTalks(server, { ...none, pending: { a: [{ who: 'you', text: 'c koi', at: 99 }] } })
    expect(a.turns).toHaveLength(1)
    expect(a).toMatchObject({ working: true, doing: 'running weevils decisions', open: true })
    const [b] = mergeTalks([{ ...server[0], turns: [], working: false }], { ...none, pending: { a: [{ who: 'you', text: 'and now?', at: 200 }] } })
    expect(b.turns.map((t) => t.text)).toEqual(['and now?'])
    expect(b.working).toBe(true)
  })
  it('keeps the server\'s order (a message that waited sits after the answer before it) and tells what is not in the talk yet', () => {
    // « two » was said at 20, while « one » was being answered (the answer came at 30): it waited, then took its place.
    const server: SideTalkView[] = [{ id: 'a', at: 1, open: true, working: true, turns: [{ who: 'you', text: 'one', at: 10 }, { who: 'boss', text: 'answer one', at: 30 }, { who: 'you', text: 'two', at: 20 }, { who: 'you', text: 'three', at: 40, waiting: true }] }]
    const mine = { who: 'you' as const, text: 'four', at: 50, key: 'k4' }
    const [a] = mergeTalks(server, { ...none, pending: { a: [mine] } })
    expect(a.turns.map((t) => t.text)).toEqual(['one', 'answer one', 'two', 'three', 'four'])
    // In the talk; waiting on the server behind the answer under way; on its way from this device.
    expect(a.turns.map(aheadIn)).toEqual([undefined, undefined, undefined, 'queued', 'sending'])
    // This device's own turn is the very object it holds (the stop sign looks for it).
    expect(a.turns.at(-1)).toBe(mine)
  })
  it('waits only while what you wrote is the last word: a failure or a stop after it ends the wait (no ghost « working »)', () => {
    const server: SideTalkView[] = [{ id: 'a', at: 1, open: true, turns: [{ who: 'you', text: 'first', at: 10 }, { who: 'boss', text: '', at: 20, kind: 'failed' }] }]
    const lost = { who: 'you' as const, text: '??', at: 30 }
    expect(mergeTalks(server, { ...none, pending: { a: [lost] } })[0].working).toBe(true)
    // Sending failed (a restart): the failure follows it, nothing is under way any more.
    expect(mergeTalks(server, { ...none, pending: { a: [lost, { who: 'boss', text: '', at: 31, kind: 'failed' }] } })[0].working).toBeUndefined()
    // The stop sign tapped while nothing ran on the server: this device's own stop mark ends the wait.
    expect(mergeTalks(server, { ...none, pending: { a: [lost, { who: 'boss', text: '', at: 40, kind: 'stopped' }] } })[0].working).toBeUndefined()
    // The server's own answer after it: not waiting either.
    expect(mergeTalks([{ ...server[0], turns: [...server[0].turns, { who: 'boss', text: 'here', at: 50 }] }], { ...none, pending: { a: [lost] } })[0].working).toBeUndefined()
  })
  it('a talk closed here is gone at once; one started here shows before the server knows it; shrunk is this device’s own', () => {
    const server: SideTalkView[] = [{ id: 'a', at: 1, open: true, turns: [] }, { id: 'b', at: 2, open: true, turns: [] }]
    const list = mergeTalks(server, { shown: { b: { open: false, at: 2 } }, drafts: [talk({ id: 'draft-1', at: 3, quote: 'two decisions' })], pending: {}, gone: ['a'], owner: null, seen: {} })
    expect(list.map((x) => [x.id, x.open])).toEqual([['b', false], ['draft-1', true]])
  })
  it('the thread in front shows its own: weevboss\'s, or one session\'s, never another\'s', () => {
    const server: SideTalkView[] = [{ id: 'w', at: 1, open: true, turns: [] }, { id: 's1', session: 'S1', at: 2, open: true, turns: [] }, { id: 's2', session: 'S2', at: 3, open: true, turns: [] }]
    const drafts = [talk({ id: 'draft-1', session: 'S1', at: 4 }), talk({ id: 'draft-2', at: 5 })]
    expect(mergeTalks(server, { ...none, drafts }).map((x) => x.id)).toEqual(['w', 'draft-2'])
    expect(mergeTalks(server, { ...none, drafts, owner: 'S1' }).map((x) => [x.id, x.session])).toEqual([['s1', 'S1'], ['draft-1', 'S1']])
    expect(mergeTalks(server, { ...none, drafts, owner: 'S3' })).toEqual([])
  })
  it('a shrunk talk is new once an answer came after the last one read here; open, or never read here, it is not', () => {
    const answered = (n: number): SideTalkView => ({ id: 'a', at: 1, open: true, turns: Array.from({ length: n }, (_, i) => ({ who: 'boss' as const, text: `r${i}`, at: 10 + i })) })
    const shrunk = { a: { open: false, at: 1 } }
    expect(mergeTalks([answered(2)], { ...none, shown: shrunk, seen: { a: 1 } })[0].news).toBe(true)
    expect(mergeTalks([answered(1)], { ...none, shown: shrunk, seen: { a: 1 } })[0].news).toBeUndefined()
    expect(mergeTalks([answered(2)], { ...none, seen: { a: 1 } })[0].news).toBeUndefined()
    expect(mergeTalks([answered(2)], { ...none, shown: shrunk })[0].news).toBeUndefined()
  })
})

describe('a side talk\'s « about »', () => {
  it('reads on from « about »: a first capital goes small, a name keeps it', async () => {
    const { aboutWords } = await import('./side-talk.tsx')
    expect(aboutWords('Remaking the requests page')).toBe('remaking the requests page')
    expect(aboutWords('GitHub sign-in')).toBe('GitHub sign-in')
    expect(aboutWords('landing page speed')).toBe('landing page speed')
  })
})

describe('a side talk message on its way', () => {
  it('is tried again while the server cannot be reached (a restart), and given up at once on a refusal no try changes', async () => {
    let n = 0
    await expect(persist(async () => { if (++n < 3) throw new TypeError('Failed to fetch'); return 'ok' }, [0, 0, 0])).resolves.toBe('ok')
    expect(n).toBe(3)
    n = 0
    await expect(persist(async () => { n++; throw new ApiError(502, 'Bad Gateway') }, [0, 0])).rejects.toThrow('Bad Gateway')
    expect(n).toBe(3)
    n = 0
    await expect(persist(async () => { n++; throw new ApiError(401, 'signed out') }, [0, 0])).rejects.toThrow('signed out')
    expect(n).toBe(1)
  })
})

describe('« explain » on a passage', () => {
  it('opens a talk beside the thread in front, the passage quoted, its first message already on its way and still shown once the talk has its id', async () => {
    const created: unknown[] = []
    const said: { id: string; text: string }[] = []
    vi.spyOn(api, 'sideTalkNew').mockImplementation(async (b) => { created.push(b); return { id: 'srv-1' } })
    vi.spyOn(api, 'sideTalkSay').mockImplementation(async (id, text) => { said.push({ id, text }); return { ok: true } })
    setTalkOwner('S1')
    const temp = startTalk({ quote: 'the  migration\n runs twice', where: 'web/app.ts:3', explain: 'Explain this to me.' })
    const [d] = mergeTalks([])
    expect(d).toMatchObject({ id: temp, session: 'S1', quote: 'the migration runs twice', working: true })
    expect(d.turns.map((t) => t.text)).toEqual(['Explain this to me.'])
    await vi.waitFor(() => expect(said).toEqual([{ id: 'srv-1', text: 'Explain this to me.' }]))
    expect(created).toEqual([{ session: 'S1', quote: 'the migration runs twice', where: 'web/app.ts:3', explain: true }])
    // The server has not shown the message back yet: the talk never blinks empty, it is still being answered.
    const [e] = mergeTalks([])
    expect(e).toMatchObject({ id: 'srv-1', working: true })
    expect(e.turns.map((t) => t.text)).toEqual(['Explain this to me.'])
    // Back from the server: once, not twice.
    const [f] = mergeTalks([{ id: 'srv-1', session: 'S1', at: 1, open: true, quote: 'the migration runs twice', turns: [{ who: 'you', text: 'Explain this to me.', at: Date.now() }], working: true }])
    expect(f.turns).toHaveLength(1)
    setTalkOwner(null)
    vi.restoreAllMocks()
  })
})

it('replaces one wait explanation across snapshots and distinguishes repeated text by key', () => {
  const row: SideTalkView = { id:'a', at:1, open:true, turns:[{ who:'you', key:'one', text:'Same words', at:1 }],
    wait:{ reason:'waiting', causes:[{tool:'claude',reason:'weekly',resetAt:Date.UTC(2032, 1, 15, 15)}, {tool:'codex',reason:'disconnected'}] } }
  const [a] = mergeTalks([row],{ ...none, pending:{a:[{who:'you',key:'one',text:'Same words',at:10},
    {who:'you',key:'two',text:'Same words',at:11}]} })
  expect(a.turns.map(t => t.key)).toEqual(['one', 'two'])
  expect(TM.fr.sideWait(a.wait!)).toMatch(/hebdomadaire de Claude.+prévu.+Codex est déconnecté/)
  const [b] = mergeTalks([{ ...row, wait:{reason:'consent',causes:[]} }],none)
  expect(TM.fr.sideWait(b.wait!)).not.toContain('prévu')
  expect(mergeTalks([{...row,wait:undefined}],none)[0].wait).toBeUndefined()
})
