// weevils cover: the pictures weevils makes itself for a For you post that came without one (docs/foryou.md « A picture
// on every post »), drawn in one headless browser, the same playwright-core as `weevils capture` / `weevils diagram`:
//   cover   — a drawn scene (server/cover-scenes.mjs) → a 1200 × 900 PNG and its night twin;
//   diagram — a mermaid flowchart → the calm panel of server/diagram.mjs;
//   page    — the address a post links to → a phone-sized screenshot (390 × 844 @2x) and its night twin when the
//             page has a dark look, through a guard that refuses every private or local address, redirects included
//             (server/cover-address.mjs), and only when its first screen is something to look at.
// weevilsd never loads a browser itself: it starts this file as a child (server/foryou-covers.ts), one batch at a time.
//   node server/cover.mjs --batch <jobs.json>   one JSON line per job on stdout: { i, ok, ms, why? }
//   node server/cover.mjs --probe               exit 0 when a browser can be launched here, 3 with the reason otherwise
//   node server/cover.mjs <spec.json> <out.cover.png>   one cover and its twin (<out>.dark.png), by hand
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { browser } from './picture.mjs'
import { coverSVG, hasTwin, cleanSpec, W, H } from './cover-scenes.mjs'
import { diagramPage, parseDiagram } from './diagram.mjs'
import { allowedAddress } from './cover-address.mjs'

const FONT_FILE = new URL('../src/fonts/adwaita-sans-latin-normal.woff2', import.meta.url)
let fontCss
/** weevils' typeface, inlined: only a cover that carries words needs it. */
function font() {
  if (fontCss === undefined) {
    try { fontCss = `@font-face{font-family:'Adwaita Sans';src:url('data:font/woff2;base64,${fs.readFileSync(FONT_FILE).toString('base64')}') format('woff2');font-weight:100 900}` } catch { fontCss = '' }
  }
  return fontCss
}

/** The page a cover is photographed from. */
export function coverPage(spec, { dark = false } = {}) {
  const svg = coverSVG(spec, { dark })
  return `<!doctype html><meta charset="utf-8"><style>${svg.includes('<text') ? font() : ''}html,body{margin:0;background:#fff}svg{display:block}</style>${svg}`
}

async function drawCover(page, job) {
  const spec = cleanSpec(job.spec)
  for (const dark of [false, true]) {
    const out = dark ? job.dark : job.out
    if (!out) continue
    // A scene that holds its own night (light and dark) has no twin: the same picture is written for both.
    await page.setContent(coverPage(spec, { dark: dark && hasTwin(spec.scene) }))
    // Words are sized from their real width, in the real face: a line that runs over what it must hold in shrinks
    // until it fits (cover-scenes.mjs only estimates, it has no face to measure).
    await page.evaluate(async () => {
      const lines = [...document.querySelectorAll('text[data-fit]')]
      if (!lines.length) return
      try { await document.fonts.load('800 80px "Adwaita Sans"') } catch { /* the fallback face */ }
      await document.fonts.ready
      for (const t of lines) {
        const room = Number(t.getAttribute('data-fit')), wide = t.getComputedTextLength()
        if (room > 0 && wide > room) t.setAttribute('font-size', String(Math.floor(Number(t.getAttribute('font-size')) * (room / wide) * 100) / 100))
      }
    })
    // The page is the cover's own size: the whole view is the picture.
    await write(out, await page.screenshot({ type: 'png' }))
  }
}

async function drawDiagram(b, job) {
  const d = parseDiagram(String(job.source ?? ''))
  // 3 parts at least: fewer is a sentence, not a flow.
  if (d.nodes.length < 3 || !d.edges.length) throw new Error('not a flow: 3 parts and a link at least')
  const page = await b.newPage({ deviceScaleFactor: 3 })
  try {
    await page.setContent(diagramPage(d, { lang: job.lang }))
    await page.waitForSelector('body[data-ready]', { timeout: 10_000 })
    await write(job.out, await page.locator('.panel').screenshot())
  } finally {
    await page.close()
  }
}

