import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { pageLink, pageLinks, slugOf } from '../shared/pages.ts'
import { ARCH_AROUND, ARCH_FILES, ARCH_ROWS, changedPieces, listItems, MACHINE_SLUG, pageHtml, PageRefused, Pages, scanLibrary, setSiteMark } from './pages.ts'
import { pageMark } from './link-icons.ts'
import A from './i18n/architecture.ts'

let tmp: string
let pages: Pages
const write = (rel: string, data: string | Buffer = 'x') => {
  const f = path.join(tmp, rel)
  fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.writeFileSync(f, data)
  return f
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-pages-'))
  pages = new Pages({ dataDir: path.join(tmp, 'data'), secret: 'secret', roots: [path.join(tmp, 'projects')] })
})
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

/** Serves one request through Pages.serve and returns status, headers and body. */
async function get(url: string, headers: Record<string, string> = {}) {
  const m = /^\/api\/page\/([\w-]{22})\/([a-z0-9-]+)(\/.*)?$/.exec(url)!
  const server = http.createServer((req, res) => pages.serve(req, res, m[1], m[2], m[3]))
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const port = (server.address() as any).port
  try {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, { headers, redirect: 'manual' })
    return { status: res.status, headers: res.headers, body: await res.text() }
  } finally {
    server.close()
  }
}

describe('page addresses', () => {
  it('keeps Markdown and bare page destinations while excluding outside hosts and duplicates', () => {
    expect(pageLinks('[Read it](https://w.example/p/report/requests) and http://localhost:4179/p/report/requests, /p/library/content. https://outside.example/p/report/other', ['w.example'])).toEqual([
      { href: '/p/report/requests', label: 'Read it' }, { href: '/p/library/content', label: undefined },
    ])
  })
  it('turns a title into a stable slug', () => {
    expect(slugOf('Deals this week — Été 2026!')).toBe('deals-this-week-ete-2026')
    expect(slugOf('***')).toBe('page')
  })
  it('recognises only this weevils’ page links', () => {
    expect(pageLink('https://w.example.com/p/library/content', ['w.example.com'])).toEqual({ kind: 'library', slug: 'content', path: '/p/library/content' })
    expect(pageLink('http://127.0.0.1:4179/p/report/x')?.kind).toBe('report')
    expect(pageLink('https://evil.example.com/p/library/content', ['w.example.com'])).toBeUndefined()
    expect(pageLink('https://w.example.com/p/unknown/content', ['w.example.com'])).toBeUndefined()
    // The app's own address for a page (where /p/proposal/… lands) is the same page.
    expect(pageLink('https://w.example.com/#p=/p/proposal/pitch', ['w.example.com'])).toEqual({ kind: 'proposal', slug: 'pitch', path: '/p/proposal/pitch' })
    expect(pageLink('https://evil.example.com/#p=/p/proposal/pitch', ['w.example.com'])).toBeUndefined()
    expect(pageLink('https://w.example.com/x#p=/p/proposal/pitch', ['w.example.com'])).toBeUndefined()
  })
})

