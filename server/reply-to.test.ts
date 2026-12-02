import { describe, expect, it } from 'vitest'
import type { Message } from '../shared/api.ts'
import type { Ask } from '../shared/ledger.ts'
import type { WakeEvent } from './boss-wakeups.ts'
import { answersInTranscript, eventsAnswer, excerpt, withReplyTo } from './reply-to.ts'

const ask = (o: Partial<Ask>): Ask => ({ id: 'r1', text: 'the request', quote: 'fix the header', src: 'u1', from: 'user', at: 1, kind: 'task', status: 'dispatched', dispatches: [], progressAt: 1, ...o })
const ev = (o: Partial<WakeEvent>): WakeEvent => ({ key: 'k', kind: 'completion', at: 1, summary: 's', ...o })
const user = (id: string, text = 'x', at = 1): Message => ({ id, role: 'user', text, at })
const reply = (id: string, at = 2): Message => ({ id, role: 'assistant', text: 'y', at })

describe('which message a reply answers', () => {
  it('a turn: every reply answers the message of yours before it in the same transcript', () => {
    const a = answersInTranscript([user('u1', 'first'), reply('a1'), reply('a2')])
    expect(a.get('a1')).toEqual({ src: 'u1', text: 'first' })
    expect(a.get('a2')).toEqual({ src: 'u1', text: 'first' })
    // The former single conversation: each reply, the latest message before it.
    const b = answersInTranscript([user('u1'), reply('a1'), user('u2', 'second'), reply('a2')])
    expect(b.get('a1')?.src).toBe('u1')
    expect(b.get('a2')?.src).toBe('u2')
  })

  it('a follow-up turn (no message of yours) answers what its events are about; nothing known, no link', () => {
    const before = { src: 'u9', text: 'make the avatar' }
    expect(answersInTranscript([reply('a1')], before).get('a1')).toEqual(before)
    expect(answersInTranscript([reply('a1')]).size).toBe(0)
  })

  it('events: a request by id, a session by the request last sent to it', () => {
    const asks = [
      ask({ id: 'r1', src: 'u1', quote: 'old ask', dispatches: [{ session: 's1', at: 10 }] }),
      ask({ id: 'r2', src: 'u2', quote: 'newer ask', dispatches: [{ session: 's1', at: 20 }] }),
      ask({ id: 'r3', src: 'u3', quote: 'third' }),
    ]
    expect(eventsAnswer([ev({ session: 's1' })], asks)).toEqual({ src: 'u2', text: 'newer ask' })
    expect(eventsAnswer([ev({ kind: 'stale', request: 'r3' })], asks)).toEqual({ src: 'u3', text: 'third' })
    // Two events about the same message: that one.
    expect(eventsAnswer([ev({ session: 's1' }), ev({ kind: 'question', session: 's1' })], asks)?.src).toBe('u2')
  })

  it('events: about different messages, about no request, or from an agent: no link, never a guess', () => {
    const asks = [ask({ id: 'r1', src: 'u1', dispatches: [{ session: 's1', at: 1 }] }), ask({ id: 'r2', src: 'u2', dispatches: [{ session: 's2', at: 1 }] }), ask({ id: 'r4', src: 'x', from: 'night-lens', dispatches: [{ session: 's4', at: 1 }] })]
    expect(eventsAnswer([ev({ session: 's1' }), ev({ session: 's2' })], asks)).toBeUndefined()
    expect(eventsAnswer([ev({ session: 's1' }), ev({ kind: 'selfcheck' })], asks)).toBeUndefined()
    expect(eventsAnswer([ev({ session: 's3' })], asks)).toBeUndefined()
    expect(eventsAnswer([ev({ session: 's4' })], asks)).toBeUndefined()
    expect(eventsAnswer([], asks)).toBeUndefined()
  })

  it('the thread: a reply carries the id; the words only when the message is out of the list', () => {
    const msgs = [user('u2'), reply('a1'), reply('a2'), user('u3')]
    const out = withReplyTo(msgs, new Map([['a1', { src: 'u2', text: 'x' }], ['a2', { src: 'u1', text: 'an older message (photo: /home/x/a.jpg) ⟦weevils — ctx⟧' }], ['u3', { src: 'u2', text: 'x' }]]))
    expect(out[1].replyTo).toEqual({ id: 'u2' })
    expect(out[2].replyTo).toEqual({ id: 'u1', text: 'an older message' })
    // Only replies carry one.
    expect(out[3].replyTo).toBeUndefined()
    expect(out[0]).toBe(msgs[0])
  })

  it('a message cut in parts is found by its part', () => {
    const out = withReplyTo([user('u1-t'), reply('a1')], new Map([['a1', { src: 'u1', text: 'x' }]]))
    expect(out[1].replyTo).toEqual({ id: 'u1-t' })
  })

  it('an excerpt is one line, clipped', () => {
    expect(excerpt('a\n\n  b')).toBe('a b')
    expect(excerpt('x'.repeat(200), 20)).toBe(`${'x'.repeat(19)}…`)
  })
})
