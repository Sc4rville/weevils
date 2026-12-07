// An automation's on/off state in weevils next, the same in its page and in the side bar's autonomous band: on
// (it runs at its times), paused (by the person), stopped (a recurring one that ended after failed runs in a row,
// server/optimizers.ts finish()), or over (a one-off that ran). A switch just flipped and a delete just confirmed show
// at once, in both places, until the server's snapshot says the same (then forgotten), like Your factory's switches.
import { useEffect, useState } from 'react'
import type { Optimizer, Snapshot } from '../../shared/api.ts'
import { clip } from '../../shared/asks.ts'

export type AutoOnOff = 'on' | 'paused' | 'stopped' | 'over'

/** Whether it has times of its own: every N, a daily window, or « when I sleep ». */
export const recurring = (o: Pick<Optimizer, 'every' | 'window' | 'onSleep'>): boolean => !!(o.every || o.window || o.onSleep)

/** Its state as the server last said it. */
export function onOffOf(o: Pick<Optimizer, 'state' | 'paused' | 'waiting' | 'every' | 'window' | 'onSleep'>): AutoOnOff {
  if (o.state === 'queued' || o.state === 'running') return o.paused || o.waiting === 'paused' ? 'paused' : 'on'
  if (o.state === 'failed' && recurring(o)) return 'stopped'
  return 'over'
}

/** Whether the switch can act on it: anything that has a next run, or a recurring one that stopped. */
export const switchable = (s: AutoOnOff): boolean => s !== 'over'

// ---------------------------------------------------------------- what was just done, shown at once

const flipped = new Map<string, boolean>()
const gone = new Set<string>()
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

/** The switch flipped: on (true) or off (false), shown at once; null forgets it (the server refused). */
export function flipAuto(id: string, on: boolean | null) {
  if (on === null) flipped.delete(id)
  else flipped.set(id, on)
  emit()
}
/** Deleted: out of the side bar at once; null brings it back (the server refused). */
export function dropAuto(id: string, dropped: boolean) {
  if (dropped) gone.add(id)
  else gone.delete(id)
  emit()
}

/** Its state now: a switch just flipped, else the server's. */
export function onOffNow(o: Optimizer): AutoOnOff {
  const f = flipped.get(o.id)
  const s = onOffOf(o)
  if (f === undefined || !switchable(s)) return s
  return f ? 'on' : s === 'stopped' ? 'stopped' : 'paused'
}
export const droppedNow = (id: string): boolean => gone.has(id)

/** Re-renders on a flip, and forgets each flip once the snapshot agrees with it. */
export function useAutoFlips(snap: Pick<Snapshot, 'optimizers'>) {
  const [, tick] = useState(0)
  useEffect(() => {
    const f = () => tick((n) => n + 1)
    subs.add(f)
    return () => void subs.delete(f)
  }, [])
  useEffect(() => {
    let changed = false
    const list = snap.optimizers ?? []
    for (const [id, on] of flipped) {
      const o = list.find((x) => x.id === id)
      if (!o || (onOffOf(o) === 'on') === on) { flipped.delete(id); changed = true }
    }
    for (const id of gone) {
      const o = list.find((x) => x.id === id)
      if (!o || o.state === 'refused') { gone.delete(id); changed = true }
    }
    if (changed) emit()
  }, [snap])
}

// ---------------------------------------------------------------- what it does, in one sentence

/** « This automation may, on its own, … »: how its standing authorization opens, not what it does. */
const AUTHORIZED = /^(?:this automation may,? on its own,?|on its own,? this automation may|cette automatisation peut,? d['’]elle-même,?|d['’]elle-même,? cette automatisation peut)\s*/i // i18n-ignore: words read in a stored scope, never shown

/** What it does, one plain sentence: why it was set up, else its scope without its legal opening. */
export function doesLine(o: Pick<Optimizer, 'why' | 'scope'>): string {
  const why = o.why?.trim()
  const scope = o.scope?.trim().replace(AUTHORIZED, '')
  const text = why || (scope ? scope.charAt(0).toLocaleUpperCase() + scope.slice(1) : '')
  return clip(text.replace(/\s+/g, ' '), 220)
}

// ---------------------------------------------------------------- the side bar's order

/** When it was last made or changed: created, accepted, rewritten (its talk, its schedule, its scope). A run is not a
 *  change (a built-in that runs every hour would sit on top). The side bar lists the latest first, so a new or just
 *  changed automation is at the top, never buried at the bottom. */
export function autoTouched(o: Pick<Optimizer, 'createdAt' | 'acceptedAt' | 'changed'>): number {
  return Math.max(o.createdAt ?? 0, o.acceptedAt ?? 0, o.changed?.at ?? 0)
}

