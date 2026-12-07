// @vitest-environment happy-dom
// Rare screens (polish pass, 2026-12-07): a deleted page's link and a deleted conversation's link each say they are
// gone in one plain line with the way back as a link to tap (never an empty frame, never twenty seconds of
// « syncing… » once weevils has answered that it has no such thing), and a session on a machine that left the list
// is never named by its raw id.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Snapshot } from '../../shared/api.ts'

const sessionAnswer = vi.hoisted(() => ({ status: 404 as number | undefined }))
vi.mock('../api', () => ({
  api: {
    session: async () => Promise.reject(Object.assign(new Error('gone'), sessionAnswer.status ? { status: sessionAnswer.status } : {})),
    transcribeInfo: async () => ({ enabled: false }),
  },
}))
vi.mock('../push', () => ({ ensurePush: async () => {} }))
for (let p: object | null = HTMLElement.prototype; p; p = Object.getPrototypeOf(p)) if (Object.hasOwn(p, 'animate')) delete (p as { animate?: unknown }).animate

let pages: { slug: string }[] = []
globalThis.fetch = (async (url: string) => new Response(JSON.stringify(String(url).startsWith('/api/pages') ? { pages } : {}))) as typeof fetch

const { setLang } = await import('../i18n')
const { WebPage } = await import('./living-link')
const { PageView, offlinePlaceholder } = await import('./pages')
const { Ctx } = await import('./app-context')
const { GONE_SOON_MS } = await import('./gone')
const PM = (await import('../i18n/pages')).default

const snap = { version: 1, now: 1, machines: [], projects: [], sessions: [], config: { userName: '', exposeDomain: '', publicHost: '' } } as unknown as Snapshot
let root: Root
let host: HTMLElement
const render = async (node: React.ReactNode) => {
  const ctx = { snap, now: 1, offline: false, colors: {}, push: () => {}, replace: () => {}, back: () => {}, home: () => {} }
  await act(async () => root.render(<Ctx.Provider value={ctx as never}>{node}</Ctx.Provider>))
}
const flush = (ms = 20) => act(() => new Promise((r) => setTimeout(r, ms)))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  setLang('en')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

it('a deleted page says it is no longer here, with the way back as a link to tap, and no frame', async () => {
  pages = [{ slug: 'another-page' }]
  await render(<WebPage path="/p/report/old-leads" title="old leads" pageKind="report" />)
  await flush()
  expect(host.textContent).toContain('No longer here')
  expect(host.textContent).toContain('This page was closed or has moved.')
  expect(host.querySelector('iframe')).toBeNull()
  expect(host.querySelector('button.living.lk-do')?.textContent).toBe('Go back now')
})

it('a page that exists opens in its frame as before', async () => {
  pages = [{ slug: 'old-leads' }]
  await render(<WebPage path="/p/report/old-leads" title="old leads" pageKind="report" />)
  await flush()
  expect(host.querySelector('iframe')?.getAttribute('src')).toBe('/p/report/old-leads')
  expect(host.textContent).not.toContain('No longer here')
})

it('a deleted conversation says so a few seconds after weevils answers it has no such thing', async () => {
  sessionAnswer.status = 404
  await render(<PageView page={{ kind: 'session', id: 'gone-session' }} />)
  await flush(GONE_SOON_MS + 300)
  expect(host.textContent).toContain('No longer here')
})

it('a network miss keeps « syncing… » longer: it is not taken for a deleted conversation', async () => {
  sessionAnswer.status = undefined
  await render(<PageView page={{ kind: 'session', id: 'far-session' }} />)
  await flush(GONE_SOON_MS + 300)
  expect(host.textContent).not.toContain('No longer here')
})

it('an offline machine is named by its name, and never by a raw id once it left the list', () => {
  setLang('en')
  const t = { offlineOn: (m: string) => `${m} is offline: read only`, offlineGone: 'its machine is offline: read only' }
  expect(offlinePlaceholder(t, 'studio')).toBe('studio is offline: read only')
  expect(offlinePlaceholder(t, undefined)).toBe('its machine is offline: read only')
  expect(PM.en.offlineGone).not.toMatch(/[0-9a-f]{8}/)
})
