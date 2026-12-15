// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
const nav = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('./app-context', () => ({ useApp: () => ({ push: nav.push }) }))
import { Rich } from './bits'
import { FeedText } from './foryou-links'

it('a page link is a living link in the thread and in For you, and opens the page in the app', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ pages: [{ slug: 'content', kind: 'library', title: 'Content library', path: '/p/library/content', updatedAt: 1 }] }))))
  const host = document.createElement('div'), root = createRoot(host)
  document.body.append(host)
  try {
    await act(async () => { root.render(<><Rich text={`See [this week's leads](http://${location.host}/p/opportunities/leads) and https://example.com/x`} /><FeedText text={`Library: http://${location.host}/p/library/content`} /></>) })
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    const living = [...host.querySelectorAll('a.living')]
    // Pages are results to look at, whatever their kind; another site is « web » (shared/link-colors.ts).
    expect(living.map((a) => [a.className, a.textContent])).toEqual([['living lk-look', "this week's leads"], ['url living lk-web', 'example.com › x'], ['living lk-look', 'Content library']])
    expect(host.querySelector('a.url')?.getAttribute('href')).toBe('https://example.com/x')
    // Each link wears the mark of where it goes: weevils' own for a page, the site's icon (through weevils) for another site.
    expect(living.map((a) => a.querySelector('.lk-mark')?.className)).toEqual(['lk-mark lk-mark-own', 'lk-mark lk-fav', 'lk-mark lk-mark-own'])
    await act(async () => { (living[0] as HTMLAnchorElement).click() })
    expect(nav.push).toHaveBeenCalledWith({ kind: 'webpage', path: '/p/opportunities/leads', title: "this week's leads", pageKind: 'opportunities' })
  } finally {
    act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})

it('colours every link by what its tap does, and never colours bold you cannot tap', async () => {
  const host = document.createElement('div'), root = createRoot(host)
  document.body.append(host)
  try {
    const text = [
      '**Connect your AI.** [Connect Claude](/#do=claude) · [skip](/#do=skip.claude)',
      `Open [Claude's sign-in page](https://claude.ai/oauth/x), or [your session](/#s=431a560f), or [For you](/#foryou).`,
      '[[win]]**You are set** and **plain**.',
    ].join('\n\n')
    const { Prose } = await import('./bits')
    await act(async () => { root.render(<Prose text={text} />) })
    const cat = (label: string) => [...host.querySelectorAll('a')].find((a) => a.textContent === label)?.className
    expect(cat('Connect Claude')).toBe('living lk-do')
    expect(cat('skip')).toBe('living lk-do')
    expect(cat("Claude's sign-in page")).toBe('url living lk-web')
    expect(cat('your session')).toBe('living lk-open')
    expect(cat('For you')).toBe('living lk-open')
    // Bold, a win included, is a plain <strong>: no living class, nothing coloured until a celebration runs.
    const strong = [...host.querySelectorAll('strong')]
    expect(strong.map((s) => [s.textContent, s.className])).toEqual([['Connect your AI.', ''], ['You are set', 'win'], ['plain', '']])
    expect(host.querySelector('strong .living, strong.living')).toBeNull()
  } finally {
    act(() => root.unmount())
    host.remove()
  }
})
