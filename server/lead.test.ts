// Two cores, one witness (docs/project/core-everywhere.md): the follower takes over a leader that stops, a saturated
// leader hands over, a stale leader is fenced off by the term, and a core that does not lead passes the app's requests
// to the one that does, never with a token of its own. Real HTTP between the cores; the clock is short.
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { Health, WitnessOp } from './lead-lease.ts'
import type { Lead as LeadT, Peer } from './lead.ts'

Object.assign(process.env, {
  WEEVILS_LEAD_LEASE_MS: '600', WEEVILS_LEAD_GRACE_MS: '200', WEEVILS_LEAD_RENEW_MS: '150', WEEVILS_LEAD_MARGIN_MS: '100',
  WEEVILS_LEAD_SAT_MS: '400', WEEVILS_LEAD_MIRROR_MS: '200', WEEVILS_LEAD_COOLDOWN_MS: '100000', WEEVILS_LEAD_BACK_MS: '100000',
})
let L: typeof import('./lead.ts')
let W: typeof import('./lead-lease.ts')
let R: typeof import('./lead-role.ts')
beforeAll(async () => {
  L = await import('./lead.ts')
  W = await import('./lead-lease.ts')
  R = await import('./lead-role.ts')
})

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lead-rt-'))
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const until = async (f: () => boolean, ms = 6000) => {
  const end = Date.now() + ms
  while (!f()) {
    if (Date.now() > end) throw new Error('timed out')
    await sleep(25)
  }
}
const healthy: Health = { steal: 0.01, load: 0.1, lag: 5, canLead: true }
const TOKENS: Record<string, string> = { vps: 'a1'.repeat(32), pc: 'b2'.repeat(32) }

interface Core {
  id: string
  lead: LeadT
  server: http.Server
  url: string
  exits: number[]
  dataDir: string
  sick: { on: boolean }
  /** The witness out of reach from this core. */
  cut: { on: boolean }
  log: string[]
}

const cores: Core[] = []
afterEach(() => {
  for (const c of cores.splice(0)) {
    c.lead.stop()
    c.server.close()
  }
})

async function core(id: string, role: 'leader' | 'follower', term: number, witnessFile: string, peers: () => Peer[]): Promise<Core> {
  const dataDir = tmp()
  const configDir = tmp()
  fs.writeFileSync(path.join(dataDir, 'foryou.json'), `{"from":"${id}"}`)
  fs.writeFileSync(path.join(configDir, 'secret'), `code-${id}`)
  const c = { id, exits: [] as number[], dataDir, sick: { on: false }, cut: { on: false }, log: [] as string[] } as Core
  c.server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x')
    const local = req.headers['x-weevils-local'] === TOKENS[id]
    if (await L.leadRoute(c.lead, req, res, url, local)) return
    if (c.lead.role !== 'leader' && !local) return c.lead.proxy(req, res, '203.0.113.9')
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ served: id, token: req.headers['x-weevils-local'] ?? null, fwd: req.headers['x-forwarded-for'] ?? null, cookie: req.headers.cookie ?? null }))
  })
  await new Promise<void>((r) => c.server.listen(0, '127.0.0.1', r))
  c.url = `http://127.0.0.1:${(c.server.address() as AddressInfo).port}`
  c.lead = new L.Lead({
    me: id, role, term, dataDir, configDir, hubAlias: '', localToken: TOKENS[id], port: 0, peers, canLead: () => true, prefer: ['vps'],
    exit: (code) => c.exits.push(code),
    witness: async (op: WitnessOp) => (c.cut.on ? null : W.witnessAt(witnessFile, op)),
    healthNow: (r) => ({ ...healthy, lag: r === 'leader' ? (c.sick.on ? 5000 : 5) : null }),
    log: (l) => c.log.push(l),
  })
  cores.push(c)
  return c
}

async function pair() {
  const witness = path.join(tmp(), 'lease.json')
  W.witnessAt(witness, { op: 'take', member: 'vps', term: 0 })
  const byId: Record<string, Core> = {}
  const peer = (id: string): Peer => ({ id, url: byId[id].url, headers: () => ({ 'x-weevils-local': TOKENS[id] }) })
  byId.vps = await core('vps', 'leader', 1, witness, () => [peer('pc')])
  byId.pc = await core('pc', 'follower', 1, witness, () => [peer('vps')])
  byId.vps.lead.start()
  byId.pc.lead.start()
  return { vps: byId.vps, pc: byId.pc, witness }
}

