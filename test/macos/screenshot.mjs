#!/usr/bin/env node
// A phone-sized screenshot of a page in headless Chrome, driven over the DevTools protocol (no dependency): the page is
// waited for until its text settles, since the app keeps a live connection open and Chrome's own --screenshot never
// sees it "loaded".
//
//   node test/macos/screenshot.mjs <chrome> <url> <out.png> [<out.txt>]     exit 1 when nothing could be captured
//
// The text of the page goes to <out.txt> (what the check reads). Needs Node 22+ (WebSocket built in).
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const [chrome, url, png, txt] = process.argv.slice(2)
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
setTimeout(() => done(1, 'gave up after 90 s'), 90_000).unref()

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
// Until the text has stayed the same for 3 s (the app's first screen drawn), at most 40 s.
let last = ''
let stable = 0
for (let i = 0; i < 80 && stable < 6; i++) {
  await sleep(500)
  const t = await text()
  stable = t && t === last ? stable + 1 : 0
  last = t
}
const shot = await send('Page.captureScreenshot', { format: 'png' })
if (!shot.result?.data) done(1, 'no picture from Chrome')
fs.writeFileSync(png, Buffer.from(shot.result.data, 'base64'))
if (txt) fs.writeFileSync(txt, last)
console.log(`screenshot: ${png} (${fs.statSync(png).size} bytes), ${last.length} characters of text`)
done(0)
