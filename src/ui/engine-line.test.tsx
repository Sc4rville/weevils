// @vitest-environment happy-dom
// Settings › « weevboss tourne sur » (prefs.tsx EngineLine, r1006): the engine weevboss is on now, named as people know
// it (Claude, ChatGPT, never Codex); a tap opens weevboss's model picker, the one place its AI is chosen (2026-12-07).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Snapshot, Tool } from '../../shared/api.ts'
import { MODEL_CONTROL_EVENT } from '../model-controls'

localStorage.setItem('weevils-language', 'fr')

const { EngineLine } = await import('./prefs.tsx')
const { Ctx } = await import('./app-context')

let root: Root
let host: HTMLDivElement
beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const mount = async (bossEngine: Tool | undefined, connectedEngines: Tool[] | undefined) => {
  const snap = { bossEngine, connectedEngines, setup: { provider: bossEngine } } as unknown as Snapshot
  await act(async () => root.render(<Ctx.Provider value={{ snap } as never}><EngineLine /></Ctx.Provider>))
}
const rows = () => [...host.querySelectorAll<HTMLButtonElement>('button.row')]
const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()

it('the engine weevboss is on, by its people name', async () => {
  await mount('codex', ['claude', 'codex'])
  expect(text(rows()[0])).toContain('weevboss tourne sur')
  expect(text(rows()[0])).toContain('ChatGPT')
  expect(host.textContent).not.toContain('Codex')
})

it('a tap opens weevboss’s model picker, no second list of engines here', async () => {
  await mount('claude', ['claude', 'codex'])
  const opened: unknown[] = []
  const on = (e: Event) => opened.push((e as CustomEvent).detail)
  addEventListener(MODEL_CONTROL_EVENT, on)
  await act(async () => rows()[0].click())
  removeEventListener(MODEL_CONTROL_EVENT, on)
  expect(opened).toEqual([{ id: '__main' }])
  expect(rows()).toHaveLength(1)
})

it('nothing connected yet, or an older weevilsd: no line, no engine named', async () => {
  await mount(undefined, [])
  expect(rows()).toEqual([])
  await mount(undefined, undefined)
  expect(rows()).toEqual([])
})
