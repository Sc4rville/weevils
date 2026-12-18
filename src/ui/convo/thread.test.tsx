// @vitest-environment happy-dom
// The living conversation's thread layer (docs/conversation-life.md): a reply's words come in at a pace, a reply that
// takes the place of its draft carries on from the same word, history is still, and your message's stand-in and the
// server's copy of it are one element.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MotionGlobalConfig } from 'motion/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Message } from '../../../shared/api'
import { Messages } from '../bits'
import { carried } from './live'
import { Draft, Mine, QueueTag, Reply, held } from './thread'
import { setLang } from '../../i18n'

vi.mock('../app-context', () => ({ useApp: () => ({ snap: { config: { authors: [], userName: 'Alex' }, projects: [], machines: [], sessions: [] }, push: vi.fn(), now: Date.now() }) }))
vi.mock('../ask', () => ({ useAsk: () => ({ reset() {} }), AskVoice: () => null, AskPanel: () => null, nativeSelection: { explained: false }, askSources: new WeakMap() }))
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let host: HTMLDivElement, root: Root
let clock = 1000
let frames: FrameRequestCallback[] = []
/** Runs the animation frames for `ms`, sixty a second. */
const run = async (ms: number) => {
  for (let t = 0; t < ms; t += 16) {
    clock += 16
    const due = frames
    frames = []
    await act(async () => { for (const f of due) f(clock) })
  }
}
beforeEach(() => {
  setLang('en')
  MotionGlobalConfig.skipAnimations = false
  clock = 1000
  frames = []
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f))
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); setLang(null); vi.unstubAllGlobals(); vi.restoreAllMocks(); MotionGlobalConfig.skipAnimations = false })

const TEXT = 'The payment form passed its tests overnight and it is ready for your look whenever you want to see it.'
const text = () => host.textContent ?? ''

it('a reply that arrives while you watch comes in by the word, then is whole and plain', async () => {
  await act(async () => root.render(<Reply id="r1" text={TEXT} at={Date.now()} watched conv="t1">{(s) => <p>{s}</p>}</Reply>))
  expect(text().length).toBeLessThan(TEXT.length)
  await run(120)
  const mid = text()
  expect(mid.length).toBeGreaterThan(0)
  expect(mid.length).toBeLessThan(TEXT.length)
  // Between words: what is shown is a start of the text that ends on a whole word.
  expect(TEXT.startsWith(mid)).toBe(true)
  expect(mid.length === TEXT.length || /\s/.test(TEXT[mid.length])).toBe(true)
  await run(1600)
  expect(text()).toBe(TEXT)
})

it('a message that was there when the thread opened, or an old one, is simply there', async () => {
  await act(async () => root.render(<Reply id="r2" text={TEXT} at={Date.now()} watched={false} conv="t2">{(s) => <p>{s}</p>}</Reply>))
  expect(text()).toBe(TEXT)
  await act(async () => root.render(<Reply id="r3" text={TEXT} at={Date.now() - 3_600_000} watched conv="t2">{(s) => <p>{s}</p>}</Reply>))
  expect(text()).toBe(TEXT)
})

it('nothing is paced when stillness is asked for', async () => {
  MotionGlobalConfig.skipAnimations = true
  await act(async () => root.render(<Reply id="r4" text={TEXT} at={Date.now()} watched conv="t3">{(s) => <p>{s}</p>}</Reply>))
  expect(text()).toBe(TEXT)
})

it('a reply taking the place of its draft carries on from the same word', async () => {
  const half = TEXT.slice(0, 60)
  await act(async () => root.render(<Draft text={half} conv="t4">{(s) => <p>{s}</p>}</Draft>))
  await run(400)
  const shown = text().trimEnd().length
  expect(shown).toBeGreaterThan(20)
  expect(carried('t4', TEXT)).toBeGreaterThanOrEqual(shown)
  // Another conversation, or another text, carries nothing.
  expect(carried('other', TEXT)).toBeNull()
  expect(carried('t4', 'Something else entirely was written here.')).toBeNull()
  await act(async () => root.render(<Reply key="m" id="r5" text={TEXT} at={Date.now()} watched conv="t4">{(s) => <p>{s}</p>}</Reply>))
  // Never back to nothing: at least what the draft showed is there in the first paint.
  expect(text().trimEnd().length).toBeGreaterThanOrEqual(shown)
  await run(1600)
  expect(text()).toBe(TEXT)
})

