// install.sh's claude_logged: what the summary says (claude_logged=yes/no) and what the hello trusts. 2026-11-29, a new
// user's Mac: the Keychain entry and the account noted in ~/.claude.json were there, the login was not; the installer
// said yes, the app skipped the sign-in, and each reply was « Not logged in · Please run /login ». Now Claude Code itself
// is asked (`claude auth status`), without the keys of the agent running the install. The functions alone, under bash,
// with stand-ins for claude, security and weevils-service.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'install.sh'), 'utf8')
const fn = (name: string) => new RegExp(`^${name}\\(\\) \\{[^\\n]*\\n[\\s\\S]*?\\n\\}\\n`, 'm').exec(src)?.[0] ?? ''
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-claude-logged-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

const OUT = (logged: boolean) => JSON.stringify({ loggedIn: logged, authMethod: logged ? 'claude.ai' : 'none', apiProvider: 'firstParty' }, null, 2)

interface Machine {
  os?: 'Darwin' | 'Linux'
  /** What `claude auth status --json` prints (exit 1 when signed out, as the real one); null: a claude without it. */
  status?: string | null
  keychain?: boolean
  account?: boolean
  credentials?: string
  env?: Record<string, string>
  config?: Record<string, string>
}

function logged(m: Machine): { yes: boolean; calls: string[] } {
  const root = fs.mkdtempSync(path.join(dir, 'm-'))
  const bin = path.join(root, 'bin')
  const home = path.join(root, 'home')
  const app = path.join(root, 'app')
  const calls = path.join(root, 'calls')
  for (const d of [bin, home, path.join(app, 'server')]) fs.mkdirSync(d, { recursive: true })
  fs.writeFileSync(calls, '')
  const tool = (name: string, body: string) => fs.writeFileSync(path.join(bin, name), `#!/bin/bash\nprintf '%s %s|%s\\n' "${name}" "$*" "\${CLAUDE_CODE_OAUTH_TOKEN:-}\${ANTHROPIC_API_KEY:-}" >>"${calls}"\n${body}\n`, { mode: 0o755 })
  if (m.status === null) tool('claude', `echo "error: unknown command 'auth'" >&2; exit 1`)
  else tool('claude', `[ "$1 $2" = "auth status" ] || exit 2\ncat <<'EOF'\n${m.status ?? OUT(false)}\nEOF\n${/"loggedIn": true/.test(m.status ?? '') ? 'exit 0' : 'exit 1'}`)
  tool('security', m.keychain ? 'exit 0' : 'exit 44')
  const conf = Object.entries(m.config ?? {}).map(([k, v]) => `[ "$3" = ${k} ] && echo ${v}`).join('\n')
  fs.writeFileSync(path.join(app, 'server', 'weevils-service'), `#!/bin/bash\n${conf}\nexit 0\n`, { mode: 0o755 })
  if (m.account) fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'u@example.com', accountUuid: 'a' } }))
  if (m.credentials !== undefined) {
    fs.mkdirSync(path.join(home, '.claude'))
    fs.writeFileSync(path.join(home, '.claude', '.credentials.json'), m.credentials)
  }
  const script = [fn('limit'), fn('claude_keychain'), fn('claude_logged'), `OS=${m.os ?? 'Darwin'} DIR='${app}'`, 'if claude_logged; then echo RESULT=yes; else echo RESULT=no; fi'].join('\n')
  const r = spawnSync('/bin/bash', ['-c', script], { env: { PATH: `${bin}:/usr/bin:/bin`, HOME: home, ...m.env }, encoding: 'utf8' })
  return { yes: /RESULT=yes/.test(r.stdout), calls: fs.readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean) }
}

describe('install.sh claude_logged', () => {
  it('the functions are there', () => {
    for (const f of ['limit', 'claude_keychain', 'claude_logged']) expect(fn(f), f).not.toBe('')
  })

  it('the Mac that had only traces (Keychain entry, account noted): Claude Code says signed out, so does the installer', () => {
    expect(logged({ keychain: true, account: true, status: OUT(false) }).yes).toBe(false)
  })

  it('a stale credentials file on Linux: Claude Code decides, not the file', () => {
    expect(logged({ os: 'Linux', credentials: '{"claudeAiOauth":{"accessToken":"old","expiresAt":1}}', status: OUT(false) }).yes).toBe(false)
    expect(logged({ os: 'Linux', credentials: '{"claudeAiOauth":{"accessToken":"good"}}', status: OUT(true) }).yes).toBe(true)
  })

  it('the agent running the install has a token in its environment: not passed on, weevils will not have it', () => {
    const r = logged({ env: { CLAUDE_CODE_OAUTH_TOKEN: 'sk-ant-oat01-agent', ANTHROPIC_API_KEY: 'sk-ant-api-agent' }, status: OUT(false) })
    expect(r.yes).toBe(false)
    expect(r.calls).toEqual(['claude auth status --json|'])
  })

  it('a key saved in weevils\' settings: yes without asking', () => {
    const r = logged({ config: { ANTHROPIC_API_KEY: 'sk-ant-api-saved' }, status: OUT(false) })
    expect(r.yes).toBe(true)
    expect(r.calls).toEqual([])
  })

  it('a Claude Code too old for « auth status »: the traces, as before', () => {
    expect(logged({ status: null, keychain: true }).yes).toBe(true)
    expect(logged({ status: null, os: 'Linux' }).yes).toBe(false)
  })
})
