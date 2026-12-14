// For you, as far back as it goes (Scarville, 2026-12-07): the stream holds the newest posts of the last days; near its
// end, the posts kept as history come in below, a page at a time (server/foryou.ts older), with nothing to tap.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { ForYouItem } from '../../shared/foryou.ts'
import { api } from '../api'
import { STALE_MS, streamOf } from './foryou-format'

/** How close to the end (in screens) the next page is asked for. */
const AHEAD_SCREENS = 2.5

/** The most posts held as history: every post that leaves the stream joins it, all day long in a page left open; the
 *  oldest let go come back as a page if scrolled to. */
export const KEEP_HISTORY = 200
const keepNewest = (items: ForYouItem[]): ForYouItem[] =>
  items.length > KEEP_HISTORY ? [...items].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, KEEP_HISTORY) : items

/** The history shown under the stream: the stream's own posts it left out as too old, then the older pages, with the
 *  stream's rules (only real posts, one result per job) but never the age limit, and never a post already above. */
export function olderStream(feed: readonly ForYouItem[], older: readonly ForYouItem[], shown: readonly ForYouItem[], now = Date.now()): ForYouItem[] {
  const above = new Set(shown.map((i) => i.id))
  const stale = feed.filter((i) => !above.has(i.id) && i.at && now - i.at > STALE_MS)
  const list = [...stale, ...older].filter((i, k, all) => !above.has(i.id) && all.findIndex((x) => x.id === i.id) === k).sort((a, b) => b.at - a.at)
  return streamOf(list, Number.MAX_SAFE_INTEGER, true, Number.NEGATIVE_INFINITY).filter((i) => !above.has(i.id))
}

/** The older posts of For you, asked for as `body` (the page that scrolls) nears its end. */
export function useForYouOlder(body: RefObject<HTMLElement | null>, feed: readonly ForYouItem[] | undefined): { items: ForYouItem[]; more: boolean } {
  const [state, setState] = useState<{ items: ForYouItem[]; more: boolean }>({ items: [], more: true })
  // Posts that leave the stream as new ones come in join the history, so nothing goes missing in between.
  const was = useRef<readonly ForYouItem[] | undefined>(undefined)
  useLayoutEffect(() => {
    const before = was.current
    was.current = feed
    if (!before?.length || !feed?.length) return
    const ids = new Set(feed.map((i) => i.id))
    const oldest = Math.min(...feed.map((i) => i.at || Number.POSITIVE_INFINITY))
    const left = before.filter((i) => !ids.has(i.id) && i.at && i.at <= oldest)
    if (!left.length) return
    setState((s) => {
      const all = [...s.items.filter((x) => !left.some((l) => l.id === x.id)), ...left]
      const items = keepNewest(all)
      return { items, more: s.more || items.length < all.length }
    })
  }, [feed])
  const busy = useRef(false)
  const stateRef = useRef(state)
  stateRef.current = state
  const feedRef = useRef(feed)
  feedRef.current = feed
  const next = useCallback(() => {
    const el = body.current
    const f = feedRef.current
    if (!el || !f?.length || busy.current || !stateRef.current.more) return
    if (el.scrollHeight - el.scrollTop - el.clientHeight > Math.max(600, el.clientHeight * AHEAD_SCREENS)) return
    const before = Math.min(...[...f, ...stateRef.current.items].map((i) => i.at || Number.POSITIVE_INFINITY))
    if (!Number.isFinite(before)) return
    busy.current = true
    api.foryouOlder(before).then(
      (page) => {
        const got = Array.isArray(page?.items) ? page.items : []
        setState((s) => ({ items: [...s.items, ...got.filter((i) => !s.items.some((x) => x.id === i.id))], more: !!page?.more && got.length > 0 }))
        // Still near the end once it is shown (a page of posts too routine to show): the next one.
        setTimeout(() => requestAnimationFrame(next), 50)
      },
      (e: { status?: number }) => {
        // An older weevils (no such page): the stream ends where it did. No answer: tried again at the next scroll.
        if (e?.status === 404) setState((s) => ({ ...s, more: false }))
      },
    ).finally(() => {
      busy.current = false
    })
  }, [body])
  useEffect(() => {
    const el = body.current
    if (!el) return
    let frame = 0
    const on = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        next()
      })
    }
    el.addEventListener('scroll', on, { passive: true })
    on()
    return () => {
      el.removeEventListener('scroll', on)
      cancelAnimationFrame(frame)
    }
  }, [body, next])
  // The stream came (or grew): a short one may already show its end.
  useEffect(() => {
    requestAnimationFrame(next)
  }, [feed, next])
  // An empty stream has no history either (the server's stream reaches back past the age limit).
  const more = state.more && feed?.length !== 0
  return useMemo(() => ({ items: state.items, more }), [state.items, more])
}
