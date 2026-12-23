// Claude Code's login, read from its file or (on a Mac) from the Keychain. The Mac's side runs here on Linux: the
// platform and the `security` command are passed in. Nothing touches a real Keychain or the real HOME.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { claudeLoggedIn, claudeOauth, claudePlanName, claudeRefused, forgetClaudeOauth, parseAuthStatus, parseKeychain, refreshClaudeStatus, setClaudeStatusCall, tooOld, type AuthStatus, type Probe, type StatusCall } from './claude-credentials.ts'
import { which } from './platform.ts'
import type { Exec } from './platform.ts'

const HOME = process.env.HOME!
const FILE = path.join(HOME, '.claude', '.credentials.json')
const ACCOUNT = path.join(HOME, '.claude.json')
const T0 = Date.parse('2026-11-13T10:00:00Z')
const MIN = 60_000

const login = (o: object) => JSON.stringify({ claudeAiOauth: o })
const inFile = (text: string) => {
  fs.mkdirSync(path.dirname(FILE), { recursive: true })
  fs.writeFileSync(FILE, text)
}
/** A `security` that answers with this text (or fails), and counts how often it was asked. */
const security = (answer: string | Error) => vi.fn<Exec>(async () => (answer instanceof Error ? Promise.reject(answer) : answer))

beforeEach(() => {
  // Whatever the developer's shell holds: these tests decide who is logged in.
  vi.stubEnv('ANTHROPIC_API_KEY', '')
  vi.stubEnv('CLAUDE_CODE_OAUTH_TOKEN', '')
  fs.rmSync(FILE, { force: true })
  fs.rmSync(ACCOUNT, { force: true })
  forgetClaudeOauth()
})
afterEach(() => vi.unstubAllEnvs())

describe('parseKeychain', () => {
  const json = login({ accessToken: 'tok', subscriptionType: 'max' })

  it('`security -w` prints the JSON as text, with its newline', () => {
    expect(parseKeychain(json + '\n')).toEqual({ accessToken: 'tok', subscriptionType: 'max' })
  })

  it('or as hex when the secret holds bytes it will not print (an accent, a newline)', () => {
    const accent = JSON.stringify({ claudeAiOauth: { accessToken: 'tok', subscriptionType: 'max' }, note: 'clé\n' })
    expect(parseKeychain(Buffer.from(accent, 'utf8').toString('hex') + '\n')).toEqual({ accessToken: 'tok', subscriptionType: 'max' })
    expect(parseKeychain(Buffer.from(json, 'utf8').toString('hex').toUpperCase())).toEqual({ accessToken: 'tok', subscriptionType: 'max' })
  })

  it('anything else is no login: empty, not JSON, JSON without claudeAiOauth, hex of something else, a bare number', () => {
    for (const out of ['', '\n', 'security: SecKeychainSearchCopyNext: The specified item could not be found in the keychain.', '{"mcpOAuth":{}}', '{"claudeAiOauth":"x"}', 'deadbeef', '1234', 'abc'])
      expect(parseKeychain(out)).toBeNull()
  })
})

