// @vitest-environment happy-dom
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MotionGlobalConfig } from 'motion/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setLang } from '../../i18n'
import { Done, LONG_TURN_MS, MIN_MS, OUT_MS, Presence, Rolling, useTurnEnd } from './presence'
import { Reaction, Working, WorkingMark } from '../bits'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let host: HTMLDivElement, root: Root
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  setLang('en')
  MotionGlobalConfig.skipAnimations = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  setLang(null)
  vi.useRealTimers()
})
const render = (el: React.ReactNode) => act(() => root.render(el))
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
const shown = () => host.querySelector('.roll-now')?.textContent

it('a new phrase shows at once when the one on screen was read, and the old one leaves', async () => {
  render(<Rolling text="Reading the code" />)
  expect(shown()).toBe('Reading the code')
  expect(host.querySelector('.roll-in')).toBeNull()
  await wait(MIN_MS)
  render(<Rolling text="Running the tests" />)
  expect(shown()).toBe('Running the tests')
  expect(host.querySelector('.roll-now')!.classList.contains('roll-in')).toBe(true)
  expect(host.querySelector('.roll-out')!.textContent).toBe('Reading the code')
  await wait(OUT_MS)
  expect(host.querySelector('.roll-out')).toBeNull()
})

it('a phrase stays at least 700 ms; of a burst, the latest wins', async () => {
  render(<Rolling text="Reading the code" />)
  await wait(MIN_MS)
  render(<Rolling text="Searching the code" />)
  expect(shown()).toBe('Searching the code')
  await wait(200)
  render(<Rolling text="Editing the code" />)
  await wait(200)
  render(<Rolling text="Running the tests" />)
  // Three changes within a second: the first is still being read.
  expect(shown()).toBe('Searching the code')
  await wait(MIN_MS - 401)
  expect(shown()).toBe('Searching the code')
  await wait(1)
  expect(shown()).toBe('Running the tests')
  expect(host.textContent).not.toContain('Editing the code')
})

it('a change back to what is on screen cancels the pending one', async () => {
  render(<Rolling text="A" />)
  await wait(MIN_MS)
  render(<Rolling text="B" />)
  render(<Rolling text="C" />)
  render(<Rolling text="B" />)
  await wait(MIN_MS * 2)
  expect(shown()).toBe('B')
})

it('the presence line: the author’s default words, its label read once, the time only after ten seconds', async () => {
  render(<Presence author="claude" since={Date.now()} />)
  const line = host.querySelector('.presence')!
  expect(line.getAttribute('role')).toBe('status')
  expect(line.getAttribute('aria-label')).toBe('claude is working')
  expect(shown()).toBe('claude is working')
  expect(line.querySelector('.spin.fluo')).not.toBeNull()
  expect(line.querySelectorAll('.dots i')).toHaveLength(3)
  expect(host.querySelector('.presence-time')).toBeNull()
  await wait(9_000)
  expect(host.querySelector('.presence-time')).toBeNull()
  await wait(3_000)
  expect(host.querySelector('.presence-time')!.textContent).toBe('· 10 s')
  await wait(120_000)
  expect(host.querySelector('.presence-time')!.textContent).toBe('· 2 min')
  // What it does now is what a screen reader hears too (the words on screen are hidden from it: they roll).
  render(<Presence author="claude" since={Date.now()} words="Running the tests" />)
  expect(shown()).toBe('Running the tests')
  expect(host.querySelector('.presence')!.getAttribute('aria-label')).toBe('Running the tests')
})

it('weevboss: its logo, no words; a queued message is said, in words and in the label; writing rests the mark', () => {
  render(<Presence author="weevboss" />)
  const line = () => host.querySelector('.presence')!
  expect(line().classList.contains('boss-working')).toBe(true)
  expect(line().querySelector('.working-logo')).not.toBeNull()
  expect(line().querySelector('.roll.blank')).not.toBeNull()
  expect(line().getAttribute('aria-label')).toBe('weevboss is working')
  render(<Presence author="weevboss" queued />)
  expect(shown()).toBe('will read your message next')
  expect(line().getAttribute('aria-label')).toBe('weevboss is working, will read your message next')
  render(<Presence author="weevboss" writing />)
  expect(line().classList.contains('writing')).toBe(true)
  setLang('fr')
  render(<Presence author="weevboss" queued />)
  expect(line().getAttribute('aria-label')).toBe('weevboss travaille, lira ton message ensuite')
})

it('a given mark replaces the star', () => {
  render(<Presence author="Nightly check" mark={<i className="own-mark" />} />)
  expect(host.querySelector('.own-mark')).not.toBeNull()
  expect(host.querySelector('.spin')).toBeNull()
})

