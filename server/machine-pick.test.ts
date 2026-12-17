// The machines are one pool (2026-12-01): a session nobody placed goes to the least busy connected machine that can run
// it, never to the main machine by habit; a machine asked (--on) always wins; an offline one is never picked.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { busy, type Candidate, defaultMachine, hot, HOP_MARGIN, PERSONAL_CORES, pickMachine, roomy, seats } from './machine-pick.ts'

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
    const overloaded = { ...pc, cap: { load: 60, cores: 18, memMb: 6000, hot: false } }
    expect(hot(overloaded)).toBe(true)
    expect(pickMachine([vps, overloaded])!.full).toBe(true)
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

// 2026-12-07: a per-install preferred machine (WEEVILS_PLACEMENT prefer:<machine>), bursts counted, someone's own
// computer judged by the cores it lends, not by its idle core count.
describe('placement (2026-12-07)', () => {
  const pc = (load = 0.5, recent = 0) => ({ ...c('pc', load, 18), recent, cap: { load, cores: 18, memMb: 30000, personal: true } })

  it('reads the setting: balanced by default, prefer:<machine> names one', () => {
    expect(defaultMachine({})).toBe('')
    expect(defaultMachine({ WEEVILS_PLACEMENT: 'balanced' })).toBe('')
    expect(defaultMachine({ WEEVILS_PLACEMENT: 'nonsense' })).toBe('')
    expect(defaultMachine({ WEEVILS_PLACEMENT: 'prefer:vps' })).toBe('vps')
    expect(defaultMachine({ WEEVILS_PLACEMENT: ' Prefer: My Server ' })).toBe('My Server')
  })

  it('the preferred machine free: it takes the session, even when another looks freer per core', () => {
    const vps = c('vps', 2, 4, 1, true)
    const r = pickMachine([vps, pc(0.1)], 'vps')!
    expect(r.pick.id).toBe('vps')
    expect(r.why).toMatch(/^default machine: vps load 2\/4 cores, 1 working/)
    // Named by any case, and a remote too: here does not matter.
    expect(pickMachine([c('box', 0, 8, 0, true), c('srv', 3, 4)], 'SRV')!.pick.id).toBe('srv')
    // Nothing preferred (balanced): the least busy rule, as before.
    expect(pickMachine([c('vps', 3.5, 4, 2, true), c('box', 0.4, 8)])!.pick.id).toBe('box')
  })

  it('the preferred machine saturated: the least busy of the pool, and the answer says why', () => {
    const vps = { ...c('vps', 1, 4, 3, true), cap: { load: 1, cores: 4, memMb: 8000, hot: true } }
    const r = pickMachine([vps, pc(3), c('box', 6, 8, 2)], 'vps')!
    expect(r.pick.id).toBe('pc')
    expect(r.full).toBe(false)
    expect(r.why).toMatch(/^default machine vps saturated, least busy: pc load 3\/18 cores \(personal computer\)/)
    // Every machine saturated: still the least busy, said as such.
    const hotPc = { ...pc(30), cap: { load: 30, cores: 18, memMb: 30000, personal: true, hot: true } }
    expect(pickMachine([vps, hotPc], 'vps')!).toMatchObject({ full: true })
    // Gone from the pool (offline, turned off): the setting is ignored.
    expect(pickMachine([c('box', 1, 8, 0, true), pc(0.2)], 'vps')!.why).toMatch(/^least busy/)
  })

  it('a burst of 3 spreads: sessions just placed count, the preferred machine takes its share, then the pool', () => {
    // The 2026-12-07 night: a 4-core server at load 2, an 18-core desktop just rebooted, three sessions at once.
    const burst = (prefer: string) => {
      const vps = c('vps', 2, 4, 0, true)
      const desk = pc(0.5)
      const where: string[] = []
      for (let i = 0; i < 3; i++) {
        const got = pickMachine([vps, desk], prefer)!.pick
        got.recent = (got.recent ?? 0) + 1
        where.push(got.id)
      }
      return where
    }
    // Preferred server: two on it (its burst room, one per two cores), the third to the desktop.
    expect(burst('vps')).toEqual(['vps', 'vps', 'pc'])
    // Balanced: never all three on the many-core desktop.
    const balanced = burst('')
    expect(new Set(balanced).size).toBe(2)
    expect(balanced.filter((x) => x === 'pc').length).toBeLessThan(3)
  })

  it("someone's own computer lends at most PERSONAL_CORES cores; the preferred machine, all of its own", () => {
    expect(busy(pc(2))).toBeCloseTo(2 / PERSONAL_CORES)
    expect(busy(pc(2), true)).toBeCloseTo(2 / 18)
    expect(busy(c('srv', 2, 18))).toBeCloseTo(2 / 18) // a server: every core
    // A desktop at load 3 no longer beats a 4-core server at load 2 for its 18 idle cores.
    expect(pickMachine([c('vps', 2, 4, 0, true), pc(3)])!.pick.id).toBe('vps')
  })
})

