// @vitest-environment happy-dom
// autonomous and pages are each either a big coloured band of the side bar (pinned) or, out of it, a category of Your
// factory like Machines or Projects: the same band, the same fold, and the small pin in the column of « + » and « > »
// to put it back (2026-12-02: « ça devient une catégorie à part entière… quand tu épingles, ça prend une couleur
// attribuée et ça rentre dans les grosses colonnes, quand tu désépingles, ça se retransforme en ce petit truc »). The
// whole round trip, side bar pin → category → its pin → side bar, for both, with the server's answer in between.
// Since 2026-12-07 every category of Your factory has that same pin (« je veux le mettre sur toutes les catégories
// factory »): Machines, Intelligence, Projects and Sessions too, and a repo of Projects has it where its switch stood.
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

const { FactorySection, flipProject, drawerOn, drawerPinned, pinnedCategories, showDrawer, useFlips } = await import('./factory.tsx')
const { PinMark } = await import('./pin.tsx')
const { Ctx } = await import('../../src/ui/app-context.tsx')

const repo = (id: string) => ({ id, name: id, kind: 'repo', repos: [id], where: {}, lastActivityAt: 1 })
const snap = (drawers: Record<string, boolean>) => ({
  version: 1, now: 1, sessions: [], machines: [], optimizers: [], pageBand: [{ slug: 'board', title: 'My board', session: 's1' }],
  projects: [repo('shop'), repo('notes')], pinnedRepos: ['shop'], hiddenProjects: [], sideDrawers: drawers,
}) as unknown as Snapshot

/** The side bar's drawers, on the very rules main.tsx and pages.tsx draw them with: autonomous and pages there while
 *  drawerOn, their pin while drawerPinned, a tap on the pin → showDrawer(id, false); the other categories as main.tsx
 *  draws them, FactorySection alone (only) while pinned. */
function SideBarDrawers({ snap: s }: { snap: Snapshot }) {
  useFlips(s)
  return (
    <nav className="side">
      {(['autonomous', 'pages'] as const).map((id) => drawerOn(s, id) && (
        <section key={id} className={`side-${id}`}>{drawerPinned(s, id) && <PinMark name={id} onUnpin={() => showDrawer(id, false)} />}{id}</section>
      ))}
      {pinnedCategories(s).map((id) => (
        <div key={id} className={`side-${id}`}><FactorySection only={id} snap={s} colors={{}} page={() => {}} toBoss={() => {}} openSession={() => {}} /></div>
      ))}
    </nav>
  )
}
/** The categories with a fold (Tempo needs the server's tempo, absent here). */
const CATS = DRAWERS.filter((id) => id !== 'tempo')

let root: Root
let host: HTMLDivElement
let now: Snapshot
const opened: unknown[] = []
beforeEach(() => {
  posts.length = 0
  opened.length = 0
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
      <FactorySection snap={s} colors={{}} page={(p) => void opened.push(p)} toBoss={() => {}} openSession={() => {}}
        autos={[{ id: 'a1', title: 'Night lens', state: 'idle' } as never]} newAuto={() => void opened.push('new auto')} />
    </Ctx.Provider>,
  ))
  await act(async () => new Promise((r) => setTimeout(r, 0)))
}
/** The server took the last POST: the next snapshot carries it, as /api/factory/drawer does. */
const serverAnswers = async () => {
  const last = posts.at(-1)!.body as { id: Drawer; shown: boolean }
  await mount({ ...now, sideDrawers: { ...now.sideDrawers, [last.id]: last.shown } } as Snapshot)
}
/** Your factory's categories in order (its level bands): Machines, Intelligence, Projects, Sessions… */
const categories = () => [...host.querySelectorAll<HTMLElement>('.nx-fx-d1')].map((b) => (b.querySelector('.nx-row-title')?.textContent ?? '').trim())
/** Every band's title under Projects, up to Sessions. */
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
const NAME: Record<string, string> = { autonomous: 'Autonomous', pages: 'Pages', machines: 'Machines', intelligence: 'Intelligence', projects: 'Projects', sessions: 'Sessions' }
const head = (id: string) => [...host.querySelectorAll<HTMLElement>('nav ~ section .nx-fx-d1')].find((b) => b.querySelector('.nx-row-title')?.textContent === NAME[id])
const pinOf = (id: string) => head(id)!.querySelector<HTMLButtonElement>('button.nx-fx-pin')!
const inSideBar = (id: string) => !!host.querySelector(`.side-${id}`)

it('out of the side bar, every category is one of Your factory with the same pin, never rows of Projects', async () => {
  await mount(snap({ autonomous: false, pages: false }))
  expect(categories().slice(0, 6)).toEqual(['Machines', 'Intelligence', 'Projects', 'Sessions', 'Autonomous', 'Pages'])
  for (const id of CATS) {
    expect(projectsList()).not.toContain(id)
    expect(projectsList()).not.toContain(NAME[id])
    // The same band as Machines: a level band, its name folds it.
    expect(head(id)!.classList.contains('nx-fx-d1')).toBe(true)
    expect(head(id)!.querySelector('button.nx-fx-main')!.getAttribute('aria-expanded')).toBe(id === 'projects' ? 'true' : 'false')
    // The small pin, last in its band (the column of « + » and « > »), always there.
    const pin = pinOf(id)
    expect(pin.getAttribute('aria-label')).toBe(`Pin ${id}`)
    expect(pin.getAttribute('aria-pressed')).toBe('false')
    expect(pin.classList.contains('nx-pin-on')).toBe(false)
    expect(pin.closest('.chars')).not.toBeNull()
    expect(pin.closest('.chars')!.nextElementSibling).toBeNull()
  }
})

