// The onboarding (docs/onboarding.md) on a blank weevils, end to end, in real browsers: a computer opens the login
// link, weevboss's thread runs the steps, a phone signs in by the same link, and each tap is a real tap on the living
// link or the chip. Driven by test/docker/onboarding.sh (it resets the container and seeds what each case needs).
//
//   node test/docker/onboarding.mjs <case> <base url> <shots dir>      cases: signed-out, proven, phone-first
//
// The login link's code comes on stdin (never on the command line). Prints PASS / FAIL lines; exits 1 on a FAIL.
// What a headless browser cannot do: a real push subscription (the phone's « turn on notifications » is the very call
// the app makes once the browser subscribed: POST /api/push/subscribe, then /api/setup/done).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const [kase, base, shots] = process.argv.slice(2)
const secret = fs.readFileSync(0, 'utf8').trim()
if (!kase || !base || !shots || !secret) {
  console.error('usage: node test/docker/onboarding.mjs <case> <base url> <shots dir>  (the access code on stdin)')
  process.exit(2)
}
fs.mkdirSync(shots, { recursive: true })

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

let failed = 0
const ok = (what) => console.log(`  PASS ${what}`)
const ko = (what, more = '') => (failed++, console.log(`  FAIL ${what}${more ? `\n       ${more}` : ''}`))
const check = (cond, what, more) => (cond ? ok(what) : ko(what, typeof more === 'function' ? more() : more))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const pw = loadPlaywright()
let browser
try {
  browser = await pw.chromium.launch()
} catch {
  browser = await pw.chromium.launch({ executablePath: chromiumPath() })
}

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
async function device(kind) {
  const ctx = await browser.newContext(
    kind === 'phone'
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPHONE, locale: 'en-US' }
      : { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1, locale: 'en-US' },
  )
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('weevils-language', 'en')
    } catch {}
  })
  const page = await ctx.newPage()
  // The login link, as a person opens it (the phone: as if it scanned the code).
  await page.goto(`${base}/#k=${secret}`, { waitUntil: 'domcontentloaded' })
  return page
}

/** weevboss's thread as the server holds it (what the app shows), from a signed-in page. */
const thread = async (page) => {
  const r = await page.evaluate(async () => (await fetch('/api/snapshot', { credentials: 'same-origin' })).json())
  return (r.main ?? []).map((m) => m.text ?? '')
}
async function until(page, pred, what, ms = 45_000) {
  const end = Date.now() + ms
  let t = []
  while (Date.now() < end) {
    t = await thread(page).catch(() => [])
    if (pred(t)) return t
    await sleep(700)
  }
  ko(what, `thread now: ${t.slice(-3).map((x) => x.slice(0, 160).replace(/\n/g, ' ⏎ ')).join(' | ')}`)
  return null
}
const shot = async (page, name) => {
  await sleep(900)
  await page.screenshot({ path: path.join(shots, `${kase}-${name}.png`) })
}
/** A tap on a living link of weevboss's thread, by its action (the last one shown). */
async function tap(page, action) {
  const link = page.locator(`a[href="/#do=${action}"]`).last()
  await link.waitFor({ state: 'visible', timeout: 20_000 })
  await link.scrollIntoViewIfNeeded()
  await link.click()
}
/** The phone turning notifications on: what the app sends once the browser subscribed (headless cannot subscribe). */
async function pushOn(phone) {
  const r = await phone.evaluate(async () => {
    const b = (n) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    const sub = await fetch('/api/push/subscribe', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: `https://push.example.invalid/${b(12)}`, keys: { p256dh: b(65), auth: b(16) } }) })
    const done = await fetch('/api/setup/done', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ brick: 'push' }) })
    return [sub.status, done.status]
  })
  check(r[0] === 200 && r[1] === 200, 'the phone’s notifications on (subscribe, then done)', `statuses ${r}`)
}
const has = (t, re) => t.some((x) => re.test(x))
const idx = (t, re) => t.findIndex((x) => re.test(x))
const ONBOARDING_LINE = /Step \d of \d|quick step|You’re set|That’s it\.|weevils is on your phone|your conversations\.\*\*|To keep them on your GitHub|Your agents work on their own/

