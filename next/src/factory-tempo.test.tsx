// @vitest-environment happy-dom
// Your factory's Tempo (factory.tsx TempoCells): the mode's name, four cells, one bar with the meter and the line, its
// two numbers, a dot per seat. A tap on a cell moves the line first and sets the mode a moment later (a second tap at
// once); a tap on the cell in use pauses; holding the bar shows every meter and the month's money.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LINE, TEMPO_MODES, type TempoMode, type TempoView } from '../../shared/tempo.ts'

const view = (mode: TempoMode): TempoView => ({
  mode, line: LINE[mode], main: 0, at: 1,
  meters: [
    { provider: 'claude', account: '', window: 'week', pct: 20, resetsAt: null, read: 'live', plan: 'Max 20x' },
    { provider: 'claude', account: '', window: 'five', pct: 8, resetsAt: null, read: 'live' },
    { provider: 'codex', account: '', window: 'week', pct: 3, resetsAt: null, read: 'estimated' },
  ],
  modes: Object.fromEntries(TEMPO_MODES.map((m) => [m, { line: LINE[m], seats: 2, today: 5 }])) as TempoView['modes'],
  seats: { total: 5, mode: 2, working: 2, machines: [] },
  priorities: {},
  money: { capUsd: 0, spentUsd: 0 },
})
const state: { held: { messageId: string; text: string; error: string }[]; started: string[]; v: TempoView; sets: TempoMode[]; caps: number[] } = { held: [], started: [], v: view('cruise'), sets: [], caps: [] }
vi.mock('../../src/api', () => ({
  api: {
    tempo: async () => state.v,
    heldStarts: async () => state.held,
    startHeld: async (id: string) => { state.started.push(id) },
    setTempo: async (mode: TempoMode) => {
      state.sets.push(mode)
      state.v = { ...state.v, mode, line: LINE[mode] }
      return state.v
    },
    setMoneyCap: async (usd: number) => {
      state.caps.push(usd)
      state.v = { ...state.v, money: { ...state.v.money, capUsd: usd } }
      return state.v
    },
  },
}))
localStorage.setItem('weevils-language', 'en')
for (let p: object | null = HTMLElement.prototype; p; p = Object.getPrototypeOf(p)) if (Object.hasOwn(p, 'animate')) delete (p as { animate?: unknown }).animate

const { TempoCells } = await import('./factory.tsx')
const { resetTempo } = await import('../../src/ui/tempo.tsx')
const { Ctx } = await import('../../src/ui/app-context.tsx')

let root: Root
let host: HTMLDivElement
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  resetTempo()
  state.v = view('cruise')
  state.held = []
  state.started = []
  state.sets = []
  state.caps = []
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  vi.useRealTimers()
  act(() => root.unmount())
  host.remove()
})
const ctx = { snap: { sessions: [], projects: [], machines: [], version: 1 }, colors: {}, now: 1, push: () => {}, back: () => {} } as never
const mount = async () => {
  await act(async () => root.render(<Ctx.Provider value={ctx}><TempoCells step={1} /></Ctx.Provider>))
  await act(async () => new Promise((r) => setTimeout(r, 0)))
}
const click = async (el: HTMLElement) => act(async () => void el.click())
it('one control offers Off, Automatic and Paused without a second settings page', async () => {
  state.v = view('max')
  await mount()
  expect(host.querySelectorAll('select, button')).toHaveLength(1)
  const choice = host.querySelector('select')!
  expect(choice.value).toBe('max')
  expect([...choice.options].map(x => x.textContent)).toEqual(['Off', 'Automatic', 'Paused'])
  for (const mode of ['off', 'pause', 'cruise']) {
    await act(async () => { choice.value = mode; choice.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(choice.value).toBe(mode)
  }
  expect(state.sets).toEqual(['off', 'pause', 'cruise'])
})
it('a held start explains when and starts the same request on tap', async () => {
  state.held = [{ messageId: 'message-123456789', text: 'Fix the header', error: 'Starts when your subscription has room.' }]
  await mount()
  expect(host.textContent).toContain(state.held[0].error)
  const start = [...host.querySelectorAll('button')].find(b => b.textContent === 'Start now')!
  // The button resets its background. Keep the gradient and its clipped text together on the label.
  expect(start.querySelector('span.living.lk-do')?.textContent).toBe('Start now')
  await click(start)
  expect(state.started).toEqual(['message-123456789'])
})
