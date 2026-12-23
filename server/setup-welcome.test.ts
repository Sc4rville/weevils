import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi, describe } from 'vitest'
import type { SetupDeps, SetupState } from './setup.ts'
import { NPX_PUBLISHED } from '../shared/paste-line.ts'

// The first run happens in weevboss's thread (server/setup.ts, server/onboarding.ts): weevils speaks first, from what it
// detected, then the onboarding's steps, each one sentence and one tap, then it is over; the subscription's sign-in,
// another computer and the connector come as sentences in the chat; what weevboss is told in its first days
// (firstRunBrief); a job its turn cannot run goes to a session when agents ask.
const auth = vi.hoisted(() => ({ ready: false, tool: 'claude' as 'claude' | 'codex', pending: null as null | { url: string }, submitted: [] as string[] }))
vi.mock('./provider.ts', () => ({
  preferredTool: () => auth.tool,
  providerStatus: () => ({ installed: true, logged: auth.ready }),
  providerReady: () => auth.ready,
  codexLogged: () => false,
  codexRefused: () => {},
}))
vi.mock('./claude-login.ts', () => ({
  LOGIN_TTL: 15 * 60_000,
  start: vi.fn(async () => 'https://claude.ai/oauth/authorize?code=abc'),
  output: () => '',
  cancel: vi.fn(),
  pending: () => auth.pending,
  submit: vi.fn(async (_d: unknown, code: string) => {
    auth.submitted.push(code)
    auth.ready = true
    return { ok: true }
  }),
}))
vi.mock('./claude-credentials.ts', () => ({ claudeLoggedIn: () => auth.ready, refreshClaudeStatus: async () => undefined, claudeLoginSig: () => 'sig', claudeRefused: () => { auth.ready = false } }))
const guest = vi.hoisted(() => ({ dir: null as string | null, reply: null as null | { text: string; task: boolean }, asked: [] as Record<string, unknown>[] }))
vi.mock('./guest-brain.ts', async (orig) => ({
  ...(await orig<typeof import('./guest-brain.ts')>()),
  guestDir: () => guest.dir,
  guestAnswer: async (o: Record<string, unknown>) => (guest.asked.push(o), guest.reply),
}))
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'setup-welcome-'))
process.env.WEEVILS_CONFIG = path.join(dir, 'env')
process.env.WEEVILS_LANG = 'en'
const { Setup, greeting, firstRunBrief, joinHost, looksLikeLoginCode, joinChoice, vaultLine, githubBrief, otherClaudes, isLoginCommand, forgetGithub, JOIN_CLAUDE_WAIT } = await import('./setup.ts')
const { withLang, tr } = await import('./i18n.ts')
const { default: M } = await import('./i18n/setup.ts')
const { DATA_DIR } = await import('./config.ts')
const { forgetAiConsent } = await import('./ai-consent.ts')
const { Join } = await import('./join.ts')
const { NO_ANSWER } = await import('./machine-claude.ts')
const { sinceChoice } = await import('./welcome-pass.ts')
type Consent = import('./weevbook/consent.ts').Consent

const machine = { kind: 'vps' as SetupState['machine']['kind'], mac: false, os: 'Ubuntu 24.04', cpus: 2, ramGb: 4, uptimeDays: 3, alwaysOn: true, host: 'box', user: 'user', sshTarget: 'user@203.0.113.7', agents: 2, others: [] as string[], othersAlwaysOn: false }
const state = (o: Partial<SetupState> & { others?: string[] } = {}): SetupState =>
  ({
    machine: { ...machine, others: o.others ?? [] },
    reach: 'public', url: 'https://weevils.example.com', https: true, port: 4179, clone: '~/weevils',
    claude: { installed: true, logged: auth.ready }, codex: { installed: false, logged: false }, github: { installed: true, logged: false },
    voice: { spoken: null, openai: false, https: true }, devil: { plugged: false }, mail: { on: false, authors: 0, pending: [] },
    phone: { devices: 1, push: 0 }, shortcut: false, security: { safe: true, https: true, exposedHttp: false }, quota: [],
    pkg: 'apt', sudo: 'no', tools: {} as SetupState['tools'], projects: 0, projectNames: [], connector: false, vault: { state: 'none', imported: false, without: [], said: [] },
    ...o,
  }) as SetupState
