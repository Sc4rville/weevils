import { describe, expect, it } from 'vitest'
import type { Optimizer } from '../../shared/api.ts'
import M from '../../src/i18n/auto-overview.ts'
import { autoOrder, clockOf, dayAt, nextText, whenText } from './auto-state.ts'

const t = M.en
const HOUR = 3_600_000
const DAY = 24 * HOUR
// Monday 7 December 2026, 06:41 local time.
const NOW = new Date(2026, 11, 7, 6, 41).getTime()
const opt = (o: Partial<Optimizer>): Optimizer => ({ id: 'a', title: 'Support autopilot', why: '', repo: null, kind: 'other', heavy: false, state: 'queued', createdAt: NOW - HOUR, ...o }) as Optimizer
const dur = (ms: number) => `${Math.round(ms / 60_000)} min`

describe('an automation in plain words', () => {
  it('says when it runs as a person would, never a window of minutes', () => {
    expect(whenText(opt({ every: DAY, window: { from: 480, to: 540 } }), NOW, t, 'en')).toBe('Every day at 8:00')
    expect(whenText(opt({ window: { from: 480, to: 540 } }), NOW, t, 'en')).toBe('Every day at 8:00')
    expect(whenText(opt({ every: DAY, window: { from: 480, to: 540 } }), NOW, M.fr, 'fr')).toBe('Tous les jours à 8 h')
    expect(whenText(opt({ every: 6 * HOUR, window: { from: 22 * 60, to: 6 * 60 } }), NOW, t, 'en')).toBe('Every 6 hours, between 22:00 and 6:00')
    expect(whenText(opt({ every: 7 * DAY, window: { from: 570, to: 630 } }), NOW, t, 'en')).toBe('Every week at 9:30')
    expect(whenText(opt({ onSleep: true }), NOW, t, 'en')).toBe('Each night, when you go to sleep')
    expect(whenText(opt({ onSleep: true, every: DAY, window: { from: 480, to: 540 } }), NOW, t, 'en')).toBe('Each night when you go to sleep, otherwise every day at 8:00')
  })

  it('gives the next run as a real time, and never a machine word', () => {
    const tomorrow8 = new Date(2026, 11, 8, 8, 0).getTime()
    expect(nextText(opt({ startAt: tomorrow8, waiting: 'time' }), 'on', NOW, t, 'en', dur)).toBe('Tomorrow at 8:00')
    // Asked to run now (the session that built it did): it waits for the computer, and says so plainly.
    expect(nextText(opt({ runRequested: true, waiting: 'load' }), 'on', NOW, t, 'en', dur)).toBe('As soon as the computer is free: a run was asked for now')
    for (const waiting of ['load', 'ram', 'busy', 'queue'] as const) {
      const said = nextText(opt({ waiting }), 'on', NOW, t, 'en', dur)
      expect(said).not.toMatch(/machine|busy|load|priority|heavy|notBefore/i)
    }
    expect(nextText(opt({ paused: true, waiting: 'paused' }), 'paused', NOW, t, 'en', dur)).toBe('None while it’s paused')
    expect(nextText(opt({ state: 'running', startedAt: NOW - 12 * 60_000 }), 'on', NOW, t, 'en', dur)).toBe('Running now, for 12 min')
  })

  it('reads days the way people say them', () => {
    expect(dayAt(new Date(2026, 11, 7, 14, 30).getTime(), NOW, t, 'en')).toBe('Today at 14:30')
    expect(dayAt(new Date(2026, 11, 9, 8, 0).getTime(), NOW, t, 'en')).toBe('Wednesday at 8:00')
    expect(clockOf(8 * 60 + 5, 'fr')).toBe('8 h 05')
  })

  it('lists what works first, then the newest made or changed: a new one is never at the bottom', () => {
    const old = opt({ id: 'old', createdAt: NOW - 30 * DAY })
    const fresh = opt({ id: 'fresh', createdAt: NOW - HOUR })
    const edited = opt({ id: 'edited', createdAt: NOW - 20 * DAY, changed: { at: NOW - 60_000, fields: ['window'] } })
    const hourly = opt({ id: 'hourly', createdAt: NOW - 40 * DAY, endedAt: NOW - 1000, runs: [{ at: NOW - 1000, startedAt: NOW - 5000, ok: true }] })
    const running = opt({ id: 'running', state: 'running', createdAt: NOW - 50 * DAY })
    const over = opt({ id: 'over', state: 'done', createdAt: NOW })
    expect([old, fresh, over, hourly, edited, running].sort(autoOrder).map((o) => o.id)).toEqual(['running', 'edited', 'fresh', 'old', 'hourly', 'over'])
  })
})
