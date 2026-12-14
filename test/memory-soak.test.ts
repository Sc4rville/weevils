// weevils next left open for hours on a busy weevils must not grow (2026-12-14: Brave windows of next, open 8 to 22
// hours on the author's PC, reached 5 to 7 GB each and froze it). The real app, built, in headless Chromium, against a
// made-up weevils (scripts/readme-media/demo.mjs) that moves 20 times a second, with a new weevboss message 2.5 times a second:
// hours of a busy weevboss in about a minute. Measured after a forced garbage collection: the JS heap and the
// page's elements, while the window is drawn, then while it is not (a window on another workspace or a background tab
// gets no frames: no requestAnimationFrame, animations stand still), then drawn again.
//
// Skipped where no Chromium for Playwright is installed (`weevils capture` installs one). ~1 min plus a build.
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const ROOT = path.resolve(import.meta.dirname, '..')
// test/setup-env.ts gives the tests a throwaway HOME: Playwright and its browsers are in the real one.
const HOME = os.userInfo().homedir

function loadPlaywright(): any {
  for (const dir of [path.join(HOME, '.local', 'share', 'weevils', 'capture'), ROOT, process.env.WEEVILS_PLAYWRIGHT_DIR].filter(Boolean) as string[]) {
    try {
      return createRequire(path.join(dir, 'x.js'))('playwright-core')
    } catch {
      /* next */
    }
  }
  return null
}
// Playwright reads where its browsers are when it loads.
const browsers = (process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(HOME, '.cache', 'ms-playwright'))
const pw = fs.existsSync(browsers) ? loadPlaywright() : null

/** Updates a second; every MESSAGE_EVERY-th one brings a new message in weevboss's thread (its last 40 come with the
 *  snapshot, as the server sends): far busier than a real weevboss, still a pace a person could read. */
const RATE = 20
const MESSAGE_EVERY = 8
const PHASE_MS = 30_000

