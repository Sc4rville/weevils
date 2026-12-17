// The rows of a project band in the side bar (side-rows.ts): newest first whatever their state, bold while they work,
// wait on you or hold something unread, no question mark (D-47), and an automation that reruns is one row under its
// own name.
import { expect, it } from 'vitest'
import type { AutoRun, Optimizer, Session, Snapshot } from '../../shared/api.ts'
import { at } from '../../src/ui/auto-model.ts'
import { NEWS_SHOWN_MS, bandRows, holds, isBold, movedAt, rowMachine, runRows, sessionSub, type BandLook, type SideRow } from './side-rows.ts'

const NOW = Date.parse('2026-11-09T12:00:00Z')
const MIN = 60_000
const HOUR = 60 * MIN

/** A session of the « shop » project; `ago` is how long ago it started, in minutes (it moved last 5 min later). */
const s = (id: string, ago: number, over: Partial<Session> = {}): Session =>
  ({ id, projectId: 'shop', title: `title of ${id}`, status: 'done', cwd: '/home/user/projects/shop-app', openedAt: NOW - ago * MIN, lastActivityAt: NOW - ago * MIN + 5 * MIN, ...over }) as Session
const run = (sessionId: string, over: Partial<AutoRun> = {}): AutoRun => ({ at: NOW, startedAt: NOW - 5 * MIN, ok: true, sessionId, ...over })
const auto = (id: string, title: string, runs: AutoRun[], over: Partial<Optimizer> = {}): Optimizer => ({ id, title, state: 'queued', runs, ...over }) as Optimizer
const snap = (sessions: Session[], optimizers: Optimizer[] = []) => ({ sessions, optimizers }) as Pick<Snapshot, 'sessions' | 'optimizers'>
const rows = (sessions: Session[], optimizers: Optimizer[] = [], look?: BandLook) => bandRows(snap(sessions, optimizers), 'shop', NOW, [], look)
const look = (r: SideRow) => [r.title, r.runs.length, r.state]

it('eight finished runs of two automations and two sessions of the person: two automation rows with their counts, two session rows', () => {
  const watch = ['s1', 's2', 's3', 's4', 's5']
  const nightly = ['n1', 'n2', 'n3']
  const { active, done } = rows(
    [
      ...watch.map((id, i) => s(id, 60 + i * 180, { title: `Checking prices, take ${i}` })),
      ...nightly.map((id, i) => s(id, 90 + i * 1440, { title: `Running the tests, night ${i}` })),
      s('mine', 30, { title: 'Fix the checkout' }),
      s('other', 400, { title: 'Notes app' }),
    ],
    [auto('a1', 'Price watch', watch.map((id) => run(id))), auto('a2', 'Nightly tests', nightly.map((id) => run(id)))],
  )
  expect(active).toEqual([])
  // Newest activity first, an automation placed by its newest run.
  expect(done.map(look)).toEqual([
    ['Fix the checkout', 1, 'done'],
    ['Price watch', 5, 'done'],
    ['Nightly tests', 3, 'done'],
    ['Notes app', 1, 'done'],
  ])
  expect(done.map((r) => r.autoId)).toEqual([undefined, 'a1', 'a2', undefined])
  expect(done.map((r) => r.key)).toEqual(['mine', 'auto:a1', 'auto:a2', 'other'])
  // What a tap unfolds: its runs, newest first, each under its own title.
  expect(runRows(done[1], NOW).map((r) => r.session.id)).toEqual(watch)
  expect(runRows(done[1], NOW)[0]).toMatchObject({ state: 'done', sub: at(NOW - 55 * MIN, NOW) })
  expect(runRows(done[1], NOW)[0].session.title).toBe('Checking prices, take 0')
})

it('an automation row says what came out of its newest run, then when', () => {
  const when = at(NOW - 55 * MIN, NOW)
  const fold = (r: AutoRun, last?: string) => rows([s('s1', 60, { lastMessage: last }), s('s0', 240)], [auto('a1', 'Price watch', [r, run('s0', { note: '**Done:** older news.' })])]).done[0]
  // The run's own note; « Done: » is dropped when it went well, the check already says so.
  expect(fold(run('s1', { note: '**Done:** 3 prices updated in the sheet. - **Why:** two shops moved.' })).sub).toBe(`3 prices updated in the sheet. · ${when}`)
  // It stopped short: its label is the news.
  expect(fold(run('s1', { ok: false, note: '**Stopped:** the budget is spent.' })).sub).toBe(`Stopped: the budget is spent. · ${when}`)
  // No note kept: the session's last words.
  expect(fold(run('s1'), 'Done: nothing new tonight. See the report.').sub).toBe(`Nothing new tonight. · ${when}`)
  // Nothing said at all: when, alone.
  expect(fold(run('s1')).sub).toBe(when)
})

