// weevboss's engine seen from weevilsd (server/core.ts), reported 2026-12-05 by a newcomer on a fresh Mac:
// weevboss's turn goes to the engine the person connected (silently the other one while it is out, with no word in its
// thread), the app is told which one it is actually on (bossEngine), and a fresh install lists none of the old
// conversations found on the machine unless the person asked for them (r996). tmux is simulated.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Tool } from '../shared/api.ts'

vi.hoisted(() => { process.env.WEEVILS_ORCHESTRATOR = '1'; process.env.WEEVILS_BOSS_TURNS = '0' })
const mux = vi.hoisted(() => ({
  sendText: vi.fn(async (_name: string, _text: string) => {}),
  sendKey: vi.fn(async (_name: string, _key: string) => {}),
  capture: vi.fn(async (_name: string) => ''),
  spawnWv: vi.fn(async (..._args: unknown[]) => {}),
  killWv: vi.fn(async (_name: string) => {}),
  listWv: vi.fn(async () => [] as unknown[]),
  setOpt: vi.fn(async (..._args: unknown[]) => {}),
}))
vi.mock('./session-login.ts', async (orig) => ({ ...(await orig<typeof import('./session-login.ts')>()), signedInHere: async () => true }))
vi.mock('./mux.ts', async (orig) => ({ ...(await orig<typeof import('./mux.ts')>()), ...mux }))
vi.mock('./voicepipe.ts', () => ({ keepWarm() {}, warmCues() {} }))
vi.mock('./fast.ts', () => ({ setCartesiaVoice() {} }))
vi.mock('./titles.ts', async (orig) => ({ ...(await orig<typeof import('./titles.ts')>()), llmTitles: async () => [] }))

const { Weevils } = await import('./core.ts')
const { DATA_DIR, HOME, setInstalledAt } = await import('./config.ts')
const { allowAi, forgetAiConsent } = await import('./ai-consent.ts')
const { giveConsent, consentFile } = await import('./weevbook/consent.ts')
const { setLang } = await import('./i18n.ts')
type Transcript = import('./transcripts.ts').Transcript

const NOW = Date.parse('2026-12-05T14:00:00Z')
const MIN = 60_000
const cwd = path.join(HOME, 'projects', 'demo')
fs.mkdirSync(cwd, { recursive: true })

let w: InstanceType<typeof Weevils>
const transcript = (over: Partial<Transcript> = {}): Transcript => {
  const id = over.id ?? 's1'
  return { id, tool: 'claude', file: `/nowhere/${id}.jsonl`, cwd, openedAt: NOW - 20 * MIN, lastActivityAt: NOW - MIN, workStartedAt: null, phase: 'idle', firstPrompt: 'refais le panier', messages: [{ id: `${id}-m0`, role: 'user', text: 'refais le panier', at: NOW - 20 * MIN }], subagents: [], offset: 0, partial: '', queued: [], ...over } as Transcript
}
const add = (t: Transcript) => (w.store.byFile.set(t.file, t), t)
const listed = () => w.sessions(Date.now()).map((s) => s.id).sort()