/** Atomic: the server never serves half a picture. */
async function write(out, bytes) {
  fs.mkdirSync(path.dirname(out), { recursive: true })
  const tmp = `${out}.${process.pid}.tmp`
  fs.writeFileSync(tmp, bytes, { mode: 0o600 })
  fs.renameSync(tmp, out)
}

/**
 * The only way out of the capture browser: a forward proxy on this machine that asks allowedAddress for every host it
 * is told to reach (a page, a redirect, a script, a socket) and connects to the very address it checked. A page can
 * therefore not send the browser to a private address, by a redirect or by a name that resolves differently later.
 */
export function guardProxy({ own = [], lookup, interfaces } = {}) {
  // own: weevils' origins, or a function that gives them for the job in hand (drawAll: only a job that photographs
  // one of weevils' own pages may reach its origin; for any other page it is a local address like another).
  const vet = async (url) => {
    const a = await allowedAddress(url, { own: typeof own === 'function' ? own() : own, ...(lookup ? { lookup } : {}), ...(interfaces ? { interfaces } : {}) })
    return a.ok ? a : null
  }
  const server = http.createServer(async (req, res) => {
    let u
    try { u = new URL(req.url) } catch { return void res.writeHead(400).end() }
    const a = await vet(u.href)
    if (!a) return void res.writeHead(403).end()
    const { 'proxy-connection': _p, ...headers } = req.headers
    const up = http.request({ host: a.ip ?? u.hostname, port: u.port || 80, method: req.method, path: u.pathname + u.search, headers, setHost: false }, (r) => { res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res) })
    up.on('error', () => res.destroy())
    req.pipe(up)
  })
  server.on('connect', async (req, sock, first) => {
    sock.on('error', () => {})
    const m = /^\[?([^\]]+?)\]?:(\d+)$/.exec(req.url ?? '')
    const a = m ? await vet(`https://${net.isIPv6(m[1]) ? `[${m[1]}]` : m[1]}:${m[2]}`) : null
    if (!m || !a) return void sock.end('HTTP/1.1 403 Forbidden\r\n\r\n')
    const up = net.connect(Number(m[2]), a.ip ?? m[1], () => { sock.write('HTTP/1.1 200 Connection Established\r\n\r\n'); if (first?.length) up.write(first); up.pipe(sock); sock.pipe(up) })
    up.on('error', () => sock.destroy())
    sock.on('close', () => up.destroy())
  })
  return new Promise((resolve, reject) => {
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((done) => { server.closeAllConnections?.(); server.close(() => done()) }) }))
  })
}

const PHONE_WIDTH = 390
/** More characters than this on the first screen of a phone: a page to read, not a picture to look at. */
export const WALL_OF_TEXT = 1100
/** From this many characters on, the first screen must also show something: a picture or blocks of colour over at
 *  least SEEN_SHARE of it. Prose and tables alone are the pile of text a post's picture is there to replace. */
export const TEXT_ALONE = 400
export const SEEN_SHARE = 0.2
/** A first screen with almost nothing drawn on it besides its words says nothing either, however short they are. */
export const SEEN_LEAST = 0.06
/** One picture on an empty page: when what is left around the largest picture is this much of the screen and blank. */
export const BLANK_AROUND = 0.5

/** The browser's own switches: WebRTC would send UDP straight to any address, around the proxy. */
export const BROWSER_ARGS = ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--webrtc-ip-handling-policy=disable_non_proxied_udp']

/**
 * What a first screen is made of, judged in the page: the share of it under pictures and blocks of colour
 * (`seen`), and the box of its largest picture. Sampled on a grid: each point is a picture when what lies there is
 * an image, a video, a canvas, a drawing, or has a background image; a block when its background (its own or an
 * ancestor's) is not the page's ground.
 */
