// The first real turn of Codex after « Connect ChatGPT »: the one proof that ChatGPT answers on this machine.
//
// Codex's auth.json only says a login was saved: found 2026-12-05 on a fresh install whose auth.json held an old
// login, weevils said « ChatGPT is connected » and weevboss then sat on Codex's own sign-in screen, answering nothing
// (« it was running on nothing », a friend's report). So before weevboss says ChatGPT is connected, weevils asks Codex
// one word (codex exec, ephemeral, read-only, none of the user's settings: server/quiet-calls.ts), as it does for
// Claude (server/claude-confirm.ts). Once, at the tap; a few seconds; a few tokens of the subscription.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { which } from './platform.ts'
import { quietCodexArgs } from './quiet-calls.ts'
import { USAGE_LIMIT } from './usage-limit.ts'
import type { Confirmation } from './claude-confirm.ts'

/** Codex's words for a refused login. */
const REFUSED = /\b401\b|unauthori[sz]ed|missing bearer|not logged in|log ?in again|sign in again|invalid (api key|bearer|token)|token (has )?(expired|been revoked)|refresh token/i

/** Pure (tested): what the first turn says, from the answer written (-o) and Codex's own output. */
export function readCodexConfirmation(answer: string, output: string, exited: number | null): Confirmation {
  const words = output.replace(/\s+/g, ' ').trim()
  if (answer.trim() && exited === 0 && !REFUSED.test(words)) return { v: 'ok', why: '', plan: false }
  if (USAGE_LIMIT.test(words)) return { v: 'ok', why: words.slice(0, 200), plan: false }
  if (REFUSED.test(words)) return { v: 'refused', why: words.slice(-200), plan: false }
  return { v: 'unsure', why: words.slice(-200), plan: false }
}

/** One word asked of Codex with the login it holds now. WEEVILS_CLAUDE_STATUS=off (the tests): ok, nothing run. */
export function confirmCodex(timeout = 90_000): Promise<Confirmation> {
  return new Promise((resolve) => {
    if (process.env.WEEVILS_CLAUDE_STATUS === 'off') return resolve({ v: 'ok', why: '', plan: false })
    const bin = which('codex', process.platform, process.env.HOME || os.homedir())
    if (!bin) return resolve({ v: 'unsure', why: 'codex not found', plan: false })
    const base = path.join(os.homedir(), '.cache', 'weevils')
    fs.mkdirSync(base, { recursive: true, mode: 0o700 })
    const dir = fs.mkdtempSync(path.join(base, 'codex-confirm-'))
    const out = path.join(dir, 'answer.txt')
    const c = execFile(bin, ['exec', '--ephemeral', '--skip-git-repo-check', ...quietCodexArgs(bin), '-s', 'read-only', '-o', out, '-c', 'model_reasoning_effort="low"', 'Reply with the single word OK.'], { timeout, maxBuffer: 1 << 20, cwd: dir, env: { ...process.env, TMPDIR: dir } }, (err, stdout, stderr) => {
      let answer = ''
      try {
        answer = fs.readFileSync(out, 'utf8')
      } catch {
        /* nothing written */
      }
      fs.rmSync(dir, { recursive: true, force: true })
      const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? ((err as { code: number }).code) : null) : 0
      resolve(readCodexConfirmation(answer, `${stdout ?? ''}\n${stderr ?? ''}`, code))
    })
    // Codex retries a refused login five times over a minute or more: the first refusal is the answer.
    let seen = ''
    const watch = (d: Buffer) => {
      seen = (seen + d.toString()).slice(-4000)
      if (REFUSED.test(seen)) c.kill()
    }
    c.stdout?.on('data', watch)
    c.stderr?.on('data', watch)
    c.stdin?.end()
  })
}
