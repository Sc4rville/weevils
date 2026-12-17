// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { LONG_WAIT_MS, Syncing, WeevilLoading } from './loading'
import { setLang } from '../i18n'

it('loading has an articulated character, silent content scaffolding and a plain status', () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  setLang('fr')
  const host = document.createElement('div'); document.body.append(host)
  const r = createRoot(host)
  act(() => r.render(<WeevilLoading />))
  expect(host.querySelector('.weevil-loading .weevil-character.walking svg')).not.toBeNull()
  expect(host.querySelectorAll('[role=status]')).toHaveLength(1)
  expect(host.querySelectorAll('.wv-leg')).toHaveLength(6)
  expect(host.querySelector('.weevil-skeleton[aria-hidden=true]')).not.toBeNull()
  expect(host.textContent).toBe('On prépare tout…')
  act(() => r.unmount()); host.remove(); setLang(null)
})

it('only after a long wait does the line say so, calmly, never as an error', () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  setLang('en')
  const host = document.createElement('div'); document.body.append(host)
  const r = createRoot(host)
  act(() => r.render(<Syncing />))
  expect(host.textContent).toBe('Getting things ready…')
  act(() => void vi.advanceTimersByTime(LONG_WAIT_MS - 1000))
  expect(host.textContent).toBe('Getting things ready…')
  act(() => void vi.advanceTimersByTime(2000))
  expect(host.textContent).toBe('This is taking longer than usual…')
  expect(host.querySelector('[role=alert]')).toBeNull()
  act(() => r.render(<WeevilLoading kind="feed" />))
  expect(host.querySelector('[role=status]')?.textContent).toBe('Checking for new posts…')
  act(() => r.render(<WeevilLoading kind="messages" inline />))
  expect(host.querySelector('[role=status]')?.textContent).toBe('Loading messages…')
  expect(host.querySelector('.weevil-skeleton')).toBeNull()
  act(() => r.unmount()); host.remove(); setLang(null); vi.useRealTimers()
})
