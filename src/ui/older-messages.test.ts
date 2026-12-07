// Scrolling back (older-messages.ts): the older pages join the window the server sends without a gap or a twin.
import { describe, expect, it } from 'vitest'
import type { Message } from '../../shared/api.ts'
import { joinOlder, slidOut } from './older-messages'
import { olderStream } from './foryou-older'
import type { ForYouItem } from '../../shared/foryou.ts'

const m = (id: string, at: number): Message => ({ id, role: 'assistant', text: id, at })

describe('older pages of a thread', () => {
  it('join in front of the window, never twice', () => {
    expect(joinOlder([m('a', 1), m('b', 2)], [m('b', 2), m('c', 3)]).map((x) => x.id)).toEqual(['a', 'b', 'c'])
    const cur = [m('c', 3)]
    expect(joinOlder([], cur)).toBe(cur)
  })
  it('keep what slid out of the window as new messages came, and start again after a long absence', () => {
    const extra = [m('a', 1)]
    expect(slidOut(extra, [m('b', 2), m('c', 3)], [m('c', 3), m('d', 4)])).toEqual({ extra: [m('a', 1), m('b', 2)], reset: false })
    expect(slidOut(extra, [m('b', 2)], [m('x', 9)])).toEqual({ extra: [], reset: true })
    expect(slidOut([], [m('b', 2)], [m('x', 9)]).extra).toEqual([])
  })
})

describe('older posts of For you', () => {
  const NOW = 100 * 86_400_000
  const post = (id: string, days: number, text = `A result worth reading number ${id}.`): ForYouItem => ({ id, kind: 'boss', tone: 'neutral', at: NOW - days * 86_400_000, who: 'weevils', text })
  it('come after the stream, newest first, with the posts too old for it, never one already above', () => {
    const shown = [post('s1', 0.1)]
    const feed = [...shown, post('f-old', 6)]
    const out = olderStream(feed, [post('o1', 8), post('s1', 0.1), post('o0', 5)], shown, NOW)
    expect(out.map((i) => i.id)).toEqual(['o0', 'f-old', 'o1'])
  })
})
