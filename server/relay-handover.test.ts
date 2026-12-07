// The relay end to end, as a user lives it (reported 2026-12-01 to 12-06): weevboss works on Claude, Claude's 5-hour
// window runs out, weevboss carries on through Codex and comes back to Claude when the window resets. The real Relay
// decides (server/relay.ts, its quota read faked at 100 % then 10 %), the real weevilsd routes (server/core.ts, turn
// mode, as every install runs it); tmux is faked, its screens are the ones recorded live on Codex 0.167.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { QuotaInfo } from '../shared/infra.ts'

const mux = vi.hoisted(() => ({
  killWv: vi.fn(async (_name: string) => {}),
  setOpt: vi.fn(async (..._a: unknown[]) => {}),
  listWv: vi.fn(async () => [] as unknown[]),
  sendKey: vi.fn(async (_name: string, _key: string) => {}),
  sendText: vi.fn(async (_name: string, _text: string, _submit?: string) => {}),
  capture: vi.fn(async (_name: string) => ''),
  spawnWv: vi.fn(async (..._a: unknown[]) => {}),
}))
vi.mock('./mux.ts', async (orig) => ({ ...(await orig<typeof import('./mux.ts')>()), ...mux }))
vi.mock('./setup.ts', async (orig) => ({ ...await orig<typeof import('./setup.ts')>(), claudeLogged: () => true }))
vi.mock('./provider.ts', async (orig) => ({ ...await orig<typeof import('./provider.ts')>(), preferredTool: () => 'claude' }))
vi.mock('./voicepipe.ts', () => ({ keepWarm() {}, warmCues() {} }))
vi.mock('./fast.ts', () => ({ setCartesiaVoice() {} }))
vi.mock('./titles.ts', async (orig) => ({ ...(await orig<typeof import('./titles.ts')>()), llmTitles: async () => [] }))
process.env.WEEVILS_ORCHESTRATOR = '1'
process.env.WEEVILS_BOSS_PROACTIVE = '0'
const { Weevils } = await import('./core.ts')
const { Relay } = await import('./relay.ts')
const { BOSS_DIR } = await import('./boss-turns.ts')
const { ORCH_DIR } = await import('./config.ts')
const { handovers } = await import('../shared/engines.ts')
const { OutboxDeferred } = await import('./outbox.ts')
type Transcript = import('./transcripts.ts').Transcript

const FIX = path.join(import.meta.dirname, '..', 'test', 'fixtures', 'terminal')
const STUCK = fs.readFileSync(path.join(FIX, 'codex-history-13-paste-placeholder-and-typed-tail-unsent.txt'), 'utf8')
const EMPTY = '\n› Ask Codex to do anything\n\n  GPT-6.2-Sol high · ~/.local/share/weevils/orchestrateur\n  ← for agents · ? for shortcuts'
const HOUR = 3600_000

let w: any
let relay: InstanceType<typeof Relay>
let percent = 40
const START = Date.parse('2026-12-06T16:50:00Z')
let now = START
const resetAt = () => Date.parse('2026-12-06T19:00:00Z')
const quota = async (): Promise<QuotaInfo> => ({ ok: true, at: now, windows: [{ kind: 'session', label: '5h', percent, resetsAt: resetAt() }] } as unknown as QuotaInfo)
const spawned: { tool: string; command: string[] }[] = []
const add = (t: Partial<Transcript> & { id: string }) => {
  const full = { tool: 'claude', file: `/nowhere/${t.id}.jsonl`, cwd: ORCH_DIR, openedAt: now, lastActivityAt: now, workStartedAt: null, phase: 'idle', messages: [], subagents: [], offset: 0, partial: '', queued: [], ...t } as Transcript
  w.store.byFile.set(full.file, full)
  return full
}

beforeEach(async () => {
  now = START
  vi.useFakeTimers({ now })
  fs.rmSync(BOSS_DIR, { recursive: true, force: true })
  for (const f of Object.values(mux)) f.mockReset()
  mux.capture.mockResolvedValue('')
  mux.listWv.mockResolvedValue([])
  spawned.length = 0
  percent = 40
  w = new Weevils()
  vi.spyOn(w, 'sessions').mockImplementation(() => [])
  vi.spyOn(w, 'ledgerTick').mockResolvedValue(undefined)
  vi.spyOn(w, 'keepSpare').mockImplementation(() => undefined)
  vi.spyOn(w.bossTurns, 'prewarm').mockResolvedValue(undefined)
  vi.spyOn(w, 'spawn').mockImplementation(async (...a: unknown[]) => {
    const [tool, cwd, title, command, sessionId] = a as [string, string, string, string[], string | undefined]
    spawned.push({ tool, command })
    const name = `wv-orchestrateur-${spawned.length}`
    w.panes.push({ name, tool, sessionId, title, cwd, createdAt: Date.now() })
    return name
  })
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wv-relay-e2e-')), 'relay.json')
  relay = new Relay(w.relayHost(), { quota, codexReady: () => true, write: async () => 'plan', git: async () => '', probe: async () => true, now: () => now }, file)
  relay.set({ mode: 'auto' })
  w.relay = relay
  await vi.advanceTimersByTimeAsync(10)
})
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks() })

