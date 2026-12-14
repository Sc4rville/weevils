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
import { Draft, Reply } from './thread'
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