it('a run whose last words ask something is plainly done: rows carry no question (D-47), weevboss brings the open ones', () => {
  const jobs = [auto('a1', 'Price watch', [run('new'), run('old')])]
  const asking = rows([s('new', 60, { openQuestions: [{ key: 'q', text: 'Tap Yes to resume, or Keep it stopped.' }] }), s('old', 240, { openQuestions: [{ key: 'q', text: 'An older question.' }] })], jobs)
  expect(asking.active).toEqual([])
  expect(asking.done.map(look)).toEqual([['Price watch', 2, 'done']])
  expect(asking.done[0].sub).not.toContain('Tap Yes')
  expect(runRows(asking.done[0], NOW).map((r) => r.state)).toEqual(['done', 'done'])
  // A session of the person's: the same, folded with the finished ones, nothing under its title.
  const mine = rows([s('mine', 30, { openQuestions: [{ key: 'q', text: 'Pick one of the two names.' }] })])
  expect(mine.done.map((r) => [r.key, r.state, r.sub])).toEqual([['mine', 'done', undefined]])
})

it('a run the person took over stays an ordinary row of theirs', () => {
  const { done } = rows(
    [s('s1', 60), s('taken', 120, { title: 'Prices, then my own questions', cwd: '/home/user/projects/.auto/shop-app/a1' }), s('s3', 300)],
    [auto('a1', 'Price watch', [run('s1'), run('taken', { handedOver: NOW - HOUR }), run('s3')], { sessionId: 'taken' })],
  )
  expect(done.map(look)).toEqual([
    ['Price watch', 2, 'done'],
    ['Prices, then my own questions', 1, 'done'],
  ])
  expect(done[1].autoId).toBeUndefined()
})

it('a run the person took over long ago stays theirs once its line has left the list of runs: the automation names it', () => {
  // The list keeps 30 runs. The one taken over is older than all of them: no line says « handed over » any more, and
  // the folder it worked in is still the automation's. The automation's own list of take-overs is what tells.
  const listed = Array.from({ length: 30 }, (_, i) => `r${i}`)
  const sessions = [...listed.map((id, i) => s(id, 60 + i * 180)), s('taken', 9000, { title: 'Prices, then my own questions', cwd: '/home/user/projects/.auto/shop-app/a1' })]
  const { done } = rows(sessions, [auto('a1', 'Price watch', listed.map((id) => run(id)), { handedOver: ['taken'] })])
  expect(done.map(look)).toEqual([
    ['Price watch', 30, 'done'],
    ['Prices, then my own questions', 1, 'done'],
  ])
  expect(done[1]).toMatchObject({ key: 'taken', title: 'Prices, then my own questions' })
  expect(done[1].autoId).toBeUndefined()
  expect(done[0].runs.map((x) => x.id)).not.toContain('taken')
  // An older server names no take-over: the folder is all there is, and the session reads as a run.
  expect(rows(sessions, [auto('a1', 'Price watch', listed.map((id) => run(id)))]).done.map(look)).toEqual([['Price watch', 31, 'done']])
})

it('a run at work makes its row working, with what it is doing; a run that waits live comes before everything', () => {
  const jobs = [auto('a1', 'Price watch', [run('old')], { state: 'running', sessionId: 'now' })]
  const working = rows([s('now', 2, { status: 'working', now: 'Reading two shops' }), s('old', 240, { openQuestions: [{ key: 'q', text: 'An older question.' }] })], jobs)
  expect(working.active.map(look)).toEqual([['Price watch', 2, 'working']])
  expect(working.active[0].sub).toBe('Reading two shops')
  expect(working.done).toEqual([])

  const waiting = rows([s('now', 2, { status: 'working', now: 'Reading two shops' }), s('old', 240, { status: 'needs_user', attention: 'Allow the push?' })], jobs)
  expect(waiting.active.map(look)).toEqual([['Price watch', 2, 'needs_user']])
  expect(waiting.active[0].sub).toBe('Allow the push?')
})

it('an automation whose newest run was cut is interrupted; an older cut does not show', () => {
  const jobs = [auto('a1', 'Price watch', [run('new', { ok: false, note: 'Stopped: usage limit reached.' }), run('old')])]
  const cut = rows([s('new', 60, { status: 'interrupted' }), s('old', 240)], jobs)
  expect(cut.active.map(look)).toEqual([['Price watch', 2, 'interrupted']])
  expect(cut.active[0].sub).toBe(`Stopped: usage limit reached. · ${at(NOW - 55 * MIN, NOW)}`)
  expect(rows([s('new', 60), s('old', 240, { status: 'interrupted' })], jobs).done.map(look)).toEqual([['Price watch', 2, 'done']])
})

