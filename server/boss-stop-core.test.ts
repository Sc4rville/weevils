// weevboss's stop sign (POST /api/main/stop → core.stopMain): every turn still running ends, not only the newest; a
// turn being prepared when the sign was tapped ends once started; a message of the person's after it still goes.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const mux = vi.hoisted(() => ({
  killWv: vi.fn(async (_name: string) => {}),
  setOpt: vi.fn(async (..._a: unknown[]) => {}),
  listWv: vi.fn(async () => [] as unknown[]),
  sendKey: vi.fn(async (..._a: unknown[]) => {}),
  sendText: vi.fn(async (..._a: unknown[]) => {}),
  capture: vi.fn(async () => ''),
}))
vi.mock('./mux.ts', async (orig) => ({ ...(await orig<typeof import('./mux.ts')>()), ...mux }))
vi.mock('./pump.ts', async (orig) => ({ ...await orig<typeof import('./pump.ts')>(), pumpCall: vi.fn(async () => ({})), pumpAlive: () => true }))
vi.mock('./setup.ts', async (orig) => ({ ...await orig<typeof import('./setup.ts')>(), claudeLogged: () => true }))
vi.mock('./provider.ts', async (orig) => ({ ...await orig<typeof import('./provider.ts')>(), preferredTool: () => 'claude' }))
vi.mock('./voicepipe.ts', () => ({ keepWarm() {}, warmCues() {} }))
process.env.WEEVILS_ORCHESTRATOR = '1'
process.env.WEEVILS_BOSS_PROACTIVE = '0'
const { Weevils } = await import('./core.ts')
const { BOSS_DIR } = await import('./boss-turns.ts')
const { ORCH_DIR, HOME } = await import('./config.ts')
import fs from 'node:fs'
import path from 'node:path'

let w: any
const pane = (name: string, sessionId: string, cwd = ORCH_DIR) => ({ name, sessionId, cwd, tool: 'claude', title: 'weevboss' })
const asTurn = (id: string) => w.bossTurns.s.turns.push(id)

beforeEach(() => {
  fs.rmSync(BOSS_DIR, { recursive: true, force: true })
  mux.killWv.mockClear()
  w = new Weevils()
  vi.spyOn(w, 'sessions').mockImplementation(() => [])
  vi.spyOn(w, 'bossWorking').mockReturnValue(false)
  vi.spyOn(w, 'ledgerTick').mockResolvedValue(undefined)
  vi.spyOn(w, 'keepSpare').mockImplementation(() => undefined)
  vi.spyOn(w.bossTurns, 'prewarm').mockResolvedValue(undefined)
})
afterEach(() => vi.restoreAllMocks())

it('ends every weevboss turn still running, never a session of a project', async () => {
  asTurn('older'); asTurn('newer')
  w.orchestratorId = 'newer'
  w.panes = [pane('wv-orchestrateur-a', 'older'), pane('wv-orchestrateur-b', 'newer'), pane('wv-demo-c', 'work', path.join(HOME, 'projects', 'demo'))]
  expect(await w.stopMain()).toBe(true)
  expect(mux.killWv.mock.calls.map((c) => c[0]).sort()).toEqual(['wv-orchestrateur-a', 'wv-orchestrateur-b'])
  expect(w.panes.map((p: { name: string }) => p.name)).toEqual(['wv-demo-c'])
})

it('a turn being prepared when the sign was tapped ends as soon as it has started', async () => {
  w.bossTurns.enqueue('look at the landing page')
  vi.spyOn(w, 'spawn').mockImplementation(async (...a: unknown[]) => {
    w.panes.push(pane('wv-orchestrateur-x', String(a[4])))
    await w.stopMain() // tapped while it starts: nothing to end yet
    return 'wv-orchestrateur-x'
  })
  await w.pumpTurns()
  expect(mux.killWv.mock.calls).toEqual([['wv-orchestrateur-x']])
  expect(w.panes).toEqual([])
})

it('after a stop, a message from the person still starts a turn at once', async () => {
  const spawn = vi.spyOn(w, 'spawn').mockImplementation(async () => 'wv-orchestrateur-y')
  await w.stopMain()
  w.bossTurns.enqueue('and the other one?')
  await w.pumpTurns()
  expect(spawn).toHaveBeenCalledTimes(1)
  expect(mux.killWv).not.toHaveBeenCalled()
})
