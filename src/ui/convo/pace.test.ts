// The pace of a reply being revealed (pace.ts): steady, never far behind what arrived, never ahead of it.
import { expect, it } from 'vitest'
import { MAX_LAG_MS, MIN_CPS, MIN_LAG_MS, caughtUp, startPace, stepPace, wholeMs, type Pace } from './pace'

/** Runs frames of 16 ms from `from` for `ms`, the text being `length(t)` long at each. */
function run(p: Pace, from: number, ms: number, length: (t: number) => number, each?: (p: Pace, t: number) => void): Pace {
  for (let t = from; t <= from + ms; t += 16) {
    p = stepPace(p, length(t), t)
    each?.(p, t)
  }
  return p
}

it('a whole message is shown within its time, by its length, and three words do not blink in', () => {
  for (const n of [12, 80, 400, 2000, 9000]) {
    let p = startPace(0)
    let doneAt = -1
    p = run(p, 0, 3000, () => n, (q, t) => { if (doneAt < 0 && caughtUp(q, n)) doneAt = t })
    expect(doneAt, `${n} chars`).toBeGreaterThan(0)
    expect(doneAt, `${n} chars`).toBeLessThanOrEqual(wholeMs(n) + 32)
    expect(wholeMs(n)).toBeGreaterThanOrEqual(MIN_LAG_MS)
    expect(wholeMs(n)).toBeLessThanOrEqual(MAX_LAG_MS)
    // Not faster than its time either, unless the slowest pace already is (a very short text).
    if ((n / wholeMs(n)) * 1000 > MIN_CPS) expect(doneAt, `${n} chars`).toBeGreaterThanOrEqual(wholeMs(n) - 32)
  }
})

it('a stream of bursts is revealed without stopping between them, once its rhythm is known', () => {
  // Sixty characters every 300 ms, as a snapshot or a few deltas bring them.
  const length = (t: number) => 60 * (Math.floor(t / 300) + 1)
  let p = startPace(0)
  let stalled = 0
  let worst = 0
  let last = 0
  p = run(p, 0, 6000, length, (q, t) => {
    if (t < 1500) { last = q.shown; return } // the first bursts teach the rhythm
    if (q.shown === last) { stalled += 16; worst = Math.max(worst, stalled) } else stalled = 0
    last = q.shown
  })
  expect(worst).toBeLessThanOrEqual(96)
  // …and never far behind what arrived.
  expect(length(6000) - p.shown).toBeLessThan(90)
})

it('never shows more than exists, and follows a text replaced by a shorter one', () => {
  let p = startPace(0)
  p = run(p, 0, 2000, () => 500, (q) => expect(q.shown).toBeLessThanOrEqual(500))
  expect(p.shown).toBe(500)
  p = stepPace(p, 120, 2016)
  expect(p.shown).toBe(120)
  p = run(p, 2032, 1000, () => 300, (q) => expect(q.shown).toBeLessThanOrEqual(300))
  expect(p.shown).toBe(300)
})

it('a tab that slept does not burst on its return', () => {
  let p = startPace(0)
  p = stepPace(p, 4000, 0)
  p = stepPace(p, 4000, 16)
  const before = p.shown
  // Ten seconds without a frame.
  p = stepPace(p, 4000, 10_016)
  expect(p.shown - before).toBeLessThanOrEqual((p.cps * 250) / 1000 + 1)
})

it('a reply taking over from its draft starts where the draft was', () => {
  let p = startPace(100, 240)
  expect(p.shown).toBe(240)
  p = run(p, 100, 1600, () => 600)
  expect(p.shown).toBe(600)
})
