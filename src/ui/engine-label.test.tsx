// @vitest-environment happy-dom
// Which AI subscription works where (r1008, Reported 2026-12-05): a quiet word on weevboss and on a session, nothing
// before the person connected an engine, and on weevboss one tap offers the other engine, only when it is connected.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot, Tool } from '../../shared/api.ts'

const switched = vi.hoisted(() => [] as string[])
vi.mock('../api', () => ({ api: { bossEngine: async (tool: string) => (switched.push(tool), { ok: true, engine: tool }) } }))
localStorage.setItem('weevils-language', 'en')

const { BossEngine, EngineName, bossEngine, sessionEngine } = await import('./engine-label')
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
  switched.length = 0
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
    render(<BossEngine />, snapOf([]))
    expect(host.textContent).toBe('')
    render(<BossEngine />, snapOf(undefined))
    expect(host.textContent).toBe('')
    expect(sessionEngine(snapOf([]), { tool: 'claude' })).toBeUndefined()
  })

  it('weevboss on the one engine connected: its name, plain, nothing to tap', () => {
    render(<BossEngine />, snapOf(['codex'], 'codex'))
    expect(host.textContent).toBe('ChatGPT')
    expect(host.querySelector('button')).toBeNull()
    expect(host.querySelector('[aria-label="weevboss runs on ChatGPT"]')).not.toBeNull()
  })

  it('both connected: a tap on the word offers the other one as a link, and a tap on it moves weevboss there', async () => {
    render(<BossEngine />, snapOf(['claude', 'codex'], 'claude'))
    expect(host.textContent).toBe('Claude')
    const word = host.querySelector<HTMLButtonElement>('button.engine-tap')!
    expect(word.getAttribute('aria-expanded')).toBe('false')
    act(() => word.click())
    const use = host.querySelector<HTMLButtonElement>('button.engine-use')!
    expect(use.textContent).toBe('use ChatGPT')
    expect(use.className).toContain('living')
    await act(async () => use.click())
    expect(switched).toEqual(['codex'])
    expect(host.querySelector('button.engine-use')).toBeNull()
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