describe('Pages', () => {
  it('refreshes a private collection from records, preserving its address and last good page on failure', async () => {
    let items = [{ title: 'First result', details: '</script><img src=x>' }]
    pages.collections = { results: () => items }
    const p = pages.publishCollection('results', 'Results')
    expect(pages.publishCollection('results', 'Results').path).toBe(p.path)
    const url = `/api/page/${pages.key(p.slug)}/${p.slug}/`
    const initial = await get(url)
    expect(initial.body).toContain('First result')
    expect(initial.body).not.toContain('</script><img')
    expect(initial.headers.get('content-security-policy')).not.toContain('allow-same-origin')
    items = [{ title: 'Fresh result', details: 'Run source' }]
    const live = await get(url + 'items.json')
    expect(JSON.parse(live.body).items).toEqual(items)
    expect(live.headers.get('cache-control')).toBe('no-store')
    expect((await get(url.replace(pages.key(p.slug), 'x'.repeat(22)) + 'items.json')).status).toBe(404)
    expect((await get(url)).body).toContain('Fresh result')
    pages.collections.results = () => { throw new Error('temporarily unreadable') }
    expect((await get(url + 'items.json')).status).toBe(503)
    expect((await get(url)).body).toContain('Fresh result')
  })
  it('publishes a folder, keeps its address on republish, and serves it with a per-page key only', async () => {
    write('projects/app/report/index.html', '<h1>hi</h1>')
    const a = pages.publish({ path: path.join(tmp, 'projects/app/report'), title: 'Weekly report', kind: 'report' })
    const b = pages.publish({ path: path.join(tmp, 'projects/app/report'), title: 'Weekly report', kind: 'report' })
    expect(a.path).toBe('/p/report/weekly-report')
    expect(b.slug).toBe(a.slug)
    expect(pages.list()).toHaveLength(1)
    const ok = await get(`/api/page/${pages.key(a.slug)}/${a.slug}/`)
    expect(ok.status).toBe(200)
    expect(ok.body).toContain('hi')
    expect(ok.headers.get('content-security-policy')).toMatch(/^sandbox /)
    expect(ok.headers.get('content-security-policy')).not.toContain('allow-same-origin')
    expect((await get(`/api/page/${'x'.repeat(22)}/${a.slug}/`)).status).toBe(404)
    write('projects/app/report/.env', 'SECRET')
    expect((await get(`/api/page/${pages.key(a.slug)}/${a.slug}/.env`)).status).toBe(404)
  })

  it('refuses a folder outside the projects, and an unknown kind', () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-out-'))
    try {
      fs.writeFileSync(path.join(outside, 'index.html'), 'x')
      expect(() => pages.publish({ path: outside, title: 'x', kind: 'report' })).toThrow(PageRefused)
    } finally {
      fs.rmSync(outside, { recursive: true, force: true })
    }
    write('projects/a/index.html')
    expect(() => pages.publish({ path: path.join(tmp, 'projects/a'), title: 'x', kind: 'nope' })).toThrow(PageRefused)
  })

  it('answers a byte range (a phone plays a video only that way)', async () => {
    write('projects/v/index.html', 'x')
    write('projects/v/clip.mp4', Buffer.alloc(1000, 7))
    const p = pages.publish({ path: path.join(tmp, 'projects/v'), title: 'Clip', kind: 'render' })
    const r = await get(`/api/page/${pages.key(p.slug)}/${p.slug}/clip.mp4`, { range: 'bytes=0-99' })
    expect(r.status).toBe(206)
    expect(r.headers.get('content-range')).toBe('bytes 0-99/1000')
    expect(r.headers.get('content-type')).toBe('video/mp4')
  })

  it('builds an actionable list from hunter leads, dropping skipped ones, rebuilt when the leads change', async () => {
    const src = write('projects/.auto/x/leads.json', JSON.stringify({ leads: [
      { id: 'a', platform: 'reddit', author: 'u1', url: 'https://reddit.com/a', title: 'Claude Code from my phone?', summary: 'Wants to approve prompts away from desk', fit: 5, reply: 'Try weevils', status: 'open', postedAt: '2026-11-16' },
      { id: 'b', platform: 'hn', url: 'https://news.ycombinator.com/b', title: 'Old', fit: 2, status: 'skip' },
    ] }))
    const items = listItems(src)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ title: 'Claude Code from my phone?', source: 'reddit · u1', url: 'https://reddit.com/a', copy: 'Try weevils' })
    const p = pages.publishList({ source: src, title: 'Opportunities', kind: 'opportunities' })
    const html = (await get(`/api/page/${pages.key(p.slug)}/${p.slug}/`)).body
    expect(html).toContain('Claude Code from my phone?')
    expect(html).not.toContain('<script>alert')
    fs.writeFileSync(src, JSON.stringify([{ title: 'New </script><script>alert(1)</script>', url: 'https://x.example.com' }]))
    fs.utimesSync(src, new Date(), new Date(Date.now() + 5000))
    const again = (await get(`/api/page/${pages.key(p.slug)}/${p.slug}/`)).body
    expect(again).toContain('New \\u003c/script>')
    expect(again).not.toContain('</script><script>alert')
  })

  it('gives each link of a list the mark of the site it goes to, drawn from the page itself (it is sandboxed)', async () => {
    setSiteMark((href) => pageMark(href))
    try {
      const src = write('projects/.auto/x/items.json', JSON.stringify([{ title: 'The repo', url: 'https://github.com/acme/shop' }, { title: 'A shop', url: 'https://shop.example.org/a' }]))
      const p = pages.publishList({ source: src, title: 'Links', kind: 'report' })
      const html = (await get(`/api/page/${pages.key(p.slug)}/${p.slug}/`)).body
      const data = JSON.parse(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/.exec(html)![1])
      expect(Object.keys(data.marks)).toEqual(['github.com', 'shop.example.org'])
      expect(data.marks['github.com'].mask).toMatch(/^data:image\/svg\+xml;base64,/)
      expect(data.marks['shop.example.org'].mask).toMatch(/^data:image\/svg\+xml;base64,/)
      expect(html).toContain("a.prepend(k)")
    } finally {
      setSiteMark(undefined)
    }
  })

  it('organises a media library by project and series, finished work only, and serves listed files only', async () => {
    write('projects/content/productions/recursivite/out/recursivite.mp4', Buffer.alloc(3_000_000))
    write('projects/content/productions/recursivite/out/recursivite.poster.jpg')
    write('projects/content/productions/recursivite/captures/raw.png')
    write('projects/content/productions/ads/out/hero/cover-og.png')
    write('projects/content/.work/frame.png')
    const groups = scanLibrary([path.join(tmp, 'projects/content')])
    const names = Object.fromEntries(groups.map((g) => [g.group, g.items.map((i) => `${i.type}:${i.name}${i.series ? `@${i.series}` : ''}`)]))
    expect(names).toEqual({ recursivite: ['video:recursivite'], ads: ['card:cover og@hero'] })
    expect(groups.find((g) => g.group === 'recursivite')!.items[0].poster).toBe('m/0/productions/recursivite/out/recursivite.poster.jpg')
    const p = pages.publishLibrary({ roots: [path.join(tmp, 'projects/content')], title: 'Content' })
    expect(p.path).toBe('/p/library/content')
    const key = pages.key(p.slug)
    expect((await get(`/api/page/${key}/${p.slug}/m/0/productions/recursivite/out/recursivite.mp4`, { range: 'bytes=0-9' })).status).toBe(206)
    expect((await get(`/api/page/${key}/${p.slug}/m/0/productions/recursivite/captures/raw.png`)).status).toBe(404)
    expect(pages.remove(p.slug)).toBe(true)
    expect(fs.existsSync(path.join(tmp, 'projects/content/productions'))).toBe(true)
    expect(pages.list()).toHaveLength(0)
  })
})

