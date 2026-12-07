// @vitest-environment happy-dom
// Your factory › Intelligence: every band has its switch, Claude's too (2026-12-07: « the Claude band has no on/off
// switch, unlike every other band »). The only AI switched on keeps its switch on and locked, and says why in a word.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Snapshot } from '../../shared/api.ts'
import type { FactoryIntel } from '../../shared/your-factory.ts'

const posts: { path: string; body: unknown }[] = []
const view = vi.hoisted(() => ({ intelligence: [] as unknown[] }))
vi.mock('./data.ts', () => ({
  call: async (method: string, path: string, body?: unknown) => {
    if (method === 'POST') { posts.push({ path, body }); return { ok: true } }
    if (path === '/api/factory') return { machines: [], intelligence: view.intelligence }
    throw new Error(`unexpected ${method} ${path}`)
  },
}))
vi.mock('../../src/api', () => ({ api: { tempo: async () => { throw new Error('no tempo here') } } }))
localStorage.setItem('weevils-language', 'en')
for (let p: object | null = HTMLElement.prototype; p; p = Object.getPrototypeOf(p)) if (Object.hasOwn(p, 'animate')) delete (p as { animate?: unknown }).animate

const { FactorySection } = await import('./factory.tsx')
const { Ctx } = await import('../../src/ui/app-context.tsx')

const sub = (id: string, name: string, over: Partial<FactoryIntel> = {}): FactoryIntel =>
  ({ id, kind: 'subscription', brand: id === 'claude' ? 'claude' : 'openai', name, left: null, resetsAt: null, off: false, toggle: true, ...over })
const snap = { version: 1, now: 1, sessions: [], machines: [], optimizers: [], pageBand: [], projects: [], pinnedRepos: [], hiddenProjects: [], sideDrawers: {} } as unknown as Snapshot

let root: Root
let host: HTMLDivElement
beforeEach(() => {
  posts.length = 0
  // Your factory and its Intelligence unfolded (false = unfolded in the app's key), the « off » fold too.
  localStorage.setItem('weevils-collapsed', JSON.stringify({ __factory: false, __factory_intel: false, __factory_intel_off: false }))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const mount = async () => {
  const ctx = { snap, colors: {}, now: 1, push: () => {}, back: () => {} } as never
  await act(async () => root.render(
    <Ctx.Provider value={ctx}>
      <FactorySection snap={snap} colors={{}} page={() => {}} toBoss={() => {}} openSession={() => {}} />
    </Ctx.Provider>,
  ))
  await act(async () => new Promise((r) => setTimeout(r, 0)))
}
const band = (name: string) => [...host.querySelectorAll<HTMLElement>('.nx-fx-band')].find((b) => b.querySelector('.nx-row-title')?.textContent?.startsWith(name))!
const switchOf = (name: string) => band(name).querySelector<HTMLButtonElement>('button[role="switch"]')!

it('Claude has a switch like Codex; turning it off asks the server, nothing locked while the other AI is on', async () => {
  view.intelligence = [sub('claude', 'Claude', { plan: 'max' }), sub('codex', 'Codex')]
  await mount()
  expect(switchOf('Claude')).toBeTruthy()
  expect(switchOf('Claude').disabled).toBe(false)
  expect(switchOf('Codex').disabled).toBe(false)
  expect(host.textContent).not.toContain('Your only AI')
  await act(async () => switchOf('Claude').click())
  expect(posts).toEqual([{ path: '/api/factory/intelligence', body: { id: 'claude', off: true } }])
})

it('the only AI switched on keeps its switch on and locked, and says why', async () => {
  view.intelligence = [sub('claude', 'Claude', { only: true })]
  await mount()
  const s = switchOf('Claude')
  expect(s.getAttribute('aria-checked')).toBe('true')
  expect(s.disabled).toBe(true)
  expect(band('Claude').textContent).toContain('Your only AI')
  await act(async () => s.click())
  expect(posts).toEqual([])
})

it('the same rule for any band in that position: Claude off, Codex is the only one', async () => {
  view.intelligence = [sub('claude', 'Claude', { off: true }), sub('codex', 'Codex', { only: true })]
  await mount()
  expect(switchOf('Codex').disabled).toBe(true)
  expect(band('Codex').textContent).toContain('Your only AI')
  // Claude, off, folds behind « 1 off » and can be switched back on.
  expect(host.textContent).toContain('1 off')
  expect(switchOf('Claude').getAttribute('aria-checked')).toBe('false')
  await act(async () => switchOf('Claude').click())
  expect(posts).toEqual([{ path: '/api/factory/intelligence', body: { id: 'claude', off: false } }])
})
