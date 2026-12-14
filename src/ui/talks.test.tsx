// @vitest-environment happy-dom
// Talks in For you (shared/talks.ts, docs/talks.md): the card is the talk. Each kind draws from its item alone; the
// thread lives in the card on the living conversation layer (a line sent shows at once and pairs with the server's
// copy, a failed one gives its words back, the draft store follows the talk); the mental age dial changes every card
// at once and is sent once, on release; tellings are asked only for the cards in view; a talk that ended here stays
// for the visit.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '../../shared/api.ts'
import type { ForYouItem } from '../../shared/foryou.ts'
import { talkDraftKey, tellingDraftKey, type Talk, type TalkLine, type TalkTelling } from '../../shared/talks.ts'

type Wait<T> = { resolve: (v: T) => void; reject: (e: unknown) => void }
const srv = vi.hoisted(() => ({
  calls: [] as string[],
  says: [] as { id: string; text: string; done: Wait<unknown> }[],
  tellings: [] as { id: string; age: number; done: Wait<unknown> }[],
  talks: new Map<string, unknown>(),
  settle: null as unknown,
  act: null as unknown,
  failAge: false,
}))
vi.mock('../api', () => {
  class ApiError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status } }
  const wait = <T,>(keep: (w: Wait<T>) => void) => new Promise<T>((resolve, reject) => keep({ resolve, reject }))
  return {
    ApiError,
    api: {
      foryou: async () => ({ rev: 1, items: [], pulse: { working: 0, waiting: 0, delivered: 0, auto: 0 } }),
      foryouSeen: async () => ({ ok: true }),
      talk: async (id: string) => { srv.calls.push(`get ${id}`); return srv.talks.get(id) },
      talkOpen: async (id: string) => { srv.calls.push(`open ${id}`); return srv.talks.get(id) },
      talkSay: (id: string, say: { text: string; option?: string; via?: string }) => { srv.calls.push(`say ${id} ${say.option ?? '-'} ${say.via} ${say.text}`); return wait((done) => srv.says.push({ id, text: say.text, done })) },
      talkSettle: async (id: string) => { srv.calls.push(`settle ${id}`); return srv.settle },
      talkAct: async (id: string, a: { to: string; text?: string }) => { srv.calls.push(`act ${id} ${a.to} ${a.text ?? ''}`.trim()); return srv.act },
      talkLater: async (id: string) => { srv.calls.push(`later ${id}`); return { ok: true } },
      talkAge: async (age: number) => { srv.calls.push(`age ${age}`); if (srv.failAge) throw new Error('down'); return { age } },
      talkTelling: (id: string, age: number) => { srv.calls.push(`telling ${id} ${age}`); return wait((done) => srv.tellings.push({ id, age, done })) },
      talkWarm: async (id: string) => { srv.calls.push(`warm ${id}`); return { ok: true } },
      transcribe: async () => ({ text: '' }),
    },
  }
})

const { MotionGlobalConfig } = await import('motion/react')
MotionGlobalConfig.skipAnimations = true
const { ApiError } = await import('../api')
const { ForYouItemView } = await import('./foryou')
const { formatOf, streamOf } = await import('./foryou-format')
const { resetForYou } = await import('./foryou-store')
const { Ctx } = await import('./app-context')
const { setLang } = await import('../i18n')
const { heldDraft, applyDelta, resetDrafts } = await import('./convo/drafts')
const { NEWS_TELLINGS, talkCards, talkFixture, talkItem, talkTest, talkThinking, talkWithThread } = await import('../../test/fixtures/talks')
const store = await import('./talk-store')
const { endedHere, forgetEnded } = await import('./talk-ended')
const { splitTelling, tellingText } = await import('./talk-card')
const { ageWords } = await import('./talk-age')
const { endInSight, scrollNeeded } = await import('./talk-follow')
const { FOCUS_BOSS } = await import('./follow')
const M = (await import('../i18n/talks')).default

const NOW = Date.now()
const snap = (): Snapshot => ({
  version: 1, now: NOW, machines: [{ id: 'm', name: 'm' }], projects: [{ id: 'shop-app', name: 'shop-app', kind: 'repo' }], sessions: [], h24: [], conversations: [],
  conversationCounts: { total: 0, pending: 0, byProject: {} }, classifier: { running: false, queued: 0 }, main: [], mainWorking: false, mainHasScreen: false, mainQueued: 0,
  devil: { enabled: false, working: false }, pinnedRepos: [], config: { userName: '', exposeDomain: '', publicHost: 'app.example', authors: [] }, foryou: { rev: 1, unseen: 0 },
  setup: { claude: true, voice: false, dictation: false, github: false, welcomed: true },
}) as unknown as Snapshot

