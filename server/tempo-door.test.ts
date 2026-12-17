// Tempo's door (core.ts create, tempoAdmit): every new agent goes through it on the main machine. An agent or weevboss
// starts under the mode's line with the model of Tempo's table; the person's own start passes in every mode; a Hold
// repo starts nothing but their word; a held start answers 429 in the mode's words. /fast needs the money cap.
import fs from 'node:fs'
import os from 'node:os'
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
const { DATA_DIR } = await import('./config.ts')
const { OutboxDeferred, OutboxError } = await import('./outbox.ts')
const { TempoService } = await import('./tempo-service.ts')

const NOW = Date.now()
const remote = () => ({
  id: 'vps',
  online: true,
  snap: { machines: [{ id: 'vps' }], sessions: [], projects: [] },
  machineId: () => 'vps',
  ghost: () => false,
  offlineRows: () => [],
  call: vi.fn(async () => ({ id: 'new-session' })),
})
const tempo = async (week = 20) => {
  const t = new TempoService({
    dir: fs.mkdtempSync(path.join(os.tmpdir(), 'tempo-door-')),
    accounts: async () => [{ provider: 'claude', id: '', plan: 'Max 20x', reads: [{ window: 'week', pct: week, resetsAt: NOW + 3 * 86400_000, at: NOW }] }],
    machines: async () => [{ id: 'vps', name: 'VPS', online: true, cores: 16, memGb: 64, gentle: false, working: 0, hot: false }],
    sessions: () => [],
    projects: () => [{ id: 'divers', name: 'divers' }],
  }, {})
  await t.tick()
  return t
}

let w: InstanceType<typeof Weevils>
let r: ReturnType<typeof remote>
beforeEach(() => {
  fs.rmSync(path.join(DATA_DIR, 'state.json'), { force: true })
  w = new Weevils()
  r = remote()
  w.remotes = [r] as any
  mux.spawnWv.mockClear()
})

describe('Tempo’s door', () => {
  it('an agent’s start gets the model and effort of Tempo’s table for its kind; a named model always wins', async () => {
    w.tempo = await tempo()
    await w.create({ projectId: 'divers', tool: 'claude', text: 'refactor', machineId: 'vps', from: 'weevboss', kind: 'hard' })
    expect(r.call).toHaveBeenLastCalledWith('POST', '/api/sessions', expect.objectContaining({ model: 'opus', effort: 'high' }))
    await w.tempo.setMode('turbo')
    await w.create({ projectId: 'pli', tool: 'claude', text: 'design', machineId: 'vps', from: 'weevboss', kind: 'hard' })
    expect(r.call).toHaveBeenLastCalledWith('POST', '/api/sessions', expect.objectContaining({ model: 'fable' }))
    await w.tempo.setMode('max')
    await w.create({ projectId: 'site', tool: 'claude', text: 'small fix', machineId: 'vps', from: 'weevboss', kind: 'light', model: 'haiku' })
    expect(r.call).toHaveBeenLastCalledWith('POST', '/api/sessions', expect.objectContaining({ model: 'haiku', effort: 'low' }))
  })

  it('the person’s own start keeps their usual model and passes in every mode, Pause and a Hold repo included', async () => {
    w.tempo = await tempo()
    await w.tempo.setMode('pause')
    await w.tempo.setPriority('divers', 'hold')
    await w.create({ projectId: 'divers', tool: 'claude', text: 'hello', machineId: 'vps' })
    const body = (r.call.mock.calls.at(-1) as unknown[])[2] as Record<string, unknown>
    expect(body.model).toBeUndefined()
  })

  it('a held start answers 429 in the mode’s words and nothing starts: Pause, a Hold repo, the line reached', async () => {
    w.tempo = await tempo()
    await w.tempo.setPriority('divers', 'hold')
    const hold = await w.create({ projectId: 'divers', tool: 'claude', text: 'go', machineId: 'vps', from: 'weevboss' }).catch((e) => e)
    expect(hold).toBeInstanceOf(OutboxDeferred)
    expect(hold.status).toBe(429)
    expect(hold.message).toMatch(/Start now/)
    await w.tempo.setMode('pause')
    const pause = await w.create({ projectId: 'pli', tool: 'claude', text: 'go', machineId: 'vps', from: 'claude' }).catch((e) => e)
    expect(pause.message).toMatch(/paused/)
    w.tempo = await tempo(55)
    const line = await w.create({ projectId: 'pli', tool: 'claude', text: 'go', machineId: 'vps', from: 'weevboss' }).catch((e) => e)
    expect(line.message).toMatch(/subscription has room/)
    expect(r.call).not.toHaveBeenCalled()
    expect(mux.spawnWv).not.toHaveBeenCalled()
  })

  it('a start that fails after its admission gives its booking back', async () => {
    w.tempo = await tempo()
    r.call.mockRejectedValueOnce(new Error('tunnel down'))
    await expect(w.create({ projectId: 'divers', tool: 'claude', text: 'go', machineId: 'vps', from: 'weevboss' })).rejects.toThrow(/tunnel/)
    // The step it took is back: the next start is admitted at once.
    await w.create({ projectId: 'divers', tool: 'claude', text: 'go', machineId: 'vps', from: 'weevboss' })
    expect(r.call).toHaveBeenCalledTimes(2)
  })

  it('fast mode is billed outside the plan: refused while the month’s money cap is 0, « /fast off » always passes', async () => {
    w.tempo = await tempo()
    const e = await w.command('any', '/fast').catch((x) => x)
    expect(e).toBeInstanceOf(OutboxError)
    expect(e.status).toBe(402)
    expect(e.message).toMatch(/money cap/)
    const off = await w.command('any', '/fast off').catch((x) => x)
    expect(off?.status).not.toBe(402)
  })
})
