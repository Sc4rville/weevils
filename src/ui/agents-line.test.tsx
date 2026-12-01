// @vitest-environment happy-dom
// Settings › Agents (prefs.tsx AgentsLine): how agents work on every machine, one line, its value on the right; a tap
// switches it. As root: locked to asking, nothing to tap. (Until 2026-12-01: two words in Your factory › Intelligence.)
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AgentsChoice } from '../../shared/api.ts'

const net = vi.hoisted(() => ({ calls: [] as boolean[] }))
vi.mock('../api', async (orig) => {
  const real = await orig<typeof import('../api')>()
  return { ...real, api: { ...real.api, agentsAsk: vi.fn(async (ask: boolean) => (net.calls.push(ask), { ok: true })) } }
})
localStorage.setItem('weevils-language', 'fr')

const { AgentsLine } = await import('./prefs.tsx')

let root: Root
let host: HTMLDivElement
beforeEach(() => {
  net.calls = []
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const mount = async (agents: AgentsChoice) => act(async () => root.render(<AgentsLine agents={agents} />))
const row = () => host.querySelector<HTMLButtonElement>('button.row')!

it('on their own by default: « Agents   agissent seuls », one line', async () => {
  await mount({ ask: false })
  expect(row().textContent).toContain('agents')
  expect(row().textContent).toContain('agissent seuls')
  expect(row().disabled).toBe(false)
})

it('a tap switches it for every machine, and back', async () => {
  await mount({ ask: false })
  await act(async () => row().click())
  expect(net.calls).toEqual([true])
  expect(row().textContent).toContain('te demandent d’abord')
  await act(async () => row().click())
  expect(net.calls).toEqual([true, false])
  expect(row().textContent).toContain('agissent seuls')
})

it('as root: locked to asking, with why, and nothing to tap', async () => {
  await mount({ ask: true, locked: 'root' })
  expect(row().disabled).toBe(true)
  expect(row().textContent).toContain('te demandent d’abord')
  expect(row().getAttribute('aria-label')).toBe('weevils tourne en root ici : Claude Code y demande toujours avant d’agir.')
  await act(async () => row().click())
  expect(net.calls).toEqual([])
})
