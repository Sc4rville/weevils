// The machines are one pool (2026-12-01): a session nobody placed goes to the least busy connected machine that can run
// it, never to the main machine by habit; a machine asked (--on) always wins; an offline one is never picked.
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { busy, type Candidate, hot, HOP_MARGIN, pickMachine } from './machine-pick.ts'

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

  it('a saturated machine is never picked while another can take it, however the scores compare', () => {
    // vps says it is hot (the HOT signal): pc takes it even busier per core, and even without the hop margin.
    const vps = { ...c('vps', 1, 4, 0, true), cap: { load: 1, cores: 4, memMb: 8000, hot: true } }
    const pc = c('pc', 7, 8, 2)
    expect(busy(vps)).toBeLessThan(busy(pc))
    const r = pickMachine([vps, pc])!
    expect(r.pick.id).toBe('pc')
    expect(r.full).toBe(false)
    expect(r.why).toMatch(/^least busy, saturated machines skipped: pc .* · vps saturated, load 1\/4/)
    // An older weevils that does not say: saturated by its load (1.5 × its cores).
    expect(hot(c('old', 6, 4))).toBe(true)
    expect(hot(c('old', 5.9, 4))).toBe(false)
    expect(pickMachine([c('vps', 21, 4, 6, true), c('pc', 3.8, 18)])!.pick.id).toBe('pc')
  })

  it('a cool machine that must clone the repo comes before a saturated one that holds it, never before a cool holder', () => {
    const vps = { ...c('vps', 21, 4, 6, true) }
    const pc = { ...c('pc', 0.5, 18), clone: true }
    expect(pickMachine([vps, pc])!.pick.id).toBe('pc')
    expect(pickMachine([vps, pc])!.why).toContain('repo cloned there first')
    const box = c('box', 3, 8, 1)
    expect(pickMachine([vps, pc, box])!.pick.id).toBe('box')
  })

  it('every machine saturated: the least busy holder, said as such (no clone onto a full machine)', () => {
    const vps = c('vps', 21, 4, 6, true)
    const pc = c('pc', 30, 18, 1)
    const r = pickMachine([vps, pc, { ...c('box', 13, 8), clone: true }])!
    expect(r.full).toBe(true)
    expect(r.pick.id).toBe('pc')
    expect(r.why).toMatch(/^every machine is saturated, least busy: pc/)
    expect(pickMachine([vps])!).toMatchObject({ full: true, pick: { id: 'vps' } })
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
// This machine's HOT signal (server/infra.ts pressure), and the origin of a repo here (server/repo-clone.ts).
const heat = vi.hoisted(() => ({ hot: false, origins: {} as Record<string, string> }))
vi.mock('./infra.ts', async (orig) => ({ ...(await orig<typeof import('./infra.ts')>()), pressure: () => ({ cpu: heat.hot ? 100 : 20, mem: 40, hot: heat.hot }) }))
vi.mock('./repo-clone.ts', async (orig) => ({ ...(await orig<typeof import('./repo-clone.ts')>()), originOf: async (dir: string) => heat.origins[path.basename(dir)] ?? null }))

const { Weevils } = await import('./core.ts')
const { DATA_DIR, MACHINE, PROJECTS_DIR } = await import('./config.ts')
const { OutboxError } = await import('./outbox.ts')

const remote = (id: string, online: boolean, o: { load?: number; cores?: number; repos?: string[]; logged?: boolean; hot?: boolean; clone?: (body: { origin: string; repo: string }) => unknown; sessions?: string[] } = {}) => ({
  id,
  online,
  snap: online ? { machines: [{ id, claude: { installed: true, logged: o.logged ?? true } }], sessions: [], projects: (o.repos ?? []).map((r) => ({ id: r, repos: [r], where: { [r]: id } })) } : null,
  machineId: () => id,
  ghost: () => false,
  has: (sid: string) => !!o.sessions?.includes(sid),
  offlineRows: () => [],
  call: vi.fn(async (method: string, p: string, body?: any) => {
    if (method === 'GET' && p === '/api/jobs/capacity') return { cores: o.cores ?? 8, load: o.load ?? 0.3, memMb: 12000, ...(o.hot !== undefined ? { hot: o.hot } : {}) }
    if (p === '/api/repos/clone') {
      if (!o.clone) throw Object.assign(new Error('HTTP 404'), { status: 404 })
      return o.clone(body)
    }
    return { id: `on-${id}` }
  }),
})

let w: InstanceType<typeof Weevils>
beforeEach(() => {
  fs.rmSync(path.join(DATA_DIR, 'state.json'), { force: true })
  w = new Weevils()
  mux.spawnWv.mockClear()
  here.cap = { ...here.cap, load: 3.8 }
  heat.hot = false
  heat.origins = {}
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

describe('a saturated machine and the pool (2026-12-02)', () => {
  it('this machine saturated: a new session goes to the connected machine that is not, and says so', async () => {
    heat.hot = true
    here.cap = { ...here.cap, load: 1 } // a low load does not hide the HOT signal
    const pc = remote('laptop', true, { load: 3.8, cores: 4, hot: false })
    w.remotes = [pc] as any
    const r = await w.create({ projectId: '', tool: 'claude', text: 'job' })
    expect(r).toMatchObject({ id: 'on-laptop', machine: 'laptop' })
    expect(r.why).toMatch(/saturated machines skipped/)
    expect(mux.spawnWv).not.toHaveBeenCalled()
  })

  it('a remote that says it is saturated is skipped too, here cool', async () => {
    here.cap = { ...here.cap, load: 3.5 }
    const pc = remote('laptop', true, { load: 0.1, cores: 18, hot: true })
    w.remotes = [pc] as any
    const p = await w.placeSession('claude', undefined)
    expect(p).toMatchObject({ remote: undefined, full: false })
  })

  it('the free machine lacks the repo: it clones it from the origin, and the session starts there in that clone', async () => {
    heat.hot = true
    fs.mkdirSync(path.join(PROJECTS_DIR, 'app', '.git'), { recursive: true })
    heat.origins.app = 'https://github.com/me/app.git'
    const clone = vi.fn((b: { origin: string; repo: string }) => ({ repo: b.repo, cloned: true }))
    const pc = remote('laptop', true, { load: 0.2, cores: 18, hot: false, repos: ['other'], clone })
    w.remotes = [pc] as any
    const r = await w.create({ projectId: 'app', repo: 'app', tool: 'claude', text: 'fix it' })
    expect(clone).toHaveBeenCalledWith({ origin: 'https://github.com/me/app.git', repo: 'app' })
    expect(r).toMatchObject({ id: 'on-laptop', machine: 'laptop' })
    expect(pc.call).toHaveBeenCalledWith('POST', '/api/sessions', expect.objectContaining({ repo: 'app', machineId: 'laptop' }))
    expect(mux.spawnWv).not.toHaveBeenCalled()
  })

  it('a clone found there under another name is used as it is', async () => {
    heat.hot = true
    fs.mkdirSync(path.join(PROJECTS_DIR, 'app', '.git'), { recursive: true })
    heat.origins.app = 'git@github.com:me/app.git'
    const pc = remote('laptop', true, { load: 0.2, hot: false, clone: () => ({ repo: 'my-app', cloned: false }) })
    w.remotes = [pc] as any
    await w.create({ projectId: 'app', repo: 'app', tool: 'claude', text: 'go' })
    expect(pc.call).toHaveBeenCalledWith('POST', '/api/sessions', expect.objectContaining({ repo: 'my-app' }))
  })

  it('the clone fails (or an older weevils has no clone): the next machine takes it, never nothing', async () => {
    heat.hot = true
    fs.mkdirSync(path.join(PROJECTS_DIR, 'app', '.git'), { recursive: true })
    heat.origins.app = 'https://github.com/me/app.git'
    const failing = remote('laptop', true, { load: 0.2, hot: false, clone: () => { throw new Error('clone failed: no access') } })
    const older = remote('box', true, { load: 0.3, hot: false })
    w.remotes = [failing, older] as any
    const p = await w.placeSession('claude', 'app')
    expect(p).toMatchObject({ remote: undefined, name: expect.any(String) }) // here, saturated, the only one holding it
    for (const r of [failing, older]) expect(r.call).toHaveBeenCalledWith('POST', '/api/repos/clone', expect.anything(), expect.any(Number))
  })

  it('no origin to clone from: only the machines that hold the repo, as before', async () => {
    heat.hot = true
    fs.mkdirSync(path.join(PROJECTS_DIR, 'local-only'), { recursive: true })
    const pc = remote('laptop', true, { load: 0.2, hot: false, clone: () => ({ repo: 'x', cloned: true }) })
    w.remotes = [pc] as any
    expect(await w.placeSession('claude', 'local-only')).toBeUndefined()
    expect(pc.call).not.toHaveBeenCalledWith('POST', '/api/repos/clone', expect.anything(), expect.anything())
  })

  it('every machine saturated: the least busy one, and the answer says every machine is full', async () => {
    heat.hot = true
    here.cap = { ...here.cap, load: 21, cores: 4 }
    const pc = remote('laptop', true, { load: 20, cores: 18, hot: true })
    w.remotes = [pc] as any
    const p = await w.placeSession('claude', undefined)
    expect(p).toMatchObject({ remote: pc, full: true })
    expect(p!.why).toMatch(/^every machine is saturated/)
  })

  it('never moves a session at work: a message to a session on a saturated machine goes to that machine', async () => {
    const hotOne = remote('vps2', true, { load: 30, cores: 4, hot: true, sessions: ['s-busy'] })
    const free = remote('laptop', true, { load: 0, cores: 18, hot: false })
    w.remotes = [hotOne, free] as any
    await w.send('s-busy', 'next step')
    expect(hotOne.call).toHaveBeenCalledWith('POST', '/api/sessions/s-busy/send', expect.objectContaining({ text: expect.stringContaining('next step') }))
    expect(free.call).not.toHaveBeenCalled()
  })
})