describe('how weevils works', () => {
  it('names every piece of its diagram in both languages, with its files', () => {
    const ids = [...ARCH_ROWS.flat(), ...ARCH_AROUND]
    expect(new Set(ids).size).toBe(ids.length)
    for (const l of ['fr', 'en'] as const) for (const id of ids) expect(typeof (A[l] as Record<string, unknown>)[`${id}Body`], id).toBe('string')
    expect(Object.keys(ARCH_FILES).sort()).toEqual([...ids].sort())
    for (const files of Object.values(ARCH_FILES)) for (const f of files) expect(fs.existsSync(path.resolve(import.meta.dirname, '..', f)), f).toBe(true)
  })

  it('marks a piece changed by the newest commit that touched one of its files', () => {
    const c = changedPieces([
      { at: 2000, files: ['server/relay.ts'] },
      { at: 1000, files: ['server/relay.ts', 'src/ui/feed.tsx', 'README.md'] },
      { at: 3000, files: ['server/core.ts', 'server/optimizers.ts'] },
    ])
    expect(c).toEqual({ relay: 2000, phone: 1000, autos: 3000 })
  })

  it('is one page per install, replaces the old live dashboard, and says only what changed', async () => {
    fs.mkdirSync(path.join(pages.dir, 'weevils-machine'), { recursive: true })
    fs.writeFileSync(path.join(pages.dir, 'weevils-machine', 'index.html'), 'old')
    fs.writeFileSync(path.join(pages.dir, 'index.json'), JSON.stringify([{ slug: 'weevils-machine', kind: 'report', title: 'The weevils machine', path: '/p/report/weevils-machine', root: path.join(pages.dir, 'weevils-machine'), entry: 'index.html', build: { type: 'machine' }, createdAt: 1, updatedAt: 1 }]))
    const a = pages.publishMachine()
    expect(pages.publishMachine().slug).toBe(a.slug)
    expect(a.slug).toBe(MACHINE_SLUG)
    expect(pages.list().map((p) => p.slug)).toEqual([MACHINE_SLUG])
    expect(fs.existsSync(path.join(pages.dir, 'weevils-machine'))).toBe(false)
    const k = pages.key(a.slug)
    expect(JSON.parse((await get(`/api/page/${k}/${a.slug}/state.json`)).body)).toEqual({ changed: {} })
    pages.live = { state: async () => ({ changed: { relay: 5 } }) }
    const s = await get(`/api/page/${k}/${a.slug}/state.json`)
    expect(s.headers.get('access-control-allow-origin')).toBe('*')
    expect(JSON.parse(s.body)).toEqual({ changed: { relay: 5 } })
    expect((await get(`/api/page/${'x'.repeat(22)}/${a.slug}/state.json`)).status).toBe(404)
    const html = (await get(`/api/page/${k}/${a.slug}/`)).body
    expect(html).toContain('server/boss-turns.ts')
    expect(html).not.toMatch(/loadavg|Claude week/)
  })
})