function firstScreen() {
  const ground = (() => {
    for (const el of [document.body, document.documentElement]) {
      const c = el && getComputedStyle(el).backgroundColor
      if (c && !/rgba?\(\s*\d+[,\s]+\d+[,\s]+\d+[,\s/]+0(?:\.0+)?\s*\)|transparent/.test(c)) return c
    }
    return 'rgb(255, 255, 255)'
  })()
  const rgb = (c) => (c.match(/[\d.]+/g) ?? []).slice(0, 4).map(Number)
  const far = (a, b) => { const x = rgb(a), y = rgb(b); return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]) > 36 }
  const clear = (c) => !c || c === 'transparent' || (rgb(c)[3] !== undefined && rgb(c).length === 4 && rgb(c)[3] < 0.5)
  const PICTURE = new Set(['IMG', 'VIDEO', 'CANVAS', 'PICTURE', 'IFRAME', 'OBJECT', 'EMBED'])
  const cols = 13, rows = 28
  let seen = 0
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let el = document.elementFromPoint(((c + 0.5) * innerWidth) / cols, ((r + 0.5) * innerHeight) / rows)
    let hit = false
    for (let depth = 0; el && depth < 40 && !hit; depth++, el = el.parentElement) {
      if (PICTURE.has(el.tagName) || el.closest?.('svg')) { hit = true; break }
      const st = getComputedStyle(el)
      if (st.backgroundImage && st.backgroundImage !== 'none') { hit = true; break }
      if (!clear(st.backgroundColor)) { hit = far(st.backgroundColor, ground); break }
    }
    if (hit) seen++
  }
  let largest = null
  for (const el of document.querySelectorAll('img,video,canvas,picture,svg,iframe')) {
    const b = el.getBoundingClientRect()
    const x0 = Math.max(0, b.left), y0 = Math.max(0, b.top), x1 = Math.min(innerWidth, b.right), y1 = Math.min(innerHeight, b.bottom)
    const area = Math.max(0, x1 - x0) * Math.max(0, y1 - y0)
    if (area > (largest?.area ?? 0)) largest = { x: x0 / innerWidth, y: y0 / innerHeight, w: (x1 - x0) / innerWidth, h: (y1 - y0) / innerHeight, area }
  }
  return { seen: seen / (cols * rows), largest: largest ? { ...largest, area: largest.area / (innerWidth * innerHeight) } : null }
}

