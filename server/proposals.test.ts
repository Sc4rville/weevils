// Proposal pages (server/proposals.ts): published from a JSON, read with each item's real state, a choice sent back
// where it was asked through the ledger, an item explained in a side talk of its own.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Session } from '../shared/api.ts'
import { pageOfHash } from '../shared/pages.ts'
import { itemState, readProposal, ProposalInvalid } from '../shared/proposal.ts'
import { Ledger, type LedgerHost } from './boss-ledger.ts'
import { PageRefused, Pages } from './pages.ts'
import { proposalLine, Proposals, type ProposalsDeps } from './proposals.ts'
import { withLang } from './i18n.ts'

const T0 = Date.parse('2026-12-02T18:00:00Z')
const session = (id: string, o: Partial<Session> = {}): Session => ({
  id, projectId: 'weevils', repo: 'weevils', machineId: 'vps', tool: 'claude', title: 'Anti-fragile pitch', status: 'idle', cwd: '/x', openedAt: T0, lastActivityAt: T0,
  workStartedAt: null, origin: 'weevils', controllable: true, live: true, hasScreen: true, subagents: [], background: 0, messageCount: 3, queued: 0, ...o,
}) as Session

const PITCH = {
  title: 'Anti-fragile weevils',
  why: '1 in 5 of your requests is a bug or a re-ask. Tick what to build.',
  items: [
    { id: 'green-main', title: 'Make the test check pass again', what: 'A failing check reaches weevboss within minutes.', cost: 'an hour' },
    { id: 'watchman', title: '**The watchman**: the server checks its own truths', what: 'Empty conversations get caught before you see them.', details: 'Every minute the server checks simple truths.\n\nKnown cases fix themselves.' },
    { title: 'Your design rules become automatic checks', what: 'Rules you gave once stay true.' },
  ],
}

let tmp: string
let pages: Pages
let ledger: Ledger
let sessions: Session[]
let now: number
let sent: { to: string; text: string; brief?: string }[]
let talks: { id: string; session?: string; quote: string; where: string; page: string; said: string[]; open: boolean }[]
let fail: Error | null
let pinned: string[]
let announced: string[]
let proposals: Proposals

function make(over: Partial<ProposalsDeps> = {}) {
  return new Proposals({
    pages,
    sessions: () => sessions,
    resolve: (id) => id,
    ledger: () => ledger,
    toSession: async (id, text) => { if (fail) throw fail; sent.push({ to: id, text }) },
    toBoss: async (text, brief) => { if (fail) throw fail; sent.push({ to: 'boss', text, brief }) },
    talk: async (o) => {
      const id = `t${talks.length + 1}`
      talks.push({ id, ...o, said: [], open: true })
      return id
    },
    say: async (id, text) => {
      const t = talks.find((x) => x.id === id && x.open)
      if (!t) return false
      t.said.push(text)
      return true
    },
    alive: (id) => !!talks.find((x) => x.id === id && x.open),
    pin: (slug) => void pinned.push(slug),
    announce: (v) => void announced.push(v.slug),
    changed: () => undefined,
    now: () => now,
    ...over,
  })
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-proposals-'))
  pages = new Pages({ dataDir: path.join(tmp, 'data'), secret: 'secret', roots: [path.join(tmp, 'projects')] })
  now = T0
  sessions = [session('65ce14ea-1111-2222-3333-444455556666')]
  const host: LedgerHost = {
    sessions: () => sessions,
    detail: async () => undefined,
    turnRunning: () => false,
    journal: () => [],
    lang: () => 'en',
    user: () => 'Alex',
  }
  ledger = new Ledger({ dir: path.join(tmp, 'boss'), host, model: async () => '{}', now: () => now })
  sent = []
  talks = []
  fail = null
  pinned = []
  announced = []
  proposals = make()
})
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

const en = <T,>(f: () => T) => withLang('en', f)
const publish = (raw: unknown = PITCH, caller = '65ce14ea-1111-2222-3333-444455556666') => en(() => proposals.publish(raw, { caller, from: 'claude' }))

describe('the format', () => {
  it('reads plain lines, derives the ids it was not given, and names the first wrong field', () => {
    const p = readProposal(PITCH)
    expect(p.items.map((i) => i.id)).toEqual(['green-main', 'watchman', 'your-design-rules-become-automatic-checks'])
    expect(p.items[1].title).toBe('The watchman: the server checks its own truths')
    expect(p.items[1].details).toContain('\n\nKnown cases')
    expect(() => readProposal({ ...PITCH, why: '' })).toThrow(ProposalInvalid)
    expect(() => readProposal({ ...PITCH, items: [{ title: 'x' }] })).toThrow(/items\[0\]\.what/)
    expect(() => readProposal({ ...PITCH, items: [{ id: 'Bad Id', title: 'x', what: 'y' }] })).toThrow(/items\[0\]\.id/)
    // Two items with the same title still get two ids.
    const twice = readProposal({ title: 't', why: 'w', items: [{ title: 'Same', what: 'a' }, { title: 'Same', what: 'b' }] })
    expect(twice.items.map((i) => i.id)).toEqual(['same', 'same-2'])
  })
})

