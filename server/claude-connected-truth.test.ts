// « Claude is connected » is said only when it is true. 2026-12-02, a new user's Mac (Yann's father): the hello carried
// Claude's sign-in link, he tapped it, the sign-in did not go through, and weevboss said « Claude is connected » anyway;
// nothing worked after. That Mac had the traces of an old login (the Keychain entry, the account noted in
// ~/.claude.json). The 2026-11-29 fix asked Claude Code itself (`claude auth status`), but when that call could not
// answer (a timeout: seconds on a Mac, more while the browser loads the sign-in page), the trace decided again, and a
// trace said yes. And Claude Code's own yes is local only: a token it holds and the server refuses is a yes too.
// The rule now, end to end through the real Setup and the real sign-in check (the Mac's Keychain trace is the
// credentials file here, the same trace for weevils): only Claude Code's own yes counts, and weevboss says
// « connected » once a first real turn has answered with that login.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SetupDeps } from './setup.ts'
import type { Confirmation } from './claude-confirm.ts'

const login = vi.hoisted(() => ({ pending: null as null | { url: string; pid: number; at: number }, n: 0, result: { ok: false, why: 'Invalid code' } as { ok: boolean; why?: string }, onSubmit: null as null | (() => void) }))
vi.mock('./claude-login.ts', () => ({
  LOGIN_TTL: 15 * 60_000,
  start: vi.fn(async () => {
    if (!login.pending) login.pending = { url: `https://claude.ai/oauth/authorize?code=link${++login.n}`, pid: 1, at: Date.now() }
    return login.pending.url
  }),
  output: () => '',
  cancel: vi.fn(() => (login.pending = null)),
  pending: () => login.pending,
  submit: vi.fn(async () => {
    login.onSubmit?.()
    if (login.result.ok) login.pending = null
    return login.result
  }),
  lastLine: () => '',
}))

const { HOME, DATA_DIR } = await import('./config.ts')
const { Setup, claudeLogged } = await import('./setup.ts')
const { setClaudeStatusCall, claudeRefused } = await import('./claude-credentials.ts')
const { readConfirmation } = await import('./claude-confirm.ts')
const { forgetAiConsent } = await import('./ai-consent.ts')
const CREDS = path.join(HOME, '.claude', '.credentials.json')
const REFUSED_FILE = path.join(DATA_DIR, 'claude-refused.json')
const SIGNED_OUT = { logged: false, sig: 'none|firstParty||' }
const SIGNED_IN = { logged: true, sig: 'claude.ai|firstParty|2026-12-30T10:00:00.000Z|pro' }

// What Claude Code answers (`claude auth status`): its answer, or null when it cannot be asked (a timeout).
let status: { logged: boolean; sig: string } | null | 'hang'
// What the first real turn says (server/claude-confirm.ts), as Claude Code 2.1 prints it.
const ANSWERED: Confirmation = readConfirmation(JSON.stringify({ type: 'result', is_error: false, result: 'OK' }))
const EXPIRED: Confirmation = readConfirmation(JSON.stringify({ type: 'result', is_error: true, result: 'Failed to authenticate: OAuth session expired and could not be refreshed' }), '', 1)
const NO_PLAN: Confirmation = readConfirmation(JSON.stringify({ type: 'result', is_error: true, result: 'API Error: 403 {"type":"error","error":{"type":"permission_error","message":"This account does not have access to Claude Code. A Pro or Max subscription is required."}}' }), '', 1)
const TIMEOUT: Confirmation = { v: 'unsure', why: 'timeout', plan: false }
let turns: Confirmation[]
const confirm = vi.fn(async (): Promise<Confirmation> => turns.shift() ?? ANSWERED)

