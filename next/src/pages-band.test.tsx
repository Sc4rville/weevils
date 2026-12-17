// @vitest-environment happy-dom
// The pages band and Your factory's Pages (2026-12-17, « rends le concept de pages beaucoup plus smart », « les pages,
// on ne peut pas les supprimer »): what waits on the person first, in its band's tone with one line saying so, then
// what is being built, then the newest; the settled ones under « N earlier », folded; a page deleted from its own
// screen, asked once in place, never one of weevils' own.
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
    tempo: async () => { throw new Error('no tempo here') },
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
  { slug: 'old-plan', title: 'Old plan', kind: 'proposal', path: '/p/proposal/old-plan', at: 2, earlier: true },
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

it('shows what waits first in its tone, what is being built, the newest; the settled ones folded under « N earlier »', async () => {
  await mount(<PagesSection snap={snap} page={(p) => void opened.push(p)} openSlugs={new Set()} />)
  expect(rows()).toEqual([
    ['Pick a server', '3 choices wait for you', 'tone'],
    ['A clock', 'Being built', ''],
    ['Security audit', '', ''],
    ['Requests', '', ''],
  ])
  const more = host.querySelector('.nx-more')!
  expect(more.textContent).toBe('2 earlier')
  await click(more)
  expect(rows().map((r) => r[0])).toEqual(['Pick a server', 'A clock', 'Security audit', 'Requests', 'Old plan', 'Night lens, 1 December'])
  expect(host.querySelector('.nx-done-scroll')?.textContent).toContain('Old plan')
  expect(host.querySelector('.nx-more')!.textContent).toBe('Hide earlier')
  // A tap opens the page: one made here in its studio, any other as a living link.
  await click([...host.querySelectorAll('.nx-row')].find((r) => r.textContent?.includes('A clock')))
  await click([...host.querySelectorAll('.nx-row')].find((r) => r.textContent?.includes('Security audit')))
  expect(opened).toEqual([{ kind: 'page-studio', slug: 'a-clock' }, { kind: 'webpage', path: '/p/report/audit', title: 'Security audit', pageKind: 'report' }])
})

it('draws the same order in Your factory, the settled ones behind its own fold', async () => {
  // Pages out of the side bar: a category of Your factory.
  const inFactory = { ...snap, sideDrawers: { pages: false } } as Snapshot
  await mount(<FactorySection snap={inFactory} colors={{}} page={(p) => void opened.push(p)} toBoss={() => {}} openSession={() => {}} />)
  const titles = () => [...host.querySelectorAll<HTMLElement>('.nx-fx-band .nx-row-title')].map((b) => b.textContent)
  const pages = titles().slice(titles().indexOf('Pages') + 1)
  expect(pages).toEqual(['Pick a server', 'A clock', 'Security audit', 'Requests', '2 earlier'])
  expect(host.querySelector('[aria-label="New page"]')).not.toBeNull()
  expect(host.textContent).toContain('3 choices wait for you')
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
