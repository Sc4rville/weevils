// @vitest-environment happy-dom
// A bug that breaks the screen while it draws (2026-12-05, « never feel blocked »): no blank page, no red wall, no stack
// trace. weevils reloads quietly once; when it already did a moment ago, one friendly line with a link to start again.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setLang } from '../i18n'
import { CalmBoundary, quietReload } from './calm-boundary'

let root: Root
let host: HTMLElement
const text = () => (host.textContent ?? '').replace(/\s+/g, ' ').trim()

function Broken(): never {
  throw new Error('TypeError: Cannot read properties of undefined (reading "sessions")')
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  sessionStorage.clear()
  setLang('en')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  setLang(null)
  vi.restoreAllMocks()
})

it('the first snag reloads quietly, saying « one moment », never the raw error', () => {
  const reload = vi.fn()
  act(() => root.render(<CalmBoundary reload={reload}><Broken /></CalmBoundary>))
  expect(reload).toHaveBeenCalledTimes(1)
  expect(text()).toBe('One moment, getting the screen back on its feet…')
  expect(text()).not.toMatch(/error|TypeError|undefined|wrong/i)
  expect(host.querySelector('[role="alert"], .alert, .err, .error')).toBeNull()
})

it('a second snag within a minute does not loop: one calm line, the way on as a link, still no error', () => {
  const reload = vi.fn()
  sessionStorage.setItem('weevils-calm-reload', String(Date.now() - 5_000))
  act(() => root.render(<CalmBoundary reload={reload}><Broken /></CalmBoundary>))
  expect(reload).not.toHaveBeenCalled()
  expect(text()).toBe('This screen needs a fresh start. Your agents keep working meanwhile: open weevils again.')
  const link = host.querySelector<HTMLAnchorElement>('.calm-snag a.living')!
  expect(host.querySelector('.calm-snag button')).toBeNull()
  act(() => link.click())
  expect(reload).toHaveBeenCalledTimes(1)
})

it('a healthy screen renders as is', () => {
  act(() => root.render(<CalmBoundary><p>hello</p></CalmBoundary>))
  expect(text()).toBe('hello')
})

it('quietReload: once a minute at most', () => {
  const reload = vi.fn()
  expect(quietReload(1_000_000, reload)).toBe(true)
  expect(quietReload(1_030_000, reload)).toBe(false)
  expect(quietReload(1_070_000, reload)).toBe(true)
  expect(reload).toHaveBeenCalledTimes(2)
})
