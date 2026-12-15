// The icon of a site a link goes to, fetched by weevils' server (server/link-icons.ts): only public addresses, each
// hop checked, only real images kept, kept once, and a site with none asked again only the next day.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BRAND_SLUGS } from '../shared/link-brands.ts'
import { LinkIcons, iconHeaders, iconsInPage, pageMark, privateAddress, sniff } from './link-icons.ts'

const PNG = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\x1a\n'), Buffer.alloc(40, 1)])
const ICO = Buffer.concat([Buffer.from([0, 0, 1, 0]), Buffer.alloc(40, 2)])

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-link-icons-'))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

/** A small web: address → answer. */
function web(routes: Record<string, () => Response>) {
  const asked: string[] = []
  const fetch = vi.fn(async (url: string) => {
    asked.push(url)
    const r = routes[url]
    return r ? r() : new Response('not found', { status: 404 })
  })
  return { fetch, asked }
}
const html = (s: string) => () => new Response(s, { headers: { 'content-type': 'text/html' } })
const img = (b: Buffer, type = 'image/png') => () => new Response(new Uint8Array(b), { headers: { 'content-type': type } })
const go = (to: string) => () => new Response(null, { status: 302, headers: { location: to } })
const publicIp = async () => ['93.184.215.14']

describe('link icons', () => {
  it('has a mark for every brand, and weevils, web and app glyphs', () => {
    const dir = path.join(import.meta.dirname, '../public/link-icons')
    for (const slug of [...BRAND_SLUGS, '_weevils', '_web', '_app']) {
      const svg = fs.readFileSync(path.join(dir, `${slug}.svg`), 'utf8')
      expect(svg, slug).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[\d ]+">/)
      expect(svg, slug).not.toMatch(/<script|on\w+=|href=/i)
    }
  })

  it('tells private addresses from public ones', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.100.1.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '224.0.0.1']) expect(privateAddress(ip), ip).toBe(true)
    for (const ip of ['93.184.215.14', '1.1.1.1', '2606:4700::1111']) expect(privateAddress(ip), ip).toBe(false)
  })

  it('keeps only what really is an image', () => {
    expect(sniff(PNG)).toBe('image/png')
    expect(sniff(ICO)).toBe('image/x-icon')
    expect(sniff(Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe('image/svg+xml')
    expect(sniff(Buffer.from('<!doctype html><html>…'), 'image/png')).toBeUndefined()
  })

  it('reads the icons a page names, the small ones first', () => {
    const page = `<head><link rel="apple-touch-icon" href="/apple.png"><link rel="icon" href="/big.png" sizes="512x512">
      <link rel="stylesheet" href="/x.css"><link href='/fav-32.png' rel='icon' sizes='32x32'><link rel="icon" type="image/svg+xml" href="https://cdn.example.org/i.svg">
      <link rel="icon" href="http://insecure.example.org/i.png"></head>`
    expect(iconsInPage(page, 'https://example.org/')).toEqual([
      'https://example.org/fav-32.png', 'https://cdn.example.org/i.svg', 'https://example.org/apple.png', 'https://example.org/big.png',
    ])
  })

  it('fetches a site icon once, through its page, then serves it kept', async () => {
    const w = web({
      'https://shop.example.org/': html('<link rel="icon" href="/i.png" sizes="32x32">'),
      'https://shop.example.org/i.png': img(PNG),
    })
    const icons = new LinkIcons({ dir, fetch: w.fetch, lookup: publicIp })
    expect(await icons.get('shop.example.org')).toEqual({ type: 'image/png', body: PNG })
    expect(await icons.get('shop.example.org')).toEqual({ type: 'image/png', body: PNG })
    expect(w.asked).toEqual(['https://shop.example.org/', 'https://shop.example.org/i.png'])
    expect(icons.kept('shop.example.org')?.type).toBe('image/png')
  })

  it('falls back to /favicon.ico, then to the site above, and shares one fetch between asks at the same time', async () => {
    const w = web({ 'https://example.org/favicon.ico': img(ICO, 'image/vnd.microsoft.icon') })
    const icons = new LinkIcons({ dir, fetch: w.fetch, lookup: publicIp })
    const [a, b] = await Promise.all([icons.get('panel.example.org'), icons.get('panel.example.org')])
    expect(a?.type).toBe('image/x-icon')
    expect(b).toEqual(a)
    expect(w.asked.filter((u) => u === 'https://example.org/favicon.ico')).toHaveLength(1)
  })

  it('never reaches a private address, a non-public name or plain http, even through a redirect', async () => {
    const w = web({
      'https://evil.example.org/': html('<link rel="icon" href="https://evil.example.org/i.png">'),
      'https://evil.example.org/i.png': go('https://inside.example.org/secret.png'),
      'https://inside.example.org/secret.png': img(PNG),
      'https://plain.example.org/': html('<link rel="icon" href="/i.png">'),
      'https://plain.example.org/i.png': go('http://plain.example.org/i.png'),
    })
    const lookup = async (h: string) => (h === 'inside.example.org' ? ['10.0.0.5'] : ['93.184.215.14'])
    const icons = new LinkIcons({ dir, fetch: w.fetch, lookup })
    expect(await icons.get('evil.example.org')).toBeNull()
    expect(await icons.get('plain.example.org')).toBeNull()
    expect(w.asked).not.toContain('https://inside.example.org/secret.png')
    expect(w.asked.some((u) => u.startsWith('http:'))).toBe(false)
    expect(await icons.get('localhost')).toBeNull()
    expect(await icons.get('10.0.0.5')).toBeNull()
    // A name that points inside is never asked at all.
    const inside = new LinkIcons({ dir, fetch: w.fetch, lookup: async () => ['192.168.1.10'] })
    w.asked.length = 0
    expect(await inside.get('router.example.org')).toBeNull()
    expect(w.asked).toEqual([])
  })

  it('refuses what is not an image, and what is too big', async () => {
    const w = web({
      'https://a.example.org/favicon.ico': html('<html>not an icon</html>'),
      'https://b.example.org/favicon.ico': img(Buffer.concat([PNG, Buffer.alloc(300 * 1024)])),
    })
    const icons = new LinkIcons({ dir, fetch: w.fetch, lookup: publicIp })
    expect(await icons.get('a.example.org')).toBeNull()
    expect(await icons.get('b.example.org')).toBeNull()
  })

  it('asks a site with no icon again only the next day, and keeps an icon when its site is out of reach', async () => {
    let now = 1_000_000
    let up = false
    const fetch = vi.fn(async (url: string) => (up && url === 'https://c.example.org/favicon.ico' ? img(PNG)() : new Response('', { status: 404 })))
    const icons = new LinkIcons({ dir, fetch, lookup: publicIp, now: () => now })
    expect(await icons.get('c.example.org')).toBeNull()
    const calls = fetch.mock.calls.length
    up = true
    expect(await icons.get('c.example.org')).toBeNull()
    expect(fetch.mock.calls.length).toBe(calls)
    now += 86_400_001
    expect((await icons.get('c.example.org'))?.type).toBe('image/png')
    up = false
    now += 15 * 86_400_000
    expect((await icons.get('c.example.org'))?.type).toBe('image/png')
  })

  it('is served as an image that can never run', () => {
    const h = iconHeaders('image/svg+xml')
    expect(h['content-security-policy']).toContain('sandbox')
    expect(h['x-content-type-options']).toBe('nosniff')
  })

  it('gives the pages weevils builds a brand mark, a kept icon, or the globe', async () => {
    expect(pageMark('https://github.com/acme/shop')?.mask).toMatch(/^data:image\/svg\+xml;base64,/)
    const w = web({ 'https://d.example.org/favicon.ico': img(PNG) })
    const icons = new LinkIcons({ dir, fetch: w.fetch, lookup: publicIp })
    const first = pageMark('https://d.example.org/x', icons)
    expect(first?.mask).toMatch(/^data:image\/svg\+xml/)
    await vi.waitFor(() => expect(icons.kept('d.example.org')).not.toBeNull())
    expect(pageMark('https://d.example.org/x', icons)?.img).toMatch(/^data:image\/png;base64,/)
    expect(pageMark('mailto:a@example.org')).toBeUndefined()
  })
})
