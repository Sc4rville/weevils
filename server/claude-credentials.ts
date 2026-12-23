// Claude Code's login, wherever it keeps it: ~/.claude/.credentials.json on Linux, the Keychain on a Mac (a generic
// password, service "Claude Code-credentials", holding the same JSON). The file is always tried first. Nothing read
// here is ever logged.
import { execFile, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DATA_DIR } from './config.ts'
import { exec, which, type Exec, type Platform } from './platform.ts'

export interface ClaudeOauth {
  accessToken?: string
  subscriptionType?: string
  rateLimitTier?: string
  expiresAt?: number
}

const SERVICE = 'Claude Code-credentials'
const SECURITY = '/usr/bin/security'
const home = () => process.env.HOME || os.homedir()
const credentialsFile = () => path.join(home(), '.claude', '.credentials.json')

const parse = (text: string): ClaudeOauth | null => {
  try {
    const o = JSON.parse(text)?.claudeAiOauth
    return o && typeof o === 'object' ? (o as ClaudeOauth) : null
  } catch {
    return null
  }
}
/** `security -w` prints the secret as text, or as hex when it holds bytes it won't print. */
export function parseKeychain(out: string): ClaudeOauth | null {
  const s = out.trim()
  return parse(s) ?? (/^([0-9a-f]{2})+$/i.test(s) ? parse(Buffer.from(s, 'hex').toString('utf8')) : null)
}

const fromFile = (): ClaudeOauth | null => {
  try {
    return parse(fs.readFileSync(credentialsFile(), 'utf8'))
  } catch {
    return null
  }
}

let keychain: { at: number; v: ClaudeOauth } | null = null
/** The Keychain is asked at most every 10 minutes, and again once the token it gave has expired. */
const fresh = (c: { at: number; v: ClaudeOauth }, now: number) => now - c.at < 600_000 && !(c.v.expiresAt && c.v.expiresAt - 60_000 < now)

/** Claude Code's OAuth login (token, plan), or null when there is none to read. */
export async function claudeOauth(platform: Platform = process.platform, run: Exec = exec, now = Date.now()): Promise<ClaudeOauth | null> {
  const file = fromFile()
  if (file?.accessToken) return file
  if (platform !== 'darwin') return file
  if (keychain && fresh(keychain, now)) return keychain.v
  try {
    const v = parseKeychain(await run(SECURITY, ['find-generic-password', '-s', SERVICE, '-w'], 5000))
    keychain = v?.accessToken ? { at: now, v } : null
    return v
  } catch {
    keychain = null
    return null
  }
}
/** Exact captured configuration for attributed quota reads. No refresh/login and no token from another cached account. */
export async function claudeOauthAt(configDir:string|null,platform:Platform=process.platform,run:Exec=exec):Promise<ClaudeOauth|null>{
  try{const value=parse(fs.readFileSync(configDir?path.join(configDir,'.credentials.json'):credentialsFile(),'utf8'));if(value?.accessToken)return value}catch{ /* Keychain may be the canonical main source. */ }
  if(platform!=='darwin'||configDir)return null
  try{return parseKeychain(await run(SECURITY,['find-generic-password','-s',SERVICE,'-w'],5000))}catch{return null}
}
/** After a refused token (401) or a new login: the next read asks the Keychain again. */
export function forgetClaudeOauth(): void {
  keychain = null
  logged = null
  void refreshClaudeStatus(true)
}

/** The plan Claude Code noted at login (pro, max…), from the file or from the last Keychain read. Synchronous. */
export function claudePlanName(): string {
  const p = (fromFile() ?? keychain?.v)?.subscriptionType ?? ''
  return /^[a-z0-9_-]{1,20}$/i.test(p) ? p.toLowerCase() : ''
}