it('Claude runs out with a message waiting: Codex answers it, on its strongest setting, then Claude takes the thread back', async () => {
  // weevboss on Claude; a message of the person waits for its turn.
  await relay.tick(now)
  expect(relay.bossTool('claude')).toBe('claude')
  w.bossTurns.enqueue('What is left on the shop app?')

  // The 5-hour window is full: the relay opens the episode (no word in the thread) and weevboss goes to Codex.
  percent = 100
  now += 5 * 60_000
  vi.setSystemTime(now)
  await relay.tick(now)
  expect(relay.episode()?.kind).toBe('limit')
  expect(relay.bossTool('claude')).toBe('codex')

  // The waiting message goes to Codex at once, never to a Claude turn that would be refused.
  await w.pumpTurns()
  expect(spawned.map((s) => s.tool)).toEqual(['codex'])
  const command = spawned[0].command
  expect(command[0]).toBe('codex')
  expect(command).toContain('model_reasoning_effort="high"')
  expect(command.at(-1)).toMatch(/^What is left on the shop app\?/)
  expect(w.bossTurns.queue).toHaveLength(0)

  // Codex is linked; the next message is pasted into its input box. Its Enter gets lost in the paste (the recorded
  // screen): weevils presses Enter again, never retypes, and the message is received once.
  const codex = add({ id: 'cx', tool: 'codex', messages: [{ id: 'c1', role: 'user', text: 'What is left on the shop app?', at: now }, { id: 'c2', role: 'assistant', text: 'The checkout test and the README.', at: now + 20_000 }] })
  w.panes[0].sessionId = 'cx'
  relay.setBoss({ ...relay.boss!, sessionId: 'cx' })
  add({ id: 'claude-turn', messages: [{ id: 'u0', role: 'user', text: 'Start the shop app review', at: now - HOUR }, { id: 'a0', role: 'assistant', text: 'Reviewing it now.', at: now - HOUR + 30_000 }], lastActivityAt: now - HOUR })
  w.orchestratorId = 'claude-turn'
  w.bossTurns.s.turns.push('claude-turn')
  now += 60_000
  vi.setSystemTime(now)
  mux.capture.mockResolvedValue(EMPTY)
  mux.sendText.mockImplementation(async () => { mux.capture.mockResolvedValue(STUCK) })
  mux.sendKey.mockImplementation(async (_p, key) => {
    if (key !== 'enter') return
    mux.capture.mockResolvedValue(EMPTY)
    codex.messages.push({ id: 'c3', role: 'user', text: 'And the README? Rewrite the install part, it is far too long for a phone.', at: Date.now() })
  })
  const sent = w.sendMain('And the README? Rewrite the install part, it is far too long for a phone.')
  await vi.advanceTimersByTimeAsync(20_000)
  expect(await sent).toEqual({ id: 'cx' })
  expect(mux.sendText).toHaveBeenCalledTimes(1)
  expect(mux.sendKey.mock.calls.map((c) => c[1])).toEqual(['enter'])
  expect(spawned).toHaveLength(1)

  // The thread: Claude's reply, then Codex's; the app names the engine once, where it changed.
  codex.messages.push({ id: 'c4', role: 'assistant', text: 'Rewritten: three lines now.', at: Date.now() })
  codex.lastActivityAt = Date.now()
  w.bump()
  const main = w.snapshot().main as import('../shared/api.ts').Message[]
  expect(main.filter((m) => m.role === 'assistant').map((m) => m.engine)).toEqual(['claude', 'codex', 'codex'])
  expect([...handovers(main).values()]).toEqual(['codex'])
  expect(main.map((m) => m.text).join(' ')).not.toMatch(/switch|relay|unknown|retry/i)

  // The window resets: the relay closes the episode, the next message is a Claude turn, told what Codex said.
  percent = 10
  now = resetAt() + 60_000
  vi.setSystemTime(now)
  await relay.tick(now)
  expect(relay.episode()).toBeUndefined()
  expect(relay.bossTool('claude')).toBe('claude')
  vi.spyOn(w, 'bossWorking').mockReturnValue(false)
  const enqueue = vi.spyOn(w.bossTurns, 'enqueue')
  await w.sendMain('Thanks, what next?')
  expect(enqueue).toHaveBeenCalledTimes(1)
  const back = String(enqueue.mock.calls[0][0])
  expect(back).toMatch(/^Thanks, what next\?/)
  expect(back).toContain('Rewritten: three lines now.')
  // Codex's pane is left as it is (it may still own work); nothing was killed.
  expect(mux.killWv).not.toHaveBeenCalled()
})

it('Codex not really signed in: weevboss never hands the thread to it, the message waits for Claude instead', async () => {
  const off = new Relay(w.relayHost(), { quota, codexReady: () => false, write: async () => 'plan', git: async () => '', probe: async () => true, now: () => now }, path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wv-relay-e2e-')), 'relay.json'))
  percent = 100
  off.set({ mode: 'auto' })
  w.relay = off
  await vi.advanceTimersByTimeAsync(10)
  await off.tick(now)
  expect(off.episode()?.kind).toBe('limit')
  expect(off.bossTool('claude')).toBeNull()
  // Kept and deferred (« your message is saved and waiting »), never typed into an engine that cannot answer.
  await expect(w.sendMain('Are you there?')).rejects.toBeInstanceOf(OutboxDeferred)
  expect(spawned).toHaveLength(0)
})
