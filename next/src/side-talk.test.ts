import { describe, expect, it } from 'vitest'
import TM from '../../src/i18n/thread.ts'
import { contextOf, handOffText, talkTitle, type Talk } from './side-talk.tsx'

const t = TM.en
const talk = (o: Partial<Talk>): Talk => ({ id: 'x', turns: [], at: 1, open: true, ...o })

describe('side talks', () => {
  it('are named by their quote, else their first message, a few words', () => {
    expect(talkTitle(talk({ quote: 'one two three four five six' }), 'side talk')).toBe('one two three four five…')
    expect(talkTitle(talk({ turns: [{ who: 'you', text: 'hello there', at: 1 }] }), 'side talk')).toBe('hello there')
    expect(talkTitle(talk({}), 'side talk')).toBe('side talk')
  })
  it('hand weevboss one message: what it was about, the talk without its notes, then what you typed', () => {
    const x = talk({ quote: 'the selected words', turns: [{ who: 'you', text: 'why?', at: 1 }, { who: 'boss', text: 'because.', at: 2 }, { who: 'boss', text: 'sent', at: 3, kind: 'forwarded' }] })
    expect(handOffText(x, ' do it ', t)).toBe('Side talk, about "the selected words":\nyou: why?\nweevboss: because.\n\ndo it')
    expect(handOffText(talk({}), '', t)).toBe('Side talk:')
  })
  it('give the quick model the talk and the latest of the thread', () => {
    const c = contextOf(talk({ turns: [{ who: 'you', text: 'a', at: 1 }] }), [{ id: 'm', role: 'assistant', text: 'hi', at: 1 }], t)
    expect(c).toContain('you: a')
    expect(c).toContain('weevboss: hi')
  })
})
