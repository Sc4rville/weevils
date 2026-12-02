// The person's time zone. The server often runs in UTC while they live elsewhere: weevboss's « right now », the lines
// weevils writes for them and every « today » read their zone (server/user-time.ts). This device tells its own once per
// visit, so it follows them when they travel; Settings may pick another (src/ui/prefs.tsx TimeZoneLine).

import { useSyncExternalStore } from 'react'
import { api } from './api'
import { automatedBrowser } from './automated'

export interface TzState {
  /** The zone in effect. */
  tz: string
  /** Picked in Settings (else the device's). */
  chosen: boolean
  /** The zone the person's app last told. */
  device?: string
  /** The machine's own. */
  machine: string
}

/** This browser's zone (« Europe/Paris »), '' when it gives none. */
export function deviceTz(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  } catch {
    return ''
  }
}

/** « Paris », « New York », « Buenos Aires »: a zone as people name it. */
export const cityOf = (tz: string) => (tz.split('/').pop() ?? tz).replace(/_/g, ' ')

let state: TzState | null = null
const listeners = new Set<() => void>()
const keep = (s: TzState) => {
  state = s
  for (const f of listeners) f()
}

let told = false
/** Once per visit, signed in: this device's zone. A test browser (it runs in the machine's zone) only reads it. */
export function reportTimeZone(): void {
  if (told) return
  told = true
  const tz = automatedBrowser() ? '' : deviceTz()
  // Never in the way of the app: a failure only means the next visit tells it.
  try {
    void (tz ? api.timeZone({ device: tz }) : api.timeZoneState()).then(keep, () => void (told = false))
  } catch {
    told = false
  }
}

/** A zone picked in Settings; null goes back to this device's. */
export const chooseTimeZone = (tz: string | null): Promise<void> => api.timeZone(tz === null ? { chosen: null, device: deviceTz() || undefined } : { chosen: tz }).then(keep)

export const useTimeZone = (): TzState | null =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => void listeners.delete(f)
    },
    () => state,
    () => null,
  )

/** Every zone the browser knows, grouped by region (« Europe » → Paris, Berlin…), for the native picker. */
export function zonesByRegion(): [string, string[]][] {
  let all: string[] = []
  try {
    all = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? []
  } catch {
    /* an old browser: the device's zone and UTC only */
  }
  const here = deviceTz()
  for (const z of [here, 'UTC']) if (z && !all.includes(z)) all = [...all, z]
  const groups = new Map<string, string[]>()
  for (const z of all) {
    const region = z.includes('/') ? z.split('/')[0] : 'UTC'
    groups.set(region, [...(groups.get(region) ?? []), z])
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b))
}
