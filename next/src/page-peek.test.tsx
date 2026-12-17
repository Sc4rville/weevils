// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { Message } from '../../shared/api.ts'

let pages: { slug: string; kind?: string; title?: string; path?: string }[] = []
let files: Record<string, unknown> = {}
globalThis.fetch = (async (url: string) => {
  if (url === '/api/pages') return new Response(JSON.stringify({ pages: pages.map((p) => ({ kind: 'report', title: p.slug, path: `/p/report/${p.slug}`, updatedAt: 1, ...p })) }))
  return url in files ? new Response(JSON.stringify(files[url])) : new Response('{}', { status: 404 })
}) as typeof fetch

const { peeksOf, PagePeek, PEEKS, inPage } = await import('./page-peek.tsx')
const { setLang } = await import('../../src/i18n/index.ts')

const msg = (id: string, role: Message['role'], text: string): Message => ({ id, role, text, at: 1 })

it('the newest replies show the page they link, each page once, never more than a few (a proposal too)', () => {
  const thread = [
    msg('a', 'assistant', 'Here: [the plan](/p/report/the-plan)'),
    msg('b', 'user', 'and the leads? /p/opportunities/leads'),
    msg('c', 'assistant', 'Done: [leads](/p/opportunities/leads), and the plan again /p/report/the-plan'),
    msg('d', 'assistant', 'Pick one: [options](/p/proposal/options)'),
    msg('e', 'assistant', 'The plan is updated: [the plan](/p/report/the-plan)'),
  ]
  const peeks = peeksOf(thread, [])
  expect(PEEKS).toBe(2)
  expect([...peeks]).toEqual([
    ['e', '/p/report/the-plan'],
    ['d', '/p/proposal/options'],
  ])
})

it('a reply with no page of this weevils shows nothing under it', () => {
  const thread = [
    msg('a', 'assistant', 'See https://example.org/p/report/elsewhere and the docs'),
    msg('b', 'assistant', 'No link here'),
    msg('c', 'user', '[mine](/p/report/mine)'),
  ]
  expect(peeksOf(thread, []).size).toBe(0)
  expect([...peeksOf([msg('d', 'assistant', 'https://weevils.example.net/p/report/mine')], ['weevils.example.net'])]).toEqual([['d', '/p/report/mine']])
})

let root: Root
let host: HTMLElement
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
})
const flush = () => act(() => new Promise((r) => setTimeout(r, 20)))

it('a page of its own look sits in the phone mockup, shrunk, its frame sandboxed and out of reach of taps', async () => {
  pages = [{ slug: 'the-plan' }]
  files = {}
  await act(async () => root.render(<PagePeek path="/p/report/the-plan" />))
  await flush()
  const phone = host.querySelector('.nx-page-in .fy-mock-phone')
  expect(phone).not.toBeNull()
  const frame = host.querySelector('.nx-page-in iframe')
  expect(frame?.getAttribute('src')).toBe('/p/report/the-plan')
  expect(frame?.getAttribute('sandbox')).toBe('allow-scripts')
  expect(frame?.getAttribute('tabindex')).toBe('-1')
  expect(host.querySelector('.nx-page-in')?.getAttribute('role')).toBe('link')
})

it('a Markdown page is drawn by the app in the theme (no frame, no foreign document), its pictures from its folder', async () => {
  pages = [{ slug: 'tonight', title: 'What came back tonight' }]
  files = { '/api/pages/tonight/markdown': { markdown: '# What came back\n\n**v1.1** is ready.\n\n![shot](shot.png)' } }
  await act(async () => root.render(<PagePeek path="/p/report/tonight" />))
  await flush()
  expect(host.querySelector('iframe')).toBeNull()
  expect(host.querySelector('.nx-page-mini')?.textContent).toContain('v1.1 is ready')
  expect(host.querySelector('.nx-page-in')?.getAttribute('aria-label')).toBe('What came back tonight')
  expect(host.querySelector('.nx-page-mini img')?.getAttribute('src') ?? host.innerHTML).toContain('/p/report/tonight/shot.png')
})

it('a proposal shows its choice at a glance: why, then each option with its box', async () => {
  pages = [{ slug: 'options', kind: 'proposal', path: '/p/proposal/options' }]
  files = { '/api/pages/options/proposal': { slug: 'options', path: '/p/proposal/options', title: 'Pick one', why: 'Two ways to go', items: [{ id: 'a', title: 'The quick one', state: 'proposed' }, { id: 'b', title: 'The slow one', state: 'building' }], from: { label: 'weevboss', live: true }, createdAt: 1, updatedAt: 1 } }
  await act(async () => root.render(<PagePeek path="/p/proposal/options" />))
  await flush()
  expect(host.querySelector('iframe')).toBeNull()
  expect([...host.querySelectorAll('.nx-page-mini-items li')].map((l) => l.textContent)).toEqual(['The quick one', 'The slow one'])
  expect(host.querySelectorAll('.nx-page-mini-box.on').length).toBe(1)
})

it('relative links of a Markdown page point inside its folder; addresses and anchors stay', () => {
  expect(inPage('![a](shot.png) [b](./notes.md) [c](https://x.org/y) [d](/p/report/z) [e](#top)', '/p/report/r')).toBe('![a](/p/report/r/shot.png) [b](/p/report/r/notes.md) [c](https://x.org/y) [d](/p/report/z) [e](#top)')
})

it('a page deleted since leaves nothing behind', async () => {
  pages = [{ slug: 'another' }]
  await act(async () => root.render(<PagePeek path="/p/report/the-plan" />))
  await flush()
  expect(host.querySelector('iframe')).toBeNull()
  expect(host.textContent).toBe('')
})
