// A running site inside the app, in real browsers at a phone's size (server/site-proxy.ts): a site written for the root
// of its domain (absolute paths, module scripts, fetch, history, WebSocket, storage), refusing frames, opened in the
// app's sandboxed frame. Runs where weevils' capture tool brought a browser (DATA_DIR/capture, `weevils capture`),
// Chromium and WebKit (Safari's engine) when there; skipped elsewhere.
import fs from 'node:fs'
import http from 'node:http'
import { createRequire } from 'node:module'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { WebSocketServer } from 'ws'
import { SiteProxy, siteMarker, withMarker } from './site-proxy.ts'

// The tests run in a throwaway HOME (test/setup-env.ts): the browser is looked for in the real one.
const realHome = os.userInfo().homedir
const CAPTURE = path.join(realHome, '.local', 'share', 'weevils', 'capture', 'node_modules', 'playwright-core')
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(realHome, ...(process.platform === 'darwin' ? ['Library', 'Caches'] : ['.cache']), 'ms-playwright')
type Browser = { newContext: (o: object) => Promise<any>; close: () => Promise<void> }
type Engine = { launch: (o?: object) => Promise<Browser>; executablePath: () => string }
let pw: Record<'chromium' | 'webkit', Engine> | null = null
try {
  if (fs.existsSync(CAPTURE)) pw = createRequire(import.meta.url)(CAPTURE)
} catch {
  pw = null
}
const has = (e: 'chromium' | 'webkit') => {
  try {
    return !!pw && fs.existsSync(pw[e].executablePath())
  } catch {
    return false
  }
}

const SECRET = 'browser-test-secret'
const PHONE = { width: 390, height: 844 }

// The person's site: everything at the root of its own domain, and a frame refused.
const SITE: Record<string, [string, string]> = {
  '/': ['text/html; charset=utf-8', `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/assets/app.css"><title>Trading</title></head><body><h1>Prices</h1><img id="logo" src="/logo.svg"><pre id="out">…</pre>
<button id="go" onclick="location.href='/page4'">go</button><div id="box"></div>
<script type="module" src="/assets/app.js"></script></body></html>`],
  '/assets/app.css': ['text/css', 'body{margin:0;font:14px sans-serif} h1{background:url(/assets/dot.svg) no-repeat}'],
  '/assets/dot.svg': ['image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>'],
  '/logo.svg': ['image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20"/></svg>'],
  '/assets/dep.js': ['text/javascript', 'export { more } from "./more.js"; export const dep = "dep";'],
  '/assets/more.js': ['text/javascript', 'export const more = "more";'],
  '/assets/lazy.js': ['text/javascript', 'export const lazy = "lazy";'],
  '/page3': ['text/html', '<!doctype html><html><head><title>Three</title></head><body><h1 id="three">Page three</h1></body></html>'],
  '/page4': ['text/html', '<!doctype html><html><head><title>Four</title></head><body><h1 id="four">Page four</h1><a id="next" href="/page3">next</a></body></html>'],
  '/assets/app.js': ['text/javascript', `import { dep, more } from "/assets/dep.js";
const out = [];
const say = (k, v) => { out.push(k + "=" + v); document.getElementById("out").textContent = out.join("\\n"); };
(async () => {
  say("modules", dep + more);
  say("width", innerWidth);
  localStorage.setItem("k", "v"); say("storage", localStorage.getItem("k"));
  document.cookie = "theme=dark"; say("cookie", document.cookie.includes("theme=dark"));
  say("fetch", (await (await fetch("/api/prices")).json()).btc);
  // A router's move: in place, or (Safari, sandboxed) a real visit of the new address, after which this runs again.
  history.pushState({}, "", "/page2?tab=1");
  if (location.pathname !== "/page2") return;
  say("path", location.pathname + "|" + new URLSearchParams(location.search).get("tab"));
  say("fetch2", (await (await fetch("/api/prices?again=1", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json()).btc);
  const img = document.getElementById("logo"); await (img.complete ? Promise.resolve() : new Promise((r) => (img.onload = img.onerror = r))); say("img", img.naturalWidth);
  say("api", await fetch("/api/snapshot").then((r) => r.status === 200 ? "site" : "weevils-" + r.status).catch(() => "blocked"));
  say("lazy", (await import("/assets/lazy.js")).lazy);
  const load = (el) => new Promise((r) => { el.onload = () => r(el.naturalWidth); el.onerror = () => r("error"); setTimeout(() => r("timeout"), 4000); });
  const dyn = new Image(); dyn.src = "/logo.svg"; say("dynamic-img", await load(dyn));
  const box = document.getElementById("box"); box.innerHTML = '<img id="ih" src="/logo.svg">';
  const ih = document.getElementById("ih"); say("inner-img", ih.complete && ih.naturalWidth ? ih.naturalWidth : await load(ih));
  const st = document.createElement("style"); st.textContent = "#box{background:url(/assets/dot.svg)}"; document.head.appendChild(st);
  await new Promise((r) => setTimeout(r, 50)); say("style", st.textContent.includes("/__wv/"));
  const ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/live");
  say("ws", await new Promise((r) => { ws.onopen = () => ws.send("ping"); ws.onmessage = (e) => r(e.data); ws.onerror = () => r("error"); setTimeout(() => r("timeout"), 4000); }));
  say("done", "yes");
})().catch((e) => say("error", e.message));`],
}

