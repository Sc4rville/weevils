// @vitest-environment happy-dom
// What came back, in weevboss's thread (src/ui/results.tsx): each result is news that stays in the thread, seen or not,
// each folds to one line (folded on a phone, unfolded on a computer, the person's own fold remembered), a ```results
// block draws the same cards; the « new results » line counts only what For you would draw and what was not seen.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Snapshot } from '../../shared/api.ts'
import type { ForYouFeed, ForYouItem } from '../../shared/foryou.ts'

const srv = vi.hoisted(() => ({ feed: null as unknown, kept: [] as unknown[], calls: [] as string[] }))
vi.mock('../api', () => ({
  api: {
    foryou: async () => srv.feed,
    foryouOlder: async () => ({ items: [], more: false }),
    foryouSeen: async (ids: string[]) => (srv.calls.push(`seen ${ids.join(',')}`), { ok: true }),
    resultsThread: async () => ({ items: srv.kept }),
  },
}))

const { MotionGlobalConfig } = await import('motion/react')
MotionGlobalConfig.skipAnimations = true
const { NewResultsLine, ResultsDigest, ThreadNews, anchorNews, useNewResults, useThreadNews } = await import('./results')
const { Prose } = await import('./bits')
const { resetForYou } = await import('./foryou-store')
const { Ctx, setSettledNow } = await import('./app-context')
const { setLang } = await import('../i18n')

const NOW = Date.now()
const at = (min: number) => NOW - min * 60_000
const ITEMS: ForYouItem[] = [
  { id: 's:done', kind: 'session', tone: 'result', at: at(3), who: 'session', projectId: 'myshop', sessionId: 'done', title: 'Jump physics', text: 'The double jump is in, tuned for phones and tested on three levels.', open: { page: 'session', id: 'done' } },
  { id: 's:ask', kind: 'session', tone: 'question', at: at(9), who: 'session', projectId: 'myshop', sessionId: 'ask', title: 'Login fix', text: 'Should I keep the old cookie?', actions: [{ id: 'yes', label: 'Keep it' }] },
  { id: 's:cut', kind: 'session', tone: 'alert', at: at(1), who: 'session', projectId: 'myshop', sessionId: 'cut', title: 'Night build', text: 'Cut by the usage limit.' },
  { id: 'b:old', kind: 'boss', tone: 'neutral', at: at(20), who: 'weevboss', title: 'Seen already', text: 'An older post.', seen: true },
  { id: 'v:pic', kind: 'media', tone: 'result', at: at(30), who: 'session', projectId: 'myshop', title: 'The new title screen', text: 'The new title screen' },
  { id: 'ma', kind: 'mail', tone: 'neutral', at: at(2), who: 'juno', title: 'Re: invoices', text: 'sent', reply: 'mail' },
]
const feed = (items: ForYouItem[]): ForYouFeed => ({ rev: 1, items, pulse: { working: 0, waiting: 0, delivered: 0, auto: 0 } })
const snap = (): Snapshot => ({
  version: 1, now: NOW, machines: [{ id: 'm', name: 'm' }], projects: [{ id: 'myshop', name: 'myshop', kind: 'repo', repos: ['myshop'], where: {}, lastActivityAt: 0 }],
  sessions: [], h24: [], conversations: [], conversationCounts: { total: 0, pending: 0, byProject: {} }, classifier: { running: false, queued: 0 },
  main: [], mainWorking: false, mainHasScreen: false, mainQueued: 0, devil: { enabled: false, working: false }, pinnedRepos: [],
  config: { userName: '', exposeDomain: '', publicHost: 'app.example', authors: [] }, foryou: { rev: 1, unseen: 4, results: 4 },
}) as unknown as Snapshot

let root: Root
let host: HTMLElement
let pushed: unknown[]
function render(node: React.ReactNode) {
  const ctx = { snap: snap(), now: NOW, offline: false, colors: { myshop: 'p4' }, push: (p: unknown) => pushed.push(p), replace: () => {}, back: () => {}, home: () => {}, expanded: null, setExpanded: () => {}, h24Open: false, setH24Open: () => {}, theme: 'light' as const, setTheme: () => {}, refresh: () => {}, logout: () => {} }
  act(() => root.render(<Ctx.Provider value={ctx as never}>{node}</Ctx.Provider>))
}
const flush = () => act(() => new Promise((r) => setTimeout(r, 30)))
// Each result as drawn: its id, with « - » when it is folded to its line.
const cards = () => [...host.querySelectorAll<HTMLElement>('.wv-digest [data-fy]')].map((e) => `${e.classList.contains('wv-news-line') ? '-' : ''}${e.getAttribute('data-fy')}`)
const wide = (on: boolean) => { window.matchMedia = ((q: string) => ({ matches: on && q.includes('min-width'), media: q, addEventListener: () => {}, removeEventListener: () => {} })) as never }

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  setLang('en')
  resetForYou()
  setSettledNow(true)
  srv.feed = feed(ITEMS)
  srv.calls.length = 0
  srv.kept = []
  wide(false)
  pushed = []
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

