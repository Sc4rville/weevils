// @vitest-environment happy-dom
// The pages band and Your factory's Pages (2026-12-17, « rends le concept de pages beaucoup plus smart », « les pages,
// on ne peut pas les supprimer », then « des sous-pages, un peu à la Notion, là c'est juste le bordel sur la
// sidebar »): a tree of documents, the pages at the top only, what is being built first, then the newest; a page's
// sub-pages unfold under it with its chevron; the settled ones under « N earlier », folded; a page deleted from its
// own screen, asked once in place, never one of weevils' own.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { BandPage, Snapshot } from '../../shared/api.ts'

const deleted: string[] = []
let refuse = false
vi.mock('./data.ts', () => ({
  call: async (method: string, path: string) => {
    if (path.startsWith('/api/github/repos')) return { repos: [] }
    if (path === '/api/factory') return { machines: [], intelligence: [] }
    throw new Error(`unexpected ${method} ${path}`)
  },
}))
vi.mock('../../src/api', () => ({
  api: {
    deletePage: async (slug: string) => { if (refuse) throw new Error('no'); deleted.push(slug); return { ok: true } },
  },
}))
localStorage.setItem('weevils-language', 'en')
for (let p: object | null = HTMLElement.prototype; p; p = Object.getPrototypeOf(p)) if (Object.hasOwn(p, 'animate')) delete (p as { animate?: unknown }).animate

const { PagesSection } = await import('./pages.tsx')
const { FactorySection } = await import('./factory.tsx')
const { PageDelete } = await import('../../src/ui/page-delete.tsx')
const { Ctx } = await import('../../src/ui/app-context.tsx')

const band: BandPage[] = [
  { slug: 'pick-a-server', title: 'Pick a server', kind: 'proposal', path: '/p/proposal/pick-a-server', state: 'waits', count: 3, at: 5 },
  { slug: 'a-clock', title: 'A clock', kind: 'preview', path: '/p/preview/a-clock', session: 's1', state: 'building', at: 4 },
  { slug: 'audit', title: 'Security audit', kind: 'report', path: '/p/report/audit', at: 3 },
  { slug: 'audit-server', title: 'The server', kind: 'report', path: '/p/report/audit-server', parent: 'audit', at: 3 },
  { slug: 'audit-app', title: 'The app', kind: 'report', path: '/p/report/audit-app', parent: 'audit', at: 2 },
  { slug: 'old-plan', title: 'Old plan', kind: 'report', path: '/p/report/old-plan', at: 2, earlier: true },
  { slug: 'night-1', title: 'Night lens, 1 December', kind: 'report', path: '/p/report/night-1', at: 1, earlier: true },
  { slug: 'requests', title: 'Requests', kind: 'report', path: '/p/report/requests', at: 6, builtin: true },
]
const snap = { version: 1, now: 1, sessions: [], machines: [], optimizers: [], pageBand: band, projects: [], pinnedRepos: [], hiddenProjects: [], sideDrawers: {} } as unknown as Snapshot