/** The relay as weevilsd asks it about weevboss: an engine for its turn (bossTool), the sessions' route (executionTool). */
const fakeRelay = (boss: Tool | null, execution: Tool | null = null) => ({
  bossTool: () => boss,
  executionTool: () => execution,
  bossOn: () => boss === 'codex',
  episode: () => undefined,
  boss: undefined,
  setBoss() {},
  takeBossBack: () => undefined,
  peekBossBack: () => undefined,
  retryAt: () => NOW + MIN,
  relayOf: () => undefined,
  relayedBy: () => undefined,
  covers: () => false,
  holds: () => false,
  view: () => ({ mode: 'auto', codex: true, switchAt: 97, plans: [] }),
})

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  for (const f of Object.values(mux)) f.mockReset()
  mux.capture.mockResolvedValue('')
  mux.listWv.mockResolvedValue([])
  fs.rmSync(path.join(DATA_DIR, 'state.json'), { force: true })
  fs.rmSync(consentFile(DATA_DIR), { force: true })
  forgetAiConsent()
  vi.stubEnv('WEEVILS_PROVIDER', '')
  setLang('fr', true)
  w = new Weevils()
})
afterEach(() => {
  forgetAiConsent()
  setInstalledAt(0)
  fs.rmSync(consentFile(DATA_DIR), { force: true })
  vi.unstubAllEnvs()
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('weevboss on the engine the person connected', () => {
  it('Claude out: the turn goes to Codex at once (even when sessions wait for a yes), with no word in the thread', async () => {
    w.relay = fakeRelay('codex', null) as never
    const before = w.snapshot().main.length
    await w.sendMain('où en est le panier ?')
    expect(mux.spawnWv).toHaveBeenCalledOnce()
    const command = (mux.spawnWv.mock.calls[0] as unknown[])[4] as string[]
    expect(command).toContain('codex')
    expect(command).not.toContain('claude')
    // The thread holds nothing but the person's words and weevboss's own: no « Codex prend le relais », no band.
    const said = w.snapshot().main.slice(before).map((m) => m.text).join(' ')
    expect(said).not.toMatch(/relais|relay|Codex|prend la suite|takes over/i)
    expect(w.snapshot().bossEngine).toBe('codex')
  })

  it('the snapshot says which engine weevboss is actually on, and which ones it may be switched to', () => {
    w.relay = fakeRelay('claude', 'claude') as never
    expect(w.snapshot()).toMatchObject({ bossEngine: 'claude', connectedEngines: ['claude', 'codex'] })
  })

  it('fresh install, only Claude connected, Codex asked for in the config: weevboss stays on Claude', () => {
    setInstalledAt(NOW - 10 * MIN)
    allowAi('claude')
    vi.stubEnv('WEEVILS_PROVIDER', 'codex')
    w.relay = undefined as never
    expect(w.snapshot()).toMatchObject({ bossEngine: 'claude', connectedEngines: ['claude'] })
  })

  it('fresh install, nothing connected yet: no engine is shown as weevboss\'s, none is started', async () => {
    setInstalledAt(NOW - 10 * MIN)
    w.relay = undefined as never
    const s = w.snapshot()
    expect(s.bossEngine).toBeUndefined()
    expect(s.connectedEngines).toEqual([])
    await w.sendMain('bonjour').catch(() => undefined)
    expect(mux.spawnWv).not.toHaveBeenCalled()
  })

  it('Claude turned off in Your factory: weevboss and new sessions go to Codex quietly, and come back once it is on (2026-12-07)', async () => {
    w.relay = undefined as never
    w.setFactory((f) => void (f.intelOff = ['claude']))
    // The picker offers no engine switched off: with one left, it shows none (src/ui/model-controls.tsx).
    expect(w.snapshot()).toMatchObject({ bossEngine: 'codex', connectedEngines: ['codex'] })
    await w.create({ projectId: 'demo', tool: 'claude', text: 'refais le panier', cwd }).catch(() => undefined)
    const spawned = mux.spawnWv.mock.calls.map((c) => ((c as unknown[])[4] as string[]).join(' '))
    expect(spawned.some((c) => /^codex(\s|$)/.test(c))).toBe(true)
    expect(spawned.some((c) => /(^|\s)claude(\s|$)/.test(c))).toBe(false)
    // Nothing said in weevboss's thread, the person's choice untouched.
    expect(process.env.WEEVILS_PROVIDER).toBe('')
    w.setFactory((f) => void (f.intelOff = []))
    expect(w.snapshot()).toMatchObject({ bossEngine: 'claude', connectedEngines: ['claude', 'codex'] })
  })

  it('a session asked on « claude » by habit starts on the engine the person connected', async () => {
    setInstalledAt(NOW - 10 * MIN)
    allowAi('codex')
    await w.create({ projectId: 'demo', tool: 'claude', text: 'refais le panier', cwd }).catch(() => undefined)
    const spawned = mux.spawnWv.mock.calls.map((c) => ((c as unknown[])[4] as string[]).join(' '))
    expect(spawned.some((c) => /(^|\s)claude(\s|$)/.test(c))).toBe(false)
  })
})

describe('a fresh install shows no old conversations unless asked (r996)', () => {
  // Both quiet for a while (a conversation active seconds ago with no pane of weevils' is someone's terminal: hidden anyway).
  const old = () => add(transcript({ id: 'old', file: '/nowhere/old.jsonl', openedAt: NOW - 5 * 3600_000, lastActivityAt: NOW - 4 * 3600_000 }))
  const recent = () => add(transcript({ id: 'new', file: '/nowhere/new.jsonl', openedAt: NOW - 2 * 3600_000, lastActivityAt: NOW - 3600_000 }))

  it('a conversation that ended before the install stays out of the list; one since is there', () => {
    setInstalledAt(NOW - 3 * 3600_000)
    old()
    recent()
    expect(listed()).toEqual(['new'])
  })

  it('the person asked to keep their conversations: the old ones are there', () => {
    setInstalledAt(NOW - 3 * 3600_000)
    old()
    recent()
    giveConsent(DATA_DIR, { mode: 'all' }, { now: NOW - 20 * MIN })
    expect(listed()).toEqual(['new', 'old'])
  })

  it('an install from before the rule lists everything, as it always did', () => {
    setInstalledAt(0)
    old()
    recent()
    expect(listed()).toEqual(['new', 'old'])
  })
})
