import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Message } from '../shared/api.ts'
import { ReplySuggestions, briefOf, cleanText, contextOf, directPrompt, isCheck, parseDirect, parseRanked, profileOf, rankedPrompt, readEvent, same, statusLines, suggestionsOn, variantOf, weights } from './reply-suggestions.ts'

const m = (id: string, role: Message['role'], text: string): Message => ({ id, role, text, at: 0 })
const dirs: string[] = []
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'suggest-')); dirs.push(d); return d }
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

describe('weights', () => {
  it('are the hypothesis with a profile, and spread affinity over the others without one', () => {
    expect(weights(true)).toEqual({ context: 0.3, utility: 0.25, affinity: 0.2, discovery: 0.15, action: 0.1 })
    const w = weights(false)
    expect(w.affinity).toBe(0)
    expect(w.context).toBeCloseTo(0.375)
    expect(Object.values(w).reduce((a, b) => a + b, 0)).toBeCloseTo(1)
  })
})

describe('reading the model', () => {
  it('cleans one suggestion: one line, no list mark or quotes, cut at a word', () => {
    expect(cleanText('  - « Montre-moi\n l’interface »  ')).toBe('Montre-moi l’interface')
    const long = cleanText('word '.repeat(40))
    expect(long.length).toBeLessThanOrEqual(91)
    expect(long.endsWith('…')).toBe(true)
    expect(cleanText(42)).toBe('')
  })
  it('tells two suggestions that say the same thing', () => {
    expect(same('Montre-moi l’interface', 'montre moi l interface stp')).toBe(true)
    expect(same('What would it cost per message?', 'Show me the interface')).toBe(false)
  })
  it('direct: checks and questions out, repeats out, four by kind (continue, obligation, idea, idea)', () => {
    const out = JSON.stringify({ suggestions: [
      { kind: 'idea', text: 'Make a demo video of the box' }, { kind: 'continue', text: 'Finish the onboarding tour' },
      { kind: 'continue', text: 'finish the onboarding tour!' }, { kind: 'obligation', text: 'Ship v1.1 tonight' },
      { kind: 'odd', text: 'Is it OK on a big screen?' }, { kind: 'idea', text: 'Check it on the phone' },
      { kind: 'idea', text: 'Tell the users about suggestions' }, { kind: 'continue', text: 'Relaunch r803 on Opus' },
    ] })
    expect(parseDirect(`Here: ${out}`)).toEqual([
      { kind: 'continue', text: 'Finish the onboarding tour' }, { kind: 'obligation', text: 'Ship v1.1 tonight' },
      { kind: 'idea', text: 'Make a demo video of the box' }, { kind: 'idea', text: 'Tell the users about suggestions' },
    ])
    expect(parseDirect('no json')).toEqual([])
  })
  it('never a check or a question, in French or English; questions only in the learner lens, checks never', () => {
    for (const t of ['Est-ce que c bien en grand écran', 'Montre-moi le rendu sur téléphone', 'Vérifie le rendu mobile', 'Does it work?', 'Make sure the tests pass', 'Is it OK on a big screen?', 'Lance le test du site sur téléphone']) {
      expect(isCheck(t), t).toBe(true)
      expect(isCheck(t, true), t).toBe(true)
    }
    for (const t of ["c'est quand la sortie", 'Pourquoi un seul leader ?', 'How does the relay work?']) {
      expect(isCheck(t), t).toBe(true)
      expect(isCheck(t, true), t).toBe(false)
    }
    for (const t of ['Ship v1.1 tonight', 'Relance la masterclass animations sur Opus', 'Écris le post de lancement']) expect(isCheck(t), t).toBe(false)
  })
  it('ranked: weighted scores, checks and duplicates out, one of each kind first, best first', () => {
    const c = (kind: string, text: string, s: number, extra: Record<string, number> = {}) => ({ kind, text, context: s, utility: s, affinity: 10, discovery: s, action: s, ...extra })
    const out = JSON.stringify({ candidates: [
      c('continue', 'Finish the onboarding tour', 9), c('continue', 'Finish the onboarding tour now', 8), c('continue', 'Ship it now', 8.5),
      c('obligation', 'Tell the users', 6), c('idea', 'Is it fine on a phone?', 7), c('idea', 'Make a demo video', 5), c('idea', 'Open a partner program', 3),
      c('continue', 'Something weak', 1),
    ] })
    const { items, candidates } = parseRanked(out)
    expect(candidates).toHaveLength(7)
    expect(items.map((x) => x.text)).toEqual(['Finish the onboarding tour', 'Tell the users', 'Make a demo video', 'Open a partner program'])
    // Without a profile affinity counts for nothing: a high affinity alone does not lift a weak one.
    expect(candidates.at(-1)!.score).toBeCloseTo(1)
  })
})

