import { tr } from './i18n.ts'
import P from './i18n/provider.ts'
/** Local provider choice and credential presence; never logs in or calls an AI. */
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Tool } from '../shared/api.ts'
import { CODEX_DIR } from './config.ts'
import { claudeLoggedIn } from './claude-credentials.ts'
import { which } from './platform.ts'
import { aiAllowed, engineOn } from './ai-consent.ts'
import { ENGINE_NAME, otherEngine } from '../shared/engines.ts'
/** The engine the person wants weevboss (and new sessions) on: WEEVILS_PROVIDER, but never one they did not connect
 *  (server/ai-consent.ts) nor one switched off in Your factory: then the other one, quietly. The choice itself stays
 *  as it is: switched back on, the chosen engine takes its place again. */
export const preferredTool = (): Tool => {
 const wanted: Tool = process.env.WEEVILS_PROVIDER === 'codex' ? 'codex' : 'claude'
 return engineOn(wanted) || !engineOn(otherEngine(wanted)) ? wanted : otherEngine(wanted)
}
let route: ((tool: Tool) => Tool | null) | undefined
export function setProviderRoute(select: (tool: Tool) => Tool | null) { route = select }
/** Runtime quota routing does not rewrite the user's configured provider/model/effort. Never an engine the person did
 *  not connect or switched off: asked for one of those, the other one when it can take it, otherwise nothing runs. */
export function availableTool(tool = preferredTool()): Tool {
 const pick = (t: Tool) => { const s = route ? route(t) : t; return s && engineOn(s) ? s : null }
 const selected = pick(tool) ?? (engineOn(tool) ? null : pick(otherEngine(tool)))
 if (!selected) throw new Error(tr(P).waiting)
 return selected
}
const read = (file: string): any => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null } }
const codexAuth = () => path.join(path.dirname(CODEX_DIR), 'auth.json')
const stamp = (file: string) => { try { const s = fs.statSync(file); return `${s.mtimeMs}:${s.size}` } catch { return '' } }
/** auth.json as it was when a turn of Codex was refused for its sign-in: not signed in until that file changes. */
let codexRefusedAt: string | null = null
export function codexRefused(): void { codexRefusedAt = stamp(codexAuth()) }
/**
 * Codex signed in, by Codex's own word: `codex login status` (exit 0 « Logged in using ChatGPT / an API key »), asked
 * in the background, again when its auth.json changes and every 10 minutes. Until that first answer, the sign-in Codex
 * itself wrote in auth.json. Never a key found in the environment: an OPENAI_API_KEY saved for dictation made weevils
 * say « Codex is connected » while Codex answered « Not logged in » (reported 2026-12-01), and the switch to Codex then
 * hung. A turn refused for its sign-in (codexRefused) wins until auth.json changes.
 */
let codexCheck: { stamp: string; ok: boolean; at: number } | null = null
let codexChecking: Promise<boolean> | null = null
let codexGen = 0
const CODEX_CHECK_MS = 10 * 60_000
export function refreshCodexStatus(): Promise<boolean> {
 if (codexChecking) return codexChecking
 const at = stamp(codexAuth())
 const bin = which('codex', process.platform, os.homedir())
 if (!bin) { codexCheck = { stamp: at, ok: false, at: Date.now() }; return Promise.resolve(false) }
 const env: NodeJS.ProcessEnv = { ...process.env, CODEX_HOME: path.dirname(codexAuth()) }
 delete env.OPENAI_API_KEY
 const gen = codexGen
 const mine: Promise<boolean> = new Promise<boolean>((resolve) => {
  execFile(bin, ['login', 'status'], { timeout: 8000, env, maxBuffer: 1 << 20 }, (err, stdout, stderr) => {
   const said = `${stdout ?? ''}\n${stderr ?? ''}`
   const timedOut = !!err && ((err as NodeJS.ErrnoException & { killed?: boolean }).killed || (err as NodeJS.ErrnoException).code === 'ETIMEDOUT')
   // Keep the cache on timeout, but never certify a new connection from an older answer.
   if (timedOut) return resolve(false)
   const ok = !err && !/not logged in/i.test(said)
   if (gen === codexGen) codexCheck = { stamp: at, ok, at: Date.now() }
   resolve(ok)
  }).stdin?.end()
 }).finally(() => { if (codexChecking === mine) codexChecking = null })
 codexChecking = mine
 return mine
}
/** Tests: forget the last answer of `codex login status` (and one still running). */
export const forgetCodexStatus = () => { codexCheck = null; codexChecking = null; codexGen++ }
export function codexLogged(): boolean {
 const now = stamp(codexAuth())
 if (codexRefusedAt !== null) {
  if (codexRefusedAt === now) return false
  codexRefusedAt = null
 }
 if (!codexCheck || codexCheck.stamp !== now || Date.now() - codexCheck.at > CODEX_CHECK_MS) void refreshCodexStatus()
 if (codexCheck && codexCheck.stamp === now) return codexCheck.ok
 const auth = read(codexAuth())
 return !!(auth?.tokens?.access_token || auth?.OPENAI_API_KEY)
}
export function providerStatus(tool: Tool = preferredTool()): { installed: boolean; logged: boolean } {
 // Same lookup as the setup (Homebrew's folders on a Mac) and the same login check (the Keychain on a Mac).
 const installed = !!which(tool, process.platform, os.homedir())
 // As before: a key in the environment or Claude's token in the credentials file. On a Mac: the Keychain as well.
 const logged = tool === 'codex' ? codexLogged() : claudeLoggedIn(undefined, undefined, undefined, true)
 return {installed,logged}
}
/** weevboss can think: the chosen engine is installed, signed in, and the person connected it on purpose (server/ai-consent.ts:
 *  found credentials are never a choice on a fresh install). */
export const providerReady = () => { const s=providerStatus();return s.installed && s.logged && aiAllowed(preferredTool()) }

export const providerUnavailable = (tool: Tool = preferredTool()) => tr(P).unavailable(ENGINE_NAME[tool])
