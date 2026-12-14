// @vitest-environment happy-dom
// The thread as it reads (2026-12-07): no « weevboss » over its own messages, no « claude, claude, claude » in a session
// (a name when the author changes), one card for a night that piled up, its few words written for it, the messages one
// tap away; weevils' own notices a quiet line. Your messages and their reactions stay as they are.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MotionGlobalConfig } from 'motion/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Message } from '../../shared/api'
import { Messages, threadLook } from './bits'
import { setPresence } from './presence'
import { setLang } from '../i18n'

const digest = vi.hoisted(() => vi.fn(async (_ids: string[]) => ({ summary: '**Nothing waits for you.** The site is live and fast.' as string | null })))
vi.mock('../api', async (orig) => {
  const real = await orig<typeof import('../api')>()
  return { ...real, api: { ...real.api, mainDigest: digest } }
})
vi.mock('./app-context', () => ({ useApp: () => ({ snap: { config: { authors: [], userName: 'Alex' }, projects: [], machines: [], sessions: [] }, push: vi.fn() }) }))
vi.mock('./ask', () => ({ useAsk: () => ({ reset() {} }), AskVoice: () => null, AskPanel: () => null, nativeSelection: { explained: false }, askSources: new WeakMap() }))
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const H = 3600_000
const T0 = Date.now() - 12 * H
const you = (id: string, t: number, extra: Partial<Message> = {}): Message => ({ id, role: 'user', text: `asked ${id}`, at: t, ...extra })
const said = (id: string, t: number, extra: Partial<Message> = {}): Message => ({ id, role: 'assistant', text: `**${id} done.** More words.`, at: t, ...extra })
const night: Message[] = [
  you('u', T0, { reaction: '✅' }),
  said('r1', T0 + 60_000),
  said('a', T0 + 2 * H),
  said('b', T0 + 4 * H, { win: { id: 'w-b', kind: 'step', at: T0 + 4 * H } }),
  { id: 'n', role: 'assistant', text: 'laptop is offline for now.', at: T0 + 5 * H, notice: { machine: 'laptop' } },
  said('c', T0 + 7 * H),
  said('d', T0 + 9 * H),
]

let host: HTMLDivElement, root: Root
beforeEach(() => {
  setLang('en')
  MotionGlobalConfig.skipAnimations = true
  setPresence([])
  digest.mockClear()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  setLang(null)
  threadLook.authorsInSessions = false
})
const names = () => [...host.querySelectorAll('.who')].map((w) => w.textContent)
const mids = () => [...host.querySelectorAll('[data-mid]')].map((e) => e.getAttribute('data-mid'))

describe('weevboss’s thread', () => {
  it('names nobody: not weevboss, not you; your message keeps its reaction', async () => {
    await act(async () => root.render(<Messages messages={night.slice(0, 2)} author="weevboss" />))
    expect(names()).toEqual([])
    expect(host.textContent).not.toMatch(/weevboss/)
    expect(host.querySelector('.reaction')?.textContent).toBe('✅')
  })

  it('a night that piled up is one card: its few words, when and how many, the machine still offline one quiet line', async () => {
    await act(async () => root.render(<Messages messages={night} author="weevboss" />))
    await act(async () => {})
    expect(digest).toHaveBeenCalledWith(['a', 'b', 'c', 'd'])
    const card = host.querySelector('.away-card')!
    expect(card.querySelector('.away-head')?.textContent).toMatch(/· 4 updates/)
    expect(card.querySelector('.away-words')?.textContent).toBe('Nothing waits for you. The site is live and fast.')
    expect(card.querySelector('.away-note')?.textContent).toBe('laptop is offline for now.')
    // The card stands for them: none of the four is on screen, your message and the reply you saw are.
    expect(mids()).toEqual(['u', 'r1', 'a'])
    expect(card.getAttribute('data-mid')).toBe('a')
    // One tap: the messages, each as it was written.
    await act(async () => (card.querySelector('.away-head') as HTMLButtonElement).click())
    expect(card.querySelector('.away-head')?.getAttribute('aria-expanded')).toBe('true')
    expect(mids()).toEqual(['u', 'r1', 'a', 'a', 'b', 'n', 'c', 'd'])
    expect(host.querySelector('.notice-note')?.textContent).toBe('laptop is offline for now.')
    expect(host.querySelector('strong')).not.toBeNull()
  })

  it('until its words are written (or with no model), the card says the latest two messages’ first sentence', async () => {
    digest.mockResolvedValueOnce({ summary: null })
    await act(async () => root.render(<Messages messages={night.map((m) => ({ ...m, id: `${m.id}2` }))} author="weevboss" />))
    await act(async () => {})
    expect(host.querySelector('.away-words')?.textContent).toBe('c done. d done.')
    expect(host.querySelector('.away-words.pending')).not.toBeNull()
  })

  it('what came while you were looking stays as it came; searching shows everything', async () => {
    setPresence([[T0, Infinity]], { open: true, sign: Date.now() })
    await act(async () => root.render(<Messages messages={night} author="weevboss" />))
    expect(host.querySelector('.away-card')).toBeNull()
    setPresence([])
    await act(async () => root.render(<Messages messages={night} author="weevboss" everything />))
    expect(host.querySelector('.away-card')).toBeNull()
  })

  it('a still-offline machine outside a card is one quiet line, never a bubble', async () => {
    await act(async () => root.render(<Messages messages={night.slice(0, 5)} author="weevboss" />))
    const n = host.querySelector('[data-mid="n"]')!
    expect(n.classList.contains('notice-note')).toBe(true)
    expect(n.querySelector('.who')).toBeNull()
  })

  it('the time once after a pause, never between messages close together', async () => {
    await act(async () => root.render(<Messages messages={night.slice(0, 2)} author="weevboss" />))
    expect(host.querySelectorAll('.thread-time')).toHaveLength(1)
    await act(async () => root.render(<Messages messages={[...night.slice(0, 2), said('late', T0 + 2 * H, {})]} author="weevboss" everything />))
    expect(host.querySelectorAll('.thread-time')).toHaveLength(2)
  })
})

describe('a session', () => {
  const s = (id: string, t: number) => said(id, t)
  const thread: Message[] = [
    you('u', T0),
    s('c1', T0 + 60_000),
    { id: 'e1', role: 'event', text: 'Bash: npm run build', at: T0 + 70_000 },
    s('c2', T0 + 80_000),
    s('c3', T0 + 90_000),
    { id: 'o', role: 'orchestrator', text: 'Also check the checkout page.', at: T0 + 100_000 },
    s('c4', T0 + 110_000),
    s('c5', T0 + 120_000),
  ]
  it('names the agent where its words follow another voice’s: not on each message (« claude, claude, claude »), not after your own bubble', async () => {
    threadLook.authorsInSessions = true
    await act(async () => root.render(<Messages session messages={thread} author="claude" />))
    // After « you » the reply needs no name (your bubble has its shape, the page says who answers); after weevboss's
    // brief it does (docs/conversation-life.md, 2026-12-14).
    expect(names()).toEqual(['you', 'weevboss', 'claude'])
    expect(host.querySelectorAll('.msg.cont')).toHaveLength(3)
  })
  it('the app’s session thread keeps the agent unnamed, and you named once', async () => {
    await act(async () => root.render(<Messages session messages={thread} author="claude" />))
    expect(names()).toEqual(['you', 'weevboss'])
  })
})