/** Words that say a page wants a sign-in before it shows anything. */
const SIGN_IN = /\b(sign in|log ?in|sign up|connexion|se connecter|connectez-vous|identifiez-vous|access code|code d['’]accès|password|mot de passe|authenticat\w+|verify you are human|captcha|access denied|forbidden|not found|404)\b/i

async function drawPage(b, job, proxy, own = job.own ?? []) {
  job = { ...job, own }
  const first = await allowedAddress(job.url, { own: job.own })
  if (!first.ok) throw new Error(`refused: ${first.why}`)
  const start = new URL(job.url)
  // One of weevils' own pages: nothing of weevils but that page's address and its files (/api/page/…) is asked for.
  // A page that is gone or drawn by the app would otherwise load the app itself, signed in, as the post's picture.
  const ownFile = (pathname) => pathname === start.pathname || pathname.startsWith('/api/page/')
  // Loopback goes through the proxy too (a browser skips it by default): only weevils' own origin is let out there.
  const ctx = await b.newContext({ viewport: { width: PHONE_WIDTH, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, proxy: { server: proxy.url, bypass: '<-loopback>' }, colorScheme: 'light', serviceWorkers: 'block' })
  try {
    // The short-lived sign-in, for weevils' own pages only.
    if (first.own && job.cookie) await ctx.addCookies([{ name: 'wv', value: job.cookie, domain: new URL(job.url).hostname, path: '/', httpOnly: true, sameSite: 'Lax' }])
    if (first.own && job.lang) await ctx.addInitScript((l) => { try { localStorage.setItem('weevils-language', l) } catch { /* private mode */ } }, job.lang)
    if (first.own) await ctx.route((u) => u.origin === start.origin, (route) => (ownFile(new URL(route.request().url()).pathname) ? route.continue() : route.abort()))
    // A page to photograph has no use for a peer connection (and the browser's switch already keeps WebRTC inside the proxy).
    await ctx.addInitScript(() => { for (const k of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCIceTransport']) { try { delete window[k] } catch { /* not there */ } } })
    const page = await ctx.newPage()
    page.on('dialog', (d) => void d.dismiss().catch(() => {}))
    page.on('download', (d) => void d.cancel().catch(() => {}))
    const res = await page.goto(job.url, { waitUntil: 'load', timeout: 20_000 })
    if (!res || res.status() >= 400) throw new Error(`the page answered ${res?.status() ?? 'nothing'}`)
    await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {})
    await page.waitForTimeout(first.own ? 1500 : 600)
    const end = await allowedAddress(page.url(), { own: job.own ?? [] })
    if (!end.ok) throw new Error(`ended on a refused address: ${end.why}`)
    if (first.own && !new URL(page.url()).pathname.startsWith('/api/page/')) throw new Error('not one of weevils\' pages served as files')
    const seen = await page.evaluate(() => {
      // The words the first screen shows: a picture of a post is looked at, not read.
      let chars = 0, nodes = 0
      const walk = document.createTreeWalker(document.body ?? document.documentElement, NodeFilter.SHOW_TEXT)
      const range = document.createRange()
      for (let n = walk.nextNode(); n && nodes < 4000; n = walk.nextNode(), nodes++) {
        const t = n.nodeValue?.replace(/\s+/g, ' ').trim() ?? ''
        if (!t) continue
        range.selectNodeContents(n)
        const r = range.getBoundingClientRect()
        if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight) chars += Math.round(t.length * Math.min(1, (Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / r.height))
      }
      return { text: (document.body?.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 4000), password: !!document.querySelector('input[type=password]'), title: document.title, chars, width: innerWidth }
    })
    if (seen.password || /\/(login|signin|sign-in|sign_in|auth|sso|oauth|account\/login)(\/|$|\?)/i.test(new URL(page.url()).pathname)) throw new Error('the page asks to sign in')
    if (seen.text.length < 600 && SIGN_IN.test(`${seen.title} ${seen.text}`)) throw new Error('the page asks to sign in or shows an error')
    const made = await page.evaluate(firstScreen)
    const shot = await page.screenshot({ type: 'png' })
    // Nearly blank: one colour from edge to edge says nothing about the post. Measured on the whole screen, and on
    // what is left around its largest picture (one thumbnail on an empty page is still an empty page).
    const probe = await ctx.newPage()
    const spreadOf = (src, hole) => probe.evaluate(async ([src, hole]) => {
      const img = new Image()
      await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = src })
      const w = 39, h = 84, c = document.createElement('canvas')
      c.width = w; c.height = h
      const g = c.getContext('2d')
      g.drawImage(img, 0, 0, w, h)
      const px = g.getImageData(0, 0, w, h).data
      let n = 0, sum = 0, sq = 0
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (hole && x >= hole.x * w && x < (hole.x + hole.w) * w && y >= hole.y * h && y < (hole.y + hole.h) * h) continue
        const i = (y * w + x) * 4, l = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]
        n++; sum += l; sq += l * l
      }
      return n ? Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)) : 0
    }, [src, hole])
    const data = `data:image/png;base64,${shot.toString('base64')}`
    if ((await spreadOf(data, null)) < 9 || seen.text.length < 12) throw new Error('the page is nearly blank')
    if (made.largest && 1 - made.largest.area >= BLANK_AROUND && made.largest.area > 0.04 && (await spreadOf(data, made.largest)) < 9) throw new Error('the page is nearly blank around its one picture')
    // Not made for a phone (it is laid out wide and shrunk), or one screen of nothing but words: no picture of a post.
    if (seen.width > PHONE_WIDTH * 1.3) throw new Error(`the page is not made for a phone (${seen.width} px wide)`)
    if (seen.chars > WALL_OF_TEXT) throw new Error(`the page is a wall of text (${seen.chars} characters on its first screen)`)
    const share = Math.round(made.seen * 100)
    if (made.seen < SEEN_LEAST || (seen.chars > TEXT_ALONE && made.seen < SEEN_SHARE)) throw new Error(`the page is words alone (${seen.chars} characters, ${share} % of its first screen is picture or colour)`)
    await write(job.out, shot)
    // Its night twin, when the page has a dark look of its own: the same page, asked for dark, not loaded again.
    if (job.dark) {
      try {
        await page.emulateMedia({ colorScheme: 'dark' })
        await page.waitForTimeout(350)
        const night = await page.screenshot({ type: 'png' })
        if (!night.equals(shot)) await write(job.dark, night)
      } catch { /* the light one is the picture */ }
    }
    return `${seen.chars} characters, ${share} % picture or colour on the first screen`
  } finally {
    await ctx.close().catch(() => {})
  }
}

