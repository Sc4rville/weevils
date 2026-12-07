// Which version each install runs, as its relay's operator sees it (docs/stable-address.md): the report a weevils gives
// over its link, kept by the relay, and the page of installs that says which ones are stuck. A relay, a link and a
// stand-in for weevils' port, all on this machine.
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readReport, type InstallReport } from './link-proto.ts'
import { HandleStore, startLinkRelay } from './link-relay.ts'
import { hidden, installRows, installsHtml, OFFLINE_STUCK_MS, versionName } from './relay-installs.ts'
import { claimHandle, StableLink } from './stable-link.ts'

const DOMAIN = 'example.test'
const DAY = 86_400_000
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wv-installs-'))
const until = async (ok: () => boolean, ms = 5000) => {
  const end = Date.now() + ms
  while (!ok()) {
    if (Date.now() > end) throw new Error('timed out')
    await new Promise((r) => setTimeout(r, 20))
  }
}
const cleanup: (() => unknown)[] = []
afterEach(async () => {
  for (const f of cleanup.splice(0).reverse()) await f()
})

/** weevils' port: answers every request with what it got (so a report never comes from here). */
async function app() {
  const server = http.createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html>app ${req.url}`))
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  cleanup.push(() => new Promise((r) => (server.closeAllConnections(), server.close(() => r(undefined)))))
  return (server.address() as { port: number }).port
}
async function relay(dir = tmp()) {
  const page = path.join(dir, 'page')
  const r = startLinkRelay({ domain: DOMAIN, dataFile: path.join(dir, 'handles.json'), port: 0, log: () => undefined, page, hide: ['bench-*'] })
  const port = await r.ready
  cleanup.push(() => r.close())
  return { ...r, port, url: `http://127.0.0.1:${port}`, dir, page }
}
function get(port: number, host: string, p: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, headers: { host, 'x-forwarded-for': '203.0.113.7', ...headers } }, (res) => {
      let body = ''
      res.on('data', (c) => (body += c))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }))
    })
    req.on('error', reject)
    req.end()
  })
}
const REPORT: InstallReport = { version: 'v0.4.0', channel: 'stable', mode: 'auto', state: 'ok', updatedAt: 1796500000000, checkedAt: 1796600000000 }

describe('the version report', () => {
  it('is read field by field; an older weevils answering with its app is no report', () => {
    expect(readReport(JSON.stringify(REPORT))).toEqual(REPORT)
    expect(readReport(JSON.stringify({ ...REPORT, state: 'stuck', why: 'busy', since: 1796000000000 }))).toMatchObject({ state: 'stuck', why: 'busy' })
    expect(readReport('<!doctype html><div id=root>')).toBeNull()
    expect(readReport(JSON.stringify({ ...REPORT, version: 'main; rm -rf' }))).toBeNull()
    expect(readReport(JSON.stringify({ ...REPORT, why: 'A sentence with spaces' }))).toEqual(REPORT)
    expect(readReport(JSON.stringify({ ...REPORT, name: 'Alex', email: 'a@b.c' }))).toEqual(REPORT)
  })
})

