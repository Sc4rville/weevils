import http from 'node:http'
import type { AddressInfo } from 'node:net'
import zlib from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { WebSocket, WebSocketServer } from 'ws'
import { INTERNAL_PREFIX, SITE_KEY_MS, SITE_PARAM, SiteProxy, locate, markerIn, readMarker, siteLocation, siteMarker, withMarker, withoutMarker } from './site-proxy.ts'

const SECRET = 'test-secret-of-this-install'
const TOKEN = 'a'.repeat(64)

// ---------------------------------------------------------------- pure parts

describe('site keys', () => {
  const t = { machine: 'vps', port: 4317 }
  it('opens the site it was made for, and only that one', () => {
    const m = siteMarker(SECRET, t)
    expect(readMarker(SECRET, m)).toEqual(t)
    expect(readMarker('another-install', m)).toBeNull()
    expect(readMarker(SECRET, m.replace('4317.', '4318.'))).toBeNull()
    expect(readMarker(SECRET, m.replace('.vps', '.pc'))).toBeNull()
    expect(readMarker(SECRET, `x${m.slice(1)}`)).toBeNull()
    expect(readMarker(SECRET, '')).toBeNull()
  })
  it('lasts its period and the next one, never longer', () => {
    const at = 1_000 * SITE_KEY_MS + 5
    const m = siteMarker(SECRET, t, at)
    expect(readMarker(SECRET, m, at + SITE_KEY_MS)).toEqual(t)
    expect(readMarker(SECRET, m, at + 2 * SITE_KEY_MS)).toBeNull()
  })
  it('carries a machine name with odd characters, through an address and back', () => {
    const odd = { machine: 'Mac de Diégo', port: 3000 }
    const m = siteMarker(SECRET, odd)
    expect(readMarker(SECRET, m)).toEqual(odd)
    const page = new URL(withMarker('/dash', m), 'https://w.example')
    expect(readMarker(SECRET, locate(page.pathname + page.search)!.marker)).toEqual(odd)
    const res = new URL(`/__wv/${m}/app.js`, 'https://w.example')
    expect(readMarker(SECRET, locate(res.pathname)!.marker)).toEqual(odd)
  })
})

describe('site addresses', () => {
  it('takes the marker out and leaves every other byte of the query', () => {
    expect(withoutMarker(`/src/logo.svg?import&${SITE_PARAM}=abc`)).toBe('/src/logo.svg?import')
    expect(withoutMarker(`/?${SITE_PARAM}=abc`)).toBe('/')
    expect(withoutMarker(`/a?x=1&${SITE_PARAM}=abc&y=%20`)).toBe('/a?x=1&y=%20')
    expect(withoutMarker('/plain')).toBe('/plain')
  })
  it('puts it back once, before the fragment', () => {
    expect(withMarker('/a?import#top', 'M')).toBe(`/a?import&${SITE_PARAM}=M#top`)
    expect(withMarker(`/a?${SITE_PARAM}=old`, 'M')).toBe(`/a?${SITE_PARAM}=M`)
    expect(markerIn(`?q=1&${SITE_PARAM}=M`)).toBe('M')
    expect(markerIn('?q=1')).toBeUndefined()
  })
  it('keeps the site in its own redirects and lets another site go', () => {
    expect(siteLocation('http://localhost:4317/login?next=1', 'M', '/')).toBe(`/login?next=1&${SITE_PARAM}=M`)
    expect(siteLocation('http://127.0.0.1:4317/', 'M', '/')).toBe(`/?${SITE_PARAM}=M`)
    expect(siteLocation('/login', 'M', '/a/b')).toBe(`/login?${SITE_PARAM}=M`)
    expect(siteLocation('step2', 'M', '/a/b?x=1')).toBe(`/a/step2?${SITE_PARAM}=M`)
    expect(siteLocation('https://accounts.example.com/o', 'M', '/')).toBe('https://accounts.example.com/o')
  })
  it('reads a site from a page’s query or a resource’s prefix', () => {
    expect(locate(`/dash?tab=1&${SITE_PARAM}=M`)).toEqual({ marker: 'M', path: '/dash?tab=1', form: 'page' })
    expect(locate('/__wv/M/assets/app.js?v=2')).toEqual({ marker: 'M', path: '/assets/app.js?v=2', form: 'resource' })
    expect(locate('/__wv/M')).toEqual({ marker: 'M', path: '/', form: 'resource' })
    expect(locate('/assets/app.js')).toBeNull()
    expect(siteLocation('/login', 'M', '/x', 'resource')).toBe('/__wv/M/login')
  })
})

