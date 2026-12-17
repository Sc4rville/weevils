// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setLang } from '../../src/i18n'

const app = { snap: { main: [], sideTalks: [] } }
vi.mock('../../src/ui/app-context', async () => ({ useApp: () => app, Ctx: (await import('react')).createContext(app) }))
const explain = vi.fn(async (_body: unknown) => ({ text: 'It opens the post.' }))
let talkIds = 0
const said = vi.fn(async (_id: string, _text: string) => ({ ok: true }))
vi.mock('../../src/api', () => ({ api: { explain: (b: unknown) => explain(b), sideTalkNew: async () => ({ id: `talk-${++talkIds}` }), sideTalkSay: (id: string, text: string) => said(id, text) } }))

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let host: HTMLDivElement, root: Root
beforeEach(() => { vi.useFakeTimers(); setLang('en'); explain.mockClear(); host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(async () => { window.getSelection()!.removeAllRanges(); await act(async () => root.unmount()); host.remove(); setLang(null); vi.useRealTimers() })

const { Select, onPhone } = await import('./select.tsx')
const select = async (el: Element) => {
  const r = document.createRange(); r.selectNodeContents(el)
  window.getSelection()!.removeAllRanges(); window.getSelection()!.addRange(r)
  await act(async () => { document.dispatchEvent(new Event('selectionchange')); vi.advanceTimersByTime(300) })
}
const bar = () => host.querySelector<HTMLElement>('.pick-bar')
const word = (name: string) => [...bar()!.querySelectorAll<HTMLButtonElement>('.qa-bar .word')].find((b) => b.textContent === name)!

function Page({ go }: { go: () => void }) {
  return (
    <section>
      <h2>For you</h2>
      <p className="txt">Night lens found three ideas</p>
      <button className="act" onClick={go}>Try this theme</button>
      <input className="field" defaultValue="my draft" />
    </section>
  )
}

it('a real selection anywhere opens the bar under it: explain, discuss, copy; explain answers with what is around it', async () => {
  await act(async () => root.render(<><Page go={() => {}} /><Select /></>))
  expect(bar()).toBeNull()
  await select(host.querySelector('.txt')!)
  expect([...bar()!.querySelectorAll('.qa-bar .word')].map((b) => b.textContent)).toEqual(['explain', 'discuss', 'copy'])
  // The bar never takes the selection away, and draws none of its own.
  expect(String(window.getSelection())).toBe('Night lens found three ideas')
  expect(host.querySelector('.pick-pill, .pick-mark, .pick-freeze')).toBeNull()
  // A touch on the bar holds it while the browser lets the selection go.
  await act(async () => { word('explain').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' })) })
  window.getSelection()!.removeAllRanges()
  await act(async () => { document.dispatchEvent(new Event('selectionchange')); vi.advanceTimersByTime(300) })
  await act(async () => { word('explain').click(); vi.useRealTimers(); await new Promise((ok) => setTimeout(ok, 0)) })
  expect(explain).toHaveBeenCalledWith(expect.objectContaining({ kind: 'ui', mode: 'explain', selection: 'Night lens found three ideas', title: 'For you' }))
  expect(bar()!.textContent).toContain('It opens the post.')
})

it('no selection, no bar: taps and buttons are the page\'s own; a field\'s selection is never explained', async () => {
  const go = vi.fn()
  await act(async () => root.render(<><Page go={go} /><Select /></>))
  await act(async () => host.querySelector<HTMLButtonElement>('.act')!.click())
  expect(go).toHaveBeenCalledTimes(1)
  expect(bar()).toBeNull()
  await select(host.querySelector('.field')!)
  expect(bar()).toBeNull()
})

it('the bar goes when the selection does, and a tap elsewhere lets a held bar go', async () => {
  await act(async () => root.render(<><Page go={() => {}} /><Select /></>))
  await select(host.querySelector('.txt')!)
  expect(bar()).not.toBeNull()
  window.getSelection()!.removeAllRanges()
  await act(async () => { document.dispatchEvent(new Event('selectionchange')); vi.advanceTimersByTime(300) })
  expect(bar()).toBeNull()
  await select(host.querySelector('.txt')!)
  await act(async () => { word('discuss').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' })) })
  await act(async () => { host.querySelector('h2')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' })) })
  expect(bar()).toBeNull()
})

it('a part of the page with its own context (a file) asks with it, and offers where it is used', async () => {
  const { askSources } = await import('../../src/ui/ask.tsx')
  await act(async () => root.render(<><div className="file"><p className="txt">const total = sum(rows)</p></div><Select /></>))
  const hit = vi.fn()
  askSources.set(host.querySelector('.file')!, { usage: true, onHit: hit, context: () => ({ kind: 'file', repo: 'shop', path: 'src/cart.ts', selection: 'const total = sum(rows)', from: 12, to: 12, around: 'function cart() {}' }) })
  await select(host.querySelector('.txt')!)
  expect([...bar()!.querySelectorAll('.qa-bar .word')].map((b) => b.textContent)).toEqual(['explain', 'where it’s used', 'ask', 'copy'])
  await act(async () => { word('explain').click(); vi.useRealTimers(); await new Promise((ok) => setTimeout(ok, 0)) })
  expect(explain).toHaveBeenCalledWith(expect.objectContaining({ kind: 'file', repo: 'shop', path: 'src/cart.ts', from: 12, mode: 'explain' }))
})

it('the words can differ by screen; the same everywhere by default', async () => {
  const { actionsAt } = await import('./select.tsx')
  expect(actionsAt(null)).toEqual(['explain', 'discuss', 'copy'])
})

it('discuss opens a side talk with the selection quoted on top, and the bar goes', async () => {
  const { useTalks } = await import('./side-talk.tsx')
  let seen: { quote?: string; open: boolean }[] = []
  function Probe() { seen = useTalks(); return null }
  await act(async () => root.render(<><Page go={() => {}} /><Select /><Probe /></>))
  await select(host.querySelector('.txt')!)
  await act(async () => { word('discuss').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' })) })
  await act(async () => word('discuss').click())
  expect(seen.at(-1)).toMatchObject({ quote: 'Night lens found three ideas', open: true })
  expect(bar()).toBeNull()
})

const thread = [{ id: 'm1', role: 'assistant' as const, text: 'The migration runs twice because the lock is per process.', at: 1 }, { id: 'm2', role: 'user' as const, text: 'ok, fix it', at: 2 }]
function Thread() {
  return <div className="thread"><div data-mid="m1"><p className="said">the lock is per process</p></div><div data-mid="m2"><p>ok, fix it</p></div></div>
}

it('explain on a passage of a thread opens a side talk with that thread\'s own agent: the passage quoted, its lesson asked at once, no quick answer', async () => {
  const { threadSource } = await import('../../src/ui/askthread.tsx')
  const { useTalks } = await import('./side-talk.tsx')
  let seen: ReturnType<typeof useTalks> = []
  function Probe() { seen = useTalks(); return null }
  await act(async () => root.render(<><Thread /><Select /><Probe /></>))
  const off = threadSource(host.querySelector('.thread')!, () => ({ messages: thread, info: { title: 'weevboss', tool: 'weevboss' }, me: 'Sam' }))
  await select(host.querySelector('.said')!)
  expect([...bar()!.querySelectorAll('.qa-bar .word')].map((b) => b.textContent)).toEqual(['explain', 'discuss', 'copy'])
  await act(async () => { word('explain').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' })) })
  await act(async () => word('explain').click())
  expect(explain).not.toHaveBeenCalled()
  expect(seen.at(-1)).toMatchObject({ quote: 'the lock is per process', open: true, working: true })
  expect(seen.at(-1)!.session).toBeUndefined()
  expect(seen.at(-1)!.turns.map((t) => t.text)).toEqual(['Explain this to me.'])
  expect(bar()).toBeNull()
  expect(String(window.getSelection())).toBe('')
  await act(async () => { vi.useRealTimers(); await new Promise((ok) => setTimeout(ok, 0)) })
  expect(said).toHaveBeenLastCalledWith(expect.stringMatching(/^talk-/), 'Explain this to me.')
  off()
})

it('a passage of a thread no side talk can take (not the thread in front) gets the quick answer, read with the messages around it', async () => {
  const { threadSource } = await import('../../src/ui/askthread.tsx')
  await act(async () => root.render(<><Thread /><Select /></>))
  const off = threadSource(host.querySelector('.thread')!, () => ({ messages: thread, info: { title: 'Fix login', tool: 'claude', session: 'S9', project: 'shop' }, me: 'Sam' }))
  await select(host.querySelector('.said')!)
  await act(async () => { word('explain').click(); vi.useRealTimers(); await new Promise((ok) => setTimeout(ok, 0)) })
  expect(explain).toHaveBeenCalledWith(expect.objectContaining({ kind: 'conv', mode: 'explain', title: 'Fix login', tool: 'claude', project: 'shop', selection: 'the lock is per process' }))
  expect((explain.mock.calls[0][0] as { around: string }).around).toContain('[claude] The migration runs twice')
  expect((explain.mock.calls[0][0] as { around: string }).around).toContain('[Sam] ok, fix it')
  off()
})

it('a selection inside a side talk opens no bar: it is a talk already, and the bar would cover its field', async () => {
  await act(async () => root.render(<><section className="nx-talk"><p className="said">It means two decisions wait for you</p></section><Select /></>))
  await select(host.querySelector('.said')!)
  expect(bar()).toBeNull()
})

it('a finger\'s tap on a word acts when it lifts, once: the browser\'s own click, which Apple\'s menu may swallow, is cancelled', async () => {
  await act(async () => root.render(<><Page go={() => {}} /><Select /></>))
  await select(host.querySelector('.txt')!)
  const w = word('explain')
  const at = { clientX: 5, clientY: 5 }
  document.elementFromPoint = () => w
  const touch = (type: string) => {
    const e = new Event(type, { bubbles: true, cancelable: true }) as Event & { touches: unknown[]; changedTouches: unknown[] }
    Object.assign(e, { touches: type === 'touchend' ? [] : [at], changedTouches: [at] })
    w.dispatchEvent(e)
    return e
  }
  await act(async () => { w.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' })); touch('touchstart') })
  let end!: Event
  await act(async () => { end = touch('touchend'); vi.useRealTimers(); await new Promise((ok) => setTimeout(ok, 0)) })
  expect(end.defaultPrevented).toBe(true)
  expect(explain).toHaveBeenCalledTimes(1)
  expect(bar()!.textContent).toContain('It opens the post.')
})

it('on a phone the bar is never where Apple\'s menu goes, and stays on screen', () => {
  // Mid-screen: under the end handle (the menu is above the selection).
  expect(onPhone({ top: 300, bottom: 320, left: 20 }, 844)).toEqual({ top: 350, maxHeight: 422 })
  // Near the bottom: above the menu, never on it.
  const low = onPhone({ top: 760, bottom: 780, left: 20 }, 844)
  expect(low.bottom).toBe(844 - (760 - 64))
  // Near the top: the menu goes under the selection, the bar under the menu.
  expect(onPhone({ top: 70, bottom: 90, left: 20 }, 844).top).toBe(90 + 30 + 64)
})