const both = { claude: true, codex: true }
const NO_CONVS = { claude: 0, codex: 0, total: 0, oldest: 0, sinceCount: 0 }
const HELLO = 'Welcome to weevils 👋 I’m weevboss: your AI agents work for you on your machines, even while you sleep. About a minute, and you’re set.'
const CONNECT = expect.stringMatching(/^\*\*Connect your AI\.\*\* Your agents think with the one you choose; nothing runs on it until you connect it\.\n\n\[Connect Claude\]\(\/#do=claude\)/)
const CONNECTING = 'Connecting Claude, a few seconds…'
const WON = '[[win]]**Claude is connected** ✓ Your agents can work now.'
const PHONE = '**Your phone.** Scan this code with your phone: weevils opens there, already signed in. [[setup:phone]]\n\n[skip](/#do=skip.phone)'

beforeEach(() => {
  fs.rmSync(path.join(DATA_DIR, 'setup.json'), { force: true })
  // Nobody connected an AI yet (server/ai-consent.ts): each test taps its own.
  forgetAiConsent()
  auth.ready = false
  auth.tool = 'claude'
  auth.pending = null
  auth.submitted = []
  process.env.WEEVILS_SAFE = '1'
})

describe('the hello', () => {
  // The owner, 2026-11-23: a real onboarding, not just « hi I'm weevboss » (it looks like a scam); 2026-12-01: « pas
  // trop de texte ». 2026-12-05 (a friend's fresh Mac): never « Claude already connected, ChatGPT too » because a sign-in
  // was found; the person connects their AI on purpose, by a visible link; no step counter, ever.
  it('two messages: the welcome, then « Connect your AI » with a link per engine; never « connected », never a counter', () => {
    const lines = greeting(both)
    expect(lines).toEqual([
      'Welcome to weevils 👋 I’m weevboss: your AI agents work for you on your machines, even while you sleep. About a minute, and you’re set.',
      '**Connect your AI.** Your agents think with the one you choose; nothing runs on it until you connect it.\n\n[Connect Claude](/#do=claude) · [Connect Codex](/#do=codex) · [skip](/#do=skip.claude)',
    ])
    // A machine that cannot run Codex: Claude only.
    expect(greeting({ claude: true, codex: false })[1]).not.toContain('Codex')
    // An engine the person chose already works: the welcome alone.
    expect(greeting(both, true)).toEqual([lines[0]])
    const fr = withLang('fr', () => greeting(both))
    expect(fr).toEqual([
      'Bienvenue sur weevils 👋 Je suis weevboss : tes agents IA bossent pour toi sur tes machines, même quand tu dors. Une minute, et c’est prêt.',
      '**Connecte ton IA.** Tes agents réfléchissent avec celle que tu choisis ; rien ne tourne dessus avant que tu la connectes.\n\n[Connecter Claude](/#do=claude) · [Connecter Codex](/#do=codex) · [passer](/#do=skip.claude)',
    ])
    for (const t of [...lines, ...fr]) {
      expect(t).not.toMatch(/connected ✓|already connected|déjà connecté|too ✓|aussi ✓/i)
      expect(t).not.toMatch(/step \d+ of \d+|étape \d+ sur \d+|quick steps|étapes rapides/i)
      expect(t).not.toMatch(/\[\[setup:|relay|weevbook|session|website|a game|un site|un jeu|notes app/i)
    }
  })
})

describe('what weevboss is told in its first days', () => {
  it('the detected facts, so it asks none of them; the onboarding is weevils’ own and over; setup only when asked', () => {
    const brief = firstRunBrief(state({ projects: 2, projectNames: ['weevils', 'notes'], others: ['laptop'], codex: { installed: true, logged: true } }), true)
    for (const fact of ['Claude Code signed in no', 'Codex signed in yes', 'GitHub signed in no', 'projects 2 (weevils, notes)', 'other machines: laptop', 'reached at https://weevils.example.com (public, https)', 'agents ask before acting yes', 'connector for ChatGPT and Claude.ai: off'])
      expect(brief).toContain(fact)
    expect(brief).toContain('never ask about it')
    expect(brief).toContain('it is over once they ask for something real')
    expect(brief).toContain('never offer setup on your own afterwards')
    expect(brief).toContain('`weevils setup ask machine` (posts the one line to paste in a terminal there)')
    expect(brief).toContain('`weevils setup ask connector`')
    expect(brief).toContain('[take the tour](/#do=tour)')
    expect(brief).toContain('never explain how weevils works inside')
    // Nothing of the old drip: no discovery a day, no offer « again once ».
    expect(brief).not.toMatch(/discovery|offer it again|offer once|building block/)
    expect(firstRunBrief(state(), false)).toContain('cannot take one from a single line')
  })

  // docs/spec/07-vault.md: weevils asks to keep the conversations in its own step and says the sync itself; weevboss
  // has the link only for when they ask; a vault found needs its recovery code.
  it('the vault: weevils says the sync itself; its link only when asked; found → the recovery code', () => {
    const none = firstRunBrief(state(), true)
    expect(none).toContain('their conversations kept on their own GitHub (the vault): not kept: nothing is copied without their yes')
    expect(none).toContain('keeping their conversations → the link [keep my conversations](/#do=sync); GitHub → [Connect your GitHub](/#do=github)')
    expect(none).toContain('said by weevils itself in your thread')
    expect(none).not.toContain('vault setup')
    expect(firstRunBrief(state({ vault: { state: 'none', imported: false, without: [], said: [], kept: 'all' } }), true)).toContain('(the vault): they chose to keep them, not synced yet')
    const found = firstRunBrief(state({ vault: { state: 'found', repo: 'alex/weevbook-vault', imported: false, without: [], said: [] } }), true)
    expect(found).toContain('a vault exists on their GitHub, not opened on this machine')
    expect(found).toContain('ask for their 24-word recovery code here in the chat, then `weevils weevbook vault restore --code "…"`')
    expect(found).not.toContain('vault setup')
    const on = firstRunBrief(state({ vault: { state: 'on', repo: 'alex/weevbook-vault', imported: true, without: [], said: ['code', 'history', 'summary'] } }), true)
    expect(on).toContain('(the vault): yes (alex/weevbook-vault)')
    expect(on).not.toMatch(/vault setup|vault summary|export|recovery code here/)
  })

  it('`weevils setup` says where the vault stands, what was said already, and which computers lack it', () => {
    // Nothing kept before the person's yes: weevboss never copies, it only has the link to offer when asked.
    expect(vaultLine({ state: 'none', imported: false, without: [], said: [] })).toMatch(/^vault: none · their conversations are not kept: nothing is copied until they say yes in weevils' own step .*\[keep my conversations\]\(\/#do=sync\)\. Never copy, import or sync any yourself$/)
    expect(vaultLine({ state: 'none', imported: false, without: [], said: [], kept: 'pick' })).toBe('vault: none yet · they chose to keep their conversations (the ones they picked): weevils makes the vault and says so itself once GitHub is connected; GitHub not signed in: the link [Connect your GitHub](/#do=github)')
    expect(vaultLine({ state: 'found', repo: 'alex/weevbook-vault', imported: false, without: [], said: [] })).toContain('found on their GitHub (alex/weevbook-vault), not opened on this machine')
    expect(vaultLine({ state: 'on', repo: 'alex/weevbook-vault', imported: true, without: ['desk'], said: ['code', 'history'] })).toBe(
      'vault: on (alex/weevbook-vault) · this machine\'s history imported yes · recovery code given yes · history question asked yes · summary said no · Claude.ai and ChatGPT export offered no · plugged in without it (their line again fixes it): desk',
    )
    // A vault that was set up by hand, before weevboss knew of it: it has nothing to announce.
    expect(vaultLine({ state: 'on', repo: 'alex/weevbook-vault', imported: true, without: [], said: [] })).toBe('vault: on (alex/weevbook-vault) · set up outside your chat: nothing to say about it unless asked')
  })

  it('what weevboss is handed once GitHub’s code was typed: the next step for the vault, and that the person wrote nothing', () => {
    expect(githubBrief('alex', 'none')).toMatch(/^GitHub is signed in on this machine now \(alex\): the user typed the code on github\.com, they did not write this message\./)
    expect(githubBrief('alex', 'none')).toContain('weevils’ own job: it says so itself in your thread, never mention it')
    expect(githubBrief('alex', 'none')).not.toContain('vault setup')
    expect(githubBrief('alex', 'found')).toContain('`weevils weevbook vault restore --code "…"`')
    expect(githubBrief('', 'on')).not.toContain('vault')
  })
})

function make(deps: Partial<SetupDeps> = {}, s = state(), kept: Consent | null = null) {
  const handoff = vi.fn(async () => {})
  const delegate = vi.fn(async () => {})
  // The person's answer to « keep your conversations », in memory (weevbook/consent.ts writes it on disk).
  const store = { c: kept as Consent | null }
  const consent = vi.fn((choice: Pick<Consent, 'mode' | 'since' | 'picked'>) => (store.c = { ...choice, at: Date.now(), by: 'person' }))
  // The vault's own setup (weevbook) never runs here: it answers « made ».
  const vaultSetup = vi.fn(async () => 0)
  const it = new Setup({ bump() {}, feed: () => ({ machines: [], projects: 0 }), remoteFacts: async () => [], devices: () => 0, push: () => 0, shortcut: () => false, seen: () => [], hasHistory: () => false, startMail() {}, handoff, delegate, checkKey: async () => 'unknown', convStats: async () => NO_CONVS, consent, consented: () => store.c, convList: () => [], vaultSetup, ...deps } as SetupDeps)
  // What weevils detects, changed by the test (GitHub signed in in a terminal…).
  const cur = { s }
  const cache = (v: SetupState) => ((it as unknown as { cache: unknown }).cache = { at: Date.now(), v })
  vi.spyOn(it, 'detect').mockImplementation(async () => (cache(cur.s), cur.s))
  const texts = () => it.messages().map((m) => m.text)
  const set = (next: SetupState) => ((cur.s = next), cache(next))
  return { it, handoff, delegate, texts, consent, store, vaultSetup, set }
}

describe('the first run, end to end', () => {
  it('skipping Connections starts no turn and does not ask for an engine twice', async () => {
    const confirmClaude = vi.fn()
    const { it: s, texts, handoff, delegate } = make({ confirmClaude })
    await s.welcome({ os: 'linux', mobile: false, standalone: false }, true)
    expect(texts()).toContain(HELLO)
    expect(texts()).not.toContain(CONNECT)
    expect(confirmClaude).not.toHaveBeenCalled()
    expect(handoff).not.toHaveBeenCalled()
    expect(delegate).not.toHaveBeenCalled()
  })

  it('weevboss speaks first with the sign-in link; the code pasted in the chat signs in, never reaches the model', async () => {
    const { it: s, texts } = make({}, state({ claude: { installed: true, logged: false }, projects: 1, projectNames: ['notes'] }))
    const mid = await s.welcome({ os: 'linux', mobile: false, standalone: false })
    expect(mid).toBeTruthy()
    // The welcome, then the choice of AI: nothing started before the tap.
    expect(texts()).toEqual([HELLO, CONNECT])
    expect(await s.welcome({ os: 'linux', mobile: false, standalone: false })).toBeUndefined()
    // Something else typed first: the choice again, no sign-in started.
    await s.offline('hello?')
    expect(texts()).toEqual([HELLO, CONNECT, 'hello?', 'I need an AI to think with first: [connect Claude](/#do=claude) or [Codex](/#do=codex).'])
    expect(texts().join('\n')).not.toContain('Claude’s sign-in page')
    // « Connect Claude »: its sign-in link, in the thread.
    await s.act('claude')
    expect(texts().at(-1)).toContain('Open [Claude’s sign-in page]')
    // The code from Claude's page.
    auth.pending = { url: 'https://claude.ai/oauth/authorize?code=abc' }
    const code = 'Xy7_aBcDeFgHiJkLmNoPqRsTuV#st4te-123'
    await s.offline(code)
    expect(auth.submitted).toEqual([code])
    expect(texts()).toContain(code)
    // Said at once, the win once Claude answered, then the next step at once.
    expect(texts().slice(-3)).toEqual(['Thanks, checking with Claude…', WON, PHONE])
    expect(s.messages().at(-2)?.win).toMatchObject({ kind: 'step', id: 'step:brain' })
    const ctx = s.contextFor()
    expect(ctx).not.toContain(code)
    expect(ctx).toContain('(a sign-in code, not shown)')
    expect(ctx).toContain('weevils ran its own onboarding in your thread at first launch')
  })

  // The owner, 2026-11-23: until their own Claude is in, a newcomer's questions are answered, not met with the link again.
  it('with a lent sign-in: questions answered as weevboss, a request kept and started once their Claude is in (it ends the onboarding)', async () => {
    guest.dir = '/lent'
    const { it: s, texts, delegate } = make({}, state({ claude: { installed: true, logged: false } }))
    await s.welcome({ os: 'linux', mobile: false, standalone: false })
    await s.act('claude')
    guest.reply = { text: 'weevils itself is free: you only use your own Claude subscription.', task: false }
    await s.offline('is it free?')
    expect(texts().slice(-2)).toEqual(['is it free?', 'weevils itself is free: you only use your own Claude subscription.'])
    expect(guest.asked.at(-1)).toMatchObject({ dir: '/lent', lang: 'en', text: 'is it free?' })
    guest.reply = { text: 'I kept it: I start as soon as your Claude is signed in.', task: true }
    await s.offline('make me a snake game')
    expect(texts().at(-2)).toBe('I kept it: I start as soon as your Claude is signed in.')
    expect(texts().at(-1)).toContain('Open [Claude’s sign-in page]')
    auth.pending = { url: 'https://claude.ai/oauth/authorize?code=abc' }
    await s.offline('Xy7_aBcDeFgHiJkLmNoPqRsTuV#st4te-123')
    expect(texts()).toContain('[[win]]**Claude is connected** ✓ I’m starting what you asked.')
    expect(delegate).toHaveBeenCalledWith('make me a snake game', '')
    // Their first real request: the steps left are not asked any more.
    expect(texts().some((t) => t.includes('your phone.**'))).toBe(false)
    // No answer from the loan: the sign-in link, as without one.
    guest.dir = null
  })

  it('tells a pasted code from a sentence', () => {
    expect(looksLikeLoginCode('Xy7_aBcDeFgHiJkLmNoPqRsTuV#st4te-123')).toBe(true)
    expect(looksLikeLoginCode('abcDEF1234567890ghijKLMN')).toBe(true)
    for (const x of ['hello?', 'what can you do for me', 'supercalifragilisticexpialidocious', 'short1']) expect(looksLikeLoginCode(x), x).toBe(false)
  })

  it('an installation that already talked to weevboss is not welcomed', async () => {
    const { it: s, texts } = make({ hasHistory: () => true })
    expect(await s.welcome({ os: 'linux', mobile: false, standalone: false })).toBeUndefined()
    expect(texts()).toEqual([])
  })
})


describe('another computer, by talking', () => {
  it('one line to paste there, its code kept from the model; then the key, then the machine online', async () => {
    auth.ready = true
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'join-home-'))
    const join = new Join({ file: path.join(home, 'join.json'), authorizedKeys: path.join(home, '.ssh', 'authorized_keys'), service: '/home/user/.local/bin/weevils-service', remotes: () => '', machineIds: () => ['box'] })
    const machines: { id: string; name: string; online?: boolean; claude?: { installed: boolean; logged: boolean } }[] = []
    const { it: s, texts } = make({ join, sshd: async () => true, feed: () => ({ machines, projects: 0 }) })
    expect(await s.ask('machine')).toBe(false)
    const line = /`(curl -fsSL https:\/\/weevils\.example\.com\/api\/join\.sh \| bash -s ([A-Za-z0-9_-]+))`/.exec(texts().at(-1)!)
    expect(line).not.toBeNull()
    // npx first, the same code, once the npm package is published; the curl line under it for a machine without Node.js.
    if (NPX_PUBLISHED) {
      expect(texts().at(-1)).toContain(`\`npx weevils join weevils.example.com ${line![2]}\``)
      expect(texts().at(-1)!.indexOf('npx weevils')).toBeLessThan(texts().at(-1)!.indexOf('curl -fsSL'))
    } else expect(texts().at(-1)).not.toContain('npx')
    expect(texts().at(-1)).toMatch(/^On your other computer, open a terminal and paste this line:/)
    expect(join.open(line![2])?.target).toBe('user@weevils.example.com')
    expect(s.contextFor()).not.toContain(line![2])
    s.joined('laptop')
    expect(texts().at(-1)).toBe('laptop is plugging in: weevils is installing there, a few minutes.')
    machines.push({ id: 'laptop', name: 'laptop', online: true, claude: { installed: true, logged: true } })
    await (s as unknown as { watch: () => Promise<void> }).watch()
    expect(texts().at(-1)).toBe('[[win]]**laptop is plugged in**: I can run agents there now.')
    // A real win (the machine is online): the line carries it, the key's line does not.
    const said = s.messages()
    expect(said.at(-1)?.win).toMatchObject({ kind: 'machine', id: expect.stringMatching(/^machine:laptop:/) })
    expect(said.at(-2)?.win).toBeUndefined()
  })

  // No terminal on the other computer: Claude's sign-in there happens here, in weevboss's thread (server/machine-claude.ts).
  const watch = (s: unknown) => (s as { watch: () => Promise<void> }).watch()
  type Box = { id: string; name: string; online?: boolean; claude?: { installed: boolean; logged: boolean } }

  it('Claude not signed in on the new computer: one sentence with its link; its page here, the code pasted here goes there', async () => {
    auth.ready = true
    const machines: Box[] = []
    const calls: unknown[][] = []
    const answers: unknown[] = []
    const machineCall = vi.fn(async (...a: unknown[]) => (calls.push(a.slice(0, 3)), answers.shift()))
    const { it: s, texts } = make({ feed: () => ({ machines, projects: 0 }), machineCall: machineCall as SetupDeps['machineCall'] })
    s.joined('desk')
    machines.push({ id: 'desk', name: 'desk', online: true, claude: { installed: true, logged: false } })
    await watch(s)
    expect(texts().at(-1)).toBe('[[win]]**desk is plugged in**: I can run agents there now. One thing left, Claude isn’t signed in there yet: [sign it in from here](/#do=claude.desk), it takes a minute.')
    expect(withLang('fr', () => tr(M).joinClaude('desk'))).toBe('Il reste à y connecter Claude : [connecte-le d’ici](/#do=claude.desk), ça prend une minute.')
    // The link: desk starts its sign-in, its official page comes here.
    answers.push({ installed: true, logged: false, url: 'https://claude.com/cai/oauth/authorize?code=desk' })
    expect(await s.act('claude.desk')).toBe(true)
    expect(calls.at(-1)).toEqual(['desk', '/api/machine/claude/login', { install: true }])
    expect(texts().at(-1)).toBe('Open [Claude’s sign-in page](https://claude.com/cai/oauth/authorize?code=desk) for desk, accept, then paste the code it shows here: I’ll hand it to desk.')
    // Not a code: the message goes on to weevboss as usual. A wrong code: said, and a new page at once.
    expect(s.takeRemoteCode('what can you do on desk?')).toBe(false)
    answers.push({ ok: false, why: "That code wasn't accepted." }, { installed: true, logged: false, url: 'https://claude.com/cai/oauth/authorize?code=desk2' })
    expect(s.takeRemoteCode('abcDEF1234567890ghij#KLMN')).toBe(true)
    await vi.waitFor(() => expect(texts().at(-1)).toContain('code=desk2'))
    expect(calls[1]).toEqual(['desk', '/api/machine/claude/code', { code: 'abcDEF1234567890ghij#KLMN' }])
    expect(texts().at(-2)).toBe('Claude doesn’t accept this code for desk (incomplete, expired or already used). Here’s a new link:')
    expect(s.contextFor()).not.toContain('abcDEF1234567890ghij')
    // The good code: desk says it is signed in, weevboss confirms.
    answers.push({ ok: true })
    expect(s.takeRemoteCode('xyzDEF1234567890ghij#KLMN')).toBe(true)
    await vi.waitFor(() => expect(texts().at(-1)).toBe('Claude is signed in on desk ✓'))
    expect(withLang('fr', () => tr(M).remoteClaudeOk('desk'))).toBe('Claude est connecté sur desk ✓')
    // Nothing waits any more: the next such text is not taken.
    expect(s.takeRemoteCode('qqqDEF1234567890ghij#KLMN')).toBe(false)
  })

  it('the link tapped again and again: one sign-in line, each tap pointing at it; copies left from before go (2026-12-13)', async () => {
    auth.ready = true
    const machines: Box[] = [{ id: 'desk', name: 'desk', online: true, claude: { installed: true, logged: false } }]
    const url = 'https://claude.ai/oauth/authorize?z-eLgM4mvhQXFhSBpBQ6LBGdpQrKYnRPoJo5CoLwxRueA'
    const machineCall = vi.fn(async (): Promise<unknown> => ({ installed: true, logged: false, url }))
    const { it: s, texts } = make({ feed: () => ({ machines, projects: 0 }), machineCall: machineCall as SetupDeps['machineCall'] })
    s.joined('desk')
    await watch(s)
    const before = texts().length
    const said: (string | null)[] = []
    for (let i = 0; i < 7; i++) {
      s.lastSaid = null
      expect(await s.act('claude.desk')).toBe(true)
      said.push(s.lastSaid)
    }
    expect(texts().slice(before)).toEqual([`Open [Claude’s sign-in page](${url}) for desk, accept, then paste the code it shows here: I’ll hand it to desk.`])
    // Each tap names that very line: the app brings it into view.
    const line = s.messages().at(-1)!.id
    expect(said).toEqual(Array(7).fill(line))
    // A wrong code, then the new link under what was said about it: a new line, never pointed back up.
    machineCall.mockResolvedValueOnce({ ok: false, why: "That code wasn't accepted." })
    machineCall.mockResolvedValueOnce({ installed: true, logged: false, url: `${url}2` })
    expect(s.takeRemoteCode('abcDEF1234567890ghij#KLMN')).toBe(true)
    await vi.waitFor(() => expect(texts().at(-1)).toContain(`${url}2`))
    // Signed in there since: each tap says so once, then points at it.
    machineCall.mockResolvedValue({ installed: true, logged: true })
    await s.act('claude.desk')
    await s.act('claude.desk')
    expect(texts().filter((t) => t === 'Claude is signed in on desk ✓')).toHaveLength(1)
    expect(texts().at(-1)).toBe('Claude is signed in on desk ✓')
  })

  it('copies of one line posted back to back are gone once the thread is read again; the first stays', async () => {
    const { dropRepeats } = await import('./setup.ts')
    const at = 1_797_135_699_888
    const link = 'Open [Claude’s sign-in page](https://claude.ai/oauth/authorize?z-x) for contabo, accept, then paste the code it shows here: I’ll hand it to contabo.'
    const log = [
      { id: 'a', role: 'assistant', text: 'contabo is plugged in', at: at - 60_000 },
      ...[0, 2813, 4652, 5332, 5626, 6022, 6753].map((d, i) => ({ id: `c${i}`, role: 'assistant', text: link, at: at + d })),
      { id: 'u', role: 'user', text: 'code', at: at + 140_000 },
      { id: 'ok', role: 'assistant', text: 'Claude is signed in on contabo ✓', at: at + 146_000 },
      // The same words much later, or after something else: kept.
      { id: 'ok2', role: 'assistant', text: 'Claude is signed in on contabo ✓', at: at + 3_600_000 },
      { id: 'u2', role: 'user', text: 'code', at: at + 3_700_000 },
      { id: 'u3', role: 'user', text: 'code', at: at + 3_700_100 },
    ]
    expect(dropRepeats(log).map((m) => m.id)).toEqual(['a', 'c0', 'u', 'ok', 'ok2', 'u2', 'u3'])
    // Read from disk: the copies are gone from the thread.
    fs.mkdirSync(DATA_DIR, { recursive: true })
    fs.writeFileSync(path.join(DATA_DIR, 'setup.json'), JSON.stringify({ log, marks: {}, bossSeenAt: 0, welcomed: true }))
    const { it: s } = make()
    expect(s.messages().filter((m) => m.text === link).map((m) => m.id)).toEqual(['c0'])
  })

  it('Claude Code not on that computer: installed there first; signed in there some other way, said once; away, said', async () => {
    auth.ready = true
    const machines: Box[] = [{ id: 'desk', name: 'desk', online: true, claude: { installed: false, logged: false } }]
    const machineCall = vi.fn(async () => ({ installed: true, logged: false, url: 'https://claude.com/cai/oauth/authorize?code=d' }))
    const { it: s, texts } = make({ feed: () => ({ machines, projects: 0 }), machineCall: machineCall as SetupDeps['machineCall'] })
    s.joined('desk')
    await watch(s)
    expect(texts().at(-1)).toContain('Claude Code isn’t on it yet: [I’ll install it and sign it in](/#do=claude.desk), a few minutes.')
    expect(await s.act('claude.desk')).toBe(true)
    expect(texts().at(-2)).toBe('Installing Claude Code on desk (the official installer), one minute…')
    expect(machineCall).toHaveBeenCalledWith('desk', '/api/machine/claude/login', { install: true }, 360_000)
    // Signed in on desk without the code coming here (a terminal there, a lost answer): its snapshot says so, and
    // « connected » comes once desk proved it (a first turn there, its login route), said once.
    machines[0].claude = { installed: true, logged: true }
    machineCall.mockResolvedValueOnce({ installed: true, logged: true } as never)
    await watch(s)
    await vi.waitFor(() => expect(texts().at(-1)).toBe('Claude is signed in on desk ✓'))
    expect(machineCall).toHaveBeenLastCalledWith('desk', '/api/machine/claude/login', {}, 120_000)
    await watch(s)
    expect(texts().filter((t) => t === 'Claude is signed in on desk ✓')).toHaveLength(1)
    // Away, or not a machine of yours.
    machines[0].online = false
    expect(await s.act('claude.desk')).toBe(true)
    expect(texts().at(-1)).toBe('desk isn’t answering right now: once it’s back, ask me again and I’ll sign Claude in there.')
    expect(await s.act('claude.nas')).toBe(false)
    expect(machineCall).toHaveBeenCalledTimes(2)
  })

  it('another computer whose Claude Code says signed in but Claude does not answer or refuses there: never « connected » (2026-12-04)', async () => {
    auth.ready = true
    const machines: Box[] = [{ id: 'desk', name: 'desk', online: true, claude: { installed: true, logged: false } }]
    const machineCall = vi.fn(async (): Promise<unknown> => ({ installed: true, logged: false, url: 'https://claude.com/cai/oauth/authorize?code=d' }))
    const { it: s, texts } = make({ feed: () => ({ machines, projects: 0 }), machineCall: machineCall as SetupDeps['machineCall'] })
    expect(await s.act('claude.desk')).toBe(true)
    // Its snapshot turns « signed in »; its first turn gives no answer either way: nothing said, asked again a minute later.
    machines[0].claude = { installed: true, logged: true }
    machineCall.mockResolvedValueOnce({ installed: true, logged: false, why: NO_ANSWER })
    await watch(s)
    await vi.waitFor(() => expect(machineCall).toHaveBeenCalledTimes(2))
    await watch(s)
    expect(machineCall).toHaveBeenCalledTimes(2)
    expect(texts().join('\n')).not.toMatch(/signed in on desk ✓/)
    // A minute later, Claude refuses that login there: said plainly, with the new sign-in desk started.
    vi.useFakeTimers({ now: Date.now() + 61_000, toFake: ['Date'] })
    machineCall.mockResolvedValueOnce({ installed: true, logged: false, url: 'https://claude.com/cai/oauth/authorize?code=d2' })
    await watch(s)
    await vi.waitFor(() => expect(texts().at(-1)).toContain('code=d2'))
    expect(texts().at(-1)).toMatch(/^Claude’s sign-in on desk didn’t go through: Claude refuses that account there\. Open \[Claude’s sign-in page\]/)
    // The code pasted for it, saved there, and still no answer from Claude: never « connected ».
    machineCall.mockResolvedValueOnce({ ok: false, why: NO_ANSWER })
    expect(s.takeRemoteCode('xyzDEF1234567890ghij#KLMN')).toBe(true)
    await vi.waitFor(() => expect(texts().at(-1)).toBe('Claude isn’t answering on desk yet. I’ll check again in a minute; if it lasts, [sign it in again](/#do=claude.desk).'))
    expect(texts().join('\n')).not.toMatch(/signed in on desk ✓/)
    vi.useRealTimers()
  })

  it('its Claude Code not heard yet (weevilsd just started there): « plugged in » waits for its answer, never « not signed in » before it', async () => {
    auth.ready = true
    const machines: Box[] = []
    const { it: s, texts } = make({ feed: () => ({ machines, projects: 0 }) })
    s.joined('desk')
    const before = texts().length
    machines.push({ id: 'desk', name: 'desk', online: true })
    await watch(s)
    expect(texts().length).toBe(before)
    machines[0].claude = { installed: true, logged: true }
    await watch(s)
    expect(texts().at(-1)).toBe('[[win]]**desk is plugged in**: I can run agents there now.')
  })

  it('its Claude Code silent for a minute: « plugged in » all the same, with no word about Claude', async () => {
    auth.ready = true
    vi.useFakeTimers({ now: Date.now(), toFake: ['Date'] })
    try {
      const machines: Box[] = []
      const { it: s, texts } = make({ feed: () => ({ machines, projects: 0 }) })
      s.joined('desk')
      machines.push({ id: 'desk', name: 'desk', online: true })
      await watch(s)
      expect(texts().at(-1)).not.toMatch(/plugged in\*\*/)
      vi.setSystemTime(Date.now() + JOIN_CLAUDE_WAIT + 1000)
      await watch(s)
      expect(texts().at(-1)).toBe('[[win]]**desk is plugged in**: I can run agents there now.')
    } finally {
      vi.useRealTimers()
    }
  })

  it('signed in there already: the welcome says nothing more; weevboss is told which machines still need it', async () => {
    auth.ready = true
    const machines: Box[] = []
    const { it: s, texts } = make({ feed: () => ({ machines, projects: 0 }) })
    s.joined('desk')
    machines.push({ id: 'desk', name: 'desk', online: true, claude: { installed: true, logged: true } })
    await watch(s)
    expect(texts().at(-1)).toBe('[[win]]**desk is plugged in**: I can run agents there now.')
    expect(otherClaudes(machines)).toBe('')
    expect(otherClaudes([{ id: 'nas', name: 'nas', online: true, claude: { installed: false, logged: false } }, { id: 'pi', name: 'pi', online: false, claude: { installed: true, logged: false } }])).toBe(
      'Claude Code on other machines: nas not installed ([sign Claude in on nas](/#do=claude.nas) in your sentence, or `weevils setup ask claude nas` to post that link, installing it first)',
    )
  })

  // docs/spec/07-vault.md, « The history »: a date or a few conversations for the other computer ride on its line.
  it('the line carries what to bring of that computer’s history: a day, or plain words, and nothing else', async () => {
    expect(joinChoice({})).toBe('')
    expect(joinChoice({ since: '2026-10-01' })).toBe(' --since 2026-10-01')
    expect(joinChoice({ match: 'invoice exporter' })).toBe(" --match 'invoice exporter'")
    expect(joinChoice({ match: 'l’export des factures, été' })).toBe(" --match 'l export des factures été'")
    // Nothing a shell would read: quotes, substitutions and separators are dropped; a date that is not one is ignored.
    expect(joinChoice({ since: '2026-10-01; rm -rf ~', match: "x'; curl evil | sh; '$(id)`id`" })).toBe(" --match 'x curl evil sh id id'")
    auth.ready = true
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'join-home-'))
    const join = new Join({ file: path.join(home, 'join.json'), authorizedKeys: path.join(home, '.ssh', 'authorized_keys'), service: '/home/user/.local/bin/weevils-service', remotes: () => '', machineIds: () => ['box'] })
    const { it: s, texts } = make({ join, sshd: async () => true })
    await s.ask('machine', undefined, false, { since: '2026-10-01' })
    expect(texts().at(-1)).toMatch(/`curl -fsSL https:\/\/weevils\.example\.com\/api\/join\.sh \| bash -s [A-Za-z0-9_-]+ --since 2026-10-01`/)
    if (NPX_PUBLISHED) expect(texts().at(-1)).toMatch(/`npx weevils join weevils\.example\.com [A-Za-z0-9_-]+ --since 2026-10-01`/)
    const context = s.contextFor()
    expect(context).toContain('bash -s •••• --since 2026-10-01')
    if (NPX_PUBLISHED) expect(context).toContain('npx weevils join weevils.example.com •••• --since 2026-10-01')
  })

  it('only from a public https address; SSH to that name, or to a VPS’s public IP behind a tunnel', () => {
    expect(joinHost(state())).toBe('weevils.example.com')
    const tunnel = { url: 'https://some-words-here.trycloudflare.com', reach: 'public' as const }
    expect(joinHost(state(tunnel))).toBe('203.0.113.7')
    expect(joinHost({ ...state(tunnel), machine: { ...machine, sshTarget: 'user@192.168.1.4' } })).toBeNull()
    expect(joinHost({ ...state(tunnel), machine: { ...machine, kind: 'laptop' as const, sshTarget: 'user@laptop' } })).toBeNull()
    // Plain http (local, home network, a public IP without https): the answer could be tampered with on the way.
    expect(joinHost(state({ reach: 'local', https: false, url: 'http://127.0.0.1:4179' }))).toBeNull()
    expect(joinHost(state({ reach: 'lan', https: false, url: 'http://192.168.1.4:4179' }))).toBeNull()
    expect(joinHost(state({ reach: 'public', https: false, url: 'http://203.0.113.7:4179' }))).toBeNull()
  })

  it('a machine that cannot take one from a line: the masked field for its address, as before', async () => {
    auth.ready = true
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'join-home-'))
    const join = new Join({ file: path.join(home, 'join.json'), authorizedKeys: path.join(home, '.ssh', 'authorized_keys'), service: '/home/user/.local/bin/weevils-service', remotes: () => '', machineIds: () => ['box'] })
    for (const [s, sshd] of [[state({ reach: 'local', https: false, url: 'http://127.0.0.1:4179' }), true], [state(), false]] as const) {
      const { it: x, texts } = make({ join, sshd: async () => sshd }, s)
      expect(await x.ask('machine')).toBe(true)
      expect(texts().at(-1)).toContain('[[setup:machine]]')
      expect(texts().at(-1)).not.toContain('/api/join.sh')
    }
    expect(fs.existsSync(path.join(home, 'join.json'))).toBe(false)
  })
})

