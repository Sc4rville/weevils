// @vitest-environment happy-dom
// Scrolling back in a thread (bits.tsx Messages, scroll-back.ts): a page asked from the server is shown when it comes,
// whatever else changed the thread meanwhile (2026-12-17: a snapshot that came first took its turn, the page joined
// unseen and weevboss's thread stopped at its second page, « not farther back than yesterday »).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MotionGlobalConfig } from 'motion/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Message } from '../../shared/api'
import { Messages } from './bits'
import { setLang } from '../i18n'
vi.mock('./app-context', () => ({ useApp: () => ({ snap: { config: { authors: [], userName: 'Scarville' }, projects: [], machines: [], sessions: [] }, push: vi.fn() }) }))
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let host: HTMLDivElement, root: Root
beforeEach(() => {
  setLang('en')
  MotionGlobalConfig.skipAnimations = true
  host = document.createElement('div')
  // The thread's scroller (scroll-back.ts finds it by its overflow).
  host.style.overflowY = 'auto'
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  setLang(null)
})

const HOUR = 3600_000
const say = (i: number): Message => ({ id: `m${i}`, role: i % 2 ? 'assistant' : 'user', text: `message number ${i}`, at: 1_800_000_000_000 + i * HOUR })
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, k) => say(from + k))
const frames = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(() => r(null))) })
const shown = () => [...host.querySelectorAll('[data-mid]')].map((e) => e.getAttribute('data-mid'))

it('shows the page it asked for once it comes, even after a snapshot came first', { timeout: 60_000 }, async () => {
  let resolve: () => void = () => {}
  const older = vi.fn(() => new Promise<void>((r) => { resolve = r }))
  const window = range(100, 140)
  await act(async () => root.render(<Messages messages={window} author="claude" older={older} />))
  await frames()
  // Near the top (the whole thread fits): the page before is asked for.
  expect(older).toHaveBeenCalledTimes(1)
  // A snapshot comes before the page: the same messages, a new list (a reaction, a word more on the last one).
  await act(async () => root.render(<Messages messages={[...window.slice(0, -1), { ...window.at(-1)!, text: 'message number 139, finished' }]} author="claude" older={older} />))
  // Then the page, in front.
  await act(async () => root.render(<Messages messages={[...range(60, 100), ...window]} author="claude" older={older} />))
  await act(async () => resolve())
  await frames()
  expect(shown()).toContain('m60')
  expect(shown()).toContain('m99')
  expect(shown().at(-1)).toBe('m139')
})

it('keeps the window open from the oldest message held when the one it started at is let go', { timeout: 60_000 }, async () => {
  const older = vi.fn(() => new Promise<void>(() => {}))
  // 200 held, read back to the first: the window is held open from it.
  await act(async () => root.render(<Messages messages={range(0, 200)} author="claude" older={older} />))
  await frames()
  expect(shown()[0]).toBe('m0')
  // The oldest ten are let go (KEEP_OLDER) as a new message comes, while the reader is up there: the window stays open
  // from the oldest one held, never closing on the last 60 under the reader's eyes. (No frame runs meanwhile: what is
  // drawn at once is what the reader sees, before any scroll could grow the window again.)
  const frame = vi.spyOn(globalThis, 'requestAnimationFrame').mockReturnValue(1)
  await act(async () => root.render(<Messages messages={range(10, 201)} author="claude" older={older} />))
  frame.mockRestore()
  expect(shown()[0]).toBe('m10')
  expect(shown().at(-1)).toBe('m200')
})