// ---- a screen that says which cards are in view (the card asks for its telling, and counts as seen, from there)
type Seen = { el: Element; cb: IntersectionObserverCallback; io: IntersectionObserver }
const watching: Seen[] = []
class FakeObserver {
  cb: IntersectionObserverCallback
  constructor(cb: IntersectionObserverCallback) { this.cb = cb }
  observe(el: Element) { watching.push({ el, cb: this.cb, io: this as unknown as IntersectionObserver }) }
  disconnect() { for (let i = watching.length - 1; i >= 0; i--) if (watching[i].io === (this as unknown as IntersectionObserver)) watching.splice(i, 1) }
  unobserve() {}
  takeRecords() { return [] }
}
/** The card of this talk comes into view (ratio of it showing), or leaves it (0). */
function see(id: string, ratio = 1) {
  const el = host.querySelector(`article[data-fy="talk:${id}"]`)!
  act(() => { for (const w of watching.filter((x) => x.el === el)) w.cb([{ target: el, isIntersecting: ratio > 0, intersectionRatio: ratio, rootBounds: null, intersectionRect: { height: 0 } } as unknown as IntersectionObserverEntry], w.io) })
}

let root: Root
let host: HTMLElement
const pushed: unknown[] = []
const ctx = () => ({ snap: snap(), now: NOW, offline: false, colors: {}, push: (p: unknown) => void pushed.push(p), replace: () => {}, back: () => {}, home: () => {}, expanded: null, setExpanded: () => {}, h24Open: false, setH24Open: () => {}, theme: 'light' as const, setTheme: () => {}, refresh: () => {}, logout: () => {} })
function render(...items: ForYouItem[]) {
  act(() => root.render(<Ctx.Provider value={ctx() as never}>{items.map((i) => <ForYouItemView key={i.id} item={i} />)}</Ctx.Provider>))
}
const item = (kind: string) => talkItem(talkFixture(`t-${kind}`, NOW)!)
const card = (id = '') => host.querySelector<HTMLElement>(id ? `article[data-fy="talk:${id}"]` : 'article.tk-card')!
/** Lets time pass (the timers are the test's own: a moment under the eyes, the dial folding back) and what waits on a promise settle. */
const flush = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
const texts = (sel: string, from: ParentNode = host) => [...from.querySelectorAll(sel)].map((e) => e.textContent)

