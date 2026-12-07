// @vitest-environment happy-dom
// Which AI subscription works where (r1008, Reported 2026-12-05): a quiet word on a session, nothing before the person
// connected an engine. weevboss carries no word (2026-12-07): its AI is chosen in its model picker.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Snapshot, Tool } from '../../shared/api.ts'

localStorage.setItem('weevils-language', 'en')

const { EngineName, bossEngine, bossEngines, sessionEngine } = await import('./engine-label')
const { Ctx } = await import('./app-context')

const snapOf = (engines: Tool[] | undefined, provider: Tool = 'claude', extra: object = {}) =>
  ({ sessions: [], projects: [], main: [], setup: { provider, claude: true, codex: true, voice: false, dictation: false, github: false, welcomed: true }, ...(engines ? { engines } : {}), ...extra }) as unknown as Snapshot

let root: Root
let host: HTMLElement
function render(node: React.ReactNode, snap: Snapshot) {
  const ctx = { snap, now: 0, offline: false, colors: {}, push: () => {}, replace: () => {}, back: () => {}, home: () => {}, expanded: null, setExpanded: () => {}, h24Open: false, setH24Open: () => {}, theme: 'light' as const, setTheme: () => {}, refresh: () => {}, logout: () => {} }
  act(() => root.render(<Ctx.Provider value={ctx}>{node}</Ctx.Provider>))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('engine label', () => {
  it('names nothing before the person connected an engine, even with both signed in on the machine', () => {
    expect(sessionEngine(snapOf([]), { tool: 'claude' })).toBeUndefined()
    expect(sessionEngine(snapOf(undefined), { tool: 'claude' })).toBeUndefined()
    expect(bossEngine(snapOf(undefined))).toBeUndefined()
  })

  it('weevboss may move only to engines connected and still signed in, any of them', () => {
    expect(bossEngines({ connectedEngines: ['claude', 'codex'], setup: { claude: true, codex: true } } as unknown as Snapshot)).toEqual(['claude', 'codex'])
    expect(bossEngines({ connectedEngines: ['claude', 'codex'], setup: { claude: true, codex: false } } as unknown as Snapshot)).toEqual(['claude'])
    expect(bossEngines({} as Snapshot)).toEqual([])
  })

  it('reads the server’s own word for weevboss’s engine when it gives one, in one place', () => {
    expect(bossEngine(snapOf(['claude', 'codex'], 'claude', { bossEngine: 'codex' }))).toBe('codex')
    expect(bossEngine(snapOf(['claude', 'codex'], 'codex'))).toBe('codex')
    // The provider chosen is not connected: the engine that is.
    expect(bossEngine(snapOf(['codex'], 'claude'))).toBe('codex')
    expect(bossEngine(snapOf([], 'claude'))).toBeUndefined()
  })

  it('a session names its own engine once one is connected, with the words a person uses', () => {
    expect(sessionEngine(snapOf(['claude']), { tool: 'codex' })).toBe('codex')
    render(<EngineName tool="codex" />, snapOf(['claude']))
    expect(host.textContent).toBe('ChatGPT')
    render(<EngineName tool="claude" />, snapOf(['claude']))
    expect(host.textContent).toBe('Claude')
  })
})
