// « weevils new|do --on <machine> » : a session asked on a machine starts there or nowhere. An unknown or offline
// machine is refused in a sentence, never replaced by this one (2026-11-30: « --on kusaila » started on the VPS).
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mux = vi.hoisted(() => ({
  sendText: vi.fn(async () => {}),
  sendKey: vi.fn(async () => {}),
  capture: vi.fn(async () => ''),
  spawnWv: vi.fn(async () => {}),
  killWv: vi.fn(async () => {}),
  listWv: vi.fn(async () => [] as unknown[]),
  setOpt: vi.fn(async () => {}),
}))
vi.mock('./mux.ts', async (orig) => ({ ...(await orig<typeof import('./mux.ts')>()), ...mux }))
vi.mock('./voicepipe.ts', () => ({ keepWarm() {}, warmCues() {} }))
vi.mock('./fast.ts', () => ({ setCartesiaVoice() {} }))
vi.mock('./titles.ts', async (orig) => ({ ...(await orig<typeof import('./titles.ts')>()), llmTitles: async () => [] }))

const { Weevils } = await import('./core.ts')
const { DATA_DIR, MACHINE } = await import('./config.ts')
const { OutboxError } = await import('./outbox.ts')

const remote = (id: string, online: boolean, name = id) => ({
  id,
  online,
  snap: online ? { machines: [{ id: name, claude: { installed: true, logged: true }, codex: { installed: true, logged: false } }], sessions: [], projects: [] } : null,
  machineId: () => name,
  ghost: () => false,
  offlineRows: () => [],
  call: vi.fn(async () => ({ id: `on-${id}` })),
})

let w: InstanceType<typeof Weevils>
beforeEach(() => {
  fs.rmSync(path.join(DATA_DIR, 'state.json'), { force: true })
  w = new Weevils()
  mux.spawnWv.mockClear()
})

describe('a session started --on a machine', () => {
  it('goes to that machine, by its id or the name its rows carry', async () => {
    const k = remote('kusaila', true)
    const pc = remote('laptop-1', true, 'pc')
    w.remotes = [k, pc] as any
    expect(await w.create({ projectId: 'divers', tool: 'claude', text: 'hello', machineId: 'kusaila' })).toEqual({ id: 'on-kusaila' })
    expect(k.call).toHaveBeenCalledWith('POST', '/api/sessions', expect.objectContaining({ projectId: 'divers', machineId: 'kusaila', text: 'hello' }))
    expect(await w.create({ projectId: '', tool: 'claude', text: 'job', machineId: 'pc' })).toEqual({ id: 'on-laptop-1' })
    expect(mux.spawnWv).not.toHaveBeenCalled()
  })

  it('uses the signed-in engine there even if the requested one has past sessions', async () => {
    const box = remote('box', true)
    box.snap!.sessions.push({ tool: 'codex' } as never)
    w.remotes = [box] as any
    await w.create({ projectId: '', tool: 'codex', effort: 'high', text: 'test', machineId: 'box' })
    expect(box.call).toHaveBeenCalledWith('POST', '/api/sessions', expect.objectContaining({ machineId: 'box', tool: 'claude', effort: undefined }))
    expect(mux.spawnWv).not.toHaveBeenCalled()
  })

  it('neither signed in: offers a sign-in on that machine without starting anything', async () => {
    const box = remote('box', true)
    box.snap!.machines[0].claude.logged = false
    w.remotes = [box] as any
    const say = vi.fn()
    w.setup = { flags: () => undefined, messages: () => [], say } as never
    await expect(w.create({ projectId: '', tool: 'codex', text: 'test', machineId: 'box' })).rejects.toMatchObject({ status: 409 })
    expect(say).toHaveBeenCalledWith(expect.stringContaining('](/#do=claude.box)'), true)
    expect(box.call).not.toHaveBeenCalled()
    expect(mux.spawnWv).not.toHaveBeenCalled()
  })

  it('an unknown machine is refused with the known ones named, nothing starts here', async () => {
    w.remotes = [remote('kusaila', true)] as any
    const e = await w.create({ projectId: 'divers', tool: 'claude', text: 'hello', machineId: 'kusiala' }).catch((x) => x)
    expect(e).toBeInstanceOf(OutboxError)
    expect(e.status).toBe(404)
    expect(e.message).toContain('kusiala')
    expect(e.message).toContain(`${MACHINE.id}, kusaila`)
    expect(mux.spawnWv).not.toHaveBeenCalled()
  })

  it('an offline machine is refused, never replaced by this one', async () => {
    const k = remote('kusaila', false)
    w.remotes = [k] as any
    const e = await w.create({ projectId: '', tool: 'codex', text: 'job', machineId: 'kusaila' }).catch((x) => x)
    expect(e).toBeInstanceOf(OutboxError)
    expect(e.status).toBe(409)
    expect(e.message).toMatch(/kusaila is offline/)
    expect(k.call).not.toHaveBeenCalled()
    expect(mux.spawnWv).not.toHaveBeenCalled()
  })

  it('this machine, named by its id, is not a remote', () => {
    w.remotes = [remote('kusaila', true)] as any
    expect(w.startOn(MACHINE.id)).toBeUndefined()
  })
})
