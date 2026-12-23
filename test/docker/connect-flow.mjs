// A blank weevils, end to end, the way a newcomer goes through its first minute (reported 2026-12-05: a fresh Mac
// greeted the person with « Claude ✓ already connected… ChatGPT too ✓ » and step counters). A computer opens the app
// (that starts the welcome), the phone-sized view is captured, then the person taps « Connect <engine> » in Connections
// and the result is captured again. Fails (exit 1) on any « connected » before the tap, a step counter, a « weevboss »
// name over its own replies, or relay/resume words in the first screens.
//
//   node test/docker/connect-flow.mjs <base url> <out dir> [claude|chatgpt|none]     the access code on stdin
//
// Writes <out dir>/before-tap-{phone,pc}.png, after-tap-{phone,pc}.png, thread.txt and report.json.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const [base, out, pick = 'claude'] = process.argv.slice(2)
const secret = fs.readFileSync(0, 'utf8').trim()
if (!base || !out || !secret) {
  console.error('usage: node test/docker/connect-flow.mjs <base url> <out dir> [claude|chatgpt|none]  (the access code on stdin)')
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
const snap = (page) => page.evaluate(async () => (await fetch('/api/snapshot', { credentials: 'same-origin' })).json())
const thread = async (page) => ((await snap(page)).main ?? []).map((m) => `[${m.role}] ${m.text ?? ''}`)
const problems = []
const check = (what, text, re) => {
  const m = re.exec(text)
  if (m) problems.push(`${what}: « ${m[0]} »`)
}

const pc = await open('pc')
await pc.getByText('Connect Claude', { exact: true }).first().waitFor({ timeout: 30_000 })
const before = (await thread(pc)).join('\n\n')
const s0 = await snap(pc)
check('connected before the tap', before, /already connected|is connected|connected ✓|too ✓|déjà connecté/i)
check('a step counter', before, /step \d+ of \d+|\d+ quick steps|étape \d+ sur \d+/i)
check('relay or resume words', before, /relay|relais|resume|reprendre|takes over|prend le relais/i)
if ((s0.engines ?? []).length) problems.push(`engines named before the tap: ${s0.engines.join(', ')}`)
if (s0.bossEngine) problems.push(`weevboss runs on ${s0.bossEngine} before the tap`)
await pc.screenshot({ path: path.join(out, 'before-tap-pc.png') })
const phone = await open('phone')
await sleep(6000)
const shown = await phone.evaluate(() => document.body.innerText)
check('the phone screen, before the tap', shown, /already connected|is connected|step \d+ of \d+/i)
const names = await phone.evaluate(() => [...document.querySelectorAll('.who')].map((w) => w.textContent?.trim()).filter(Boolean))
if (names.includes('weevboss')) problems.push('a « weevboss » name over its own reply')
await phone.screenshot({ path: path.join(out, 'before-tap-phone.png') })

let after = before
let s1 = s0
if (pick !== 'none') {
  const label = pick === 'chatgpt' ? 'Connect Codex' : 'Connect Claude'
  const link = phone.getByText(label, { exact: true }).first()
  await link.click({ timeout: 15_000 })
  await phone.waitForFunction(async id => {
    const row = (await (await fetch('/api/connections')).json()).find(r => r.id === id)
    return row && (row.status === 'connected' || row.status === 'broken' || ['device', 'oauth'].includes(row.step?.kind))
  }, pick === 'chatgpt' ? 'codex' : 'claude', { timeout: 90_000 })
  const state = await phone.evaluate(async id => {
    const row = (await (await fetch('/api/connections')).json()).find(r => r.id === id)
    return row?.status
  }, pick === 'chatgpt' ? 'codex' : 'claude')
  if (state !== 'connected' && state !== 'connecting') problems.push('sign-in did not reach provider approval')
  after = (await thread(pc)).join('\n\n')
  s1 = await snap(pc)
  await sleep(3000)
  await phone.screenshot({ path: path.join(out, 'after-tap-phone.png'), mask: [phone.locator('.connection-step')] })
  await pc.screenshot({ path: path.join(out, 'after-tap-pc.png'), mask: [pc.locator('.connection-step')] })
  check('a step counter after the tap', after, /step \d+ of \d+/i)
  check('relay or resume words after the tap', after, /relay|relais|takes over|prend le relais/i)
}
fs.writeFileSync(path.join(out, 'thread.txt'), after + '\n')
const report = { pick, problems, before: { engines: s0.engines ?? [], bossEngine: s0.bossEngine ?? null, ready: s0.setup?.ready ?? null }, after: { engines: s1.engines ?? [], bossEngine: s1.bossEngine ?? null, ready: s1.setup?.ready ?? null, connected: !!s1.setup?.[pick === 'chatgpt' ? 'codex' : 'claude'] } }
fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report, null, 2))
await browser.close()
process.exit(problems.length ? 1 : 0)