const trace = (token = 'sk-ant-oat01-old') => {
  fs.mkdirSync(path.dirname(CREDS), { recursive: true })
  fs.writeFileSync(CREDS, JSON.stringify({ claudeAiOauth: { accessToken: token, refreshToken: 'r', expiresAt: 1 } }))
}
beforeEach(() => {
  fs.rmSync(path.join(DATA_DIR, 'setup.json'), { force: true })
  // Nobody chose an AI yet (server/ai-consent.ts): each test taps « Connect Claude » after the hello.
  forgetAiConsent()
  fs.rmSync(CREDS, { force: true })
  status = SIGNED_OUT
  turns = []
  confirm.mockClear()
  setClaudeStatusCall(async () => (status === 'hang' ? new Promise(() => {}) : status))
  login.pending = null
  login.n = 0
  login.result = { ok: false, why: 'Invalid code' }
  login.onSubmit = null
})
afterEach(() => setClaudeStatusCall())

const make = (o: Partial<SetupDeps> = {}) =>
  new Setup({ bump() {}, feed: () => ({ machines: [], projects: 0 }), remoteFacts: async () => [], devices: () => 0, push: () => 0, shortcut: () => false, seen: () => [], hasHistory: () => false, startMail() {}, handoff: async () => {}, checkKey: async () => 'unknown', confirmClaude: confirm, ...o } as unknown as SetupDeps)
type Inner = { watch(): Promise<void>; p: { log: { text: string }[]; claudeLogged?: boolean } }
const inner = (s: unknown) => s as Inner
const said = (s: unknown) => inner(s).p.log.map((m) => m.text).join('\n')
const CONNECTED = /is connected|is signed in|already connected/i
const mac = { os: 'mac', mobile: false, standalone: false } as never
/** Time passes (Claude Code's answer is kept 30 s): watch() runs as its 5-s timer would. */
async function later(s: unknown, ms = 31_000) {
  vi.setSystemTime(Date.now() + ms)
  await inner(s).watch()
  await new Promise((r) => setImmediate(r))
  await inner(s).watch()
}
// setInterval too: each Setup's own 5-s watch never runs by itself here (an earlier test's would call the shared
// confirm under a loaded run); later() runs it.
beforeEach(() => vi.useFakeTimers({ now: Date.parse('2026-12-02T00:12:00Z'), toFake: ['Date', 'setInterval', 'clearInterval'] }))
afterEach(() => vi.useRealTimers())

describe('the false « connected » of 2026-12-02', () => {
  it('a stale login, the link tapped, then Claude Code cannot answer once: never « connected », the link stays', async () => {
    trace()
    const s = make()
    await s.welcome(mac)
    await s.act('claude')
    expect(said(s)).toContain('https://claude.ai/oauth/authorize?code=link1')
    expect(said(s)).not.toMatch(CONNECTED)
    status = null
    await later(s)
    await later(s)
    expect(said(s)).not.toMatch(CONNECTED)
    expect(claudeLogged()).toBe(false)
    expect(s.messages().map((m) => m.text).join('\n')).toContain('code=link1')
  })
})

