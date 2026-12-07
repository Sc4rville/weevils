// @vitest-environment happy-dom
// The relay, as the person sees it (2026-12-07): Claude at its limit, Codex carries on. weevboss's thread names the new
// engine once, above its first reply (a flat line, the name fading in), and nothing else: no « switching », no notice,
// no name over every reply. A session thread never shows it.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MotionGlobalConfig } from 'motion/react'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import type { Message } from '../../shared/api'
import { Messages } from './bits'
import { handovers } from './engine-handover'
import { setLang } from '../i18n'
vi.mock('./app-context', () => ({ useApp: () => ({ snap: { config: { authors: [], userName: 'Alex' }, projects: [], machines: [], sessions: [] }, push: vi.fn() }) }))
vi.mock('./ask', () => ({ useAsk: () => ({ reset() {} }), AskVoice: () => null, AskPanel: () => null, nativeSelection: { explained: false }, askSources: new WeakMap() }))
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let host: HTMLDivElement, root: Root
const thread: Message[] = [
  { id: 'u1', role: 'user', text: 'What is left on the shop app?', at: 1 },
  { id: 'a1', role: 'assistant', engine: 'claude', text: 'Two things: the checkout test and the README.', at: 2 },
  { id: 'n', role: 'assistant', text: 'Your phone is connected.', at: 3 },
  { id: 'u2', role: 'user', text: 'Do the checkout test.', at: 4 },
  { id: 'a2', role: 'assistant', engine: 'codex', text: 'On it: the checkout test runs now.', at: 5 },
  { id: 'a3', role: 'assistant', engine: 'codex', text: 'Done, it passes.', at: 6 },
  { id: 'a4', role: 'assistant', engine: 'claude', text: 'Back on the README.', at: 7 },
]
beforeEach(() => { setLang('en'); MotionGlobalConfig.skipAnimations = true; host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove(); setLang(null) })

it('marks only the replies where the engine changed, never the first one nor weevils\' own lines', () => {
  expect([...handovers(thread)]).toEqual([['a2', 'codex'], ['a4', 'claude']])
  expect(handovers(thread.slice(0, 3)).size).toBe(0)
})

it('weevboss\'s thread names the engine once at each change, above that reply', async () => {
  await act(async () => root.render(<Messages messages={thread} author="weevboss" />))
  const marks = [...host.querySelectorAll('.engine-handover')]
  expect(marks.map((m) => m.textContent)).toEqual(['ChatGPT', 'Claude'])
  // Right above the reply it introduces, and plain: nothing to tap.
  expect(marks[0].nextElementSibling?.textContent).toContain('On it: the checkout test runs now.')
  expect(host.querySelector('.engine-handover a, .engine-handover button')).toBeNull()
  expect(host.textContent).not.toMatch(/switch|relay|takes over|retry|unknown/i)
})

it('a session thread never shows it', async () => {
  await act(async () => root.render(<Messages session messages={thread} author="codex" />))
  expect(host.querySelector('.engine-handover')).toBeNull()
})
