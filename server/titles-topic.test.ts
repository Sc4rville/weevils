// A session's title names its topic and holds through the work's own steps (2026-12-01: a session building billing
// automations for a client was titled « Fixing the commitment rule », one rule it was fixing, then drifted with each
// request). Written in the installation's explicit locale, whichever device's request woke the renamer.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Transcript } from './transcripts.ts'
const generated = vi.hoisted(() => vi.fn(async () => [] as { id: string; title: string; now: string; topicChanged?: boolean }[]))
vi.mock('./voicepipe.ts', () => ({ keepWarm() {}, warmCues() {} }))
vi.mock('./fast.ts', () => ({ setCartesiaVoice() {} }))
vi.mock('./titles.ts', async (orig) => ({ ...(await orig<typeof import('./titles.ts')>()), llmTitles: generated }))
const { Weevils } = await import('./core.ts')
const { DATA_DIR, HOME } = await import('./config.ts')
const { lang, setLang, withLang } = await import('./i18n.ts')
const { askedSince, TITLE_RULE } = await import('./titles.ts')
const M = (await import('./i18n/titles.ts')).default

const MIN = 60_000
let w: InstanceType<typeof Weevils>
beforeEach(() => {
  vi.useFakeTimers()
  fs.rmSync(path.join(DATA_DIR, 'state.json'), { force: true })
  fs.rmSync(path.join(DATA_DIR, 'prefs.json'), { force: true })
  generated.mockReset()
  w = new Weevils()
})
afterEach(() => {
  setLang('en', true)
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function session(id: string, messages: { role: string; text: string; at: number }[]): Transcript {
  const now = Date.now()
  const t = { id, tool: 'claude', file: `/fixture/${id}.jsonl`, cwd: path.join(HOME, 'projects', 'lemage'), openedAt: now - 60 * MIN, lastActivityAt: now, workStartedAt: null, phase: 'idle', firstPrompt: messages[0].text, messages: messages.map((m, i) => ({ id: `m${i}`, ...m })), subagents: [], queued: [], offset: 0, partial: '' } as unknown as Transcript
  w.store.byFile.set(t.file, t)
  return t
}

it('a step of the same job never retitles: no new request since the title, the namer’s topicChanged is ignored', async () => {
  const now = Date.now()
  session('billing', [
    { role: 'user', text: 'Automatise la facturation de mes clients media buyer', at: now - 40 * MIN },
    { role: 'assistant', text: 'Je pose la logique de facturation', at: now - 39 * MIN },
    { role: 'assistant', text: 'J’applique la règle d’engagement de six mois', at: now - 5 * MIN },
  ])
  w.titles.set('billing', { title: 'Billing automations', titleLang: 'en', now: 'x', nowLang: 'en', at: now - 20 * MIN, messageCount: 2, rule: TITLE_RULE })
  generated.mockResolvedValue([{ id: 'billing', title: 'Fixing the commitment rule', now: 'applies the six-month rule', topicChanged: true }])
  await w.retitle()
  expect(generated).toHaveBeenCalledOnce()
  expect(w.titles.get('billing')?.title).toBe('Billing automations')
  expect(w.titles.get('billing')?.now).toBe('applies the six-month rule')
})

it('a new request inside the job keeps the title too when the namer says it is the same topic', async () => {
  const now = Date.now()
  session('billing2', [
    { role: 'user', text: 'Automatise la facturation', at: now - 40 * MIN },
    { role: 'assistant', text: 'Fait', at: now - 30 * MIN },
    { role: 'user', text: 'Ajoute la règle d’engagement de six mois', at: now - 5 * MIN },
  ])
  w.titles.set('billing2', { title: 'Billing automations', titleLang: 'en', now: 'x', nowLang: 'en', at: now - 20 * MIN, messageCount: 2, rule: TITLE_RULE })
  generated.mockResolvedValue([{ id: 'billing2', title: 'Commitment rule', now: 'adds the rule', topicChanged: false }])
  await w.retitle()
  expect(w.titles.get('billing2')?.title).toBe('Billing automations')
})

it('a new request on another subject does retitle', async () => {
  const now = Date.now()
  session('switch', [
    { role: 'user', text: 'Automatise la facturation', at: now - 40 * MIN },
    { role: 'assistant', text: 'Fait', at: now - 30 * MIN },
    { role: 'user', text: 'Autre chose : refais le site vitrine', at: now - 5 * MIN },
  ])
  w.titles.set('switch', { title: 'Billing automations', titleLang: 'en', now: 'x', nowLang: 'en', at: now - 20 * MIN, messageCount: 2, rule: TITLE_RULE })
  generated.mockResolvedValue([{ id: 'switch', title: 'Showcase site redesign', now: 'rebuilds the site', topicChanged: true }])
  await w.retitle()
  expect(w.titles.get('switch')?.title).toBe('Showcase site redesign')
})

it('askedSince: only a message from the person or whoever drives the session counts', () => {
  const msgs = [{ role: 'user', at: 10 }, { role: 'assistant', at: 30 }, { role: 'event', at: 40 }]
  expect(askedSince(msgs, 20)).toBe(false)
  expect(askedSince([...msgs, { role: 'orchestrator', at: 50 }], 20)).toBe(true)
  expect(askedSince(msgs, 5)).toBe(true)
  expect(askedSince(msgs, undefined)).toBe(false)
})

it('titles are written in the installation’s explicit locale, even when a device in another language woke the renamer', async () => {
  setLang('fr', true)
  const now = Date.now()
  session('locale', [
    { role: 'user', text: 'Automate the billing for my media buyer clients', at: now - 10 * MIN },
    { role: 'assistant', text: 'On it', at: now - 9 * MIN },
  ])
  let seen: string | undefined
  generated.mockImplementation(async () => {
    seen = lang()
    return [{ id: 'locale', title: 'Automatisations Le Mage du SEA', now: 'pose la facturation', topicChanged: false }]
  })
  // An English device's request context around the renamer: the catalogue still says French.
  await withLang('en', () => w.retitle())
  expect(seen).toBe('fr')
  expect(w.titles.get('locale')).toMatchObject({ title: 'Automatisations Le Mage du SEA', titleLang: 'fr', nowLang: 'fr' })
})

it('the namer is asked for the topic, not the step, in both locales', () => {
  for (const l of ['en', 'fr'] as const) {
    const p = M[l].prompt('Alex', '[]')
    expect(p).toMatch(l === 'en' ? /When in doubt, false/ : /Dans le doute, false/)
    expect(p).toMatch(l === 'en' ? /one new request inside that job/ : /une nouvelle demande à l’intérieur de ce travail/)
  }
})
