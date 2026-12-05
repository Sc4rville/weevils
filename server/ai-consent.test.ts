import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DATA_DIR, installedAt, setInstalledAt } from './config.ts'
import { aiAllowed, aiChosen, allowAi, allowedEngines, forgetAiConsent, readAiConsent } from './ai-consent.ts'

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

  it('the tests run as an install of before (test/setup-env.ts)', () => {
    expect(process.env.WEEVILS_INSTALLED_AT).toBe('0')
    expect(installedAt()).toBe(0)
  })
})