it('newest first, whatever the state: what works, waits or was cut is on show, what rests or is finished is behind « N done »', () => {
  const { active, done } = rows(
    [
      s('idle', 1, { status: 'idle' }),
      s('cut', 2, { status: 'interrupted' }),
      s('works', 5, { status: 'working', now: 'Running the tests', workStartedAt: NOW - 5 * MIN }),
      s('waits', 500, { status: 'needs_user', attention: 'Allow the push?' }),
      s('run', 20, { status: 'working', workStartedAt: NOW - 20 * MIN }),
      s('finished', 10),
    ],
    [auto('a1', 'Price watch', [run('run')])],
  )
  expect(active.map((r) => [r.key, r.state])).toEqual([
    ['cut', 'interrupted'],
    ['works', 'working'],
    ['auto:a1', 'working'],
    ['waits', 'needs_user'],
  ])
  expect(active.map((r) => r.sub)).toEqual([undefined, 'Running the tests', undefined, 'Allow the push?'])
  // Bold: at work or waiting on you; a cut row is not.
  expect(active.map(isBold)).toEqual([false, true, true, true])
  // Resting or finished: behind « N done », the newest first.
  expect(done.map((r) => r.key)).toEqual(['idle', 'finished'])
})

it('a session at work holds its place while it reads and writes: placed by when its turn started, not its last step', () => {
  const a = s('a', 30, { status: 'working', workStartedAt: NOW - 20 * MIN, lastActivityAt: NOW })
  const b = s('b', 60, { status: 'working', workStartedAt: NOW - 10 * MIN, lastActivityAt: NOW - 2 * MIN })
  expect(rows([a, b]).active.map((r) => r.key)).toEqual(['b', 'a'])
  // Once it finishes, its last move places it: it comes up like a message that just arrived.
  expect(movedAt({ status: 'done', workStartedAt: null, lastActivityAt: NOW })).toBe(NOW)
  expect(movedAt({ status: 'working', workStartedAt: NOW - 20 * MIN, lastActivityAt: NOW })).toBe(NOW - 20 * MIN)
  // An older server that names no turn start: its last move.
  expect(movedAt({ status: 'working', workStartedAt: null, lastActivityAt: NOW - MIN })).toBe(NOW - MIN)
})

it('unread, like a message: a finished session that wrote since you last opened it is bold and on show for a day', () => {
  const unread = (x: Session) => x.id.startsWith('new')
  const { active, done } = rows(
    [
      s('new-1', 30),
      s('new-old', 2 * 24 * 60),
      s('read', 5),
      s('works', 50, { status: 'working', workStartedAt: NOW - 50 * MIN }),
      s('new-run', 20),
    ],
    [auto('a1', 'Price watch', [run('new-run')])],
    { unread },
  )
  expect(active.map((r) => [r.key, r.unread, isBold(r)])).toEqual([
    ['new-1', true, true],
    ['works', false, true],
  ])
  // Past a day it joins « N done », still bold there; an automation's row is never unread (its line and For you say it).
  expect(done.map((r) => [r.key, r.unread, isBold(r)])).toEqual([
    ['read', false, false],
    ['auto:a1', false, false],
    ['new-old', true, true],
  ])
  expect(NEWS_SHOWN_MS).toBe(24 * HOUR)
})

it('the open session keeps its place: on show while it was there, in « N done » when opened from there', () => {
  const list = [s('opened', 30), s('other', 60)]
  // It was on show (unread), it is open now and read: it stays on show, not bold.
  const stays = rows(list, [], { current: 'opened', shown: new Set(['opened']) })
  expect(stays.active.map((r) => [r.key, isBold(r)])).toEqual([['opened', false]])
  expect(stays.done.map((r) => r.key)).toEqual(['other'])
  // Opened from « N done »: it stays there.
  expect(rows(list, [], { current: 'opened', shown: new Set() }).active).toEqual([])
  // Another session opened: it goes behind « N done » with the other finished ones.
  expect(rows(list, [], { current: 'other', shown: new Set(['opened']) }).active).toEqual([])
})

it('sessions of another project passed in join the band, ranked with its own', () => {
  const loose = [s('lw', 9, { projectId: 'divers', status: 'working' }), s('lo', 1, { projectId: 'divers' })]
  const { active, done } = bandRows(snap([s('mine', 5, { status: 'working' }), s('mine-done', 2), ...loose, s('other', 1, { projectId: 'divers', status: 'working' })]), 'shop', NOW, loose)
  expect(active.map((r) => r.key)).toEqual(['mine', 'lw'])
  expect(done.map((r) => r.key)).toEqual(['lo', 'mine-done'])
})

