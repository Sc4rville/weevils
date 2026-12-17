// Tempo's door (core.ts create, tempoAdmit): every new agent goes through it on the main machine. An agent or weevboss
// starts under the mode's line with the model of Tempo's table; the person's own start passes in every mode; a Hold
// repo starts nothing but their word; a held start answers 429 in the mode's words. /fast needs the money cap.
import fs from 'node:fs'
import http from 'node:http'
import { execFile } from 'node:child_process'
import { TEST_LOCAL_TOKEN } from '../test/local-token.ts'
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
const tempo = async (week = 20, reset = NOW + 3 * 86400_000) => {
  const t = new TempoService({
    dir: fs.mkdtempSync(path.join(os.tmpdir(), 'tempo-door-')),
    accounts: async () => [{ provider: 'claude', id: '', plan: 'Max 20x', reads: [{ window: 'week', pct: week, resetsAt: reset, at: NOW }] }],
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
    expect(hold.message).toMatch(/not saved/)
    await w.tempo.setMode('pause')
    const pause = await w.create({ projectId: 'pli', tool: 'claude', text: 'go', machineId: 'vps', from: 'claude' }).catch((e) => e)
    expect(pause.message).toMatch(/not saved/)
    w.tempo = await tempo(99.9)
    const line = await w.create({ projectId: 'pli', tool: 'claude', text: 'go', machineId: 'vps', from: 'weevboss' }).catch((e) => e)
    expect(line.message).toMatch(/not saved/)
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

describe('Session starts from the validated POST /api/sessions input', () => {
  const drain = () => new Promise<void>(resolve => setImmediate(resolve))
  const input = { projectId: 'divers', tool: 'claude', text: 'Private agent brief', machineId: 'vps', from: 'weevboss', ask: 'r1' } as const
  async function setup() {
    const { SessionStarts } = await import('./session-starts.ts')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'starts-'))
    const { Ledger } = await import('./boss-ledger.ts')
    const ledger = w.ledger = new Ledger({ dir, model: async () => '{}', host: {
      sessions: () => [], journal: () => [], turnRunning: () => false, lang: () => 'en', user: () => 'Test',
      detail: async () => { throw Error('unexpected session') },
    } })
    const a = ledger.add('Fix the header')
    const link = vi.spyOn(ledger, 'link')
    w.tempo = await tempo()
    const starts = new SessionStarts(w, dir)
    starts.start()
    return { starts, a, link, notify: () => ledger.add('Another request'), reload: () => new SessionStarts(w, dir) }
  }

  it('retries a saved seat refusal as soon as the stopped Codex session frees it, between machine polls', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    try {
      const { starts, link } = await setup()
      const current = { id: 'previous', tool: 'codex', machineId: 'vps', status: 'working', lastActivityAt: Date.now() }
      const service = w.tempo = new TempoService({
        dir: fs.mkdtempSync(path.join(os.tmpdir(), 'tempo-seats-')),
        accounts: async () => [{ provider: 'claude', id: '', plan: 'Max 20x', reads: [] }, { provider: 'codex', id: '', reads: [] }],
        localMachine: 'vps', sessions: () => [current] as any, projects: () => [],
        machines: async () => [{ id: 'vps', name: 'Server', online: true, cores: 2, memGb: 8, gentle: false, working: 1, hot: false }],
      }, {})
      current.status = 'idle'
      await service.tick()
      const previous = service.admitStart({ repo: 'other', tool: 'codex', word: true })
      if (!previous.ok) throw Error(previous.why)
      service.started(previous.booking, current.id)
      current.status = 'working'
      await expect(w.create(input)).rejects.toThrow(/not saved/)
      expect(starts.box.heldStarts()).toEqual([])
      await expect(starts.create(input)).rejects.toThrow(/frees a place/)
      await drain()
      const [held] = starts.box.heldStarts()
      expect(held.ask).toBe('r1')
      expect(held.error).toContain('Retrying automatically')
      expect(r.call).not.toHaveBeenCalled()
      current.status = 'idle'
      current.lastActivityAt = Date.now() + 1
      await vi.advanceTimersByTimeAsync(5000)
      await drain()
      await drain()
      expect(r.call).toHaveBeenCalledOnce()
      expect(link).toHaveBeenCalledWith('r1', 'new-session')
      expect(starts.box.get(held.messageId)?.status).toBe('delivered')
    } finally { vi.useRealTimers() }
  })

  it('turning Tempo off immediately releases a saved brief above 75% exactly once', async () => {
    const { starts, link } = await setup()
    w.tempo = await tempo(79)
    await w.tempo.setPriority(input.projectId, 'hold')
    await expect(starts.create(input)).rejects.toMatchObject({ status: 429 })
    await drain()
    expect(starts.box.heldStarts()).toHaveLength(1)
    await w.tempo.setMode('off')
    starts.box.recheckStarts()
    await drain()
    await drain()
    expect(starts.box.heldStarts()).toEqual([])
    expect(r.call).toHaveBeenCalledOnce()
    expect(link).toHaveBeenCalledWith('r1', 'new-session')
  })

  it('never promises an automatic retry if saving the receipt fails', async () => {
    const { starts } = await setup()
    await w.tempo!.setMode('pause')
    vi.spyOn(starts.box, 'accept').mockImplementation(() => { throw Error('disk full') })
    await expect(starts.create(input)).rejects.toMatchObject({ status: 503, message: expect.stringContaining('not saved') })
    expect(starts.box.heldStarts()).toEqual([])
  })

  it('weevils new exits 75 only after its start is saved and the same job can be released', async () => {
    const { starts, link } = await setup()
    await w.tempo!.setMode('pause')
    const server = http.createServer(async (req, res) => {
      if (req.url !== '/api/sessions') return res.writeHead(404).end()
      let data = ''
      for await (const chunk of req) data += chunk
      try {
        res.end(JSON.stringify(await starts.request(req, JSON.parse(data), () => 'weevboss')))
      } catch (e) {
        res.writeHead(e instanceof OutboxError ? e.status : 500).end(JSON.stringify({ error: String(e) }))
      }
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    try {
      const port = (server.address() as { port: number }).port
      const env = { PATH: process.env.PATH, HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'cli-home-')), WEEVILS_PORT: String(port), WEEVILS_LANG: 'en', CODEX_THREAD_ID: 'test-boss' }
      const dir = path.join(env.HOME, '.local', 'share', 'weevils')
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, 'local-token'), `X-Weevils-Local: ${TEST_LOCAL_TOKEN}\n`, { mode: 0o600 })
      const result = await new Promise(resolve => execFile('bash', [path.join(import.meta.dirname, 'weevils-cli'), 'new', 'divers', input.text, '--ask', 'r1', '--on', 'vps'], { env },
        (error, _, stderr) => resolve({ code: error?.code, stderr })))
      expect(result).toMatchObject({ code: 75, stderr: expect.stringContaining('paused') })
      const [row] = starts.box.heldStarts()
      expect(row.ask).toBe('r1')
      expect(starts.box.startNow(row.messageId)).toBe(true)
      await drain()
      await drain()
      expect(r.call).toHaveBeenCalledOnce()
      expect(link).toHaveBeenCalledWith('r1', 'new-session')
    } finally { server.close() }
  })

  it('keeps the brief visible across restart and dispatches once within a minute of room, even with cached usage', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    try {
      const { starts, link, reload } = await setup()
      const reset = Date.now() + 25_000
      w.tempo = await tempo(100, reset)
      await expect(starts.create(input)).rejects.toThrow(/20 seconds/)
      await expect(starts.create(input)).rejects.toThrow(/20 seconds/)
      const rows = starts.box.heldStarts()
      expect(rows).toHaveLength(1)
      expect(rows[0].text).toBe('Fix the header')
      await drain()
      vi.clearAllTimers()
      const restored = reload()
      expect(restored.box.heldStarts()).toEqual(rows)
      restored.start()
      await drain()
      await drain()
      await vi.advanceTimersByTimeAsync(20_000)
      await drain()
      expect(r.call).not.toHaveBeenCalled()
      expect(restored.box.heldStarts()).toHaveLength(1)
      await vi.advanceTimersByTimeAsync(20_000)
      await drain()
      await drain()
      expect(Date.now() - reset).toBeLessThan(60_000)
      expect(r.call).toHaveBeenCalledOnce()
      expect(r.call).toHaveBeenCalledWith('POST', '/api/sessions', expect.objectContaining({ text: expect.stringContaining(input.text), model: 'opus' }))
      expect(link).toHaveBeenCalledWith('r1', 'new-session')
      expect(restored.box.heldStarts()).toEqual([])
    } finally { vi.useRealTimers() }
  })

  it.each(['tap', 'now', 'maintenant', 'non, ce n’est pas le bon logo', 'stop, this isn’t the right logo', 'Correction: use the other file', 'start now, my quota resets tomorrow', 'not now', 'pas maintenant', 'dropped'])('honours %s while paused', async action => {
    const { starts, a, link, notify } = await setup()
    await w.tempo!.setMode('pause')
    await expect(starts.create(input)).rejects.toThrow(/paused/)
    const id = starts.box.heldStarts()[0].messageId
    if (action === 'now') {
      expect(w.ledger!.startNow(a.id, 'Start now')).toBe(true)
      expect(a.why).toBe('you-said-now')
    } else if (action === 'tap') {
      expect(starts.box.startNow(id)).toBe(true)
      starts.box.startNow(id)
    } else {
      if (action === 'dropped') a.status = action
      else Object.assign(a, { more: [{ from: 'user', quote: action }] })
      notify()
    }
    await drain()
    await drain()
    const count = ['tap', 'now', 'maintenant', 'non, ce n’est pas le bon logo', 'stop, this isn’t the right logo', 'Correction: use the other file', 'start now, my quota resets tomorrow'].includes(action) ? 1 : 0
    expect(r.call).toHaveBeenCalledTimes(count)
    expect(link).toHaveBeenCalledTimes(count)
    expect(starts.box.heldStarts()).toEqual([])
  })
})
