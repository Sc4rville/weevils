// Unread, as in a mailbox (D-47, r1319): a session that wrote since this device last opened it is unread, and its side
// bar row is bold until it is opened. The opening itself is noted by the session's page (src/ui/pages.tsx markSeen),
// on this device only, in the same store as the classic app (src/ui/seen.ts).
//
// The first time this device follows it, everything already there counts as read, opened here before or not: no
// burst of bold rows. From then on a session never opened here is unread once it has written after that first time,
// so what finished while the app was closed still reads as news when it opens again.
import type { Session } from '../../shared/api.ts'
import { seeAll, seenAt } from '../../src/ui/seen.ts'

const SINCE = 'weevils-seen-since'

let since: number | null = null
try {
  const kept = Number(localStorage.getItem(SINCE))
  since = kept > 0 ? kept : null
} catch {
  /* no storage: nothing is ever unread */
}

/** On each snapshot: the first one ever on this device makes everything in it read, and starts the count. */
export function followUnread(sessions: Session[], now: number): void {
  if (since != null) return
  seeAll(sessions)
  since = now
  try {
    localStorage.setItem(SINCE, String(now))
  } catch {
    /* kept for this visit only */
  }
}

/** It wrote since this device last opened it. Never while it works (its bold says that already), never a session
 *  with nothing said yet. */
export const isUnread = (s: Pick<Session, 'id' | 'status' | 'messageCount' | 'lastMessage' | 'lastActivityAt'>): boolean =>
  since != null && s.status !== 'working' && s.messageCount > 0 && !!s.lastMessage && s.lastActivityAt > (seenAt(s.id) ?? since)

/** Tests only: start again as a device that never followed it. */
export function resetUnreadForTests(at: number | null = null): void {
  since = at
}
