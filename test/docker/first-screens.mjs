// The first screens of a blank weevils, as a newcomer sees them: a computer opens the app (that is what starts the
// welcome), then the same thread is captured at a phone's size. Used for before/after pictures of the onboarding
// (test/docker/onboarding.sh drives the real flow; this only looks).
//
//   node test/docker/first-screens.mjs <base url> <out dir> [seconds]     the access code on stdin
//
// Writes <out dir>/first-phone.png, first-pc.png and first-thread.txt (weevboss's thread as the server holds it).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const [base, out, secs = '40'] = process.argv.slice(2)
const secret = fs.readFileSync(0, 'utf8').trim()
if (!base || !out || !secret) {
  console.error('usage: node test/docker/first-screens.mjs <base url> <out dir> [seconds]  (the access code on stdin)')
  process.exit(2)
}
fs.mkdirSync(out, { recursive: true })

function loadPlaywright() {
  for (const r of [path.join(os.homedir(), '.local', 'share', 'weevils', 'capture'), process.cwd(), process.env.WEEVILS_PLAYWRIGHT_DIR].filter(Boolean)) {
    try {
      return createRequire(path.join(r, 'x.js'))('playwright-core')
    } catch {
      /* next */
    }
  }
  throw new Error('playwright-core not found (weevils capture installs it once)')
}
function chromiumPath() {
  const cache = path.join(os.homedir(), '.cache', 'ms-playwright')
  const dirs = fs.existsSync(cache) ? fs.readdirSync(cache).filter((d) => /^chromium(_headless_shell)?-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1])) : []
  for (const d of dirs)
    for (const rel of ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux/chrome']) {
      const p = path.join(cache, d, rel)
      if (fs.existsSync(p)) return p
    }
  return undefined
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const pw = loadPlaywright()
let browser
try {
  browser = await pw.chromium.launch()
} catch {
  browser = await pw.chromium.launch({ executablePath: chromiumPath() })
}
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
async function open(kind) {
  const ctx = await browser.newContext(
    kind === 'phone'
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: IPHONE, locale: 'en-US' }
      : { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1, locale: 'en-US' },
  )
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('weevils-language', 'en')
    } catch {}
  })
  const page = await ctx.newPage()
  await page.goto(`${base}/#k=${secret}`, { waitUntil: 'domcontentloaded' })
  return page
}
const thread = async (page) => {
  const r = await page.evaluate(async () => (await fetch('/api/snapshot', { credentials: 'same-origin' })).json())
  return (r.main ?? []).map((m) => `[${m.role}] ${m.text ?? ''}`)
}

const pc = await open('pc')
// The welcome and whatever follows it by itself, until nothing new comes for 8 s (or the time is up).
let last = -1
let still = 0
for (let i = 0; i < Number(secs); i++) {
  await sleep(1000)
  const n = (await thread(pc).catch(() => [])).length
  if (n > 0 && n === last) still++
  else still = 0
  last = n
  if (still >= 8) break
}
await pc.screenshot({ path: path.join(out, 'first-pc.png') })
const phone = await open('phone')
await sleep(6000)
await phone.screenshot({ path: path.join(out, 'first-phone.png') })
fs.writeFileSync(path.join(out, 'first-thread.txt'), (await thread(pc)).join('\n\n') + '\n')
console.log(`first screens in ${out}`)
await browser.close()