// 2026-12-17, 05:00 (« where does it all land? there are a lot of sessions »): the owner's desktop ran 11
// sessions at load 47-52 on 18 cores with 2 GB free; the always-on 12-core server had none, load 0, 42 GB free; the
// preferred 4-core server sat at load 4.8 to 8.8. A machine over the cores it lends never takes new work while another
// machine has room.
describe('a machine over its cores (2026-12-17)', () => {
  const vps = (load: number, working = 6) => c('vps', load, 4, working, true, 10_000)
  const desk = (load = 50, lent?: number) => ({ ...c('desk', load, 18, 11, false, 2000), cap: { load, cores: 18, memMb: 2000, personal: true, hot: false, ...(lent ? { lent } : {}) } })
  const big = (load = 0, clone = false) => ({ ...c('big', load, 12, 0, false, 42_000), ...(clone ? { clone: true } : {}) })

  it("tonight's numbers: the idle server takes it, never the drowning desktop nor the preferred server over its cores", () => {
    const r = pickMachine([vps(4.8), desk(), big()], 'vps')!
    expect(r.pick.id).toBe('big')
    expect(r.full).toBe(false)
    expect(r.why).toMatch(/^default machine vps has no room, least busy, saturated machines skipped: big load 0\/12 cores/)
    expect(r.why).toContain('vps no room, load 4.8/4 cores')
    expect(r.why).toContain('desk saturated, load 50/18 cores (personal computer)')
    // The preferred server even hotter (load 8.8): the same.
    expect(pickMachine([vps(8.8), desk(), big()], 'vps')!.pick.id).toBe('big')
    // Balanced: the same.
    expect(pickMachine([vps(4.8), desk(), big()])!.pick.id).toBe('big')
  })

  it('over its cores but not saturated: still skipped while another machine has room, even one that must clone the repo', () => {
    // The desktop at load 15 lends 4 cores: over them, not saturated (1.5 × 18 = 27).
    const pc15 = desk(15)
    expect(hot(pc15)).toBe(false)
    expect(roomy(pc15)).toBe(false)
    expect(pickMachine([pc15, big(0, true)])!.pick.id).toBe('big')
    // A server over its own cores: the same.
    expect(pickMachine([c('box', 9, 8, 2, true), big(0, true)])!.pick.id).toBe('big')
    // Short of memory: no room either.
    expect(roomy(c('box', 0.5, 8, 0, false, 1500))).toBe(false)
  })

  it('the preferred machine keeps its place when it has room, and when nobody else has any', () => {
    expect(pickMachine([vps(3), desk(), big()], 'vps')!.pick.id).toBe('vps')
    // Every machine over its cores, none saturated: the preferred one, not « every machine is full ».
    const r = pickMachine([vps(4.8), big(13)], 'vps')!
    expect(r).toMatchObject({ full: false, pick: { id: 'vps' } })
    // Without a preference: the least busy of them, not full either.
    expect(pickMachine([c('a', 5, 4), c('b', 9, 8)])).toMatchObject({ full: false, pick: { id: 'b' } })
  })

  it('a WEEVILS_GENTLE cap: judged on the cores it lends its sessions', () => {
    // cores:6 on the 18-core desktop: load 10 is over 1.5 × 6, saturated.
    expect(seats(desk(3, 6))).toBe(4)
    expect(seats({ ...big(), cap: { load: 0, cores: 12, memMb: 42_000, lent: 6 } })).toBe(6)
    expect(hot(desk(10, 6))).toBe(true)
    expect(hot(desk(10))).toBe(false)
    expect(pickMachine([desk(10, 6), big(0, true)])!.pick.id).toBe('big')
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

const remote = (id: string, online: boolean, o: { load?: number; cores?: number; repos?: string[]; logged?: boolean; hot?: boolean; personal?: boolean; clone?: (body: { origin: string; repo: string }) => unknown; sessions?: string[] } = {}) => ({
  id,
  online,
  snap: online ? { machines: [{ id, claude: { installed: true, logged: o.logged ?? true } }], sessions: [], projects: (o.repos ?? []).map((r) => ({ id: r, repos: [r], where: { [r]: id } })) } : null,
  machineId: () => id,
  ghost: () => false,
  has: (sid: string) => !!o.sessions?.includes(sid),
  offlineRows: () => [],
  call: vi.fn(async (method: string, p: string, body?: any) => {
    if (method === 'GET' && p === '/api/jobs/capacity') return { cores: o.cores ?? 8, load: o.load ?? 0.3, memMb: 12000, ...(o.hot !== undefined ? { hot: o.hot } : {}), ...(o.personal ? { personal: true } : {}) }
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
    // The engines the person connected here go with it: that machine takes them (server/ai-consent.ts takeFromMain).
    expect(pc.call).toHaveBeenCalledWith('POST', '/api/sessions', expect.objectContaining({ machineId: 'kusaila', text: 'job', connected: ['claude', 'codex'] }))
    expect(mux.spawnWv).not.toHaveBeenCalled()
  })

  it('a signed-in peer refusing the engine before launch yields to the next connected machine', async () => {
    const { providerUnavailable } = await import('./provider.ts')
    const first = remote('first', true)
    const second = remote('second', true, { load: 1 })
    w.remotes = [first, second] as any
    first.call.mockResolvedValueOnce({ cores: 8, load: 0, memMb: 9000 })
      .mockRejectedValueOnce(Object.assign(new Error(providerUnavailable('claude')), { status: 409 }))
    const result = await w.create({ projectId: '', tool: 'claude', text: 'job' })
    expect(result.id).toBe('on-second')
    expect(first.call.mock.calls.filter(([m]) => m === 'POST')).toHaveLength(1)
    expect(mux.spawnWv).not.toHaveBeenCalled()
  })

  it('Off checks live placement even when the last seat estimate is full', async () => {
    const { TempoService } = await import('./tempo-service.ts')
    const dir = fs.mkdtempSync(path.join(DATA_DIR, 'placement-'))
    const svc = w.tempo = new TempoService({ dir, sessions: () => [], projects: () => [],
      accounts: async () => [{ provider: 'claude', id: '', plan: 'Max 20x', reads: [{ window: 'week', pct: 81, resetsAt: null, at: Date.now() }] }],
      machines: async () => [{ id: 'server', name: 'Server', online: true, cores: 2, memGb: 8, gentle: false, working: 4, hot: true }],
    }, {})
    await svc.tick()
    await svc.setMode('off')
    heat.hot = true
    w.remotes = [remote('busy', true, { hot: true })] as any
    const input = { projectId: '', tool: 'claude' as const, text: 'job', from: 'weevboss' }
    await expect(w.create(input)).rejects.toMatchObject({ status: 429 })
    w.remotes = [remote('free', true, { hot: false })] as any
    await expect(w.create(input)).resolves.toMatchObject({ id: 'on-free' })
    expect(mux.spawnWv).not.toHaveBeenCalled()
  })

  it('never repeats an uncertain start and waits if every machine is hot', async () => {
    const first = remote('first', true)
    w.remotes = [first] as any
    first.call.mockResolvedValueOnce({ cores: 8, load: 0, memMb: 9000 }).mockRejectedValueOnce(new Error('connection lost'))
    await expect(w.create({ projectId: '', tool: 'claude', text: 'job' })).rejects.toThrow('connection lost')
    heat.hot = true
    w.remotes = [remote('busy', true, { hot: true })] as any
    await expect(w.create({ projectId: '', tool: 'claude', text: 'job' })).rejects.toMatchObject({ status: 429 })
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

describe('the preferred machine, wired (2026-12-07)', () => {
  const before = process.env.WEEVILS_PLACEMENT
  afterEach(() => {
    if (before === undefined) delete process.env.WEEVILS_PLACEMENT
    else process.env.WEEVILS_PLACEMENT = before
  })

  it('prefer:<machine> sends a session nobody placed there while it has room', async () => {
    process.env.WEEVILS_PLACEMENT = 'prefer:srv'
    here.cap = { ...here.cap, load: 0, cores: 18 }
    const srv = remote('srv', true, { load: 2, cores: 4, hot: false })
    w.remotes = [srv] as any
    const r = await w.create({ projectId: '', tool: 'claude', text: 'job' })
    expect(r).toMatchObject({ id: 'on-srv', machine: 'srv' })
    expect(r.why).toMatch(/^default machine: srv/)
  })

  it('a machine asked (--on) still wins over the preferred one', async () => {
    process.env.WEEVILS_PLACEMENT = 'prefer:srv'
    const srv = remote('srv', true, { load: 0, cores: 4 })
    const box = remote('box', true, { load: 7, cores: 8 })
    w.remotes = [srv, box] as any
    expect(await w.create({ projectId: '', tool: 'claude', text: 'there', machineId: 'box' })).toEqual({ id: 'on-box' })
    expect(srv.call).not.toHaveBeenCalled()
  })

  it('a burst of 3 through placeSession spreads: the sessions just placed count before they show as working', async () => {
    delete process.env.WEEVILS_PLACEMENT
    here.cap = { ...here.cap, load: 2, cores: 4 }
    const desk = remote('desk', true, { load: 0.5, cores: 18, hot: false, personal: true })
    w.remotes = [desk] as any
    const where: string[] = []
    for (let i = 0; i < 3; i++) where.push((await w.placeSession('claude', undefined))!.name)
    expect(new Set(where).size).toBe(2)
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

  it('this machine lends 2 of its 4 cores (WEEVILS_GENTLE cores:2): judged on them, it says saturated and the work goes on', async () => {
    const before = process.env.WEEVILS_GENTLE
    process.env.WEEVILS_GENTLE = 'cores:2'
    try {
      const { capHere } = await import('./machine-cap.ts')
      here.cap = { ...here.cap, load: 3.5 }
      expect(capHere()).toMatchObject({ lent: 2, hot: true })
      const box = remote('box', true, { load: 0.4, cores: 12 })
      w.remotes = [box] as any
      expect(await w.create({ projectId: '', tool: 'claude', text: 'job' })).toMatchObject({ id: 'on-box', machine: 'box' })
      process.env.WEEVILS_GENTLE = 'off'
      expect(capHere().hot).toBe(false)
      expect(capHere()).not.toHaveProperty('lent')
    } finally {
      if (before === undefined) delete process.env.WEEVILS_GENTLE
      else process.env.WEEVILS_GENTLE = before
    }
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
