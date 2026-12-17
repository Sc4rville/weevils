// weevils capture: a phone-sized picture or clip of this machine's weevils, signed in with a short-lived capture
// token (never the access code). Started by `weevils capture` (server/weevils-cli), which passes the token in the
// environment. Needs playwright-core and a Chromium it can launch; says plainly what is missing otherwise.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

const [out, ...args] = process.argv.slice(2)
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt }
const flag = (name) => args.includes(`--${name}`)
const token = process.env.WEEVILS_CAPTURE_TOKEN
const base = process.env.WEEVILS_CAPTURE_BASE || 'http://127.0.0.1:4179'
const prepare = out === '--prepare'
if (!out || (!token && !prepare)) { console.error('usage: weevils capture <out.png|out.mp4> [--open "#s=<session id>"] [--theme <name>] [--lang fr|en] [--seconds N] [--size 390x844] [--frame] [--wait ms]'); process.exit(2) }

/** weevils' own copy, installed here the first time a capture needs it (no root, no global install). */
const OWN = path.join(os.homedir(), '.local', 'share', 'weevils', 'capture')
function loadPlaywright() {
  const roots = [OWN, process.cwd(), path.dirname(new URL(import.meta.url).pathname), process.env.WEEVILS_PLAYWRIGHT_DIR].filter(Boolean)
  try { roots.push(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim()) } catch { /* no npm */ }
  for (const r of roots) {
    try { return createRequire(path.join(r, 'x.js'))('playwright-core') } catch { /* next */ }
    try { return createRequire(path.join(r, 'playwright-core', 'x.js'))('playwright-core') } catch { /* next */ }
  }
  return null
}
/** The newest Chromium playwright already downloaded, when its own default does not match. */
function chromiumPath() {
  const cache = path.join(os.homedir(), '.cache', 'ms-playwright')
  const dirs = fs.existsSync(cache) ? fs.readdirSync(cache).filter((d) => /^chromium(_headless_shell)?-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1])) : []
  for (const d of dirs) for (const rel of ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux/chrome', 'chrome-headless-shell-mac-arm64/chrome-headless-shell', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium']) {
    const p = path.join(cache, d, rel)
    if (fs.existsSync(p)) return p
  }
  return undefined
}

/** Downloads playwright's own headless Chromium and video encoder (in its cache, beside any other version). */
function installBrowser() {
  spawnSync(process.execPath, [path.join(OWN, 'node_modules', 'playwright-core', 'cli.js'), 'install', 'chromium-headless-shell', 'ffmpeg'], { stdio: ['ignore', 'ignore', prepare ? 'ignore' : 'inherit'] })
}
const say = (msg) => { console.error(`weevils capture: ${msg}`); process.exit(3) }

let pw = loadPlaywright()
if (!pw) {
  if (!prepare) console.error('weevils capture: getting a phone browser once, in weevils\' own folder (about a minute)…')
  fs.mkdirSync(OWN, { recursive: true })
  spawnSync('npm', ['install', '--silent', '--no-audit', '--no-fund', '--prefix', OWN, 'playwright-core'], { stdio: ['ignore', 'ignore', prepare ? 'ignore' : 'inherit'] })
  pw = loadPlaywright()
  if (pw) installBrowser()
}
if (!pw) say('no browser to take the picture with, and it could not be downloaded (no npm or no network); ask a session to install playwright-core.')

/** A headless Chromium that starts: playwright's default, else the newest one already downloaded, else one fetched
 *  now; on Linux, the system libraries it lacks are added when sudo needs no password. Null when none starts. */