/** Types in the card's field, the way a keyboard does. */
function type(el: HTMLTextAreaElement | HTMLInputElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  act(() => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const send = (c: HTMLElement) => act(() => { c.querySelector('form.composer')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
const you = (id: string, n: number, text: string): TalkLine => ({ id: `${id}-s${n}`, who: 'you', text, at: NOW, via: 'text' })
const team = (id: string, n: number, text: string): TalkLine => ({ id: `${id}-s${n}`, who: 'team', role: 'product', text, at: NOW })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = FakeObserver
  setLang('en')
  resetForYou()
  store.resetTalks()
  resetDrafts()
  forgetEnded()
  localStorage.clear()
  sessionStorage.clear()
  watching.length = 0
  pushed.length = 0
  srv.calls = []
  srv.says = []
  srv.tellings = []
  srv.settle = null
  srv.act = null
  srv.failAge = false
  srv.talks.clear()
  for (const c of talkCards(NOW)) srv.talks.set(c.id, c)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('in the stream', () => {
  it('an open talk is a talk post; settled or faded ones leave the stream, unless it ended here; the stream keeps the server\'s order', () => {
    const t = item('fork')
    expect(formatOf(t)).toBe('talk')
    expect(formatOf({ ...t, talk: { ...t.talk!, state: 'settled' } })).toBeNull()
    expect(formatOf({ ...t, talk: { ...t.talk!, state: 'faded' } })).toBeNull()
    const note: ForYouItem = { id: 'b:1', kind: 'boss', tone: 'neutral', who: 'weevboss', at: NOW, title: 'The landing page shipped', text: 'It is live on the preview with the new hero and the pricing block.' }
    // The server decides what leads (server/foryou.ts arrange): a talk it placed below a newer post stays below.
    expect(streamOf([note, t]).map((i) => i.id)).toEqual([note.id, t.id])
    expect(streamOf([t, note]).map((i) => i.id)).toEqual([t.id, note.id])
  })

  it('the card is the talk: nothing to tap open, a field to write in, the dial at rest', () => {
    render(item('news'))
    const c = card()
    expect(c.dataset.fyFormat).toBe('talk')
    expect(c.querySelector('.tk-hit, [aria-haspopup="dialog"]')).toBeNull()
    expect(c.querySelector('.tk-kicker')?.textContent).toBe('Product · shop-app')
    expect(c.querySelector<HTMLTextAreaElement>('.tk-field textarea')?.getAttribute('aria-label')).toBe('Write to the team')
    expect(c.querySelector('.tk-age')?.textContent).toBe('Mental age5')
    expect(c.querySelector('.tk-age')?.getAttribute('aria-expanded')).toBe('false')
    expect(texts('.tk-aside button', c)).toEqual(['Not now'])
    // No thread yet: nothing is drawn for it.
    expect(c.querySelector('.tk-thread')).toBeNull()
  })

  it('it says the talk told at the person\'s age when it is written, its plain headline and dek until then', () => {
    render(item('news'))
    expect(card().querySelector('.tk-head')?.textContent).toBe('The checkout works again')
    expect(card().querySelector('.tk-tell')?.textContent).toContain('Nothing for you to do.')
    expect(texts('.tk-tell strong')).toContain('one cent wrong')
    render(item('pattern'))
    expect(card().querySelector('.tk-head')?.textContent).toBe('24 support messages say the same thing')
    expect(card().querySelector('.tk-tell')?.textContent).toMatch(/^People cannot find/)
    // A toddler's telling is set large, the atomic one at reading size.
    const news = talkFixture('t-news', NOW)!
    render(talkItem({ ...news, age: 2, telling: NEWS_TELLINGS[2] }))
    expect(card().className).toContain('age-low')
    render(talkItem({ ...news, age: 14, telling: NEWS_TELLINGS[14] }))
    expect(card().className).toContain('age-high')
    expect(card().querySelectorAll('.tk-tell p')).toHaveLength(3)
  })

  it('each kind keeps its own art, signed by its role, about its project', () => {
    const look = (kind: string) => { render(item(kind)); return card() }
    const brief = look('briefing')
    expect(brief.querySelector('.tk-kicker')?.textContent).toBe('CEO · shop-app')
    expect(brief.querySelector('.tk-mast')?.textContent).toContain('The briefing')
    expect(texts('.tk-figures b', brief)).toEqual(['23', '6', '1'])
    // A fork's two paths are choices to take: living links, each with what it means.
    const fork = look('fork')
    expect(texts('.tk-path button.living.lk-do', fork)).toEqual(['Ship Friday', 'Wait a week'])
    expect(texts('.tk-path span', fork)).toEqual(['Apple Pay follows a week later', 'One launch, everything in'])
    const mile = look('milestone')
    expect(mile.querySelector('.tk-figure b')?.textContent).toBe('1,000')
    expect(mile.querySelector('.tk-figure span')?.textContent).toBe('orders through the new checkout')
    const idea = look('idea')
    expect(idea.querySelector('.tk-quote p')?.textContent).toBe('What if the cart remembered what people left in it last time?')
    expect(idea.querySelector('.tk-quote footer')?.textContent).toMatch(/^You, /)
    expect(idea.querySelector('.tk-kicker b')?.textContent).toBe('You')
    const agree = look('agree')
    expect(agree.querySelectorAll('.tk-machine')).toHaveLength(2)
    expect(agree.querySelector('.tk-machine.heavy .tk-machine-name')?.textContent).toBe('laptop')
    expect(texts('.tk-options button.living.lk-do', agree)).toEqual(['Heavy work goes to the server', 'Work stays where I start it', 'Ask me each time'])
    expect(look('pattern').querySelectorAll('.tk-pile i')).toHaveLength(24)
    // A pushback names the position it answers; without one it states no stance (never a bare « I disagree »).
    const push = look('pushback')
    expect(push.querySelector('.tk-against')?.textContent).toBe('You said the landing page comes first.')
    expect(push.querySelector('.tk-kicker b')?.textContent).toBe('The critic')
    const bare = item('pushback')
    render({ ...bare, talk: { ...bare.talk!, against: undefined } })
    expect(card().querySelector('.tk-against')).toBeNull()
    expect(host.textContent).not.toMatch(/disagree/i)
    // A subject already in hand says so, in one plain line, and offers the session on it before a word is said.
    render({ ...bare, talk: { ...bare.talk!, handled: { line: 'A session has been running the checkout fix for 20 min.', session: { id: 's-1', name: 'checkout fix' }, at: NOW }, exits: { session: { id: 's-1', name: 'checkout fix' } } } })
    expect(card().querySelector('.tk-handled')?.textContent).toBe('A session has been running the checkout fix for 20 min.')
    expect(texts('.tk-acts button.living.lk-open')).toEqual(['Continue in checkout fix'])
    expect(look('next').querySelector('.tk-next-to')?.textContent).toBe('Filters')
    expect(look('worth').querySelectorAll('.tk-bar')).toHaveLength(2)
    // « We need to talk » shows its own headline now, like any other.
    const plain = look('plain')
    expect(plain.querySelector('.tk-head')?.textContent).toBe('Three projects are waiting on the same decision')
    expect(plain.querySelector('.tk-tell')?.textContent).toContain('Do you have a minute?')
    // The first question needs no project; a test talk is a talk like any other.
    expect(look('first').querySelector('.tk-kicker')?.textContent).toBe('CEO')
    expect(look('news').querySelector('.tk-kicker b')?.textContent).toBe('Product')
    render(talkItem(talkTest(NOW)))
    expect(card().querySelector('.tk-field textarea')).not.toBeNull()
  })

  it('a talk from a server that sends the card alone (no thread) still draws', () => {
    const { lines: _l, ...alone } = talkFixture('t-fork', NOW)!
    render({ ...item('fork'), talk: alone as Talk })
    expect(card().querySelector('.tk-head')?.textContent).toMatch(/^Ship the new checkout/)
    expect(card().querySelector('.tk-field textarea')).not.toBeNull()
  })
})

describe('the thread in the card', () => {
  it('your lines are the app\'s square bubble, the team\'s plain text with the role running in, then the ways out as living links', () => {
    render(talkItem(talkWithThread(NOW)))
    const c = card()
    expect(texts('.tk-thread .nx-talk-turn.you', c)).toEqual(['Could someone have paid the wrong amount?', 'Is the same mistake hiding anywhere else?'])
    expect(c.querySelector('.tk-thread .nx-talk-turn.you')?.className).toContain('life-mine')
    expect(texts('.tk-turn.team .tk-who', c)).toEqual(['Product'])
    expect(texts('.tk-turn.team strong', c)).toEqual(['No.', 'No customer paid a wrong price.'])
    // History is still: nothing of a thread that was there when the card drew is being revealed.
    expect(c.querySelector('.lw-new')).toBeNull()
    expect(texts('.tk-acts button.living.lk-do', c)).toEqual(['Add a half-cent check for discount codes'])
    expect(texts('.tk-acts button.living.lk-open', c)).toEqual(['Continue in shop-app'])
    // « Wrap up » once the person wrote; « Not now » stays.
    expect(texts('.tk-aside button', c)).toEqual(['Wrap up', 'Not now'])
    // The session link opens that session, with the app's own navigation.
    act(() => c.querySelector<HTMLButtonElement>('.tk-acts button.lk-open')!.click())
    expect(pushed).toEqual([{ kind: 'session', id: 's-shop' }])
  })

  it('a line sent shows at once as a stand-in, then pairs with the server\'s copy: never twice', async () => {
    const it0 = item('news')
    render(it0)
    const box = card().querySelector<HTMLTextAreaElement>('.tk-field textarea')!
    type(box, 'Could someone have paid the wrong amount?')
    send(card())
    // At once: the bubble (a touch lighter), the field empty, the line at work; the server is asked once.
    expect(texts('.nx-talk-turn.you')).toEqual(['Could someone have paid the wrong amount?'])
    expect(card().querySelector('.nx-talk-turn.you')?.className).toContain('sending')
    expect(box.value).toBe('')
    expect(card().querySelector('.tk-at [role="status"]')?.getAttribute('aria-label')).toMatch(/Product is working/)
    expect(srv.calls.filter((c) => c.startsWith('say'))).toEqual(['say t-news - text Could someone have paid the wrong amount?'])
    expect(texts('.tk-aside button')).toEqual(['Wrap up', 'Not now'])
    const bubble = card().querySelector('.nx-talk-turn.you')
    // The stream brings the person's line first (the team is writing): the same bubble, no longer a stand-in.
    const mid: Talk = { ...it0.talk!, opened: true, lines: [you('t-news', 0, 'Could someone have paid the wrong amount?')], thinking: true, writing: '**No.** The mistake only' }
    render({ ...it0, talk: mid })
    expect(texts('.nx-talk-turn.you')).toEqual(['Could someone have paid the wrong amount?'])
    expect(card().querySelector('.nx-talk-turn.you')).toBe(bubble)
    expect(card().querySelector('.nx-talk-turn.you')?.className).not.toContain('sending')
    expect(card().querySelector('.tk-turn.team.draft')?.textContent).toMatch(/^ProductNo\./)
    // Then the answer: one line of the person, one of the team, the draft gone.
    const done: Talk = { ...mid, thinking: false, writing: undefined, lines: [...mid.lines, team('t-news', 1, '**No.** The mistake only showed up in our checks.')] }
    await act(async () => { srv.says[0].done.resolve(done) })
    expect(texts('.nx-talk-turn.you')).toEqual(['Could someone have paid the wrong amount?'])
    expect(card().querySelector('.nx-talk-turn.you')).toBe(bubble)
    expect(texts('.tk-turn.team')).toEqual(['ProductNo. The mistake only showed up in our checks.'])
    expect(card().querySelector('.tk-turn.draft, .tk-at')).toBeNull()
    // The stream catching up changes nothing on screen.
    render({ ...it0, talk: done })
    expect(texts('.nx-talk-turn.you')).toHaveLength(1)
    expect(texts('.tk-turn.team')).toHaveLength(1)
  })

  it('a second line may leave while the first is answered: both wait their turn, in order', async () => {
    const it0 = item('news')
    render(it0)
    const box = card().querySelector<HTMLTextAreaElement>('.tk-field textarea')!
    type(box, 'First question')
    send(card())
    type(box, 'Second question')
    send(card())
    await flush()
    expect(texts('.nx-talk-turn.you')).toEqual(['First question', 'Second question'])
    expect(srv.says.map((s) => s.text)).toEqual(['First question', 'Second question'])
    const one: Talk = { ...it0.talk!, lines: [you('t-news', 0, 'First question'), you('t-news', 1, 'Second question'), team('t-news', 2, 'To the first.')] }
    await act(async () => { srv.says[0].done.resolve(one) })
    // The first answer is in; the second line is the server's copy already, its answer still on its way.
    expect(texts('.nx-talk-turn.you')).toEqual(['First question', 'Second question'])
    expect(card().querySelector('.tk-at')).not.toBeNull()
    await act(async () => { srv.says[1].done.resolve({ ...one, lines: [...one.lines, team('t-news', 3, 'To the second.')] }) })
    expect(texts('.nx-talk-turn.you')).toEqual(['First question', 'Second question'])
    expect(texts('.tk-turn.team .md')).toEqual(['To the first.', 'To the second.'])
    expect(card().querySelector('.tk-at')).toBeNull()
  })

  it('a failed send gives the words back in the field, with a calm line', async () => {
    render(item('news'))
    const box = card().querySelector<HTMLTextAreaElement>('.tk-field textarea')!
    type(box, 'Is it safe to ship?')
    send(card())
    expect(box.value).toBe('')
    await act(async () => { srv.says[0].done.reject(new Error('network')) })
    await flush()
    expect(card().querySelector('.nx-talk-turn.you')).toBeNull()
    expect(card().querySelector('.tk-thread')).toBeNull()
    expect(box.value).toBe('Is it safe to ship?')
    expect(card().querySelector('.tk-note')?.textContent).toBe('That did not reach the team. Your words are back in the field.')
    expect(card().querySelector('.tk-note')?.getAttribute('role')).toBe('status')
    // The server's own words when it refused; writing again clears the line.
    type(box, 'Is it safe to ship today?')
    expect(card().querySelector('.tk-note')).toBeNull()
    send(card())
    await act(async () => { srv.says[1].done.reject(new ApiError(409, 'This talk is over.')) })
    await flush()
    expect(card().querySelector('.tk-note')?.textContent).toBe('This talk is over.')
    expect(box.value).toBe('Is it safe to ship today?')
  })

  it('the answer being written: the draft store is kept in step with the talk, and cleared when the line lands', () => {
    const thinking = talkThinking(NOW)
    const k = talkDraftKey(thinking.id)
    render(talkItem(thinking))
    expect(heldDraft(k)).toBe(thinking.writing)
    expect(card().querySelector('.tk-turn.team.draft')?.textContent).toContain('discount codes work out their own rounding')
    expect(card().querySelector('.tk-turn.team.draft strong')?.textContent).toBe('discount codes')
    expect(card().querySelector('.tk-at [role="status"]')).not.toBeNull()
    // The stream's own words, fresher than the item's copy, are the ones shown.
    act(() => { applyDelta({ k, base: 0, add: `${thinking.writing} It is the only one.` }) })
    expect(card().querySelector('.tk-turn.team.draft')?.textContent).toContain('It is the only')
    // The line landed: the draft is over, nothing of it is left for the next answer.
    const landed: Talk = { ...thinking, thinking: false, writing: undefined, lines: [...thinking.lines, team(thinking.id, 9, 'One place looks alike: **discount codes**.')] }
    render(talkItem(landed))
    expect(heldDraft(k)).toBeUndefined()
    expect(card().querySelector('.tk-turn.draft, .tk-at')).toBeNull()
    expect(texts('.tk-turn.team .md').at(-1)).toBe('One place looks alike: discount codes.')
  })

  it('the field warms the answer once per focus the person asked for; a choice of a fork is said, an action goes to weevboss', async () => {
    render(item('fork'))
    const box = card().querySelector<HTMLTextAreaElement>('.tk-field textarea')!
    // A tap, then the focus: the person is about to write.
    act(() => { document.dispatchEvent(new Event('pointerdown', { bubbles: true })); box.focus() })
    type(box, 'h')
    type(box, 'hm')
    expect(srv.calls.filter((c) => c.startsWith('warm'))).toEqual(['warm t-fork'])
    act(() => { box.blur(); box.focus() })
    expect(srv.calls.filter((c) => c.startsWith('warm'))).toHaveLength(2)
    type(box, '')
    // A fork's path is said, as if written (the server settles the fork with it).
    act(() => card().querySelector<HTMLButtonElement>('.tk-path button')!.click())
    expect(srv.calls).toContain('say t-fork a text Ship Friday')
    expect(texts('.nx-talk-turn.you')).toEqual(['Ship Friday'])
    // Once the person spoke the paths are no longer choices.
    expect(card().querySelector('.tk-path button')).toBeNull()
    expect(texts('.tk-path .tk-chosen')).toEqual(['Ship Friday', 'Wait a week'])
  })
})

describe('seen', () => {
  it('a card that stayed under the eyes a moment is told to the server once, if the talk was not opened', async () => {
    render(item('next'), talkItem({ ...talkFixture('t-news', NOW)!, opened: true }))
    see('t-next', 0.2)
    see('t-news', 1)
    await flush(1300)
    expect(srv.calls.filter((c) => c.startsWith('open'))).toEqual([])
    see('t-next', 0.8)
    await flush(600)
    see('t-next', 0)
    await flush(900)
    // Left before the moment was over: nothing.
    expect(srv.calls.filter((c) => c.startsWith('open'))).toEqual([])
    see('t-next', 0.8)
    await flush(1300)
    expect(srv.calls.filter((c) => c.startsWith('open'))).toEqual(['open t-next'])
    see('t-next', 0)
    see('t-next', 1)
    await flush(1300)
    expect(srv.calls.filter((c) => c.startsWith('open'))).toEqual(['open t-next'])
  })
})

describe('mental age', () => {
  const dial = (id: string) => card(id).querySelector<HTMLInputElement>('.tk-dial input[type="range"]')
  const tap = (id: string) => act(() => card(id).querySelector<HTMLButtonElement>('.tk-age')!.click())
  const ages = () => texts('.tk-age-n')

  it('the dial opens in place: a real range from 1 to 14 that says its level in words', () => {
    render(item('news'))
    expect(dial('t-news')).toBeNull()
    tap('t-news')
    const input = dial('t-news')!
    expect([input.min, input.max, input.step, input.value]).toEqual(['1', '14', '1', '5'])
    expect(input.getAttribute('aria-label')).toBe('Mental age')
    expect(input.getAttribute('aria-valuetext')).toBe('5: In everyday words')
    expect(card().querySelector('.tk-age')?.getAttribute('aria-expanded')).toBe('true')
    expect(card().querySelector('.tk-age')?.getAttribute('aria-controls')).toBe(card().querySelector('.tk-dial')?.id)
    expect(texts('.tk-step')).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14'])
    expect(card().querySelector('.tk-step.on')?.textContent).toBe('5')
    expect(card().querySelector('.tk-dial-say')?.textContent).toBe('In everyday words')
    // Opening it warms the model that will tell the talk again.
    expect(srv.calls).toContain('warm t-news')
    // Escape folds it back, the focus on « Mental age ».
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(dial('t-news')).toBeNull()
    expect(document.activeElement).toBe(card().querySelector('.tk-age'))
    // A tap elsewhere too.
    tap('t-news')
    act(() => { document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })) })
    expect(dial('t-news')).toBeNull()
  })

  it('one phrase per band of ages, in both languages', () => {
    const band = (t: typeof M.en) => [1, 2, 3, 5, 6, 9, 10, 12, 13, 14].map((a) => ageWords(t as never, a))
    expect(band(M.en)).toEqual(['Just the feeling', 'Just the feeling', 'In everyday words', 'In everyday words', 'The thing and its cause', 'The thing and its cause', 'The proper terms, explained', 'The proper terms, explained', 'All the way down', 'All the way down'])
    expect(new Set(band(M.fr as never)).size).toBe(5)
  })

  it('the arrows change the age on every card at once; the server is told once, on release', async () => {
    render(item('news'), item('fork'))
    tap('t-news')
    const input = dial('t-news')!
    // Arrow right, three times (the range input steps by itself; each step is an input event).
    for (const v of ['6', '7', '8']) type(input, v)
    expect(ages()).toEqual(['8', '8'])
    expect(card('t-news').querySelector('.tk-step.on')?.textContent).toBe('8')
    expect(input.getAttribute('aria-valuetext')).toBe('8: The thing and its cause')
    // Under the finger the words that will be replaced step back, and nothing is asked yet.
    expect(card('t-news').querySelector('.tk-told')?.className).toContain('tk-stepped')
    expect(srv.calls.filter((c) => c.startsWith('age') || c.startsWith('telling'))).toEqual([])
    act(() => { input.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true })) })
    await flush()
    expect(srv.calls.filter((c) => c.startsWith('age'))).toEqual(['age 8'])
    // Home, then released: one more call, for where it ended.
    type(input, '1')
    act(() => { input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Home', bubbles: true })) })
    await flush()
    expect(srv.calls.filter((c) => c.startsWith('age'))).toEqual(['age 8', 'age 1'])
    expect(ages()).toEqual(['1', '1'])
    // Released on the same age again: nothing more to say.
    type(input, '1')
    act(() => { input.dispatchEvent(new Event('pointerup', { bubbles: true })) })
    await flush()
    expect(srv.calls.filter((c) => c.startsWith('age'))).toHaveLength(2)
    // It folds back a moment after the choice.
    expect(dial('t-news')).not.toBeNull()
    await flush(1600)
    expect(dial('t-news')).toBeNull()
  })

  it('an age the server did not keep goes back, without a word', async () => {
    srv.failAge = true
    render(item('news'))
    tap('t-news')
    type(dial('t-news')!, '11')
    act(() => { dial('t-news')!.dispatchEvent(new Event('pointerup', { bubbles: true })) })
    await flush()
    expect(ages()).toEqual(['5'])
    expect(card().querySelector('.tk-note, [role="alert"]')).toBeNull()
  })

  it('tellings are asked only for the cards in view, once per card and age; a stale one is not shown', async () => {
    const news = item('news'), fork = item('fork'), idea = item('idea')
    render(news, fork, idea)
    see('t-news', 1)
    see('t-fork', 0.3)
    await flush(450)
    // The news talk carries its telling at 5; the fork has none yet and is in view; the idea is out of view.
    expect(srv.calls.filter((c) => c.startsWith('telling'))).toEqual(['telling t-fork 5'])
    await act(async () => { srv.tellings[0].done.resolve({ age: 5, headline: 'Friday, or one more week?', text: 'The checkout is **ready**. Apple Pay is not.' }) })
    expect(card('t-fork').querySelector('.tk-head')?.textContent).toBe('Friday, or one more week?')
    expect(card('t-fork').querySelector('.tk-tell strong')?.textContent).toBe('ready')

    // The person picks 9: each card in view asks once; the words on them step back until theirs come.
    tap('t-news')
    type(card('t-news').querySelector<HTMLInputElement>('.tk-dial input')!, '9')
    act(() => { card('t-news').querySelector('.tk-dial input')!.dispatchEvent(new Event('pointerup', { bubbles: true })) })
    await flush(450)
    expect(srv.calls.filter((c) => c.startsWith('telling')).slice(1).sort()).toEqual(['telling t-fork 9', 'telling t-news 9'])
    expect(card('t-news').querySelector('.tk-told')?.className).toContain('tk-stepped')
    expect(card('t-news').querySelector('.tk-head')?.textContent).toBe('The checkout works again')
    // Its words come in as they are written: the headline first, a blank line, then the text.
    const k = tellingDraftKey('t-news')
    act(() => { applyDelta({ k, base: 0, add: 'The tax rounding bug is fixed\n\nA change on **Tuesday** made the shop ' }) })
    expect(card('t-news').querySelector('.tk-head')?.textContent).toBe('The tax rounding bug is fixed')
    expect(card('t-news').querySelector('.tk-tell')?.textContent).toMatch(/^A change on Tuesday made the/)
    expect(card('t-news').querySelector('.tk-told')?.className).not.toContain('tk-stepped')

    // The age moves on before the answers are back: they are kept, not shown; the new age is asked instead.
    type(card('t-news').querySelector<HTMLInputElement>('.tk-dial input')!, '2')
    act(() => { card('t-news').querySelector('.tk-dial input')!.dispatchEvent(new Event('pointerup', { bubbles: true })) })
    await flush(450)
    const nine = srv.tellings.find((t) => t.id === 't-news' && t.age === 9)!
    await act(async () => { nine.done.resolve(NEWS_TELLINGS[9]) })
    expect(card('t-news').querySelector('.tk-head')?.textContent).not.toBe(NEWS_TELLINGS[9].headline)
    expect(srv.calls.filter((c) => c === 'telling t-news 2')).toHaveLength(1)
    const two = srv.tellings.find((t) => t.id === 't-news' && t.age === 2)!
    await act(async () => { two.done.resolve(NEWS_TELLINGS[2]) })
    expect(card('t-news').querySelector('.tk-head')?.textContent).toBe('All good')
    expect(card('t-news').className).toContain('age-low')
    expect(heldDraft(k)).toBeUndefined()

    // Back to 9 (the scale folded back meanwhile): it was kept, nothing is asked again. The card that was out of view
    // asks when it comes into view.
    await flush(1600)
    expect(card('t-news').querySelector('.tk-dial')).toBeNull()
    tap('t-news')
    type(card('t-news').querySelector<HTMLInputElement>('.tk-dial input')!, '9')
    act(() => { card('t-news').querySelector('.tk-dial input')!.dispatchEvent(new Event('pointerup', { bubbles: true })) })
    await flush(450)
    expect(card('t-news').querySelector('.tk-head')?.textContent).toBe(NEWS_TELLINGS[9].headline)
    expect(srv.calls.filter((c) => c === 'telling t-news 9')).toHaveLength(1)
    expect(srv.calls.filter((c) => c.startsWith('telling t-idea'))).toEqual([])
    see('t-idea', 0.4)
    await flush(450)
    expect(srv.calls.filter((c) => c.startsWith('telling t-idea'))).toEqual(['telling t-idea 9'])
  })

  it('a telling that could not be written leaves the words as they were, and says nothing', async () => {
    render(item('news'))
    see('t-news', 1)
    tap('t-news')
    type(card().querySelector<HTMLInputElement>('.tk-dial input')!, '12')
    act(() => { card().querySelector('.tk-dial input')!.dispatchEvent(new Event('pointerup', { bubbles: true })) })
    await flush(450)
    await act(async () => { srv.tellings[0].done.reject(new Error('no model')) })
    await flush()
    expect(card().querySelector('.tk-head')?.textContent).toBe('The checkout works again')
    expect(card().querySelector('.tk-told')?.className).not.toContain('tk-stepped')
    expect(card().querySelector('.tk-note, [role="alert"]')).toBeNull()
    // Not asked again at once.
    see('t-news', 0)
    see('t-news', 1)
    await flush(450)
    expect(srv.calls.filter((c) => c.startsWith('telling'))).toEqual(['telling t-news 12'])
  })
})

