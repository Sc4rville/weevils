import { describe, expect, it } from 'vitest'
import type { Message, ReplyTo } from '../../shared/api.ts'
import { draftQuote, quotedReplies } from './reply-quote.ts'

const you = (id: string, text = `words of ${id}`): Message => ({ id, role: 'user', text, at: 1 })
const boss = (id: string, replyTo?: ReplyTo): Message => ({ id, role: 'assistant', text: 'reply', at: 2, ...(replyTo ? { replyTo } : {}) })

describe('a reply quotes the message it answers only where that adds something', () => {
  it('right after the message it answers: no quote, nor on the replies after it', () => {
    const q = quotedReplies([you('u1'), boss('a1', { id: 'u1' }), boss('a2', { id: 'u1' })])
    expect(q.size).toBe(0)
  })

  it('another message of yours in between: the first reply quotes it, the next ones do not', () => {
    const q = quotedReplies([you('u1', 'fix the header (photo: /home/x/a.jpg)'), you('u2'), boss('a1', { id: 'u1' }), boss('a2', { id: 'u1' }), boss('b1', { id: 'u2' })])
    expect(q.get('a1')).toEqual({ id: 'u1', text: 'fix the header' })
    expect(q.has('a2')).toBe(false)
    // Back to the newer one: the order says it no longer, so it is quoted.
    expect(q.get('b1')).toEqual({ id: 'u2', text: 'words of u2' })
  })

  it('a follow-up much later: quoted; out of the list, by the words the server gave', () => {
    const q = quotedReplies([you('u1'), boss('a1', { id: 'u1' }), you('u2'), boss('b1', { id: 'u2' }), boss('late', { id: 'u1' }), boss('older', { id: 'u0', text: 'make the avatar' })])
    expect(q.get('late')).toEqual({ id: 'u1', text: 'words of u1' })
    expect(q.get('older')).toEqual({ text: 'make the avatar' })
    expect(q.has('b1')).toBe(false)
  })

  it('no link, no quote; your own messages never carry one', () => {
    const q = quotedReplies([you('u1'), you('u2'), boss('a1'), { ...you('u3'), replyTo: { id: 'u1' } }, boss('gone', { id: 'u0' })])
    expect(q.size).toBe(0)
  })

  it('the words being written: quoted only while messages of yours wait under the one they answer', () => {
    const msgs = [you('u1'), boss('a1', { id: 'u1' })]
    expect(draftQuote(msgs, { id: 'u1' }, 0)).toBeNull()
    expect(draftQuote(msgs, { id: 'u1' }, 2)).toEqual({ id: 'u1', text: 'words of u1' })
    expect(draftQuote(msgs, undefined, 2)).toBeNull()
  })
})
