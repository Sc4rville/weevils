import { describe, expect, it } from 'vitest'
import { chipOf, stateIn, waitingCount, type ChipAsk } from './request-chip.ts'

const NOW = 1_800_000_000_000
const MIN = 60_000
const ask = (o: Partial<ChipAsk> = {}): ChipAsk => ({ status: 'dispatched', dispatches: [], ...o })
const ASKS_THEM = 'Two logos are ready: which one should the shop use, the round or the square one?'
/** A dispatch; a 'question' outcome comes with a report that leaves the person a real choice unless one is given. */
const sent = (session: string, at = NOW - 5 * MIN, outcome?: 'done' | 'question' | 'failed' | 'progress', report?: string) =>
  [{ session, at, ...(outcome ? { outcome } : {}), ...(outcome === 'question' || report ? { report: report ?? ASKS_THEM } : {}) }]

describe('waitingCount: the requests that wait on the person', () => {
  it('counts a request whose session waits for an answer, and one that came back with a question', () => {
    const asks = [
      ask({ dispatches: sent('asks') }),
      ask({ dispatches: sent('rests', NOW - 3 * 86_400_000, 'question'), stale: true }),
    ]
    expect(waitingCount(asks, [{ id: 'asks', status: 'needs_user' }, { id: 'rests', status: 'idle' }])).toBe(2)
  })

  it('a question whose session is gone waits on nobody: the request rests', () => {
    const lost = ask({ dispatches: sent('gone', NOW - 9 * 86_400_000, 'question'), stale: true })
    expect(waitingCount([lost], [])).toBe(0)
    expect(chipOf(lost, 'gone')).toBe('paused')
  })

  it('leaves out what is closed, what runs, and what waits on nobody', () => {
    const asks = [
      // Closed with a question on record, or on a session that asks: done is done.
      ask({ status: 'done', dispatches: sent('asks', NOW - 5 * MIN, 'question') }),
      ask({ status: 'dropped', dispatches: sent('asks') }),
      // Being worked on, even when its last word was a question: the answer was given, it runs again.
      ask({ dispatches: sent('works', NOW - MIN, 'question') }),
      // Never sent, came back to check, stalled, failed: none of these is the person's move.
      ask({ status: 'open' }),
      ask({ dispatches: sent('rests', NOW - 5 * MIN, 'done') }),
      ask({ dispatches: sent('lost'), stale: true }),
      ask({ dispatches: sent('rests', NOW - 5 * MIN, 'failed') }),
    ]
    const sessions = [{ id: 'asks', status: 'needs_user' as const }, { id: 'works', status: 'working' as const, workStartedAt: NOW - MIN }, { id: 'rests', status: 'idle' as const }]
    expect(waitingCount(asks, sessions)).toBe(0)
  })

  it('an open request never sent, on a list with a session that asks, is not counted: only what was sent there is', () => {
    const asks = [ask({ status: 'open' }), ask({ dispatches: sent('asks') }), ask({ dispatches: sent('asks', NOW - 4 * MIN) })]
    expect(waitingCount(asks, [{ id: 'asks', status: 'needs_user' }])).toBe(2)
  })

  it('reads a working session as the list does: an older question on it still waits, the brief in hand does not', () => {
    const older = ask({ dispatches: sent('s', NOW - 5 * 3_600_000, 'question') })
    const inHand = ask({ dispatches: sent('s', NOW - 10 * MIN, 'question') })
    const sessions = [{ id: 's', status: 'working' as const, workStartedAt: NOW - 8 * MIN }]
    expect(waitingCount([older, inHand], sessions)).toBe(1)
    // The brief in hand may be a request closed since: it still tells the older question apart.
    expect(waitingCount([older, { ...inHand, status: 'done' }], sessions)).toBe(1)
    // The very same word as the list, request by request.
    const state = stateIn([older, inHand], sessions)
    expect([older, inHand].map((a) => chipOf(a, state(a)))).toEqual(['needs', 'running'])
  })

  it('an empty ledger counts nothing; a large one is read in one pass', () => {
    expect(waitingCount([], [])).toBe(0)
    const many = Array.from({ length: 20_000 }, (_, i) => ask({ status: i % 10 ? 'done' : 'dispatched', dispatches: sent(`s${i % 50}`, NOW - i * MIN, i % 20 ? 'done' : 'question') }))
    const sessions = Array.from({ length: 50 }, (_, i) => ({ id: `s${i}`, status: 'idle' as const }))
    // Open: every 10th; of those, a question on every 20th.
    expect(waitingCount(many, sessions)).toBe(1000)
  })
})

