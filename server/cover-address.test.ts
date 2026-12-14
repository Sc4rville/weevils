// Which addresses weevils may open by itself to photograph a post's page (server/cover-address.mjs), and the proxy that
// holds the capture browser to them, redirects included (server/cover.mjs guardProxy). A post's words come from agents
// and from mail: an address in them must never make this machine fetch its own network.
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import { afterEach, describe, expect, it } from 'vitest'
// @ts-expect-error plain JS, no types
import { allowedAddress, privateIp } from './cover-address.mjs'
// @ts-expect-error plain JS, no types
import { guardProxy } from './cover.mjs'

const PUBLIC = async () => ['93.184.216.34']

describe('privateIp', () => {
  it('knows loopback, private, link-local, carrier NAT and multicast addresses, in both families', () => {
    for (const ip of ['127.0.0.1', '127.8.9.1', '10.0.0.5', '172.16.0.1', '172.31.255.255', '192.168.1.10', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '198.18.0.1',
      '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:7f00:1', '64:ff9b::a00:1', '[::1]', 'fe80::1%eth0']) expect(privateIp(ip), ip).toBe(true)
    for (const ip of ['93.184.216.34', '8.8.8.8', '172.32.0.1', '100.128.0.1', '2606:2800:220:1:248:1893:25c8:1946', '::ffff:8.8.8.8']) expect(privateIp(ip), ip).toBe(false)
  })

  it('never trusts what is not an address', () => {
    for (const x of ['', 'localhost', '1.2.3', '999.1.1.1', 'gggg::1', null, undefined]) expect(privateIp(x), String(x)).toBe(true)
  })
})

describe('allowedAddress', () => {
  it('takes only http and https', async () => {
    for (const u of ['file:///etc/passwd', 'ftp://example.com/x', 'javascript:alert(1)', 'data:text/html,hi', 'chrome://settings', 'not an address', '']) expect((await allowedAddress(u, { lookup: PUBLIC })).ok, u).toBe(false)
    expect(await allowedAddress('https://example.com/menu', { lookup: PUBLIC })).toEqual({ ok: true, own: false, ip: '93.184.216.34' })
    expect((await allowedAddress('http://example.com', { lookup: PUBLIC })).ok).toBe(true)
  })

  it('refuses loopback, private and local addresses, written as numbers or as names', async () => {
    for (const u of ['http://127.0.0.1:4179/', 'http://localhost:3000/', 'http://[::1]/', 'http://10.0.0.8/admin', 'http://192.168.1.1/', 'http://169.254.169.254/latest/meta-data/', 'http://0.0.0.0/', 'http://[::ffff:127.0.0.1]/',
      'http://printer.local/', 'http://nas.lan/', 'http://db.internal/', 'http://mybox/', 'http://app.localhost/', 'http://2130706433/', 'http://0x7f.1/']) expect((await allowedAddress(u, { lookup: PUBLIC })).ok, u).toBe(false)
  })

  it('refuses a public name that resolves to a private address, even among public ones', async () => {
    expect(await allowedAddress('https://rebind.example.com/', { lookup: async () => ['10.0.0.5'] })).toMatchObject({ ok: false })
    expect((await allowedAddress('https://rebind.example.com/', { lookup: async () => ['93.184.216.34', '127.0.0.1'] })).ok).toBe(false)
    expect((await allowedAddress('https://v6.example.com/', { lookup: async () => ['fe80::1'] })).ok).toBe(false)
    expect((await allowedAddress('https://gone.example.com/', { lookup: async () => [] })).ok).toBe(false)
    expect((await allowedAddress('https://gone.example.com/', { lookup: async () => { throw new Error('ENOTFOUND') } })).ok).toBe(false)
  })

  it('refuses an address that carries a sign-in', async () => {
    expect((await allowedAddress('https://alex:secret@example.com/', { lookup: PUBLIC })).ok).toBe(false)
  })

  it('lets weevils\' own origin through, and only that one', async () => {
    const own = ['http://127.0.0.1:4179']
    expect(await allowedAddress('http://127.0.0.1:4179/p/report/week', { own })).toEqual({ ok: true, own: true })
    expect((await allowedAddress('http://127.0.0.1:4180/p/report/week', { own })).ok).toBe(false)
    expect((await allowedAddress('http://localhost:4179/', { own })).ok).toBe(false)
  })
})

