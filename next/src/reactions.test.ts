import { describe, expect, it } from 'vitest'
import type { Message, Snapshot } from '../../shared/api.ts'
import type { LedgerView } from '../../shared/ledger.ts'
import { marksOf, stepsOf } from './reactions.tsx'
import PM from '../../src/i18n/plain-steps.ts'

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
  it('follows the session live: one that worked on it and stopped is finished, never « sent »', () => {
    const live = { sessions: [{ id: 'b', status: 'idle', lastActivityAt: 90_000 }] } as unknown as Snapshot
    const m = marksOf([msg('m1', '📤')], [ask('r1', 'm1', to('b'))], live)
    expect(m.get('m1')!.emoji).toBe('☑️')
    expect(m.get('m1')!.groups[0]?.reaction).toBe('☑️')
    // An agent's own emoji is left alone.
    expect(marksOf([msg('m1', '🎉')], [ask('r1', 'm1', to('b'))], live).get('m1')!.emoji).toBe('🎉')
  })
})

describe('one state per card', () => {
  it('a request closed while its session still works on it shows as being worked on; once it stops, or moves on, ✅', () => {
    const done = { status: 'done' as const, dispatches: [{ session: 'a', at: 10 }] }
    const working = { sessions: [{ id: 'a', status: 'working' }] } as unknown as Snapshot
    expect(marksOf([msg('m1', '✅')], [ask('r1', 'm1', done)], working).get('m1')!.emoji).toBe('🛠️')
    expect(marksOf([msg('m1', '✅')], [ask('r1', 'm1', done)], working).get('m1')!.groups[0]?.reaction).toBe('🛠️')
    const idle = { sessions: [{ id: 'a', status: 'idle' }] } as unknown as Snapshot
    expect(marksOf([msg('m1', '✅')], [ask('r1', 'm1', done)], idle).get('m1')!.emoji).toBe('✅')
    const next = ask('r2', 'm2', { status: 'dispatched', dispatches: [{ session: 'a', at: 20 }] })
    expect(marksOf([msg('m1', '✅')], [ask('r1', 'm1', done), next], working).get('m1')!.emoji).toBe('✅')
  })
})

describe('what a session did, as short lines', () => {
  const ev = (id: string, text: string): Message => ({ id, role: 'event', text, at: 1 })
  const say = (id: string): Message => ({ id, role: 'assistant', text: 'Now the tests.', at: 1 })
  it('one line per stretch of work, its words left out; the same line twice in a row is one', () => {
    const steps = stepsOf([ev('e1', 'Read · a.ts'), ev('e2', 'Read · b.ts'), say('s1'), ev('e3', 'Read · c.ts'), say('s2'), ev('e4', 'Bash · npm test')], PM.en)
    expect(steps).toHaveLength(2)
    expect(steps[0].acts.map((a) => a.id)).toEqual(['e1', 'e2', 'e3'])
    expect(steps.every((s) => !s.line.includes('Now the tests'))).toBe(true)
  })
})
