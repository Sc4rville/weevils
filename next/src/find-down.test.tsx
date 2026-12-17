// @vitest-environment happy-dom
// Something arrived under what you read in weevboss's thread: the find row's back sign turns into a down arrow in its
// very place, over the box, never a button floating over the thread's words (17 Dec, « c moche ça »).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'

globalThis.ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} } as never
const { FindBar } = await import('./find.tsx')
const { setLang } = await import('../../src/i18n/index.ts')

let root: Root
let host: HTMLElement
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  setLang('en')
  host = document.createElement('div')
  host.innerHTML = '<div class="nx-thread"><div class="msg band tone">mine</div></div>'
  document.body.appendChild(host)
  const row = document.createElement('div')
  host.appendChild(row)
  root = createRoot(row)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

it('the back sign becomes « new below » while something waits under what you read, and goes back once you are there', async () => {
  let went = 0
  const thread = () => host.querySelector<HTMLElement>('.nx-thread')
  act(() => root.render(<FindBar thread={thread} down={{ show: true, go: () => void went++ }} />))
  expect(host.querySelector('.nx-find-back')).toBeNull()
  const down = host.querySelector<HTMLButtonElement>('.nx-find-down')!
  expect(down.getAttribute('aria-label')).toBe('new below: go there')
  await act(async () => down.click())
  expect(went).toBe(1)
  act(() => root.render(<FindBar thread={thread} down={{ show: false, go: () => {} }} />))
  expect(host.querySelector('.nx-find-down')).toBeNull()
  expect(host.querySelector('.nx-find-back')).not.toBeNull()
})
