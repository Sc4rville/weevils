// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Connection, ConnectionRequest } from '../../shared/connections.ts'
import type { AppCtx } from './app-context'

let rows: Connection[]
const connect = vi.fn(async ({ id, action }: ConnectionRequest) => {
  const next: Connection = action === 'submit'
    ? { id, status: 'broken', reason: 'refused', action: 'retry' }
    : { id, status: 'connecting', step: { kind: 'key' }, action: 'cancel' }
  rows = rows.map(r => r.id === id ? next : r)
  return next
})
vi.mock('../api', () => ({ api: { connections: async () => rows, connect } }))
const { MotionGlobalConfig } = await import('motion/react')
MotionGlobalConfig.skipAnimations = true
const { Ctx } = await import('./app-context')
const { ConnectionsPage } = await import('./connections')
const { setLang } = await import('../i18n')

let host: HTMLElement
let root: Root
const finish = vi.fn()
const render = (first = false, initial?: string) => act(async () => {
  const ctx = { theme: 'light', snap: { machines: [{ id: 'm', name: 'Studio', online: true }] }, back: finish } as unknown as AppCtx
  root.render(<Ctx.Provider value={ctx}><ConnectionsPage initial={initial} finish={first ? finish : undefined} /></Ctx.Provider>)
})
const tap = (text: string) => act(async () => {
  const button = [...host.querySelectorAll('button')].find(x => x.textContent?.includes(text))
  expect(button).toBeDefined()
  button!.click()
})
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  setLang('en')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  rows = ['claude', 'codex', 'github', 'machine', 'OPENAI_API_KEY'].map(id => ({ id, status: 'disconnected', action: 'connect' }))
  vi.clearAllMocks()
})
afterEach(() => { act(() => root.unmount()); host.remove(); setLang(null) })

it('offers pairing and both engines before the first conversation, and allows skipping', async () => {
  await render(true)
  for (const text of ['Add a machine', 'Connect Claude', 'Connect Codex', 'Connect GitHub']) expect(host.textContent).toContain(text)
  expect(host.textContent).toContain('reuses that account')
  await tap('Skip for now')
  expect(finish).toHaveBeenCalledOnce()
  expect(connect).not.toHaveBeenCalled()
})

it.each(['claude', 'codex'])('opening %s settings still requires a deliberate tap', async id => {
  await render(false, id)
  expect(host.textContent).toContain('subscription')
  expect(connect).not.toHaveBeenCalled()
  await tap(id === 'claude' ? 'Claude' : 'Codex')
  expect(connect).toHaveBeenCalledWith({ id, action: 'connect' })
})

it('only a verified AI changes Skip to Continue', async () => {
  rows[1] = { id: 'codex', status: 'connected', action: 'check' }
  await render(true)
  await tap('Continue')
  expect(finish).toHaveBeenCalledOnce()
  expect(connect).not.toHaveBeenCalled()
})

it('submits a masked key directly and gives a reason and a retry on rejection', async () => {
  await render()
  await tap('API keys')
  await tap('OpenAI API')
  const input = host.querySelector('input')!
  expect(input.type).toBe('password')
  input.value = 'test-value'
  await tap('Verify')
  expect(connect).toHaveBeenLastCalledWith({ id: 'OPENAI_API_KEY', action: 'submit', value: 'test-value' })
  expect(input.value).toBe('')
  expect(host.textContent).toContain('The provider rejected this key.')
  expect(host.textContent).not.toContain('test-value')
  await tap('Try again')
  expect(connect).toHaveBeenLastCalledWith({ id: 'OPENAI_API_KEY', action: 'retry' })
})