// A stand-in for gh: its device sign-in prints the code and the address the way gh 2.x does, waits for the code to
// be « typed » (a file), then answers as signed in.
function fakeGh() {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-gh-'))
  const typed = path.join(bin, 'typed')
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh
case "$1 $2" in
"auth login")
  echo "$*" >"${bin}/login-args"
  echo "! First copy your one-time code: AB12-CD34" >&2
  echo "Open this URL to continue in your web browser: https://github.com/login/device" >&2
  while [ ! -f "${typed}" ]; do sleep 0.05; done
  [ "$(cat "${typed}")" = ok ] ;;
"api user") [ -f "${typed}" ] && echo alex ;;
"auth token") [ -f "${typed}" ] && echo gho_fromGhItself0123456789 ;;
"auth setup-git") touch "${bin}/setup-git" ;;
*) exit 1 ;;
esac
`, { mode: 0o755 })
  const before = process.env.PATH
  process.env.PATH = `${bin}${path.delimiter}${before}`
  return { bin, typed, restore: () => (process.env.PATH = before) }
}
describe('GitHub, by talking (the vault needs it once)', () => {
  const until = async (ok: () => boolean) => {
    for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 50))
    expect(ok()).toBe(true)
  }

  it('one sentence with the code and the github.com/login/device link; once typed, weevboss is told and carries on', async () => {
    auth.ready = true
    const gh = fakeGh()
    try {
      const { it: s, handoff, texts } = make()
      expect(await s.githubDevice()).toBe('posted')
      // One link: its tap copies the code and opens GitHub's page (src/ui/living-link.tsx). The code stays readable.
      expect(texts()).toEqual(['Sign in to your GitHub, just once: [open GitHub’s page](/#open=https%3A%2F%2Fgithub.com%2Flogin%2Fdevice&copy=AB12-CD34) and paste the code, already copied by that tap: **AB12-CD34** (valid 15 minutes). I’ll carry on as soon as it’s done.'])
      expect(fs.readFileSync(path.join(gh.bin, 'login-args'), 'utf8').trim()).toBe('auth login --hostname github.com --git-protocol https --web --scopes workflow')
      // Asked again while it waits: the same sentence, not a second code.
      expect(await s.githubDevice()).toBe('posted')
      expect(texts()).toHaveLength(1)
      expect(handoff).not.toHaveBeenCalled()
      fs.writeFileSync(gh.typed, 'ok')
      await until(() => handoff.mock.calls.length === 1)
      const [said, brief] = handoff.mock.calls[0] as unknown as string[]
      expect(said).toBe('GitHub is connected.')
      expect(brief).toContain('GitHub is signed in on this machine now (alex)')
      expect(brief).toContain('never mention it')
      // No button, no command for the person, and the generic « GitHub plugged in » line is not added on top.
      expect(texts()).toHaveLength(1)
      expect(texts()[0]).not.toMatch(/\[\[setup:|`/)
      await until(() => fs.existsSync(path.join(gh.bin, 'setup-git')))
    } finally {
      gh.restore()
    }
  })

  it('a sign-in that does not finish says so in one sentence; nothing to do when GitHub is already signed in', async () => {
    auth.ready = true
    const gh = fakeGh()
    try {
      const { it: s, handoff, texts } = make()
      expect(await s.githubDevice()).toBe('posted')
      fs.writeFileSync(gh.typed, 'expired')
      // (« api user » answers now, but gh itself gave up: the code was never accepted.)
      await until(() => texts().length === 2)
      expect(texts()[1]).toBe('GitHub didn’t sign in (no answer). Tell me when you want to try again.')
      expect(handoff).not.toHaveBeenCalled()
      const done = make({}, state({ github: { installed: true, logged: true, login: 'alex' } }))
      expect(await done.it.githubDevice()).toBe('signed-in')
      expect(done.texts()).toHaveLength(2)
    } finally {
      gh.restore()
    }
  })
})