describe('every way a first sign-in goes', () => {
  it('link tapped, sign-in not finished (abandoned): nothing said; a later message brings a fresh link back', async () => {
    const s = make()
    await s.welcome(mac)
    await s.act('claude')
    expect(said(s)).toContain('code=link1')
    await later(s)
    await later(s, 16 * 60_000)
    expect(said(s)).not.toMatch(CONNECTED)
    // The pending sign-in expired with the person away; they come back and write.
    login.pending = null
    await s.offline('ça marche pas')
    expect(said(s).split('\n').at(-1)).toContain('code=link2')
    expect(said(s)).not.toMatch(CONNECTED)
  })

  it('sign-in failed (a code Claude refuses): said plainly, with a new link; never « connected »', async () => {
    const s = make()
    await s.welcome(mac)
    await s.act('claude')
    login.result = { ok: false, why: "Login failed: Invalid code. The code wasn't accepted." }
    await s.apply('claude', { code: 'abcdefghijklmnopqrstuvwxyz0123456789#state' })
    const text = said(s)
    expect(text).toMatch(/doesn’t accept this code/)
    expect(text).toContain('https://claude.ai/oauth/authorize?code=link')
    expect(text).not.toMatch(CONNECTED)
    await later(s)
    expect(said(s)).not.toMatch(CONNECTED)
  })

  it('slow Claude Code (its status times out at the hello, then answers): the link, and « connected » only once it is true', async () => {
    trace()
    status = null
    const s = make()
    await s.welcome(mac)
    await s.act('claude')
    expect(said(s)).toContain('code=link1')
    expect(said(s)).not.toMatch(CONNECTED)
    // Still slow: no answer, no yes.
    status = 'hang'
    await later(s)
    expect(said(s)).not.toMatch(CONNECTED)
    // It answers at last: signed out.
    status = SIGNED_OUT
    await later(s, 40_000)
    expect(said(s)).not.toMatch(CONNECTED)
  })

  it('a first turn that never answers (2026-12-04): never « connected », said plainly once with a way to sign in again; « connected » the day it answers', async () => {
    const s = make()
    await s.welcome(mac)
    await s.act('claude')
    trace('sk-ant-oat01-new')
    status = SIGNED_IN
    turns = [TIMEOUT, TIMEOUT, TIMEOUT, TIMEOUT]
    await later(s)
    await later(s)
    expect(said(s)).not.toMatch(CONNECTED)
    expect(confirm).toHaveBeenCalledTimes(2)
    // The third try: still nothing. Claude Code's own word is never taken; said once, plainly.
    await later(s)
    expect(confirm).toHaveBeenCalledTimes(3)
    expect(said(s)).not.toMatch(CONNECTED)
    expect(said(s).split('\n').at(-1)).toBe('Claude still isn’t answering me on this computer. I’ll keep trying on my own; if it lasts, [sign Claude in again](/#do=claude).')
    // Asked again later (every few minutes now), never said twice.
    await later(s, 121_000)
    expect(confirm).toHaveBeenCalledTimes(4)
    expect(said(s).match(/still isn’t answering/g)).toHaveLength(1)
    expect(said(s)).not.toMatch(CONNECTED)
    // The day it answers: « connected », once.
    await later(s, 301_000)
    expect(said(s).match(/\*\*Claude is connected\*\*/g)).toHaveLength(1)
  })

  it('« sign Claude in again » from that line: a new sign-in link, even though Claude Code says it holds one', async () => {
    trace('sk-ant-oat01-stuck')
    status = SIGNED_IN
    turns = [TIMEOUT]
    const s = make()
    await s.welcome(mac)
    await s.act('claude')
    expect(said(s)).not.toMatch(CONNECTED)
    expect(await s.act('claude')).toBe(true)
    expect(said(s).split('\n').at(-1)).toContain('https://claude.ai/oauth/authorize?code=link1')
  })

  it('sign-in succeeded: « connected » once, after the first real turn answered', async () => {
    const s = make()
    await s.welcome(mac)
    await s.act('claude')
    login.result = { ok: true }
    login.onSubmit = () => {
      trace('sk-ant-oat01-new')
      status = SIGNED_IN
    }
    await s.apply('claude', { code: 'abcdefghijklmnopqrstuvwxyz0123456789#state' })
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(said(s).match(/\*\*Claude is connected\*\*/g)).toHaveLength(1)
    await later(s)
    expect(said(s).match(/\*\*Claude is connected\*\*/g)).toHaveLength(1)
    expect(claudeLogged()).toBe(true)
  })

  it('no subscription (Claude Code saved the login, Claude refuses it): said plainly with the plan, a new link, never « connected »', async () => {
    const s = make()
    await s.welcome(mac)
    await s.act('claude')
    expect(NO_PLAN).toMatchObject({ v: 'refused', plan: true })
    turns = [NO_PLAN]
    login.result = { ok: true }
    login.onSubmit = () => {
      trace('sk-ant-oat01-free')
      status = SIGNED_IN
    }
    await s.apply('claude', { code: 'abcdefghijklmnopqrstuvwxyz0123456789#state' })
    const text = said(s)
    expect(text).not.toMatch(CONNECTED)
    expect(text).toContain('Claude’s sign-in didn’t go through')
    expect(text).toContain('Pro or Max')
    expect(text.split('\n').at(-1)).toContain('https://claude.ai/oauth/authorize?code=link')
    expect(claudeLogged()).toBe(false)
    // Claude Code keeps saying yes for that login: still not connected, nothing said again.
    await later(s)
    await later(s)
    expect(said(s)).toBe(text)
  })

  it('a sign-in that saved an expired session: same, without the plan sentence', async () => {
    const s = make()
    await s.welcome(mac)
    await s.act('claude')
    turns = [EXPIRED]
    trace('sk-ant-oat01-dead')
    status = SIGNED_IN
    await later(s)
    const text = said(s)
    expect(text).not.toMatch(CONNECTED)
    expect(text).toContain('Claude’s sign-in didn’t go through')
    expect(text.split('\n').find((l) => l.includes('didn’t go through'))).not.toContain('Pro or Max')
  })
})