describe('pictures on a published page', () => {
  /** A page whose pictures sit in a linked folder (m/0 → the project's own folder), like a library made by hand. */
  function linkedPage(html: string) {
    const pics = path.join(tmp, 'projects/portfolio/inspiration')
    write('projects/portfolio/inspiration/a.png', 'PNG')
    const site = path.join(tmp, 'projects/portfolio/page')
    fs.mkdirSync(path.join(site, 'm'), { recursive: true })
    fs.symlinkSync(pics, path.join(site, 'm/0'))
    fs.writeFileSync(path.join(site, 'index.html'), html)
    const p = pages.publish({ path: site, title: 'Portfolio inspirations', kind: 'report' })
    return { p, k: pages.key(p.slug), pics }
  }

  it('serves a picture through a linked folder, readable by the sandboxed page', async () => {
    const { p, k } = linkedPage('<img src="m/0/a.png">')
    const r = await get(`/api/page/${k}/${p.slug}/m/0/a.png`)
    expect([r.status, r.headers.get('content-type'), r.body]).toEqual([200, 'image/png', 'PNG'])
    // Module scripts, fonts and fetches of the page's own JSON need it: the page has no origin of its own.
    expect(r.headers.get('access-control-allow-origin')).toBe('*')
    expect((await get(`/api/page/${k}/${p.slug}/`)).headers.get('access-control-allow-origin')).toBe('*')
  })

  it('points addresses that would reach the app, or nothing, at the page own files', async () => {
    const abs = path.join(tmp, 'projects/portfolio/inspiration/a.png')
    const { p, k } = linkedPage(
      `<img src="/m/0/a.png"><img src='/p/report/portfolio-inspirations/m/0/a.png'><img src="${abs}"><img src="file://${abs}">` +
        `<img srcset="/m/0/a.png 1x, m/0/a.png 2x"><div style="background:url('/m/0/a.png')"></div>` +
        `<a href="https://example.com/x.png">web</a><img src="m/0/a.png"><img src="/etc/hostname"><script src="/api/x"></script>`,
    )
    const html = (await get(`/api/page/${k}/${p.slug}/`)).body
    const base = `/api/page/${k}/${p.slug}`
    const srcs = [...html.matchAll(/(?:src|srcset|href)=["']([^"']+)["']|url\('([^']+)'\)/g)].map((m) => m[1] ?? m[2])
    expect(srcs.slice(0, 2)).toEqual([`${base}/m/0/a.png`, `${base}/m/0/a.png`])
    expect(srcs[2]).toMatch(new RegExp(`^${base}/_file/[\\w-]+\\.[\\w-]{16}$`))
    expect(srcs[3]).toBe(srcs[2])
    expect(srcs[4]).toBe(`${base}/m/0/a.png 1x, m/0/a.png 2x`)
    expect(srcs[5]).toBe(`${base}/m/0/a.png`)
    // Other sites, relative paths, files outside the page's folders and the app's own API stay as written.
    expect(srcs.slice(6)).toEqual(['https://example.com/x.png', 'm/0/a.png', '/etc/hostname', '/api/x'])
    // The signed name serves that picture, and nothing else.
    expect((await get(srcs[2])).body).toBe('PNG')
    const forged = `${base}/_file/${Buffer.from('/etc/hostname').toString('base64url')}.${srcs[2].slice(-16)}`
    expect((await get(forged)).status).toBe(404)
  })
})

describe('sub-pages (17 Dec 2026, « des pages à l’intérieur, un peu à la Notion »)', () => {
  it('files a page under another, keeps it there when published again, and lifts it to the top when its page goes', () => {
    write('projects/trip/index.html', '<h1>Trip</h1>')
    write('projects/hotels/index.html', '<h1>Hotels</h1>')
    write('projects/rome/index.html', '<h1>Rome</h1>')
    const trip = pages.publish({ path: path.join(tmp, 'projects/trip'), title: 'Trip', kind: 'report' })
    const hotels = pages.publish({ path: path.join(tmp, 'projects/hotels'), title: 'Hotels', kind: 'report', parent: trip.slug })
    const rome = pages.publish({ path: path.join(tmp, 'projects/rome'), title: 'Rome', kind: 'report', parent: hotels.slug })
    expect(pages.list().find((p) => p.slug === hotels.slug)?.parent).toBe('trip')
    // Published again without --parent: still where it was filed.
    pages.publish({ path: path.join(tmp, 'projects/hotels'), title: 'Hotels', kind: 'report' })
    expect(pages.get(hotels.slug)?.parent).toBe('trip')
    // Never under itself or under its own sub-page; never under a page that does not exist.
    expect(() => pages.publish({ path: path.join(tmp, 'projects/trip'), title: 'Trip', kind: 'report', parent: rome.slug })).toThrow(PageRefused)
    expect(() => pages.publish({ path: path.join(tmp, 'projects/trip'), title: 'Trip', kind: 'report', parent: 'trip' })).toThrow(PageRefused)
    expect(() => pages.publish({ path: path.join(tmp, 'projects/rome'), title: 'Rome', kind: 'report', parent: 'nowhere' })).toThrow(PageRefused)
    // Its page deleted, a sub-page takes its place: Rome now sits under Trip.
    pages.remove(hotels.slug)
    expect(pages.get(rome.slug)?.parent).toBe('trip')
    pages.remove(trip.slug)
    expect(pages.get(rome.slug)?.parent).toBeUndefined()
    // '' brings a page back to the top on purpose.
    const again = pages.publish({ path: path.join(tmp, 'projects/trip'), title: 'Trip', kind: 'report' })
    pages.publish({ path: path.join(tmp, 'projects/rome'), title: 'Rome', kind: 'report', parent: again.slug })
    pages.publish({ path: path.join(tmp, 'projects/rome'), title: 'Rome', kind: 'report', parent: '' })
    expect(pages.get(rome.slug)?.parent).toBeUndefined()
  })
})

describe('a page linking its sub-pages', () => {
  it('opens another page of this weevils at its own keyed address, in the same frame; unknown ones stay as written', () => {
    const html = '<a href="/p/report/trip-hotels">Hotels</a> <a href="/p/report/nowhere">x</a> <a href="https://elsewhere.example/p/report/trip-hotels">y</a>'
    const out = pageHtml(html, { base: '/api/page/K/trip', root: '/nowhere-on-disk', slug: 'trip', sign: () => undefined, link: (s) => (s === 'trip-hotels' ? '/api/page/KEY/trip-hotels/' : undefined) })
    expect(out).toBe('<a href="/api/page/KEY/trip-hotels/">Hotels</a> <a href="/p/report/nowhere">x</a> <a href="https://elsewhere.example/p/report/trip-hotels">y</a>')
  })
  it('draws a Markdown page in the person\'s theme, with no line anywhere', async () => {
    write('projects/notes/report.md', '# Trip\n\nThe short of it.\n\n> a quote\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n---\n\n[Hotels](/p/report/hotels)')
    const p = pages.publish({ path: path.join(tmp, 'projects/notes/report.md'), title: 'Trip', kind: 'report' })
    const r = await get(`/api/page/${pages.key(p.slug)}/${p.slug}/`)
    expect(r.body).toContain('<link rel="stylesheet" href="weevils.css">')
    expect(r.body).not.toMatch(/border(-left|-top)?:\s*[1-9]|text-decoration-thickness|solid var/)
  })
})