async function quiet(page, seconds, what) {
  const before = await thread(page)
  await sleep(seconds * 1000)
  const after = await thread(page)
  const extra = after.slice(before.length)
  check(!extra.some((x) => ONBOARDING_LINE.test(x)), what, () => extra.map((x) => x.slice(0, 120)).join(' | '))
}

try {
  if (kase === 'signed-out') {
    // Claude not signed in, conversations here, the address local only: every tap, every skip.
    const pc = await device('pc')
    let t = await until(pc, (t) => has(t, /Welcome to weevils/) && has(t, /Step 1 of 3: connect Claude/), 'the hello: 3 quick steps, step 1 Claude’s sign-in')
    if (t) {
      ok('the hello: 3 quick steps, step 1 Claude’s sign-in')
      check(has(t, /\*\*3 quick steps\*\*/), 'the welcome says how many steps')
      check(has(t, /claude\.(ai|com)\/oauth\/authorize/), 'Claude’s real sign-in link is in step 1')
      check(has(t, /\[skip\]\(\/#do=skip\.claude\)/) && has(t, /\[ChatGPT instead\]/) && has(t, /\[get a Claude plan\]/), 'step 1 has ChatGPT, a plan and skip on their own line')
      check(!has(t, /already connected|is connected/i), 'never « connected » while signed out')
    }
    await shot(pc, '1-hello')
    await tap(pc, 'skip.claude')
    t = await until(pc, (t) => has(t, /Step 2 of 3: your phone\.\*\* Scan this code/), 'skip: the phone’s step comes at once')
    if (t) ok('skip: the phone’s step comes at once')
    await pc.locator('.setup-qr img').last().waitFor({ state: 'visible', timeout: 15_000 }).then(() => ok('the phone’s QR code shows under the step'), () => ko('no QR code under the phone’s step'))
    // The container answers on its network (home Wi-Fi's case): no https, so no notifications to ask for below.
    check(t && !has(t, /only works on this machine/), 'an address the phone can reach: no warning')
    await shot(pc, '2-phone')
    // The phone signs in by the same link: the computer's thread says so, then the conversations (no https: no push).
    const phone = await device('phone')
    t = await until(pc, (t) => has(t, /weevils is on your phone\*\* ✓/) && has(t, /Step 3 of 3: your conversations/), 'the phone signed in: said, then the conversations step')
    if (t) {
      ok('the phone signed in: said, then the conversations step')
      check(has(t, /\(\*\*3\*\* here\)/), 'the step counts the 3 conversations of this machine')
      check(has(t, /\[since [A-Z][a-z]+( \d{4})?\]\(\/#do=convs\.since\) \(2\)/), '« since <month> » brings the 2 recent ones')
    }
    await shot(pc, '3-convs')
    await shot(phone, '3-convs-phone')
    // Nothing kept before the yes: pick, tick one, Sync.
    await tap(pc, 'convs.pick')
    const row = pc.locator('.sync-pick .sync-row').first()
    await row.waitFor({ state: 'visible', timeout: 15_000 }).then(() => ok('pick: the list of conversations comes under the message'), () => ko('pick: no list'))
    await shot(pc, '4-pick')
    await row.click()
    await pc.locator('.sync-pick .sync-go button').click()
    t = await until(pc, (t) => has(t, /Got it: I’ll sync this conversation/) && has(t, /To keep them on your GitHub/), 'the one picked is kept; GitHub comes next, with skip')
    if (t) ok('the one picked is kept; GitHub comes next, with skip')
    await shot(pc, '5-github')
    await tap(pc, 'skip.github')
    t = await until(pc, (t) => has(t, /\*\*That’s it\.\*\* Your agents need Claude to work/), 'GitHub skipped, Claude skipped: the end says Claude is the one thing left')
    if (t) ok('GitHub skipped, Claude skipped: the end says Claude is the one thing left')
    await shot(pc, '6-end')
    await quiet(pc, 20, 'over: nothing more comes by itself (20 s, four watches)')
    await shot(phone, '6-end-phone')
  } else if (kase === 'proven') {
    // Claude Code signed in (a real login), an https address, no conversation: Claude proven by a real first turn.
    const pc = await device('pc')
    let t = await until(pc, (t) => has(t, /Step 1 of 2: Claude\*\* ✓ already connected, it just answered me\./) && has(t, /Step 2 of 2: your phone\.\*\* Scan this code/), 'Claude answered a real first turn: ✓ already connected, then the phone', 90_000)
    if (t) {
      ok('Claude answered a real first turn: ✓ already connected, then the phone')
      check(!has(t, /only works on this machine/), 'an https address: no warning on the phone’s step')
      check(!has(t, /your conversations\.\*\*/), 'no conversation here: no such step')
    }
    await shot(pc, '1-hello')
    const phone = await device('phone')
    t = await until(pc, (t) => has(t, /weevils is on your phone\*\* ✓ Now turn on notifications there, one tap: \[\[setup:push\]\]/), 'the phone signed in: said, with its notifications’ tap in the same step')
    if (t) {
      ok('the phone signed in: said, with its notifications’ tap in the same step')
      check(!has(t, /You’re set/), 'the step waits for notifications (or skip) before the end')
    }
    await shot(phone, '2-phone-in')
    await pushOn(phone)
    t = await until(pc, (t) => has(t, /You’re set\*\* ✓ What should your agents do first\?/), 'notifications on: the end, with its example')
    if (t) {
      ok('notifications on: the end, with its example')
      check(has(t, /\[make me a small notes app\]\(\/#do=try\.notes\)/), 'no project, no conversation: the example is a small app')
      check(idx(t, /Notifications are on/) < idx(t, /You’re set/), 'said in order: notifications, then the end')
    }
    await shot(pc, '3-end')
    await shot(phone, '3-end-phone')
    await quiet(pc, 20, 'over: nothing more comes by itself (20 s)')
  } else if (kase === 'phone-first') {
    // Opened on a phone first (an iPhone in Safari), Claude signed in, conversations here; their first real request
    // ends the onboarding wherever it stands.
    const phone = await device('phone')
    let t = await until(phone, (t) => has(t, /Step 2 of 3: notifications\.\*\* On an iPhone they come from the app on your Home Screen/) || has(t, /Step 2 of 3: notifications/), 'opened on an iPhone: step 2 is notifications, the Home Screen first', 90_000)
    if (t) {
      ok('opened on an iPhone: step 2 is notifications, the Home Screen first')
      check(has(t, /Step 1 of 3: Claude\*\* ✓ already connected/), 'step 1: Claude ✓ already connected')
      check(!has(t, /\[\[setup:phone\]\]/), 'no QR code to scan on the phone itself')
    }
    await shot(phone, '1-hello')
    // A real request, typed and sent as the person would.
    const box = phone.locator('textarea').first()
    await box.waitFor({ state: 'visible', timeout: 15_000 })
    await box.fill('In one word: what is 2 + 2?')
    // On a phone, Enter is a new line: the send button sends.
    await phone.locator('button.send').last().click()
    t = await until(phone, (t) => has(t, /In one word: what is 2 \+ 2\?/), 'the request is in the thread')
    // weevboss's real answer comes from its model; the onboarding ended with the request itself.
    t = await until(phone, (t) => { const i = idx(t, /In one word: what is 2 \+ 2\?/); return i >= 0 && t.slice(i + 1).some((x) => /four|4/i.test(x)) }, 'weevboss answers the request', 150_000)
    if (t) ok('weevboss answers the request')
    await shot(phone, '2-request')
    await pushOn(phone)
    await sleep(8000)
    t = await thread(phone)
    const after = t.slice(idx(t, /In one word: what is 2 \+ 2\?/) + 1)
    check(!after.some((x) => /Step 3 of 3|You’re set|your conversations\.\*\*/.test(x)), 'after their first request: no step and no end come any more', () => after.map((x) => x.slice(0, 100)).join(' | '))
    await quiet(phone, 15, 'over: nothing more comes by itself (15 s)')
    await shot(phone, '3-after')
  } else {
    console.error(`unknown case: ${kase}`)
    process.exit(2)
  }
} catch (e) {
  ko(`${kase}: ${e?.message ?? e}`)
} finally {
  await browser.close()
}
process.exit(failed ? 1 : 0)
