// When the person had weevboss's thread under their eyes, on this device (2026-12-07): what arrived then was read as it
// came; what arrived outside those spans piled up while they were away, and the thread folds it into one card
// (src/ui/thread-calm.ts). Present means the page is in view and the person did something there not long ago (a touch,
// a key, the page coming into view): a computer left on all night with the app open is not someone reading.
// Kept on this device (localStorage), a few weeks of spans, like what it has seen (seen.ts).
import { useEffect, useSyncExternalStore } from 'react'

export type Span = readonly [number, number]

const KEY = 'weevils-boss-presence'
/** Nothing done for this long while the page is in view: the person is away. */
export const IDLE_MS = 10 * 60_000
/** Two spans this close are one. */
const JOIN_MS = 2 * 60_000
const BEAT_MS = 20_000
const KEEP_MS = 21 * 86_400_000
const KEEP_N = 300

let spans: [number, number][] = []
let open = false
let lastSign = 0
let version = 0
let users = 0
let timer: ReturnType<typeof setInterval> | undefined
let wrote = 0
const listeners = new Set<() => void>()

try {
  const raw = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]')
  if (Array.isArray(raw)) spans = raw.filter((x): x is [number, number] => Array.isArray(x) && typeof x[0] === 'number' && typeof x[1] === 'number')
} catch {
  /* no storage */
}

const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden'
const present = (now: number) => visible() && now - lastSign < IDLE_MS

function save(now: number, force = false) {
  if (!force && now - wrote < 30_000) return
  wrote = now
  spans = spans.filter(([, b]) => now - b < KEEP_MS).slice(-KEEP_N)
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(spans))
  } catch {
    /* private mode: this page only */
  }
}

const changed = () => {
  version++
  for (const l of listeners) l()
}

/** Where the person stands now: a span opens, stretches to now, or closes (only opening and closing re-render). */
function beat(now = Date.now()) {
  if (!users) return
  if (present(now)) {
    const last = spans.at(-1)
    if (open && last) last[1] = now
    else if (last && now - last[1] < JOIN_MS) {
      last[1] = now
      open = true
      changed()
    } else {
      spans.push([now, now])
      open = true
      changed()
    }
    save(now)
  } else if (open) {
    open = false
    save(now, true)
    changed()
  }
}

const sign = () => {
  lastSign = Date.now()
  beat(lastSign)
}
const onVisibility = () => (visible() ? sign() : beat())

function start() {
  if (typeof window === 'undefined') return
  // The app opening in view, with the window in front, is the person opening it (a tab reloading behind is not).
  if (visible() && (typeof document.hasFocus !== 'function' || document.hasFocus())) lastSign = Date.now()
  for (const e of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'focus'] as const) window.addEventListener(e, sign, { passive: true, capture: true })
  document.addEventListener('visibilitychange', onVisibility)
  timer = setInterval(() => beat(), BEAT_MS)
  beat()
}

function stop() {
  if (typeof window === 'undefined') return
  for (const e of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'focus'] as const) window.removeEventListener(e, sign, { capture: true })
  document.removeEventListener('visibilitychange', onVisibility)
  clearInterval(timer)
  if (open) {
    open = false
    save(Date.now(), true)
  }
}

/** The spans of presence on weevboss's thread, the one under way reaching to now; recorded while a thread that asks
 *  for them is shown. Re-renders only when a span opens or closes. */
export function usePresence(on: boolean): readonly Span[] {
  useEffect(() => {
    if (!on) return
    if (users++ === 0) start()
    return () => {
      if (--users === 0) stop()
    }
  }, [on])
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => version,
    () => version,
  )
  return open && spans.length ? [...spans.slice(0, -1), [spans[spans.length - 1][0], Infinity] as const] : spans
}

/** Tests: a clean slate, and spans as given. */
export function setPresence(list: Span[], now?: { open?: boolean; sign?: number }) {
  spans = list.map(([a, b]) => [a, b])
  open = !!now?.open
  lastSign = now?.sign ?? 0
  changed()
}
