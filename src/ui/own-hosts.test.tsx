// @vitest-environment happy-dom
// A weevils link written with another address of this same weevils (its public one, the new interface's) opens in
// place, in the app, never as a separate web page (2026-12-02: weevboss printed weevils.<domain>/p/report/…, the
// person was on next.<domain>, the tap left the app).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('../api', () => ({ api: {} }))
const { Rich } = await import('./bits')
const { Ctx } = await import('./app-context')
const { livingLink, appLink } = await import('./living-link')
const { noteOwnHosts, forgetOwnHosts, ownHosts } = await import('./own-hosts')

const REPORT = 'https://weevils.example.com/p/report/anti-fragile-weevils'
let root: Root
let host: HTMLElement

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  forgetOwnHosts()
  globalThis.fetch = (async () => new Response(JSON.stringify({ pages: [] }))) as typeof fetch
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  forgetOwnHosts()
})

it('knows the public address and the new interface’s from the snapshot config', () => {
  expect(livingLink(REPORT)).toBeUndefined()
  noteOwnHosts({ publicHost: 'Weevils.Example.com', nextUrl: 'https://next.example.com/' })
  expect(ownHosts()).toEqual([location.host.toLowerCase(), 'weevils.example.com', 'next.example.com'])
  expect(livingLink(REPORT)).toEqual({ kind: 'report', slug: 'anti-fragile-weevils', path: '/p/report/anti-fragile-weevils' })
  expect(livingLink('https://next.example.com/p/opportunities/leads')?.path).toBe('/p/opportunities/leads')
  expect(appLink('https://weevils.example.com/#s=431a560f')).toEqual({ kind: 'session', id: '431a560f' })
  // Anyone else's address stays a link out.
  expect(livingLink('https://elsewhere.example/p/report/anti-fragile-weevils')).toBeUndefined()
  expect(appLink('https://elsewhere.example/#s=431a560f')).toBeUndefined()
  // A config without them, or a broken one, adds nothing.
  noteOwnHosts({ publicHost: '', nextUrl: 'not a url' })
  noteOwnHosts(undefined)
  expect(ownHosts()).toHaveLength(3)
})

it('a tap on such a link in a message opens the page in the app', () => {
  noteOwnHosts({ publicHost: 'weevils.example.com' })
  const push = vi.fn()
  const ctx = { snap: { projects: [], sessions: [], config: {} }, push, refresh: () => {}, colors: {} }
  act(() => root.render(<Ctx.Provider value={ctx as never}><Rich text={`Pitch ready: [Anti-fragile weevils](${REPORT})`} /></Ctx.Provider>))
  const a = host.querySelector('a')!
  expect(a.className).toContain('living')
  expect(a.getAttribute('href')).toBe('/p/report/anti-fragile-weevils')
  expect(a.getAttribute('target')).toBeNull()
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
  act(() => void a.dispatchEvent(click))
  expect(click.defaultPrevented).toBe(true)
  expect(push).toHaveBeenCalledWith({ kind: 'webpage', path: '/p/report/anti-fragile-weevils', title: 'Anti-fragile weevils', pageKind: 'report' })
})
