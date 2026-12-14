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
const state: { v: TempoView; sets: TempoMode[]; caps: number[] } = { v: view('cruise'), sets: [], caps: [] }
vi.mock('../../src/api', () => ({
  api: {
    tempo: async () => state.v,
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
  resetTempo()
  state.v = view('cruise')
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
const cells = () => [...host.querySelectorAll<HTMLButtonElement>('.nx-fx-cell')]
const click = async (el: HTMLElement) => act(async () => void el.click())
const tick = () => host.querySelector<HTMLElement>('.nx-tp-gauge .nx-tp-tick')!

it('three words and two numbers: the mode, four cells lit up to it, the bar’s meter and line, a dot per seat', async () => {
  await mount()
  expect(cells().map((c) => c.getAttribute('aria-label'))).toEqual(['Standby', 'Cruise', 'Turbo', 'Max'])
  expect(cells().map((c) => c.classList.contains('on'))).toEqual([true, true, false, false])
  expect(host.querySelector('.nx-tp-mode')!.textContent).toBe('Cruise')
  expect(host.querySelector('.nx-tp-gauge .nx-tp-nums')!.textContent).toBe('20%week50%')
  expect(host.querySelector<HTMLElement>('.nx-tp-gauge .nx-tp-used')!.style.width).toBe('20%')
  expect(host.querySelector<HTMLElement>('.nx-tp-gauge .nx-tp-room')!.style.width).toBe('30%')
  expect(tick().style.left).toBe('50%')
  const dots = [...host.querySelectorAll('.nx-tp-seats i')]
  expect(dots.map((d) => d.classList.contains('on'))).toEqual([true, true, false, false, false])
  // Nothing locked, no paragraph: no hint line, no « opens with ».
  expect(host.querySelector('.nx-fx-hint')).toBeNull()
  expect(host.textContent).not.toMatch(/tokens|GB|opens/i)
})

it('a tap on a cell moves the line on the bar first, then sets the mode; a second tap sets it at once', async () => {
  await mount()
  vi.useFakeTimers()
  await click(cells()[2])
  expect(tick().style.left).toBe('75%')
  expect(host.querySelector('.nx-tp-mode')!.textContent).toBe('Turbo')
  expect(cells()[2].classList.contains('preview')).toBe(true)
  expect(state.sets).toEqual([])
  await act(async () => void vi.advanceTimersByTime(2000))
  expect(state.sets).toEqual(['turbo'])
  await click(cells()[3])
  await click(cells()[3])
  expect(state.sets).toEqual(['turbo', 'max'])
})

it('a tap on the cell in use pauses at once; during a preview it goes back to the mode in use', async () => {
  await mount()
  vi.useFakeTimers()
  await click(cells()[3])
  await click(cells()[1])
  expect(tick().style.left).toBe('50%')
  await act(async () => void vi.advanceTimersByTime(3000))
  expect(state.sets).toEqual([])
  await click(cells()[1])
  expect(state.sets).toEqual(['pause'])
})

it('holding the bar shows one bar per meter, an unreadable one says so in one word, and the month’s money', async () => {
  await mount()
  vi.useFakeTimers()
  const gauge = host.querySelector<HTMLElement>('.nx-tp-gauge')!
  await act(async () => {
    gauge.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    vi.advanceTimersByTime(500)
  })
  const rows = [...host.querySelectorAll('.nx-tp-meter .nx-tp-nums')].map((r) => r.textContent)
  expect(rows).toEqual(['8%Claude · 5 h50%', '3% estimatedCodex · week50%'])
  expect(host.querySelector('.nx-tp-money')!.textContent).toContain('$0 of $0 this month')
  // The cap starts at 0: it can only go up, by the person's tap.
  const [less, more] = [...host.querySelectorAll<HTMLButtonElement>('.nx-tp-money button')]
  expect(less.disabled).toBe(true)
  await click(more)
  expect(state.caps).toEqual([10])
})
