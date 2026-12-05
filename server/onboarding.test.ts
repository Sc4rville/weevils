// The onboarding's own logic (server/onboarding.ts): which steps an install goes through, when each is behind the
// person, its numbering, the example its last line offers. Pure. The flow itself, said in weevboss's thread, is in
// setup-welcome.test.ts (« the onboarding »).
import { describe, expect, it } from 'vitest'
import { firstTry, isTry, planSteps, stepDone, tryBrief, type Facts } from './onboarding.ts'

const hello = { mobile: false, devices: 1, push: 0, pushable: true, kept: false, convs: 340 }
const facts = (o: Partial<Facts> = {}): Facts => ({ ready: true, checking: false, devices: 1, push: 0, kept: false, github: false, marks: {}, ...o })

describe('the steps of an install', () => {
  it('a new install: Claude, the phone, the conversations', () => {
    expect(planSteps(hello)).toEqual(['claude', 'phone', 'convs'])
  })

  it('what it has already is not asked: a phone signed in, conversations kept (a vault, a hub), or none at all', () => {
    expect(planSteps({ ...hello, devices: 2 })).toEqual(['claude', 'convs'])
    expect(planSteps({ ...hello, kept: true })).toEqual(['claude', 'phone'])
    expect(planSteps({ ...hello, convs: 0 })).toEqual(['claude', 'phone'])
    expect(planSteps({ ...hello, devices: 3, kept: true })).toEqual(['claude'])
  })

  it('opened on a phone first: its notifications, unless they are on already or cannot be (no https)', () => {
    expect(planSteps({ ...hello, mobile: true })).toEqual(['claude', 'phone', 'convs'])
    expect(planSteps({ ...hello, mobile: true, push: 1 })).toEqual(['claude', 'convs'])
    expect(planSteps({ ...hello, mobile: true, pushable: false })).toEqual(['claude', 'convs'])
  })

  // « Step 2 of 3 » felt like a jerky wizard (reported 2026-12-05): no line of the onboarding counts steps.
  it('never a step counter in any line, in either language', async () => {
    const { default: J } = await import('./i18n/onboarding.ts')
    for (const l of ['fr', 'en'] as const) {
      const j = J[l]
      const lines = [j.hello('Alex'), j.connect(true), j.connectFirst(true), j.connecting('Claude'), j.claudeSoon(), j.codexSoon(), j.claudeInstall('x'), j.claudeLink('https://claude.com/x', true, true), j.phoneScan(true), j.phoneIn(true), j.pushStep(false), j.convsChoose(340, 'May', 120)]
      for (const t of lines) expect(t, t).not.toMatch(/step \d|\d+ of \d+|étape \d|\d+ sur \d+|quick steps|étapes rapides/i)
    }
  })
})

describe('a step behind the person', () => {
  const pc = { devices0: 1, push0: 0, pushable: true, mobile: false }

  it('Claude: answered, being checked (« connected » comes by itself), or passed by', () => {
    expect(stepDone('claude', pc, facts())).toBe(true)
    expect(stepDone('claude', pc, facts({ ready: false, checking: true }))).toBe(true)
    expect(stepDone('claude', pc, facts({ ready: false }))).toBe(false)
    expect(stepDone('claude', pc, facts({ ready: false, marks: { 'skip:claude': 1 } }))).toBe(true)
  })

  it('the phone, from a computer: one more device, then its notifications; without https, the device alone', () => {
    expect(stepDone('phone', pc, facts())).toBe(false)
    expect(stepDone('phone', pc, facts({ devices: 2 }))).toBe(false)
    expect(stepDone('phone', pc, facts({ devices: 2, push: 1 }))).toBe(true)
    // Notifications on this computer itself are not the phone.
    expect(stepDone('phone', pc, facts({ devices: 1, push: 1 }))).toBe(false)
    expect(stepDone('phone', { ...pc, push0: 1 }, facts({ devices: 2, push: 1 }))).toBe(false)
    expect(stepDone('phone', { ...pc, pushable: false }, facts({ devices: 2 }))).toBe(true)
    expect(stepDone('phone', pc, facts({ marks: { 'skip:phone': 1 } }))).toBe(true)
  })

  it('the phone, opened on it: its notifications on', () => {
    const phone = { ...pc, mobile: true }
    expect(stepDone('phone', phone, facts())).toBe(false)
    expect(stepDone('phone', phone, facts({ push: 1 }))).toBe(true)
  })

  it('the conversations: answered; a yes is kept on GitHub, connected or passed by', () => {
    expect(stepDone('convs', pc, facts())).toBe(false)
    // « not now »: nothing kept, nothing more asked.
    expect(stepDone('convs', pc, facts({ marks: { 'convs:done': 1 } }))).toBe(true)
    expect(stepDone('convs', pc, facts({ kept: true, marks: { 'convs:done': 1 } }))).toBe(false)
    expect(stepDone('convs', pc, facts({ kept: true, github: true, marks: { 'convs:done': 1 } }))).toBe(true)
    expect(stepDone('convs', pc, facts({ kept: true, marks: { 'convs:done': 1, 'skip:github': 1 } }))).toBe(true)
  })
})

describe('the first request', () => {
  it('the example offered: their past work when there is some, else a small app', () => {
    expect(firstTry({ projects: 0, convs: 0 })).toBe('notes')
    expect(firstTry({ projects: 2, convs: 0 })).toBe('recap')
    expect(firstTry({ projects: 0, convs: 12 })).toBe('recap')
  })

  it('every example has its brief; older threads’ examples still work', () => {
    for (const t of ['notes', 'recap', 'status', 'ping', 'machine', 'asks', 'morning', 'move']) {
      expect(isTry(t)).toBe(true)
      if (isTry(t)) expect(tryBrief(t)).toMatch(/^The user tapped an example to try at the end of their onboarding/)
    }
    expect(isTry('rmrf')).toBe(false)
  })
})
