// A person's own running sites, opened inside the app (docs/LINKS.md, « Your running sites »). A dev server listens on
// 127.0.0.1:<port> of one of their machines; weevils carries it to the phone through its own address, behind its own
// login: nothing is published, no other host or tunnel is involved, the site never leaves the person's machines.
//
// Where a site lives: the app gets, signed in, the address « /?__wv=<marker> » (GET /api/web/sites); the marker is a key
// for one machine and one port (12 h, the one before stays good 12 h more), so the address alone opens that site and
// nothing else. Every page of it is served sandboxed (CSP sandbox, never allow-same-origin): its script does not have
// weevils' origin and cannot reach the API, whatever the site shows (docs/LINKS.md: pages run without weevils' origin).
// A sandboxed frame has nothing else to tie what it loads to its site (Chrome sends it no Referer, Safari keeps it from
// changing its path): every address of the site carries the marker, its pages in their query, what they load under
// « /__wv/<marker>/… » (server/site-rewrite.ts puts it there). A request with no marker whose Referer has one (Safari
// sends it) is the site's too: one that loads more in turn (a page, a script, a style) is sent to its own address
// first (307).
//
// What the site sends back that would act on weevils or refuse the frame is dropped (X-Frame-Options, its CSP,
// Set-Cookie, HSTS, Clear-Site-Data…); its redirects to itself keep the marker. weevils' own cookies and headers never
// reach the site. Another machine's site goes through that machine's weevils (its link, its local token), on
// « /api/web-proxy/<port>/… ». Side-effect free apart from the sockets it is given: tested alone (site-proxy.test.ts).
import crypto from 'node:crypto'
import http from 'node:http'
import net from 'node:net'
import type { Duplex } from 'node:stream'
import zlib from 'node:zlib'
import { tr } from './i18n.ts'
import M from './i18n/site-proxy.ts'
import { NAME_PREFIX, SITE_PARAM, SITE_PREFIX, pagePath, resourcePath, rewriteCss, rewritePage } from './site-rewrite.ts'

export { SITE_PARAM, SITE_PREFIX }
/** How long a site key is the current one. A key also opens its site during the next period. */
export const SITE_KEY_MS = 12 * 3_600_000
/** The route another machine's weevils answers for the main one (local token only). */
export const INTERNAL_PREFIX = '/api/web-proxy/'
/** The header the internal route adds: a machine that answers without it runs a weevils from before sites. */
export const INTERNAL_MARK = 'x-weevils-web'
const KEY_LEN = 22
const HTML_MAX = 12 << 20

export interface SiteTarget {
  machine: string
  port: number
}

// ---------------------------------------------------------------- keys and addresses (pure)

const keyAt = (secret: string, t: SiteTarget, period: number) =>
  crypto.createHmac('sha256', secret).update(`weevils-web:${t.machine}:${t.port}:${period}`).digest('base64url').slice(0, KEY_LEN)

/** The marker the app puts in a site's address now: its key, its port, its machine. */
export function siteMarker(secret: string, t: SiteTarget, now = Date.now()): string {
  return `${keyAt(secret, t, Math.floor(now / SITE_KEY_MS))}${t.port}.${encodeURIComponent(t.machine)}`
}

/** The site a marker opens, or null: unreadable, or a key that is neither the current one nor the one before. */
export function readMarker(secret: string, marker: string, now = Date.now()): SiteTarget | null {
  const m = /^([\w-]{22})(\d{1,5})\.([\w%.-]{1,120})$/.exec(marker)
  if (!m) return null
  let machine: string
  try {
    machine = decodeURIComponent(m[3])
  } catch {
    return null
  }
  const port = Number(m[2])
  if (!(port > 0 && port < 65536)) return null
  const t = { machine, port }
  const period = Math.floor(now / SITE_KEY_MS)
  const got = Buffer.from(m[1])
  for (const p of [period, period - 1]) {
    const want = Buffer.from(keyAt(secret, t, p))
    if (got.length === want.length && crypto.timingSafeEqual(got, want)) return t
  }
  return null
}

/** The marker in a raw query (« ?a=1&__wv=… »), or undefined. */
export function markerIn(search: string): string | undefined {
  const m = new RegExp(`(?:^\\?|&)${SITE_PARAM}=([^&#]*)`).exec(search)
  // As written: a marker is made of address-safe characters only (its machine's name percent-encoded).
  return m ? m[1] : undefined
}

