// @vitest-environment happy-dom
// weevboss's own thread: only weevboss talks there, so its replies carry no « weevboss » name over them (reported
// 2026-12-05 by a friend on a fresh install: « weevboss » over every message). A session names its agent only when a third voice is in the thread
// (docs/conversation-life.md: the lone « claude » over a reply was noise).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MotionGlobalConfig } from 'motion/react'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import type { Message } from '../../shared/api'
import { Messages, threadLook } from './bits'
import { setLang } from '../i18n'
vi.mock('./app-context', () => ({ useApp: () => ({ snap: { config: { authors: [], userName: 'Alex' }, projects: [], machines: [], sessions: [] }, push: vi.fn() }) }))
vi.mock('./ask', () => ({ useAsk: () => ({ reset() {} }), AskVoice: () => null, AskPanel: () => null, nativeSelection: { explained: false }, askSources: new WeakMap() }))
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let host: HTMLDivElement, root: Root
const said: Message[] = [
  { id: 'a', role: 'assistant', text: 'Welcome to weevils.', at: 1 },
  { id: 'u', role: 'user', text: 'hi', at: 2 },
  { id: 'b', role: 'assistant', text: '**Your phone.** Scan this code.', at: 3 },
]
beforeEach(() => { setLang('en'); MotionGlobalConfig.skipAnimations = true; host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove(); setLang(null); threadLook.authorsInSessions = false })

it('weevboss’s replies in its own thread carry no name', async () => {
  await act(async () => root.render(<Messages messages={said} author="weevboss" />))
  const names = [...host.querySelectorAll('.who')].map((w) => w.textContent)
  expect(names).not.toContain('weevboss')
  expect(host.textContent).not.toMatch(/weevboss/)
})

it('a session where only you and its agent talk names nobody: the page says who answers', async () => {
  threadLook.authorsInSessions = true
  await act(async () => root.render(<Messages session messages={said} author="claude" />))
  expect([...host.querySelectorAll('.who')].map((w) => w.textContent)).not.toContain('claude')
})

it('a session names its agent where its words follow another voice’s, not after your own', async () => {
  threadLook.authorsInSessions = true
  const withBrief: Message[] = [{ id: 'o', role: 'orchestrator', text: 'Please check the build.', at: 0 }, ...said]
  await act(async () => root.render(<Messages session messages={withBrief} author="claude" />))
  const names = [...host.querySelectorAll('.who')].map((w) => w.textContent)
  expect(names.filter((n) => n === 'claude')).toHaveLength(1)
})