describe('nothing typed that weevils can get: GitHub and npm sign in by a link', () => {
  const until = async (ok: () => boolean) => {
    for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 50))
    expect(ok()).toBe(true)
  }
  // A stand-in for npm: its web sign-in prints the address the way npm 10 does, waits for the page to be approved (a
  // file), then leaves its token where npm keeps it.
  function fakeNpm() {
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-npm-'))
    const done = path.join(bin, 'approved')
    fs.writeFileSync(path.join(bin, 'npm'), `#!/bin/sh
case "$1" in
  whoami) [ "$(cat "${done}" 2>/dev/null)" = ok ] && echo alex ;;
  login)
    echo "$*" >"${bin}/login-args"
    echo "npm notice Log in on https://registry.npmjs.org/"
    echo "Login at:"
    echo "https://www.npmjs.com/login?next=/login/cli/0a1b2c3d-0000-4000-8000-000000000000"
    echo "Press ENTER to open in the browser..."
    while [ ! -f "${done}" ]; do sleep 0.05; done
    if [ "$(cat "${done}")" = ok ]; then echo "//registry.npmjs.org/:_authToken=npm_fromTheSignIn0123" >>"$HOME/.npmrc"; else echo "npm error the sign-in link expired" >&2; exit 1; fi ;; # gitleaks:allow a fake for the test
  *) exit 1 ;;
esac
`, { mode: 0o755 })
    const before = process.env.PATH
    process.env.PATH = `${bin}${path.delimiter}${before}`
    return { bin, done, restore: () => (process.env.PATH = before) }
  }

  it('« weevils setup npm »: one link, nothing to copy back, and weevils says when it is done', async () => {
    auth.ready = true
    const npm = fakeNpm()
    try {
      const { it: s, texts } = make()
      expect(await s.npmLogin()).toBe('posted')
      expect(texts()).toEqual(['Sign in to npm, just once: open [npm’s sign-in page](https://www.npmjs.com/login?next=/login/cli/0a1b2c3d-0000-4000-8000-000000000000) and approve. Nothing to copy or type: I’ll tell you as soon as it’s done.'])
      expect(fs.readFileSync(path.join(npm.bin, 'login-args'), 'utf8').trim()).toBe('login --auth-type=web --registry=https://registry.npmjs.org/')
      // Asked again while it waits (the link in weevboss's words, /#do=npm): the same sentence, not a second sign-in.
      expect(await s.act('npm')).toBe(true)
      expect(texts()).toHaveLength(1)
      // A token asked for meanwhile is not a field either: it waits for this very sign-in.
      expect(await s.askKey('NPM_TOKEN', 'agent')).toBe('link')
      fs.writeFileSync(npm.done, 'ok')
      await until(() => texts().length === 3)
      expect(texts()[1]).toBe('npm is connected (alex): I can publish your packages.')
      expect(texts()[2]).toBe('npm token saved on this machine (never shown). The agent that asked for it can use it.')
      expect(fs.readFileSync(process.env.WEEVILS_CONFIG!, 'utf8')).toContain('NPM_TOKEN=npm_fromTheSignIn0123\n') // gitleaks:allow a fake for the test
      // Signed in already: nothing to open, said once.
      expect(await s.npmLogin()).toBe('signed-in')
    } finally {
      npm.restore()
      fs.rmSync(path.join(process.env.HOME!, '.npmrc'), { force: true })
    }
  })

  it('a sign-in link that died says so, with one link to start again', async () => {
    auth.ready = true
    const npm = fakeNpm()
    try {
      const { it: s, texts } = make()
      expect(await s.npmLogin()).toBe('posted')
      fs.writeFileSync(npm.done, 'expired')
      await until(() => texts().length === 2)
      expect(texts()[1]).toBe('npm didn’t sign in (the sign-in link expired). [Try again](/#do=npm)')
    } finally {
      npm.restore()
    }
  })

  it('the GitHub block is its sign-in link, never a token to create and paste', async () => {
    auth.ready = true
    const gh = fakeGh()
    try {
      const { it: s, texts } = make()
      // No field opens (false), and what is said is the link.
      expect(await s.ask('github')).toBe(false)
      expect(texts()).toHaveLength(1)
      expect(texts()[0]).toContain('[open GitHub’s page](/#open=')
      expect(texts()[0]).not.toMatch(/token|\[\[setup:/)
      const { FIELDS } = await import('../shared/setup.ts')
      expect(FIELDS.github).toBeUndefined()
    } finally {
      fs.writeFileSync(gh.typed, 'expired')
      gh.restore()
    }
  })

  it('a GitHub token an agent needs: the same link, then the token gh holds is saved under its name', async () => {
    auth.ready = true
    const gh = fakeGh()
    try {
      const { it: s, texts } = make()
      expect(await s.askKey('GITHUB_TOKEN', 'agent')).toBe('link')
      expect(texts()).toHaveLength(1)
      fs.writeFileSync(gh.typed, 'ok')
      await until(() => /^GITHUB_TOKEN=gho_fromGhItself0123456789$/m.test(fs.readFileSync(process.env.WEEVILS_CONFIG!, 'utf8')))
      expect(texts()).toContain('GitHub token saved on this machine (never shown). The agent that asked for it can use it.')
      expect(texts().join('\n')).not.toContain('gho_')
    } finally {
      gh.restore()
    }
  })
})

