// @vitest-environment happy-dom
// What the person really looks at in For you (foryou-looks.ts), with a faked observer and clock: time counts only
// while at least half a card is in view and the page is in front, batches go every 15 s at most, a tap says what it
// touched, the page left sends what was counted.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LookBatch, LooksAnswer } from '../../shared/foryou-looks'
import { BATCH_MS, NEW_SITTING_MS, lookMeta, tapTarget, watchLooks, type LooksEnv } from './foryou-looks'

let root: HTMLElement
let seen: ((entries: IntersectionObserverEntry[]) => void) | null
let front: boolean
let turned: () => void
let left: () => void
let answer: LooksAnswer | null
let env: LooksEnv & { post: ReturnType<typeof vi.fn<(body: string) => Promise<LooksAnswer | null>>>; beacon: ReturnType<typeof vi.fn<(body: string) => void>> }

const card = (id: string, inner = '') => `<article data-fy="${id}">${inner}</article>`
const el = (id: string) => root.querySelector(`[data-fy="${id}"]`)!
/** An observer's entry: ratio of the card in view, on an 800 px screen. */
const at = (id: string, ratio: number, height = 0) => ({ target: el(id), isIntersecting: ratio > 0, intersectionRatio: ratio, rootBounds: { height: 800 }, intersectionRect: { height } }) as unknown as IntersectionObserverEntry
const show = (...e: IntersectionObserverEntry[]) => seen!(e)
const batches = (): LookBatch[] => [...env.post.mock.calls.map((c) => c[0]), ...env.beacon.mock.calls.map((c) => c[0])].map((b) => JSON.parse(b as string))
const meta = (id: string) => ({ kind: id === 'talk' ? 'talk-news' : 'session', tone: 'result' })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  document.body.innerHTML = `<div id="page">${card('a')}${card('b', '<div class="fy-media fy-clip"><button class="fy-media-hit"><video></video></button></div><a class="living lk-web" href="https://example.com">x</a>')}${card('talk', '<button class="tk-age">age</button><div class="tk-field"><textarea></textarea></div><ul class="tk-options"><li><button>A</button></li></ul><p class="tk-acts"><button class="living lk-open">go</button></p><p>words</p>')}</div>`
  root = document.getElementById('page')!
  seen = null
  front = true
  answer = { ok: true }
  env = {
    now: () => Date.now(),
    observe: (cb) => { seen = cb; return { observe: () => undefined, disconnect: () => undefined } },
    front: () => front,
    onFront: (f) => { turned = f; return () => undefined },
    onLeave: (f) => { left = f; return () => undefined },
    phone: () => true,
    post: vi.fn(async (_body: string) => answer),
    beacon: vi.fn((_body: string) => undefined),
  }
})
afterEach(() => vi.useRealTimers())