describe('the server\'s own ask fits the rule', () => {
  it('a ledger ask with no « stale » of its own reads the same word for « needs you »', () => {
    // The shape the ledger keeps (shared/ledger.ts Ask), with more fields than the rule reads.
    const own = { id: 'r1', text: 'Pick a colour', quote: 'which colour', src: 'm1', from: 'user', at: NOW, kind: 'task' as const, status: 'dispatched' as const, dispatches: [{ session: 'aa', label: 'shop-app · claude · Colours', at: NOW, outcome: 'question' as const, report: 'Blue or green?' }], progressAt: NOW }
    expect(chipOf(own, 'idle')).toBe('needs')
    expect(waitingCount([own], [{ id: 'aa', status: 'idle' }])).toBe(1)
  })
})

describe('« needs you » only for a real decision of the person\'s own, still open', () => {
  const back = (report: string, o: Partial<ChipAsk> = {}) => ask({ dispatches: sent('s', NOW - 5 * MIN, 'question', report), ...o })
  const word = (a: ChipAsk, state: Parameters<typeof chipOf>[1] = 'idle') => chipOf(a, state)

  it('a choice, money, publishing, deleting, or keeping or undoing what was done in their name: it waits on them', () => {
    for (const r of [
      'The question blocks are gone, but the label stays inside replies. Do you want it hidden there too?',
      'A landing commit changed the public site before you validated it. Say whether to keep or revert it.',
      'The session archived nine repos without your yes. Confirm the archives, or ask for them reversed.',
      'The bigger plan costs $20 a month: upgrade or stay on the free one?',
      'The package is ready; publish it to npm now, or wait for the review?',
    ]) expect(word(back(r)), r).toBe('needs')
  })

  it('a chore, a sign-in, a try, a technical step, an offer, a settled question: no, the request reads « to check »', () => {
    for (const r of [
      'Merged and tested; restart the weevils server to turn it on.',
      'Sessions are live; the stop for side talks needs your weevils restart.',
      'Fixed on main, full test suite passes. You must restart weevils on the server and test on a real Mac.',
      'Package built; publishing needs your npm login.',
      'Clips now play inside the phone. Check the clip on your iPhone.',
      'Waiting for your go to merge the branch.',
      'Superseded by your later request; confirm whether you still want the old model or the new one.',
      'Nine useless \'?\' cleared; new rule on main; no real questions remain.',
      '',
    ]) expect(word(back(r)), r).toBe('check')
    // A question on record with no report at all: nothing says what to decide.
    expect(word(ask({ dispatches: [{ session: 's', at: NOW - 5 * MIN, outcome: 'question' }] }))).toBe('check')
  })

  it('a real decision on a session that is gone waits on nobody: it rests, quietly', () => {
    expect(word(back('Say whether to keep or revert it.'), 'gone')).toBe('paused')
  })

  it('a question the person asked, once answered, reads « answered », even when its session is gone', () => {
    const why = (outcome: 'done' | 'question' | 'progress', report = 'Videos did not play because the phone blocks autoplay.') => ask({ kind: 'question', dispatches: sent('s', NOW - 5 * MIN, outcome, report) })
    expect(word(why('done'))).toBe('answered')
    expect(word(why('question', 'Clips now play inside the phone; check one on your iPhone.'), 'gone')).toBe('paused')
    // Nothing came back yet: not answered.
    expect(word(why('progress'))).toBe('check')
    // Its answer leaves them a real choice: that still waits on them.
    expect(word(why('question', 'Autoplay is blocked: pick whether clips start muted or wait for a tap.'))).toBe('needs')
  })

  it('a session that waits on the person does so for its latest brief only: an older request on it rests', () => {
    const older = ask({ dispatches: sent('s', NOW - 5 * 3_600_000, 'done') })
    const latest = ask({ dispatches: sent('s', NOW - 10 * MIN) })
    const state = stateIn([older, latest], [{ id: 's', status: 'needs_user' }])
    expect([older, latest].map((a) => chipOf(a, state(a)))).toEqual(['check', 'needs'])
  })
})

