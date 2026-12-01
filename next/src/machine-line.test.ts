// A machine's sentence (machine-line.ts): what it says follows what the machine measures, in the order of what matters.
import { expect, it } from 'vitest'
import { machineLine, type MachineNow } from './machine-line.ts'

const NOW = Date.parse('2026-12-01T18:00:00')
const m = (o: Partial<MachineNow> = {}): MachineNow => ({ online: true, off: false, here: false, kind: 'server', working: 0, cpu: 20, mem: 40, disk: 50, diskFree: 100 * 1024 ** 3, ...o })

it('calm: ready, and how much memory is free', () => {
  expect(machineLine(m(), NOW)).toEqual({ hot: 'Calm and ready.', rest: 'Nothing running, 60% of its memory free.', tone: 'calm' })
})

it('busy: how many sessions, and whether there is room for more', () => {
  expect(machineLine(m({ working: 1 }), NOW)).toMatchObject({ hot: 'Busy with 1 session.', rest: 'Plenty of room left for more.', tone: 'busy' })
  expect(machineLine(m({ working: 4, mem: 80 }), NOW)).toMatchObject({ hot: 'Busy with 4 sessions.', rest: 'Getting full at 80%: the next jobs may go elsewhere.' })
})

it('nearly full: disk first, then memory, then processor, each with what to do', () => {
  expect(machineLine(m({ working: 3, disk: 95, diskFree: 9.5 * 1024 ** 3, mem: 95 }), NOW)).toMatchObject({ hot: 'Disk almost full.', rest: '9.5 GB left: clear old builds and caches before it stops your sessions.', tone: 'crit' })
  expect(machineLine(m({ working: 3, mem: 93 }), NOW)).toMatchObject({ hot: 'Memory is tight.', rest: '93% used with 3 sessions running: close the ones you’re done with.' })
  expect(machineLine(m({ mem: 93 }), NOW).rest).toBe('93% used with nothing of yours at work: something else is holding it.')
  expect(machineLine(m({ working: 2, cpu: 97 }), NOW)).toMatchObject({ hot: 'Running hot.', tone: 'warn' })
  expect(machineLine(m({ disk: 88, diskFree: 24 * 1024 ** 3 }), NOW)).toMatchObject({ hot: 'Calm, but the disk is filling.', rest: '24 GB left: worth a clean-up soon.' })
})

it('away: off, being plugged in, asleep since when; never figures it did not give', () => {
  expect(machineLine(m({ off: true }), NOW).hot).toBe('Turned off.')
  expect(machineLine(m({ online: false, kind: 'pc', away: { why: 'joining', since: NOW - 60_000 } }), NOW).hot).toBe('Being plugged in…')
  expect(machineLine(m({ online: false, kind: 'pc', away: { why: 'link', since: Date.parse('2026-12-01T14:03:00') } }), NOW)).toMatchObject({ hot: 'Asleep since 14:03.', tone: 'away' })
  expect(machineLine(m({ online: false, kind: 'pc', away: { why: 'link', since: NOW - 3 * 86_400_000 } }), NOW).hot).toBe('Asleep for 3 days.')
  expect(machineLine(m({ online: false, away: { why: 'stopped', since: null } }), NOW).hot).toBe('Not answering.')
  expect(machineLine(m({ cpu: undefined, mem: undefined, disk: undefined, diskFree: undefined }), NOW)).toEqual({ hot: 'Calm and ready.', rest: 'Nothing running.', tone: 'calm' })
})

it('Claude not signed in there: it says so before anything else it measures', () => {
  expect(machineLine(m({ claude: { installed: true, logged: false }, disk: 99 }), NOW)).toMatchObject({ hot: 'Claude isn’t signed in here.', tone: 'warn' })
  expect(machineLine(m({ here: true, claude: { installed: true, logged: false } }), NOW).hot).toBe('Calm and ready.')
})
