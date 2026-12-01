// « weevils run --on <machine> -- <command> »: one command on any connected machine, no session (2026-12-01: weevboss
// started a whole session on the PC just to open an app there).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { desktopEnv, runHere, runText, runWait } from './run-on.ts'

const dirs: string[] = []
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.homedir(), '.wv-run-test-'))
  dirs.push(d)
  return d
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})

describe('runHere', () => {
  it('runs in a login shell in the home folder and gives the output and exit code', async () => {
    const r = await runHere('pwd; echo oops >&2; exit 3', tmp(), 10, {})
    expect(r.code).toBe(3)
    expect(r.out).toContain(os.homedir())
    expect(r.out).toContain('oops')
  })

  it('a program still running after the wait is left running, its pid said, and keeps its output file', async () => {
    const d = tmp()
    const r = await runHere('echo started; sleep 30', d, 1, {})
    expect(r.code).toBeNull()
    expect(r.out).toContain('started')
    expect(() => process.kill(r.pid!, 0)).not.toThrow()
    process.kill(-r.pid!, 'SIGKILL')
    expect(runText(r, 'kusaila')).toBe(`started\n[still running on kusaila, pid ${r.pid}: left running]`)
  })

  it('the wait stays between 1 s and 10 min, 30 s by default', () => {
    expect(runWait(undefined)).toBe(30)
    expect(runWait('5')).toBe(5)
    expect(runWait(99999)).toBe(600)
    expect(runWait(-1)).toBe(30)
  })
})

describe('desktopEnv', () => {
  it('takes only the desktop variables missing here from the user manager', () => {
    const shown = 'WAYLAND_DISPLAY=wayland-1\nDISPLAY=:0\nPATH=/evil\nSECRET=x\nHYPRLAND_INSTANCE_SIGNATURE=abc'
    expect(desktopEnv(shown, { DISPLAY: ':1' })).toEqual({ WAYLAND_DISPLAY: 'wayland-1', HYPRLAND_INSTANCE_SIGNATURE: 'abc' })
  })
})

// ---------------------------------------------------------------- Weevils.runOn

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

const remote = (id: string, online: boolean) => ({
  id,
  online,
  snap: online ? { machines: [{ id, name: id }], sessions: [], projects: [] } : null,
  machineId: () => id,
  ghost: () => false,
  offlineRows: () => [],
  call: vi.fn(async () => ({ code: 0, out: 'opened\n' })),
})

let w: InstanceType<typeof Weevils>
const safe = process.env.WEEVILS_SAFE
beforeEach(() => {
  fs.rmSync(path.join(DATA_DIR, 'state.json'), { force: true })
  w = new Weevils()
  delete process.env.WEEVILS_SAFE
})
afterEach(() => {
  if (safe === undefined) delete process.env.WEEVILS_SAFE
  else process.env.WEEVILS_SAFE = safe
})

describe('runOn', () => {
  it('goes straight to the machine named, through its link, no session', async () => {
    const pc = remote('kusaila', true)
    w.remotes = [pc] as any
    expect(await w.runOn('kusaila', 'xdg-open ~/Videos/a.mp4', 30)).toEqual({ code: 0, out: 'opened\n', machine: 'kusaila' })
    expect(pc.call).toHaveBeenCalledWith('POST', '/api/run/local', { cmd: 'xdg-open ~/Videos/a.mp4', wait: 30 }, 50_000)
    expect(mux.spawnWv).not.toHaveBeenCalled()
  })

  it('this machine when none is named or it names this one', async () => {
    const pc = remote('kusaila', true)
    w.remotes = [pc] as any
    expect((await w.runOn(undefined, 'echo hi', 10)).out).toBe('hi\n')
    expect((await w.runOn(MACHINE.id, 'echo hi', 10)).machine).toBeTruthy()
    expect(pc.call).not.toHaveBeenCalled()
  })

  it('an offline or unknown machine is refused, never run here instead', async () => {
    w.remotes = [remote('kusaila', false)] as any
    const off = await w.runOn('kusaila', 'touch /tmp/never', 10).catch((x) => x)
    expect(off).toBeInstanceOf(OutboxError)
    expect(off.status).toBe(409)
    const unk = await w.runOn('nope', 'true', 10).catch((x) => x)
    expect(unk.status).toBe(404)
  })

  it('a machine with a weevils from before the command: said in a sentence', async () => {
    const old = remote('kusaila', true)
    old.call.mockRejectedValueOnce(Object.assign(new Error('failed'), { status: 404 }))
    w.remotes = [old] as any
    const e = await w.runOn('kusaila', 'true', 10).catch((x) => x)
    expect(e.status).toBe(409)
    expect(e.message).toMatch(/kusaila runs a weevils too old/)
  })

  it('a machine turned off in Your factory takes nothing', async () => {
    w.remotes = [remote('kusaila', true)] as any
    w.factory.machinesOff = ['kusaila']
    expect((await w.runOn('kusaila', 'true', 10).catch((x) => x)).status).toBe(409)
  })

  it('agents that ask before acting: refused, the job goes to a session that asks', async () => {
    process.env.WEEVILS_SAFE = '1'
    w.remotes = [remote('kusaila', true)] as any
    const e = await w.runOn('kusaila', 'true', 10).catch((x) => x)
    expect(e.status).toBe(403)
    expect(e.message).toMatch(/weevils do --on/)
  })
})
