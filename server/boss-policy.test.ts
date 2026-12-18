import { describe, expect, it } from 'vitest'
import { bossComplexity, bossPolicy } from './boss-policy.ts'

const models = [{ id: 'strong', label: 'Strong', efforts: ['medium', 'high', 'max', 'xhigh'] }]
describe('local weevboss policy', () => {
  it.each(['Hello', 'What time is it?', 'List my projects', 'What are my sessions doing?', 'Montre mes projets'])('ordinary conversation stays medium: %s', text => {
    for (const tool of ['claude', 'codex'] as const) expect(bossPolicy(tool, text, models, { model: 'strong', effort: 'high' })).toMatchObject({ effort: 'medium', source: 'adaptive', supported: true })
  })
  it.each(['Actually, use the other one', 'No, the red one', 'et aussi le bouton puis le menu', 'Why is P=NP hard?', 'What is the Riemann hypothesis?', 'How do I migrate without losing data?', 'Which one?', 'Compare the privacy tradeoffs', 'Fix it\nthen deploy'])('protects hard questions, corrections, fragments and dictation: %s', text => {
    expect(bossComplexity(text)).toBe('complex')
  })
  it('uses supported deep levels on the same engine and never quietly lowers a missing capability', () => {
    expect(bossPolicy('claude', 'Give a rigorous proof', models, { model: 'strong', effort: 'high' })).toMatchObject({ effort: 'max', supported: true })
    expect(bossPolicy('codex', 'Deep analysis of the failure', models, { model: 'strong', effort: 'high' })).toMatchObject({ effort: 'xhigh', supported: true })
    expect(bossPolicy('codex', 'Deep analysis', [{ ...models[0], efforts: ['medium'] }], { model: 'strong', effort: 'medium' })).toMatchObject({ effort: 'xhigh', supported: false })
  })
  it('manual model and effort always win, including greetings and an unavailable explicit choice', () => {
    expect(bossPolicy('claude', 'Hello', models, { model: 'strong', effort: 'medium' }, { model: 'strong', effort: 'max' })).toMatchObject({ effort: 'max', source: 'manual', supported: true })
    expect(bossPolicy('codex', 'Hello', models, { model: 'strong', effort: 'medium' }, { model: 'retired', effort: 'high' })).toMatchObject({ model: 'retired', supported: false })
  })
})