/** A path and query without the marker, every other byte of the query as it was (Vite's « ?import » stays bare). */
export function withoutMarker(pathAndQuery: string): string {
  const q = pathAndQuery.indexOf('?')
  if (q < 0) return pathAndQuery
  const parts = pathAndQuery.slice(q + 1).split('&').filter((p) => p !== '' && p !== SITE_PARAM && !p.startsWith(`${SITE_PARAM}=`))
  return parts.length ? `${pathAndQuery.slice(0, q)}?${parts.join('&')}` : pathAndQuery.slice(0, q)
}

/** A path (with its query and fragment) carrying the marker. */
export function withMarker(url: string, marker: string): string {
  const h = url.indexOf('#')
  const hash = h < 0 ? '' : url.slice(h)
  return pagePath(withoutMarker(h < 0 ? url : url.slice(0, h)) + hash, marker)
}

/** How a request names its site: a page (its marker in the query), a resource (under « /__wv/<marker>/ »), with the
 *  site's own path and query; null when it names none. */
export function locate(raw: string): { marker: string; path: string; form: 'page' | 'resource' } | null {
  if (raw.startsWith(SITE_PREFIX)) {
    const m = /^\/__wv\/([^/?#]*)([^?#]*)(\?[^#]*)?/.exec(raw)
    if (!m) return null
    return { marker: m[1], path: withoutMarker(`${m[2] || '/'}${m[3] ?? ''}`), form: 'resource' }
  }
  const q = raw.indexOf('?')
  const marker = q >= 0 ? markerIn(raw.slice(q)) : undefined
  return marker === undefined ? null : { marker, path: withoutMarker(raw), form: 'page' }
}

const LOOPBACK = /^(?:127\.\d+\.\d+\.\d+|localhost|\[::1\]|0\.0\.0\.0)$/i

/** Where a redirect of the site goes, seen from the app: the site itself (relative, or its own loopback address) keeps
 *  the marker; another site is left as it is. */
export function siteLocation(location: string, marker: string, requestPath: string, form: 'page' | 'resource' = 'page'): string {
  let u: URL
  try {
    u = new URL(location, `http://site.invalid${withoutMarker(requestPath)}`)
  } catch {
    return location
  }
  if (u.host !== 'site.invalid' && !LOOPBACK.test(u.hostname)) return location
  const path = `${u.pathname}${u.search}${u.hash}`
  return form === 'resource' ? resourcePath(path, marker) : withMarker(path, marker)
}

/** Whether what a request loads will load more in turn (a page, a script, a style, a worker): it is sent to its own
 *  address with the marker first. A browser that does not say is sent there too. */
export function needsOwnAddress(dest: string | undefined): boolean {
  return !dest || !['empty', 'image', 'font', 'audio', 'video', 'track', 'manifest', 'report', 'webidentity'].includes(dest)
}

// ---------------------------------------------------------------- headers (pure)

const HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'proxy-authorization', 'proxy-authenticate', 'te', 'trailer', 'transfer-encoding', 'upgrade'])
/** Never sent on to the site: weevils' own sign-in and machine token, what a proxy in front of weevils added. */
const PRIVATE_IN = new Set(['cookie', 'x-weevils-local', 'forwarded', 'x-real-ip', 'cf-connecting-ip', 'cf-ipcountry', 'cf-ray', 'cf-visitor', 'true-client-ip'])
/** Never let through from the site: what would refuse the frame, set weevils' cookies or storage, pin the host. */
const DROP_OUT = new Set([
  'x-frame-options',
  'content-security-policy',
  'content-security-policy-report-only',
  'set-cookie',
  'strict-transport-security',
  'clear-site-data',
  'cross-origin-opener-policy',
  'cross-origin-embedder-policy',
  'cross-origin-resource-policy',
  'referrer-policy',
  'alt-svc',
  'service-worker-allowed',
  'report-to',
  'reporting-endpoints',
  'nel',
  'public-key-pins',
  'expect-ct',
  'origin-agent-cluster',
])

/** The sandbox of every page a site sends: its script runs without weevils' origin. */
export const SITE_CSP = 'sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads'

type Headers = http.IncomingHttpHeaders

/** The headers a request takes to the site on 127.0.0.1:<port>: as the browser sent them, addressed to the site
 *  (Host, Origin, Referer), without the marker, weevils' cookies and token, or what a proxy added. */
