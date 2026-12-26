import fs from 'node:fs'
import { homedir } from 'node:os'
import { chromium, devices } from 'playwright'
import { setTimeout as wait } from 'node:timers/promises'

export const root = homedir() + '/journey'
export const out = root + '/evidence'
const origin = 'http://127.0.0.1:4179'
export function disposable() {
  const linux = homedir() === '/home/ubuntu' && fs.existsSync('/.dockerenv')
  const mac = process.platform === 'darwin' && process.env.RUNNER_ENVIRONMENT === 'github-hosted' &&
    process.env.GITHUB_EVENT_NAME === 'workflow_dispatch' && process.env.GITHUB_REF === 'refs/heads/next'
  if (!linux && !mac) throw Error()
}
export async function openApp(browser, mobile) {
  disposable()
  const context = await browser.newContext({
    ...(mobile ? { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } } : { viewport: { width: 1440, height: 900 } }),
    deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', colorScheme: 'light',
    reducedMotion: 'reduce', acceptDownloads: false, serviceWorkers: 'block'
  })
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    return url.origin === origin ? route.continue() : route.abort()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(7500)
  const login = fs.readFileSync(homedir() + '/.journey-install', 'utf8').match(/#k=[\w-]+/)[0]
  await page.goto(origin + '/' + login)
  await page.waitForFunction(() => !location.hash.includes('k=') && document.querySelector('.connections, .nx-panes, form.composer'), null, { timeout: 30000 })
  await page.evaluate(() => document.fonts.ready)
  return page
}
export async function capture(page, file) {
  await wait(650)
  if (new URL(page.url()).origin !== origin || page.url().includes('#k=')) throw Error()
  const unsafe = await page.evaluate(() =>
    /#k=|sk-ant-|sk-proj-|eyJ[A-Za-z0-9_-]{20,}|\S+@\S+\.\w+|\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/.test(document.body.innerText))
  if (unsafe) throw Error()
  return page.screenshot({
    path: file, fullPage: true, animations: 'disabled', caret: 'hide',
    mask: [page.locator('input[type=password], .connection-step, img[src*="qr"], .key-value, .setup-qr')]
  })
}
export async function screens() {
  disposable()
  fs.mkdirSync(out, { recursive: true, mode: 0o700 })
  const browser = await chromium.launch()
  const pages = {}
  const checks = {}
  function note(id, state) {
    checks[id] = state
    fs.writeFileSync(out + '/checks.json', JSON.stringify(checks))
  }
  async function shot(key, action = async () => {}) {
    for (const [view, page] of Object.entries(pages)) {
      const id = view + '-' + key
      let state = 'ok'
      try { await action(page) } catch { state = 'failed' }
      try { await capture(page, out + '/' + id + '.png') } catch { state = 'blocked' }
      note(id, state)
    }
  }
  try {
    for (const view of ['phone', 'desktop']) pages[view] = await openApp(browser, view === 'phone')
  } catch (e) { await browser.close(); throw e }
  const main = pages.phone
  return {
    cookie: async () => (await main.context().cookies(origin)).map(c => c.name + '=' + c.value).join('; '),
    async connected(tool) {
      // The desktop is a second device. Its Connections list normally refreshes once per minute.
      await pages.desktop.reload()
      await shot(tool, async page => {
        await page.locator('[aria-label^="' + (tool === 'codex' ? 'Codex' : 'Claude') + ', Connected"]').waitFor({timeout:15000})
      })
    },
    shot, note, close: () => browser.close(),
    async connect(tool) {
      await main.getByText(tool === 'codex' ? 'Connect Codex' : 'Connect Claude', { exact: true }).first().click()
    },
    async enter() {
      await shot('thread', async page => {
        if (await page.locator('.connections').count()) {
          await page.getByText('Continue', { exact: true }).first().click()
        }
        await page.locator('form.composer').first().waitFor()
      })
    },
    async send(text, key) {
      const field = main.locator('form.composer textarea:visible').first()
      await field.fill(text)
      await shot(key)
      const posted = main.waitForResponse(r => r.url() === origin + '/api/main' && r.request().method() === 'POST', { timeout: 30000 })
      await main.locator('form.composer button.send[type=submit]:visible').first().click()
      if (!(await posted).ok()) throw Error()
    },
    async finish(worker) {
      await shot('feed', async page => {
        await page.locator('.fyt-word').filter({ hasText: /For you/i }).first().click()
        const card = page.locator('[data-fy="s:' + worker + '"]').first()
        await card.waitFor()
        await card.scrollIntoViewIfNeeded()
        if (!await card.isVisible() || !(await card.innerText()).trim()) throw Error()
        // The visible card may be an independent generated summary.
        const text = await card.innerText()
        const label = fs.readFileSync(homedir()+'/projects/orchard/label.txt','utf8')
        const [,batch,order] = /^(Plum-b[a-f0-9]+) \(order (\d+)\)/.exec(label)
        const fields = [batch,order,'defaced'].map(word => text.includes(word))
        fs.writeFileSync(out+'/'+(page === main ? 'phone' : 'desktop')+'-fields.json', JSON.stringify(fields))
      })
      await shot('sidebar', async page => {
        if (!await page.locator('.nx-side').isVisible()) await page.locator('.nx-menu').click()
        await page.locator('.nx-side').waitFor()
      })
      await shot('settings', async page => {
        const button = page.locator('.settings-fold')
        if (await button.getAttribute('aria-expanded') !== 'true') await button.click()
        await page.locator('.settings-fold[aria-expanded=true]').waitFor()
        await page.locator('.settings-band').scrollIntoViewIfNeeded()
      })
      await shot('session', async page => {
        await page.goto(origin + '/#s=' + encodeURIComponent(worker))
        await page.reload()
        await page.getByText(/Plum-b[a-f0-9]{7}/).first().waitFor()
      })
    }
  }
}
