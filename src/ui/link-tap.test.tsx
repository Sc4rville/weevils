// @vitest-environment happy-dom
// A tap on a link in a message (2026-12-14, on an iPhone, weevils on its home screen: « wtf pk les liens click pas »,
// on [hpanel.hostinger.com](https://hpanel.hostinger.com) in weevboss's reply). Every kind of link written in a
// message, tapped in a rendered bubble: a link to another site opens (in a browser tab: a new tab; in an iPhone's
// home-screen app: followed in place, which iOS opens in Safari's sheet, since a new window is what it never opens);
// a session, For you and a page open in the app.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('../api', () => ({ api: {} }))
const { Prose } = await import('./bits')
const { Ctx } = await import('./app-context')
const { installOutLinks, iosHomeScreen, leavesApp, openOut } = await import('./out-link')

const REPLY = [
  "Voilà, ça prend 2 minutes :",
  '',
  '1. Va sur [hpanel.hostinger.com](https://hpanel.hostinger.com) et connecte-toi.',
  '2. Then [a session on the VPS](/#s=e9595ae5), [For you](/#foryou) and [the report](/p/report/link-taps).',
  '',
  '[The full chat](/t/01M9Y9G81KMG18T0BCTZP8ZQ01) and [the connector test chat](https://weevils.example.com/t/01M9Y6K6E73GZWE5CEWYJJV867).',
].join('\n')

let root: Root
let host: HTMLElement
let undo = () => undefined as void
const push = vi.fn()
const nav = navigator as Navigator & { standalone?: boolean }

function homeScreen(on: boolean) {
  Object.defineProperty(nav, 'standalone', { value: on, configurable: true })
}

beforeEach(() => {
  // A link followed in an earlier test really moved happy-dom's page: back on weevils' own address.
  ;(window as unknown as { happyDOM: { setURL: (u: string) => void } }).happyDOM.setURL('https://weevils.example.com/')
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  globalThis.fetch = (async () => new Response(JSON.stringify({ pages: [] }))) as typeof fetch
  push.mockReset()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  const ctx = { snap: { projects: [], sessions: [{ id: 'e9595ae5-0000-4000-8000-000000000000' }], config: {} }, push, refresh: () => {}, colors: {} }
  act(() => root.render(<Ctx.Provider value={ctx as never}><div className="msg band" data-mid="m1"><div className="in"><Prose text={REPLY} /></div></div></Ctx.Provider>))
})
afterEach(() => {
  undo()
  act(() => root.unmount())
  host.remove()
  homeScreen(false)
  vi.restoreAllMocks()
})

const link = (text: string) => [...host.querySelectorAll('a')].find((a) => a.textContent === text)!
/** A finger's tap, as the browser hands it to the page: a click that bubbles and can be cancelled. Then what the
 *  browser would do with it: follow it (no handler cancelled it), and where (the link's target once the tap is over). */
function tap(a: HTMLAnchorElement) {
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
  act(() => {
    a.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', isPrimary: true }))
    a.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', isPrimary: true }))
    a.dispatchEvent(click)
  })
  return { followed: !click.defaultPrevented, href: a.href, target: a.getAttribute('target') ?? '' }
}

it('on an iPhone home-screen app, a link to another site is followed in place (Safari’s sheet), never left asking for a new window', () => {
  homeScreen(true)
  expect(iosHomeScreen()).toBe(true)
  undo = installOutLinks()
  const a = link('Hostinger')
  expect(a.getAttribute('target')).toBe('_blank')
  const t = tap(a)
  expect(t.followed).toBe(true)
  expect(t.href).toBe('https://hpanel.hostinger.com/')
  expect(t.target).toBe('')
  expect(push).not.toHaveBeenCalled()
})

it('in a browser tab, the same link still opens in a new tab', () => {
  homeScreen(false)
  undo = installOutLinks()
  const t = tap(link('Hostinger'))
  expect(t.followed).toBe(true)
  expect(t.target).toBe('_blank')
})

it('a session, For you and a page open in the app, on the home screen as in a tab', () => {
  for (const on of [true, false]) {
    homeScreen(on)
    undo()
    undo = installOutLinks()
    push.mockReset()
    expect(tap(link('a session on the VPS')).followed).toBe(false)
    expect(push).toHaveBeenLastCalledWith({ kind: 'session', id: 'e9595ae5-0000-4000-8000-000000000000' })
    expect(tap(link('For you')).followed).toBe(false)
    expect(push).toHaveBeenLastCalledWith({ kind: 'foryou' })
    expect(tap(link('the report')).followed).toBe(false)
    expect(push).toHaveBeenLastCalledWith({ kind: 'webpage', path: '/p/report/link-taps', title: 'the report', pageKind: 'report' })
  }
})

it('a saved chat (« The full chat », weevboss’s links to it) opens in the app, never a tap that lands on nothing (16 Dec)', () => {
  for (const on of [true, false]) {
    homeScreen(on)
    undo()
    undo = installOutLinks()
    push.mockReset()
    const full = link('The full chat')
    expect(full.getAttribute('target')).toBeNull()
    expect(full.className).toContain('lk-look')
    expect(tap(full).followed).toBe(false)
    expect(push).toHaveBeenLastCalledWith({ kind: 'chat', id: '01M9Y9G81KMG18T0BCTZP8ZQ01', title: 'The full chat' })
    expect(tap(link('the connector test chat')).followed).toBe(false)
    expect(push).toHaveBeenLastCalledWith({ kind: 'chat', id: '01M9Y6K6E73GZWE5CEWYJJV867', title: 'the connector test chat' })
  }
})

it('opened from a tap’s own handler (For you’s post link, a session’s « open the page »): Safari’s sheet there, a tab elsewhere', () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const clicked: string[] = []
  const spy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push(`${this.href} ${this.getAttribute('target') ?? ''}`.trim())
  })
  homeScreen(true)
  openOut('https://hpanel.hostinger.com')
  expect(clicked).toEqual(['https://hpanel.hostinger.com/'])
  expect(open).not.toHaveBeenCalled()
  homeScreen(false)
  openOut('https://hpanel.hostinger.com')
  expect(open).toHaveBeenCalledWith('https://hpanel.hostinger.com', '_blank', 'noopener')
  expect(clicked).toHaveLength(1)
  spy.mockRestore()
})

it('only another site leaves the app', () => {
  expect(leavesApp('https://hpanel.hostinger.com', 'https://weevils.example.com/')).toBe(true)
  expect(leavesApp('/p/report/x', 'https://weevils.example.com/')).toBe(false)
  expect(leavesApp('https://weevils.example.com/#s=abcd1234', 'https://weevils.example.com/')).toBe(false)
  expect(leavesApp('mailto:a@b.c', 'https://weevils.example.com/')).toBe(false)
  expect(leavesApp('exp://192.168.1.2:8081', 'https://weevils.example.com/')).toBe(false)
})
