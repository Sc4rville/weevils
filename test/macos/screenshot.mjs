#!/usr/bin/env node
// A phone-sized screenshot of a page in headless Chrome, driven over the DevTools protocol (no dependency): the page is
// waited for until its text settles, since the app keeps a live connection open and Chrome's own --screenshot never
// sees it "loaded".
//
//   node test/macos/screenshot.mjs <chrome> <url> <out.png> [<out.txt>]     exit 1 when nothing could be captured
//   … [<out.txt>] --click "<link text>" <then.png> <then.txt>                   then taps that link, and captures again
//   … --wait-past "<words>"     after the tap, waits for the screen to change or show these words (20 s at most: a
//                               slow Mac draws the interim « a few seconds… » line late), then while they are the
//                               last words on the screen (60 s at most), before the 3 s settle
//
// The text of the page goes to <out.txt> (what the check reads). Needs Node 22+ (WebSocket built in).
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const argv = process.argv.slice(2)
const wp = argv.indexOf('--wait-past')
const waitPast = wp >= 0 ? argv.splice(wp, 2)[1].toLowerCase() : ''
const ci = argv.indexOf('--click')
const [clickText, thenPng, thenTxt] = ci >= 0 ? argv.splice(ci, 4).slice(1) : []
const [chrome, url, png, txt] = argv
if (!chrome || !url || !png) {
  console.error('usage: screenshot.mjs <chrome> <url> <out.png> [<out.txt>]')
  process.exit(2)
}
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'wvshot-'))
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', `--user-data-dir=${profile}`, '--remote-debugging-port=0', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
let errText = ''
proc.stderr.on('data', (d) => (errText += d))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const done = (code, why) => {
  if (why) console.error(`screenshot: ${why}`)
  try { proc.kill('SIGKILL') } catch {}
  try { fs.rmSync(profile, { recursive: true, force: true }) } catch {}
  process.exit(code)
}
setTimeout(() => done(1, 'gave up after 180 s'), 180_000).unref()

// Chrome writes the port it took into the profile.
let port = ''
for (let i = 0; i < 100 && !port; i++) {
  try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim() } catch { await sleep(200) }
}
if (!port) done(1, `Chrome gave no DevTools port\n${errText.slice(-800)}`)
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
const page = targets.find((t) => t.type === 'page')
if (!page) done(1, 'no page in Chrome')

const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
let seq = 0
const waiting = new Map()
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data)
  if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id) }
}
const send = (method, params = {}) => new Promise((r) => { const id = ++seq; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
const text = async () => (await send('Runtime.evaluate', { expression: 'document.body ? document.body.innerText : ""', returnByValue: true })).result?.result?.value ?? ''

// An iPhone-sized screen: 402 × 874 points, at 3× like the phone (the picture is 1206 × 2622).
await send('Emulation.setDeviceMetricsOverride', { width: 402, height: 874, deviceScaleFactor: 3, mobile: true })
await send('Page.enable')
await send('Page.navigate', { url })
// Until the text has stayed the same for 3 s (the app's screen drawn), at most 40 s.
const settle = async () => {
  let last = ''
  let stable = 0
  for (let i = 0; i < 80 && stable < 6; i++) {
    await sleep(500)
    const t = await text()
    stable = t && t === last ? stable + 1 : 0
    last = t
  }
  return last
}
const capture = async (file, words, textFile) => {
  const shot = await send('Page.captureScreenshot', { format: 'png' })
  if (!shot.result?.data) done(1, 'no picture from Chrome')
  fs.writeFileSync(file, Buffer.from(shot.result.data, 'base64'))
  if (textFile) fs.writeFileSync(textFile, words)
  console.log(`screenshot: ${file} (${fs.statSync(file).size} bytes), ${words.length} characters of text`)
}
await capture(png, await settle(), txt)
if (clickText) {
  // The link a person taps: the innermost element whose own text is exactly that, tapped like a finger (a real press
  // and release at its middle: the app counts the person present from such a touch, never from a scripted click).
  const expr = `(() => { const want = ${JSON.stringify(clickText)}.trim().toLowerCase();
    const all = [...document.querySelectorAll('a, button, [role=link], [role=button], span, b, strong')].filter((e) => (e.innerText || '').trim().toLowerCase() === want);
    const el = all.at(-1); if (!el) return 'missing'; el.scrollIntoView({ block: 'center' }); const b = el.getBoundingClientRect();
    return JSON.stringify({ x: b.left + b.width / 2, y: b.top + b.height / 2, tag: el.tagName }) })()`
  const before = await text()
  const found = (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.result?.value
  let r = 'missing'
  if (found && found !== 'missing') {
    const { x, y, tag } = JSON.parse(found)
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1, pointerType: 'touch' })
    r = `tapped ${tag} at ${Math.round(x)},${Math.round(y)}`
  }
  console.log(`tap « ${clickText} »: ${r}`)
  if (r === 'missing') done(1, `no link « ${clickText} » on the screen`)
  if (waitPast) {
    // Two waits, each said in seconds (how long the interim line lasts is itself a finding: a slow connect). First the
    // tap's effect: a slow Mac shows the interim line seconds after the tap, and a screen still as it was is not
    // past it yet (20 s at most). Then while the line stays (60 s at most): a line that never leaves is a real finding,
    // the check after this fails on it.
    const t0 = Date.now()
    const has = (t) => t.toLowerCase().includes(waitPast)
    // Past it without the words: a screen that changed, then stayed the same 3 s (a fast Mac straight at the sign-in).
    let now = await text()
    let changedAt = Date.now()
    while (!has(now) && Date.now() - t0 < 20_000 && !(now !== before && Date.now() - changedAt >= 3000)) {
      await sleep(250)
      const t = await text()
      if (t !== now) changedAt = Date.now()
      now = t
    }
    const s1 = ((Date.now() - t0) / 1000).toFixed(1)
    console.log(has(now) ? `« ${waitPast} » on the screen after ${s1} s` : now !== before ? `the screen changed after ${s1} s, without « ${waitPast} »` : `the screen did not change in ${s1} s after the tap`)
    // The interim line stays in the conversation once answered: past it means something new under it, or it gone.
    const after = (t) => t.slice(t.toLowerCase().lastIndexOf(waitPast) + waitPast.length)
    const seen = has(now)
    const tail = seen ? after(now) : ''
    const t1 = Date.now()
    while (has(now) && after(now) === tail && Date.now() - t1 < 60_000) { await sleep(500); now = await text() }
    const s2 = Math.round((Date.now() - t1) / 1000)
    if (has(now) && after(now) === tail) console.log(`« ${waitPast} » still the last word on the screen after ${s2} s`)
    else if (seen) console.log(`past « ${waitPast} » ${s2} s later`)
  }
  await capture(thenPng, await settle(), thenTxt)
}
done(0)
