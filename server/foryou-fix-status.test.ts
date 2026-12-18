import { describe, it, expect } from 'vitest'
import { fixStatus } from './foryou-fix-status.ts'
import { withLang } from './i18n.ts'
import type { ForYouItem } from '../shared/foryou.ts'
import { shipDue, whatIsLeft } from './foryou-live.ts'

const item: ForYouItem = { id: 'preview', kind: 'media', tone: 'result', who: 'codex', at: 1,
 title: 'A shorter session list', text: 'Original report', body: 'Original details',
 card: { head: 'Your session list is shorter', glow: true },
 workstream: { kind: 'self-improvement', installationId: 'install', target: { machineId: 'machine', projectId: 'app', repo: 'app' }, evidence: 'repository-identity' },
 software: { id: 'app', name: 'app', state: 'running' },
 evidence: { level: 'demonstrated', where: 'test browser', limits: ['Preview only; integration and physical-phone review are pending.'] } }

describe('fix status comes from the affected installation components', () => {
 it('qualifies existing preview headlines without changing attribution, source or evidence', () => {
  const before = structuredClone(item)
  const after = withLang('fr', () => fixStatus(item))
  expect(after.card?.head).toBe('Aperçu · pas encore dans votre app')
  expect(after.software).toBeUndefined()
  expect(after.who).toBe('codex')
  expect(after.body).toBe(item.body)
  expect(after.evidence).toEqual(item.evidence)
  expect(item).toEqual(before)
 })
 it('keeps the localized topic and method while refreshing only the verified state', () => {
  const view = fixStatus({ ...item, card: { head: 'Your session list is shorter', how: 'Older sessions fold away.' } }, undefined, 'A compact list')
  expect(view.card?.line).toBe('A compact list')
  const localized = { ...view, card: { head: 'Ancien état', line: 'Une liste plus courte', how: 'Les anciennes conversations se replient.' } }
  expect(withLang('fr', () => fixStatus(localized)).card).toEqual({ ...localized.card, head: 'Aperçu · pas encore dans votre app' })
 })
 it('shows installed work only with positive component proof and retains phone review limits', () => {
  const after = withLang('en', () => fixStatus(item, { at: Date.now(), running: true, components: { app: true } }))
  expect(after.fixStatus).toBe('running')
  expect(after.card?.head).toBe('Included in your app')
  expect(after.evidence?.limits).toEqual(item.evidence?.limits)
 })
 it('keeps a split frontend/backend pending', () => {
  const after = withLang('fr', () => fixStatus(item, { at: Date.now(), left: 'restart', running: false, components: { app: true, server: false } }))
  expect(after.fixStatus).toBe('preparing')
  expect(after.card?.head).toBe('Interface intégrée · moteur en préparation')
 })
 it('unknown evidence never borrows generic uptime, tests or a published link', () => {
  const after = withLang('en', () => fixStatus({ ...item, evidence: { level: 'verified', environment: 'tests' }, link: { url: 'https://example.com' } }))
  expect(after.fixStatus).toBe('unknown')
  expect(after.card?.head).toBe('Availability in your app unconfirmed')
  expect(after.software).toBeUndefined()
 })
 it('rereads old, unknown and previously running cards without duplicating them', () => {
  for (const ship of [{at:1}, {at:1,running:true}, {at:1,left:'build' as const}])
   expect(shipDue({...item,sessionId:'session',ship},Date.now(),true)).toBe(true)
 })
 it('qualifies automatic recaps with no component source without inventing one', () => {
  const recap = {...item,id:'d:recap',kind:'boss' as const,workstream:undefined,evidence:undefined,title:undefined}
  const result = fixStatus(recap)
  expect(result.fixStatus).toBe('unknown')
  expect(result.card?.line).toBeUndefined()
  expect(result.who).toBe('codex')
  expect(fixStatus(result)).toEqual(result)
 })
 it('does not trust stale cached installation evidence', () => {
  expect(fixStatus(item, {at:1,running:true}).fixStatus).toBe('preview')
 })
 it('git failure and missing commits never establish installation', async () => {
  expect(await whatIsLeft('/missing', ['123abcd'], {git:async()=>null})).toMatchObject({running:false,shas:['123abcd']})
  expect(await whatIsLeft('/missing', [], {git:async()=>null})).toMatchObject({running:false})
 })
})

it('names only the served UI and distinguishes an integrated but inactive backend', () => {
  const next = { at: Date.now(), running: true, components: { app: true, next: true } }
  expect(withLang('fr', () => fixStatus(item, next)).card?.head).toBe('Disponible dans Next')
  expect(withLang('en', () => fixStatus(item, next)).card?.head).toBe('Available in Next')
  const mixed = { ...next, left: 'restart' as const, running: false, components: { next: true, classic: false, app: false, server: false } }
  expect(withLang('fr', () => fixStatus(item, mixed))).toMatchObject({ fixStatus: 'preparing', card: { head: 'Interface Next disponible · serveur inchangé' } })
  expect(withLang('fr', () => fixStatus(item, { ...mixed, components: { server: false } })).card?.head).toBe('Intégré au code · pas encore en service')
})
