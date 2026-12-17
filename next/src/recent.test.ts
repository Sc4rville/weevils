import { beforeEach, describe, expect, it } from 'vitest'
import type { Session } from '../../shared/api.ts'
import { lastOpened, noteOpened, recentIds, recentRest } from './recent.ts'

const s = (id: string, archived = false) => ({ id, archived }) as unknown as Session

describe('the conversation opened last', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    globalThis.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    } as Storage
  })

  it('is none before anything was opened', () => {
    expect(lastOpened({ sessions: [s('a')] })).toBeUndefined()
  })

  it('is the newest opened, once each', () => {
    noteOpened('a'); noteOpened('b'); noteOpened('a')
    expect(recentIds()).toEqual(['a', 'b'])
    expect(lastOpened({ sessions: [s('a'), s('b')] })?.id).toBe('a')
  })

  it('skips what was archived or is gone, falling back to the one opened before', () => {
    noteOpened('a'); noteOpened('b'); noteOpened('c')
    expect(lastOpened({ sessions: [s('a'), s('b', true)] })?.id).toBe('a')
    expect(lastOpened({ sessions: [] })).toBeUndefined()
  })

  it('keeps only a few', () => {
    for (const id of 'abcdefghij') noteOpened(id)
    expect(recentIds()).toHaveLength(6)
    expect(recentIds()[0]).toBe('j')
  })

  it('survives a broken store', () => {
    localStorage.setItem('weevils-next-recent', '{oops')
    expect(recentIds()).toEqual([])
    noteOpened('a')
    expect(recentIds()).toEqual(['a'])
  })
})

describe('the other conversations under the strip', () => {
  const S = (id: string, o: Partial<Session> = {}) => ({ id, status: 'done', lastActivityAt: 0, ...o }) as Session
  it('what works first, then what was opened last, then the rest by its last move; never the strip\'s own, nothing archived', () => {
    const sessions = [S('a', { lastActivityAt: 5 }), S('b', { status: 'working' }), S('c', { lastActivityAt: 9 }), S('d', { archived: true } as Partial<Session>), S('e', { lastActivityAt: 1 }), S('top')]
    expect(recentRest({ sessions }, 'top', ['e', 'top']).map((s) => s.id)).toEqual(['b', 'e', 'c', 'a'])
  })
})

it('lists every other conversation, never a dozen at most', () => {
  const sessions = Array.from({ length: 40 }, (_, i) => ({ id: `s${i}`, status: 'done', lastActivityAt: i }) as Session)
  expect(recentRest({ sessions }, 's0', [])).toHaveLength(39)
})
