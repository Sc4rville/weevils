import { consentAudit, observeConsent } from './trust.mjs'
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
export async function openApp(browser, mobile, bare = false, audit = false) {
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
  if (audit) await context.addInitScript(observeConsent)
  const page = await context.newPage()
  page.setDefaultTimeout(7500)
  if (bare) {
    await page.goto(origin + '/')
    return page
  }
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
    for (const view of ['phone','desktop']) {
      let bare
      try {
        bare = await openApp(browser,view==='phone',true)
        await bare.getByPlaceholder('Access code').waitFor()
        await capture(bare,out+'/'+view+'-access.png')
      } catch { /* No capture means no verdict. */ }
      finally { await bare?.context().close() }
    }
    for (const view of ['phone', 'desktop']) pages[view] = await openApp(browser, view === 'phone', false, true)
  } catch (e) { await browser.close(); throw e }
  const trust = consentAudit(pages,out,capture)
  const main = pages.phone
  const routes = {}
  function record(key, taps, complete = true) {
    routes[key] = {taps, complete}
    fs.writeFileSync(out+'/routes.json', JSON.stringify(routes))
  }
  return {
    cookie: async () => (await main.context().cookies(origin)).map(c => c.name + '=' + c.value).join('; '),
    async connected(tool) {
      // The desktop is a second device. Its Connections list normally refreshes once per minute.
      await pages.desktop.reload()
      await shot(tool, async page => {
        await page.locator('[aria-label^="' + (tool === 'codex' ? 'Codex' : 'Claude') + ', Connected"]').waitFor({timeout:15000})
      })
    },
    trust, shot, note, close: () => browser.close(),
    async connect(tool) {
      await main.getByText(tool === 'codex' ? 'Connect Codex' : 'Connect Claude', { exact: true }).first().click()
      record('connect-'+tool,['Connect '+(tool==='codex'?'Codex':'Claude')])
    },
    async enter() {
      await shot('thread', async page => {
        if (await page.locator('.connections').count()) {
          await page.getByText('Continue', { exact: true }).first().click()
        }
        await page.locator('form.composer').first().waitFor()
      })
    },
    async send(text, key, answer) {
      const field = main.locator('form.composer textarea:visible').first()
      await field.click()
      await field.fill(text)
      await shot(key)
      // Start on the actual tap. Sample at layout time, independently of
      // screenshots, network polling or the delay before the POST resolves.
      if (answer) await main.evaluate(expected => {
        document.addEventListener('click', () => {
          const start = performance.now()
          window.replyMs = null
          function check() {
            for (const message of document.querySelectorAll('.agent-said')) {
              const box = message.getBoundingClientRect()
              if (box.width && box.bottom > 0 && box.top < innerHeight &&
                message.innerText.replace(/[,\s]/g,'').includes(expected)) {
                window.replyMs = Math.round(performance.now()-start)
                return
              }
            }
            if (performance.now()-start < 155000) requestAnimationFrame(check)
          }
          requestAnimationFrame(check)
        }, {capture:true,once:true})
      },answer)
      const posted = main.waitForResponse(r => r.url() === origin + '/api/main' && r.request().method() === 'POST', { timeout: 30000 })
      await main.locator('form.composer button.send[type=submit]:visible').first().click()
      if (!(await posted).ok()) throw Error()
      if (key === 'question') record('send',['Composer','Send'])
    },
    async latency() {
      await main.waitForFunction(() => window.replyMs > 0, null, {timeout:5000})
      return main.evaluate(() => window.replyMs)
    },
    async finish(worker) {
      await shot('feed', async page => {
        await page.locator('.fyt-word').filter({ hasText: /For you/i }).first().click()
        const card = page.locator('[data-fy="s:' + worker + '"]').first()
        await card.waitFor()
        await card.scrollIntoViewIfNeeded()
        if (!await card.isVisible() || !(await card.innerText()).trim()) throw Error()
        if (page === main) record('result',['For you'])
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
      await measurePaths(browser,record)
    }
  }
}

export async function measurePaths(browser,record) {
  // Count independent paths from the phone's thread. No deep links, no
  // inherited menu state, no settings on the owner's actual device.
  for (const key of ['session','theme']) {
    const taps = []
    const tap = async (label, target) => {
      await target.first().click()
      taps.push(label)
    }
    let page
    try {
      page = await openApp(browser,true)
      await tap('Menu',page.locator('.nx-menu'))
      if (key === 'theme') {
        await tap('Settings',page.locator('.settings-fold'))
        await tap('Theme',page.getByText(/^theme$/i))
        await capture(page,out+'/phone-themes.png')
        const before = await page.locator('html').getAttribute('data-theme')
        const original = page.locator('.theme-pick button').filter({hasText:'✓'}).first()
        const previous = await original.count() ? (await original.innerText()).replace('✓','').trim() : ''
        const target = before === 'dark' ? 'Light' : 'Dark'
        await tap(target,page.locator('.theme-pick').getByText(new RegExp('^'+target+'$', 'i')))
        await page.waitForFunction(old => document.documentElement.dataset.theme !== old && !!document.documentElement.dataset.theme, before)
        // Restoration is outside the measured path.
        if (previous) await page.locator('.theme-pick').getByText(previous,{exact:true}).first().click({timeout:2000}).catch(()=>{})
      } else {
        const group = page.locator('.nx-project').filter({hasText:/orchard/i}).first()
        const head = group.locator('button.nx-project-head')
        if (await head.getAttribute('aria-expanded') === 'false') await tap('Project',head)
        const session = group.locator('button.nx-sub:not(.nx-more)')
        if (!await session.first().isVisible() && await group.locator('button.nx-more').isVisible())
          await tap('Done',group.locator('button.nx-more'))
        await tap('Session',session)
        await page.getByText(/Plum-b[a-f0-9]{7}/).first().waitFor()
      }
      record(key,taps)
    } catch { record(key,taps,false) }
    finally { await page?.context().close() }
  }
}
