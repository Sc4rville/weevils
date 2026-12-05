// Which engines the app may name and offer weevboss (r1008, Reported 2026-12-05): only the ones the person connected
// and that are signed in; a sign-in found on a fresh machine is never one of them.
import { afterEach, describe, expect, it } from 'vitest'
import { setInstalledAt } from './config.ts'
import { allowAi, forgetAiConsent } from './ai-consent.ts'
import { connectedEngines } from './engines-view.ts'

describe('connected engines', () => {
  afterEach(() => {
    forgetAiConsent()
    setInstalledAt(0)
  })

  it('a fresh install with both sign-ins on the machine names none until the tap, then only the tapped one', () => {
    setInstalledAt(Date.now())
    expect(connectedEngines({ claude: true, codex: true })).toEqual([])
    allowAi('codex')
    expect(connectedEngines({ claude: true, codex: true })).toEqual(['codex'])
  })

  it('an engine tapped then signed out is not offered', () => {
    setInstalledAt(Date.now())
    allowAi('claude')
    allowAi('codex')
    expect(connectedEngines({ claude: true, codex: false })).toEqual(['claude'])
  })

  it('an install from before the rule names what is signed in', () => {
    expect(connectedEngines({ claude: true, codex: true })).toEqual(['claude', 'codex'])
    expect(connectedEngines({ claude: false, codex: true })).toEqual(['codex'])
  })
})
