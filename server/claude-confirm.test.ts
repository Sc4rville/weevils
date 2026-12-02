// The first real turn after a sign-in (server/claude-confirm.ts): what Claude Code 2.1 really prints, read right.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { confirmClaude, readConfirmation } from './claude-confirm.ts'
import { which } from './platform.ts'

const result = (o: object) => JSON.stringify({ type: 'result', subtype: 'success', num_turns: 1, ...o })

describe('readConfirmation', () => {
  it('an answer: ok', () => {
    expect(readConfirmation(result({ is_error: false, result: 'OK' }))).toEqual({ v: 'ok', why: '', plan: false })
  })

  it('signed out, an expired or revoked session, a bad token: refused (measured with Claude Code 2.1.332)', () => {
    for (const words of ['Not logged in · Please run /login', 'Failed to authenticate: OAuth session expired and could not be refreshed', 'Invalid API key · Please run /login', 'API Error: 401 {"type":"error","error":{"type":"authentication_error","message":"OAuth token has been revoked."}}'])
      expect(readConfirmation(result({ is_error: true, result: words }), '', 1)).toMatchObject({ v: 'refused', plan: false })
  })

  it('an account without Claude Code (no subscription): refused, and the plan is named', () => {
    const r = readConfirmation(result({ is_error: true, result: 'API Error: 403 This account does not have access to Claude Code. A Pro or Max subscription is required.' }), '', 1)
    expect(r).toMatchObject({ v: 'refused', plan: true })
  })

  it('a usage limit is an accepted login: ok', () => {
    expect(readConfirmation(result({ is_error: true, result: 'Claude AI usage limit reached|1764720000' }), '', 1).v).toBe('ok')
    expect(readConfirmation(result({ is_error: true, result: "You've hit your session limit · resets 4pm (UTC)" }), '', 1).v).toBe('ok')
  })

  it('anything else (the network, a crash, nothing printed): unsure, never ok', () => {
    expect(readConfirmation('', 'getaddrinfo ENOTFOUND api.anthropic.com', 1).v).toBe('unsure')
    expect(readConfirmation(result({ is_error: true, result: 'API Error: Connection error.' }), '', 1).v).toBe('unsure')
    expect(readConfirmation('', '', null).v).toBe('unsure')
  })
})

// The real Claude Code, when this machine has it: a throwaway HOME, never signed in. No network needed: it says so
// before any request.
describe.skipIf(!which('claude'))('the real first turn on a machine never signed in', () => {
  afterEach(() => vi.unstubAllEnvs())
  it('refused, so weevboss would never say « connected »', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'confirm-home-'))
    vi.stubEnv('WEEVILS_CLAUDE_STATUS', '')
    vi.stubEnv('HOME', home)
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    vi.stubEnv('CLAUDE_CODE_OAUTH_TOKEN', '')
    vi.stubEnv('CLAUDE_CONFIG_DIR', '')
    try {
      expect((await confirmClaude(60_000)).v).toBe('refused')
    } finally {
      fs.rmSync(home, { recursive: true, force: true })
    }
  }, 70_000)
})
