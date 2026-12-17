import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Message } from '../shared/api.ts'
import { ReplySuggestions, cleanText, contextOf, directPrompt, parseDirect, parseRanked, profileOf, rankedPrompt, readEvent, same, suggestionsOn, variantOf, weights } from './reply-suggestions.ts'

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
  it('direct: up to four, without repeats, unknown kinds read as next', () => {
    const out = JSON.stringify({ suggestions: [
      { kind: 'next', text: 'Show me the interface' }, { kind: 'question', text: 'show me the interface!' },
      { kind: 'action', text: 'Run the tests now' }, { kind: 'odd', text: 'What would it cost?' },
      { kind: 'explore', text: 'Could it learn my style?' }, { kind: 'next', text: 'One more' },
    ] })
    expect(parseDirect(`Here: ${out}`)).toEqual([
      { kind: 'next', text: 'Show me the interface' }, { kind: 'action', text: 'Run the tests now' },
      { kind: 'next', text: 'What would it cost?' }, { kind: 'explore', text: 'Could it learn my style?' },
    ])
    expect(parseDirect('no json')).toEqual([])
  })
  it('ranked: weighted scores, duplicates out, one of each kind first, best first', () => {
    const c = (kind: string, text: string, s: number, extra: Record<string, number> = {}) => ({ kind, text, context: s, utility: s, affinity: 10, discovery: s, action: s, ...extra })
    const out = JSON.stringify({ candidates: [
      c('next', 'Show me the interface', 9), c('next', 'Show me the interface please', 8), c('next', 'Ship it now', 8.5),
      c('question', 'What would it cost?', 6), c('action', 'Run the tests', 5), c('explore', 'Could it learn my style?', 3),
      c('next', 'Something weak', 1),
    ] })
    const { items, candidates } = parseRanked(out)
    expect(candidates).toHaveLength(7)
    expect(items.map((x) => x.text)).toEqual(['Show me the interface', 'What would it cost?', 'Run the tests', 'Could it learn my style?'])
    // Without a profile affinity counts for nothing: a high affinity alone does not lift a weak one.
    expect(candidates.at(-1)!.score).toBeCloseTo(1)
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
  const answer = JSON.stringify({ suggestions: [{ kind: 'next', text: 'Show me' }, { kind: 'question', text: 'What next?' }] })
  it('writes once per reply, kept, and shared while on its way', async () => {
    let calls = 0
    const s = new ReplySuggestions(tmp(), async () => { calls++; return answer })
    const [a, b] = await Promise.all([s.get('a1', thread, 'en'), s.get('a1', thread, 'en')])
    expect(a?.items.map((x) => x.text)).toEqual(['Show me', 'What next?'])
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
    await s.get('a1', thread, 'en')
    expect(prompts[0]).toContain('Sent as is: "Show me the interface"')
  })
  it('the setting is off unless 1; the variant direct unless ranked', () => {
    expect(suggestionsOn(undefined)).toBe(false)
    expect(suggestionsOn('0')).toBe(false)
    expect(suggestionsOn(' 1 ')).toBe(true)
    expect(variantOf(undefined)).toBe('direct')
    expect(variantOf('ranked')).toBe('ranked')
  })
})