export function toSiteHeaders(h: Headers, port: number, ws = false): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {}
  for (const [k, v] of Object.entries(h)) {
    if (v === undefined) continue
    const name = k.toLowerCase()
    if (PRIVATE_IN.has(name) || name.startsWith('x-forwarded-') || name.startsWith('x-weevils') || name.startsWith('tailscale-')) continue
    if (HOP.has(name) && !(ws && (name === 'upgrade' || name === 'connection'))) continue
    out[name] = v
  }
  const here = `localhost:${port}`
  out.host = here
  if (out.origin !== undefined || h['x-weevils-site-origin']) out.origin = `http://${here}`
  if (typeof out.referer === 'string') {
    try {
      const r = new URL(out.referer)
      out.referer = `http://${here}${withoutMarker(r.pathname + r.search)}`
    } catch {
      delete out.referer
    }
  }
  if (ws) {
    out.connection = 'Upgrade'
    out.upgrade = String(h.upgrade ?? 'websocket')
  }
  return out
}

/** The headers of the site's answer, as the app receives them. */
export function fromSiteHeaders(h: Headers, marker: string, requestPath: string, origin: string | undefined, form: 'page' | 'resource' = 'page'): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {}
  for (const [k, v] of Object.entries(h)) {
    if (v === undefined) continue
    const name = k.toLowerCase()
    if (HOP.has(name) || DROP_OUT.has(name) || name.startsWith('access-control-') || name.startsWith('x-weevils')) continue
    out[name] = v
  }
  if (typeof h.location === 'string') out.location = siteLocation(h.location, marker, requestPath, form)
  out['content-security-policy'] = SITE_CSP
  out['referrer-policy'] = 'same-origin'
  const c = cors(origin)
  if (c.vary && out.vary) c.vary = `${String(out.vary)}, ${c.vary}`
  return Object.assign(out, c)
}

