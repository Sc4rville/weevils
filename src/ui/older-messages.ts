// The older part of a thread, brought page by page from the server as you scroll back (server/older.ts): weevboss's
// thread (its last 40 messages come with the snapshot) and a session's (its last 400 lines). Only what is shown: what
// the models read is not touched.
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Message } from '../../shared/api.ts'
import { api } from '../api'

type Older = { key: string; extra: Message[]; more: boolean }

/** The most older messages held in front of a thread: what slid out of the server's window joins them all day long
 *  (a window left open for hours on a busy weevboss), the oldest leave first and come back as a page if scrolled to.
 *  Room for days read back (a busy day of weevboss's is a few hundred): a new message while reading a week ago no
 *  longer lets go of the very messages on screen. */
export const KEEP_OLDER = 1200
const capped = (extra: Message[]): Message[] => (extra.length > KEEP_OLDER ? extra.slice(-KEEP_OLDER) : extra)

/** Messages already older than `current`'s first, joined in front of it without twins, oldest first. */
export function joinOlder(extra: readonly Message[], current: readonly Message[]): Message[] {
  if (!extra.length) return current as Message[]
  const ids = new Set(current.map((m) => m.id))
  const first = current[0]?.at ?? Number.POSITIVE_INFINITY
  return [...extra.filter((m) => !ids.has(m.id) && m.at <= first), ...current]
}

/** What left the window the server sends (it slid on as new messages came) is kept in front, so nothing goes missing
 *  between the older pages and it; with no message in common (a long absence), the older pages start again. */
export function slidOut(extra: readonly Message[], was: readonly Message[], now: readonly Message[]): { extra: Message[]; reset: boolean } {
  if (!extra.length || !was.length || !now.length) return { extra: extra as Message[], reset: false }
  const ids = new Set(now.map((m) => m.id))
  if (!was.some((m) => ids.has(m.id))) return { extra: [], reset: true }
  const kept = new Set(extra.map((m) => m.id))
  const out = was.filter((m) => !ids.has(m.id) && !kept.has(m.id) && m.at <= now[0].at)
  return { extra: out.length ? capped([...extra, ...out].sort((a, b) => a.at - b.at)) : (extra as Message[]), reset: false }
}

/**
 * The thread `current` (what the server sends now) with the older pages in front, and `older`, which brings the next
 * one (undefined once the server has nothing older). id: the session, null for weevboss's thread.
 */
export function useOlderMessages(id: string | null, current: Message[] | null, enabled = true): { messages: Message[] | null; older?: () => Promise<void> } {
  const key = id ?? '__main'
  const [state, setState] = useState<Older>({ key, extra: [], more: true })
  const s = state.key === key ? state : { key, extra: [], more: true }
  const was = useRef<{ key: string; list: Message[] } | null>(null)
  useLayoutEffect(() => {
    const before = was.current
    was.current = current ? { key, list: current } : before
    if (!current || !before || before.key !== key) return
    setState((x) => {
      if (x.key !== key || !x.extra.length) return x
      const r = slidOut(x.extra, before.list, current)
      // The oldest ones let go (KEEP_OLDER) can be asked for again.
      return r.reset ? { key, extra: [], more: true } : r.extra === x.extra ? x : { ...x, extra: r.extra, more: x.more || r.extra[0]?.id !== x.extra[0]?.id }
    })
  }, [current, key])
  const messages = useMemo(() => (current ? joinOlder(s.extra, current) : current), [s.extra, current])
  const busy = useRef(false)
  const first = messages?.[0]
  const older = useCallback(async () => {
    if (busy.current || !first) return
    busy.current = true
    try {
      const page = await api.older(id, first)
      const got = Array.isArray(page?.messages) ? page.messages.filter((m) => m.at <= first.at && m.id !== first.id) : []
      setState((x) => {
        const base = x.key === key ? x : { key, extra: [], more: true }
        const have = new Set(base.extra.map((m) => m.id))
        return { key, extra: [...got.filter((m) => !have.has(m.id)), ...base.extra], more: !!page?.more && got.length > 0 }
      })
    } catch (e) {
      // An older weevils (no such page): nothing older. No answer: tried again at the next scroll.
      if ((e as { status?: number }).status === 404) setState((x) => ({ ...(x.key === key ? x : { key, extra: [] }), key, more: false }))
    } finally {
      busy.current = false
    }
  }, [id, key, first])
  return { messages, older: enabled && s.more && first ? older : undefined }
}