it('the server’s copy of your message takes its stand-in’s place: the same element, never two', async () => {
  MotionGlobalConfig.skipAnimations = true
  const before: Message[] = [{ id: 'a', role: 'assistant', text: 'Hello.', at: 1 }]
  const standIn = { id: 'pending-1', role: 'user' as const, text: 'Ship it', at: 2 }
  await act(async () => root.render(<Messages messages={before} author="weevboss" />))
  await act(async () => root.render(<Messages messages={[...before, standIn]} author="weevboss" />))
  const el = host.querySelector('[data-mid="pending-1"]')
  expect(el).not.toBeNull()
  expect(el!.className).toContain('sending')
  // The server says it has it: whole at once, the same element still.
  await act(async () => root.render(<Messages messages={[...before, { ...standIn, accepted: true } as Message]} author="weevboss" />))
  expect(host.querySelector('[data-mid="pending-1"]')).toBe(el)
  expect(el!.className).not.toContain('sending')
  await act(async () => root.render(<Messages messages={[...before, { id: 'u1', role: 'user', text: 'Ship it', at: 3 }]} author="weevboss" />))
  expect(host.querySelector('[data-mid="pending-1"]')).toBeNull()
  const copy = host.querySelector('[data-mid="u1"]')
  expect(copy).toBe(el)
  expect(copy!.className).not.toContain('sending')
  expect(host.querySelectorAll('.msg.tone').length).toBe(1)
})

// ---------------------------------------------------------------------------
// A message sent while the agent works: it waits, shown held back, until the agent reads it.

it('keeps session coordination outside personal controls through receipt and reload', async () => {
  MotionGlobalConfig.skipAnimations = true
  const agent: Message = { id: 'report', role: 'orchestrator', author: 'codex', sourceThreadId: 'studio', coordination: true, text: 'The builds differ.', at: 1 }
  const waiting: Message = { ...agent, id: 'later', queued: true, deliveryId: 'second', at: 2 }
  const mine: Message = { role: 'user', id: 'quote', text: '[from:codex;thread:studio] The builds differ.', at: 3, queued: true }
  const render = (messages: Message[], key = 'session') => act(async () => {
    root.render(<Messages key={key} messages={messages} author="codex" working session onNow={vi.fn()} />)
  })
  await render([agent, ...held([waiting])])
  expect(host.querySelectorAll('details.session-coordination')).toHaveLength(2)
  expect(host.querySelector('.q-now, .life-mine')).toBeNull()
  await render([agent, ...held([mine, waiting])])
  expect(host.querySelectorAll('.q-now')).toHaveLength(1)
  expect(host.querySelector('[data-mid="quote"] .q-now')).toBeTruthy()
  expect(text()).toContain(mine.text)
  for (const key of ['session', 'reload']) {
    await render([agent, { ...waiting, id: 'received', queued: undefined }, { ...mine, queued: undefined }], key)
    expect(host.querySelectorAll('details.session-coordination')).toHaveLength(2)
    expect(host.querySelector('.q-now')).toBeNull()
    expect(text()).toContain(mine.text)
  }
})

it('a message that waits is drawn held back, after what is being written, with one sign for all that wait', async () => {
  MotionGlobalConfig.skipAnimations = true
  const thread: Message[] = [{ id: 'u0', role: 'user', text: 'Plan the week', at: 1 }, { id: 'a', role: 'assistant', text: 'Monday first.', at: 2 }]
  const queue = held([{ id: 'q1', role: 'user', text: 'Skip the newsletter', at: 3, queued: true }, { id: 'q2', role: 'user', text: 'Open on Thursday', at: 4, queued: true }])
  const now = vi.fn()
  await act(async () => root.render(<Messages messages={[...thread, ...queue]} author="weevboss" working onNow={now} draft={<div className="msg band draft">being written</div>} />))
  const [first, second] = [host.querySelector('[data-mid="q1"]')!, host.querySelector('[data-mid="q2"]')!]
  expect(first.className).toContain('queued')
  expect(second.className).toContain('queued')
  // The thread, what is being written, then what waits: nothing moves when the agent reads it.
  const order = [...host.querySelectorAll('[data-mid], .draft')].map((e) => e.getAttribute('data-mid') ?? 'draft')
  expect(order).toEqual(['u0', 'a', 'draft', 'q1', 'q2'])
  // One sign, on the last one that waits; its gesture is the conversation's own stop.
  expect(host.querySelectorAll('.q-tag')).toHaveLength(1)
  const tag = second.querySelector<HTMLButtonElement>('button.q-tag')!
  expect(tag.textContent).toBe('Send now')
  await act(async () => tag.click())
  await act(async () => undefined)
  expect(now).toHaveBeenCalledTimes(1)
  expect(tag.textContent).toBe('Sending…')
  // A second tap while it goes does nothing more.
  await act(async () => tag.click())
  expect(now).toHaveBeenCalledTimes(1)
})

