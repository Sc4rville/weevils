// @vitest-environment happy-dom
// Talks in For you (shared/talks.ts): the designed card per kind, leading the stream; the room's thread grouped under
// one label per speaker, its words written at a reading pace without speech, the place kept on the device, and an
// option tapped sent as said.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '../../shared/api.ts'
import type { ForYouItem } from '../../shared/foryou.ts'
import type { Talk, TalkLine } from '../../shared/talks.ts'

const srv = vi.hoisted(() => ({ calls: [] as string[], talks: new Map<string, unknown>() }))
vi.mock('../api', () => ({
  api: {
    foryou: async () => ({ rev: 1, items: [], pulse: { working: 0, waiting: 0, delivered: 0, auto: 0 } }),
    foryouSeen: async () => ({ ok: true }),
    talk: async (id: string) => { srv.calls.push(`get ${id}`); return srv.talks.get(id) },
    talkOpen: async (id: string) => { srv.calls.push(`open ${id}`); return srv.talks.get(id) },
    talkSay: async (id: string, say: { text: string; option?: string; via?: string }) => {
      srv.calls.push(`say ${id} ${say.option ?? '-'} ${say.via} ${say.text}`)
      const t = srv.talks.get(id) as Talk
      return { ...t, lines: [...t.lines, { id: 'y1', who: 'you', text: say.text, at: 1 }, { id: 'a1', who: 'team', text: 'Noted, one-off orders first.', at: 2 }] }
    },
    talkSettle: async (id: string) => { srv.calls.push(`settle ${id}`); return srv.talks.get(id) },
    talkLater: async (id: string) => { srv.calls.push(`later ${id}`); return { ok: true } },
    transcribe: async () => ({ text: '' }),
  },
}))

const { MotionGlobalConfig } = await import('motion/react')
MotionGlobalConfig.skipAnimations = true
const { ForYouItemView, ForYouPage } = await import('./foryou')
const { formatOf, streamOf } = await import('./foryou-format')
const { resetForYou } = await import('./foryou-store')
const { Ctx } = await import('./app-context')
const { setLang } = await import('../i18n')
const { talkCards, talkFeed, talkFixture } = await import('../../test/fixtures/talks')
const store = await import('./talk-store')
const { Words } = await import('./talk-room')

const NOW = Date.now()
const snap = (): Snapshot => ({
  version: 1, now: NOW, machines: [{ id: 'm', name: 'm' }], projects: [{ id: 'shop-app', name: 'shop-app', kind: 'repo' }], sessions: [], h24: [], conversations: [],
  conversationCounts: { total: 0, pending: 0, byProject: {} }, classifier: { running: false, queued: 0 }, main: [], mainWorking: false, mainHasScreen: false, mainQueued: 0,
  devil: { enabled: false, working: false }, pinnedRepos: [], config: { userName: '', exposeDomain: '', publicHost: 'app.example', authors: [] }, foryou: { rev: 1, unseen: 0 },
  setup: { claude: true, voice: false, dictation: false, github: false, welcomed: true },
}) as unknown as Snapshot

let root: Root
let host: HTMLElement
const ctx = () => ({ snap: snap(), now: NOW, offline: false, colors: {}, push: () => {}, replace: () => {}, back: () => {}, home: () => {}, expanded: null, setExpanded: () => {}, h24Open: false, setH24Open: () => {}, theme: 'light' as const, setTheme: () => {}, refresh: () => {}, logout: () => {} })
function render(node: React.ReactNode) {
  act(() => root.render(<Ctx.Provider value={ctx() as never}>{node}</Ctx.Provider>))
}
const items = () => talkFeed(NOW).items
const item = (kind: string) => items().find((i) => i.talk?.kind === kind)!
const flush = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)) }) }

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  setLang('en')
  resetForYou()
  store.resetTalks()
  localStorage.clear()
  srv.calls = []
  srv.talks.clear()
  for (const c of talkCards(NOW)) srv.talks.set(c.id, talkFixture(c.id, NOW))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  document.querySelectorAll('.tk-room').forEach((el) => el.remove())
})

