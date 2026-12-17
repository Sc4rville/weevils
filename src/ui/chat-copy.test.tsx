// @vitest-environment happy-dom
// « The full chat » opens the saved chat in the app (17 Dec 2026: a frame of colour, no message, titled « The full
// chat »): its real title, each message readable, the person's apart from the chat app's, and one plain line when the
// chat has no saved message.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MotionGlobalConfig } from 'motion/react'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import type { ThreadView } from '../../shared/threads'
import { setLang } from '../i18n'

const views: Record<string, ThreadView> = {
  '01MA11KVH1SA8EM2A956VX7F2D': {
    thread: '01MA11KVH1SA8EM2A956VX7F2D', title: 'Send weevboss the old-format test', project: null, updated: Date.now(), state: 'waiting', app: 'ChatGPT',
    messages: [
      { id: 'a', role: 'user', text: 'Send weevboss the old-format test, nothing to do.', at: Date.now() - 4000 },
      { id: 'b', role: 'assistant', text: 'Sure, sending it.', at: Date.now() - 3000 },
    ],
  },
  '01M9Y9G81KMG18T0BCTZP8ZQ01': { thread: '01M9Y9G81KMG18T0BCTZP8ZQ01', title: 'An empty one', project: null, updated: Date.now(), state: 'waiting', messages: [] },
}
vi.mock('../api', () => ({ api: { thread: (id: string) => (views[id] ? Promise.resolve(views[id]) : Promise.reject(new Error('404'))) } }))
vi.mock('./app-context', () => ({ useApp: () => ({ snap: { config: { authors: [], userName: 'Alex' }, projects: [], machines: [], sessions: [] }, push: vi.fn(), now: Date.now(), colors: {} }) }))
vi.mock('./ask', () => ({ useAsk: () => ({ reset() {} }), AskVoice: () => null, AskPanel: () => null, nativeSelection: { explained: false }, askSources: new WeakMap() }))
vi.mock('./shell', () => ({ Shell: ({ kicker, title, children }: { kicker: string; title: string; children: React.ReactNode }) => <section><small>{kicker}</small><h1>{title}</h1>{children}</section> }))
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
const { ChatCopy } = await import('./chat-copy')
let host: HTMLDivElement, root: Root
beforeEach(() => { setLang('en'); MotionGlobalConfig.skipAnimations = true; host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove(); setLang(null) })

it('opens a chat a connected app saved: its real title and every message, the person apart from ChatGPT', async () => {
  await act(async () => root.render(<ChatCopy id="01MA11KVH1SA8EM2A956VX7F2D" title="" />))
  await act(async () => new Promise((r) => setTimeout(r, 0)))
  expect(host.querySelector('h1')?.textContent).toBe('Send weevboss the old-format test')
  expect(host.textContent).not.toContain('The full chat')
  expect(host.querySelector('iframe')).toBeNull()
  expect(host.textContent).toContain('Send weevboss the old-format test, nothing to do.')
  expect(host.textContent).toContain('Sure, sending it.')
  const mine = [...host.querySelectorAll('.msg')].filter((m) => m.textContent?.includes('nothing to do'))
  const theirs = [...host.querySelectorAll('.msg')].filter((m) => m.textContent?.includes('Sure, sending it'))
  expect(mine).toHaveLength(1)
  expect(theirs).toHaveLength(1)
  expect(mine[0].className).not.toBe(theirs[0].className)
  expect(host.textContent).toContain('ChatGPT')
})

it('says so in one plain line when the chat has no saved message', async () => {
  await act(async () => root.render(<ChatCopy id="01M9Y9G81KMG18T0BCTZP8ZQ01" title="" />))
  await act(async () => new Promise((r) => setTimeout(r, 0)))
  expect(host.querySelector('h1')?.textContent).toBe('An empty one')
  expect(host.textContent).toContain('This chat has no saved messages yet.')
})

it('waits for a chat still being saved, then shows it, never « not found » at once', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout'] })
  try {
    await act(async () => root.render(<ChatCopy id="01MA13DA6YY0QQSPMTYF217Z36" title="" />))
    await act(async () => { await Promise.resolve() })
    expect(host.textContent).not.toContain('not (or no longer)')
    views['01MA13DA6YY0QQSPMTYF217Z36'] = { ...views['01MA11KVH1SA8EM2A956VX7F2D'], thread: '01MA13DA6YY0QQSPMTYF217Z36', title: 'Saved a moment ago' }
    await act(async () => { vi.advanceTimersByTime(3000); await Promise.resolve(); await Promise.resolve() })
    expect(host.querySelector('h1')?.textContent).toBe('Saved a moment ago')
    expect(host.textContent).toContain('Sure, sending it.')
  } finally {
    vi.useRealTimers()
  }
})