describe('two cores, one leader', () => {
  it('the leader beats the follower and mirrors its state there', async () => {
    const { vps, pc } = await pair()
    await until(() => pc.lead.status().leader === 'vps' && pc.lead.sink.manifest()['data/foryou.json'] !== undefined)
    expect(fs.readFileSync(path.join(pc.dataDir, 'lead/mirror/data/foryou.json'), 'utf8')).toBe('{"from":"vps"}')
    expect(vps.lead.leading()).toBe(true)
    expect(pc.lead.leading()).toBe(false)
    expect(vps.exits).toEqual([])
  })

  it('a leader that stops: the follower takes the lease once it is free, with the mirror in place', async () => {
    const { vps, pc, witness } = await pair()
    await until(() => pc.lead.sink.manifest()['data/foryou.json'] !== undefined)
    const stoppedAt = Date.now()
    vps.lead.stop() // killed: no renewal, no beat
    await until(() => pc.exits.length > 0)
    // Never before the lease (600 ms) and its grace (200 ms) ran out.
    expect(Date.now() - stoppedAt).toBeGreaterThanOrEqual(700)
    expect(pc.exits).toEqual([L.ROLE_EXIT])
    expect(R.readRole(pc.dataDir)).toMatchObject({ role: 'leader', term: 2 })
    expect(JSON.parse(fs.readFileSync(witness, 'utf8'))).toMatchObject({ holder: 'pc', term: 2 })
    expect(fs.readFileSync(path.join(pc.dataDir, 'foryou.json'), 'utf8')).toBe('{"from":"vps"}')
  })

  it('a saturated leader hands over to the healthy follower, then restarts as a follower', async () => {
    const { vps, pc, witness } = await pair()
    await until(() => pc.lead.sink.manifest()['data/foryou.json'] !== undefined)
    fs.writeFileSync(path.join(vps.dataDir, 'foryou.json'), '{"from":"vps","late":true}')
    vps.sick.on = true
    await until(() => vps.exits.length > 0 && pc.exits.length > 0)
    expect(vps.log.join('\n')).toMatch(/handing over to pc \(saturated\)/)
    expect(JSON.parse(fs.readFileSync(witness, 'utf8'))).toMatchObject({ holder: 'pc', term: 2, from: 'vps' })
    expect(R.readRole(vps.dataDir)).toMatchObject({ role: 'follower', term: 2 })
    expect(R.readRole(pc.dataDir)).toMatchObject({ role: 'leader', term: 2 })
    // The last change before the handover reached the new leader.
    expect(fs.readFileSync(path.join(pc.dataDir, 'foryou.json'), 'utf8')).toBe('{"from":"vps","late":true}')
  })

  it('a leader that cannot reach the witness stops leading when its lease runs out', async () => {
    const { vps } = await pair()
    await until(() => vps.lead.status().peers[0]?.seen !== null)
    vps.cut.on = true
    await until(() => vps.exits.length > 0, 3000)
    expect(vps.log.join('\n')).toMatch(/lease not renewed in time/)
    expect(vps.lead.leading()).toBe(false)
  })

  it('fencing: an older term is refused, and a leader that hears of a newer one steps down', async () => {
    const { vps, pc } = await pair()
    await until(() => pc.lead.status().leader === 'vps')
    const r = pc.lead.onBeat({ term: 0, leader: 'nas' })
    expect(r.status).toBe(409)
    expect(pc.lead.onMirror(Buffer.alloc(0), 0, 'nas').status).toBe(409)
    vps.lead.onBeat({ term: 7, leader: 'nas' })
    expect(vps.exits).toEqual([L.ROLE_EXIT])
    expect(R.readRole(vps.dataDir)).toMatchObject({ role: 'follower', term: 7 })
  })

  it('a follower passes the app to the leader as it came, never with its token; its own tools get the leader’s', async () => {
    const { vps, pc } = await pair()
    await until(() => pc.lead.status().leader === 'vps')
    const app = await (await fetch(`${pc.url}/api/me`, { headers: { cookie: 'wv=device', 'x-weevils-local': 'ff'.repeat(32) } })).json()
    expect(app).toEqual({ served: 'vps', token: null, fwd: '203.0.113.9', cookie: 'wv=device' })
    // A tool of the follower machine (weevils post there): the leader's own token.
    const res = await new Promise<string>((resolve) => {
      const srv = http.createServer((req, r) => pc.lead.proxy(req, r, '127.0.0.1', true))
      srv.listen(0, '127.0.0.1', async () => {
        const t = await (await fetch(`http://127.0.0.1:${(srv.address() as AddressInfo).port}/api/foryou/post`)).text()
        srv.close()
        resolve(t)
      })
    })
    expect(JSON.parse(res)).toMatchObject({ served: 'vps', token: TOKENS.vps, fwd: null })
    // The members' routes need this machine's token.
    expect((await fetch(`${pc.url}/api/lead/status`)).status).toBe(403)
    expect((await fetch(`${vps.url}/api/lead/door`)).status).toBe(200)
    expect((await fetch(`${pc.url}/api/lead/door`)).status).toBe(503)
  })

  it('a planned move: the leader hands over when asked', async () => {
    const { vps, pc, witness } = await pair()
    await until(() => pc.lead.sink.manifest()['data/foryou.json'] !== undefined)
    const r = await fetch(`${vps.url}/api/lead/move`, { method: 'POST', headers: { 'x-weevils-local': TOKENS.vps }, body: JSON.stringify({ to: 'pc' }) })
    expect(await r.json()).toEqual({ ok: true })
    await until(() => pc.exits.length > 0)
    expect(JSON.parse(fs.readFileSync(witness, 'utf8'))).toMatchObject({ holder: 'pc', term: 2 })
    expect(fs.readFileSync(path.join(pc.dataDir, '..', path.basename(pc.dataDir), 'foryou.json'), 'utf8')).toBe('{"from":"vps"}')
  })
})