describe('the end', () => {
  it('« Wrap up »: the talk ends in its card, its last line and what happened; it stays for this visit only', async () => {
    const open = talkItem(talkWithThread(NOW))
    const t = open.talk!
    render(open)
    srv.settle = { ...t, state: 'settled', exits: undefined, lines: [...t.lines, team(t.id, 9, 'Kept: **a half-cent check for discount codes**.')], outcome: { at: NOW, summary: '', decisions: [], asks: [], purpose: [], written: [] } }
    await act(async () => { [...card().querySelectorAll<HTMLButtonElement>('.tk-aside button')].find((b) => b.textContent === 'Wrap up')!.click() })
    await flush()
    expect(srv.calls).toContain('settle t-news')
    const c = card()
    expect(c.querySelector('.tk-field, .tk-aside, .tk-age')).toBeNull()
    expect(texts('.tk-turn.team .md', c).at(-1)).toBe('Kept: a half-cent check for discount codes.')
    expect(c.querySelector('.tk-ended')?.textContent).toBe('Wrapped up')
    expect(c.querySelector('.tk-acts')).toBeNull()
    // The stream hides a settled talk, except this one, here, until For you is left.
    const settled = { ...open, talk: srv.settle as Talk }
    expect(endedHere('t-news')).toBe(true)
    expect(formatOf(settled)).toBe('talk')
    render(settled)
    expect(card().querySelector('.tk-ended')?.textContent).toBe('Wrapped up')
    forgetEnded()
    expect(formatOf(settled)).toBeNull()
  })

  it('an action sent, or the talk taken to weevboss: one calm line that leads to weevboss\'s thread', async () => {
    const open = talkItem({ ...talkWithThread(NOW), exits: { action: 'Add a half-cent check for discount codes', boss: true } })
    const t = open.talk!
    render(open)
    srv.act = { ...t, state: 'settled', exits: undefined, lines: [...t.lines, you(t.id, 9, 'Add a half-cent check for discount codes')], outcome: { at: NOW, summary: '', decisions: [], asks: [{ text: 'Add a half-cent check for discount codes' }], purpose: [], sent: 'Add a half-cent check for discount codes', written: [] } }
    await act(async () => { card().querySelector<HTMLButtonElement>('.tk-acts button.lk-do')!.click() })
    await flush()
    expect(srv.calls).toContain('act t-news action Add a half-cent check for discount codes')
    const link = card().querySelector<HTMLButtonElement>('.tk-ended button.living.lk-open')!
    expect(link.textContent).toBe('Sent to weevboss')
    expect(card().querySelector('.tk-field')).toBeNull()
    let went = 0
    const on = () => void went++
    addEventListener(FOCUS_BOSS, on)
    act(() => link.click())
    removeEventListener(FOCUS_BOSS, on)
    expect(went).toBe(1)

    store.resetTalks()
    forgetEnded()
    const again = talkItem({ ...talkFixture('t-plain', NOW)!, lines: [team('t-plain', 0, 'Do you have a minute?')], exits: { boss: true } })
    render(again)
    srv.act = { ...again.talk!, state: 'settled', exits: undefined, outcome: { at: NOW, summary: '', decisions: [], asks: [], purpose: [], boss: true, written: [] } }
    await act(async () => { [...card().querySelectorAll<HTMLButtonElement>('.tk-acts button.lk-open')].find((b) => b.textContent === 'Take it to weevboss')!.click() })
    await flush()
    expect(srv.calls).toContain('act t-plain boss')
    expect(card().querySelector('.tk-ended button.living.lk-open')?.textContent).toBe('weevboss takes it from here')
  })

  it('« Not now » sets the talk aside', async () => {
    render(item('plain'))
    await act(async () => { [...card().querySelectorAll<HTMLButtonElement>('.tk-aside button')].find((b) => b.textContent === 'Not now')!.click() })
    await flush()
    expect(srv.calls).toContain('later t-plain')
  })
})

