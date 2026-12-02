// The person's own clock. weevils often runs on a server set to UTC while its user lives somewhere else: every time it
// writes for them or for weevboss (the « right now » line of a turn, the thread, the ledger, the trace, For you,
// notifications) is read on their clock, and every « today » ends at their midnight, never the machine's.
//
// Their zone: a choice in Settings when they made one, else the zone of the app they last opened (the browser's own,
// sent at each visit, so it follows them when they travel), else the machine's until an app has told one. Kept in
// prefs.json next to the language (server/i18n.ts); `tz` there is the zone in effect, which weevils-cli reads to print
// its times on the same clock.

import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR } from './config.ts'
import { offset, parseLocal, parts, serverTz, validTz } from './auto-time.ts'

const PREFS_FILE = path.join(DATA_DIR, 'prefs.json')

interface Stored {
  /** The zone the person's app last reported (the browser's). */
  tzDevice?: string
  /** The zone picked in Settings: wins over the device's. */
  tzChoice?: string
}

function readPrefs(): Record<string, unknown> {
  try {
    const p = JSON.parse(fs.readFileSync(PREFS_FILE, 'utf8')) as unknown
    return p && typeof p === 'object' ? (p as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** The zone the app already gave the Claude–Codex relay (server/relay.ts, relay.json): the person's until their app
 *  tells this file its own, so weevboss is on their clock from the first start after an update, not on UTC. */
function relayTz(): string | undefined {
  try {
    return validTz((JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'relay.json'), 'utf8')) as { tz?: unknown }).tz) ?? undefined
  } catch {
    return undefined
  }
}

let stored: Stored = (() => {
  const p = readPrefs()
  return { tzDevice: validTz(p.tzDevice) ?? relayTz(), tzChoice: validTz(p.tzChoice) ?? undefined }
})()

/** The machine's zone (what a VPS says: often UTC). */
export const machineTz = (): string => validTz(serverTz()) ?? 'UTC'

/** The person's zone: their choice, else their app's, else the machine's. */
export const userTz = (): string => stored.tzChoice ?? stored.tzDevice ?? machineTz()

/** The same, with a zone an older path was told (the relay's, from the app) before the machine's. */
export const userTzOr = (told?: string): string => stored.tzChoice ?? stored.tzDevice ?? validTz(told) ?? machineTz()

/** What Settings shows: the zone in effect, whether it was picked, the app's own and the machine's. */
export function tzState(): { tz: string; chosen: boolean; device?: string; machine: string } {
  return { tz: userTz(), chosen: !!stored.tzChoice, ...(stored.tzDevice ? { device: stored.tzDevice } : {}), machine: machineTz() }
}

function write(next: Stored) {
  try {
    const p = readPrefs()
    for (const k of ['tzDevice', 'tzChoice', 'tz'] as const) delete p[k]
    fs.mkdirSync(DATA_DIR, { recursive: true })
    fs.writeFileSync(PREFS_FILE, JSON.stringify({ ...p, ...(next.tzDevice ? { tzDevice: next.tzDevice } : {}), ...(next.tzChoice ? { tzChoice: next.tzChoice } : {}), ...(next.tzDevice || next.tzChoice ? { tz: next.tzChoice ?? next.tzDevice } : {}) }))
  } catch {
    /* kept in memory */
  }
}
// Taken from the relay: written down at once, for weevils-cli.
if (stored.tzDevice && !validTz(readPrefs().tzDevice)) write(stored)

function save(next: Stored): boolean {
  const before = userTz()
  const same = next.tzDevice === stored.tzDevice && next.tzChoice === stored.tzChoice
  stored = next
  if (!same) write(next)
  return userTz() !== before
}

/** An app said where it is (Intl's zone, at each visit). Returns true when the zone in effect changed. */
export function noteDeviceTz(tz: unknown): boolean {
  const z = validTz(tz)
  return z ? save({ ...stored, tzDevice: z }) : false
}

