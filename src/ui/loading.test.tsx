// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { LONG_WAIT_MS, Syncing, WeevilEmpty, WeevilLoading, WeevilMark } from './loading'
import { setLang } from '../i18n'

it('loading has an articulated character, silent content scaffolding and a screen-reader status', () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  setLang('fr')
  const host = document.createElement('div'); document.body.append(host)
  const r = createRoot(host)
  act(() => r.render(<WeevilLoading />))
  expect(host.querySelector('.weevil-loading .weevil-character.walking svg')).not.toBeNull()
  expect(host.querySelectorAll('.wv-announcement[role=status]')).toHaveLength(1)
  expect(host.querySelectorAll('.wv-leg')).toHaveLength(6)
  expect(host.querySelector('.weevil-skeleton[aria-hidden=true]')).not.toBeNull()
  expect(host.textContent).toBe('On prépare tout…')
  act(() => r.unmount()); host.remove(); setLang(null)
})

it('a long wait changes only the accessibility announcement', () => {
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
  expect(host.querySelector('.wv-announcement')?.textContent).toBe('This is taking longer than usual…')
  expect(host.querySelector('[role=alert]')).toBeNull()
  act(() => r.render(<WeevilLoading kind="feed" />))
  expect(host.querySelector('[role=status]')?.textContent).toBe('Checking for new posts…')
  act(() => r.render(<WeevilLoading kind="messages" inline />))
  expect(host.querySelector('[role=status]')?.textContent).toBe('Loading messages…')
  expect(host.querySelector('.weevil-skeleton')).toBeNull()
  act(() => r.unmount()); host.remove(); setLang(null); vi.useRealTimers()
})

it('the only text in the scene, empty state and miniature belongs to the live region', () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    for (const [view, pose] of [
      [<WeevilLoading kind="feed" />, 'walking'],
      [<WeevilEmpty label="No posts" />, 'resting'],
      [<WeevilMark label="Reconnecting" />, 'walking'],
      [<WeevilMark label="No results" resting />, 'resting'],
    ] as const) {
      act(() => root.render(view))
      expect(host.querySelector(`.${pose} svg`)).not.toBeNull()
      const copy = host.cloneNode(true) as HTMLElement
      const status = copy.querySelector('.wv-announcement[role=status]')
      expect(status?.textContent).toBeTruthy()
      status!.remove()
      expect(copy.textContent).toBe('')
    }
  } finally {
    act(() => root.unmount())
  }
})
