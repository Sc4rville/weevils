// @vitest-environment happy-dom
// The side bar beside the screen it pushed (next/src/main.tsx SideBar, useSidePush): on a computer nothing covers that
// screen while the bar is open, so its thread scrolls and the recent strip's « + » unfolds at the first click
// (2026-12-17, « il faut que tout puisse se passer avec la sidebar à côté »). On a phone, where the screen slid mostly
// off, a tap on what is left of it closes the bar. The real pointer and wheel run: reports' rig (beside.mjs).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Session, Snapshot } from '../shared/api.ts'

vi.mock('react-dom/client', async (orig) => {
  const real = await orig<typeof import('react-dom/client')>()
  return { ...real, createRoot: (el: Element | null, ...rest: []) => (el ? real.createRoot(el, ...rest) : { render() {}, unmount() {} }) }
})
vi.mock('../next/src/worker.ts', () => ({ registerWorker() {}, useWorker: () => null }))
vi.mock('../next/src/fresh.ts', () => ({ keepFresh() {}, freshNow() {} }))
vi.mock('../src/api', () => ({ api: {} }))
vi.mock('../next/src/data.ts', async (orig) => {
  const real = await orig<typeof import('../next/src/data.ts')>()
  return { ...real, call: () => Promise.resolve({ sites: [] }) }
})

localStorage.setItem('weevils-language', 'en')
const { MotionGlobalConfig, motionValue } = await import('motion/react')
MotionGlobalConfig.skipAnimations = true
const { SideBar, RecentStrip } = await import('../next/src/main.tsx')
const { Ctx } = await import('../src/ui/app-context.tsx')

const NOW = Date.now()
const s = (id: string, title: string, over: Partial<Session> = {}): Session => ({ id, projectId: 'shop', title, status: 'done', cwd: '/p/shop', openedAt: NOW, lastActivityAt: NOW, subagents: [], ...over }) as Session
const snap = {
  version: 1, now: NOW, machines: [], projects: [{ id: 'shop', name: 'shop', kind: 'repo', repos: ['shop'], where: {}, lastActivityAt: NOW }],
  sessions: [s('a', 'Faster checkout', { status: 'working' }), s('b', 'Black Friday banner'), s('c', 'Fix the RSS feed')],
  main: [], config: { userName: '', exposeDomain: '', publicHost: '' }, pinnedRepos: ['shop'], optimizers: [], pageBand: [],
} as unknown as Snapshot

let root: Root
let host: HTMLElement
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

function draw(beside: boolean, closed: () => void) {
  const ctx = { snap, now: NOW, offline: false, colors: { shop: 'p4' }, push: () => {}, replace: () => {}, back: () => {}, home: () => {}, expanded: null, setExpanded: () => {}, h24Open: false, setH24Open: () => {}, theme: 'light', setTheme: () => {}, refresh: () => {}, logout: () => {} }
  act(() => root.render(
    <Ctx.Provider value={ctx as never}>
      <SideBar x={motionValue<number | string>(0)} beside={beside} snap={snap} colors={{ shop: 'p4' }} current={null} open={() => {}} close={closed} page={() => {}} openPages={new Set()} />
      <main className="pushed">
        <RecentStrip snap={snap} s={snap.sessions[1]} color="var(--p4)" safeT={0} colors={{ shop: 'p4' }} onPull={() => {}} />
        <div className="thread" style={{ height: '200px', overflowY: 'auto' }}><div style={{ height: '2000px' }} /></div>
      </main>
    </Ctx.Provider>,
  ))
}

it('on a computer nothing covers the screen beside the open bar: one click on « + » unfolds the other conversations', () => {
  const closed = vi.fn()
  draw(true, closed)
  expect(host.querySelector('.nx-side')).not.toBeNull()
  expect(host.querySelector('.nx-scrim')).toBeNull()
  act(() => host.querySelector<HTMLButtonElement>('.nx-recent-more')!.click())
  expect([...host.querySelectorAll('.nx-recent-row')].map((r) => r.textContent)).toEqual(['Faster checkout', 'Fix the RSS feed'])
  // The thread beside it scrolls, and the bar stays open.
  const thread = host.querySelector<HTMLElement>('.thread')!
  thread.scrollTop = 300
  thread.dispatchEvent(new WheelEvent('wheel', { deltaY: -200, bubbles: true }))
  expect(thread.scrollTop).toBe(300)
  expect(closed).not.toHaveBeenCalled()
})

it('on a phone, a tap on what is left of the pushed screen closes the bar', () => {
  const closed = vi.fn()
  draw(false, closed)
  act(() => host.querySelector<HTMLElement>('.nx-scrim')!.click())
  expect(closed).toHaveBeenCalledOnce()
})

it('the unfolded list holds every other conversation, a page at a time as it scrolls', () => {
  const many = { ...snap, sessions: Array.from({ length: 40 }, (_, i) => s(`m${i}`, `Session ${i}`, { lastActivityAt: NOW - i })) } as Snapshot
  const ctx = { snap: many, now: NOW, offline: false, colors: {}, push: () => {}, replace: () => {}, back: () => {}, home: () => {}, expanded: null, setExpanded: () => {}, h24Open: false, setH24Open: () => {}, theme: 'light', setTheme: () => {}, refresh: () => {}, logout: () => {} }
  act(() => root.render(<Ctx.Provider value={ctx as never}><RecentStrip snap={many} s={many.sessions[0]} color="var(--p4)" safeT={0} colors={{}} onPull={() => {}} /></Ctx.Provider>))
  act(() => host.querySelector<HTMLButtonElement>('.nx-recent-more')!.click())
  expect(host.querySelectorAll('.nx-recent-row')).toHaveLength(24)
  act(() => { host.querySelector('.nx-recent-scroll')!.dispatchEvent(new Event('scroll', { bubbles: true })) })
  expect(host.querySelectorAll('.nx-recent-row')).toHaveLength(39)
})