// ---------------------------------------------------------------- a real site behind the proxy

interface Seen {
  path: string
  headers: http.IncomingHttpHeaders
}

const listen = (server: http.Server) => new Promise<number>((resolve) => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)))

let seen: Seen[] = []
let site: http.Server
let sitePort = 0
let wss: WebSocketServer
let main: http.Server
let mainUrl = ''
let proxy: SiteProxy
let other: http.Server
let otherUrl = ''

beforeAll(async () => {
  // The person's site: a dashboard that refuses frames, sets cookies, compresses its page, redirects, and talks.
  site = http.createServer((req, res) => {
    seen.push({ path: req.url ?? '', headers: req.headers })
    if (req.url === '/') {
      const page = zlib.gzipSync('<!doctype html><html><head><title>Trading</title></head><body><h1>Prices</h1><script type="module" src="/assets/app.js"></script></body></html>')
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'content-encoding': 'gzip',
        'x-frame-options': 'DENY',
        'content-security-policy': "frame-ancestors 'none'",
        'set-cookie': 'wv=stolen; Path=/',
        'clear-site-data': '"*"',
        'strict-transport-security': 'max-age=99999',
      })
      return res.end(page)
    }
    if (req.url?.startsWith('/api/prices')) {
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ btc: 1 }))
    }
    if (req.url === '/go') {
      res.writeHead(302, { location: `http://localhost:${sitePort}/login` })
      return res.end()
    }
    if (req.url === '/form' && req.method === 'POST') {
      let body = ''
      req.on('data', (c) => (body += c))
      req.on('end', () => res.end(`got ${body}`))
      return
    }
    res.writeHead(404)
    res.end('nope')
  })
  wss = new WebSocketServer({ server: site })
  wss.on('connection', (ws, req) => {
    seen.push({ path: req.url ?? '', headers: req.headers })
    ws.on('message', (m) => ws.send(`echo ${m}`))
  })
  sitePort = await listen(site)

  // Another machine's weevils, which runs nothing but its own proxy and trusts its link's token only.
  const far = new SiteProxy({ secret: 'that-machines-own-secret', machine: 'pc', forbidden: [], remote: () => undefined, trusted: (req) => req.headers['x-weevils-local'] === TOKEN })
  other = http.createServer((req, res) => {
    if (!far.handle(req, res)) {
      res.writeHead(401)
      res.end('weevils of pc')
    }
  })
  other.on('upgrade', (req, socket, head) => {
    if (!far.upgrade(req, socket, head)) socket.destroy()
  })
  otherUrl = `http://127.0.0.1:${await listen(other)}`

  // The main weevils: the proxy first, then what stands for the rest of weevils (signed-in routes only).
  proxy = new SiteProxy({
    secret: SECRET,
    machine: 'vps',
    forbidden: [4179],
    remote: (m) => (m === 'pc' ? { url: otherUrl, headers: { 'x-weevils-local': TOKEN } } : m === 'away' ? null : undefined),
    trusted: () => false,
  })
  main = http.createServer((req, res) => {
    if (proxy.handle(req, res)) return
    res.writeHead(401, { 'content-type': 'application/json' })
    res.end('{"error":"sign in"}')
  })
  main.on('upgrade', (req, socket, head) => {
    if (!proxy.upgrade(req, socket, head)) socket.destroy()
  })
  mainUrl = `http://127.0.0.1:${await listen(main)}`
})

afterAll(() => {
  wss.close()
  for (const s of [site, other, main]) s.close()
})

const get = (path: string, headers: Record<string, string> = {}, method = 'GET', body?: string) =>
  fetch(`${mainUrl}${path}`, { method, headers, redirect: 'manual', ...(body ? { body } : {}) })
const here = () => siteMarker(SECRET, { machine: 'vps', port: sitePort })

