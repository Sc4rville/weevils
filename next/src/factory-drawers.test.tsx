// @vitest-environment happy-dom
// An unpinned drawer (autonomous, pages) goes to Your factory exactly like an unpinned repo (2026-12-02): listed in
// Projects with the products, before « Add a project », drawn as a product's row (the factory's own tone, its colour
// on its mark only, dimmed with its switch off), never a loose band of its own colour under « + ». Its switch pins it
// back.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Snapshot } from '../../shared/api.ts'

const posts: { path: string; body: unknown }[] = []
vi.mock('./data.ts', () => ({
  call: async (method: string, path: string, body?: unknown) => {
    if (method === 'POST') { posts.push({ path, body }); return { ok: true } }
    if (path.startsWith('/api/github/repos')) return { repos: [] }
    if (path === '/api/factory') return { machines: [], intelligence: [] }
    throw new Error(`unexpected ${method} ${path}`)
  },
}))
vi.mock('../../src/api', () => ({ api: { tempo: async () => { throw new Error('no tempo here') } } }))
localStorage.setItem('weevils-language', 'en')
for (let p: object | null = HTMLElement.prototype; p; p = Object.getPrototypeOf(p)) if (Object.hasOwn(p, 'animate')) delete (p as { animate?: unknown }).animate

const { FactorySection, flipProject } = await import('./factory.tsx')
const { Ctx } = await import('../../src/ui/app-context.tsx')

const repo = (id: string) => ({ id, name: id, kind: 'repo', repos: [id], where: {}, lastActivityAt: 1 })
const snap = (drawers: Record<string, boolean>) => ({
  version: 1, now: 1, sessions: [], machines: [], optimizers: [], pageBand: [],
  projects: [repo('shop'), repo('notes')], pinnedRepos: ['shop'], hiddenProjects: [], sideDrawers: drawers,
}) as unknown as Snapshot

let root: Root
let host: HTMLDivElement
beforeEach(() => {
  posts.length = 0
  // Your factory and its Projects unfolded (false = unfolded in the app's key).
  localStorage.setItem('weevils-collapsed', JSON.stringify({ __factory: false, __factory_projects: false }))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  for (const id of ['drawer:autonomous', 'drawer:pages']) flipProject(id, null)
})
const mount = async (s: Snapshot) => {
  const ctx = { snap: s, colors: {}, now: 1, push: () => {}, back: () => {} } as never
  await act(async () => root.render(<Ctx.Provider value={ctx}><FactorySection snap={s} colors={{}} page={() => {}} toBoss={() => {}} openSession={() => {}} /></Ctx.Provider>))
  await act(async () => new Promise((r) => setTimeout(r, 0)))
}
/** Projects' rows in order, from its head to Sessions: a product or a drawer by its name, « + » for Add a project. */
const projectsList = () => {
  const bands = [...host.querySelectorAll<HTMLElement>('.nx-fx-band, .nx-row')]
  const names: string[] = []
  let inside = false
  for (const b of bands) {
    const title = b.querySelector('.nx-row-title')?.textContent ?? b.textContent ?? ''
    if (/^Projects/.test(title.trim())) { inside = true; continue }
    if (/^Sessions/.test(title.trim())) break
    if (!inside || !b.classList.contains('nx-fx-band')) continue
    names.push(b.classList.contains('nx-fx-project') ? title.trim() : '+')
  }
  return names
}
const row = (name: string) => [...host.querySelectorAll<HTMLElement>('.nx-fx-project')].find((b) => b.querySelector('.nx-row-title')?.textContent === name)!

it('unpinned, autonomous and pages are listed with the products in Projects, before « Add a project »', async () => {
  await mount(snap({ autonomous: false, pages: false }))
  const list = projectsList()
  expect(list).toContain('autonomous')
  expect(list).toContain('pages')
  expect(list.indexOf('+')).toBeGreaterThan(list.indexOf('pages'))
  expect(list.indexOf('+')).toBeGreaterThan(list.indexOf('autonomous'))
})

it('an unpinned drawer is drawn like an unpinned repo: the factory tone, dimmed, its switch off', async () => {
  await mount(snap({ autonomous: false, pages: false }))
  for (const name of ['autonomous', 'pages', 'notes']) {
    const r = row(name)
    expect(r.classList.contains('nx-fx-dim')).toBe(true)
    expect(r.querySelector('[role="switch"]')!.getAttribute('aria-checked')).toBe('false')
    // No band colour of its own: only its mark carries its colour.
    expect(r.style.getPropertyValue('--c')).toBe('')
  }
  expect(row('autonomous').style.getPropertyValue('--pc')).toBe('var(--h24)')
})

it('pinned, a drawer stays listed with its switch on; a tap on its switch takes it out, another brings it back', async () => {
  await mount(snap({ autonomous: true, pages: true }))
  const sw = () => row('pages').querySelector<HTMLButtonElement>('[role="switch"]')!
  expect(sw().getAttribute('aria-checked')).toBe('true')
  expect(row('pages').classList.contains('nx-fx-dim')).toBe(false)
  await act(async () => void sw().click())
  expect(sw().getAttribute('aria-checked')).toBe('false')
  expect(projectsList()).toContain('pages')
  await act(async () => void sw().click())
  expect(sw().getAttribute('aria-checked')).toBe('true')
  expect(posts.map((p) => p.body)).toEqual([{ id: 'pages', shown: false }, { id: 'pages', shown: true }])
})
