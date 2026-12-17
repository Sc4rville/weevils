// @vitest-environment happy-dom
// Wide reading (wide.tsx): remembered per device, carried by the root, drawn by one token on large screens only.
import { expect, it } from 'vitest'
import { setWide } from './wide.tsx'

it('switches the root and remembers it on this device', () => {
  setWide(true)
  expect(document.documentElement.dataset.wide).toBe('1')
  expect(localStorage.getItem('weevils-wide')).toBe('1')
  setWide(false)
  expect(document.documentElement.dataset.wide).toBeUndefined()
  expect(localStorage.getItem('weevils-wide')).toBeNull()
})

