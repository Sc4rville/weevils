// The older part of a thread, one page at a time: what the app loads as the person scrolls back (weevboss's thread, a
// session's). Asked 2026-12-07 (« pk ça s'arrête à 10 messages ») : the app only had the recent window (weevboss's last
// 40 messages, a session's last 400 lines) and could not go further back. What the models read is untouched: this is
// only what the person sees.
import type { Message } from '../shared/api.ts'

/** How many read messages (never tool steps) one page brings. */
export const OLDER_SAID = 40

/** Where the app's thread starts: its oldest message, by id, and its time when that id is not known here. */
export interface Before {
  id?: string
  at?: number
}

/** Reads `before` from a request's query (?before=<id>&at=<ms>). */
export function beforeOf(q: URLSearchParams): Before {
  const id = q.get('before')?.slice(0, 200) || undefined
  const at = Number(q.get('at'))
  return { ...(id ? { id } : {}), ...(Number.isFinite(at) && at > 0 ? { at } : {}) }
}

/** The page of `messages` (oldest first) just before `before`: up to `said` read messages and the steps between them.
 *  more: something older is left. A `before` found neither by id nor by time: nothing (never a page out of place). */
export function pageBefore(messages: readonly Message[], before: Before, said = OLDER_SAID): { messages: Message[]; more: boolean } {
  let end = before.id ? messages.findIndex((m) => m.id === before.id) : -1
  if (end < 0 && before.at !== undefined) {
    end = messages.findIndex((m) => m.at >= before.at!)
    if (end < 0) end = messages.length
  }
  if (end < 0) return { messages: [], more: false }
  let start = end
  let n = 0
  while (start > 0 && n < said) {
    start--
    if (messages[start].role !== 'event') n++
  }
  return { messages: messages.slice(start, end), more: messages.slice(0, start).some((m) => m.role !== 'event') }
}

/** weevboss's turns no longer followed (their files, read as the person scrolls back): `newest`, the last time one of
 *  them was written (none of their messages is newer); `read(end)`, at least `said` of their messages older than `end`
 *  when there are, and how many files are left unread. */
export interface BossArchive {
  newest: number
  read: (end: number) => { messages: Message[]; left: number }
}

/** The page of weevboss's thread before `before`: from what is followed now (`followed`, oldest first) and, as soon as
 *  the page reaches back to the time of the turns no longer followed, from those too. What is followed is no whole
 *  thread back there (weevils' own setup words, the devil's, stops, all older than the followed turns): enough of them
 *  to fill a page skipped every turn of those days, the page jumping from 13 Dec to 7 Dec, then to 26 Nov (2026-12-17,
 *  « the history doesn't go farther back than yesterday »). */
export function bossPage(followed: readonly Message[], before: Before, archive: BossArchive | null, said = OLDER_SAID): { messages: Message[]; more: boolean } {
  const page = pageBefore(followed, before, said)
  if (!archive) return page
  const short = page.messages.filter((m) => m.role !== 'event').length < said || !page.more
  // Every archived message is at most `newest`: a page that starts after it has none of them in its span.
  const reaches = !page.messages.length || page.messages[0].at <= archive.newest
  if (!short && !reaches) return page
  const end = (before.id ? followed.find((m) => m.id === before.id)?.at : undefined) ?? before.at ?? Date.now()
  const { messages: older, left } = archive.read(end)
  if (!older.length) return page
  const ids = new Set(followed.map((m) => m.id))
  const merged = [...older.filter((m) => !ids.has(m.id)), ...followed].sort((a, b) => a.at - b.at)
  const whole = pageBefore(merged, before, said)
  return { ...whole, more: whole.more || left > 0 }
}
