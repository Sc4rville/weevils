// The machines are one pool (2026-12-01): a session nobody placed goes to the least busy connected machine that can run
// it, never to the main machine by habit; a machine asked (--on) always wins; an offline one is never picked.
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { busy, type Candidate, HOP_MARGIN, pickMachine } from './machine-pick.ts'

const c = (id: string, load: number, cores: number, working = 0, here = false, memMb = 8000): Candidate => ({ id, name: id, here, working, cap: { load, cores, memMb } })

describe('pickMachine (pure)', () => {
  it('takes the least busy machine, by load and sessions working per core', () => {
    expect(pickMachine([c('vps', 3.5, 4, 5, true), c('pc', 0.4, 8, 0)])!.pick.id).toBe('pc')
    expect(pickMachine([c('vps', 0.2, 4, 0, true), c('pc', 6, 8, 3)])!.pick.id).toBe('vps')
  })

  it('two idle machines: stays here, no hop for nothing', () => {
    expect(pickMachine([c('pc', 0.1, 8), c('vps', 0.2, 4, 0, true)])!.pick.id).toBe('vps')
    expect(busy(c('pc', 0, 8)) + HOP_MARGIN).toBeGreaterThan(busy(c('vps', 0.2, 4)))
  })

  it('a machine short of memory, or that did not say its load, comes after the others', () => {
    expect(pickMachine([c('vps', 0.1, 4, 0, true, 900), c('pc', 3, 8)])!.pick.id).toBe('pc')
    expect(pickMachine([{ id: 'old', name: 'old', here: false, working: 0, cap: null }, c('vps', 3, 4, 2, true)])!.pick.id).toBe('vps')
  })

  it('says why, naming each machine and its load', () => {
    const r = pickMachine([c('vps', 3.5, 4, 5, true), c('pc', 0.4, 8, 1)])!
    expect(r.why).toMatch(/^least busy: pc load 0.4\/8 cores, 1 working.* · vps load 3.5\/4 cores, 5 working/)
    expect(pickMachine([c('pc', 1, 8)])!.why).toMatch(/only connected machine/)
    expect(pickMachine([])).toBeUndefined()
  })
})

// ---------------------------------------------------------------- wired into Weevils.create

const mux = vi.hoisted(() => ({
  sendText: vi.fn(async () => {}),
  sendKey: vi.fn(async () => {}),
  capture: vi.fn(async () => ''),
  spawnWv: vi.fn(async () => {}),
  killWv: vi.fn(async () => {}),
  listWv: vi.fn(async () => [] as unknown[]),
  setOpt: vi.fn(async () => {}),
}))
const here = vi.hoisted(() => ({ cap: { cores: 4, load: 3.8, memMb: 6000, running: 0, waiting: 0, takes: true, idle: false } }))
vi.mock('./mux.ts', async (orig) => ({ ...(await orig<typeof import('./mux.ts')>()), ...mux }))
vi.mock('./voicepipe.ts', () => ({ keepWarm() {}, warmCues() {} }))
vi.mock('./fast.ts', () => ({ setCartesiaVoice() {} }))
vi.mock('./titles.ts', async (orig) => ({ ...(await orig<typeof import('./titles.ts')>()), llmTitles: async () => [] }))
vi.mock('./heavy/jobs.ts', async (orig) => ({ ...(await orig<typeof import('./heavy/jobs.ts')>()), capacity: () => here.cap }))

const { Weevils } = await import('./core.ts')
const { DATA_DIR, MACHINE } = await import('./config.ts')
const { OutboxError } = await import('./outbox.ts')

const remote = (id: string, online: boolean, o: { load?: number; cores?: number; repos?: string[]; logged?: boolean } = {}) => ({
  id,
  online,
  snap: online ? { machines: [{ id, claude: { installed: true, logged: o.logged ?? true } }], sessions: [], projects: (o.repos ?? []).map((r) => ({ id: r, repos: [r], where: { [r]: id } })) } : null,
  machineId: () => id,
  ghost: () => false,
  offlineRows: () => [],
  call: vi.fn(async (method: string, p: string) => (method === 'GET' && p === '/api/jobs/capacity' ? { cores: o.cores ?? 8, load: o.load ?? 0.3, memMb: 12000 } : { id: `on-${id}` })),
})

let w: InstanceType<typeof Weevils>
beforeEach(() => {
  fs.rmSync(path.join(DATA_DIR, 'state.json'), { force: true })
  w = new Weevils()
  mux.spawnWv.mockClear()
  here.cap = { ...here.cap, load: 3.8 }
})

describe('a session nobody placed', () => {
  it('goes to the least busy connected machine, and says where and why', async () => {
    const pc = remote('kusaila', true, { load: 0.3 })
    w.remotes = [pc] as any
    const r = await w.create({ projectId: '', tool: 'claude', text: 'job' })
    expect(r).toMatchObject({ id: 'on-kusaila', machine: 'kusaila' })
    expect(r.why).toMatch(/least busy: kusaila/)
    expect(pc.call).toHaveBeenCalledWith('POST', '/api/sessions', expect.objectContaining({ machineId: 'kusaila', text: 'job' }))
    expect(mux.spawnWv).not.toHaveBeenCalled()
  })

  it('never a machine that does not answer, nor one turned off, nor one whose Claude is signed out', async () => {
    here.cap = { ...here.cap, load: 3.9 }
    const off = remote('box', true)
    const gone = remote('pc', false)
    const out = remote('mac', true, { logged: false })
    w.remotes = [off, gone, out] as any
    w.factory.machinesOff = ['box']
    const pick = await w.placeSession('claude', undefined)
    expect(pick).toBeUndefined() // nothing else can take it: here
    for (const r of [off, gone, out]) expect(r.call).not.toHaveBeenCalledWith('POST', '/api/sessions', expect.anything())
  })

  it('a machine asked always wins, however busy', async () => {
    const pc = remote('kusaila', true, { load: 7.9, cores: 8 })
    const idle = remote('box', true, { load: 0 })
    w.remotes = [pc, idle] as any
    expect(await w.create({ projectId: '', tool: 'claude', text: 'here', machineId: 'kusaila' })).toEqual({ id: 'on-kusaila' })
    expect(idle.call).not.toHaveBeenCalled()
  })

  it('a project repo: only the machines that hold it', async () => {
    const pc = remote('kusaila', true, { load: 0, repos: ['pli'] })
    const box = remote('box', true, { load: 0, repos: ['other'] })
    w.remotes = [pc, box] as any
    const p = await w.placeSession('claude', 'pli')
    expect(p?.remote).toBe(pc)
  })

  it('its repo only on a machine that does not answer: refused in a sentence, nothing started', async () => {
    w.remotes = [remote('kusaila', false)] as any
    const e = await w.placeSession('claude', 'only-on-pc', 'kusaila').catch((x) => x)
    expect(e).toBeInstanceOf(OutboxError)
    expect(e.status).toBe(409)
    expect(e.message).toBe('only-on-pc is only on kusaila, which is offline: nothing was started. Try again once it answers.')
    expect(mux.spawnWv).not.toHaveBeenCalled()
  })

  it('this machine idle: stays here', async () => {
    here.cap = { ...here.cap, load: 0 }
    w.remotes = [remote('kusaila', true, { load: 0.2 })] as any
    const p = await w.placeSession('claude', undefined)
    expect(p).toMatchObject({ remote: undefined, name: expect.any(String), many: true })
    expect(p!.why).toContain(MACHINE.name)
  })
})