let site: http.Server
let main: http.Server
let base = ''
let marker = ''
const reachedSnapshotOfWeevils: string[] = []
const LOG: string[] = []

const listen = (s: http.Server) => new Promise<number>((resolve) => s.listen(0, '127.0.0.1', () => resolve((s.address() as AddressInfo).port)))

beforeAll(async () => {
  site = http.createServer((req, res) => {
    const p = (req.url ?? '/').split('?')[0]
    if (p.startsWith('/api/prices')) {
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end('{"btc":42}')
    }
    if (p === '/api/snapshot') {
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end('{}')
    }
    const f = SITE[p] ?? (p === '/page2' ? SITE['/'] : undefined)
    if (!f) {
      res.writeHead(404)
      return res.end()
    }
    res.writeHead(200, { 'content-type': f[0], 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" })
    res.end(f[1])
  })
  const wss = new WebSocketServer({ server: site })
  wss.on('connection', (ws) => ws.on('message', (m) => ws.send(`pong:${m}`)))
  const sitePort = await listen(site)
  const proxy = new SiteProxy({ secret: SECRET, machine: 'here', forbidden: [], remote: () => undefined, trusted: () => false })
  marker = siteMarker(SECRET, { machine: 'here', port: sitePort })
  // The app: its page (no Referer, never framed) with the site's frame as next/src/sites.tsx draws it; its API refuses
  // anyone signed out.
  main = http.createServer((req, res) => {
    res.on('finish', () => LOG.push(`${req.method} ${req.url} ref=${req.headers.referer} dest=${req.headers['sec-fetch-dest']} -> ${res.statusCode}`))
    if (proxy.handle(req, res)) return
    if (req.url === '/app') {
      res.writeHead(200, { 'content-type': 'text/html', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' })
      return res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}iframe{border:0;width:100%;height:100vh;display:block}</style>
<iframe src="${withMarker('/', marker)}" sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads" referrerpolicy="no-referrer"></iframe>`)
    }
    if (req.url?.startsWith('/api/')) reachedSnapshotOfWeevils.push(req.url)
    res.writeHead(401, { 'content-type': 'application/json' })
    res.end('{"error":"sign in"}')
  })
  main.on('upgrade', (req, socket, head) => {
    if (!proxy.upgrade(req, socket, head)) socket.destroy()
  })
  base = `http://127.0.0.1:${await listen(main)}`
})

afterAll(() => {
  site?.close()
  main?.close()
})

for (const engine of ['chromium', 'webkit'] as const) {
  describe.skipIf(!has(engine))(`a site in the app on a phone (${engine})`, () => {
    it('works as on its own domain, phone-wide, sandboxed away from weevils', async () => {
      const browser = await pw![engine].launch()
      try {
        const ctx = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 2, hasTouch: true, isMobile: engine === 'chromium' })
        const page = await ctx.newPage()
        await page.goto(`${base}/app`)
        const frame = page.frameLocator('iframe')
        try {
          await frame.locator('#out').filter({ hasText: 'done=yes' }).waitFor({ timeout: 10_000 })
        } catch (e) {
          // What the site said, and what weevils was asked: enough to see where it stopped.
          console.log(await frame.locator('#out').textContent().catch(() => '?'), LOG.join('\n'))
          throw e
        }
        const lines = Object.fromEntries(
          (await frame.locator('#out').textContent())!.split('\n').map((l: string) => l.split('=') as [string, string]),
        )
        expect(lines).toMatchObject({
          modules: 'depmore',
          width: String(PHONE.width),
          storage: 'v',
          cookie: 'true',
          fetch: '42',
          path: '/page2|1',
          fetch2: '42',
          img: '20',
          // The site's own /api/snapshot, never weevils' (which would say « sign in »).
          api: 'site',
          ws: 'pong:ping',
          lazy: 'lazy',
          'dynamic-img': '20',
          'inner-img': '20',
          style: 'true',
        })
        expect(lines.error).toBeUndefined()
        // The page was drawn by its stylesheet (absolute url() inside it included).
        const box = await page.locator('iframe').boundingBox()
        expect(Math.round(box!.width)).toBe(PHONE.width)
        // A link of the site, and a move of its script, open its own pages.
        await frame.locator('#go').click()
        await frame.locator('#four').waitFor({ timeout: 8000 })
        await frame.locator('#next').click()
        await frame.locator('#three').waitFor({ timeout: 8000 })
        // Nothing of the site's reached weevils' own API.
        expect(reachedSnapshotOfWeevils).toEqual([])
        // Its script has no hold on the app: the frame's origin is opaque.
        const origin = await page.frames()[1].evaluate(() => {
          try {
            return String((globalThis as any).parent.document.title)
          } catch {
            return 'isolated'
          }
        })
        expect(origin).toBe('isolated')
      } finally {
        await browser.close()
      }
    }, 40_000)
  })
}
