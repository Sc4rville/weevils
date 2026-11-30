import { describe, expect, it } from 'vitest'
import type { Ask } from './ledger.ts'
import { REACTIONS as R, askReaction, reactionGroups } from './reactions.ts'

const ask = (id: string, o: Partial<Ask>): Ask => ({ id, text: 't', quote: 'q', src: 'u1', from: 'user', at: Number(id.slice(1)), kind: 'task', status: 'open', dispatches: [], progressAt: 1, ...o })
const to = (session: string) => ({ status: 'dispatched' as const, dispatches: [{ session, at: 1 }] })
const st = (m: Record<string, string>) => (id: string) => m[id] as never

describe('reaction groups: one emoji per thing being done', () => {
  it('one per session, in the order asked; a question answered in the thread is its own', () => {
    const g = reactionGroups([ask('r3', to('b')), ask('r1', to('a')), ask('r2', { status: 'done', kind: 'question' })], st({ a: 'working', b: 'needs_user' }))
    expect(g.map((x) => [x.session, x.reaction])).toEqual([['a', R.working], [undefined, R.answered], ['b', R.waiting]])
  })
  it('asks to one session are one emoji; dropped ones aside, all dropped is one', () => {
    expect(reactionGroups([ask('r1', to('a')), ask('r2', to('a'))], st({ a: 'idle' }))).toHaveLength(1)
    expect(reactionGroups([ask('r1', to('a')), ask('r2', { ...to('b'), status: 'dropped' })], st({})).map((x) => x.session)).toEqual(['a'])
    expect(reactionGroups([ask('r1', { status: 'dropped' }), ask('r2', { status: 'dropped' })], st({})).map((x) => x.reaction)).toEqual([R.ignored])
    expect(reactionGroups([], st({}))).toEqual([])
  })
  it('three at most: the last one holds the rest, with the step they all reached', () => {
    const asks = ['a', 'b', 'c', 'd'].map((s, i) => ask(`r${i + 1}`, to(s)))
    const g = reactionGroups(asks, st({ a: 'working', b: 'working', c: 'working', d: 'idle' }))
    expect(g).toHaveLength(3)
    expect(g[2].asks.map((a) => a.id)).toEqual(['r3', 'r4'])
    expect(g[2].reaction).toBe(R.sent)
    expect(g[2].session).toBeUndefined()
  })
})

describe('a request follows its session live', () => {
  const sent = { status: 'dispatched' as const, kind: 'task' as const }
  it('« sent » only until the session touches it; worked on and stopped is finished, until weevboss checks it', () => {
    expect(askReaction({ ...sent, dispatches: [{ session: 'a', at: 1_000 }] }, st({ a: 'idle' }), () => 5_000)).toBe(R.sent)
    expect(askReaction({ ...sent, dispatches: [{ session: 'a', at: 1_000 }] }, st({ a: 'idle' }), () => 60_000)).toBe(R.finished)
    expect(askReaction({ ...sent, dispatches: [{ session: 'a', at: 1_000, report: 'did it', reportAt: 2_000 }] }, st({ a: 'done' }))).toBe(R.finished)
    expect(askReaction({ ...sent, dispatches: [{ session: 'a', at: 1_000, report: 'did it' }] }, st({ a: 'working' }))).toBe(R.working)
    expect(askReaction({ ...sent, status: 'done', dispatches: [{ session: 'a', at: 1_000 }] }, st({ a: 'idle' }))).toBe(R.done)
  })
})