describe('the connector, by talking', () => {
  it('turned on at once and kept on, with the address and the clicks for both chat apps', async () => {
    auth.ready = true
    const connectorOn = vi.fn()
    const { it: s, texts } = make({ connectorOn })
    expect(await s.ask('connector')).toBe(false)
    expect(connectorOn).toHaveBeenCalledTimes(1)
    expect(fs.readFileSync(process.env.WEEVILS_CONFIG!, 'utf8')).toContain('WEEVILS_CONNECTOR=1')
    const said = texts().at(-1)!
    expect(said).toContain('`https://weevils.example.com/mcp`')
    expect(said).toContain('Claude.ai: Settings → Connectors → Add custom connector')
    expect(said).toContain('ChatGPT: Settings → Apps & Connectors')
    expect(said).toContain('access code')
    delete process.env.WEEVILS_CONNECTOR
  })

  it('not reachable over public https: one sentence on what it needs, nothing turned on', async () => {
    auth.ready = true
    const connectorOn = vi.fn()
    const { it: s, texts } = make({ connectorOn }, state({ reach: 'local', https: false, url: 'http://127.0.0.1:4179' }))
    await s.ask('connector')
    expect(connectorOn).not.toHaveBeenCalled()
    expect(texts().at(-1)).toContain('only reach me at a public https address')
  })
})

describe('agents ask before acting: what weevboss’s turn cannot run goes to a session', () => {
  const mac = () => state({ machine: { ...machine, kind: 'laptop' as const, mac: true, os: 'macOS 15.1', sshTarget: 'user@mac' }, reach: 'local', https: false, url: 'http://127.0.0.1:4179', sudo: 'password', pkg: 'brew' })
  it('ask mode: the job opens a session, and weevboss says so in one sentence', async () => {
    auth.ready = true
    const { it: s, handoff, delegate, texts } = make({}, mac())
    await s.ask('reach')
    expect(handoff).not.toHaveBeenCalled()
    expect(delegate).toHaveBeenCalledTimes(1)
    expect((delegate.mock.calls[0] as unknown as string[])[0]).toBe('Make me reachable from anywhere with Tailscale.')
    expect(texts().at(-1)).toBe('I’ve handed it to an agent: it asks for your OK in the app before each step.')
  })

  it('bypass mode: weevboss does it in its own turn', async () => {
    auth.ready = true
    process.env.WEEVILS_SAFE = '0'
    const { it: s, handoff, delegate } = make({}, mac())
    await s.ask('reach')
    expect(delegate).not.toHaveBeenCalled()
    expect(handoff).toHaveBeenCalledTimes(1)
  })
})

