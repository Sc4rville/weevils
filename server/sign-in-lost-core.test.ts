// weevboss's turn refused for its sign-in, as weevilsd handles it (server/core.ts). 2026-11-29, a new user's Mac: each
// reply was Claude Code's raw « Not logged in · Please run /login », and « /login » typed in the chat did nothing. Now
// that line never shows; weevboss says it plainly with the sign-in (Setup.signInLost), and « /login » starts it.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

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
vi.mock('./mux.ts', async (orig) => ({ ...(await orig<typeof import('./mux.ts')>()), ...mux }))
vi.mock('./voicepipe.ts', () => ({ keepWarm() {}, warmCues() {} }))
vi.mock('./fast.ts', () => ({ setCartesiaVoice() {} }))
vi.mock('./titles.ts', async (orig) => ({ ...(await orig<typeof import('./titles.ts')>()), llmTitles: async () => [] }))

const { Weevils } = await import('./core.ts')
const { DATA_DIR, HOME, ORCH_DIR } = await import('./config.ts')
const { claudeLogged } = await import('./setup.ts')
const { setLang } = await import('./i18n.ts')
type Transcript = import('./transcripts.ts').Transcript
type Message = import('../shared/api.ts').Message

const NOW = Date.parse('2026-11-29T18:00:00Z')
const MIN = 60_000
const CREDS = path.join(HOME, '.claude', '.credentials.json')

let w: InstanceType<typeof Weevils>
const setup = {
  signInLost: vi.fn(async (_tool: string, _request?: string) => {}),
  loginAgain: vi.fn(async (_text: string) => {}),
  offline: vi.fn(async (_text: string) => {}),
  takeRemoteCode: () => false,
  messages: () => [] as Message[],
  contextFor: () => '',
  labLeft() {},
}
const boss = (messages: Message[], stop?: Transcript['stopError']): Transcript =>
  ({ id: 'boss', tool: 'claude', file: '/nowhere/boss.jsonl', cwd: ORCH_DIR, openedAt: NOW - 20 * MIN, lastActivityAt: NOW, workStartedAt: null, phase: 'idle', messages, subagents: [], offset: 0, partial: '', queued: [], ...(stop ? { stopError: stop } : {}) }) as Transcript
const refusedTurn = (at: number) => boss(
  [
    { id: 'u1', role: 'user', text: 'est ce que tu peux rajouter un theme systeme a mon weevils ?', at: at - 2000 },
    { id: 'a1', role: 'assistant', text: 'Not logged in · Please run /login', at, apiError: 'auth' },
  ],
  { at, reason: 'auth', text: 'Not logged in · Please run /login' },
)
const internals = () => w as unknown as { watchSignIn(): void; orchestratorMessages(): Message[] }

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  for (const f of Object.values(mux)) f.mockReset()
  mux.capture.mockResolvedValue('')
  mux.listWv.mockResolvedValue([])
  for (const f of [setup.signInLost, setup.loginAgain, setup.offline]) f.mockClear()
  fs.rmSync(path.join(DATA_DIR, 'state.json'), { force: true })
  // A trace of a login: the credentials file (Claude Code's own answer is off in the tests: the trace decides).
  fs.mkdirSync(path.dirname(CREDS), { recursive: true })
  fs.writeFileSync(CREDS, JSON.stringify({ claudeAiOauth: { accessToken: 'sk-ant-oat01-revoked' } }))
  setLang('en', true)
  w = new Weevils()
  w.setup = setup as never
  w.orchestratorId = 'boss'
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
})

it("Claude Code's « Not logged in » line is never shown as weevboss's reply; its real words are", () => {
  w.store.byFile.set('/nowhere/boss.jsonl', refusedTurn(NOW + 1000))
  const texts = internals().orchestratorMessages().map((m) => m.text)
  expect(texts).toContain('est ce que tu peux rajouter un theme systeme a mon weevils ?')
  expect(texts.join('\n')).not.toMatch(/Not logged in|run \/login/)
})

it('a refused turn: Claude counts as signed out from now on, and weevboss says so once, with the message kept', () => {
  expect(claudeLogged()).toBe(true)
  w.store.byFile.set('/nowhere/boss.jsonl', refusedTurn(NOW + 1000))
  internals().watchSignIn()
  expect(setup.signInLost).toHaveBeenCalledTimes(1)
  expect(setup.signInLost).toHaveBeenCalledWith('claude', 'est ce que tu peux rajouter un theme systeme a mon weevils ?')
  expect(claudeLogged()).toBe(false)
  // The same refusal is handled once.
  internals().watchSignIn()
  expect(setup.signInLost).toHaveBeenCalledTimes(1)
  // Signed in again (a new credentials file): signed in.
  fs.writeFileSync(CREDS, JSON.stringify({ claudeAiOauth: { accessToken: 'sk-ant-oat01-new', expiresAt: NOW + 3600_000 } }))
  expect(claudeLogged()).toBe(true)
})

it('a refusal from before this start was handled then: not said again after a restart', () => {
  w.store.byFile.set('/nowhere/boss.jsonl', refusedTurn(NOW - MIN))
  internals().watchSignIn()
  expect(setup.signInLost).not.toHaveBeenCalled()
})

it('a message to weevboss while signed out goes to the sign-in in the chat, never to Claude Code', async () => {
  w.store.byFile.set('/nowhere/boss.jsonl', refusedTurn(NOW + 1000))
  internals().watchSignIn()
  await w.sendMain('am i logged in ?')
  expect(setup.offline).toHaveBeenCalledTimes(1)
  expect(mux.spawnWv).not.toHaveBeenCalled()
  expect(mux.sendText).not.toHaveBeenCalled()
})

it('« /login » typed in the thread starts the sign-in in the chat, signed in or not; never sent to a model', async () => {
  expect(await w.sendMain('/login')).toEqual({ id: 'setup' })
  expect(setup.loginAgain).toHaveBeenCalledWith('/login')
  expect(mux.spawnWv).not.toHaveBeenCalled()
  expect(mux.sendText).not.toHaveBeenCalled()
})

it('weevils has worked only once weevboss gave a real answer, not on its error line', () => {
  w.store.byFile.set('/nowhere/boss.jsonl', refusedTurn(NOW + 1000))
  expect(w.workedOnce()).toBe(false)
  w.store.byFile.set('/nowhere/boss.jsonl', boss([{ id: 'u1', role: 'user', text: 'hi', at: NOW }, { id: 'a1', role: 'assistant', text: 'Hi! What shall we build?', at: NOW + 1000 }]))
  expect(w.workedOnce()).toBe(true)
})