it('on a phone, a ```results block draws each result folded to one line, in the order of where they stand; a tap unfolds it, a tap on its words folds it back, remembered', async () => {
  render(<Prose text={'Here is what came back:\n\n```results\ns:done\ns:cut\ns:ask\n```'} />)
  await flush()
  expect(host.querySelector('pre')).toBeNull()
  expect(cards()).toEqual(['-s:ask', '-s:done', '-s:cut'])
  // Its line: where it comes from and the post's own title (a session's: what it says it did), in its post's colour.
  expect(host.querySelector('[data-fy="s:done"]')!.textContent).toBe('myshop The double jump is in, tuned for phones and tested on three levels')
  await act(async () => host.querySelector<HTMLElement>('[data-fy="s:done"]')!.click())
  expect(cards()).toEqual(['-s:ask', 's:done', '-s:cut'])
  expect(JSON.parse(localStorage.getItem('weevils-news-folded')!)).toEqual({ 's:done': 0 })
  await act(async () => host.querySelector<HTMLElement>('[data-fy="s:done"] .fy-post-head')!.click())
  expect(cards()).toEqual(['-s:ask', '-s:done', '-s:cut'])
  expect(JSON.parse(localStorage.getItem('weevils-news-folded')!)).toEqual({ 's:done': 1 })
  // Folding and unfolding never says « seen ».
  await flush()
  expect(srv.calls.filter((c) => c.startsWith('seen'))).toEqual([])
  expect(pushed).toEqual([])
})

it('on a computer they come unfolded (what is not finished stays one line); a fold by hand wins over that, after a reload too', async () => {
  wide(true)
  localStorage.setItem('weevils-news-folded', JSON.stringify({ 's:ask': 1 }))
  render(<Prose text={'```results\ns:done\ns:cut\ns:ask\n```'} />)
  await flush()
  expect(cards()).toEqual(['-s:ask', 's:done', '-s:cut'])
})

it('never a wall: three at once, the rest one tap away in place; an id no longer kept keeps the title weevboss gave it', async () => {
  render(<Prose text={'```results\ns:done\nv:pic\ns:ask\ns:cut\nb:gone | Old report\n```'} />)
  await flush()
  expect(cards()).toHaveLength(3)
  const more = host.querySelector<HTMLElement>('.wv-digest-more')!
  expect(more.textContent).toBe('1 more')
  await act(async () => more.click())
  expect(cards()).toEqual(['-s:ask', '-s:done', '-v:pic', '-s:cut'])
  expect(host.querySelector('.wv-digest-gone')?.textContent).toBe('Old report')
})

it('the thread holds every result as news, seen ones and those older than the stream too, oldest first, never mail', async () => {
  srv.feed = { ...feed(ITEMS), rev: 2 }
  srv.kept = [{ id: 's:week', kind: 'session', tone: 'result', at: at(60 * 24 * 5), who: 'session', projectId: 'myshop', sessionId: 'week', title: 'Shop search', text: 'Search finds products by colour now, on every page.', seen: true }]
  let ids: string[] = []
  const News = () => { const n = useThreadNews(); ids = n.map((i) => i.id); return <ThreadNews items={n} /> }
  render(<News />)
  await flush()
  expect(ids).toEqual(['s:week', 'v:pic', 'b:old', 's:ask', 's:done', 's:cut'])
  expect(cards()).toContain('-b:old')
})

it('each result lands under the last message said before it; one older than the thread held waits for that part', () => {
  const msgs = [
    { id: 'u1', role: 'user' as const, at: 100 },
    { id: 'a1', role: 'assistant' as const, at: 200 },
    { id: 'e1', role: 'event' as const, at: 250 },
    { id: 'n1', role: 'assistant' as const, at: 260, notice: {} },
    { id: 'u2', role: 'user' as const, at: 300 },
  ]
  const at = anchorNews(msgs, [{ at: 50 }, { at: 150 }, { at: 255 }, { at: 299 }, { at: 400 }].map((x, i) => ({ ...x, id: `r${i}` })))
  expect([...at].map(([k, v]) => [k, v.map((x) => x.id)])).toEqual([['u1', ['r1']], ['a1', ['r2', 'r3']], ['u2', ['r4']]])
})

it('the new results line counts what was not seen and For you would draw (no mail, nothing seen); a tap says unfold, and it leaves at zero', async () => {
  let n = -1
  const Count = () => { n = useNewResults().length; return null }
  render(<Count />)
  await flush()
  expect(n).toBe(4)
  const toggles: number[] = []
  render(<NewResultsLine count={4} open={false} onToggle={() => toggles.push(1)} />)
  const line = host.querySelector<HTMLButtonElement>('.wv-results-line')!
  expect(line.textContent).toBe('4 new results')
  expect(line.getAttribute('aria-expanded')).toBe('false')
  await act(async () => line.click())
  expect(toggles).toEqual([1])
  render(<NewResultsLine count={0} open onToggle={() => {}} />)
  expect(host.querySelector('.wv-results-line')!.textContent).toBe('All seen')
  render(<NewResultsLine count={0} open={false} onToggle={() => {}} />)
  expect(host.querySelector('.wv-results-line')).toBeNull()
})

it('the line unfolds its digest as validated: every card open, even on a phone, a tap opens where it leads, the unfinished one quiet line', async () => {
  render(<ResultsDigest list={[{ id: 's:done' }, { id: 's:cut' }, { id: 's:ask' }]} unfolded />)
  await flush()
  expect(cards()).toEqual(['s:ask', 's:done'])
  expect(host.querySelector('.wv-digest-quiet')?.textContent).toBe('Night build')
  await act(async () => host.querySelector<HTMLElement>('[data-fy="s:done"] .fy-post-head')!.click())
  expect(pushed.at(-1)).toEqual({ kind: 'session', id: 'done' })
  expect(localStorage.getItem('weevils-news-folded')).toBeNull()
})