async function launch() {
  const tries = [() => pw.chromium.launch(), () => pw.chromium.launch({ executablePath: chromiumPath() })]
  for (const t of tries) { try { return await t() } catch { /* next */ } }
  if (fs.existsSync(path.join(OWN, 'node_modules', 'playwright-core'))) installBrowser()
  for (const t of tries) { try { return await t() } catch { /* next */ } }
  if (process.platform === 'linux' && spawnSync('sudo', ['-n', 'true']).status === 0) {
    const cli = path.join(OWN, 'node_modules', 'playwright-core', 'cli.js')
    if (fs.existsSync(cli)) spawnSync('sudo', ['-n', process.execPath, cli, 'install-deps', 'chromium-headless-shell'], { stdio: 'ignore' })
    for (const t of tries) { try { return await t() } catch { /* next */ } }
  }
  return null
}

if (prepare) {
  const b = await launch()
  if (!b) say('the phone browser does not start on this machine (missing system libraries); ask a session to run « npx playwright-core install-deps chromium-headless-shell ».')
  await b.close()
  process.exit(0)
}
const [w, h] = (opt('size', '390x844')).split('x').map(Number)
const seconds = Number(opt('seconds', '0'))
const video = /\.(mp4|webm)$/i.test(out)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-capture-'))
const browser = await launch()
if (!browser) say('the phone browser does not start on this machine (missing system libraries); ask a session to run « npx playwright-core install-deps chromium-headless-shell ».')
const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: video ? 2 : 3, isMobile: true, hasTouch: true, ...(video ? { recordVideo: { dir: tmp, size: { width: w, height: h } } } : {}) })
const u = new URL(base)
await ctx.addCookies([{ name: 'wv', value: token, domain: u.hostname, path: '/', httpOnly: true, sameSite: 'Lax' }])
const theme = opt('theme')
const lang = opt('lang')
if (lang) await ctx.addInitScript((l) => { try { localStorage.setItem('weevils-language', l) } catch {} }, lang)
if (theme) await ctx.addInitScript((t) => { try { localStorage.setItem('wv-theme', t) } catch {} ; document.addEventListener('DOMContentLoaded', () => { document.documentElement.dataset.theme = t }) }, theme)
const page = await ctx.newPage()
const first = await page.goto(base + '/')
// A machine that serves no app (a secondary one, a build missing) answers in JSON: say so instead of a blank picture.
if (first && /json/.test(first.headers()['content-type'] || '')) {
  const why = await first.json().then((d) => d.error).catch(() => '')
  await browser.close(); fs.rmSync(tmp, { recursive: true, force: true })
  say(`this machine does not show the app${why ? ` (${why})` : ''}; take the picture from the main machine.`)
}
const where = opt('open')
if (where) { await page.waitForTimeout(1500); await page.goto(base + '/' + (where.startsWith('#') ? where : `#${where}`)); await page.reload() }
await page.waitForTimeout(Number(opt('wait', '4000')))
if (theme) await page.evaluate((t) => { document.documentElement.dataset.theme = t }, theme)
if (video) await page.waitForTimeout(Math.max(1, seconds || 5) * 1000)
const shot = video ? null : await page.screenshot()
const rec = video ? page.video() : null
await ctx.close(); await browser.close()
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true })
if (rec) {
  const webm = await rec.path()
  if (/\.mp4$/i.test(out) && spawnSync('ffmpeg', ['-version']).status === 0) spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', webm, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' })
  else fs.copyFileSync(webm, out.replace(/\.mp4$/i, '.webm'))
} else if (flag('frame')) {
  const b2 = await launch()
  const p2 = await b2.newPage({ deviceScaleFactor: 2 })
  await p2.setContent(`<body style="margin:0;background:#e9e6df;padding:20px;display:inline-block"><div style="padding:14px;background:#111;border-radius:58px;display:inline-block"><img src="data:image/png;base64,${shot.toString('base64')}" style="width:${w}px;height:${h}px;border-radius:44px;display:block"></div></body>`)
  await p2.locator('body > div').screenshot({ path: out })
  await b2.close()
} else fs.writeFileSync(out, shot)
fs.rmSync(tmp, { recursive: true, force: true })
console.log(out)