describe('the proxy, signed out', () => {
  it('never reaches the site without a key', async () => {
    seen = []
    const res = await get('/api/prices')
    expect(res.status).toBe(401)
    expect(seen).toHaveLength(0)
  })
  it('never reaches it with a wrong, foreign or expired key, in the address or the Referer', async () => {
    seen = []
    const wrong = here().replace(/^./, (c) => (c === 'A' ? 'B' : 'A'))
    const foreign = siteMarker('another-install', { machine: 'vps', port: sitePort })
    const old = siteMarker(SECRET, { machine: 'vps', port: sitePort }, Date.now() - 3 * SITE_KEY_MS)
    for (const m of [wrong, foreign, old]) {
      expect((await get(withMarker('/api/prices', m))).status).toBe(403)
      expect((await get('/api/prices', { referer: `${mainUrl}${withMarker('/', m)}`, 'sec-fetch-dest': 'empty' })).status).toBe(403)
    }
    const page = await (await get(withMarker('/', wrong))).text()
    expect(page).toContain('expired')
    expect(seen).toHaveLength(0)
  })
  it('never opens weevils’ own port, even with a key for it', async () => {
    const res = await get(withMarker('/', siteMarker(SECRET, { machine: 'vps', port: 4179 })))
    expect(res.status).toBe(403)
  })
  it('never lets anyone but the main machine use another machine’s route', async () => {
    seen = []
    expect((await fetch(`${otherUrl}${INTERNAL_PREFIX}${sitePort}/api/prices`)).status).toBe(403)
    expect((await fetch(`${otherUrl}${INTERNAL_PREFIX}${sitePort}/api/prices`, { headers: { 'x-weevils-local': 'b'.repeat(64) } })).status).toBe(403)
    expect(seen).toHaveLength(0)
  })
  it('refuses a WebSocket without a key', async () => {
    const ws = new WebSocket(`${mainUrl.replace('http', 'ws')}/live`)
    const why = await new Promise<string>((resolve) => {
      ws.on('open', () => resolve('open'))
      ws.on('error', () => resolve('refused'))
    })
    expect(why).toBe('refused')
  })
})

describe('a frame that left its site with no marker', () => {
  it('is sent back to it by its name, and nothing else is', async () => {
    // Node's fetch sets its own Sec-Fetch-Mode: a plain request says what a browser's frame says.
    const raw = (path: string, headers: Record<string, string>) =>
      new Promise<{ status: number; csp?: string; body: string }>((resolve, reject) => {
        http.get(`${mainUrl}${path}`, { headers }, (r) => {
          let body = ''
          r.on('data', (c) => (body += c))
          r.on('end', () => resolve({ status: r.statusCode ?? 0, csp: String(r.headers['content-security-policy'] ?? ''), body }))
        }).on('error', reject)
      })
    const nav = { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'cross-site' }
    const res = await raw('/page4', nav)
    expect(res.status).toBe(200)
    expect(res.csp).toMatch(/^sandbox/)
    expect(res.body).toContain('window.name')
    // weevils' own pages, its app, and anything else than a frame's cross-site visit go on as usual.
    expect((await raw('/api/page/k/x/', nav)).status).toBe(401)
    expect((await raw('/page4', { ...nav, 'sec-fetch-site': 'same-origin' })).status).toBe(401)
    expect((await raw('/page4', { ...nav, 'sec-fetch-dest': 'document' })).status).toBe(401)
  })
})