it('where the turn cannot be stopped from here, the sign only says it waits', async () => {
  MotionGlobalConfig.skipAnimations = true
  await act(async () => root.render(<Messages messages={held([{ id: 'q1', role: 'user', text: 'Later', at: 3, queued: true }])} author="claude" working />))
  expect(host.querySelector('button.q-tag')).toBeNull()
  expect(host.querySelector('.q-tag')!.textContent).toBe('Queued')
})

it('your message is one element from the box to the thread: its stand-in, the copy that waits, the copy the agent read', async () => {
  MotionGlobalConfig.skipAnimations = true
  const thread: Message[] = [{ id: 'a', role: 'assistant', text: 'Monday first.', at: 1 }]
  // Sent while a turn was already under way (`behind`).
  const standIn = { id: 'pending-1', role: 'user' as const, text: 'Skip the newsletter', at: 2, behind: true }
  await act(async () => root.render(<Messages messages={thread} author="weevboss" working />))
  await act(async () => root.render(<Messages messages={[...thread, standIn]} author="weevboss" working />))
  const el = host.querySelector('[data-mid="pending-1"]')!
  expect(el.className).toContain('sending')
  // The server has it while a turn runs: it waits, even before the server's own copy says so.
  await act(async () => root.render(<Messages messages={[...thread, { ...standIn, accepted: true } as Message]} author="weevboss" working />))
  expect(host.querySelector('[data-mid="pending-1"]')).toBe(el)
  expect(el.className).toContain('queued')
  expect(host.querySelector('.q-tag')).toBeNull()
  // The server's copy, from the runtime's own queue: the same element, and now the sign.
  await act(async () => root.render(<Messages messages={[...thread, ...held([{ id: 'q1', role: 'user', text: 'Skip the newsletter ⟦weevils — app locale en⟧', at: 3, queued: true }])]} author="weevboss" working onNow={() => undefined} />))
  expect(host.querySelector('[data-mid="q1"]')).toBe(el)
  expect(el.className).toContain('queued')
  expect(host.querySelectorAll('.q-tag')).toHaveLength(1)
  // The agent reads it: in the thread, the same element, whole; the sign is gone.
  await act(async () => root.render(<Messages messages={[...thread, { id: 'u1', role: 'user', text: 'Skip the newsletter ⟦weevils — app locale en⟧', at: 4 }]} author="weevboss" working />))
  expect(host.querySelector('[data-mid="u1"]')).toBe(el)
  expect(el.className).not.toContain('queued')
  expect(host.querySelector('.q-tag')).toBeNull()
  expect(host.querySelectorAll('.msg.tone')).toHaveLength(1)
})

it('a message being read now (the server has it, no turn ahead of it) is whole: it does not wait', async () => {
  MotionGlobalConfig.skipAnimations = true
  // Sent at rest: it starts the turn. Received, the agent now working on it: never shown as waiting.
  await act(async () => root.render(<Messages messages={[{ id: 'pending-9', role: 'user', text: 'Hello', at: 3, accepted: true } as Message]} author="weevboss" working />))
  expect(host.querySelector('[data-mid="pending-9"]')!.className).not.toContain('queued')
  await act(async () => root.render(<Messages messages={held([{ id: 'q1', role: 'user', text: 'Hello', at: 3 }])} author="weevboss" working />))
  expect(host.querySelector('[data-mid="q1"]')!.className).not.toContain('queued')
  expect(host.querySelector('.q-tag')).toBeNull()
})

it('a talk that draws its own turns shows a waiting one the same way', async () => {
  const now = vi.fn()
  await act(async () => root.render(<Mine className="nx-talk-turn you" flies={false} state="queued" tag={<QueueTag author="weevboss" onNow={now} />}><p>and this</p></Mine>))
  const el = host.querySelector('.nx-talk-turn')!
  expect(el.className).toContain('life-mine queued')
  await act(async () => el.querySelector<HTMLButtonElement>('button.q-tag')!.click())
  await act(async () => undefined)
  expect(now).toHaveBeenCalledTimes(1)
})
