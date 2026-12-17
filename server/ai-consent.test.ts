import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DATA_DIR, installedAt, setInstalledAt } from './config.ts'
import { aiAllowed, aiChosen, allowAi, allowedEngines, forgetAiConsent, readAiConsent, takeFromMain } from './ai-consent.ts'

describe('AI consent: found credentials are never a choice', () => {
  afterEach(() => {
    forgetAiConsent()
    setInstalledAt(0)
  })

  it('an install from before the rule keeps every engine it had', () => {
    setInstalledAt(0)
    expect(aiAllowed('claude')).toBe(true)
    expect(aiAllowed('codex')).toBe(true)
    expect(aiChosen()).toBe(true)
  })

  it('a fresh install allows nothing until the person taps, then only what they tapped', () => {
    setInstalledAt(Date.now())
    expect(allowedEngines()).toEqual([])
    expect(aiChosen()).toBe(false)
    allowAi('codex')
    expect(aiAllowed('codex')).toBe(true)
    expect(aiAllowed('claude')).toBe(false)
    expect(allowedEngines()).toEqual(['codex'])
    const f = path.join(DATA_DIR, 'ai-consent.json')
    expect(fs.statSync(f).mode & 0o777).toBe(0o600)
    expect(Object.keys(readAiConsent().engines)).toEqual(['codex'])
  })

  it('a second tap keeps the first date', () => {
    setInstalledAt(Date.now())
    allowAi('claude', 1000)
    allowAi('claude', 2000)
    expect(readAiConsent().engines.claude).toBe(1000)
  })

  it('a machine of the person that is not the main one takes the engine of a start the main machine sends (2026-12-17)', () => {
    // A 12-core server: a fresh install, Claude signed in, never onboarded from its own app; the main machine sends it a session.
    setInstalledAt(Date.now())
    expect(aiAllowed('claude')).toBe(false)
    // On the main machine itself, nothing is taken this way: its own onboarding asks.
    expect(takeFromMain(['claude'], 'claude', true)).toBe(false)
    expect(aiAllowed('claude')).toBe(false)
    // Not connected on the main machine, or nothing said (an older main machine): nothing.
    expect(takeFromMain(['codex'], 'claude', false)).toBe(false)
    expect(takeFromMain(undefined, 'claude', false)).toBe(false)
    expect(takeFromMain('claude', 'claude', false)).toBe(false)
    expect(aiAllowed('claude')).toBe(false)
    // Connected there: taken here, that engine only, once.
    expect(takeFromMain(['claude', 'codex'], 'claude', false)).toBe(true)
    expect(aiAllowed('claude')).toBe(true)
    expect(aiAllowed('codex')).toBe(false)
    expect(takeFromMain(['claude'], 'claude', false)).toBe(false)
  })

  it('the tests run as an install of before (test/setup-env.ts)', () => {
    expect(process.env.WEEVILS_INSTALLED_AT).toBe('0')
    expect(installedAt()).toBe(0)
  })
})