/**
 * Draws every job with one browser. jobs: { kind: 'cover', spec, out, dark? } | { kind: 'diagram', source, out, lang? }
 * | { kind: 'page', url, out, dark?, own?, cookie?, lang? }. Each result goes to `done` as it ends: { i, ok, ms, why?, note? }.
 */
export async function drawAll(jobs, done = () => {}, { lookup, interfaces } = {}) {
  const b = await browser({ args: BROWSER_ARGS })
  let page, proxy
  // The origins of weevils the job in hand may reach: its own, for a job that photographs one of weevils' pages.
  let own = []
  try {
    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i], t0 = Date.now()
      let note
      try {
        if (job.kind === 'cover') {
          page ??= await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
          await drawCover(page, job)
        } else if (job.kind === 'diagram') await drawDiagram(b, job)
        else if (job.kind === 'page') {
          // Whatever the job says, only one whose own address is weevils' may reach weevils.
          let origin = ''
          try { origin = new URL(job.url).origin } catch { /* refused below */ }
          own = (job.own ?? []).includes(origin) ? job.own : []
          proxy ??= await guardProxy({ own: () => own, lookup, interfaces })
          note = await drawPage(b, job, proxy, own)
        } else throw new Error('unknown kind')
        done({ i, ok: true, ms: Date.now() - t0, ...(note ? { note } : {}) })
      } catch (e) {
        done({ i, ok: false, ms: Date.now() - t0, why: String(e?.message ?? e).split('\n')[0].slice(0, 200) })
      }
    }
  } finally {
    await b.close().catch(() => {})
    await proxy?.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [a, b] = process.argv.slice(2)
  try {
    if (a === '--probe') {
      const br = await browser({ args: BROWSER_ARGS })
      await br.close()
      console.log('ok')
    } else if (a === '--batch' && b) {
      const { jobs } = JSON.parse(fs.readFileSync(b, 'utf8'))
      await drawAll(Array.isArray(jobs) ? jobs : [], (r) => console.log(JSON.stringify(r)))
    } else if (a && b && /\.png$/i.test(b)) {
      await drawAll([{ kind: 'cover', spec: JSON.parse(fs.readFileSync(a, 'utf8')), out: path.resolve(b), dark: path.resolve(b.replace(/\.png$/i, '.dark.png')) }], (r) => { if (!r.ok) throw new Error(r.why) })
      console.log(path.resolve(b))
    } else throw new Error('usage: node server/cover.mjs --batch <jobs.json> | --probe | <spec.json> <out.cover.png>')
  } catch (e) {
    console.error(`weevils cover: ${String(e?.message ?? e).split('\n')[0]}`)
    process.exit(a === '--probe' ? 3 : 1)
  }
}