/** Running first (what works first), then the latest moved; the ones that are over at the end. */
export function autoOrder(a: Optimizer, b: Optimizer): number {
  const rank = (o: Optimizer) => (o.state === 'running' ? 0 : o.state === 'queued' || o.state === 'proposed' ? 1 : 2)
  return rank(a) - rank(b) || autoTouched(b) - autoTouched(a)
}

// ---------------------------------------------------------------- when it runs, in plain words

type Words = typeof import('../../src/i18n/auto-overview.ts').default.en
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

/** A time of day in minutes after midnight: « 8:00 », « 14:30 » (en); « 8 h », « 14 h 30 » (fr). */
export function clockOf(minutes: number, lang: 'en' | 'fr'): string {
  const h = Math.floor(minutes / 60) % 24
  const m = minutes % 60
  if (lang === 'fr') return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`
  return `${h}:${String(m).padStart(2, '0')}`
}
const minutesOf = (ts: number) => { const d = new Date(ts); return d.getHours() * 60 + d.getMinutes() }

/** A moment to come, as a person says it: « Today at 8:00 », « Tomorrow at 8:00 », « Tuesday at 8:00 », « Tue 15 Dec at 8:00 ». */
export function dayAt(ts: number, now: number, t: Words, lang: 'en' | 'fr'): string {
  const time = clockOf(minutesOf(ts), lang)
  const day = (x: number) => new Date(x).toDateString()
  if (day(ts) === day(now)) return t.today(time)
  if (day(ts) === day(now + DAY)) return t.tomorrow(time)
  const loc = lang === 'fr' ? 'fr-FR' : 'en-GB'
  const name = ts - now < 6 * DAY
    ? new Intl.DateTimeFormat(loc, { weekday: 'long' }).format(ts)
    : new Intl.DateTimeFormat(loc, { weekday: 'short', day: 'numeric', month: 'short' }).format(ts)
  return t.dayAt(name.charAt(0).toLocaleUpperCase() + name.slice(1), time)
}

/** When it runs: « Every day at 8:00 », « Every 6 hours, between 22:00 and 6:00 », « Each night, when you go to sleep ». */
export function whenText(o: Pick<Optimizer, 'every' | 'window' | 'onSleep' | 'notBefore'>, now: number, t: Words, lang: 'en' | 'fr'): string {
  const w = o.window
  const anchor = w ? clockOf(w.from, lang) : o.notBefore ? clockOf(minutesOf(o.notBefore), lang) : ''
  const times = (): string => {
    const every = o.every
    if (every && every % DAY === 0) {
      const n = every / DAY
      return n === 1 ? (anchor ? t.daily(anchor) : t.dailyAny) : n === 7 ? t.weekly(anchor) : t.everyDays(n, anchor)
    }
    if (every) {
      const head = every % HOUR === 0 ? t.everyHours(every / HOUR) : t.everyMinutes(Math.round(every / MIN))
      return w ? t.between(head, clockOf(w.from, lang), clockOf(w.to, lang)) : head
    }
    if (w) return t.daily(clockOf(w.from, lang))
    if (o.notBefore) return t.once(dayAt(o.notBefore, now, t, lang).replace(/^./, (c) => c.toLocaleLowerCase()))
    return t.whenFree
  }
  if (o.onSleep) return o.every || w ? t.sleepOr(times()) : t.sleep
  return times()
}

/** Its next run, as a real time when there is one; else what it waits for, in plain words (never a machine word). */
export function nextText(
  o: Pick<Optimizer, 'state' | 'paused' | 'waiting' | 'every' | 'window' | 'onSleep' | 'startAt' | 'retryAt' | 'runRequested' | 'startedAt'>,
  state: AutoOnOff,
  now: number,
  t: Words,
  lang: 'en' | 'fr',
  dur: (ms: number) => string,
): string {
  if (o.state === 'running') return t.running(dur(now - (o.startedAt ?? now)))
  if (state === 'paused') return t.nextPaused
  if (state === 'stopped') return t.nextStopped
  if (state === 'over') return t.nextOver
  if (o.runRequested) return t.asked
  if (o.waiting === 'sleep') return t.tonight
  if (o.retryAt && o.retryAt > now && (!o.startAt || o.retryAt >= o.startAt)) return t.retry(dayAt(o.retryAt, now, t, lang).replace(/^./, (c) => c.toLocaleLowerCase()))
  if (o.startAt && o.startAt > now) return dayAt(o.startAt, now, t, lang)
  if (o.waiting === 'busy') return t.dueSessions
  if (o.waiting === 'load' || o.waiting === 'ram') return t.dueFree
  if (o.waiting === 'queue') return t.dueQueue
  return t.dueSoon
}