it('a run found by the folder it worked in only: with a repo, and without one', () => {
  const { done } = rows(
    [
      s('listed', 60),
      s('forgotten', 5000, { cwd: '/home/user/projects/.auto/shop-app/a1' }),
      s('bare', 90, { cwd: '/home/user/projects/.auto/.a2/' }),
      // A folder that only looks like one, an automation nobody accepted, one that no longer exists: ordinary rows.
      s('proposal', 100, { title: 'A proposal', cwd: '/home/user/projects/.auto/shop-app/a3' }),
      s('gone', 110, { title: 'Its automation is gone', cwd: '/home/user/projects/.auto/shop-app/a9' }),
      s('deeper', 120, { title: 'Deeper in the tree', cwd: '/home/user/projects/.auto/shop-app/a1/docs' }),
    ],
    [auto('a1', 'Price watch', [run('listed')]), auto('a2', 'Nightly tests', []), auto('a3', 'Not accepted', [], { state: 'proposed' })],
  )
  expect(done.map(look)).toEqual([
    ['Price watch', 2, 'done'],
    ['Nightly tests', 1, 'done'],
    ['A proposal', 1, 'done'],
    ['Its automation is gone', 1, 'done'],
    ['Deeper in the tree', 1, 'done'],
  ])
})

it('proposed and refused automations fold nothing, even when their list names a session', () => {
  const { done } = rows([s('s1', 60), s('s2', 120)], [auto('a1', 'Not accepted', [run('s1')], { state: 'proposed' }), auto('a2', 'Refused', [run('s2')], { state: 'refused' })])
  expect(done.map(look)).toEqual([['title of s1', 1, 'done'], ['title of s2', 1, 'done']])
})

it('only this band, and never what is archived: an automation with one run left is a row that opens it', () => {
  const { done } = rows(
    [s('here', 60), s('archived', 120, { archived: true }), s('elsewhere', 30, { projectId: 'notes' }), s('hidden', 20, { archived: true })],
    [auto('a1', 'Price watch', [run('here'), run('archived'), run('elsewhere')])],
  )
  expect(done.map(look)).toEqual([['Price watch', 1, 'done']])
  expect(done[0].runs[0].id).toBe('here')
  expect(holds(done[0], 'here')).toBe(true)
  expect(holds(done[0], 'archived')).toBe(false)
  expect(holds(done[0], null)).toBe(false)
})

it('« N done » counts rows after folding, every one, newest first: twenty runs of one automation take one place', () => {
  const runs = Array.from({ length: 20 }, (_, i) => `r${i}`)
  const mine = Array.from({ length: 10 }, (_, i) => `m${i}`)
  const { done } = rows([...runs.map((id, i) => s(id, 100 + i * 180)), ...mine.map((id, i) => s(id, 10 + i * 10))], [auto('a1', 'Price watch', runs.map((id) => run(id)))])
  expect(done).toHaveLength(11)
  expect(done.map((r) => r.key)).toEqual(['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9', 'auto:a1'])
  const fewer = rows([...runs.map((id, i) => s(id, 100 + i * 180)), ...mine.slice(0, 3).map((id, i) => s(id, 10 + i * 10))], [auto('a1', 'Price watch', runs.map((id) => run(id)))]).done
  expect(fewer.map((r) => [r.key, r.runs.length])).toEqual([['m0', 1], ['m1', 1], ['m2', 1], ['auto:a1', 20]])
})

it('the line under a title: what waits for you, what it is doing, nothing once it rests', () => {
  expect(sessionSub({ status: 'needs_user', attention: 'Allow the push?' })).toBe('Allow the push?')
  expect(sessionSub({ status: 'working', now: 'Running the tests' })).toBe('Running the tests')
  expect(sessionSub({ status: 'done' })).toBeUndefined()
  expect(sessionSub({ status: 'interrupted', now: 'Running the tests' })).toBeUndefined()
})

it('a row names the machine it runs on, by its name, only where there is more than one machine and it is known', () => {
  const two = { machines: [{ id: 'm-1', name: 'vps' }, { id: 'm-2', name: 'laptop' }] }
  expect(rowMachine(two, [s('a', 5, { machineId: 'm-2' })])).toBe('laptop')
  // One machine: the same word on every row would say nothing.
  expect(rowMachine({ machines: [{ id: 'm-1', name: 'vps' }] }, [s('a', 5, { machineId: 'm-1' })])).toBeUndefined()
  // A machine this install does not know, or none: nothing, never its raw id.
  expect(rowMachine(two, [s('a', 5, { machineId: 'gone' })])).toBeUndefined()
  expect(rowMachine(two, [s('a', 5, { machineId: '' })])).toBeUndefined()
  // An automation's fold: its machine when all its runs went there; when they spread, each run names its own.
  expect(rowMachine(two, [s('r1', 5, { machineId: 'm-1' }), s('r2', 9, { machineId: 'm-1' })])).toBe('vps')
  expect(rowMachine(two, [s('r1', 5, { machineId: 'm-1' }), s('r2', 9, { machineId: 'm-2' })])).toBeUndefined()
  expect(rowMachine(two, [])).toBeUndefined()
})
