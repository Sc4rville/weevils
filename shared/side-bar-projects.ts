// Which repos' projects the side bar shows (weevils next's side bar and the classic app's bands), 2026-12-23:
// - pinned (by the person, and not switched off): always, with its pin;
// - not pinned: only while one of the person's conversations in it works (or waits on them in a live dialog), and for
//   15 minutes after the last one finished; then it is in Your factory only. A cut-off, resting or old conversation
//   does not keep it there. Shown because it works, it never looks pinned and is never pinned by that.
// weevils' own project is always there (src/ui/recursive-identity.ts selfProject, checked by each side bar).
import type { Project, Snapshot } from './api.ts'
import { automationRun } from './loose.ts'

/** How long an unpinned project stays in the side bar after its last conversation finished. */
export const PROJECT_GRACE = 15 * 60_000

/** Pinned by the person: one of its repos (or itself) in the pins, and not switched off. */
export const pinnedProject = (snap: Pick<Snapshot, 'pinnedRepos' | 'hiddenProjects'>, p: Pick<Project, 'id' | 'repos'>): boolean =>
  !snap.hiddenProjects?.includes(p.id) && (p.repos.some((r) => snap.pinnedRepos.includes(r)) || snap.pinnedRepos.includes(p.id))

/** One of the person's conversations in it works, waits on them in a live dialog, or finished under 15 minutes ago.
 *  An automation's run shows under Autonomous instead. */
export function projectBusy(snap: Pick<Snapshot, 'sessions' | 'optimizers'>, projectId: string, now: number): boolean {
  const run = automationRun(snap.optimizers)
  return snap.sessions.some((s) => {
    if (s.archived || s.projectId !== projectId || s.status === 'interrupted' || run(s)) return false
    if (s.status === 'working' || (s.status === 'needs_user' && s.live)) return true
    return now - s.lastActivityAt < PROJECT_GRACE
  })
}

/** In the side bar now (weevils' own project aside, always there). */
export const projectInSideBar = (snap: Pick<Snapshot, 'sessions' | 'optimizers' | 'pinnedRepos' | 'hiddenProjects'>, p: Pick<Project, 'id' | 'repos'>, now: number): boolean =>
  pinnedProject(snap, p) || projectBusy(snap, p.id, now)