let root: Root
let host: HTMLDivElement
const opened: unknown[] = []
let backs = 0
beforeEach(() => {
  opened.length = 0
  deleted.length = 0
  refuse = false
  backs = 0
  localStorage.setItem('weevils-collapsed', JSON.stringify({ __factory: false, __factory_pages: false }))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const mount = async (node: React.ReactNode) => {
  const ctx = { snap, colors: {}, now: 1, push: () => {}, back: () => void backs++, refresh: () => {} } as never
  await act(async () => root.render(<Ctx.Provider value={ctx}>{node}</Ctx.Provider>))
  await act(async () => new Promise((r) => setTimeout(r, 0)))
}
const rows = () => [...host.querySelectorAll<HTMLElement>('.nx-row.nx-sub:not(.nx-more)')].map((r) => [
  r.querySelector('.nx-row-title')?.textContent, r.querySelector('.nx-row-sub')?.textContent ?? '', r.classList.contains('tone') ? 'tone' : '',
])
const click = async (el: Element | null | undefined) => { await act(async () => (el as HTMLElement).click()) }

it('shows the pages at the top only, a choice then what is being built first; sub-pages folded under their page; the settled ones under « N earlier »', async () => {
  await mount(<PagesSection snap={snap} page={(p) => void opened.push(p)} openSlugs={new Set()} />)
  expect(rows()).toEqual([
    ['Pick a server', '3 options, one recommended', ''],
    ['A clock', 'Being built', ''],
    ['Security audit', '', ''],
    ['Requests', '', ''],
  ])
  // A choice holds nothing up: no tone, no « waits » mark, no « ? ».
  expect(host.textContent).not.toMatch(/wait|\?/)
  expect(host.querySelector('[data-i="waits"]')).toBeNull()
  // The audit's chevron unfolds its two sub-pages, under its name.
  const chev = host.querySelector<HTMLElement>('.nx-page-line .ch')!
  expect(chev.getAttribute('aria-expanded')).toBe('false')
  expect(chev.getAttribute('aria-label')).toBe('Show the 2 sub-pages of Security audit')
  await click(chev)
  expect(rows().map((r) => r[0])).toEqual(['Pick a server', 'A clock', 'Security audit', 'The server', 'The app', 'Requests'])
  expect([...host.querySelectorAll('.nx-run .nx-row-title')].map((r) => r.textContent)).toEqual(['The server', 'The app'])
  // Kept unfolded on this device.
  expect(JSON.parse(localStorage.getItem('weevils-collapsed') ?? '{}')['__pages/tree/audit']).toBe(false)
  await click(chev)
  expect(chev.getAttribute('aria-expanded')).toBe('false')
  const more = host.querySelector('.nx-more')!
  expect(more.textContent).toBe('2 earlier')
  await click(more)
  expect(rows().map((r) => r[0]).filter((t) => !t?.startsWith('The '))).toEqual(['Pick a server', 'A clock', 'Security audit', 'Requests', 'Old plan', 'Night lens, 1 December'])
  expect(host.querySelector('.nx-more')!.textContent).toBe('Hide earlier')
  // A tap opens the page: one made here in its studio, any other as a living link.
  await click([...host.querySelectorAll('.nx-row')].find((r) => r.textContent?.includes('A clock')))
  await click([...host.querySelectorAll('.nx-row')].find((r) => r.textContent?.includes('Security audit')))
  expect(opened).toEqual([{ kind: 'page-studio', slug: 'a-clock' }, { kind: 'webpage', path: '/p/report/audit', title: 'Security audit', pageKind: 'report' }])
})

it('draws the pages at the top in Your factory too, the settled ones behind its own fold', async () => {
  // Pages out of the side bar: a category of Your factory.
  const inFactory = { ...snap, sideDrawers: { pages: false } } as Snapshot
  await mount(<FactorySection snap={inFactory} colors={{}} page={(p) => void opened.push(p)} toBoss={() => {}} openSession={() => {}} />)
  const titles = () => [...host.querySelectorAll<HTMLElement>('.nx-fx-band .nx-row-title')].map((b) => b.textContent)
  const pages = titles().slice(titles().indexOf('Pages') + 1)
  expect(pages).toEqual(['Pick a server', 'A clock', 'Security audit', 'Requests', '2 earlier'])
  expect(host.querySelector('[aria-label="New page"]')).not.toBeNull()
})

it('deletes a page from its own screen, asked once in place; never one of weevils\' own', async () => {
  await mount(<><PageDelete slug="audit" /><span className="own"><PageDelete slug="requests" /></span></>)
  expect(host.querySelector('.own')?.innerHTML).toBe('')
  await click(host.querySelector('.page-delete'))
  expect(host.querySelector('.page-delete-ask')?.textContent).toBe('Delete this page?DeleteKeep it')
  expect(deleted).toEqual([])
  // Keep it: nothing happens, the key is back.
  await click([...host.querySelectorAll('.page-delete-ask button')].find((b) => b.textContent === 'Keep it'))
  expect(host.querySelector('.page-delete-ask')).toBeNull()
  await click(host.querySelector('.page-delete'))
  await click([...host.querySelectorAll('.page-delete-ask button')].find((b) => b.textContent === 'Delete'))
  await act(async () => new Promise((r) => setTimeout(r, 0)))
  expect(deleted).toEqual(['audit'])
  expect(backs).toBe(1)
})

it('says so when the delete did not go through, and the page stays', async () => {
  refuse = true
  await mount(<PageDelete slug="audit" />)
  await click(host.querySelector('.page-delete'))
  await click([...host.querySelectorAll('.page-delete-ask button')].find((b) => b.textContent === 'Delete'))
  await act(async () => new Promise((r) => setTimeout(r, 0)))
  expect(host.textContent).toContain('Couldn’t delete it, try again.')
  expect(backs).toBe(0)
})
