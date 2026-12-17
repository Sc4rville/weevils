// @vitest-environment happy-dom
// A ChatGPT message in weevboss's thread (17 Dec 2026): on the left as ChatGPT's own bubble, under the name « ChatGPT »
// only (never « Ada (ChatGPT) » nor « chatgpt-ada »), no « [from:…] » in its words, one bubble per send, even when the
// turn that read them got several at once.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MotionGlobalConfig } from 'motion/react'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import type { Message } from '../../shared/api'
import { Messages } from './bits'
import { setLang } from '../i18n'

// As the server declares them (connector/agents.ts appLabel): an earlier id too reads « ChatGPT ».
const authors = [{ id: 'chatgpt', name: 'ChatGPT', color: '', emails: [], via: 'key' }, { id: 'chatgpt-ada', name: 'ChatGPT', color: '', emails: [], via: 'key' }]
vi.mock('./app-context', () => ({ useApp: () => ({ snap: { config: { authors: (globalThis as { __authors?: unknown }).__authors, userName: 'Alex' }, projects: [], machines: [], sessions: [] }, push: vi.fn() }) }))
vi.mock('./ask', () => ({ useAsk: () => ({ reset() {} }), AskVoice: () => null, AskPanel: () => null, nativeSelection: { explained: false }, askSources: new WeakMap() }))
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, __authors: authors })
let host: HTMLDivElement, root: Root
beforeEach(() => { setLang('en'); MotionGlobalConfig.skipAnimations = true; host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove(); setLang(null) })

it('shows each ChatGPT send as its own bubble on the left, named ChatGPT, without « [from:…] »', async () => {
  // Two sends of ChatGPT read by one turn, as the server splits them (transcripts.ts signedParts, tested there).
  const now = Date.now()
  const messages: Message[] = [
    { id: 'm0', role: 'orchestrator', author: 'chatgpt', text: 'First ask, in plain words.\n\n[The full chat](/t/01MA11KVH1SA8EM2A956VX7F2D)', at: now - 5000 },
    { id: 'm1', role: 'orchestrator', author: 'chatgpt-ada', text: 'Second ask.', at: now - 4999 },
    { id: 'n', role: 'assistant', text: 'ChatGPT meant a message for the session "zz", which weevils could not find: weevboss got it instead.', at: now - 4990, notice: {} },
    { id: 'r', role: 'assistant', text: 'Got both.', at: now - 1000 },
  ]
  await act(async () => root.render(<Messages messages={messages} author="weevboss" />))
  const bubbles = [...host.querySelectorAll('.msg.peer')]
  expect(bubbles).toHaveLength(2)
  expect(host.textContent).not.toContain('[from:')
  expect(host.textContent).not.toMatch(/Ada|chatgpt-ada/)
  expect(bubbles.every((b) => !b.className.includes('life-mine'))).toBe(true)
  const who = [...host.querySelectorAll('.who')].map((w) => w.textContent)
  expect(who).toContain('ChatGPT')
  expect(bubbles[0].textContent).toContain('First ask')
  expect(bubbles[1].textContent).toContain('Second ask')
  // weevils' own note on a session it could not find: one quiet line, not a bubble, not inside ChatGPT's words.
  const note = host.querySelector('.notice-note')
  expect(note?.textContent).toContain('could not find')
  expect(bubbles.some((b) => b.textContent?.includes('could not find'))).toBe(false)
})
