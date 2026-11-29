// Claude Code's login, wherever it keeps it: ~/.claude/.credentials.json on Linux, the Keychain on a Mac (a generic
// password, service "Claude Code-credentials", holding the same JSON). The file is always tried first. Nothing read
// here is ever logged.
import { execFile, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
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
// fraction of a second, and says loggedIn true or false. Its answer is kept 30 s and asked again in the background (the
// check is synchronous and called often); a turn refused for its login (claudeRefused) means no until the login changes.

export interface AuthStatus {
  logged: boolean
  /** What changes with a new login (method, expiry, plan): a refusal holds until it changes. Nothing secret. */
  sig: string
}
/** Claude Code's answer, or null when it could not be asked (not installed, a timeout, an output it did not give before). */
export type StatusCall = () => Promise<AuthStatus | null>

/** The JSON of `claude auth status --json` (printed with exit code 1 when signed out). */
export function parseAuthStatus(out: string): AuthStatus | null {
  try {
    const o = JSON.parse(out)
    if (typeof o?.loggedIn !== 'boolean') return null
    return { logged: o.loggedIn, sig: [o.authMethod, o.apiProvider, o.loginExpiresAt, o.subscriptionType].map((x) => String(x ?? '')).join('|') }
  } catch {
    return null
  }
}

/** The real call. WEEVILS_CLAUDE_STATUS=off (the tests) leaves the trace alone, as when Claude Code is not installed. */
const realCall: StatusCall = () =>
  new Promise((resolve) => {
    if (process.env.WEEVILS_CLAUDE_STATUS === 'off') return resolve(null)
    const bin = which('claude', process.platform, home())
    if (!bin) return resolve(null)
    // An npm-installed claude is a node script: the node that runs weevils is found first.
    const env = { ...process.env, PATH: [path.dirname(process.execPath), process.env.PATH ?? ''].join(path.delimiter) }
    execFile(bin, ['auth', 'status', '--json'], { timeout: 15_000, env, maxBuffer: 1 << 20 }, (_err, out) => resolve(parseAuthStatus(String(out ?? ''))))
  })

const STATUS_TTL = 30_000
let call: StatusCall = realCall
let status: { at: number; v: AuthStatus | null } | null = null
let asking: Promise<void> | null = null
/** The login a turn was refused with: the credentials file as it was, and Claude Code's answer then (or the first one after). */
let refused: { file: string; sig: string | null } | null = null

/** Tests: another call in place of the real one (none: the real one again); forgets everything known. */
export function setClaudeStatusCall(c?: StatusCall): void {
  call = c ?? realCall
  status = null
  asking = null
  refused = null
}

/** Asks Claude Code again when its last answer is over 30 s old (force: now). Never rejects. */
export function refreshClaudeStatus(force = false, now = Date.now()): Promise<void> {
  if (!force && status && now - status.at < STATUS_TTL) return Promise.resolve()
  return (asking ??= call()
    .catch(() => null)
    .then((v) => {
      status = { at: now, v }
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

/** A turn was refused for its login (« Not logged in », « OAuth session expired »): Claude is not logged in, until its
 *  login changes (a new sign-in, from the app or in a terminal). */
export function claudeRefused(): void {
  refused = { file: fileStamp(), sig: status?.v?.sig ?? null }
}
function stillRefused(): boolean {
  if (!refused) return false
  const sig = status?.v?.sig ?? null
  if (refused.sig === null) refused.sig = sig
  if (refused.file === fileStamp() && (sig === null || refused.sig === sig)) return true
  refused = null
  return false
}

/**
 * Claude Code is really logged in: a trace of a login (claudeTrace), confirmed by Claude Code itself (`claude auth
 * status`), and no turn refused since the login last changed. Synchronous: the answer known, asked again in the
 * background when old (refreshClaudeStatus, awaited where it matters: the hello, a message to weevboss, a sign-in).
 */
export function claudeLoggedIn(platform: Platform = process.platform, has: Probe = probe, now = Date.now(), tokenOnly = false): boolean {
  if (!claudeTrace(platform, has, now, tokenOnly)) return false
  if (stillRefused()) return false
  if (call === realCall && process.env.WEEVILS_CLAUDE_STATUS === 'off') return true
  void refreshClaudeStatus(false, now)
  // Not answered yet (the first few hundred ms): no, never a « connected » said too early; could not be asked: the trace.
  return status ? (status.v ? status.v.logged : true) : false
}
