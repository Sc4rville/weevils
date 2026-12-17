// @vitest-environment happy-dom
// The weevil walks in one place only: under the last message of the thread being written (convo/presence.tsx). Every
// other wait shows it resting (2026-12-18, « l'animation marche dans des endroits random »).
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it } from 'vitest'
import { WeevilLoading, WeevilMark } from './loading'

it('a wait in a row or inside a screen shows the weevil resting; only a page that opens walks', () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div')
  const root = createRoot(host)
  act(() => root.render(<><WeevilMark label="copying" /><WeevilLoading inline /></>))
  expect(host.querySelectorAll('.walking')).toHaveLength(0)
  act(() => root.render(<WeevilLoading />))
  expect(host.querySelectorAll('.walking').length).toBeGreaterThan(0)
  act(() => root.unmount())
})
