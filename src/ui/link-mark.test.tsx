// @vitest-environment happy-dom
// A logo on every link (docs/LINKS.md, 2026-12-15, « les liens précis et logotés »): in a message, a link wears the
// mark of where its tap goes, before its words: GitHub's for GitHub, weevils' own for a session or an action of
// weevils', the site's own icon (through weevils' server) for any other site, a globe when it has none. A raw address
// is shown as a clean short name. The mark is part of the link: a tap on it is a tap on the link.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('../api', () => ({ api: { setupDo: vi.fn(async () => ({})) } }))
const { Prose } = await import('./bits')
const { Ctx } = await import('./app-context')

let root: Root
let host: HTMLElement
const push = vi.fn()

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  globalThis.fetch = (async () => new Response(JSON.stringify({ pages: [] }))) as typeof fetch
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

function render(text: string) {
  const ctx = { snap: { projects: [], sessions: [{ id: 'e9595ae5-0000-4000-8000-000000000000', title: 'Fix the DNS' }], config: {} }, push, refresh: () => {}, colors: {} }
  act(() => root.render(<Ctx.Provider value={ctx as never}><Prose text={text} /></Ctx.Provider>))
  return [...host.querySelectorAll('a')].map((a) => {
    const m = a.querySelector('.lk-mark') as HTMLElement | null
    return { text: a.textContent, mark: m?.style.getPropertyValue('--lk-icon') || m?.getAttribute('src') || null, a, m }
  })
}

it('a link to a known site wears its brand, its words stay the action', () => {
  const [l] = render('Tu peux soit [m’autoriser l’accès au repo](https://github.com/acme/shop/settings/access), soit me dire « passe par weevboss ».')
  expect(l.text).toBe('m’autoriser l’accès au repo')
  expect(l.mark).toBe('url(/link-icons/github.svg)')
  // The mark is inside the link, before the words, held on the line with the first word.
  expect(l.a.firstElementChild?.className).toBe('lk-lead')
  expect(l.a.firstElementChild?.firstElementChild).toBe(l.m)
  expect(l.a.firstElementChild?.textContent).toBe('m’autoriser')
  expect(l.m?.getAttribute('aria-hidden')).toBe('true')
})

it('a raw address is shown as its site and what in it is meant, never the address', () => {
  const links = render('Le DNS : https://hpanel.hostinger.com/domain/example.com/dns, la PR https://github.com/acme/shop/pull/12 et www.example.org.')
  expect(links.map((l) => [l.text, l.mark])).toEqual([
    ['Hostinger › example.com › dns', 'url(/link-icons/hostinger.svg)'],
    ['acme/shop #12', 'url(/link-icons/github.svg)'],
    ['example.org', '/api/link-icon/example.org'],
  ])
  expect(links[0].a.getAttribute('href')).toBe('https://hpanel.hostinger.com/domain/example.com/dns')
  expect(links[0].a.getAttribute('title')).toBe('https://hpanel.hostinger.com/domain/example.com/dns')
})

it('a site with no icon wears the globe, at once and for its next links', () => {
  const [l] = render('[the shop](https://noicon.example.net/cart)')
  expect(l.mark).toBe('/api/link-icon/noicon.example.net')
  act(() => void l.m!.dispatchEvent(new Event('error')))
  expect((host.querySelector('a .lk-mark') as HTMLElement).style.getPropertyValue('--lk-icon')).toBe('url(/link-icons/_web.svg)')
  const [again] = render('[the cart again](https://noicon.example.net/cart)')
  expect(again.mark).toBe('url(/link-icons/_web.svg)')
})

it('a place in weevils wears weevils’ mark; an action that goes through a brand wears that brand', () => {
  const links = render('[your session](/#s=e9595ae5), [For you](/#foryou), [connect your GitHub](/#do=github), [Connect Claude](/#do=claude), [skip](/#do=skip.claude), and [/#s=e9595ae5](/#s=e9595ae5)')
  expect(links.map((l) => [l.text, l.mark])).toEqual([
    ['your session', 'url(/link-icons/_weevils.svg)'],
    ['For you', 'url(/link-icons/_weevils.svg)'],
    ['connect your GitHub', 'url(/link-icons/github.svg)'],
    ['Connect Claude', 'url(/link-icons/claude.svg)'],
    ['skip', 'url(/link-icons/_weevils.svg)'],
    // A bare session address reads as the session's title.
    ['Fix the DNS', 'url(/link-icons/_weevils.svg)'],
  ])
})

it('a tap on the mark is a tap on the link', () => {
  const [l] = render('[your session](/#s=e9595ae5)')
  push.mockReset()
  act(() => void l.m!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })))
  expect(push).toHaveBeenCalledWith({ kind: 'session', id: 'e9595ae5-0000-4000-8000-000000000000' })
})
