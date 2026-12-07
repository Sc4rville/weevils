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
