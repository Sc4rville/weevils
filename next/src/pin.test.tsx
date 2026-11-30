// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setLang } from '../../src/i18n'
import { PinMark } from './pin.tsx'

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