describe('time in view', () => {
  it('counts while at least half a card is in view, sends every 15 s at most, a card\'s kind and place once, then only the time added', async () => {
    watchLooks(root, meta, env)
    show(at('a', 0.6))
    vi.advanceTimersByTime(4000)
    show(at('a', 0.3), at('b', 0.2))
    expect(env.post).not.toHaveBeenCalled()
    vi.advanceTimersByTime(BATCH_MS - 4000)
    expect(env.post).toHaveBeenCalledTimes(1)
    const [first] = batches()
    expect(first).toMatchObject({ dev: 'phone', n: 3, at: 1_000_000, taps: [] })
    expect(first.cards).toEqual([
      { id: 'a', kind: 'session', tone: 'result', rank: 0, ms: 4000 },
      { id: 'b', kind: 'session', tone: 'result', rank: 1, ms: 0 },
    ])
    // A card taller than the screen that fills half of it counts too; only the time added goes next.
    show(at('b', 0.3, 500))
    vi.advanceTimersByTime(BATCH_MS)
    expect(batches()[1].cards).toEqual([{ id: 'b', kind: 'session', tone: 'result', rank: 1, ms: BATCH_MS }])
    expect(batches()[1].s).toBe(first.s)
  })

  it('nothing counts while the page is hidden or another page is on top; back soon, the same sitting goes on', () => {
    watchLooks(root, meta, env)
    show(at('a', 1))
    vi.advanceTimersByTime(2000)
    front = false
    turned()
    expect(batches()[0].cards[0]).toMatchObject({ id: 'a', ms: 2000 })
    vi.advanceTimersByTime(60_000)
    expect(env.post).toHaveBeenCalledTimes(1)
    front = true
    turned()
    vi.advanceTimersByTime(1000)
    show(at('a', 0))
    vi.advanceTimersByTime(BATCH_MS)
    expect(batches()[1]).toMatchObject({ s: batches()[0].s, cards: [{ id: 'a', ms: 1000 }] })
  })

  it('back after a long while: a new sitting, with what is on screen then', () => {
    watchLooks(root, meta, env)
    show(at('a', 1), at('b', 0))
    vi.advanceTimersByTime(1000)
    front = false
    turned()
    vi.advanceTimersByTime(NEW_SITTING_MS + 1)
    front = true
    turned()
    vi.advanceTimersByTime(BATCH_MS)
    const [one, two] = batches()
    expect(two.s).not.toBe(one.s)
    expect(two.at).toBe(1_000_000 + 1000 + NEW_SITTING_MS + 1)
    expect(two.cards).toEqual([{ id: 'a', kind: 'session', tone: 'result', rank: 0, ms: BATCH_MS }])
  })

  it('the end of the list reached, once', () => {
    watchLooks(root, meta, env)
    show(at('talk', 0.1))
    vi.advanceTimersByTime(BATCH_MS)
    show(at('talk', 0), at('talk', 0.2))
    vi.advanceTimersByTime(BATCH_MS)
    expect(batches().map((b) => b.end)).toEqual([true])
  })

  it('the page left sends what was counted, in a request that outlives it; closing For you, in one that may answer', () => {
    const w = watchLooks(root, meta, env)
    show(at('a', 1))
    vi.advanceTimersByTime(3000)
    left()
    expect(env.beacon).toHaveBeenCalledTimes(1)
    expect(JSON.parse(env.beacon.mock.calls[0][0] as string).cards[0]).toMatchObject({ id: 'a', ms: 3000 })
    vi.advanceTimersByTime(2000)
    w.stop()
    expect(JSON.parse(env.post.mock.calls[0][0] as string).cards).toEqual([{ id: 'a', kind: 'session', tone: 'result', rank: 0, ms: 2000 }])
    vi.advanceTimersByTime(BATCH_MS * 3)
    expect(env.post).toHaveBeenCalledTimes(1)
  })

  it('turned off by the server: nothing more is sent', async () => {
    answer = { ok: true, off: true }
    watchLooks(root, meta, env)
    show(at('a', 1))
    vi.advanceTimersByTime(BATCH_MS)
    await Promise.resolve()
    await Promise.resolve()
    show(at('b', 1))
    root.querySelector<HTMLElement>('.lk-web')!.click()
    vi.advanceTimersByTime(BATCH_MS * 4)
    expect(env.post).toHaveBeenCalledTimes(1)
  })
})

describe('taps', () => {
  it('says what was tapped, a field once per sitting, and nothing for what does not act', () => {
    watchLooks(root, meta, env)
    const tap = (sel: string) => root.querySelector<HTMLElement>(sel)!.click()
    tap('[data-fy="b"] video')
    tap('.lk-web')
    tap('.tk-age')
    tap('.tk-options button')
    tap('.lk-open')
    root.querySelector('textarea')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    tap('textarea')
    tap('[data-fy="talk"] p:last-child')
    vi.advanceTimersByTime(BATCH_MS)
    expect(batches()[0].taps.map((t) => [t.id, t.on])).toEqual([['b', 'clip'], ['b', 'link'], ['talk', 'dial'], ['talk', 'option'], ['talk', 'open'], ['talk', 'field']])
  })

  it('reads the card, the sheet of a post opened, and their marks', () => {
    document.body.innerHTML = `<article data-fy="p"><button class="fy-post-head"><span>t</span></button><div class="fy-media"><button class="fy-media-hit"><img></button></div><button class="lk-do">do</button></article>
      <div data-fy-sheet="p"><button data-look="open">o</button><button data-look="action">a</button><form data-look="field"><input></form></div>`
    const c = document.querySelector('[data-fy]')!
    const sheet = document.querySelector('[data-fy-sheet]')!
    expect(tapTarget(c.querySelector('span')!, c)).toBe('post')
    expect(tapTarget(c.querySelector('img')!, c)).toBe('picture')
    expect(tapTarget(c.querySelector('.lk-do')!, c)).toBe('action')
    expect(tapTarget(sheet.querySelector('[data-look="open"]')!, sheet)).toBe('open')
    expect(tapTarget(sheet.querySelector('input')!, sheet)).toBe('field')
    expect(tapTarget(c, c)).toBeNull()
  })
})

it('a card\'s kind, never its words', () => {
  const m = lookMeta({ id: 'x', kind: 'talk', tone: 'neutral', at: 0, who: 'weevboss', text: 'secret words', talk: { kind: 'news', state: 'open', mediaId: 'm1' } } as never)
  expect(m).toEqual({ kind: 'talk-news', tone: 'neutral', format: 'talk', pic: true })
  expect(JSON.stringify(m)).not.toContain('secret')
})