export type Probe = (file: string, args: string[]) => boolean
/** Does the Keychain hold the entry? Only its existence is asked: no secret is read, so macOS shows no dialog. */
const probe: Probe = (file, args) => {
  try {
    execFileSync(file, args, { timeout: 2000, stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}
let logged: { at: number; v: boolean } | null = null
let account: { mtime: number; v: boolean } | null = null
/** The account Claude Code notes in ~/.claude.json: the sign of a login when the Keychain can't be asked (over SSH). */
function accountNoted(): boolean {
  const f = path.join(home(), '.claude.json')
  try {
    const mtime = fs.statSync(f).mtimeMs
    if (account?.mtime !== mtime) account = { mtime, v: /"oauthAccount"\s*:\s*\{/.test(fs.readFileSync(f, 'utf8')) }
    return account.v
  } catch {
    return false
  }
}

/**
 * A trace of Claude Code's login: a key in the environment, the credentials file, or on a Mac the Keychain entry (asked
 * at most every 15 s) or the account noted in ~/.claude.json. Synchronous, and only a trace: see claudeLoggedIn.
 * tokenOnly: the credentials file counts only when it holds Claude's own token (what the provider check always asked).
 */
export function claudeTrace(platform: Platform = process.platform, has: Probe = probe, now = Date.now(), tokenOnly = false): boolean {
  if (process.env.ANTHROPIC_API_KEY?.trim() || process.env.CLAUDE_CODE_OAUTH_TOKEN?.trim()) return true
  // The setup takes any credentials file for a login; the provider check (tokenOnly) wants Claude's token in it.
  if (tokenOnly) {
    if (fromFile()?.accessToken) return true
  } else {
    try {
      if (fs.statSync(credentialsFile()).size > 2) return true
    } catch {
      /* no file */
    }
  }
  if (platform !== 'darwin') return false
  if (!logged || now - logged.at > 15_000) logged = { at: now, v: has(SECURITY, ['find-generic-password', '-s', SERVICE]) || accountNoted() }
  return logged.v
}

// ---------------------------------------------------------------- Claude Code's own answer
//
// A trace is not a login (2026-11-29, a new user's Mac): the Keychain entry or the account noted in ~/.claude.json was
// there, the login itself was not. weevils said Claude was connected, skipped the sign-in, and every one of weevboss's
// replies was Claude Code's own « Not logged in · Please run /login ». So a trace is confirmed by Claude Code itself:
// `claude auth status --json` reads its login the way a turn will (file, Keychain, key, config folder), locally, in a
// fraction of a second (seconds on a Mac), and says loggedIn true or false. Its answer is kept 30 s and asked again in
// the background (the check is synchronous and called often); a turn refused for its login (claudeRefused) means no
// until the login changes, across a restart too.
//
// 2026-12-02, the same Mac again: the hello carried the sign-in link, the sign-in did not go through, and weevboss said
// « Claude is connected ». One call to Claude Code had not answered (a timeout: the Mac was busy, the browser loading
// the sign-in page), and « could not be asked » let the old trace decide again. Now only Claude Code's own yes counts:
// a call that fails keeps its last real answer, and with none yet, the answer is no. Only a Claude Code too old to
// have `auth status` (it says so itself) leaves the decision to the trace, as before.
// And Claude Code's yes is only local (a token it holds, never checked): weevils says « connected » once a first real
// turn has answered (server/claude-confirm.ts).

export interface AuthStatus {
  logged: boolean
  /** What changes with a new login (method, expiry, plan): a refusal holds until it changes. Nothing secret. */
  sig: string
}
/** Claude Code's answer; 'old': a Claude Code without `auth status` (it said so); null: it could not be asked this
 *  time (not installed, a timeout, a crash). */
export type StatusCall = () => Promise<AuthStatus | 'old' | null>

/** The JSON of `claude auth status --json` (printed with exit code 1 when signed out), even with a line around it. */
export function parseAuthStatus(out: string): AuthStatus | null {
  const read = (text: string) => {
    try {
      const o = JSON.parse(text)
      return typeof o?.loggedIn === 'boolean' ? o : null
    } catch {
      return null
    }
  }
  const a = out.indexOf('{')
  const b = out.lastIndexOf('}')
  const o = read(out) ?? (a >= 0 && b > a ? read(out.slice(a, b + 1)) : null)
  if (!o) return null
  return { logged: o.loggedIn, sig: [o.authMethod, o.apiProvider, o.loginExpiresAt, o.subscriptionType].map((x) => String(x ?? '')).join('|') }
}

/** A Claude Code that does not know `auth status` (or its --json) says so in its own words. */
export const tooOld = (out: string) => /unknown (command|option|subcommand)|too many arguments|did you mean/i.test(out)

/** The real call. WEEVILS_CLAUDE_STATUS=off (the tests) leaves the trace alone, as when Claude Code is not installed. */
const realCall: StatusCall = () =>
  new Promise((resolve) => {
    if (process.env.WEEVILS_CLAUDE_STATUS === 'off') return resolve(null)
    const bin = which('claude', process.platform, home())
    if (!bin) return resolve(null)
    // An npm-installed claude is a node script: the node that runs weevils is found first.
    const env = { ...process.env, PATH: [path.dirname(process.execPath), process.env.PATH ?? ''].join(path.delimiter) }
    execFile(bin, ['auth', 'status', '--json'], { timeout: 20_000, env, maxBuffer: 1 << 20 }, (err, out, errOut) => {
      const v = parseAuthStatus(String(out ?? ''))
      if (v) return resolve(v)
      // Killed by the timeout, or never started: it could not be asked. It ran and said it has no such command: old.
      const ran = !!err && typeof (err as { code?: unknown }).code === 'number' && !(err as { killed?: boolean }).killed
      resolve(ran && tooOld(`${out ?? ''}\n${errOut ?? ''}`) ? 'old' : null)
    })
  })

const STATUS_TTL = 30_000
let call: StatusCall = realCall
/** The last real answer of Claude Code (null: none yet), and when it was last asked. */
let status: { at: number; v: AuthStatus | 'old' | null } | null = null
let asking: Promise<boolean> | null = null
interface Refusal { file: string; sig: string | null }
/** The login a turn was refused with: the credentials file as it was, and Claude Code's answer then (or the first one after). */
let refused: Refusal | null = null
/** Where a refusal is kept across a restart of weevilsd (an update restarts it; the refused login is still there). */
let refusedFile = path.join(DATA_DIR, 'claude-refused.json')
let refusedRead = false

/** Tests: another call in place of the real one (none: the real one again); forgets everything known. With a file:
 *  a restart, what was kept there is read again; without: a fresh start, nothing kept. */
export function setClaudeStatusCall(c?: StatusCall, file?: string): void {
  call = c ?? realCall
  status = null
  asking = null
  refused = null
  refusedRead = false
  if (file) refusedFile = file
  else fs.rmSync(refusedFile, { force: true })
}

/** Asks Claude Code again when its last answer is over 30 s old (force: now). Never rejects. A failed call never
 *  replaces a real answer: what Claude Code last said stays, asked again 30 s later. */
export function refreshClaudeStatus(force = false, now = Date.now()): Promise<boolean> {
  if (!force && status && now - status.at < STATUS_TTL) return Promise.resolve(!!answer()?.logged)
  return (asking ??= call()
    .catch(() => null)
    .then((v) => {
      status = { at: now, v: v ?? status?.v ?? null }
      // A caller verifying a new connection needs this call’s answer, even when the cache survives.
      return !!v && v !== 'old' && v.logged
    })
    .finally(() => {
      asking = null
    }))
}

const fileStamp = () => {
  try {
    const st = fs.statSync(credentialsFile())
    return `${st.mtimeMs}:${st.size}`
  } catch {
    return ''
  }
}

const answer = () => (status?.v && status.v !== 'old' ? status.v : null)
function keepRefusal() {
  try {
    if (refused) fs.writeFileSync(refusedFile, JSON.stringify(refused), { mode: 0o600 })
    else fs.rmSync(refusedFile, { force: true })
  } catch {
    /* a full disk: kept in memory */
  }
}
function loadRefusal() {
  if (refusedRead) return
  refusedRead = true
  if (refused) return
  try {
    const r = JSON.parse(fs.readFileSync(refusedFile, 'utf8')) as Refusal
    if (typeof r?.file === 'string') refused = { file: r.file, sig: typeof r.sig === 'string' ? r.sig : null }
  } catch {
    /* none */
  }
}

/** A turn was refused for its login (« Not logged in », « OAuth session expired »): Claude is not logged in, until its
 *  login changes (a new sign-in, from the app or in a terminal). Kept across a restart. */
export function claudeRefused(): void {
  refusedRead = true
  refused = { file: fileStamp(), sig: answer()?.sig ?? null }
  keepRefusal()
}
function stillRefused(): boolean {
  loadRefusal()
  if (!refused) return false
  const sig = answer()?.sig ?? null
  if (refused.sig === null && sig !== null) {
    refused.sig = sig
    keepRefusal()
  }
  if (refused.file === fileStamp() && (sig === null || refused.sig === sig)) return true
  refused = null
  keepRefusal()
  return false
}

/**
 * Claude Code is really logged in: a trace of a login (claudeTrace), confirmed by Claude Code itself (`claude auth
 * status`), and no turn refused since the login last changed. Synchronous: the answer known, asked again in the
 * background when old (refreshClaudeStatus, awaited where it matters: the hello, a message to weevboss, a sign-in).
 * Not answered yet, or never answered (timeouts): no. Never « connected » on a trace alone.
 */
export function claudeLoggedIn(platform: Platform = process.platform, has: Probe = probe, now = Date.now(), tokenOnly = false): boolean {
  if (!claudeTrace(platform, has, now, tokenOnly)) return false
  if (stillRefused()) return false
  if (call === realCall && process.env.WEEVILS_CLAUDE_STATUS === 'off') return true
  void refreshClaudeStatus(false, now)
  const v = status?.v
  return v === 'old' ? true : !!v?.logged
}

/** claudeLoggedIn's answer is Claude Code's own (or needs none: no trace of a login, a refusal, the tests), never the
 *  « no » it gives before Claude Code was first asked. A machine just started reads « not signed in » for the second
 *  `auth status` takes; another machine must not take that for an answer (server/core.ts, Machine.claude). */
export function claudeStatusKnown(platform: Platform = process.platform, has: Probe = probe, now = Date.now()): boolean {
  if (!claudeTrace(platform, has, now)) return true
  if (stillRefused()) return true
  if (call === realCall && process.env.WEEVILS_CLAUDE_STATUS === 'off') return true
  return status !== null
}

/** The signature of the login Claude Code holds now ('' when unknown): a first real turn is asked once per login. */
export function claudeLoginSig(): string {
  return `${fileStamp()}#${answer()?.sig ?? ''}`
}