describe('in the stream', () => {
  it('an open talk is a talk post; settled or faded ones leave the stream; the stream keeps the server\'s order', () => {
    const t = item('fork')
    expect(formatOf(t)).toBe('talk')
    expect(formatOf({ ...t, talk: { ...t.talk!, state: 'settled' } })).toBeNull()
    expect(formatOf({ ...t, talk: { ...t.talk!, state: 'faded' } })).toBeNull()
    const note: ForYouItem = { id: 'b:1', kind: 'boss', tone: 'neutral', who: 'weevboss', at: NOW, title: 'The landing page shipped', text: 'It is live on the preview with the new hero and the pricing block.' }
    // The server decides what leads (server/foryou.ts arrange): a talk it placed below a newer post stays below.
    expect(streamOf([note, t]).map((i) => i.id)).toEqual([note.id, t.id])
    expect(streamOf([t, note]).map((i) => i.id)).toEqual([t.id, note.id])
  })

  it('each kind has its own layout, signed by its role, about its project', () => {
    const look = (kind: string) => {
      render(<ForYouItemView item={item(kind)} />)
      return host.querySelector('article.tk-card')!
    }
    const brief = look('briefing')
    expect(brief.querySelector('.tk-kicker')?.textContent).toBe('CEO · shop-app')
    expect(brief.querySelector('.tk-mast')?.textContent).toContain('The briefing')
    expect([...brief.querySelectorAll('.tk-figures b')].map((b) => b.textContent)).toEqual(['23', '6', '1'])
    const fork = look('fork')
    expect([...fork.querySelectorAll('.tk-path b')].map((b) => b.textContent)).toEqual(['Subscriptions', 'One-off orders'])
    expect(fork.querySelector('.tk-or')?.textContent).toBe('or')
    expect(look('milestone').querySelector('.tk-figure b')?.textContent).toBe('100')
    const idea = look('idea')
    expect(idea.querySelector('.tk-quote p')?.textContent).toBe('One day I want people to offer a shop as a gift card.')
    expect(idea.querySelector('.tk-quote footer')?.textContent).toMatch(/^You, /)
    expect(idea.querySelector('.tk-kicker b')?.textContent).toBe('You')
    const agree = look('agree')
    expect(agree.querySelectorAll('.tk-machine')).toHaveLength(2)
    expect(agree.querySelector('.tk-machine.heavy .tk-machine-name')?.textContent).toBe('laptop')
    expect(agree.querySelectorAll('.tk-options li')).toHaveLength(3)
    expect(look('pattern').querySelectorAll('.tk-pile i')).toHaveLength(24)
    // A pushback names the position it pushes back on; without one it states no stance (never a bare « I disagree »).
    expect(look('pushback').querySelector('.tk-eyebrow')?.textContent).toBe('You said the landing page comes first.')
    const bare = item('pushback')
    render(<ForYouItemView item={{ ...bare, talk: { ...bare.talk!, against: undefined } }} />)
    expect(host.querySelector('article.tk-card .tk-eyebrow')).toBeNull()
    expect(host.textContent).not.toMatch(/disagree/i)
    // A subject already in hand says so, in one plain line.
    render(<ForYouItemView item={{ ...bare, talk: { ...bare.talk!, handled: { line: 'A session has been running the checkout fix for 20 min.', at: NOW } } }} />)
    expect(host.querySelector('article.tk-card .tk-handled')?.textContent).toBe('A session has been running the checkout fix for 20 min.')
    expect(look('pushback').querySelector('.tk-kicker b')?.textContent).toBe('The critic')
    expect(look('next').querySelector('.tk-next-to')?.textContent).toBe('Filters')
    expect(look('worth').querySelectorAll('.tk-bar')).toHaveLength(2)
    // « We need to talk »: those words only, no dek, nothing else.
    const plain = look('plain')
    expect(plain.querySelector('.tk-head')?.textContent).toBe('We need to talk')
    expect(plain.querySelector('.tk-dek')).toBeNull()
    // The first question needs no project.
    expect(look('first').querySelector('.tk-kicker')?.textContent).toBe('CEO')
  })

  it('the card is one tap: it opens the room; an opened talk says it picks up', async () => {
    render(<ForYouItemView item={item('fork')} />)
    const hit = host.querySelector<HTMLButtonElement>('.tk-hit')!
    expect(hit.getAttribute('aria-label')).toBe('Talk: Subscriptions or one-off orders first?')
    expect(host.querySelector('.tk-foot')?.textContent).toBe('Talk')
    await act(async () => { hit.click() })
    expect(store.useOpenTalk).toBeDefined()
    expect(srv.calls).toContain('open t-fork')
    const opened = item('fork')
    render(<ForYouItemView item={{ ...opened, talk: { ...opened.talk!, opened: true } }} />)
    expect(host.querySelector('.tk-foot')?.textContent).toBe('Pick up where we left')
  })
})