describe.skipIf(!pw)('next left open for hours', () => {
  let dist = ''
  let server: http.Server
  let base = ''
  let browser: any
  let timer: ReturnType<typeof setInterval>

  beforeAll(async () => {
    dist = fs.mkdtempSync(path.join(os.tmpdir(), 'weevils-soak-'))
    const { build } = await import('vite')
    await build({ configFile: path.join(ROOT, 'next', 'vite.config.ts'), logLevel: 'error', build: { outDir: dist, emptyOutDir: true } })

    const { demo } = await import('../scripts/readme-media/demo.mjs')
    const d = demo()
    const snap = d.snapshot
    let version = snap.version
    let main = [...snap.main]
    const streams = new Set<http.ServerResponse>()
    timer = setInterval(() => {
      version++
      if (version % MESSAGE_EVERY) return void streams.forEach((s) => s.write(`event: version\ndata: ${version}\n\n`))
      const words = 'The session moved on: here is what changed, with **bold** words and [a link](https://example.com/'
      main = [...main, { id: `m${version}`, role: 'assistant', text: `${words}${version}) to read. `.repeat(1 + (version % 4)), at: Date.now() }].slice(-40)
      for (const s of streams) s.write(`event: version\ndata: ${version}\n\n`)
    }, 1000 / RATE)
    const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' }
    server = http.createServer((req, res) => {
      const p = new URL(req.url ?? '/', 'http://x').pathname
      const json = (o: unknown) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
      if (p === '/api/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
        res.write(`event: version\ndata: ${version}\n\n`)
        streams.add(res)
        res.on('close', () => streams.delete(res))
        return
      }
      if (p === '/api/me') return json({ authed: true, device: true })
      if (p === '/api/snapshot') return json({ ...snap, version, now: Date.now(), main, mainWorking: version % 6 < 3 })
      if (p === '/api/foryou') return json(d.foryou)
      if (p.startsWith('/api/')) return json({})
      const f = path.join(dist, p === '/' ? 'index.html' : p)
      if (!f.startsWith(dist) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end() }
      res.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' })
      fs.createReadStream(f).pipe(res)
    })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    browser = await pw.chromium.launch()
  }, 180_000)

  afterAll(async () => {
    clearInterval(timer)
    await browser?.close()
    server?.closeAllConnections?.()
    server?.close()
    if (dist) fs.rmSync(dist, { recursive: true, force: true })
  })

  it('keeps its memory flat, drawn or not, and catches up when drawn again', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
    await ctx.addInitScript(() => {
      try { localStorage.setItem('weevils-language', 'en') } catch { /* no storage */ }
      // A window the system stops drawing: frames are held, animations stand still, everything else runs.
      const w = window as any
      const raf = window.requestAnimationFrame.bind(window)
      const cancel = window.cancelAnimationFrame.bind(window)
      const held = new Map<number, FrameRequestCallback>()
      const paused = new Set<Animation>()
      let id = 0
      w.drawing = true
      window.requestAnimationFrame = (cb) => { if (w.drawing) return raf(cb); held.set(--id, cb); return id }
      window.cancelAnimationFrame = (i) => { if (i < 0) held.delete(i); else cancel(i) }
      const animate = Element.prototype.animate
      Element.prototype.animate = function (this: Element, ...a: Parameters<Element['animate']>) {
        const an = animate.apply(this, a)
        if (!w.drawing) { an.pause(); paused.add(an) }
        return an
      }
      w.draw = (on: boolean) => {
        w.drawing = on
        if (!on) { for (const an of document.getAnimations()) { an.pause(); paused.add(an) } return }
        for (const an of paused) an.play()
        paused.clear()
        const cbs = [...held.values()]
        held.clear()
        raf((t) => cbs.forEach((cb) => cb(t)))
      }
    })
    const page = await ctx.newPage()
    await page.goto(base + '/')
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Performance.enable')
    const measure = async () => {
      await cdp.send('HeapProfiler.collectGarbage')
      const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x: { name: string; value: number }) => [x.name, x.value]))
      const elements = await page.evaluate(() => document.getElementsByTagName('*').length)
      return { heapMB: m.JSHeapUsedSize / 2 ** 20, elements }
    }
    const lastShown = () => page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('[data-mid^="m"]')].map((e) => Number(e.getAttribute('data-mid')!.slice(1)) || 0)))

    // Warm: the thread holds its full window (the server's last 40) and follows.
    await page.waitForFunction(() => document.querySelectorAll('[data-mid^="m"]').length >= 38, null, { timeout: 60_000 })
    await page.waitForTimeout(5000)
    const start = await measure()

    await page.waitForTimeout(PHASE_MS)
    const drawn = await measure()

    await page.evaluate(() => (window as any).draw(false))
    await page.waitForTimeout(PHASE_MS)
    const hidden = await measure()

    await page.evaluate(() => (window as any).draw(true))
    const newest = await lastShown()
    await page.waitForFunction((n) => Math.max(0, ...[...document.querySelectorAll('[data-mid^="m"]')].map((e) => Number(e.getAttribute('data-mid')!.slice(1)) || 0)) > n, newest + RATE * 2, { timeout: 10_000 })
    await page.waitForTimeout(3000)
    const back = await measure()
    await ctx.close()

    const report = JSON.stringify({ start, drawn, hidden, back })
    // ~75 new messages in each phase: before the fix, the hidden phase alone added thousands of elements and tens of MB.
    expect(drawn.elements - start.elements, report).toBeLessThan(150)
    expect(drawn.heapMB - start.heapMB, report).toBeLessThan(8)
    expect(hidden.elements - drawn.elements, report).toBeLessThan(150)
    expect(hidden.heapMB - drawn.heapMB, report).toBeLessThan(8)
    expect(back.elements - start.elements, report).toBeLessThan(200)
    expect(back.heapMB - start.heapMB, report).toBeLessThan(12)
  }, 180_000)
})
