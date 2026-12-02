// The first real turn of Claude Code after a sign-in: the one proof that Claude answers on this machine.
//
// `claude auth status` only reads what Claude Code holds (server/claude-credentials.ts): a token the server refuses
// (expired, revoked, an account without Claude Code) still says loggedIn true, until a turn fails. Measured with
// Claude Code 2.1: a token that looked alive gave « loggedIn: true », and the first `claude -p` « Failed to
// authenticate: OAuth session expired and could not be refreshed ». So before weevboss says « Claude is connected »,
// weevils asks Claude one word, the way its own small calls do (haiku, no tool, no session kept, none of the user's
// hooks or settings: server/quiet-calls.ts). Once per login; a few seconds; a few tokens of the subscription.
import { execFile } from 'node:child_process'
import path from 'node:path'
import os from 'node:os'
import { which } from './platform.ts'
import { quietClaude } from './quiet-calls.ts'
import { USAGE_LIMIT } from './usage-limit.ts'

/** ok: Claude answered (or said its usage limit is reached: the login itself was accepted) · refused: the login was
 *  refused · unsure: no answer either way (a timeout, the network, a crash). */
export type Confirmed = 'ok' | 'refused' | 'unsure'
export interface Confirmation {
  v: Confirmed
  /** Claude Code's own words when it was refused (« Not logged in », « OAuth session expired… »), for the log. */
  why: string
  /** The refusal names the account's plan or its access to Claude Code (a free account): said to the person. */
  plan: boolean
}

/** Claude Code's words for a refused login (its turn's result, stdout or stderr). */
const REFUSED = /not logged in|\/login|authenticat|oauth|unauthori[sz]ed|\b40[13]\b|invalid (api key|bearer|token)|token (has )?(expired|been revoked)|revoked|does not have access|not have access|no access to claude code|subscription/i
const PLAN = /subscription|does not have access|not have access|no access to claude code|\bplan\b/i

/** Pure (tested): what the first turn's output says. */
export function readConfirmation(stdout: string, stderr = '', exited: number | null = 0): Confirmation {
  let o: { type?: string; is_error?: boolean; result?: unknown } | null = null
  try {
    o = JSON.parse(stdout)
  } catch {
    o = null
  }
  const words = `${typeof o?.result === 'string' ? o.result : ''}\n${o ? '' : stdout}\n${stderr}`.replace(/\s+/g, ' ').trim()
  if (o?.type === 'result' && !o.is_error) return { v: 'ok', why: '', plan: false }
  if (!o && exited === 0 && stdout.trim()) return { v: 'ok', why: '', plan: false }
  // A usage limit is Claude's answer to an accepted login.
  if (USAGE_LIMIT.test(words)) return { v: 'ok', why: words.slice(0, 200), plan: false }
  if (REFUSED.test(words)) return { v: 'refused', why: words.slice(0, 200), plan: PLAN.test(words) }
  return { v: 'unsure', why: words.slice(0, 200), plan: false }
}

/** One word asked of Claude with the login it holds now. WEEVILS_CLAUDE_STATUS=off (the tests): ok, nothing run. */
export function confirmClaude(timeout = 60_000): Promise<Confirmation> {
  return new Promise((resolve) => {
    if (process.env.WEEVILS_CLAUDE_STATUS === 'off') return resolve({ v: 'ok', why: '', plan: false })
    const bin = which('claude', process.platform, process.env.HOME || os.homedir())
    if (!bin) return resolve({ v: 'unsure', why: 'claude not found', plan: false })
    const q = quietClaude()
    // An npm-installed claude is a node script: the node that runs weevils is found first.
    const env = { ...q.env, PATH: [path.dirname(process.execPath), q.env.PATH ?? ''].join(path.delimiter) }
    const args = ['-p', '--model', 'haiku', '--tools', '', '--no-session-persistence', '--output-format', 'json', ...q.args, 'Reply with the single word OK.']
    const c = execFile(bin, args, { timeout, cwd: q.cwd, env, maxBuffer: 1 << 20 }, (err, out, errOut) => {
      const e = err as (Error & { code?: unknown; killed?: boolean }) | null
      if (e?.killed) return resolve({ v: 'unsure', why: 'timeout', plan: false })
      resolve(readConfirmation(String(out ?? ''), String(errOut ?? ''), e ? (typeof e.code === 'number' ? e.code : null) : 0))
    })
    c.stdin?.end()
  })
}
