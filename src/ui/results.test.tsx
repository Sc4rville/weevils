// @vitest-environment happy-dom
// What came back, in weevboss's thread (src/ui/results.tsx): a ```results block drawn as For you's own cards, what
// waits on the person first and what is not finished as a quiet line, never more than a few at once; the « new
// results » line counts only what For you would draw and what was not seen.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Snapshot } from '../../shared/api.ts'
import type { ForYouFeed, ForYouItem } from '../../shared/foryou.ts'

const srv = vi.hoisted(() => ({ feed: null as unknown, calls: [] as string[] }))
vi.mock('../api', () => ({
  api: {
    foryou: async () => srv.feed,
    foryouOlder: async () => ({ items: [], more: false }),
    foryouSeen: async (ids: string[]) => (srv.calls.push(`seen ${ids.join(',')}`), { ok: true }),
  },
}))

const { MotionGlobalConfig } = await import('motion/react')
MotionGlobalConfig.skipAnimations = true
const { NewResultsLine, ResultsDigest, useNewResults } = await import('./results')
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
const cards = () => [...host.querySelectorAll<HTMLElement>('.wv-digest [data-fy], .wv-digest .wv-digest-quiet')].map((e) => e.getAttribute('data-fy') ?? `quiet:${e.textContent}`)

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  setLang('en')
  resetForYou()
  setSettledNow(true)
  srv.feed = feed(ITEMS)
  srv.calls.length = 0
  pushed = []
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

it('a ```results block in a reply is drawn as the For you cards: what waits on the person first, then what is done, the unfinished as a quiet line', async () => {
  render(<Prose text={'Here is what came back:\n\n```results\ns:done\ns:cut\ns:ask\n```'} />)
  await flush()
  expect(host.querySelector('pre')).toBeNull()
  expect(cards()).toEqual(['s:ask', 's:done', 'quiet:Night build'])
  // A tap on a card opens where it leads (its conversation), never a sheet.
  await act(async () => host.querySelector<HTMLElement>('[data-fy="s:done"] .fy-post-head')!.click())
  expect(pushed.at(-1)).toEqual({ kind: 'session', id: 'done' })
  await act(async () => host.querySelector<HTMLElement>('.wv-digest-quiet')!.click())
  expect(pushed.at(-1)).toEqual({ kind: 'session', id: 'cut' })
})

it('never a wall: three at once, the rest one tap away in place; an id gone from the stream keeps the title weevboss gave it', async () => {
  render(<Prose text={'```results\ns:done\nv:pic\ns:ask\ns:cut\nb:gone | Old report\n```'} />)
  await flush()
  expect(cards()).toHaveLength(3)
  const more = host.querySelector<HTMLElement>('.wv-digest-more')!
  expect(more.textContent).toBe('1 more')
  await act(async () => more.click())
  expect(cards()).toEqual(['s:ask', 's:done', 'v:pic', 'quiet:Night build'])
  expect(host.querySelector('.wv-digest-gone')?.textContent).toBe('Old report')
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
  render(<NewResultsLine count={0} open={false} onToggle={() => {}} />)
  expect(host.querySelector('.wv-results-line')).toBeNull()
})

it('unfolded without a list, the digest holds every result not seen yet', async () => {
  render(<ResultsDigest />)
  await flush()
  expect(cards()).toEqual(['s:ask', 's:done', 'v:pic'])
})

it('a card settled since (done or lapsed) is never brought back: not by the block, not counted by the line', async () => {
  srv.feed = { ...feed(ITEMS.map((i) => (i.id === 's:done' ? { ...i, settled: { as: 'done', line: 'Done: this no longer waits on you' } } : i))), rev: 9 } as ForYouFeed
  let n = -1
  const Count = () => { n = useNewResults().length; return null }
  render(<><Count /><Prose text={'```results\ns:done | Jump physics\ns:ask\n```'} /></>)
  await flush()
  expect(cards()).toEqual(['s:ask'])
  expect(host.querySelector('.wv-digest-gone')).toBeNull()
  expect(n).toBe(3)
})

it('does not resurrect a failed attempt from an earlier digest or collapse a partial result', async () => {
  srv.feed = {
    ...feed([{ ...ITEMS[0], outcome: 'partial', card: { head: 'Partial result', line: 'Prices exported. Images unavailable.' } }]),
    detailOnly: ['s:attempt'],
  }
  render(<ResultsDigest list={[{ id: 's:attempt', title: 'Old failure' }, { id: 'd:old', title: 'Old recap' }, { id: 's:done' }, { id: 'b:other', title: 'Earlier article' }]} />)
  await flush()
  expect(cards()).toEqual(['s:done'])
  expect(host.textContent).toContain('Prices exported. Images unavailable.')
  expect(host.textContent).toContain('Earlier article')
  expect(host.textContent).not.toContain('Old')
})

it('leads with the fix, explains the method and qualifies the preview once', async () => {
  srv.feed = feed([{ ...ITEMS[0], fixStatus: 'preview', card: { head: 'Preview only', line: 'Shorter list', how: 'Older conversations fold away.' } }])
  render(<ResultsDigest list={[{ id: "s:done" }]} />)
  await flush()
  expect(host.querySelector('.fy-post-t')?.textContent).toBe('Shorter list')
  expect(host.querySelector('.fy-post-x')?.textContent).toBe('Older conversations fold away.')
  expect(host.textContent?.match(/Preview only/g)).toHaveLength(1)
})