function Turn({ working, since, out }: { working: boolean; since?: number | null; out: (v: { done: boolean; tookMs: number }) => void }) {
  const v = useTurnEnd(working, since)
  useEffect(() => {
    out(v)
  })
  return v.done ? <Done tookMs={v.tookMs} /> : null
}

it('a turn of twenty seconds or more ends with « done in … » for a moment; a quick one with nothing', async () => {
  let last = { done: false, tookMs: 0 }
  const out = (v: typeof last) => (last = v)
  render(<Turn working out={out} />)
  await wait(LONG_TURN_MS - 1_000)
  render(<Turn working={false} out={out} />)
  expect(last.done).toBe(false)
  expect(host.querySelector('.presence.done')).toBeNull()

  render(<Turn working out={out} />)
  await wait(LONG_TURN_MS + 100_000)
  render(<Turn working={false} out={out} />)
  expect(last).toEqual({ done: true, tookMs: LONG_TURN_MS + 100_000 })
  const done = host.querySelector('.presence.done')!
  expect(done.textContent).toBe('done in 2 min')
  expect(done.getAttribute('aria-label')).toBe('done in 2 min')
  expect(done.querySelector('.spin')).toBeNull()
  await wait(1_600)
  expect(last.done).toBe(false)
  expect(host.querySelector('.presence.done')).toBeNull()
})

it('the turn is timed from its real start when known, and not marked when it ends out of sight', async () => {
  let last = { done: false, tookMs: 0 }
  const out = (v: typeof last) => (last = v)
  render(<Turn working since={Date.now() - 45_000} out={out} />)
  render(<Turn working={false} out={out} />)
  expect(last).toEqual({ done: true, tookMs: 45_000 })
  expect(host.textContent).toBe('done in 45 s')
  await wait(1_600)

  const vis = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  render(<Turn working since={Date.now() - 60_000} out={out} />)
  render(<Turn working={false} out={out} />)
  expect(last.done).toBe(false)
  vis.mockRestore()
})

it('WorkingMark and Working stand on the presence line, with the classes the threads rely on', () => {
  render(<WorkingMark author="claude" />)
  expect(host.querySelector('.who.presence')!.textContent).toContain('claude is working')
  render(<Working author="weevboss" />)
  expect(host.querySelector('.msg.working .boss-working[role=status]')).not.toBeNull()
  expect(host.querySelector('.msg.working')!.getAttribute('style') ?? '').not.toMatch(/height/)
})

it('a reaction settles in, and an empty one is none yet', () => {
  render(<Reaction emoji="" />)
  expect(host.querySelector('.reaction')).toBeNull()
  render(<Reaction emoji="👀" />)
  expect(host.querySelector('.reaction')!.textContent).toBe('👀')
})

it('shows localized recorded searches beside the character, updates and clears immediately even with a queued message',()=>{
 const search={sourceThreadId:'s',engine:'codex' as const,callId:'c',queries:['browser support'],at:1}
 render(<Presence author="weevboss" search={search} queued />)
 expect(shown()).toBe('Searching: browser support')
 expect(host.querySelector('.weevil-character')).not.toBeNull()
 expect(host.querySelector('[role="status"]')?.getAttribute('aria-label')).toContain('will read your message next')
 render(<Presence author="weevboss" search={{...search,queries:['new query']}} />)
 expect(shown()).toBe('Searching: new query')
 render(<Presence author="weevboss" />)
 expect(host.textContent).not.toContain('new query')
 setLang('fr')
 render(<Presence author="weevboss" search={search} />)
 expect(shown()).toBe('Recherche : browser support')
})

it('says weevboss\'s latest recorded action beside the character, the newer of it and its search, one line at a time', () => {
  setLang('en')
  const search = { sourceThreadId: 's', engine: 'claude' as const, callId: 'c', queries: ['OpenClaw stack'], at: 5 }
  render(<Presence author="weevboss" doing={{ kind: 'read', detail: 'boss-warm.ts', at: 3 }} search={search} />)
  expect(shown()).toBe('Searching: OpenClaw stack')
  render(<Presence author="weevboss" doing={{ kind: 'read', detail: 'boss-warm.ts', at: 9 }} search={search} />)
  expect(shown()).toBe('Reading boss-warm.ts')
  render(<Presence author="weevboss" doing={{ kind: 'say', detail: 'Check the GitHub releases', at: 12 }} />)
  expect(shown()).toBe('Check the GitHub releases')
  render(<Presence author="weevboss" doing={{ kind: 'run', detail: 'weevils send', at: 13 }} />)
  expect(shown()).toBe('Running weevils send')
  render(<Presence author="weevboss" />)
  expect(host.textContent).not.toContain('weevils send')
})