describe('this machine\'s own addresses', () => {
  // A server whose public address sits on its interface: a service bound to every interface and closed from outside
  // by a firewall still answers a request that comes from the machine itself.
  const interfaces = () => ['127.0.0.1', '::1', '203.0.113.7', '2001:db8::7', 'fe80::1%eth0']
  const lookup = async (host: string) => (host === 'me.example.com' ? ['203.0.113.7'] : host === 'me6.example.com' ? ['2001:db8:0:0:0:0:0:7'] : ['93.184.216.34'])

  it('refuses them, written as an address or reached by a name, in IPv4 and IPv6', async () => {
    expect(await allowedAddress('http://203.0.113.7:9000/', { interfaces })).toEqual({ ok: false, why: 'an address of this machine' })
    expect(await allowedAddress('http://[2001:db8::7]:9000/', { interfaces })).toMatchObject({ ok: false })
    expect(await allowedAddress('http://[::ffff:203.0.113.7]/', { interfaces })).toMatchObject({ ok: false })
    expect(await allowedAddress('https://me.example.com/', { interfaces, lookup })).toEqual({ ok: false, why: 'resolves to an address of this machine' })
    expect(await allowedAddress('https://me6.example.com/', { interfaces, lookup })).toMatchObject({ ok: false })
    // Anything else public is still open, and weevils' own origin still is for its own pages.
    expect(await allowedAddress('https://shop.example.com/', { interfaces, lookup })).toMatchObject({ ok: true, ip: '93.184.216.34' })
    expect(await allowedAddress('http://203.0.113.8/', { interfaces })).toMatchObject({ ok: true })
    expect(await allowedAddress('http://127.0.0.1:4179/p/report/week', { interfaces, own: ['http://127.0.0.1:4179'] })).toEqual({ ok: true, own: true })
  })

  it('reads the real interfaces by default: no address of this machine is open', async () => {
    const mine = Object.values(os.networkInterfaces()).flatMap((list) => (list ?? []).map((a) => a.address))
    for (const ip of mine) expect((await allowedAddress(`http://${ip.includes(':') ? `[${ip.replace(/%.*$/, '')}]` : ip}/`)).ok, ip).toBe(false)
  })
})

describe('the proxy every request of the capture browser goes through', () => {
  const open: { close: () => unknown }[] = []
  afterEach(async () => { for (const s of open.splice(0)) await s.close() })
  const serve = (handler: http.RequestListener) => new Promise<{ port: number; origin: string }>((done) => {
    const s = http.createServer(handler)
    open.push({ close: () => new Promise((r) => { s.closeAllConnections(); s.close(() => r(null)) }) })
    s.listen(0, '127.0.0.1', () => { const port = (s.address() as net.AddressInfo).port; done({ port, origin: `http://127.0.0.1:${port}` }) })
  })
  const through = (proxy: string, url: string) => new Promise<{ status: number; location?: string; body: string }>((done, fail) => {
    const p = new URL(proxy)
    const req = http.request({ host: p.hostname, port: p.port, path: url, headers: { host: new URL(url).host } }, (res) => {
      let body = ''
      res.on('data', (b) => { body += b })
      res.on('end', () => done({ status: res.statusCode ?? 0, location: res.headers.location, body }))
    })
    req.on('error', fail)
    req.end()
  })

  it('lets weevils\' own page out and refuses where a redirect would lead: another local address', async () => {
    const secret = await serve((_q, r) => r.end('the secret'))
    // weevils' own page answers with a redirect to something else on this machine.
    const own = await serve((q, r) => (q.url === '/p/report/week' ? r.writeHead(302, { location: `${secret.origin}/admin` }).end() : r.end('a page')))
    const proxy = await guardProxy({ own: [own.origin] })
    open.push(proxy)
    expect(await through(proxy.url, `${own.origin}/`)).toMatchObject({ status: 200, body: 'a page' })
    const bounced = await through(proxy.url, `${own.origin}/p/report/week`)
    expect(bounced).toMatchObject({ status: 302, location: `${secret.origin}/admin` })
    // The browser follows the redirect through the same proxy: refused, the secret never read.
    expect(await through(proxy.url, bounced.location!)).toMatchObject({ status: 403, body: '' })
    expect((await through(proxy.url, 'http://169.254.169.254/latest/meta-data/')).status).toBe(403)
    expect((await through(proxy.url, 'http://localhost:1/')).status).toBe(403)
  })

  it('lets weevils\' own origin out only for the job that photographs one of its pages', async () => {
    const own = await serve((_q, r) => r.end('the app, signed in'))
    // The origins of the job in hand: a public page's job has none.
    let job: string[] = []
    const proxy = await guardProxy({ own: () => job })
    open.push(proxy)
    // A public page that redirects to (or asks for) weevils on this machine: refused like any local address.
    expect(await through(proxy.url, `${own.origin}/`)).toMatchObject({ status: 403, body: '' })
    job = [own.origin]
    expect(await through(proxy.url, `${own.origin}/`)).toMatchObject({ status: 200, body: 'the app, signed in' })
    job = []
    expect((await through(proxy.url, `${own.origin}/`)).status).toBe(403)
  })

  it('refuses a tunnel to a private address, and a name that resolves to one', async () => {
    const proxy = await guardProxy({ own: [], lookup: async (host: string) => (host === 'rebind.example.com' ? ['127.0.0.1'] : ['93.184.216.34']) })
    open.push(proxy)
    const connect = (target: string) => new Promise<string>((done) => {
      const p = new URL(proxy.url)
      const s = net.connect(Number(p.port), p.hostname, () => s.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`))
      let got = ''
      s.on('data', (b) => { got += b; s.destroy() })
      s.on('close', () => done(got.split('\r\n')[0]))
      s.on('error', () => done('error'))
    })
    expect(await connect('127.0.0.1:443')).toContain('403')
    expect(await connect('[::1]:443')).toContain('403')
    expect(await connect('10.0.0.1:443')).toContain('403')
    expect(await connect('rebind.example.com:443')).toContain('403')
    expect(await connect('nonsense')).toContain('403')
  })
})
