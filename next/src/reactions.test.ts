import { describe, expect, it } from 'vitest'
import type { Message, Snapshot } from '../../shared/api.ts'
import type { LedgerView } from '../../shared/ledger.ts'
import { marksOf } from './reactions.tsx'

type Row = LedgerView['asks'][number]
const ask = (id: string, src: string, o: Partial<Row>): Row => ({ id, text: 't', quote: 'q', src, from: 'user', at: Number(id.slice(1)), kind: 'task', status: 'open', dispatches: [], progressAt: 1, stale: false, ...o })
const to = (session: string) => ({ status: 'dispatched' as const, dispatches: [{ session, at: 1 }] })
const snap = { sessions: [{ id: 'a', status: 'working' }, { id: 'b', status: 'idle' }] } as unknown as Snapshot
const msg = (id: string, reaction?: string): Message => ({ id, role: 'user', text: 'x', at: 1, ...(reaction ? { reaction } : {}) })

describe("the thread's emojis", () => {
  const asks = [ask('r1', 'm1', to('a')), ask('r2', 'm1', to('b')), ask('r3', 'm2', to('a')), ask('r4', 'm3', to('a')), ask('r5', 'm3', to('b'))]
  it('one per session a message went to, when its reaction is the ledger’s', () => {
    const m = marksOf([msg('m1', '📤'), msg('m2', '🛠️')], asks, snap)
    expect(m.get('m1')!.groups.map((g) => [g?.session, g?.reaction])).toEqual([['a', '🛠️'], ['b', '📤']])
    expect(m.get('m2')!.groups.map((g) => g?.session)).toEqual(['a'])
  })
  it('an emoji an agent set by hand stays the only one; no ledger yet, the plain emoji', () => {
    expect(marksOf([msg('m3', '🎉')], asks, snap).get('m3')!.groups).toHaveLength(1)
    expect(marksOf([msg('m1', '👀')], null, snap).get('m1')!.groups).toEqual([null])
    expect(marksOf([msg('m9')], asks, snap).has('m9')).toBe(false)
  })
})