/** A sandboxed page's requests come from an opaque origin (« null »): they are cross-origin to weevils' address. */
function cors(origin: string | undefined): Record<string, string> {
  return origin
    ? { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', vary: 'Origin' }
    : { 'access-control-allow-origin': '*' }
}

// ---------------------------------------------------------------- the proxy

/** The headers of a request the main machine sends another machine's weevils on its link: the site's, then the link's
 *  token and address. Its Origin is only flagged (that machine trusts a request from its link without one) and put back
 *  for the site there. */
function viaLink(req: http.IncomingMessage, port: number, r: RemoteLink, u: URL, ws = false): Record<string, string | string[]> {
  const headers: Record<string, string | string[]> = { ...toSiteHeaders(req.headers, port, ws), ...r.headers, host: u.host }
  if (req.headers.origin !== undefined) {
    delete headers.origin
    headers['x-weevils-site-origin'] = '1'
  }
  delete headers['sec-fetch-site']
  return headers
}

export interface RemoteLink {
  /** Its weevils, as the main machine reaches it (http://127.0.0.1:<tunnel port>). */
  url: string
  headers: Record<string, string>
}

export interface SiteProxyOptions {
  secret: string
  /** This machine's id. */
  machine: string
  /** Ports never opened here: weevils' own. */
  forbidden: number[]
  /** Another machine's link, when it answers (null: known but away; undefined: no such machine). */
  remote: (machine: string) => RemoteLink | null | undefined
  /** A request another machine of the person's sent with its local token (never an automation's jail). */
  trusted: (req: http.IncomingMessage) => boolean
  now?: () => number
}

const plainPage = (title: string, line: string, script = '') =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>` +
  `<style>html,body{margin:0;height:100%;background:transparent;color:#8a8a8a;font:16px/1.45 system-ui,-apple-system,sans-serif}` +
  `main{display:flex;flex-direction:column;justify-content:center;min-height:100%;padding:0 28px;box-sizing:border-box;max-width:34em;margin:auto}` +
  `h1{font-size:1.05em;margin:0 0 .4em;font-weight:650}p{margin:0}[hidden]{display:none!important}</style></head><body>${script ? `<main id="m" hidden>` : '<main>'}<h1>${title}</h1><p>${line}</p></main>${script ? `<script>${script}</script>` : ''}</body></html>`

export class SiteProxy {
  private o: SiteProxyOptions
  /** Which loopback address a port answers on (a dev server may listen on ::1 only), for a minute. */
  private family = new Map<number, { host: string; at: number }>()

  constructor(o: SiteProxyOptions) {
    this.o = o
  }

  /** The marker for a site of this machine or another. */
  marker(t: SiteTarget): string {
    return siteMarker(this.o.secret, t, this.now())
  }

  private now() {
    return this.o.now?.() ?? Date.now()
  }

  /** A request for a site (its marker in the address or the Referer), or the main machine's on the internal route:
   *  answered here (true), or not a site's (false, weevils goes on). */
  handle(req: http.IncomingMessage, res: http.ServerResponse): boolean {
    const raw = req.url ?? '/'
    if (raw.startsWith(INTERNAL_PREFIX)) {
      this.internal(req, res, raw)
      return true
    }
    const at = locate(raw)
    if (at) {
      const t = readMarker(this.o.secret, at.marker, this.now())
      if (t) this.forward(req, res, t, at.marker, at.path, at.form)
      else this.refuse(res, 403)
      return true
    }
    const ref = req.headers.referer
    let marker: string | undefined
    if (ref && (ref.includes(`${SITE_PARAM}=`) || ref.includes(SITE_PREFIX))) {
      try {
        const u = new URL(ref)
        marker = locate(u.pathname + u.search)?.marker
      } catch {
        marker = undefined
      }
    }
    if (marker === undefined) return this.rejoin(req, res)
    const t = readMarker(this.o.secret, marker, this.now())
    if (!t) {
      this.refuse(res, 403)
      return true
    }
    const dest = req.headers['sec-fetch-dest']
    if (needsOwnAddress(typeof dest === 'string' ? dest : undefined)) {
      res.writeHead(307, { location: withMarker(raw, marker), 'cache-control': 'no-store', 'referrer-policy': 'same-origin', ...cors(req.headers.origin) })
      res.end()
      return true
    }
    this.forward(req, res, t, marker, raw, 'page')
    return true
  }

  /** A frame of a site that left it with no marker (Chrome: its script set location.href, and a sandboxed page sends no
   *  Referer): a cross-site navigation of a frame, which weevils never does (its own pages refuse every frame). The
   *  frame's name (set by the page's script, server/site-rewrite.ts) still holds its marker: a line of script sends it
   *  back to the same address with it. weevils' own pages (/api/…, /p/…) are never answered here. */
  private rejoin(req: http.IncomingMessage, res: http.ServerResponse): boolean {
    const dest = req.headers['sec-fetch-dest']
    if (req.method !== 'GET' || req.headers['sec-fetch-mode'] !== 'navigate' || (dest !== 'iframe' && dest !== 'frame') || req.headers['sec-fetch-site'] !== 'cross-site') return false
    if (/^\/(api|p)(\/|$)/.test(req.url ?? '/')) return false
    const t = tr(M)
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': SITE_CSP, 'referrer-policy': 'no-referrer' })
    const back = `(function(){var n=String(window.name||"");if(n.indexOf(${JSON.stringify(NAME_PREFIX)})===0)location.replace(location.pathname+location.search+(location.search?"&":"?")+${JSON.stringify(SITE_PARAM)}+"="+n.slice(${NAME_PREFIX.length})+location.hash);else document.getElementById("m").hidden=false})()`
    res.end(plainPage(t.expiredTitle, t.expiredLine, back))
    return true
  }

  /** A WebSocket for a site (its marker in the address), or the main machine's on the internal route. */
  upgrade(req: http.IncomingMessage, socket: Duplex, head: Buffer): boolean {
    const raw = req.url ?? '/'
    const no = (status: string) => {
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`)
      return true
    }
    if (raw.startsWith(INTERNAL_PREFIX)) {
      const at = this.internalTarget(req, raw)
      if (!at) return no('403 Forbidden')
      void this.pipeSocket(socket, head, req, at.port, at.path)
      return true
    }
    const at = locate(raw)
    if (!at) return false
    const t = readMarker(this.o.secret, at.marker, this.now())
    if (!t) return no('403 Forbidden')
    const path = at.path
    if (t.machine === this.o.machine) {
      if (this.o.forbidden.includes(t.port)) return no('403 Forbidden')
      void this.pipeSocket(socket, head, req, t.port, path)
      return true
    }
    const r = this.o.remote(t.machine)
    if (!r) return no('502 Bad Gateway')
    let u: URL
    try {
      u = new URL(r.url)
    } catch {
      return no('502 Bad Gateway')
    }
    this.rawUpgrade(socket, head, u.hostname, Number(u.port || 80), `${INTERNAL_PREFIX}${t.port}${path}`, viaLink(req, t.port, r, u, true))
    return true
  }

  // ---- the main machine's request, on the machine that runs the site

  private internalTarget(req: http.IncomingMessage, raw: string): { port: number; path: string } | null {
    if (!this.o.trusted(req)) return null
    const m = /^\/api\/web-proxy\/(\d{1,5})(\/.*)?$/.exec(raw)
    if (!m) return null
    const port = Number(m[1])
    if (!(port > 0 && port < 65536) || this.o.forbidden.includes(port)) return null
    return { port, path: m[2] ?? '/' }
  }

  private internal(req: http.IncomingMessage, res: http.ServerResponse, raw: string) {
    const at = this.internalTarget(req, raw)
    if (!at) {
      res.writeHead(403, { 'content-type': 'application/json' })
      return void res.end('{"error":"forbidden"}')
    }
    this.toLocal(req, at.port, at.path, (up) => {
      if (!up) {
        res.writeHead(502, { [INTERNAL_MARK]: 'down' })
        return void res.end()
      }
      const h: Record<string, string | string[]> = {}
      for (const [k, v] of Object.entries(up.headers)) if (v !== undefined && !HOP.has(k)) h[k] = v
      res.writeHead(up.statusCode ?? 502, { ...h, [INTERNAL_MARK]: '1' })
      up.pipe(res)
    })
  }

  // ---- the app's request, on the main machine

  private forward(req: http.IncomingMessage, res: http.ServerResponse, t: SiteTarget, marker: string, path: string, form: 'page' | 'resource') {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined
    // A preflight is answered here: the site never had to know about the sandbox.
    if (req.method === 'OPTIONS' && req.headers['access-control-request-method']) {
      res.writeHead(204, {
        ...cors(origin),
        'access-control-allow-methods': 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS',
        'access-control-allow-headers': String(req.headers['access-control-request-headers'] ?? '*'),
        'access-control-max-age': '600',
      })
      return void res.end()
    }
    const answer = (up: http.IncomingMessage | null, why?: 'down' | 'away' | 'old') => {
      if (!up) return this.refuse(res, 502, why ?? 'down')
      this.respond(req, res, up, marker, path, origin, form)
    }
    if (t.machine === this.o.machine) {
      if (this.o.forbidden.includes(t.port)) return this.refuse(res, 403)
      return this.toLocal(req, t.port, path, answer)
    }
    const r = this.o.remote(t.machine)
    if (!r) return this.refuse(res, 502, 'away')
    let u: URL
    try {
      u = new URL(r.url)
    } catch {
      return this.refuse(res, 502, 'away')
    }
    const up = http.request({ host: u.hostname, port: Number(u.port || 80), method: req.method, path: `${INTERNAL_PREFIX}${t.port}${path}`, headers: viaLink(req, t.port, r, u) })
    up.setTimeout(60_000, () => up.destroy(new Error('timeout')))
    up.on('response', (r2) => {
      const mark = r2.headers[INTERNAL_MARK]
      if (mark === '1') return answer(r2)
      r2.resume()
      answer(null, mark === 'down' ? 'down' : r2.statusCode === 403 ? 'away' : 'old')
    })
    up.on('error', () => answer(null, 'away'))
    req.pipe(up)
  }

  /** The site's answer, as the app gets it: its headers cleaned, and the script on top of each page. */
  private respond(req: http.IncomingMessage, res: http.ServerResponse, up: http.IncomingMessage, marker: string, path: string, origin: string | undefined, form: 'page' | 'resource') {
    const headers = fromSiteHeaders(up.headers, marker, path, origin, form)
    const status = up.statusCode ?? 502
    res.on('close', () => {
      if (!res.writableFinished) up.destroy()
    })
    // A page the browser shows (never a fragment a script asked for: what it adds to the page is fixed there), or a
    // stylesheet: their own addresses get the marker (server/site-rewrite.ts).
    const type = String(up.headers['content-type'] ?? '')
    const html = /^\s*text\/html/i.test(type) && req.headers['sec-fetch-dest'] !== 'empty'
    const css = /^\s*text\/css/i.test(type)
    if ((!html && !css) || req.method === 'HEAD' || status === 204 || status === 304) {
      res.writeHead(status, headers)
      return void up.pipe(res)
    }
    const enc = String(up.headers['content-encoding'] ?? '').trim().toLowerCase()
    const decode = enc === '' || enc === 'identity' ? null : enc === 'gzip' || enc === 'x-gzip' ? zlib.createGunzip() : enc === 'deflate' ? zlib.createInflate() : enc === 'br' ? zlib.createBrotliDecompress() : undefined
    if (decode === undefined) {
      res.writeHead(status, headers)
      return void up.pipe(res)
    }
    const body = decode ? up.pipe(decode) : up
    const chunks: Buffer[] = []
    let size = 0
    let done = false
    const finish = (err?: Error) => {
      if (done) return
      done = true
      if (err) return this.refuse(res, 502, 'down')
      const got = Buffer.concat(chunks)
      const out = css
        ? Buffer.from(rewriteCss(got.toString('latin1'), marker), 'latin1')
        : /<!doctype|<html|<head|<body|<script/i.test(got.subarray(0, 2048).toString('latin1'))
          ? rewritePage(got, marker)
          : got
      delete headers['content-encoding']
      delete headers['content-length']
      headers['content-length'] = String(out.length)
      headers['cache-control'] = 'no-store'
      res.writeHead(status, headers)
      res.end(out)
    }
    body.on('data', (c: Buffer) => {
      size += c.length
      if (size > HTML_MAX) {
        body.destroy()
        return finish(new Error('too large')) // i18n-ignore: internal, never shown (a short page says the site does not answer)
      }
      chunks.push(c)
    })
    body.on('end', () => finish())
    body.on('error', (e) => finish(e))
  }

  /** A request to 127.0.0.1:<port> (or [::1]), the browser's body piped through. */
  private toLocal(req: http.IncomingMessage, port: number, path: string, done: (up: http.IncomingMessage | null) => void) {
    void this.loopback(port).then((host) => {
      if (!host) {
        req.resume()
        return done(null)
      }
      const up = http.request({ host, port, method: req.method, path, headers: toSiteHeaders(req.headers, port) })
      up.setTimeout(60_000, () => up.destroy(new Error('timeout')))
      let answered = false
      up.on('response', (r) => {
        answered = true
        done(r)
      })
      up.on('error', () => {
        if (!answered) done(null)
      })
      req.pipe(up)
    })
  }

  /** The loopback address a port answers on: 127.0.0.1, else ::1, else none. */
  private async loopback(port: number): Promise<string | null> {
    const known = this.family.get(port)
    if (known && Date.now() - known.at < 60_000) return known.host
    for (const host of ['127.0.0.1', '::1']) {
      const ok = await new Promise<boolean>((resolve) => {
        const s = net.connect({ host, port })
        const end = (v: boolean) => {
          s.destroy()
          resolve(v)
        }
        s.setTimeout(1500, () => end(false))
        s.once('connect', () => end(true))
        s.once('error', () => end(false))
      })
      if (ok) {
        this.family.set(port, { host, at: Date.now() })
        return host
      }
    }
    this.family.delete(port)
    return null
  }

  private async pipeSocket(socket: Duplex, head: Buffer, req: http.IncomingMessage, port: number, path: string) {
    const host = await this.loopback(port)
    if (!host) return void socket.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n')
    this.rawUpgrade(socket, head, host, port, path, toSiteHeaders(req.headers, port, true))
  }

  /** Opens a socket to host:port, sends the upgrade request, then pipes both ways. */
  private rawUpgrade(socket: Duplex, head: Buffer, host: string, port: number, path: string, headers: Record<string, string | string[]>) {
    const up = net.connect({ host, port })
    const close = () => {
      up.destroy()
      socket.destroy()
    }
    up.once('connect', () => {
      const lines = [`GET ${path} HTTP/1.1`]
      for (const [k, v] of Object.entries(headers)) for (const x of Array.isArray(v) ? v : [v]) if (!/[\r\n]/.test(x)) lines.push(`${k}: ${x}`)
      up.write(`${lines.join('\r\n')}\r\n\r\n`)
      if (head.length) up.write(head)
      up.pipe(socket)
      socket.pipe(up)
    })
    up.on('error', () => {
      if (!socket.destroyed) socket.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n')
    })
    socket.on('error', close)
    socket.on('close', () => up.destroy())
    up.on('close', () => socket.destroy())
  }

  /** A short page in the frame, never a blank one: the link expired, the site or its machine does not answer. */
  private refuse(res: http.ServerResponse, status: number, why: 'down' | 'away' | 'old' | 'expired' = 'expired') {
    if (res.headersSent) return void res.destroy()
    const t = tr(M)
    const [title, line] = status === 403 ? [t.expiredTitle, t.expiredLine] : why === 'away' ? [t.awayTitle, t.awayLine] : why === 'old' ? [t.oldTitle, t.oldLine] : [t.downTitle, t.downLine]
    const body = plainPage(title, line)
    res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': SITE_CSP, 'referrer-policy': 'no-referrer', 'x-weevils-site': why === 'expired' ? 'expired' : why })
    res.end(body)
  }
}
