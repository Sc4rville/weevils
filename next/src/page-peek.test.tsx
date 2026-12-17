// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { Message } from '../../shared/api.ts'

let pages: { slug: string }[] = []
globalThis.fetch = (async () => new Response(JSON.stringify({ pages }))) as typeof fetch

const { peeksOf, PagePeek, PEEKS } = await import('./page-peek.tsx')
const { setLang } = await import('../../src/i18n/index.ts')

const msg = (id: string, role: Message['role'], text: string): Message => ({ id, role, text, at: 1 })

it('the newest replies show the page they link, each page once, never more than a few', () => {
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
    ['c', '/p/opportunities/leads'],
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

it('the page opens in the same sandboxed frame as a page opened full width', async () => {
  pages = [{ slug: 'the-plan' }]
  await act(async () => root.render(<PagePeek path="/p/report/the-plan" />))
  await flush()
  const frame = host.querySelector('.nx-page-in iframe')
  expect(frame?.getAttribute('src')).toBe('/p/report/the-plan')
  expect(frame?.getAttribute('sandbox')).not.toContain('allow-same-origin')
  expect(frame?.getAttribute('loading')).toBe('lazy')
})

it('a page deleted since leaves no empty frame behind', async () => {
  pages = [{ slug: 'another' }]
  await act(async () => root.render(<PagePeek path="/p/report/the-plan" />))
  await flush()
  expect(host.querySelector('iframe')).toBeNull()
  expect(host.textContent).toBe('')
})