describe('request evidence outlives individual attempts', () => {
  const d = { session: 'one', at: 1, outcome: 'failed' as const, report: 'Exports are unavailable.', judgedAt: 2, reportAt: 3 }
  it('distinguishes a technical stop, an important impact, and a useful partial result', () => {
    expect(chipOf(ask({ dispatches: [d] }), 'interrupted')).toBe('check')
    expect(chipOf(ask({ dispatches: [{ ...d, followUp: 'repair' }] }), 'done')).toBe('check')
    expect(chipOf(ask({ dispatches: [{ ...d, followUp: 'impact' }], stale: true }), 'gone')).toBe('blocked')
    expect(chipOf(ask({ dispatches: [{ ...d, delivery: 'partial' }] }), 'idle')).toBe('partial')
    expect(chipOf(ask({ dispatches: [{ ...d, followUp: 'impact', report: '' }] }), 'done')).toBe('check')
  })
  it('never promotes an older report after a new attempt, an amendment or an unsuccessful assessment', () => {
    const impact = { ...d, followUp: 'impact' as const }
    expect(chipOf(ask({ dispatches: [impact] }), 'working')).toBe('running')
    expect(chipOf(ask({ dispatches: [impact, { at: 4, session: 'two' }] }), 'done')).toBe('check')
    expect(chipOf(ask({ dispatches: [impact], more: [{ at: 4 }] }), 'idle')).toBe('check')
    expect(chipOf(ask({ dispatches: [{ ...impact, judgedAt: 4 }] }), 'idle')).toBe('check')
    expect(chipOf(ask({ dispatches: [{ ...d, outcome: 'done', evidence: 'abc1234' }] }), 'idle')).toBe('check')
  })
  it('keeps contradictory closures quiet, honours explicit closure and accepts an actual recovery', () => {
    const a = ask({ status: 'done', dispatches: [d], closedBy: 'weevboss' })
    expect(chipOf(a)).toBe('closed')
    expect(chipOf({ ...a, closedBy: 'user' })).toBe('done')
    expect(chipOf({ ...a, dispatches: [d, { session: 'two', at: 4, outcome: 'done', evidence: 'abc1234' }] })).toBe('done')
    expect(chipOf({ ...a, status: 'dispatched', dispatches: [{ ...d, outcome: 'done', delivery: 'diagnosis' }] })).toBe('answered')
  })
  it('keeps one quota interruption from blocking every request that used its session', () => {
    const rows = Array.from({ length: 24 }, (_, i) => ask({ dispatches: sent('one', i * 5 * MIN) }))
    const state = stateIn(rows, [{ id: 'one', status: 'interrupted' }])
    expect(rows.filter(a => state(a) === 'interrupted')).toHaveLength(1)
    expect(rows.every(a => chipOf(a, state(a)) === 'check')).toBe(true)
  })
})

it('associates a live decision with its newest assignment even across a resumed session id', () => {
  const prior = ask({ dispatches: sent('old', NOW - 1000) })
  const current = ask({ dispatches: sent('new', NOW) })
  const state = stateIn([prior, current], [{ id: 'new', status: 'needs_user', openQuestions: [{ text: 'Which colour?' }] }], id => id === 'old' ? 'new' : id)
  expect(state(prior)).toBe('idle')
  expect(chipOf(current, state(current))).toBe('needs')
})
