// The conversations started with no GitHub repo (the reserved « divers » project id, server/projects.ts MISC): when
// they show in the side bar (weevils next main.tsx LooseRows, the classic app's band of them). 2026-11-30: no
// drawer of their own that piles up. One shows only while it works (or has messages waiting, or waits on the person);
// once over it stays a short while, then it is only in Sessions, the one place to look them up.

import type { Optimizer, Session } from './api.ts'

/** How long a finished one stays in the side bar after its last activity. */
export const LOOSE_GRACE = 15 * 60_000
/** How long one that is over but still waits on the person (a question at the end, a cut-off run) stays: it is not
 *  quite finished, so a little longer, never for good. */
export const LOOSE_WAITING = 6 * 3600_000

/** A test run (a temporary folder) or an automation's run: never the person's own conversation. */
const THROWAWAY = /^(\/tmp|\/var\/tmp|\/private\/tmp|\/var\/folders|\/private\/var\/folders)(\/|$)/

/** An automation's own work folder with no repo: `.auto/.<automation id>` (next/src/side-rows.ts WORK_DIR). */
const AUTO_DIR = /\/\.auto\/\.[^/]+\/?$/

/** Whether a session is an automation's run: its automation's row (Autonomous) shows it, never these rows. A run the
 *  person took over by writing into it is theirs from then on. */
export function automationRun(optimizers: Optimizer[] | undefined): (s: Session) => boolean {
  const theirs = new Set<string>()
  const runs = new Set<string>()
  for (const o of optimizers ?? []) {
    for (const id of o.handedOver ?? []) theirs.add(id)
    if (o.sessionId) runs.add(o.sessionId)
    for (const r of o.runs ?? []) if (r.sessionId) (r.handedOver ? theirs : runs).add(r.sessionId)
  }
  return (s) => !theirs.has(s.id) && (runs.has(s.id) || AUTO_DIR.test(s.cwd ?? ''))
}

/** Whether a conversation started with no repo is in the side bar now (automation runs aside: automationRun). current: the one open on screen, kept while it
 *  is (a row never vanishes under the person's eyes). */
export function looseInSideBar(s: Session, now: number, current?: string | null): boolean {
  if (s.archived || THROWAWAY.test(s.cwd ?? '') || s.origin === 'automation-run') return false
  // A new conversation already has a star before its first answer. Only resting rows need history.
  if (s.status === 'working') return !s.offline
  if ((s.startup || s.status === 'needs_user') && s.live && !s.offline) return true
  if (s.messageCount < 2) return false
  // Queued or blocked on a dialog only the person can answer (a permission, a choice).
  if (s.queued > 0) return true
  if (s.id === current) return true
  const age = now - s.lastActivityAt
  // Over, but its turn left the person a question weevboss found open, or it was cut off.
  if (s.status === 'needs_user' || s.status === 'interrupted' || s.openQuestions?.length) return age < LOOSE_WAITING
  // Just over: a short while, for one driven from the app. One started in a terminal (or a headless run) is watched
  // where it was started: here only while it works.
  return s.origin !== 'terminal' && s.origin !== 'headless' && age < LOOSE_GRACE
}
