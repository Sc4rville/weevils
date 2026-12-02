// @vitest-environment happy-dom
// An unpinned drawer (autonomous, pages) goes to Your factory and turns into a green band (2026-12-02, asked again and
// again): right under Your factory's name, folded or not, never buried at the end of Projects (where it sat after a
// dozen products and two folds, and was never seen), never dimmed. One tap on it (or on its pin) puts it back in the
// side bar; the whole round trip, side bar pin → Your factory band → side bar, for both drawers, with the server's
// answer in between.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Snapshot } from '../../shared/api.ts'
import { DRAWERS, type Drawer } from '../../shared/drawers.ts'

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

const { FactorySection, flipProject, drawerOn, drawerPinned, showDrawer, useFlips } = await import('./factory.tsx')
const { PinMark } = await import('./pin.tsx')
const { Ctx } = await import('../../src/ui/app-context.tsx')

const repo = (id: string) => ({ id, name: id, kind: 'repo', repos: [id], where: {}, lastActivityAt: 1 })
const snap = (drawers: Record<string, boolean>) => ({
  version: 1, now: 1, sessions: [], machines: [], optimizers: [], pageBand: [],
  projects: [repo('shop'), repo('notes')], pinnedRepos: ['shop'], hiddenProjects: [], sideDrawers: drawers,
}) as unknown as Snapshot

/** The side bar's two drawers, on the very rules main.tsx and pages.tsx draw them with: there while drawerOn, their
 *  pin while drawerPinned, a tap on the pin → showDrawer(id, false). */
function SideBarDrawers({ snap: s }: { snap: Snapshot }) {
  useFlips(s)
  return (
    <nav className="side">
      {DRAWERS.map((id) => drawerOn(s, id) && (
        <section key={id} className={`side-${id}`}>{drawerPinned(s, id) && <PinMark name={id} onUnpin={() => showDrawer(id, false)} />}{id}</section>
      ))}
    </nav>
  )
}

let root: Root
let host: HTMLDivElement
let now: Snapshot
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
  for (const id of DRAWERS) flipProject(`drawer:${id}`, null)
})
const mount = async (s: Snapshot) => {
  now = s
  const ctx = { snap: s, colors: {}, now: 1, push: () => {}, back: () => {} } as never
  await act(async () => root.render(
    <Ctx.Provider value={ctx}>
      <SideBarDrawers snap={s} />
      <FactorySection snap={s} colors={{}} page={() => {}} toBoss={() => {}} openSession={() => {}} />
    </Ctx.Provider>,
  ))
  await act(async () => new Promise((r) => setTimeout(r, 0)))
}
/** The server took the last POST: the next snapshot carries it, as /api/factory/drawer does. */
const serverAnswers = async () => {
  const last = posts.at(-1)!.body as { id: Drawer; shown: boolean }
  await mount({ ...now, sideDrawers: { ...now.sideDrawers, [last.id]: last.shown } } as Snapshot)
}
/** Projects' rows in order, from its head to Sessions: a product or a drawer by its name, « + » for Add a project. */
const projectsList = () => {
  const names: string[] = []
  let inside = false
  for (const b of host.querySelectorAll<HTMLElement>('.nx-fx-band')) {
    const title = (b.querySelector('.nx-row-title')?.textContent ?? '').trim()
    if (title === 'Projects') { inside = true; continue }
    if (title === 'Sessions') break
    if (inside) names.push(title || '+')
  }
  return names
}
const band = (id: string) => [...host.querySelectorAll<HTMLElement>('.nx-fx-drawer')].find((b) => b.querySelector('.nx-row-title')?.textContent === id)!
const inSideBar = (id: string) => !!host.querySelector(`.side-${id}`)

it('unpinned, autonomous and pages are green bands right under Your factory\'s name, seen without unfolding anything', async () => {
  // The person's real case: Your factory and Projects folded (nothing kept), a dozen products.
  localStorage.removeItem('weevils-collapsed')
  const many = Array.from({ length: 14 }, (_, i) => repo(`product${i}`))
  await mount({ ...snap({ autonomous: false, pages: false }), projects: many } as Snapshot)
  const rows = [...host.querySelectorAll<HTMLElement>('.nx-factory .nx-row')].map((b) => (b.querySelector('.nx-row-title')?.textContent ?? '').trim())
  expect(rows.slice(0, 3)).toEqual(['your factory', 'autonomous', 'pages'])
  for (const id of DRAWERS) expect(band(id).classList.contains('top')).toBe(true)
  // Unfolded, they are not listed a second time in Projects.
  localStorage.setItem('weevils-collapsed', JSON.stringify({ __factory: false, __factory_projects: false }))
  await act(async () => root.unmount())
  root = createRoot(host)
  await mount({ ...snap({ autonomous: false, pages: false }), projects: many } as Snapshot)
  for (const id of DRAWERS) expect(projectsList()).not.toContain(id)
  expect(host.querySelectorAll('.nx-fx-drawer')).toHaveLength(2)
})

