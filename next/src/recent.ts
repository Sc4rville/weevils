// The conversation you opened last, for the band at the top of weevboss's screen (main.tsx RecentStrip): the mirror of
// weevboss's strip over a session. Kept on this device from what you really opened (a session pushed in from the side
// bar, weevboss's thread, For you or a page), never guessed: weevboss itself and side talks are never sessions here.
import type { Session, Snapshot } from '../../shared/api.ts'

const KEY = 'weevils-next-recent'
/** A few, newest first: when the last one is deleted or archived, the one opened before it takes its place. */
const KEEP = 6

export function recentIds(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch { return [] }
}

/** A conversation was just opened: it goes first. */
export function noteOpened(id: string): void {
  const ids = recentIds()
  if (ids[0] === id) return
  try { localStorage.setItem(KEY, JSON.stringify([id, ...ids.filter((x) => x !== id)].slice(0, KEEP))) } catch { /* no storage */ }
}

/** The one the band shows: the newest still in the snapshot and not archived; none when nothing was opened yet. */
export function lastOpened(snap: Pick<Snapshot, 'sessions'>, ids: readonly string[] = recentIds()): Session | undefined {
  for (const id of ids) {
    const s = snap.sessions.find((x) => x.id === id)
    if (s && !s.archived) return s
  }
  return undefined
}

/** The other conversations under the strip (2026-12-17, the owner: « un plus … un truc qui se déroule avec toutes les
 *  autres sessions »): what works first, then what you opened last, then the rest by its last move. Every one of
 *  them (2026-12-18: « toutes les sections pour que tu puisses scroller à l'infini »): the strip draws them in pages. */
export function recentRest(snap: Pick<Snapshot, 'sessions'>, but: string, ids: readonly string[] = recentIds()): Session[] {
  const rank = (x: Session) => { const i = ids.indexOf(x.id); return i < 0 ? ids.length : i }
  const works = (x: Session) => x.status === 'working' || !!x.turnWorking
  return snap.sessions
    .filter((x) => x.id !== but && !x.archived)
    .sort((a, b) => Number(works(b)) - Number(works(a)) || rank(a) - rank(b) || (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0))
}
