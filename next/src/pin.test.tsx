// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setLang } from '../../src/i18n'
import { Pin, PinMark } from './pin.tsx'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let host: HTMLDivElement, root: Root
beforeEach(() => { setLang('en'); host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(async () => { await act(async () => root.unmount()); host.remove(); setLang(null) })
const pin = () => host.querySelector<HTMLElement>('.nx-pin')!
const tap = () => act(async () => pin().click())

it('a tap on the pin unpins at once, with no label nor question; the row behind does not get it', async () => {
  const unpin = vi.fn(), row = vi.fn()
  await act(async () => root.render(<button onClick={row}><PinMark name="shop" onUnpin={unpin} /></button>))
  expect(pin().getAttribute('aria-label')).toBe('Unpin shop')
  await tap()
  expect(unpin).toHaveBeenCalledTimes(1)
  expect(row).not.toHaveBeenCalled()
  expect(pin().textContent).toBe('')
})

it('a pin with nothing to unpin is only a mark', async () => {
  await act(async () => root.render(<PinMark />))
  await tap()
  expect(pin().getAttribute('role')).toBeNull()
})

it('the one pin: thin while what it holds waits, filled with the « do » colour once pinned, one tap swaps them', async () => {
  const toggle = vi.fn()
  await act(async () => root.render(<Pin on={false} name="Machines" onToggle={toggle} />))
  const b = host.querySelector<HTMLButtonElement>('button.nx-pin-btn')!
  expect(b.getAttribute('aria-label')).toBe('Pin Machines')
  expect(b.getAttribute('aria-pressed')).toBe('false')
  expect(b.classList.contains('nx-pin-on')).toBe(false)
  await act(async () => b.click())
  expect(toggle).toHaveBeenCalledWith(true)
  await act(async () => root.render(<Pin on name="Machines" onToggle={toggle} />))
  expect(b.getAttribute('aria-label')).toBe('Unpin Machines')
  expect(b.classList.contains('nx-pin-on')).toBe(true)
  expect(b.classList.contains('lk-do')).toBe(true)
  await act(async () => b.click())
  expect(toggle).toHaveBeenLastCalledWith(false)
})