describe('the page of installs', () => {
  const now = 1796600000000
  it('puts what needs a look first: offline for days, stuck, or a weevils too old to report', () => {
    const rows = installRows([
      ['fine', { created: now - 9 * DAY, seen: now - DAY, report: { ...REPORT, at: now } }],
      ['asleep', { created: now - 9 * DAY, seen: now - 7 * DAY, left: now - 6 * DAY, report: { ...REPORT, at: now - 6 * DAY } }],
      ['busy', { created: now - 9 * DAY, seen: now - DAY, report: { ...REPORT, state: 'stuck', why: 'busy', since: now - 3 * DAY, at: now } }],
      ['old', { created: now - 9 * DAY, seen: now - DAY, noReport: now }],
      ['private', { created: now - 9 * DAY, seen: now - DAY, private: now }],
    ], new Set(['fine', 'busy', 'old', 'private']), now)
    expect(rows.map((r) => [r.name, r.stuck])).toEqual([['busy', true], ['old', true], ['asleep', true], ['fine', false], ['private', false]])
    expect(rows.find((r) => r.name === 'asleep')!.attention).toMatch(/^offline for 6 days: it cannot update while off/)
    expect(rows.find((r) => r.name === 'busy')!.attention).toMatch(/agents never stop working long enough \(since/)
    expect(rows.find((r) => r.name === 'old')!.attention).toMatch(/from before 7 Dec 2026/)
    expect(rows.find((r) => r.name === 'private')!.status).toBe('keeps its version to itself')
    expect(rows.find((r) => r.name === 'fine')).toMatchObject({ online: true, version: 'v0.4.0', status: 'up to date', attention: '' })
    const html = installsHtml(rows, now)
    expect(html).toContain('5 installs on this relay, <b>3 need a look</b>')
    expect(html).toContain('<b>fine</b><small>online now</small>')
    expect(html).not.toMatch(/<script|https?:\/\//)
  })
  it('just offline (a laptop asleep tonight) is not stuck', () => {
    const [r] = installRows([['laptop', { created: now - 9 * DAY, seen: now - DAY, left: now - OFFLINE_STUCK_MS + 60_000 }]], new Set(), now)
    expect(r.stuck).toBe(false)
  })
  it('names versions as Settings does, and leaves the operator\'s test benches off', () => {
    expect(versionName('v0.4.0')).toBe('0.4')
    expect(versionName('v0.4.1')).toBe('0.4.1')
    expect(versionName('0123456789abcdef0123456789abcdef01234567')).toBe('0123456')
    expect(hidden('bench-7i54', ['bench-*'])).toBe(true)
    expect(hidden('alex', ['bench-*', 'mac'])).toBe(false)
  })
})

describe('a weevils reports its version to its relay', { timeout: 20_000 }, () => {
  it('asked once it connects: kept by the relay, on the page; a visitor never gets it', async () => {
    const port = await app()
    const r = await relay()
    const c = await claimHandle(r.url, 'alex')
    if (!c.ok) throw new Error('claim')
    await claimHandle(r.url, 'bench-one')
    const l = new StableLink({ relay: r.url, handle: 'alex', token: c.token, port, url: `https://alex.${DOMAIN}`, report: () => REPORT }).start()
    cleanup.push(() => l.stop())
    await until(() => !!new HandleStore(path.join(r.dir, 'handles.json')).get('alex')?.report, 8000)
    expect(new HandleStore(path.join(r.dir, 'handles.json')).get('alex')!.report).toMatchObject({ version: 'v0.4.0', state: 'ok' })
    await until(() => fs.existsSync(path.join(r.page, 'index.html')) && fs.readFileSync(path.join(r.page, 'index.html'), 'utf8').includes('0.4'), 8000)
    const page = fs.readFileSync(path.join(r.page, 'index.html'), 'utf8')
    expect(page).toContain('<b>alex</b><small>online now</small>')
    expect(page).not.toContain('bench-one')
    expect(JSON.parse(fs.readFileSync(path.join(r.page, 'installs.json'), 'utf8')).installs[0]).toMatchObject({ name: 'alex', online: true, version: 'v0.4.0' })
    // A visitor asking the same path, header included: the header is dropped, weevils' own port answers.
    const v = await get(r.port, `alex.${DOMAIN}`, '/.weevils-link/report', { 'x-weevils-link-report': '1' })
    expect(v.body).toBe('<!doctype html>app /.weevils-link/report')
    // Gone: « offline since », on the page too.
    l.stop()
    await until(() => new HandleStore(path.join(r.dir, 'handles.json')).get('alex')?.left !== undefined)
  })
  it('a weevils that keeps it to itself (WEEVILS_LINK_REPORT=0): the relay keeps nothing of it', async () => {
    const port = await app()
    const r = await relay()
    const c = await claimHandle(r.url, 'sam-x')
    if (!c.ok) throw new Error('claim')
    const l = new StableLink({ relay: r.url, handle: 'sam-x', token: c.token, port, url: `https://sam-x.${DOMAIN}`, report: () => null }).start()
    cleanup.push(() => l.stop())
    await until(() => !!new HandleStore(path.join(r.dir, 'handles.json')).get('sam-x')?.private, 8000)
    expect(new HandleStore(path.join(r.dir, 'handles.json')).get('sam-x')!.report).toBeUndefined()
  })
  it('away for more than a day: the « not connected » page says since when, and what repairs it', async () => {
    const dir = tmp()
    fs.writeFileSync(path.join(dir, 'handles.json'), JSON.stringify({ version: 1, handles: { kim: { hash: 'x', created: Date.now() - 9 * DAY, seen: Date.now() - 6 * DAY, left: Date.now() - 6 * DAY } } }))
    const r = await relay(dir)
    const en = await get(r.port, `kim.${DOMAIN}`, '/')
    expect(en.status).toBe(502)
    expect(en.body).toMatch(/offline since \w+day/)
    expect(en.body).toContain('run the install line from weevils’ page again')
    const fr = await get(r.port, `kim.${DOMAIN}`, '/', { 'accept-language': 'fr-FR' })
    expect(fr.body).toMatch(/hors ligne depuis/)
  })
})