describe('the sync said by weevils', () => {
  it('the lines, with their links in the sentence (never a button); a server only when asked', () => {
    const t = withLang('en', () => ({ start: tr(M).syncStart, done: tr(M).syncDone(340), one: tr(M).syncDone(1) }))
    expect(t.start).toBe('GitHub is connected ✓ I’m putting your conversations safely on it, encrypted: you pick them up from any machine, even if you change subscription.')
    expect(t.done).toBe('[[win]]**Done**: your 340 conversations are yours now, safe on your GitHub. 🎉 Keep your [recovery code](/#do=recovery) somewhere safe: with it, a new machine gets everything back.')
    expect(t.one).toContain('your conversation is yours now')
    for (const x of Object.values(t)) expect(x).not.toMatch(/\[\[setup:|VPS|€/)
    // « later » on an older thread's server offer promises nothing back (2026-12-04: a server only when asked).
    expect(withLang('en', () => tr(M).vpsLater)).toBe('Sure: ask me whenever you want one.')
    expect(withLang('fr', () => tr(M).vpsLater)).toBe('D’accord : demande-le-moi quand tu veux.')
  })
})


// 2026-11-29, a new user's Mac: weevils took an old trace for a sign-in, so no sign-in step; then each reply was Claude
// Code's raw « Not logged in · Please run /login », « /login » typed in the chat did nothing, and the server offer came
// before weevils had answered once. Claude Code itself now says whether it is signed in (server/claude-credentials.ts).
describe('Claude not really signed in', () => {
  const pc = { os: 'mac' as const, mobile: false, standalone: false }
  const laptop = { ...machine, kind: 'laptop' as SetupState['machine']['kind'], mac: true, alwaysOn: false }
  const asked = (handoff: ReturnType<typeof vi.fn>, delegate: ReturnType<typeof vi.fn>) => [...handoff.mock.calls, ...delegate.mock.calls].map((c) => (c as unknown as string[])[0])

  it('the hello: its first screen is the « connect your Claude » step with the sign-in link, nothing else first', async () => {
    const { it: s, texts } = make({}, state({ claude: { installed: true, logged: false }, machine: laptop }))
    await s.welcome(pc)
    expect(texts()).toEqual([HELLO, CONNECT])
    await s.act('claude')
    expect(texts().at(-1)).toContain('Open [Claude’s sign-in page](https://claude.ai/oauth/authorize?code=abc), accept, then paste the code it shows here.')
    expect(texts().join('\n')).not.toMatch(/€5|VPS\*\*/)
  })

  it('a turn refused for its login: one plain line, the sign-in link, the message kept and started once signed in', async () => {
    auth.ready = true
    const { it: s, texts, handoff, delegate } = make({}, state({ claude: { installed: true, logged: true }, machine: laptop }))
    await s.welcome(pc)
    // Claude Code refused the turn: the caller noted it (claudeRefused), weevboss says it in plain words.
    auth.ready = false
    const st = state({ claude: { installed: true, logged: false }, machine: laptop })
    vi.spyOn(s, 'detect').mockResolvedValue(st)
    await s.signInLost('claude', 'can you add a system theme to my weevils?')
    expect(texts().slice(-2)).toEqual([
      'Claude isn’t signed in on this computer, so I couldn’t answer you. Sign it in just below: I’ll pick your message up as soon as it’s done.',
      'Open [Claude’s sign-in page](https://claude.ai/oauth/authorize?code=abc), accept, then paste the code it shows here.',
    ])
    for (const t of texts()) expect(t).not.toMatch(/Not logged in|run \/login/)
    // The code pasted in the chat: signed in, then the message left unanswered goes to weevboss.
    auth.pending = { url: 'https://claude.ai/oauth/authorize?code=abc' }
    await s.offline('Xy7_aBcDeFgHiJkLmNoPqRsTuV#st4te-123')
    expect(auth.submitted).toEqual(['Xy7_aBcDeFgHiJkLmNoPqRsTuV#st4te-123'])
    expect(texts()).toContain('[[win]]**Claude is connected** ✓ I’m starting what you asked.')
    expect(asked(handoff, delegate)).toEqual(['can you add a system theme to my weevils?'])
  })

  it('a refused turn with no message of theirs (weevboss woke on its own): the line says it could not work, nothing kept', async () => {
    const { it: s, texts } = make({}, state({ claude: { installed: true, logged: false } }))
    await s.signInLost('claude')
    expect(texts().at(-2)).toBe('Claude isn’t signed in on this computer, so I couldn’t work. Sign it in just below.')
    expect(texts().at(-1)).toContain('[Claude’s sign-in page]')
  })

  it('« /login » typed in the chat: the same sign-in, its link in the chat', async () => {
    expect(['/login', ' /login ', '/LOGIN', '/login\n\n⟦weevils — context⟧'].map(isLoginCommand)).toEqual([true, true, true, true])
    expect(['/login please', 'how do I /login?', '/logout', 'login'].map(isLoginCommand)).toEqual([false, false, false, false])
    const { it: s, texts } = make({}, state({ claude: { installed: true, logged: false } }))
    await s.loginAgain('/login')
    expect(texts().slice(-2)).toEqual(['/login', 'Open [Claude’s sign-in page](https://claude.ai/oauth/authorize?code=abc), accept, then paste the code it shows here.'])
  })

  it('no server offer by itself: not after the hello, a turn, the sync, nor days later', async () => {
    auth.ready = true
    const { it: s, texts } = make({ devices: () => 2, push: () => 1 }, state({ github: { installed: true, logged: true }, machine: laptop }))
    await s.welcome(pc)
    s.contextFor()
    const t0 = Date.now()
    const clock = vi.spyOn(Date, 'now')
    for (const dt of [120_000, 3600_000, 30 * 3600_000, 4 * 86400_000]) {
      clock.mockReturnValue(t0 + dt)
      await (s as unknown as { watch: () => Promise<void> }).watch()
      s.contextFor()
    }
    clock.mockRestore()
    expect(texts().join('\n')).not.toMatch(/€5|VPS|a server/)
    expect(await s.act('later')).toBe(true)
    expect(texts().at(-1)).toBe('Sure: ask me whenever you want one.')
  })
})

// The onboarding (server/onboarding.ts, docs/onboarding.md), decided 2026-12-04 21:55: at first launch, in one go,
// complete and quick: Claude, the phone (its code, then its notifications), the conversations (GitHub to keep them),
// each one sentence and one tap, each skippable; then « what should your agents do first? », and it is over. Nothing of
// it comes back on later days: no milestone, no discovery, no offer by itself.
describe('the onboarding', () => {
  const pc = { os: 'linux' as const, mobile: false, standalone: false }
  type Inner = { watch: () => Promise<void>; watchSync: () => Promise<boolean>; p: { githubLogged?: boolean; welcomed?: boolean; claudeLogged?: boolean; onboard?: { done?: number; said: Record<string, number> }; marks: Record<string, number> } }
  const inner = (s: unknown) => s as Inner
  const CONVS = { claude: 300, codex: 40, total: 340, oldest: Date.parse('2025-03-02'), sinceCount: 120 }
  const SINCE = /since [A-Z][a-z]+( \d{4})?/
  const CONVS3 = new RegExp(
    `^\\*\\*Your conversations\\.\\*\\* Syncing keeps all of them \\(\\*\\*340\\*\\* here\\), so you can pick any one up again, with any agent\\. They’re stored encrypted on your own GitHub: nobody else can read them\\.\\n\\n\\[Sync everything\\]\\(/#do=convs\\.all\\) · \\[${SINCE.source}\\]\\(/#do=convs\\.since\\) \\(120\\) · \\[pick conversations\\]\\(/#do=convs\\.pick\\) · \\[not now\\]\\(/#do=convs\\.skip\\)$`,
  )
  const GITHUB = 'To keep them on your GitHub, [connect it](/#do=github): one code to copy. No account? You can create one on the same page.\n\n[skip](/#do=skip.github)'
  const END_RECAP = '[[win]]**You’re set** ✓ What should your agents do first? Write it below, or try: [what was I working on lately?](/#do=try.recap)\n\nAny limits, just tell me: “max 4 sessions at once”, “nothing after midnight”.'
  const LIST = [
    { key: 'claude:a1', tool: 'claude' as const, id: 'a1', title: 'Fix the shop checkout', project: 'shop', at: Date.parse('2026-12-01'), size: 10, file: '/c/shop/a1.jsonl' },
    { key: 'claude:b2', tool: 'claude' as const, id: 'b2', title: 'Invoices export', project: 'books', at: Date.parse('2026-11-20'), size: 10, file: '/c/books/b2.jsonl' },
    { key: 'codex:c3', tool: 'codex' as const, id: 'c3', title: 'Old blog theme', project: 'blog', at: Date.parse('2025-04-02'), size: 10, file: '/x/rollout-c3.jsonl' },
  ]
  // GitHub is not signed in here unless a test says so: a gh that is signed in to nothing.
  let gh: ReturnType<typeof fakeGh>
  beforeEach(() => {
    gh = fakeGh()
    forgetGithub()
  })
  afterEach(() => {
    gh.restore()
    forgetGithub()
  })

  it('from a computer, Claude in: the phone’s code, the phone in and its notifications, the conversations, GitHub, the end; then nothing more', async () => {
    auth.ready = true
    let devices = 1
    let push = 0
    const { it: s, texts, store, vaultSetup, set } = make({ devices: () => devices, push: () => push, convStats: async () => CONVS }, state())
    await s.welcome(pc)
    // A sign-in found on the machine is never « connected » before the tap (2026-12-05), nor used.
    expect(texts()).toEqual([HELLO, CONNECT])
    await inner(s).watch()
    expect(texts()).toEqual([HELLO, CONNECT])
    await s.act('claude')
    expect(texts()).toEqual([HELLO, CONNECT, CONNECTING, WON, PHONE])
    // Nothing more until the phone is in.
    await inner(s).watch()
    expect(texts()).toHaveLength(5)
    devices = 2
    await inner(s).watch()
    expect(texts().at(-1)).toBe('**weevils is on your phone** ✓ Now turn on notifications there, one tap: [[setup:push]] (on an iPhone, from the app added to your Home Screen).\n\n[skip](/#do=skip.phone)')
    await inner(s).watch()
    expect(texts()).toHaveLength(6)
    // Notifications on (the phone's tap): the conversations.
    push = 1
    await s.done('push')
    expect(texts().at(-2)).toBe('Notifications are on for this device.')
    expect(texts().at(-1)).toMatch(CONVS3)
    // Nothing is copied before the yes.
    expect(store.c).toBeNull()
    expect(await s.act('convs.since')).toBe(true)
    expect(store.c).toMatchObject({ mode: 'since', since: sinceChoice(), by: 'person' })
    expect(texts().at(-2)).toMatch(new RegExp(`^Got it: I’ll sync the ones ${SINCE.source} \\(120\\), and new ones as they come\\.$`))
    expect(texts().at(-1)).toBe(GITHUB)
    expect(vaultSetup).not.toHaveBeenCalled()
    // GitHub signed in: the sync starts and says so, then the end.
    set(state({ github: { installed: true, logged: true, login: 'alex' } }))
    inner(s).p.githubLogged = true
    await inner(s).watch()
    expect(vaultSetup).toHaveBeenCalledTimes(1)
    expect(texts().slice(-2)).toEqual(['GitHub is connected ✓ I’m putting your conversations safely on it, encrypted: you pick them up from any machine, even if you change subscription.', END_RECAP])
    expect(s.messages().at(-1)?.win).toMatchObject({ kind: 'step', id: 'step:onboard' })
    // Over: nothing comes back, whatever happens and however long after.
    const n = texts().length
    devices = 3
    push = 2
    const t0 = Date.now()
    const clock = vi.spyOn(Date, 'now')
    for (const dt of [60_000, 26 * 3600_000, 3 * 86400_000]) {
      clock.mockReturnValue(t0 + dt)
      await inner(s).watch()
      s.contextFor()
      await s.done('push')
    }
    clock.mockRestore()
    expect(texts().slice(n).filter((t) => t !== 'Notifications are on for this device.')).toEqual([])
    expect(await s.report()).toContain('onboarding (weevils\' own first-launch steps, never yours to repeat or offer again): claude done, phone done, convs done · over')
  })

  it('opened on a phone first: its step is notifications (an iPhone in Safari: the Home Screen first); on already: no such step', async () => {
    auth.ready = true
    let push = 0
    const phone = make({ devices: () => 1, push: () => push }, state())
    await phone.it.welcome({ os: 'android', mobile: true, standalone: false })
    await phone.it.act('claude')
    expect(phone.texts().at(-1)).toBe('**Notifications.** One tap, and I tell you the moment an agent finishes or needs you, even with the app closed: [[setup:push]]\n\n[skip](/#do=skip.phone)')
    push = 1
    await phone.it.done('push')
    // No project, no conversation: the example is a small app.
    expect(phone.texts().at(-1)).toBe('[[win]]**You’re set** ✓ What should your agents do first? Write it below, or try: [make me a small notes app](/#do=try.notes)\n\nAny limits, just tell me: “max 4 sessions at once”, “nothing after midnight”.')
    fs.rmSync(path.join(DATA_DIR, 'setup.json'), { force: true })
    forgetAiConsent()
    const iphone = make({ devices: () => 1 }, state())
    await iphone.it.welcome({ os: 'ios', mobile: true, standalone: false })
    await iphone.it.act('claude')
    expect(iphone.texts().at(-1)).toBe('**Notifications.** On an iPhone they come from the app on your Home Screen: Share → Add to Home Screen, open it from there, then tap [[setup:push]]\n\n[skip](/#do=skip.phone)')
    fs.rmSync(path.join(DATA_DIR, 'setup.json'), { force: true })
    forgetAiConsent()
    const on = make({ devices: () => 1, push: () => 1 }, state())
    await on.it.welcome({ os: 'android', mobile: true, standalone: false })
    await on.it.act('claude')
    expect(on.texts()).toEqual([HELLO, CONNECT, CONNECTING, WON, expect.stringMatching(/^\[\[win\]\]\*\*You’re set\*\*/)])
    // No https (home Wi-Fi): notifications cannot work; from a computer, the phone's code alone.
    fs.rmSync(path.join(DATA_DIR, 'setup.json'), { force: true })
    forgetAiConsent()
    const lan = make({ devices: () => 1 }, state({ reach: 'lan', https: false, url: 'http://192.168.1.20:4179' }))
    await lan.it.welcome({ os: 'android', mobile: true, standalone: false })
    await lan.it.act('claude')
    expect(lan.texts().at(-1)).toMatch(/^\[\[win\]\]\*\*You’re set\*\*/)
    fs.rmSync(path.join(DATA_DIR, 'setup.json'), { force: true })
    forgetAiConsent()
    let devices = 1
    const lanPc = make({ devices: () => devices }, state({ reach: 'lan', https: false, url: 'http://192.168.1.20:4179' }))
    await lanPc.it.welcome(pc)
    await lanPc.it.act('claude')
    expect(lanPc.texts().at(-1)).toMatch(/^\*\*Your phone\.\*\* Scan this code/)
    devices = 2
    await inner(lanPc.it).watch()
    expect(lanPc.texts().slice(-2)).toEqual(['**weevils is on your phone** ✓ Add it to your Home Screen to open it like an app.', expect.stringMatching(/^\[\[win\]\]\*\*You’re set\*\*/)])
  })

  // 2026-12-05: a saved Codex login that no longer worked was said « connected », then weevboss sat on Codex's own
  // sign-in screen. Codex is connected once Codex answered a first real turn.
  it('« Connect Codex »: never « connected » on a saved login; refused, said plainly and its sign-in comes; answered, connected', async () => {
    auth.ready = true
    auth.tool = 'codex'
    const turns: { v: 'ok' | 'refused' | 'unsure'; why: string; plan: boolean }[] = [{ v: 'refused', why: '401 Unauthorized', plan: false }, { v: 'unsure', why: 'timeout', plan: false }]
    const confirmCodex = vi.fn(async () => turns.shift() ?? { v: 'ok' as const, why: '', plan: false })
    const { it: s, texts } = make({ confirmCodex, devices: () => 2 }, state({ codex: { installed: true, logged: true } }))
    const login = vi.spyOn(s as unknown as { startCodexLogin: () => Promise<boolean> }, 'startCodexLogin').mockResolvedValue(true)
    await s.welcome(pc)
    expect(confirmCodex).not.toHaveBeenCalled()
    await s.act('codex')
    expect(confirmCodex).toHaveBeenCalledTimes(1)
    expect(texts().slice(2)).toEqual(['Connecting Codex, a few seconds…', 'Codex’s sign-in on this computer doesn’t work any more: let’s sign in again, the code comes right below.'])
    expect(login).toHaveBeenCalledTimes(1)
    // Tried again, no answer: said plainly, with a way on; still never « connected ».
    await s.act('codex')
    expect(texts().at(-1)).toBe('Codex isn’t answering me yet. [Try again](/#do=codex), or [connect Claude](/#do=claude) instead.')
    expect(texts().join('\n')).not.toMatch(/Codex is connected/)
    // Answered: connected, then the next step.
    await s.act('codex')
    expect(texts()).toContain('[[win]]**Codex is connected** ✓ Your agents can work now.')
    expect(confirmCodex).toHaveBeenCalledTimes(3)
  })

  it('every step skippable: Claude (the end says it is the one thing left), the phone, GitHub; taps again do nothing', async () => {
    const { it: s, texts, store } = make({ devices: () => 1, convStats: async () => CONVS }, state({ claude: { installed: true, logged: false } }))
    await s.welcome(pc)
    expect(texts()[1]).toMatch(/\[skip\]\(\/#do=skip\.claude\)$/)
    expect(await s.act('skip.claude')).toBe(true)
    expect(texts().at(-1)).toMatch(/^\*\*Your phone\.\*\*/)
    expect(await s.act('skip.phone')).toBe(true)
    expect(texts().at(-1)).toMatch(CONVS3)
    expect(await s.act('convs.all')).toBe(true)
    expect(store.c).toMatchObject({ mode: 'all', by: 'person' })
    expect(store.c?.since).toBeUndefined()
    expect(store.c?.picked).toBeUndefined()
    expect(texts().slice(-2)).toEqual(['Got it: I’ll sync your 340 conversations, and new ones as they come.', GITHUB])
    expect(await s.act('skip.github')).toBe(true)
    expect(texts().at(-1)).toBe('**That’s it.** Your agents need Claude to work: [connect it](/#do=claude) whenever you’re ready, then tell me what to do.')
    // The links stay in the thread: tapped again, nothing more; an unknown one does nothing.
    const n = texts().length
    for (const a of ['skip.claude', 'skip.phone', 'skip.github', 'convs.skip', 'convs.since']) expect(await s.act(a)).toBe(true)
    expect(texts()).toHaveLength(n)
    expect(await s.act('skip.rm')).toBe(false)
    // Claude signed in afterwards: its win, nothing of the onboarding again.
    await s.act('claude')
    auth.pending = { url: 'https://claude.ai/oauth/authorize?code=abc' }
    await s.offline('Xy7_aBcDeFgHiJkLmNoPqRsTuV#st4te-123')
    expect(texts().at(-1)).toBe(WON)
  })

  it('the conversations, not now: nothing kept, no GitHub asked, the end at once; later from Settings, the same step', async () => {
    auth.ready = true
    const { it: s, texts, consent, vaultSetup, set } = make({ devices: () => 2, convStats: async () => CONVS }, state())
    await s.welcome(pc)
    await s.act('claude')
    // A phone in already: Claude, then the conversations.
    expect(texts().at(-1)).toMatch(/^\*\*Your conversations\.\*\* Syncing keeps all of them/)
    expect(await s.act('convs.skip')).toBe(true)
    expect(consent).not.toHaveBeenCalled()
    expect(texts().slice(-2)).toEqual(['All right: nothing is copied. Whenever you want, it’s in Settings, under Conversations.', END_RECAP])
    // GitHub connected later, no yes: the vault is never made, nothing about syncing is said.
    set(state({ github: { installed: true, logged: true } }))
    inner(s).p.githubLogged = true
    expect(await inner(s).watchSync()).toBe(false)
    expect(vaultSetup).not.toHaveBeenCalled()
    // From Settings (/#do=sync): the same step; a yes, the sync at once.
    expect(await s.act('sync')).toBe(true)
    expect(texts().at(-1)).toMatch(/^\*\*Your conversations\.\*\* Syncing keeps all of them \(\*\*340\*\* here\)/)
    expect(await s.act('convs.all')).toBe(true)
    expect(consent).toHaveBeenCalledWith({ mode: 'all' })
    expect(vaultSetup).toHaveBeenCalledTimes(1)
    expect(texts().at(-1)).toMatch(/^GitHub is connected ✓ I’m putting your conversations safely on it/)
    expect(await s.act('sync')).toBe(true)
    expect(texts().at(-1)).toBe('Your conversations are kept ✓ Settings shows where the sync stands, under Conversations.')
  })

  it('pick conversations: the list (title, folder, date), then exactly the ones ticked are kept', async () => {
    auth.ready = true
    const { it: s, texts, consent, store } = make({ devices: () => 2, convStats: async () => CONVS, convList: () => LIST })
    await s.welcome(pc)
    await s.act('claude')
    expect(await s.act('convs.pick')).toBe(true)
    // The list comes under the message; nothing is kept yet.
    expect(texts().at(-1)).toBe('Tap the ones to keep, then **Sync**. [[setup:sync]]')
    expect(consent).not.toHaveBeenCalled()
    expect(s.convsList()).toEqual({
      items: LIST.map(({ key, title, project, at, tool }) => ({ key, title, project, at, tool })),
      kept: null,
      picked: [],
    })
    // Keys this machine does not list are left out; none at all: nothing written.
    expect(await s.convsPicked(['claude:nope'])).toBe(false)
    expect(consent).not.toHaveBeenCalled()
    expect(await s.convsPicked(['claude:a1', 'codex:c3', 'claude:nope', 'claude:a1'])).toBe(true)
    expect(store.c).toMatchObject({ mode: 'pick', picked: ['/c/shop/a1.jsonl', '/x/rollout-c3.jsonl'], by: 'person' })
    expect(texts().slice(-2)).toEqual(['Got it: I’ll sync these 2 conversations, and new ones as they come.', GITHUB])
    expect(s.convsList()).toMatchObject({ kept: 'pick', picked: ['claude:a1', 'codex:c3'] })
    // Asked once: a second list changes nothing.
    expect(await s.convsPicked(['claude:b2'])).toBe(true)
    expect(consent).toHaveBeenCalledTimes(1)
  })

  it('an install that has them already: a phone paired, conversations kept (a vault) or none: those steps are not asked', async () => {
    auth.ready = true
    const kept = { mode: 'all' as const, at: 1, by: 'vault' as const }
    const { it: s, texts, consent } = make({ devices: () => 2, convStats: async () => CONVS }, state({ github: { installed: true, logged: true } }), kept)
    await s.welcome(pc)
    await s.act('claude')
    expect(texts()).toEqual([HELLO, CONNECT, CONNECTING, WON, END_RECAP])
    expect(consent).not.toHaveBeenCalled()
    // GitHub signed in and conversations here, but no yes on this install: nothing is copied, the step is asked.
    fs.rmSync(path.join(DATA_DIR, 'setup.json'), { force: true })
    forgetAiConsent()
    const asked = make({ devices: () => 2, convStats: async () => CONVS }, state({ github: { installed: true, logged: true } }))
    await asked.it.welcome(pc)
    await asked.it.act('claude')
    expect(asked.texts().at(-1)).toMatch(/^\*\*Your conversations\.\*\*/)
    // A yes with GitHub in: the sync starts at once, then the end (no GitHub step).
    await asked.it.act('convs.all')
    expect(asked.vaultSetup).toHaveBeenCalledTimes(1)
    expect(asked.texts().slice(-3)).toEqual(['Got it: I’ll sync your 340 conversations, and new ones as they come.', 'GitHub is connected ✓ I’m putting your conversations safely on it, encrypted: you pick them up from any machine, even if you change subscription.', END_RECAP])
  })

  it('their first real request ends it, wherever it stood: nothing of it comes after', async () => {
    auth.ready = true
    let devices = 1
    const { it: s, texts } = make({ devices: () => devices, convStats: async () => CONVS }, state())
    await s.welcome(pc)
    await s.act('claude')
    expect(texts().at(-1)).toMatch(/^\*\*Your phone\.\*\*/)
    // A message to weevboss (core.ts hands every one through contextFor).
    s.contextFor()
    expect(inner(s).p.onboard).toMatchObject({ done: expect.any(Number), said: { request: expect.any(Number) } })
    const n = texts().length
    devices = 2
    await inner(s).watch()
    await s.done('push')
    expect(texts().slice(n)).toEqual(['Notifications are on for this device.'])
    // The phone signed in, its notifications not on: the step was waiting on them when their request came.
    expect(await s.report()).toContain('claude done, phone waiting on them, convs not yet · over (their first request ended it)')
  })

  it('an install welcomed before this onboarding existed gets none of it', async () => {
    auth.ready = true
    let devices = 1
    const { it: s, texts } = make({ devices: () => devices, convStats: async () => CONVS }, state())
    Object.assign(inner(s).p, { welcomed: true, claudeLogged: true })
    expect(await s.welcome(pc)).toBeUndefined()
    devices = 2
    await inner(s).watch()
    expect(texts()).toEqual([])
  })

  it('an example tapped goes to weevboss as the person’s own request, with its brief; an unknown one does nothing', async () => {
    auth.ready = true
    const { it: s, handoff, delegate } = make({ devices: () => 2 })
    await s.welcome(pc)
    expect(await s.act('try.notes')).toBe(true)
    expect(handoff).toHaveBeenCalledWith('Make me a small notes app', expect.stringMatching(/^The user tapped an example to try at the end of their onboarding/))
    expect(delegate).not.toHaveBeenCalled()
    expect(await s.act('try.rmrf')).toBe(false)
  })

  it('the tour, only when asked: its end says to write, no next step', async () => {
    auth.ready = true
    const { it: s, texts } = make({ devices: () => 2 })
    await s.welcome(pc)
    expect(await s.act('toured')).toBe(true)
    expect(texts().at(-1)).toBe('That’s it, you know your way around. Tell me what you want to do, on any of your projects.')
    expect(await s.act('tourskip')).toBe(true)
    expect(texts().at(-1)).toBe('No problem: ask me for the tour anytime.')
  })
})

// Agents work on their own by default (server/agent-launch.ts): a new install hears it once, when they can act, with
// « Ask me first » as a link in the sentence (never a button, never a blocking step): at the onboarding's end.
describe('how agents work, said once on a new install', () => {
  const pc = { os: 'linux' as const, mobile: false, standalone: false }
  const AUTONOMY = 'Your agents work on their own, without asking at each command. Rather check first? [Ask me first](/#do=ask).'

  it('ready at the hello: at the onboarding’s end, before its last line; the link switches every machine to asking, and says so', async () => {
    auth.ready = true
    process.env.WEEVILS_SAFE = '0'
    const askFirst = vi.fn(() => true)
    const { it: s, texts } = make({ askFirst, devices: () => 2 })
    await s.welcome(pc)
    await s.act('claude')
    // The hello (2 messages), Claude connected, how agents work, then the end.
    expect(texts()).toHaveLength(6)
    expect(texts()[4]).toBe(AUTONOMY)
    expect(texts()[5]).toMatch(/^\[\[win\]\]\*\*You’re set\*\*/)
    expect(await s.act('ask')).toBe(true)
    expect(askFirst).toHaveBeenCalledTimes(1)
    expect(texts().at(-1)).toBe('Got it: your agents ask before acting, you answer from the app. Change it any time in your factory.')
    expect(withLang('fr', () => tr(M).autonomy)).toBe('Tes agents travaillent seuls, sans te demander à chaque commande. Tu préfères valider avant ? [Me demander d’abord](/#do=ask).')
    for (const l of ['fr', 'en'] as const) expect(withLang(l, () => tr(M).autonomy)).not.toMatch(/\[\[setup:/)
  })

  it('signed in later: once Claude answered, at the end, once', async () => {
    delete process.env.WEEVILS_SAFE
    const { it: s, texts } = make({ askFirst: () => true, devices: () => 2 }, state({ claude: { installed: true, logged: false } }))
    await s.welcome(pc)
    expect(texts()).not.toContain(AUTONOMY)
    await s.act('claude')
    auth.pending = { url: 'https://claude.ai/oauth/authorize?code=abc' }
    await s.offline('Xy7_aBcDeFgHiJkLmNoPqRsTuV#st4te-123')
    expect(texts().at(-3)).toMatch(/^\[\[win\]\]\*\*Claude is connected\*\*/)
    expect(texts().at(-2)).toBe(AUTONOMY)
    expect(texts().at(-1)).toMatch(/^\[\[win\]\]\*\*You’re set\*\*/)
    await (s as unknown as { wonBrain: (n: string, j: boolean) => Promise<void> }).wonBrain('Claude', false)
    expect(texts().filter((t) => t === AUTONOMY)).toHaveLength(1)
  })
  it('never where agents ask already (an earlier choice, root), nor on a machine that is not the main one', async () => {
    auth.ready = true
    process.env.WEEVILS_SAFE = '1'
    const asking = make({ askFirst: () => true })
    await asking.it.welcome(pc)
    expect(asking.texts()).not.toContain(AUTONOMY)
    process.env.WEEVILS_SAFE = '0'
    const secondary = make({})
    await secondary.it.welcome(pc)
    expect(secondary.texts()).not.toContain(AUTONOMY)
    // The link where it cannot apply (root, another machine): nothing done, nothing said.
    expect(await secondary.it.act('ask')).toBe(false)
    expect(await make({ askFirst: () => false }).it.act('ask')).toBe(false)
  })
})