/** A zone picked in Settings; null goes back to the app's own. Returns true when the zone in effect changed. */
export function chooseTz(tz: unknown): boolean {
  if (tz === null) return save({ ...stored, tzChoice: undefined })
  const z = validTz(tz)
  return z ? save({ ...stored, tzChoice: z }) : false
}

// ---------------------------------------------------------------- reading a moment on the person's clock

const pad = (n: number) => String(n).padStart(2, '0')
const UTC_NAMES = new Set(['UTC', 'Etc/UTC', 'Etc/UCT', 'Etc/GMT', 'GMT', 'Etc/Universal', 'Etc/Zulu', 'Universal', 'Zulu', 'UCT'])

/** « UTC+1 », « UTC-5 », « UTC+5:30 », « UTC » at that moment (summer time included). */
export function utcOffset(at: number, tz = userTz()): string {
  const min = Math.round(offset(at, tz) / 60_000)
  if (!min) return 'UTC'
  const a = Math.abs(min)
  return `UTC${min < 0 ? '-' : '+'}${Math.floor(a / 60)}${a % 60 ? `:${pad(a % 60)}` : ''}`
}

/** The zone as people say it: « Paris time », « New York time », « UTC ». */
export function zoneName(tz = userTz()): string {
  if (UTC_NAMES.has(tz)) return 'UTC' // i18n-ignore: model context, never shown
  const city = tz.split('/').pop()?.replace(/_/g, ' ') ?? tz
  return /^(GMT|Etc)/.test(tz) || /^[A-Z]{2,5}\d*([A-Z]{2,4})?$/.test(city) ? city : `${city} time` // i18n-ignore: model context, never shown
}

/** « 18:56 » on the person's clock. */
export function clock(at: number, tz = userTz()): string {
  const p = parts(at, tz)
  return `${pad(p.h)}:${pad(p.mi)}`
}

/** « 12-02 18:56 » (month-day): the stamp of a line in weevboss's thread, ledger and trace. */
export function stamp(at: number, tz = userTz()): string {
  const p = parts(at, tz)
  return `${pad(p.mo)}-${pad(p.d)} ${pad(p.h)}:${pad(p.mi)}`
}

/** « 2026-12-02 »: the person's calendar day, cut at their midnight. */
export function dayKey(at: number, tz = userTz()): string {
  const p = parts(at, tz)
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}`
}

/** The person's midnight that starts the day of `at`. */
export function dayStart(at: number, tz = userTz()): number {
  return parseLocal(`${dayKey(at, tz)} 00:00`, tz) ?? at - (at % 86_400_000)
}

/** « 18:56 » today, « yesterday 18:56 », else « 12-01 18:56 »: a past moment, its day cut at the person's midnight. */
export function sinceWhen(at: number, now: number, tz = userTz()): string {
  const day = dayKey(at, tz)
  if (day === dayKey(now, tz)) return clock(at, tz)
  if (day === dayKey(dayStart(now, tz) - 1, tz)) return `yesterday ${clock(at, tz)}` // i18n-ignore: model context, never shown
  return stamp(at, tz)
}

/** The hour of the day on the person's clock (0-23): morning, evening, night. */
export const hourOf = (at: number, tz = userTz()): number => parts(at, tz).h

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/**
 * The « right now » of a weevboss turn: « Wednesday 2 December 2026, 18:56 Paris time (Europe/Paris, UTC+1) ». The
 * person's local time first, named, never a bare UTC clock: weevboss quotes it and judges « late », « this morning »,
 * « last night » from it.
 */
export function clockLine(now: number, tz = userTz()): string {
  const p = parts(now, tz)
  const off = utcOffset(now, tz)
  const name = zoneName(tz)
  const where = UTC_NAMES.has(tz) ? '' : ` (${tz === name ? off : `${tz}, ${off}`})`
  return `${DAYS[p.wd]} ${p.d} ${MONTHS[p.mo - 1]} ${p.y}, ${pad(p.h)}:${pad(p.mi)} ${name}${where}` // i18n-ignore: model context, never shown
}
