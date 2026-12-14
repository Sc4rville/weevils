// What the service worker (public/sw.js) needs from each snapshot: the sessions' states, to clear the notifications they
// answer. Sent when it changes only: once per snapshot, about once a second on a busy weevils from every open window,
// each one made the worker ask every page its build over a new channel.
import type { Snapshot } from '../shared/api.ts'

let last = ''
let lastWorker: ServiceWorker | null = null

export function notificationState(snap: Snapshot) {
  return {
    type: 'notification-state' as const,
    sessions: snap.sessions.map((s) => ({ id: s.id, status: s.status, archived: s.archived })),
    relayNeedsApproval: snap.relay?.plans?.some((p) => !p.resolved && (p.state === 'ready' || p.state === 'failed')) ?? false,
  }
}

/** Tells the worker this page's notification state, when it changed (or the worker did). */
export function tellWorker(snap: Snapshot): boolean {
  const sw = typeof navigator === 'undefined' ? null : (navigator.serviceWorker?.controller ?? null)
  if (!sw) return false
  const state = notificationState(snap)
  const key = JSON.stringify(state)
  if (key === last && sw === lastWorker) return false
  last = key
  lastWorker = sw
  sw.postMessage(state)
  return true
}