describe('publishing', () => {
  it('is a page of the registry at /p/proposal/<slug>, pinned in the band, announced once, its source the caller', () => {
    const v = publish()
    expect(v.path).toBe('/p/proposal/anti-fragile-weevils')
    expect(pages.list().map((p) => [p.kind, p.path])).toEqual([['proposal', '/p/proposal/anti-fragile-weevils']])
    expect(pinned).toEqual(['anti-fragile-weevils'])
    expect(announced).toEqual(['anti-fragile-weevils'])
    expect(v.from).toEqual({ label: 'Anti-fragile pitch', session: '65ce14ea-1111-2222-3333-444455556666', live: true })
    expect(v.items.map((i) => i.state)).toEqual(['proposed', 'proposed', 'proposed'])
    expect(v.sent).toBeUndefined()
    // Its address opens the app, on it.
    expect(pageOfHash(`#p=${v.path}`)).toEqual({ kind: 'proposal', slug: 'anti-fragile-weevils', path: v.path })
  })

  it('refuses a session named in the file that is not one, and a JSON that is not a proposal, saying the format', () => {
    expect(() => publish({ ...PITCH, session: 'deadbeef-0000' })).toThrow(PageRefused)
    expect(() => publish({ title: 'x' })).toThrow(/"why":"one line/)
  })

  it('is never served as a file by its key: the app draws it', async () => {
    const v = publish()
    const p = pages.get(v.slug)!
    expect(p.build).toEqual({ type: 'data' })
    let status = 0
    pages.serve({ method: 'GET', headers: {} } as any, { writeHead: (s: number) => { status = s }, end: () => undefined } as any, pages.key(v.slug), v.slug, '/')
    expect(status).toBe(404)
  })

  it('published again under the same title: new words, what was chosen stays (even an item the new words left out)', async () => {
    publish()
    await en(() => proposals.send('anti-fragile-weevils', ['green-main']))
    const again = publish({ ...PITCH, why: 'New why.', items: [{ id: 'watchman', title: 'The watchman', what: 'New what.' }] })
    expect(again.why).toBe('New why.')
    expect(again.items.map((i) => [i.id, i.state])).toEqual([['watchman', 'declined'], ['green-main', 'review']])
  })
})

describe('sending the choice', () => {
  it('goes into the session that published it, as one structured message, one ledger request per item linked to it', async () => {
    publish()
    const v = await en(() => proposals.send('anti-fragile-weevils', ['green-main', 'watchman']))
    expect(sent).toHaveLength(1)
    expect(sent[0].to).toBe('65ce14ea-1111-2222-3333-444455556666')
    expect(sent[0].text).toContain('I ticked these 2 to build:\n1. Make the test check pass again (green-main · r1)\n2. The watchman: the server checks its own truths (watchman · r2)')
    expect(sent[0].text).toContain('Not now: Your design rules become automatic checks.')
    expect(sent[0].text).toContain('weevils page proposal anti-fragile-weevils')
    const asks = ledger.asks('all')
    expect(asks.map((a) => [a.id, a.status, a.from, a.src, a.dispatches.map((d) => d.session)])).toEqual([
      ['r1', 'dispatched', 'user', 'page:anti-fragile-weevils', ['65ce14ea-1111-2222-3333-444455556666']],
      ['r2', 'dispatched', 'user', 'page:anti-fragile-weevils', ['65ce14ea-1111-2222-3333-444455556666']],
    ])
    // Handed to an idle session: sent, no result yet; the one left unticked: not now.
    expect(v.items.map((i) => [i.id, i.state, i.ask])).toEqual([['green-main', 'review', 'r1'], ['watchman', 'review', 'r2'], ['your-design-rules-become-automatic-checks', 'declined', undefined]])
    expect(v.sent).toEqual({ at: T0, count: 2, to: 'session' })
  })

  it('goes to weevboss when that session is gone, its requests already recorded and named in what weevboss alone reads', async () => {
    publish()
    sessions = []
    const v = await en(() => proposals.send('anti-fragile-weevils', ['watchman']))
    expect(sent[0].to).toBe('boss')
    expect(sent[0].text).toBe('On the page [Anti-fragile weevils](/p/proposal/anti-fragile-weevils), build the one I ticked:\n- The watchman: the server checks its own truths')
    expect(sent[0].brief).toContain('already in your ledger (r1): do not record them again')
    expect(sent[0].brief).toContain('weevils ask link <request> <session>')
    expect(ledger.ask('r1')?.status).toBe('open')
    expect(v.items.find((i) => i.id === 'watchman')?.state).toBe('chosen')
    expect(v.sent?.to).toBe('boss')
    expect(v.from.live).toBe(false)
  })

  it('refuses nothing ticked, an unknown item, and an item already chosen', async () => {
    publish()
    await expect(en(() => proposals.send('anti-fragile-weevils', []))).rejects.toThrow('nothing ticked')
    await expect(en(() => proposals.send('anti-fragile-weevils', ['nope']))).rejects.toThrow('no longer on the page')
    await en(() => proposals.send('anti-fragile-weevils', ['green-main']))
    await expect(en(() => proposals.send('anti-fragile-weevils', ['green-main']))).rejects.toThrow('nothing ticked')
    // An item set aside can be chosen later.
    const v = await en(() => proposals.send('anti-fragile-weevils', ['watchman']))
    expect(v.items.find((i) => i.id === 'watchman')?.state).toBe('review')
    expect(sent[1].text).not.toContain('Not now')
  })

  it('not delivered: nothing recorded, its requests dropped, the items still to choose', async () => {
    publish()
    fail = new Error('the session refused')
    await expect(en(() => proposals.send('anti-fragile-weevils', ['green-main']))).rejects.toThrow('the session refused')
    expect(ledger.ask('r1')?.status).toBe('dropped')
    const v = proposals.view('anti-fragile-weevils')!
    expect(v.items.map((i) => i.state)).toEqual(['proposed', 'proposed', 'proposed'])
    expect(v.sent).toBeUndefined()
  })
})

describe('where each item stands', () => {
  it('follows the ledger and the sessions: building while the session works, done and verified by a landed commit, not now when dropped', async () => {
    publish()
    await en(() => proposals.send('anti-fragile-weevils', ['green-main', 'watchman']))
    sessions = [session('65ce14ea-1111-2222-3333-444455556666', { status: 'working' })]
    let v = proposals.view('anti-fragile-weevils')!
    expect(v.items[0]).toMatchObject({ state: 'building', live: true, session: '65ce14ea-1111-2222-3333-444455556666', note: 'Anti-fragile pitch' })
    // The session stopped; the ledger closes r1 on a commit that shows it (what closeLoop records), r2 is dropped.
    sessions = [session('65ce14ea-1111-2222-3333-444455556666', { status: 'idle' })]
    const a = ledger.ask('r1')!
    a.dispatches[0].evidence = 'a1b2c3d4'
    a.dispatches[0].report = 'The check passes again and a red one reaches weevboss.'
    ledger.setStatus('r1', 'done', 'auto', 'a1b2c3d4 · The check passes again and a red one reaches weevboss.')
    ledger.setStatus('r2', 'dropped', 'user', 'not now after all')
    v = proposals.view('anti-fragile-weevils')!
    expect(v.items[0]).toMatchObject({ state: 'done', commit: 'a1b2c3d', note: 'The check passes again and a red one reaches weevboss.' })
    expect(v.items[1]).toMatchObject({ state: 'declined', note: 'not now after all' })
    expect(proposalLine(v)).toBe('« Anti-fragile weevils » /p/proposal/anti-fragile-weevils · 1 done, 2 declined')
  })

  it('says when the session that has it waits on the person, or is stuck', () => {
    const facts = { id: 's', title: 'S', status: 'idle' }
    const st = (outcome: 'question' | 'failed') => itemState({ chosen: { at: 1, ask: 'r1' } }, { status: 'dispatched', dispatches: [{ session: 's', at: 2, outcome, report: 'Which domain?' }] }, () => facts)
    expect(st('question')).toMatchObject({ state: 'review', attention: 'question', note: 'Which domain?' })
    expect(st('failed')).toEqual({ state: 'review', at: 2, session: 's' })
    expect(itemState({ chosen: { at: 1 } }, undefined, () => undefined)).toMatchObject({ state: 'chosen' })
  })

  it('lists the pages nobody answered yet (one line each in weevboss thread), not once a choice went', async () => {
    publish()
    expect(proposals.unanswered().map((p) => p.slug)).toEqual(['anti-fragile-weevils'])
    await en(() => proposals.send('anti-fragile-weevils', ['green-main']))
    expect(proposals.unanswered()).toEqual([])
  })
})

describe('explaining an item', () => {
  it('opens a side talk of that item beside the session that wrote the page, the page around it in its first message', async () => {
    publish()
    const r = await en(() => proposals.explain('anti-fragile-weevils', 'green-main', ''))
    expect(r.talk).toBe('t1')
    expect(talks[0]).toMatchObject({ session: '65ce14ea-1111-2222-3333-444455556666', page: 'anti-fragile-weevils/green-main', where: 'the page "Anti-fragile weevils"' })
    expect(talks[0].said[0]).toContain('Explain this option of the page "Anti-fragile weevils" (1 in 5 of your requests')
    expect(talks[0].said[0]).toContain('"Make the test check pass again": A failing check reaches weevboss within minutes. (an hour)')
    expect(talks[0].said[0]).toContain("The page's other options: The watchman")
    expect(proposals.view('anti-fragile-weevils')!.items[0].talk).toBe('t1')
    // Explain again: the same talk; a follow-up goes into it.
    expect((await en(() => proposals.explain('anti-fragile-weevils', 'green-main', ''))).talk).toBe('t1')
    await en(() => proposals.explain('anti-fragile-weevils', 'green-main', 'Why an hour?'))
    expect(talks).toHaveLength(1)
    expect(talks[0].said[1]).toBe('Why an hour?')
  })

  it('beside weevboss when the session is gone; a follow-up that opens it keeps the person’s own words for the page', async () => {
    publish()
    sessions = []
    await en(() => proposals.explain('anti-fragile-weevils', 'watchman', 'Does it cost money?'))
    expect(talks[0].session).toBeUndefined()
    expect(talks[0].said[0]).toContain('What the page says about it:\nEvery minute the server checks simple truths.')
    expect(talks[0].said[0]).toMatch(/And my question:\nDoes it cost money\?$/)
    expect(proposals.view('anti-fragile-weevils')!.items[1]).toMatchObject({ talk: 't1', talkWords: 'Does it cost money?' })
  })

  it('a fork that cannot start falls back to weevboss; a closed talk is opened again', async () => {
    publish()
    let n = 0
    proposals = make({
      talk: async (o) => {
        if (o.session && n++ === 0) throw new Error('machine away')
        const id = `t${talks.length + 1}`
        talks.push({ id, ...o, said: [], open: true })
        return id
      },
    })
    await en(() => proposals.explain('anti-fragile-weevils', 'green-main', ''))
    expect(talks[0].session).toBeUndefined()
    talks[0].open = false
    await en(() => proposals.explain('anti-fragile-weevils', 'green-main', 'Still there?'))
    expect(talks).toHaveLength(2)
    expect(proposals.view('anti-fragile-weevils')!.items[0].talk).toBe('t2')
  })
})


describe('never a gate (17 Dec 2026, « faut pas que ce soit bloquant »)', () => {
  it('always has a recommended option: the one marked, else the first', () => {
    expect(readProposal(PITCH).items.map((i) => !!i.recommended)).toEqual([true, false, false])
    const marked = { ...PITCH, items: PITCH.items.map((i, n) => (n === 2 ? { ...i, recommended: true } : i)) }
    expect(readProposal(marked).items.map((i) => !!i.recommended)).toEqual([false, false, true])
  })
})

it('projects only the current attempt and never certifies a retry with a previous commit', () => {
  const d = { session: 's', at: 10, outcome: 'failed' as const, report: 'Exports are unavailable.', followUp: 'impact' as const }
  const state = (a: Parameters<typeof itemState>[1], status = 'idle') =>
    itemState({ chosen: { at: 1 } }, a, id => ({ id, title: 'Exports', status }))
  const a = { status: 'dispatched' as const, dispatches: [d] }
  expect(state(a)).toMatchObject({ state: 'review', attention: 'failed', note: d.report })
  expect(state(a, 'working')).toEqual({ state: 'building', live: true, session: 's', at: 10 })
  expect(state({ ...a, status: 'done' })).toMatchObject({ state: 'closed' })
  const retry = { ...a, note: d.report, dispatches: [{ ...d, evidence: 'deadbeef' }, { session: 'new', at: 20 }] }
  expect(state(retry)).toEqual({ state: 'review', at: 20, session: 'new' })
  expect(state({ ...retry, status: 'done', dispatches: [...retry.dispatches, { at: 21, session: 'new', outcome: 'done', report: 'Export restored.' }] }))
    .toEqual({ state: 'done', session: 'new', at: 21, note: 'Export restored.' })
  expect(state({ ...a, dispatches: [{ ...d, delivery: 'partial', report: 'PDF works. CSV is missing.' }] })).toMatchObject({ state: 'partial', note: 'PDF works. CSV is missing.' })
})

it('does not borrow a newer brief’s activity or decision for an old proposal', async () => {
  publish()
  await en(() => proposals.send('anti-fragile-weevils', ['green-main']))
  const id = ledger.ask('r1')!.dispatches[0].session
  now += 3600_000
  const another = ledger.add('A different request')
  ledger.link(another.id, id)
  for (const status of ['working', 'needs_user'] as const) {
    sessions = [session(id, { status })]
    const first = proposals.view('anti-fragile-weevils')!.items[0]
    expect(first.state).toBe('review')
    expect(first.live).toBeUndefined()
    expect(first.attention).toBeUndefined()
  }
})
