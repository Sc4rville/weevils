// @vitest-environment happy-dom
// Reply suggestions inside the empty box (Composer `suggest`, server/reply-suggestions.ts).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
vi.mock('../api', () => ({ api: {} }))
import { Composer } from './bits'
import { setLang } from '../i18n'

let root: Root
let host: HTMLDivElement
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  setLang('en')
  sessionStorage.clear()
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount()); host.remove()
  vi.restoreAllMocks(); setLang(null)
})
const items = ['Show me the interface', 'What would it cost per message?']
const render = (onPick = vi.fn(), onShown = vi.fn(), send = vi.fn()) => {
  act(() => root.render(<Composer label="message" placeholder="message" multiline onSend={send} suggest={{ items, onPick, onShown }} />))
  return { onPick, onShown, send }
}
const pills = () => [...host.querySelectorAll<HTMLButtonElement>('.suggest-line .suggest')]
const box = () => host.querySelector('textarea')!
const type = (v: string) => act(() => {
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
  set.call(box(), v)
  box().dispatchEvent(new Event('input', { bubbles: true }))
})

it('shows the suggestions inside the empty box, said once as shown, the box marked for its layout', () => {
  const { onShown } = render()
  expect(pills().map((b) => b.textContent)).toEqual(items)
  expect(host.querySelector('form')!.hasAttribute('data-suggest')).toBe(true)
  expect(host.querySelector('.suggest-line')!.getAttribute('aria-label')).toBe('Suggested replies')
  expect(onShown).toHaveBeenCalledTimes(1)
})

it('a tap puts the suggestion in the box, unsent, to change first; the row leaves', async () => {
  const { onPick, send } = render()
  await act(async () => pills()[1].click())
  expect(onPick).toHaveBeenCalledWith(1)
  expect(box().value).toBe(items[1])
  expect(send).not.toHaveBeenCalled()
  expect(pills()).toHaveLength(0)
  expect(host.querySelector('form')!.hasAttribute('data-suggest')).toBe(false)
})

it('goes away as soon as something is typed, and comes back when the box is empty again', () => {
  render()
  type('my own words')
  expect(pills()).toHaveLength(0)
  type('')
  expect(pills()).toHaveLength(2)
})

it('nothing shows without suggestions', () => {
  act(() => root.render(<Composer label="message" placeholder="message" multiline onSend={vi.fn()} suggest={{ items: [], onPick: vi.fn() }} />))
  expect(host.querySelector('.suggest-line')).toBeNull()
  expect(host.querySelector('form')!.hasAttribute('data-suggest')).toBe(false)
})
