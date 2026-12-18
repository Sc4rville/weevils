import { it, expect } from 'vitest'
import { Weevils } from './core.ts'
it('quota continuity respects stops, approvals, restrictions and scheduler ownership', () => {
  const source: any = { id: 's1', cwd: '/home/user/projects/shop', stopError: { at: 1000, reason: 'quota' } }
  const w: any = Object.create(Weevils.prototype)
  w.store = { get: () => source }
  w.closedByUs = new Map()
  w.cleared = new Map()
  w.hooks = new Map()
  w.installationIdentity = { access: () => ({ canExecute: true }) }
  w.paneFor = () => undefined
  expect(w.quotaContinuationAllowed('s1')).toBe(true)
  w.closedByUs.set('s1', 1100)
  expect(w.quotaContinuationAllowed('s1')).toBe(false)
  w.closedByUs.clear()
  w.cleared.set('s1', 1100)
  expect(w.quotaContinuationAllowed('s1')).toBe(false)
  w.cleared.clear()
  source.stoppedAt = 1100
  expect(w.quotaContinuationAllowed('s1')).toBe(false)
  delete source.stoppedAt
  source.approval = 'on-request'
  expect(w.quotaContinuationAllowed('s1')).toBe(false)
  delete source.approval
  w.optimizers = { owns: () => true }
  expect(w.quotaContinuationAllowed('s1')).toBe(false)
  w.optimizers = undefined
  w.installationIdentity.access = () => ({ canExecute: false })
  expect(w.quotaContinuationAllowed('s1')).toBe(false)
  w.installationIdentity.access = () => ({ canExecute: true })
  w.paneFor = () => ({ screenDialog: { kind: 'permission' } })
  expect(w.quotaContinuationAllowed('s1')).toBe(false)
})