describe('what the card rests on', () => {
  it('the fresher of the stream\'s talk and the server\'s last answer: lines only get added, an ended talk wins', () => {
    const base = talkFixture('t-news', NOW)!
    const a = { ...base, lines: [you('t', 0, 'one')] }
    const b = { ...base, lines: [you('t', 0, 'one'), team('t', 1, 'two')] }
    expect(store.freshTalk(a, null)).toBe(a)
    expect(store.freshTalk(a, b)).toBe(b)
    expect(store.freshTalk(b, a)).toBe(b)
    expect(store.freshTalk(b, b)).toBe(b)
    expect(store.freshTalk(base, { ...base })).toBe(base)
    const over = { ...a, state: 'settled' as const }
    expect(store.freshTalk(b, over)).toBe(over)
    expect(store.freshTalk(over, b)).toBe(over)
    expect(store.freshTalk(a, { ...b, id: 'other' })).toBe(a)
  })

  it('stand-ins pair with the copies the server made of them, each once, never with a line that was already there', () => {
    const known = new Set(['l0'])
    const lines: TalkLine[] = [{ id: 'l0', who: 'you', text: 'Yes', at: 0 }, { id: 'l1', who: 'team', text: 'Sure?', at: 1 }, { id: 'l2', who: 'you', text: 'Yes', at: 2 }]
    const p = [{ key: 'pending-1', text: 'Yes', known }, { key: 'pending-2', text: 'Yes', known }, { key: 'pending-3', text: 'No', known }]
    const r = store.pairStandIns(lines, p)
    expect(r.alias).toEqual({ l2: 'pending-1' })
    expect(r.waiting.map((x) => x.key)).toEqual(['pending-2', 'pending-3'])
    // A line the server clipped is still the person's.
    const long = 'word '.repeat(400)
    expect(store.pairStandIns([{ id: 'l9', who: 'you', text: long.slice(0, 1600), at: 0 }], [{ key: 'pending-4', text: long, known: new Set() }]).waiting).toEqual([])
  })

  it('a telling travels as its headline, a blank line, its text', () => {
    const t: TalkTelling = NEWS_TELLINGS[5]
    expect(splitTelling(tellingText(t))).toEqual({ headline: t.headline, text: t.text })
    expect(splitTelling('The check')).toEqual({ headline: 'The check', text: '' })
    expect(splitTelling('# **All good**\n\nPaying had')).toEqual({ headline: 'All good', text: 'Paying had' })
  })

  it('the stream follows the card\'s end only as far as needed, and only while it is in sight', () => {
    // The field's bottom at 900 with the keyboard's top at 520: 394 px to go (14 px of room under it).
    expect(scrollNeeded(900, 520)).toBe(394)
    expect(scrollNeeded(480, 520)).toBe(0)
    expect(scrollNeeded(510, 520)).toBe(4)
    expect(endInSight(500, 60, 520)).toBe(true)
    expect(endInSight(580, 60, 520)).toBe(true)
    expect(endInSight(700, 60, 520)).toBe(false)
    // Scrolled past: the end is above the top of the screen.
    expect(endInSight(40, 60, 520)).toBe(false)
  })
})
