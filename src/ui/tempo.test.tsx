// @vitest-environment happy-dom
// Tempo in the app (src/ui/tempo.tsx): a repo's priority star cycles Normal → Focus → Hold; the classic Settings line
// cycles the five modes; the meters come in the bar's order.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LINE, TEMPO_MODES, type Priority, type TempoMode, type TempoView } from '../../shared/tempo.ts'

const NOW = 1_800_000_000_000
const view = (mode: TempoMode, priorities: Record<string, Priority> = {}): TempoView => ({
  mode, line: LINE[mode], main: 1, at: NOW,
  meters: [
    { provider: 'codex', account: '', window: 'week', pct: 3, resetsAt: null, read: 'live' },
    { provider: 'claude', account: '', window: 'week', pct: 30, resetsAt: null, read: 'live' },
    { provider: 'claude', account: '', window: 'fable', pct: 10, resetsAt: null, read: 'live' },
    { provider: 'claude', account: '', window: 'five', pct: 12, resetsAt: null, read: 'live' },
  ],
  modes: Object.fromEntries(TEMPO_MODES.map((m) => [m, { line: LINE[m], seats: 2, today: 5 }])) as TempoView['modes'],
  seats: { total: 4, mode: 2, working: 1, machines: [] },
  priorities,
  money: { capUsd: 0, spentUsd: 0 },
})
const state: { v: TempoView; calls: unknown[][] } = { v: view('cruise'), calls: [] }
vi.mock('../api', () => ({
  api: {
    tempo: async () => state.v,
    setTempo: async (mode: TempoMode) => {
      state.calls.push(['mode', mode])
      state.v = { ...state.v, mode, line: LINE[mode] }
      return state.v
    },
    setPriority: async (repo: string, p: Priority) => {
      state.calls.push(['priority', repo, p])
      const priorities = { ...state.v.priorities }
      if (p === 'normal') delete priorities[repo]
      else priorities[repo] = p
      state.v = { ...state.v, priorities }
      return state.v
    },
  },
}))
localStorage.setItem('weevils-language', 'en')
for (let p: object | null = HTMLElement.prototype; p; p = Object.getPrototypeOf(p)) if (Object.hasOwn(p, 'animate')) delete (p as { animate?: unknown }).animate

const { PriorityStar, TempoLine, metersInOrder, modeAfterTap, nextMode, resetTempo, usd } = await import('./tempo')
const { Ctx } = await import('./app-context')

let root: Root
let host: HTMLDivElement
beforeEach(() => {
  resetTempo()
  state.v = view('cruise')
  state.calls = []
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const ctx = { snap: { sessions: [], projects: [], machines: [], version: 1 }, colors: {}, now: NOW, push: () => {}, back: () => {} } as never
const mount = async (el: React.ReactNode) => {
  await act(async () => root.render(<Ctx.Provider value={ctx}>{el}</Ctx.Provider>))
  await act(async () => new Promise((r) => setTimeout(r, 0)))
}
const click = async (el: Element) => act(async () => void (el as HTMLElement).click())

describe('a repo’s priority', () => {
  it('a star on its page: a tap cycles Normal → Focus → Hold → Normal', async () => {
    await mount(<PriorityStar repo="weevils" />)
    const star = () => host.querySelector('.tempo-star')!
    expect(star().getAttribute('aria-label')).toBe('Repo priority: Normal. Tap for the next')
    await click(star())
    expect(star().className).toContain('tempo-focus')
    await click(star())
    expect(star().className).toContain('tempo-hold')
    await click(star())
    expect(star().className).toContain('tempo-normal')
    expect(state.calls).toEqual([['priority', 'weevils', 'focus'], ['priority', 'weevils', 'hold'], ['priority', 'weevils', 'normal']])
  })
})

describe('the global mode', () => {
  it('the classic Settings line shows the mode and a tap sets the next, past Max back to Pause', async () => {
    await mount(<TempoLine />)
    const line = host.querySelector('.tempo-row')!
    expect(line.querySelector('.val')!.textContent).toBe('Cruise')
    await click(line)
    expect(line.querySelector('.val')!.textContent).toBe('Turbo')
    expect(TEMPO_MODES.map(nextMode)).toEqual(['standby', 'cruise', 'turbo', 'max', 'pause'])
  })
  it('a tap on a cell sets that mode, on the mode in use Pause', () => {
    expect(modeAfterTap('cruise', 'turbo')).toBe('turbo')
    expect(modeAfterTap('cruise', 'cruise')).toBe('pause')
    expect(modeAfterTap('pause', 'standby')).toBe('standby')
  })
  it('the bar’s meter first, then Claude’s week, 5 hours and Fable, then Codex; dollars said plainly', () => {
    expect(metersInOrder(state.v).map((m) => `${m.provider}:${m.window}`)).toEqual(['claude:week', 'claude:five', 'claude:fable', 'codex:week'])
    expect([usd(0), usd(10), usd(2.5)]).toEqual(['$0', '$10', '$2.50'])
  })
})
