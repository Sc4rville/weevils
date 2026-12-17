import { describe, expect, it } from 'vitest'
import type { Message } from '../../shared/api.ts'
import { replyToSuggestFor, sentKind } from './suggest.ts'

const m = (id: string, role: Message['role'], text = 'words', extra: Partial<Message> = {}): Message => ({ id, role, text, at: 0, ...extra })

describe('replyToSuggestFor', () => {
  it('is weevboss’s reply when it is the last word', () => {
    expect(replyToSuggestFor([m('u1', 'user'), m('a1', 'assistant'), m('e', 'event')])).toBe('a1')
  })
  it('none when the person spoke last, or the last reply is a notice, stopped or empty', () => {
    expect(replyToSuggestFor([m('a1', 'assistant'), m('u1', 'user')])).toBeNull()
    expect(replyToSuggestFor([m('a1', 'assistant', 'x', { notice: {} })])).toBeNull()
    expect(replyToSuggestFor([m('a1', 'assistant', 'x', { stopped: true })])).toBeNull()
    expect(replyToSuggestFor([m('a1', 'assistant', '  ')])).toBeNull()
    expect(replyToSuggestFor(null)).toBeNull()
  })
})

describe('sentKind', () => {
  it('tells a suggestion sent as is, reworded, or the person’s own words', () => {
    expect(sentKind('Show me the interface', ' Show me the interface ')).toBe('sent')
    expect(sentKind('Show me the interface', 'Show me the interface on a phone')).toBe('reworded')
    expect(sentKind(null, 'something else')).toBe('free')
  })
})
