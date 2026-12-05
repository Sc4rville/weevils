// @vitest-environment happy-dom
// Settings › « weevboss tourne sur » (prefs.tsx EngineLine, r1006): the engine weevboss is on now, named as people know
// it (Claude, ChatGPT, never Codex); a tap opens both, a connected one becomes weevboss's engine, one not connected
// opens its connection and nothing else.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Snapshot, Tool } from '../../shared/api.ts'

const net = vi.hoisted(() => ({ engine: [] as string[], setup: [] as string[] }))
vi.mock('../api', async (orig) => {
  const real = await orig<typeof import('../api')>()
  return { ...real, api: { ...real.api, bossEngine: vi.fn(async (e: string) => (net.engine.push(e), { ok: true, engine: e })) } }
})
vi.mock('./setup', () => ({ startSetup: vi.fn(async (b: string) => void net.setup.push(b)) }))
localStorage.setItem('weevils-language', 'fr')

const { EngineLine } = await import('./prefs.tsx')
const { Ctx } = await import('./app-context')

let root: Root
let host: HTMLDivElement
beforeEach(() => {
  net.engine = []
  net.setup = []
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const mount = async (bossEngine: Tool | undefined, connectedEngines: Tool[] | undefined) => {
  const snap = { bossEngine, connectedEngines, setup: { provider: bossEngine } } as unknown as Snapshot
  await act(async () => root.render(<Ctx.Provider value={{ snap } as never}><EngineLine /></Ctx.Provider>))
}
const rows = () => [...host.querySelectorAll<HTMLButtonElement>('button.row')]
const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()

it('the engine weevboss is on, by its people name', async () => {
  await mount('codex', ['claude', 'codex'])
  expect(text(rows()[0])).toContain('weevboss tourne sur')
  expect(text(rows()[0])).toContain('ChatGPT')
  expect(host.textContent).not.toContain('Codex')
})

it('a tap on the other connected engine switches weevboss to it', async () => {
  await mount('claude', ['claude', 'codex'])
  await act(async () => rows()[0].click())
  expect(rows()).toHaveLength(3)
  // The check mark (an icon) on the engine weevboss is on, none on the other.
  expect(rows()[1].querySelector('.st')?.innerHTML).toBeTruthy()
  expect(rows()[2].querySelector('.st')?.innerHTML).toBeFalsy()
  await act(async () => rows().find((r) => text(r).endsWith('ChatGPT'))!.click())
  expect(net.engine).toEqual(['codex'])
  expect(net.setup).toEqual([])
  expect(text(rows()[0])).toContain('ChatGPT')
})

it('an engine not connected: the tap opens its connection, weevboss does not move', async () => {
  await mount('claude', ['claude'])
  await act(async () => rows()[0].click())
  const gpt = rows().find((r) => text(r).includes('ChatGPT'))!
  expect(text(gpt)).toContain('connecter')
  await act(async () => gpt.click())
  expect(net.setup).toEqual(['codex'])
  expect(net.engine).toEqual([])
})

it('nothing connected yet: the line offers to connect, no engine is named as weevboss\'s', async () => {
  await mount(undefined, [])
  expect(text(rows()[0])).toContain('connecter')
  expect(host.textContent).not.toMatch(/Claude|ChatGPT/)
})

it('connected once but signed out on this machine: the tap opens its sign-in', async () => {
  const snap = { bossEngine: 'claude', connectedEngines: ['claude', 'codex'], setup: { provider: 'claude', claude: true, codex: false } } as unknown as Snapshot
  await act(async () => root.render(<Ctx.Provider value={{ snap } as never}><EngineLine /></Ctx.Provider>))
  await act(async () => rows()[0].click())
  await act(async () => rows().find((r) => text(r).includes('ChatGPT'))!.click())
  expect(net.setup).toEqual(['codex'])
  expect(net.engine).toEqual([])
})

it('an older weevilsd (no engines in the snapshot): no line', async () => {
  await mount(undefined, undefined)
  expect(rows()).toEqual([])
})