it('pinned (or left to its own rule), a drawer stays in Projects, before « Add a project »', async () => {
  await mount(snap({ pages: true }))
  const list = projectsList()
  for (const id of DRAWERS) {
    expect(list).toContain(id)
    expect(list.indexOf('+')).toBeGreaterThan(list.indexOf(id))
  }
})

it('a green band at full strength: never dimmed, its pin always there to put it back', async () => {
  await mount(snap({ autonomous: false, pages: false }))
  for (const id of DRAWERS) {
    const b = band(id)
    expect(b.classList.contains('nx-fx-dim')).toBe(false)
    expect(b.classList.contains('top')).toBe(true)
    expect(b.querySelector('[role="switch"]')).toBeNull()
    const pin = b.querySelector<HTMLButtonElement>('button.nx-fx-pin')!
    expect(pin.getAttribute('aria-pressed')).toBe('false')
    expect(pin.getAttribute('aria-label')).toBe(`Pin ${id} to the side bar`)
    // The whole band is the gesture too.
    expect(b.querySelector('button.nx-fx-main')!.getAttribute('aria-label')).toBe(`Pin ${id} to the side bar`)
  }
})

it('round trip, for both drawers: side bar pin → a band in Your factory → a tap → back in the side bar', async () => {
  await mount(snap({ autonomous: true, pages: true }))
  for (const id of DRAWERS) {
    expect(inSideBar(id)).toBe(true)
    // Unpinned from the side bar's own pin: gone from it at once, a band in Your factory at once.
    await act(async () => void host.querySelector<HTMLElement>(`.side-${id} .nx-pin-tap`)!.click())
    expect(inSideBar(id)).toBe(false)
    expect(band(id).classList.contains('out')).toBe(true)
    await serverAnswers()
    expect(inSideBar(id)).toBe(false)
    expect(band(id).querySelector('.nx-fx-pin')!.getAttribute('aria-pressed')).toBe('false')
    // One tap on the band: back in the side bar, with its pin, at once and once the server has it.
    await act(async () => void band(id).querySelector<HTMLButtonElement>('button.nx-fx-main')!.click())
    expect(inSideBar(id)).toBe(true)
    await serverAnswers()
    expect(inSideBar(id)).toBe(true)
    expect(host.querySelector(`.side-${id} .nx-pin-tap`)).not.toBeNull()
    expect(band(id).querySelector('.nx-fx-pin')!.getAttribute('aria-pressed')).toBe('true')
  }
  expect(posts.map((p) => p.body)).toEqual([
    { id: 'autonomous', shown: false }, { id: 'autonomous', shown: true },
    { id: 'pages', shown: false }, { id: 'pages', shown: true },
  ])
})

it('on a phone (no hover, so no pin on the side bar), the band\'s lit pin takes it out, and its pin brings it back', async () => {
  await mount(snap({ autonomous: false, pages: true }))
  const pin = () => band('pages').querySelector<HTMLButtonElement>('button.nx-fx-pin')!
  expect(pin().getAttribute('aria-pressed')).toBe('true')
  // Pinned, the band itself does nothing: only its pin unpins.
  expect(band('pages').querySelector('button.nx-fx-main')).toBeNull()
  await act(async () => void pin().click())
  expect(inSideBar('pages')).toBe(false)
  await serverAnswers()
  await act(async () => void pin().click())
  expect(inSideBar('pages')).toBe(true)
  // autonomous, out, is pinned back by its pin alone too.
  await act(async () => void band('autonomous').querySelector<HTMLButtonElement>('button.nx-fx-pin')!.click())
  expect(inSideBar('autonomous')).toBe(true)
  expect(posts.map((p) => p.body)).toEqual([{ id: 'pages', shown: false }, { id: 'pages', shown: true }, { id: 'autonomous', shown: true }])
})