describe('claudeOauth', () => {
  it('the file wins: the Keychain is not asked, on a Mac either', async () => {
    inFile(login({ accessToken: 'from-file', subscriptionType: 'pro' }))
    const run = security(login({ accessToken: 'from-keychain' }))
    expect(await claudeOauth('darwin', run, T0)).toEqual({ accessToken: 'from-file', subscriptionType: 'pro' })
    expect(await claudeOauth('linux', run, T0)).toEqual({ accessToken: 'from-file', subscriptionType: 'pro' })
    expect(run).not.toHaveBeenCalled()
  })

  it('Linux without a file, or with one that holds no token: null (or what the file says), `security` is never run', async () => {
    const run = security(login({ accessToken: 'from-keychain' }))
    expect(await claudeOauth('linux', run, T0)).toBeNull()
    inFile('{not json')
    expect(await claudeOauth('linux', run, T0)).toBeNull()
    inFile(login({ subscriptionType: 'pro' }))
    expect(await claudeOauth('linux', run, T0)).toEqual({ subscriptionType: 'pro' })
    expect(run).not.toHaveBeenCalled()
  })

  it('a Mac without the file: the Keychain entry « Claude Code-credentials », read with -w by /usr/bin/security', async () => {
    const run = security(login({ accessToken: 'from-keychain', subscriptionType: 'max', rateLimitTier: 'default_claude_max_20x' }) + '\n')
    expect(await claudeOauth('darwin', run, T0)).toEqual({ accessToken: 'from-keychain', subscriptionType: 'max', rateLimitTier: 'default_claude_max_20x' })
    expect(run).toHaveBeenCalledTimes(1)
    expect(run.mock.calls[0][0]).toBe('/usr/bin/security')
    expect(run.mock.calls[0][1]).toEqual(['find-generic-password', '-s', 'Claude Code-credentials', '-w'])
  })

  it('a Mac whose file holds no token (an old one, emptied): the Keychain is asked', async () => {
    inFile(login({ subscriptionType: 'pro' }))
    const run = security(login({ accessToken: 'from-keychain' }))
    expect((await claudeOauth('darwin', run, T0))?.accessToken).toBe('from-keychain')
  })

  it('a Mac: the hex form is read too', async () => {
    const run = security(Buffer.from(login({ accessToken: 'from-hex' }), 'utf8').toString('hex') + '\n')
    expect((await claudeOauth('darwin', run, T0))?.accessToken).toBe('from-hex')
  })

  it('`security` fails (no entry, locked Keychain, timeout): null, and the next call asks again', async () => {
    const run = security(new Error('exit 44'))
    expect(await claudeOauth('darwin', run, T0)).toBeNull()
    expect(await claudeOauth('darwin', run, T0 + 1000)).toBeNull()
    expect(run).toHaveBeenCalledTimes(2)
    // An answer that holds no login is no better, and is not kept.
    const empty = security('{}')
    expect(await claudeOauth('darwin', empty, T0)).toBeNull()
    expect(await claudeOauth('darwin', empty, T0 + 1000)).toBeNull()
    expect(empty).toHaveBeenCalledTimes(2)
  })

  it('a failure after a good read forgets the good read', async () => {
    expect((await claudeOauth('darwin', security(login({ accessToken: 'a' })), T0))?.accessToken).toBe('a')
    expect(await claudeOauth('darwin', security(new Error('locked')), T0 + 11 * MIN)).toBeNull()
    const run = security(login({ accessToken: 'b' }))
    expect((await claudeOauth('darwin', run, T0 + 11 * MIN + 1))?.accessToken).toBe('b')
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('the Keychain is asked once, then again 10 minutes later', async () => {
    const run = security(login({ accessToken: 'a', expiresAt: T0 + 8 * 3600_000 }))
    await claudeOauth('darwin', run, T0)
    expect((await claudeOauth('darwin', run, T0 + 9 * MIN))?.accessToken).toBe('a')
    expect(run).toHaveBeenCalledTimes(1)
    await claudeOauth('darwin', run, T0 + 10 * MIN + 1)
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('a token about to expire (under a minute left) is not served from memory: Claude Code may have renewed it', async () => {
    const run = security(login({ accessToken: 'old', expiresAt: T0 + 5 * MIN }))
    await claudeOauth('darwin', run, T0)
    await claudeOauth('darwin', run, T0 + 3 * MIN)
    expect(run).toHaveBeenCalledTimes(1)
    run.mockImplementation(async () => login({ accessToken: 'new', expiresAt: T0 + 8 * 3600_000 }))
    expect((await claudeOauth('darwin', run, T0 + 4 * MIN + 1))?.accessToken).toBe('new')
    expect(run).toHaveBeenCalledTimes(2)
    expect((await claudeOauth('darwin', run, T0 + 6 * MIN))?.accessToken).toBe('new')
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('forgetClaudeOauth (a refused token, a new login): the next read asks the Keychain again', async () => {
    const run = security(login({ accessToken: 'a' }))
    await claudeOauth('darwin', run, T0)
    await claudeOauth('darwin', run, T0 + 1000)
    expect(run).toHaveBeenCalledTimes(1)
    forgetClaudeOauth()
    await claudeOauth('darwin', run, T0 + 2000)
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('a file that appears later wins over what the Keychain gave', async () => {
    await claudeOauth('darwin', security(login({ accessToken: 'from-keychain' })), T0)
    inFile(login({ accessToken: 'from-file' }))
    expect((await claudeOauth('darwin', security(new Error('never')), T0 + 1000))?.accessToken).toBe('from-file')
  })
})

describe('claudePlanName', () => {
  it('the plan of the file, lower case; nothing odd is let through', () => {
    expect(claudePlanName()).toBe('')
    inFile(login({ accessToken: 't', subscriptionType: 'Max' }))
    expect(claudePlanName()).toBe('max')
    inFile(login({ accessToken: 't', subscriptionType: 'max <script>' }))
    expect(claudePlanName()).toBe('')
    inFile(login({ accessToken: 't' }))
    expect(claudePlanName()).toBe('')
  })

  it('a Mac: empty until the Keychain was read once, then the plan it gave; empty again once forgotten', async () => {
    expect(claudePlanName()).toBe('')
    await claudeOauth('darwin', security(login({ accessToken: 't', subscriptionType: 'pro' })), T0)
    expect(claudePlanName()).toBe('pro')
    forgetClaudeOauth()
    expect(claudePlanName()).toBe('')
  })
})

describe('claudeLoggedIn', () => {
  const no: Probe = () => false

  it('a key in the environment: logged in, nothing else is looked at', () => {
    const has = vi.fn<Probe>(() => false)
    vi.stubEnv('ANTHROPIC_API_KEY', 'sk-ant-test')
    expect(claudeLoggedIn('darwin', has, T0)).toBe(true)
    expect(claudeLoggedIn('linux', has, T0)).toBe(true)
    vi.stubEnv('ANTHROPIC_API_KEY', '  ')
    expect(claudeLoggedIn('linux', has, T0)).toBe(false)
    vi.stubEnv('CLAUDE_CODE_OAUTH_TOKEN', 'tok')
    expect(claudeLoggedIn('linux', has, T0)).toBe(true)
    expect(claudeLoggedIn('darwin', has, T0)).toBe(true)
    expect(has).not.toHaveBeenCalled()
  })

  it('the credentials file: logged in on both systems without asking the Keychain; an empty « {} » is not a login', () => {
    const has = vi.fn<Probe>(() => false)
    inFile(login({ accessToken: 't' }))
    expect(claudeLoggedIn('linux', has, T0)).toBe(true)
    expect(claudeLoggedIn('darwin', has, T0)).toBe(true)
    expect(has).not.toHaveBeenCalled()
    inFile('{}')
    expect(claudeLoggedIn('linux', has, T0)).toBe(false)
  })

  it('Linux with neither: not logged in, `security` is never run, ~/.claude.json does not count', () => {
    const has = vi.fn<Probe>(() => true)
    fs.writeFileSync(ACCOUNT, JSON.stringify({ oauthAccount: { emailAddress: 'u@example.com' } }))
    expect(claudeLoggedIn('linux', has, T0)).toBe(false)
    expect(has).not.toHaveBeenCalled()
  })

  it('a Mac: the Keychain entry is only looked for (no -w: no secret read, no dialog)', () => {
    const has = vi.fn<Probe>(() => true)
    expect(claudeLoggedIn('darwin', has, T0)).toBe(true)
    expect(has).toHaveBeenCalledTimes(1)
    expect(has.mock.calls[0]).toEqual(['/usr/bin/security', ['find-generic-password', '-s', 'Claude Code-credentials']])
    expect(claudeLoggedIn('darwin', no, T0 + 30_000)).toBe(false)
  })

  it('a Mac: the answer is kept 15 s (this is called often), then asked again', () => {
    const has = vi.fn<Probe>(() => true)
    expect(claudeLoggedIn('darwin', has, T0)).toBe(true)
    has.mockReturnValue(false)
    expect(claudeLoggedIn('darwin', has, T0 + 1000)).toBe(true)
    expect(claudeLoggedIn('darwin', has, T0 + 15_000)).toBe(true)
    expect(has).toHaveBeenCalledTimes(1)
    expect(claudeLoggedIn('darwin', has, T0 + 15_001)).toBe(false)
    expect(has).toHaveBeenCalledTimes(2)
    // A « no » is kept just as long, and forgetClaudeOauth (a new login) drops it at once.
    has.mockReturnValue(true)
    expect(claudeLoggedIn('darwin', has, T0 + 20_000)).toBe(false)
    forgetClaudeOauth()
    expect(claudeLoggedIn('darwin', has, T0 + 20_001)).toBe(true)
    expect(has).toHaveBeenCalledTimes(3)
  })

  it('a Mac whose Keychain cannot be asked (over SSH): the account Claude Code noted in ~/.claude.json counts', () => {
    expect(claudeLoggedIn('darwin', no, T0)).toBe(false)
    forgetClaudeOauth()
    fs.writeFileSync(ACCOUNT, JSON.stringify({ numStartups: 3, oauthAccount: { emailAddress: 'u@example.com' } }, null, 2))
    expect(claudeLoggedIn('darwin', no, T0)).toBe(true)
  })

  it('a Mac: ~/.claude.json without an account, with an empty one or unreadable is no login; a logout is seen', () => {
    for (const text of [JSON.stringify({ numStartups: 3 }), JSON.stringify({ oauthAccount: null }), '{broken']) {
      forgetClaudeOauth()
      fs.writeFileSync(ACCOUNT, text)
      expect(claudeLoggedIn('darwin', no, T0)).toBe(false)
    }
    forgetClaudeOauth()
    fs.writeFileSync(ACCOUNT, JSON.stringify({ oauthAccount: { emailAddress: 'u@example.com' } }))
    fs.utimesSync(ACCOUNT, new Date(T0), new Date(T0))
    expect(claudeLoggedIn('darwin', no, T0)).toBe(true)
    // Logged out: Claude Code rewrites the file without the account.
    fs.writeFileSync(ACCOUNT, JSON.stringify({ numStartups: 4 }))
    fs.utimesSync(ACCOUNT, new Date(T0 + 60_000), new Date(T0 + 60_000))
    expect(claudeLoggedIn('darwin', no, T0 + 60_000)).toBe(false)
  })

  // Not on a real Mac: there the default probe would ask the developer's own Keychain.
  it.skipIf(process.platform === 'darwin')('the default probe never throws: without /usr/bin/security (this host) the answer is « no »', () => {
    expect(claudeLoggedIn('darwin', undefined, T0)).toBe(false)
  })
})

// 2026-11-29, a new user's Mac: the Keychain entry and the account in ~/.claude.json were there, the login was not.
// weevils said Claude was connected, and each reply of weevboss was « Not logged in · Please run /login ». A trace is
// now confirmed by Claude Code itself (`claude auth status`), and a turn refused for its login says no.
describe('claudeLoggedIn asks Claude Code itself', () => {
  const no: Probe = () => false
  const OUT_IN = JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', loginExpiresAt: '2026-12-07T20:10:40.041Z', subscriptionType: 'max', email: 'u@example.com' })
  const OUT_OUT = JSON.stringify({ loggedIn: false, authMethod: 'none', apiProvider: 'firstParty', loginExpiresAt: null })
  let answer: AuthStatus | null
  let call: ReturnType<typeof vi.fn<StatusCall>>
  const yes = (exp = '2026-12-07') => parseAuthStatus(OUT_IN.replace('2026-12-07', exp))
  const stale = () => {
    // What the Mac had: an account noted in ~/.claude.json, an old Keychain entry, no usable login.
    fs.writeFileSync(ACCOUNT, JSON.stringify({ numStartups: 12, oauthAccount: { emailAddress: 'u@example.com', accountUuid: 'a' } }))
  }
  beforeEach(() => {
    answer = parseAuthStatus(OUT_OUT)
    call = vi.fn<StatusCall>(async () => answer)
    setClaudeStatusCall(call)
  })
  afterEach(() => setClaudeStatusCall())

  it('parseAuthStatus reads `claude auth status --json`; a change of login changes its signature, nothing secret in it', () => {
    expect(parseAuthStatus(OUT_OUT)).toEqual({ logged: false, sig: 'none|firstParty||' })
    expect(parseAuthStatus(OUT_IN)).toEqual({ logged: true, sig: 'claude.ai|firstParty|2026-12-07T20:10:40.041Z|max' })
    expect(parseAuthStatus(OUT_IN)!.sig).not.toContain('u@example.com')
    for (const out of ['', 'Not logged in', '{"loggedIn":"yes"}', '{}', 'error: unknown command auth']) expect(parseAuthStatus(out)).toBeNull()
  })

  it('the stale Mac: Keychain entry and account noted, Claude Code says signed out: not logged in, never « connected » first', async () => {
    stale()
    const keychain: Probe = () => true
    // Before Claude Code has answered: no (a « connected » said too early is what sent the onboarding past the sign-in).
    expect(claudeLoggedIn('darwin', keychain, T0)).toBe(false)
    await refreshClaudeStatus(false, T0)
    expect(claudeLoggedIn('darwin', keychain, T0)).toBe(false)
    expect(claudeLoggedIn('darwin', keychain, T0, true)).toBe(false)
    expect(call).toHaveBeenCalledTimes(1)
  })

  it('a stale credentials file (expired token, no refresh possible) on Linux: not logged in', async () => {
    inFile(login({ accessToken: 'sk-ant-oat01-old', refreshToken: 'old', expiresAt: 1 }))
    await refreshClaudeStatus(true, T0)
    expect(claudeLoggedIn('linux', no, T0)).toBe(false)
    expect(claudeLoggedIn('linux', no, T0, true)).toBe(false)
  })

  it('really signed in: logged in; no trace at all: Claude Code is not even asked', async () => {
    expect(claudeLoggedIn('linux', no, T0)).toBe(false)
    expect(call).not.toHaveBeenCalled()
    answer = yes()
    inFile(login({ accessToken: 't' }))
    await refreshClaudeStatus(true, T0)
    expect(claudeLoggedIn('linux', no, T0)).toBe(true)
  })

  // 2026-12-02, the same Mac: Claude Code said signed out, then one call did not answer (a timeout), the old trace
  // decided again, and weevboss said « Claude is connected ». Could not be asked is never a yes.
  it('Claude Code cannot be asked (a timeout, a crash) and never answered: not logged in, whatever the trace', async () => {
    answer = null
    inFile(login({ accessToken: 't' }))
    await refreshClaudeStatus(true, T0)
    expect(claudeLoggedIn('linux', no, T0)).toBe(false)
    stale()
    expect(claudeLoggedIn('darwin', () => true, T0)).toBe(false)
  })

  it('a failed call keeps Claude Code\'s last real answer: a « no » stays no, a « yes » stays yes', async () => {
    stale()
    await refreshClaudeStatus(true, T0)
    expect(claudeLoggedIn('darwin', () => true, T0)).toBe(false)
    answer = null
    await refreshClaudeStatus(true, T0 + 31_000)
    expect(claudeLoggedIn('darwin', () => true, T0 + 31_000)).toBe(false)
    answer = yes()
    await refreshClaudeStatus(true, T0 + 62_000)
    expect(claudeLoggedIn('darwin', () => true, T0 + 62_000)).toBe(true)
    answer = null
    expect(await refreshClaudeStatus(true, T0 + 93_000)).toBe(false)
    expect(claudeLoggedIn('darwin', () => true, T0 + 93_000)).toBe(true)
  })

  it('a Claude Code too old for `auth status` (it says so itself): the trace decides, as before', async () => {
    call.mockImplementation(async () => 'old')
    inFile(login({ accessToken: 't' }))
    await refreshClaudeStatus(true, T0)
    expect(claudeLoggedIn('linux', no, T0)).toBe(true)
    expect(tooOld("error: unknown option '--json'")).toBe(true)
    expect(tooOld('error: unknown command \'auth\'')).toBe(true)
    expect(tooOld('Error: something crashed')).toBe(false)
  })

  it('the answer read even with a line around its JSON (a notice printed first)', () => {
    expect(parseAuthStatus(`Update available\n${OUT_IN}\n`)).toEqual(parseAuthStatus(OUT_IN))
  })

  it('a refusal outlives a restart of weevilsd: the same login is still refused, a new one lifts it', async () => {
    const file = path.join(os.tmpdir(), `refused-${process.pid}-${Date.now()}.json`)
    setClaudeStatusCall(call, file)
    answer = yes()
    inFile(login({ accessToken: 'sk-ant-oat01-revoked', expiresAt: 4102444800000 }))
    await refreshClaudeStatus(true, T0)
    claudeRefused()
    expect(claudeLoggedIn('linux', no, T0)).toBe(false)
    // A restart: everything in memory is gone, Claude Code still says yes for that same login.
    setClaudeStatusCall(call, file)
    await refreshClaudeStatus(true, T0 + 1000)
    expect(claudeLoggedIn('linux', no, T0 + 1000)).toBe(false)
    // Signed in again: a new expiry from Claude Code, a rewritten file.
    answer = yes('2027-03-03')
    inFile(login({ accessToken: 'sk-ant-oat01-new', expiresAt: 4102444900000 }))
    await refreshClaudeStatus(true, T0 + 2000)
    expect(claudeLoggedIn('linux', no, T0 + 2000)).toBe(true)
    expect(fs.existsSync(file)).toBe(false)
  })

  it('its answer is kept 30 s, then asked again in the background; a sign-in is seen once it has answered', async () => {
    stale()
    await refreshClaudeStatus(false, T0)
    expect(claudeLoggedIn('darwin', () => true, T0 + 10_000)).toBe(false)
    expect(call).toHaveBeenCalledTimes(1)
    answer = yes()
    expect(claudeLoggedIn('darwin', () => true, T0 + 31_000)).toBe(false)
    await refreshClaudeStatus(false, T0 + 31_000)
    expect(call).toHaveBeenCalledTimes(2)
    expect(claudeLoggedIn('darwin', () => true, T0 + 31_000)).toBe(true)
  })

  it('a turn refused for its login: no, even while Claude Code still says yes, until the login changes', async () => {
    answer = yes()
    inFile(login({ accessToken: 'sk-ant-oat01-revoked', expiresAt: 4102444800000 }))
    await refreshClaudeStatus(true, T0)
    expect(claudeLoggedIn('linux', no, T0)).toBe(true)
    claudeRefused()
    expect(claudeLoggedIn('linux', no, T0)).toBe(false)
    await refreshClaudeStatus(true, T0 + 40_000)
    expect(claudeLoggedIn('linux', no, T0 + 40_000)).toBe(false)
    // Signed in again (the app's sign-in, or a terminal): a new expiry, a rewritten file.
    answer = yes('2027-01-01')
    await refreshClaudeStatus(true, T0 + 50_000)
    expect(claudeLoggedIn('linux', no, T0 + 50_000)).toBe(true)
  })

  it('a refusal on a Mac (no file): held by Claude Code\'s answer, lifted by a new login', async () => {
    answer = yes()
    await refreshClaudeStatus(true, T0)
    expect(claudeLoggedIn('darwin', () => true, T0)).toBe(true)
    claudeRefused()
    forgetClaudeOauth()
    await refreshClaudeStatus(true, T0)
    expect(claudeLoggedIn('darwin', () => true, T0)).toBe(false)
    answer = yes('2027-02-02')
    await refreshClaudeStatus(true, T0 + 1000)
    expect(claudeLoggedIn('darwin', () => true, T0 + 1000)).toBe(true)
  })
})

// The real Claude Code, when this machine has it: a throwaway HOME with only the traces of an old login.
describe.skipIf(!which('claude'))('the real `claude auth status` on a stale config', () => {
  afterEach(() => setClaudeStatusCall())
  it('the account noted in ~/.claude.json and an empty credentials file: Claude Code says signed out, so does weevils', async () => {
    vi.stubEnv('WEEVILS_CLAUDE_STATUS', '')
    setClaudeStatusCall()
    fs.writeFileSync(ACCOUNT, JSON.stringify({ oauthAccount: { emailAddress: 'u@example.com', accountUuid: 'a' } }))
    inFile('{"claudeAiOauth":{}}')
    await refreshClaudeStatus(true)
    expect(claudeLoggedIn('linux', () => true)).toBe(false)
    expect(claudeLoggedIn('darwin', () => true)).toBe(false)
  }, 30_000)

  it('an expired token that cannot be refreshed: signed out', async () => {
    vi.stubEnv('WEEVILS_CLAUDE_STATUS', '')
    setClaudeStatusCall()
    inFile(login({ accessToken: 'sk-ant-oat01-old', refreshToken: 'old', expiresAt: 1 }))
    await refreshClaudeStatus(true)
    expect(claudeLoggedIn('linux', () => false)).toBe(false)
  }, 30_000)
})