describe('the proxy, with the site’s key', () => {
  it('shows a page that refuses frames, sandboxed, without its cookies or headers that act on weevils', async () => {
    const res = await get(withMarker('/', here()), { 'accept-encoding': 'gzip', 'sec-fetch-dest': 'iframe' })
    expect(res.status).toBe(200)
    expect(res.headers.get('x-frame-options')).toBeNull()
    expect(res.headers.get('content-security-policy')).toMatch(/^sandbox allow-scripts/)
    expect(res.headers.get('content-security-policy')).not.toContain('allow-same-origin')
    expect(res.headers.get('content-security-policy')).not.toContain('frame-ancestors')
    expect(res.headers.get('set-cookie')).toBeNull()
    expect(res.headers.get('clear-site-data')).toBeNull()
    expect(res.headers.get('strict-transport-security')).toBeNull()
    expect(res.headers.get('referrer-policy')).toBe('same-origin')
    expect(res.headers.get('content-encoding')).toBeNull()
    const page = await res.text()
    expect(page).toContain('<h1>Prices</h1>')
    expect(page).toMatch(/<head><script>.*pushState/s)
  })
  it('never hands the site weevils’ cookie or machine token, and addresses it as itself', async () => {
    seen = []
    await get(withMarker('/api/prices?range=1d', here()), { cookie: 'wv=device-secret', 'x-weevils-local': TOKEN, origin: 'null', 'x-forwarded-for': '1.2.3.4' })
    expect(seen).toHaveLength(1)
    expect(seen[0].path).toBe('/api/prices?range=1d')
    expect(seen[0].headers.cookie).toBeUndefined()
    expect(seen[0].headers['x-weevils-local']).toBeUndefined()
    expect(seen[0].headers['x-forwarded-for']).toBeUndefined()
    expect(seen[0].headers.host).toBe(`localhost:${sitePort}`)
    expect(seen[0].headers.origin).toBe(`http://localhost:${sitePort}`)
  })
  it('serves what the page loads from the root of the site, through its Referer', async () => {
    const referer = `${mainUrl}${withMarker('/', here())}`
    const data = await get('/api/prices', { referer, 'sec-fetch-dest': 'empty', origin: 'null' })
    expect(data.status).toBe(200)
    expect(await data.json()).toEqual({ btc: 1 })
    expect(data.headers.get('access-control-allow-origin')).toBe('null')
    // A script loads more in turn: it goes to its own address with the key first.
    const script = await get('/assets/app.js', { referer, 'sec-fetch-dest': 'script' })
    expect(script.status).toBe(307)
    expect(script.headers.get('location')).toBe(withMarker('/assets/app.js', here()))
  })
  it('answers the sandbox’s preflight itself', async () => {
    seen = []
    const res = await get(withMarker('/api/prices', here()), { origin: 'null', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' }, 'OPTIONS')
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-headers')).toBe('content-type')
    expect(seen).toHaveLength(0)
  })
  it('passes a form’s body, and keeps the site in its redirects', async () => {
    expect(await (await get(withMarker('/form', here()), { 'content-type': 'text/plain' }, 'POST', 'a=1')).text()).toBe('got a=1')
    const res = await get(withMarker('/go', here()))
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(withMarker('/login', here()))
  })
  it('says the site stopped when nothing answers on its port', async () => {
    const closed = http.createServer()
    const port = await listen(closed)
    closed.close()
    const res = await get(withMarker('/', siteMarker(SECRET, { machine: 'vps', port })))
    expect(res.status).toBe(502)
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(await res.text()).toContain('answering')
  })
  it('carries its WebSockets, the key taken out', async () => {
    seen = []
    const ws = new WebSocket(`${mainUrl.replace('http', 'ws')}${withMarker('/live?feed=btc', here())}`, { headers: { origin: 'null', cookie: 'wv=device-secret' } })
    const reply = await new Promise<string>((resolve, reject) => {
      ws.on('open', () => ws.send('hi'))
      ws.on('message', (m) => resolve(String(m)))
      ws.on('error', reject)
    })
    ws.close()
    expect(reply).toBe('echo hi')
    expect(seen[0].path).toBe('/live?feed=btc')
    expect(seen[0].headers.cookie).toBeUndefined()
    expect(seen[0].headers.origin).toBe(`http://localhost:${sitePort}`)
  })
})

describe('a site on another machine', () => {
  const there = () => siteMarker(SECRET, { machine: 'pc', port: sitePort })
  it('opens through that machine’s weevils, on its link', async () => {
    seen = []
    const res = await get(withMarker('/', there()), { origin: 'null', cookie: 'wv=device-secret' })
    expect(res.status).toBe(200)
    expect(res.headers.get('x-frame-options')).toBeNull()
    expect(await res.text()).toContain('pushState')
    expect(seen).toHaveLength(1)
    expect(seen[0].headers['x-weevils-local']).toBeUndefined()
    expect(seen[0].headers.cookie).toBeUndefined()
    expect(seen[0].headers.origin).toBe(`http://localhost:${sitePort}`)
  })
  it('carries its WebSockets too', async () => {
    const ws = new WebSocket(`${mainUrl.replace('http', 'ws')}${withMarker('/live', there())}`)
    const reply = await new Promise<string>((resolve, reject) => {
      ws.on('open', () => ws.send('far'))
      ws.on('message', (m) => resolve(String(m)))
      ws.on('error', reject)
    })
    ws.close()
    expect(reply).toBe('echo far')
  })
  it('says so when that machine is out of reach', async () => {
    const res = await get(withMarker('/', siteMarker(SECRET, { machine: 'away', port: sitePort })))
    expect(res.status).toBe(502)
    expect(await res.text()).toContain('out of reach')
  })
})
