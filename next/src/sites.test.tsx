// @vitest-environment happy-dom
// A project's running site inside the app (sites.tsx, server/site-proxy.ts): one quiet link inside its unfolded project to open it, and
// its page with the site filling it, sandboxed, on a phone's width.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Project, Snapshot } from '../../shared/api.ts'
import type { RunningSite } from '../../shared/sites.ts'

let list: RunningSite[] = []
const asked: string[] = []
vi.mock('./data.ts', () => ({ call: async (_m: string, url: string) => (asked.push(url), { sites: list }) }))
localStorage.setItem('weevils-language', 'en')
for (let p: object | null = HTMLElement.prototype; p; p = Object.getPrototypeOf(p)) if (Object.hasOwn(p, 'animate')) delete (p as { animate?: unknown }).animate

const { SiteRows, NextSitePage, sitesOf } = await import('./sites.tsx')
const { Ctx } = await import('../../src/ui/app-context.tsx')

const trading: Project = { id: 'trading', name: 'trading', kind: 'repo', repos: ['trading'], where: { trading: 'mac' }, lastActivityAt: 1 }
const site = (o: Partial<RunningSite> = {}): RunningSite => ({ id: 'mac:trading', name: 'trading', machine: 'mac', port: 5173, projectId: 'trading', open: '/?__wv=k5173.mac', ...o })
const snap = { version: 1, now: 1, sessions: [], machines: [], projects: [trading], optimizers: [], pageBand: [], config: {} } as unknown as Snapshot

let root: Root
let host: HTMLDivElement
const did: unknown[] = []
beforeEach(() => {
  did.length = 0
  asked.length = 0
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
/** Taps a link the way a finger does; says whether the app kept the browser from following it (then stops it here,
 *  the test page never leaves). */
const tap = async (a: HTMLAnchorElement): Promise<boolean> => {
  let kept = false
  const last = (e: Event) => ((kept = e.defaultPrevented), e.preventDefault())
  document.addEventListener('click', last)
  await act(async () => void a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  document.removeEventListener('click', last)
  return kept
}
const mount = async (el: React.ReactNode) => {
  const ctx = { snap, colors: { trading: 'p3' }, now: 1, push: (p: unknown) => void did.push(p), back: () => {} } as never
  await act(async () => root.render(<Ctx.Provider value={ctx}>{el}</Ctx.Provider>))
  await act(async () => new Promise((r) => setTimeout(r, 0)))
}

it('a project with nothing running has no site row', async () => {
  list = [site({ projectId: 'other' })]
  await mount(<SiteRows project={trading} page={(p) => void did.push(p)} />)
  expect(host.querySelector('.nx-site-row')).toBeNull()
  expect(asked).toEqual(['/api/web/sites'])
})

it('a running site gets one quiet link, in a link colour, no icon, opened in a tab of its own on the first tap', async () => {
  list = [site()]
  await mount(<SiteRows project={trading} page={(p) => void did.push(p)} />)
  const row = host.querySelector<HTMLAnchorElement>('a.nx-site-row')!
  expect(row.textContent).toBe('See the site')
  expect(row.querySelector('.living.lk-look')).not.toBeNull()
  expect(row.querySelector('svg')).toBeNull()
  expect(row.getAttribute('href')).toBe('/?__wv=k5173.mac')
  expect(row.target).toBe('_blank')
  expect(row.rel).toBe('noopener')
  // The browser follows the link itself: no page of the app.
  expect(await tap(row)).toBe(false)
  expect(did).toEqual([])
})

it('a project with a public site opens that site, not its preview, from the first tap (17 Dec, « ça click pas »)', async () => {
  list = [site({ url: 'https://shop.example.com/' })]
  await mount(<SiteRows project={trading} page={(p) => void did.push(p)} />)
  const row = host.querySelector<HTMLAnchorElement>('a.nx-site-row')!
  expect(row.getAttribute('href')).toBe('https://shop.example.com/')
  expect(row.target).toBe('_blank')
  expect(await tap(row)).toBe(false)
  expect(did).toEqual([])
})

it('in an iPhone home-screen app, a site with no public address opens as a page of the app (no tab to give it)', async () => {
  const nav = navigator as Navigator & { standalone?: boolean }
  Object.defineProperty(nav, 'standalone', { configurable: true, value: true })
  try {
    list = [site()]
    await mount(<SiteRows project={trading} page={(p) => void did.push(p)} />)
    const row = host.querySelector<HTMLAnchorElement>('a.nx-site-row')!
    expect(await tap(row)).toBe(true)
    expect(did).toEqual([{ kind: 'site', id: 'mac:trading' }])
  } finally {
    delete (nav as { standalone?: boolean }).standalone
  }
})

it('several sites of a project are told apart by name, the project’s own first', () => {
  const two = sitesOf([site({ id: 'mac:admin', name: 'admin', port: 3000 }), site()], trading)
  expect(two.map((s) => s.name)).toEqual(['trading', 'admin'])
})

it('its page fills with the site, sandboxed without weevils’ origin, phone-wide', async () => {
  list = [site()]
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
  await mount(<NextSitePage id="mac:trading" />)
  const frame = host.querySelector('iframe')!
  expect(frame.getAttribute('src')).toBe('/?__wv=k5173.mac')
  const sandbox = frame.getAttribute('sandbox')!.split(' ')
  expect(sandbox).toContain('allow-scripts')
  expect(sandbox).not.toContain('allow-same-origin')
  expect(frame.closest('.nx-site-frame')).not.toBeNull()
  // No fixed width anywhere: the frame is the page's width, whatever the screen.
  expect(frame.getAttribute('width')).toBeNull()
  expect(frame.getAttribute('style')).toBeNull()
  // While it loads it says so; once in, the words go.
  expect(host.textContent).toContain('Opening the site')
  await act(async () => frame.dispatchEvent(new Event('load')))
  expect(host.querySelector('.nx-site-opening')).toBeNull()
  // A tab of its own, if wanted: the same address, no Referer.
  const tab = host.querySelector<HTMLAnchorElement>('a[target="_blank"]')!
  expect(tab.getAttribute('href')).toBe('/?__wv=k5173.mac')
})

it('a site that stopped says so in a line, never an empty frame', async () => {
  list = []
  await mount(<NextSitePage id="mac:gone" />)
  expect(host.querySelector('iframe')).toBeNull()
  expect(host.textContent).toContain('isn’t running anymore')
})