describe('what the person has going on', () => {
  it('reads the status sections that say what comes next', () => {
    const status = '# S\n## Now\n- shipped thing\n## In progress\n- the core, one leader\n  off until set\n## Next\n- check the new-user path\n## Watch out\n- never x'
    expect(statusLines(status)).toEqual(['the core, one leader off until set', 'check the new-user path'])
  })
  it('puts goals, open and done requests, results and docs in a few plain lines', () => {
    const b = briefOf({
      goals: [{ title: 'Ship open source', progress: 'repo public' }],
      open: [{ id: 'r9', title: 'Onboarding tour', status: 'dispatched', stale: true, latest: 'half done', project: 'app' }],
      done: [{ id: 'r8', title: 'Retry', latest: 'landed' }],
      docs: [{ project: 'app', status: ['ship 1.1 waits on the owner'], threads: [{ title: 'Safe versioning', waits: 'owner', next: 'say when' }] }],
    })
    expect(b).toContain('- Ship open source (repo public)')
    expect(b).toContain('- r9 · dispatched, no progress lately · app · Onboarding tour — half done')
    expect(b).toContain('- r8 · Retry — landed')
    expect(b).toContain('- open thread: Safe versioning (waits on owner) — say when')
    expect(briefOf({})).toBe('')
  })
})

describe('the prompt', () => {
  const msgs = [m('u1', 'user', 'tu peux faire des bulles ?'), m('a1', 'assistant', 'Oui. [Voir](https://x.example) ⟦weevils brief⟧ [[win]]')]
  it('reads the end of the conversation, the person as ME, weevils marks out', () => {
    const ctx = contextOf(msgs)
    expect(ctx).toBe('ME: tu peux faire des bulles ?\n\nWEEVBOSS: Oui. Voir')
  })
  it("asks for the person's language and, with a profile, says what they picked", () => {
    expect(directPrompt('C', 'fr')).toContain('in French')
    expect(directPrompt('C', 'en', 'Sent as is: "x"')).toContain('Sent as is: "x"')
    expect(rankedPrompt('C', 'fr')).toContain('Write 10 candidate suggestions')
    expect(directPrompt('C', 'fr', '', 'BRIEF')).toContain('What ME has going on:\nBRIEF')
    expect(directPrompt('C', 'fr')).not.toContain('What ME has going on')
  })
})

describe('events', () => {
  it('reads only known events, each text cut', () => {
    expect(readEvent({ type: 'nope', after: 'a' })).toBeNull()
    expect(readEvent({ type: 'picked' })).toBeNull()
    const e = readEvent({ type: 'reworded', after: 'a1', i: 2, text: 'x'.repeat(500), sent: 'mine', variant: 'ranked', extra: 1 }, 5)!
    expect(e).toEqual({ at: 5, after: 'a1', type: 'reworded', i: 2, text: 'x'.repeat(200), sent: 'mine', variant: 'ranked' })
    expect(readEvent({ type: 'picked', after: 'a', i: 9 })!.i).toBeUndefined()
  })
  it('makes a short profile of what was taken, reworded and written instead; a suggestion left alone says nothing', () => {
    expect(profileOf([{ at: 0, after: 'a', type: 'shown', items: ['x'] }])).toBe('')
    const p = profileOf([
      { at: 0, after: 'a', type: 'sent', text: 'Show me' },
      { at: 1, after: 'b', type: 'reworded', text: 'Cost?', sent: 'Cost per message on Haiku?' },
      { at: 2, after: 'c', type: 'free', sent: 'something else' },
    ])
    expect(p).toContain('Sent as is: "Show me"')
    expect(p).toContain('Picked "Cost?" and sent instead "Cost per message on Haiku?"')
    expect(p).toContain('Wrote their own instead: "something else"')
  })
})

describe('the store', () => {
  const thread = [m('u1', 'user', 'hello'), m('a1', 'assistant', 'hi')]
  const answer = JSON.stringify({ suggestions: [{ kind: 'continue', text: 'Finish it' }, { kind: 'idea', text: 'Make a video' }] })
  it('writes once per reply, kept, and shared while on its way', async () => {
    let calls = 0
    const s = new ReplySuggestions(tmp(), async () => { calls++; return answer })
    const [a, b] = await Promise.all([s.get('a1', thread, 'en'), s.get('a1', thread, 'en')])
    expect(a?.items.map((x) => x.text)).toEqual(['Finish it', 'Make a video'])
    expect(b).toBe(a)
    await s.get('a1', thread, 'en')
    expect(calls).toBe(1)
  })
  it('a failure gives none, and no call again for a minute', async () => {
    let now = 1000, calls = 0
    const s = new ReplySuggestions(tmp(), async () => { calls++; throw new Error('quota') }, () => now)
    expect(await s.get('a1', thread, 'en')).toBeNull()
    expect(await s.get('a2', thread, 'en')).toBeNull()
    expect(calls).toBe(1)
    now += 61_000
    await s.get('a2', thread, 'en')
    expect(calls).toBe(2)
  })
  it('keeps the events and feeds the profile to the next prompt', async () => {
    const prompts: string[] = []
    const s = new ReplySuggestions(tmp(), async (p) => { prompts.push(p); return answer })
    s.record({ at: 1, after: 'a0', type: 'sent', text: 'Show me the interface' })
    expect(s.events()).toHaveLength(1)
    await s.get('a1', thread, 'en', 'direct', () => 'open: r9')
    expect(prompts[0]).toContain('Sent as is: "Show me the interface"')
    expect(prompts[0]).toContain('open: r9')
  })
  it('the setting is off unless 1; the variant direct unless ranked', () => {
    expect(suggestionsOn(undefined)).toBe(false)
    expect(suggestionsOn('0')).toBe(false)
    expect(suggestionsOn(' 1 ')).toBe(true)
    expect(variantOf(undefined)).toBe('direct')
    expect(variantOf('ranked')).toBe('ranked')
  })
})
