// @vitest-environment happy-dom
// A message another assistant posted in a thread (server/thread-posts.ts): its own band on the left, under its name with
// its avatar in its colour, apart from the person's bubble and the agent's words; never pinned as the session's request.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MotionGlobalConfig } from 'motion/react'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import type { Message } from '../../shared/api'
import { Messages } from './bits'
import { setLang } from '../i18n'
vi.mock('./app-context', () => ({ useApp: () => ({ snap: { config: { authors: [{ id: 'nova', name: 'Nova', color: '#7c5cff', avatar: '🕷' }], userName: 'Alex' }, projects: [], machines: [], sessions: [] }, push: vi.fn() }) }))
vi.mock('./ask', () => ({ useAsk: () => ({ reset() {} }), AskVoice: () => null, AskPanel: () => null, nativeSelection: { explained: false }, askSources: new WeakMap() }))
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let host: HTMLDivElement, root: Root
beforeEach(() => { setLang('en'); MotionGlobalConfig.skipAnimations = true; host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove(); setLang(null) })

const thread: Message[] = [
  { id: 'u', role: 'user', text: 'Add the tile cache.', at: 1 },
  { id: 'a', role: 'assistant', text: 'Working on it.', at: 2 },
]
const post: Message = { id: 'post-1', role: 'orchestrator', author: 'nova', text: 'The 40 MB cap is fine.', at: 3, post: true }

it('arrives in a thread already open, as Nova’s band with its avatar and colour', async () => {
  await act(async () => root.render(<Messages session messages={thread} author="claude" />))
  expect(host.querySelector('[data-mid="post-1"]')).toBeNull()
  // The next snapshot brings it (the app refetches the open thread when the server's version moves): no reload.
  await act(async () => root.render(<Messages session messages={[...thread, post]} author="claude" />))
  const band = host.querySelector('[data-mid="post-1"]') as HTMLElement
  expect(band).not.toBeNull()
  expect(band.className).toMatch(/\borch\b/)
  expect(band.className).toMatch(/\bext\b/)
  expect(band.className).toMatch(/\bpost\b/)
  expect(band.style.getPropertyValue('--who')).toBe('#7c5cff')
  expect(band.querySelector('.who')?.textContent).toBe('🕷Nova')
  expect(band.querySelector('.who-avatar')?.textContent).toBe('🕷')
  expect(band.textContent).toContain('The 40 MB cap is fine.')
  // The person's own bubble is another thing: tone without orch.
  const mine = host.querySelector('[data-mid="u"]') as HTMLElement
  expect(mine.className).toMatch(/\btone\b/)
  expect(mine.className).not.toMatch(/\borch\b/)
})

it('in weevboss’s thread too, named, while weevboss itself stays unnamed', async () => {
  await act(async () => root.render(<Messages messages={[{ id: 'b', role: 'assistant', text: 'Hello.', at: 1 }, post]} author="weevboss" />))
  const names = [...host.querySelectorAll('.who')].map((w) => w.textContent)
  expect(names).toEqual(['🕷Nova'])
})