describe('the room', () => {
  it('consecutive lines by the same speaker sit under one label', () => {
    const l = (id: string, who: 'team' | 'you', role?: TalkLine['role']): TalkLine => ({ id, who, role, text: id, at: 0 })
    const runs = store.runsOf([l('a', 'team'), l('b', 'team', 'ceo'), l('c', 'you'), l('d', 'you'), l('e', 'team', 'critic'), l('f', 'team')], 'ceo')
    expect(runs.map((r) => [r.who, r.role, r.lines.map((x) => x.id).join('')])).toEqual([
      ['team', 'ceo', 'ab'], ['you', undefined, 'cd'], ['team', 'critic', 'e'], ['team', 'ceo', 'f'],
    ])
  })

  it('without speech the words come at a reading pace; with it, they follow the clip', () => {
    expect(store.revealed(10, 0, { elapsed: 0 })).toBe(1)
    expect(store.revealed(10, 0, { elapsed: 1000 })).toBe(4)
    expect(store.revealed(10, 0, { elapsed: 60_000 })).toBe(10)
    expect(store.revealed(10, 4, { elapsed: 0 })).toBe(5)
    expect(store.revealed(10, 0, { audio: { time: 2, duration: 4, ended: false } })).toBe(5)
    expect(store.revealed(10, 0, { audio: { time: 0, duration: Infinity, ended: false } })).toBe(0)
    expect(store.revealed(10, 0, { audio: { time: 1, duration: NaN, ended: false } })).toBe(3)
    expect(store.revealed(10, 6, { audio: { time: 0, duration: 3, ended: true } })).toBe(10)
  })

  it('the place kept on the device: the line it was on, from the word it reached', () => {
    const lines: TalkLine[] = [
      { id: 'a', who: 'team', text: 'one two three', at: 0 },
      { id: 'b', who: 'you', text: 'yes', at: 1 },
      { id: 'c', who: 'team', text: 'four five', at: 2 },
    ]
    expect(store.pickUp(lines, null)).toEqual({ index: 0, word: 0 })
    expect(store.pickUp(lines, { line: 'a', word: 2 })).toEqual({ index: 0, word: 2 })
    expect(store.pickUp(lines, { line: 'a', word: 3 })).toEqual({ index: 2, word: 0 })
    expect(store.pickUp(lines, { line: 'c', word: 2 })).toEqual({ index: 3, word: 0 })
    expect(store.pickUp(lines, { line: 'gone', word: 1 })).toEqual({ index: 3, word: 0 })
    store.savePlace('t-x', { line: 'c', word: 1 })
    expect(store.loadPlace('t-x')).toEqual({ line: 'c', word: 1 })
  })

  it('the line being said keeps its unsaid words in place, hidden', () => {
    render(<p><Words text="Where do you lean today" shown={2} /></p>)
    expect(host.querySelector('.tk-said')?.textContent).toBe('Where do')
    expect(host.querySelector('.tk-unsaid')?.textContent).toBe(' you lean today')
    expect(host.querySelector('.tk-unsaid')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('opened from For you: the thread, then the options as links; a tap says the option', async () => {
    // Already heard: the place is past the opening, so everything is out and the options show.
    const t = talkFixture('t-fork', NOW)!
    store.savePlace('t-fork', { line: t.lines.at(-1)!.id, word: 999 })
    render(<ForYouPage />)
    await act(async () => { store.openTalk('t-fork', { ...t, lines: [] }) })
    await flush()
    const room = document.querySelector('.tk-room')!
    expect(room).not.toBeNull()
    expect(room.getAttribute('aria-label')).toBe('Subscriptions or one-off orders first?')
    // One label for the two opening lines of the team.
    expect([...room.querySelectorAll('.tk-who')].map((w) => w.textContent)).toEqual(['Product'])
    expect(room.querySelectorAll('.tk-line')).toHaveLength(2)
    const options = [...room.querySelectorAll<HTMLButtonElement>('.tk-option')]
    expect(options.map((o) => o.textContent)).toEqual(['Subscriptions', 'One-off orders'])
    await act(async () => { options[1].click() })
    await flush()
    expect(srv.calls).toContain('say t-fork b text One-off orders')
    // The person's words under their label, then the team again under its own.
    expect([...document.querySelectorAll('.tk-room .tk-who')].map((w) => w.textContent)).toEqual(['Product', 'You', 'Product'])
    expect(document.querySelectorAll('.tk-room .tk-option')).toHaveLength(0)
    // Not dictation here (the server has none): the field to type is open, and « wrap up » is offered once you spoke.
    expect(document.querySelector('.tk-room textarea')).not.toBeNull()
    expect([...document.querySelectorAll('.tk-room .tk-link')].map((b) => b.textContent)).toContain('Wrap up')
  })

  it('« not now » sets the talk aside and closes the room', async () => {
    render(<ForYouPage />)
    await act(async () => { store.openTalk('t-plain', { ...talkFixture('t-plain', NOW)!, lines: [] }) })
    await flush()
    const later = [...document.querySelectorAll<HTMLButtonElement>('.tk-room .tk-link')].find((b) => b.textContent === 'Not now')!
    await act(async () => { later.click() })
    await flush()
    expect(srv.calls).toContain('later t-plain')
    expect(store.useOpenTalk).toBeDefined()
  })
})