it('its fold opens what it holds: the automations, the pages, each with its « + »', async () => {
  await mount(snap({ autonomous: false, pages: false }))
  await act(async () => void head('autonomous')!.querySelector<HTMLButtonElement>('button.nx-fx-main')!.click())
  await act(async () => void head('pages')!.querySelector<HTMLButtonElement>('button.nx-fx-main')!.click())
  const titles = [...host.querySelectorAll('.nx-fx-d2 .nx-row-title')].map((e) => e.textContent)
  expect(titles).toContain('Night lens')
  expect(titles).toContain('My board')
  await act(async () => void [...host.querySelectorAll<HTMLElement>('.nx-fx-d2 .nx-fx-main')].find((b) => b.textContent === 'My board')!.click())
  await act(async () => void host.querySelector<HTMLButtonElement>('[aria-label="New automation"]')!.click())
  await act(async () => void host.querySelector<HTMLButtonElement>('[aria-label="New page"]')!.click())
  expect(opened[0]).toEqual({ kind: 'page-studio', slug: 'board' })
  expect(opened.slice(1)).toEqual(['new auto', { kind: 'pages-new' }])
})

it('pinned, a category is only its big band in the side bar: nothing of it in Your factory', async () => {
  await mount(snap(Object.fromEntries(CATS.map((id) => [id, true]))))
  for (const id of CATS) {
    expect(inSideBar(id)).toBe(true)
    expect(head(id)).toBeUndefined()
    expect(projectsList()).not.toContain(id)
  }
})

it('autonomous with no automation yet, left to its own rule, is a category too, one pin away from the side bar', async () => {
  await mount(snap({ pages: true }))
  expect(inSideBar('autonomous')).toBe(false)
  expect(head('autonomous')).toBeDefined()
  await act(async () => void pinOf('autonomous').click())
  expect(inSideBar('autonomous')).toBe(true)
  expect(head('autonomous')).toBeUndefined()
})

it('round trip, for every category: side bar pin → a category of Your factory → its pin → back in the side bar', async () => {
  await mount(snap(Object.fromEntries(CATS.map((id) => [id, true]))))
  for (const id of CATS) {
    await act(async () => void host.querySelector<HTMLElement>(`.side-${id} .nx-pin-tap`)!.click())
    expect(inSideBar(id)).toBe(false)
    expect(head(id)).toBeDefined()
    await serverAnswers()
    expect(inSideBar(id)).toBe(false)
    expect(head(id)).toBeDefined()
    await act(async () => void pinOf(id).click())
    expect(inSideBar(id)).toBe(true)
    expect(head(id)).toBeUndefined()
    await serverAnswers()
    expect(inSideBar(id)).toBe(true)
    expect(head(id)).toBeUndefined()
    expect(host.querySelector(`.side-${id} .nx-pin-tap`)).not.toBeNull()
  }
  expect(posts.map((p) => p.body)).toEqual(CATS.flatMap((id) => [{ id, shown: false }, { id, shown: true }]))
})

it('a category pinned in the side bar wears its own colour and the filled pin; Machines is in Your factory until pinned', async () => {
  await mount(snap({}))
  expect(inSideBar('machines')).toBe(false)
  await act(async () => void pinOf('machines').click())
  const band = host.querySelector<HTMLElement>('.side-machines section.nx-fx-side')!
  expect(band.style.getPropertyValue('--c')).toBe('var(--p8)')
  const pin = band.querySelector<HTMLElement>('.nx-pin-tap')!
  expect(pin.getAttribute('aria-label')).toBe('Unpin machines')
  expect(pin.classList.contains('nx-pin-on')).toBe(true)
})

it('a repo of Projects has the pin where its switch stood: filled while in the side bar, one tap takes it out or back', async () => {
  await mount(snap({}))
  const pinOfRepo = (name: string) => host.querySelector<HTMLButtonElement>(`button.nx-fx-row-pin[aria-label$=" ${name}"]`)!
  expect(host.querySelector('nav ~ section [role="switch"][aria-label$="in the side bar"]')).toBeNull()
  expect(pinOfRepo('shop').getAttribute('aria-pressed')).toBe('true')
  expect(pinOfRepo('shop').getAttribute('aria-label')).toBe('Unpin shop')
  expect(pinOfRepo('notes').getAttribute('aria-pressed')).toBe('false')
  await act(async () => void pinOfRepo('shop').click())
  expect(posts.at(-1)).toEqual({ path: '/api/factory/project', body: { id: 'shop', repos: ['shop'], shown: false } })
  expect(pinOfRepo('shop').getAttribute('aria-pressed')).toBe('false')
  await act(async () => void pinOfRepo('notes').click())
  expect(posts.at(-1)).toEqual({ path: '/api/factory/project', body: { id: 'notes', repos: ['notes'], shown: true } })
  expect(pinOfRepo('notes').getAttribute('aria-pressed')).toBe('true')
})