describe('what holds across a restart and at the hello', () => {
  it('a refused login stays refused after weevilsd restarts (an update): no « connected » on the next start', async () => {
    const s = make()
    await s.welcome(mac)
    await s.act('claude')
    trace('sk-ant-oat01-dead')
    status = SIGNED_IN
    claudeRefused()
    expect(fs.existsSync(REFUSED_FILE)).toBe(true)
    // The restart: the module forgets, the file stays; Claude Code still says yes for the same dead login.
    setClaudeStatusCall(async () => (status === 'hang' ? new Promise(() => {}) : status), REFUSED_FILE)
    const again = make()
    await later(again)
    expect(said(again)).not.toMatch(CONNECTED)
    expect(confirm).not.toHaveBeenCalled()
  })

  it('the hello on a machine whose Claude Code holds a login Claude refuses: the sign-in link, not « already connected »', async () => {
    trace('sk-ant-oat01-dead')
    status = SIGNED_IN
    turns = [EXPIRED]
    const s = make()
    await s.welcome(mac)
    await s.act('claude')
    expect(said(s)).not.toMatch(CONNECTED)
    expect(said(s)).toContain('code=link1')
  })

  it('the hello on the father\'s Mac (2026-12-04): Claude Code says signed in, its first turn gives no answer: never « already connected »', async () => {
    trace('sk-ant-oat01-old')
    status = SIGNED_IN
    turns = [TIMEOUT]
    const s = make()
    await s.welcome(mac)
    await s.act('claude')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(said(s)).not.toMatch(CONNECTED)
    expect(said(s)).toContain('Connecting Claude, a few seconds…')
    expect(inner(s).p.claudeLogged).toBe(false)
    // Asking for Claude meanwhile: still checking, never « connected ».
    await s.offline('connecte claude')
    expect(said(s)).not.toMatch(CONNECTED)
  })

  it('the hello whose first turn is still running after 20 s: « checking », then « connected » once it answers', async () => {
    trace('sk-ant-oat01-slow')
    status = SIGNED_IN
    let answer: (c: Confirmation) => void = () => {}
    confirm.mockImplementationOnce(() => new Promise<Confirmation>((r) => (answer = r)))
    // The hello's 20 s, shortened.
    const s = make({ helloWait: 30 })
    await s.welcome(mac)
    await s.act('claude')
    expect(said(s)).not.toMatch(CONNECTED)
    expect(said(s)).toContain('Connecting Claude, a few seconds…')
    expect(said(s)).not.toContain('oauth/authorize')
    // watch() meanwhile: the same turn is awaited, no second one.
    await later(s)
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(said(s)).not.toMatch(CONNECTED)
    // It answers at last: « connected », once, from that very turn.
    answer(ANSWERED)
    await vi.waitFor(() => expect(said(s)).toMatch(/\*\*Claude is connected\*\*/))
    await later(s)
    expect(said(s).match(/\*\*Claude is connected\*\*/g)).toHaveLength(1)
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  // The onboarding (server/onboarding.ts) goes on while Claude is checked, and its last line (« You're set ») waits for
  // Claude's answer: never on Claude Code's word alone; refused, the sign-in comes back and the end does not come.
  it('the onboarding while Claude is checked: its end only once Claude answered; refused, no end and the sign-in again', async () => {
    const NONE = async () => ({ claude: 0, codex: 0, total: 0, oldest: 0, sinceCount: 0 })
    trace('sk-ant-oat01-slow')
    status = SIGNED_IN
    let answer: (c: Confirmation) => void = () => {}
    confirm.mockImplementationOnce(() => new Promise<Confirmation>((r) => (answer = r)))
    const s = make({ helloWait: 30, devices: () => 2, convStats: NONE })
    await s.welcome(mac)
    await s.act('claude')
    expect(said(s)).toContain('Connecting Claude, a few seconds…')
    await later(s)
    expect(said(s)).not.toMatch(/You’re set/)
    answer(ANSWERED)
    await vi.waitFor(() => expect(said(s)).toMatch(/You’re set/))
    const lines = inner(s).p.log.map((m) => m.text)
    expect(lines.findIndex((t) => t.includes('**Claude is connected**'))).toBeLessThan(lines.findIndex((t) => t.includes('You’re set')))
    // The same, refused: no « connected », no end, the sign-in link.
    fs.rmSync(path.join(DATA_DIR, 'setup.json'), { force: true })
    forgetAiConsent()
    setClaudeStatusCall(async () => (status === 'hang' ? new Promise(() => {}) : status))
    trace('sk-ant-oat01-dead')
    let refuse: (c: Confirmation) => void = () => {}
    confirm.mockImplementationOnce(() => new Promise<Confirmation>((r) => (refuse = r)))
    const r = make({ helloWait: 30, devices: () => 2, convStats: NONE })
    await r.welcome(mac)
    await r.act('claude')
    expect(said(r)).toContain('Connecting Claude, a few seconds…')
    refuse(EXPIRED)
    await vi.waitFor(() => expect(said(r)).toContain('Claude’s sign-in didn’t go through'))
    await later(r)
    expect(said(r)).not.toMatch(CONNECTED)
    expect(said(r)).not.toMatch(/You’re set/)
    await vi.waitFor(() => expect(r.messages().map((m) => m.text).join('\n')).toContain('oauth/authorize'))
  })

  // 2026-12-05 (a friend's fresh Mac, both Claude and ChatGPT signed in): the hello itself ran a first turn of Claude
  // and said « already connected ». A sign-in found on the machine is never used before the person taps « Connect ».
  it('the hello on a machine signed in: no turn run, nothing « connected », until the person taps « Connect Claude »', async () => {
    trace('sk-ant-oat01-live')
    status = SIGNED_IN
    let answer: (c: Confirmation) => void = () => {}
    confirm.mockImplementationOnce(() => new Promise<Confirmation>((r) => (answer = r)))
    const s = make({ helloWait: 30, convStats: async () => ({ claude: 0, codex: 0, total: 0, oldest: 0, sinceCount: 0 }) })
    await s.welcome(mac)
    await later(s)
    await later(s)
    expect(confirm).not.toHaveBeenCalled()
    expect(said(s)).not.toMatch(CONNECTED)
    expect(said(s)).toContain('[Connect Claude](/#do=claude)')
    await s.act('claude')
    expect(confirm).toHaveBeenCalledTimes(1)
    answer(ANSWERED)
    await vi.waitFor(() => expect(said(s)).toMatch(/\*\*Claude is connected\*\*/))
    await later(s)
    expect(said(s).match(CONNECTED)).toHaveLength(1)
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(said(s)).not.toMatch(/already connected|too ✓/)
  })

  it('« Connect Claude » on a machine really signed in: « connected », after its first turn answered', async () => {
    trace('sk-ant-oat01-live')
    status = SIGNED_IN
    const s = make({ convStats: async () => ({ claude: 0, codex: 0, total: 0, oldest: 0, sinceCount: 0 }) })
    await s.welcome(mac)
    await s.act('claude')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(said(s)).toContain('Connecting Claude, a few seconds…\n[[win]]**Claude is connected** ✓ Your agents can work now.')
  })
})
