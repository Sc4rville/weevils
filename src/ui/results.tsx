// What came back, inside weevboss's thread (r1398–r1407, shared/results.ts). weevboss lists results in a ```results block
// (one For you id per line) and the app draws each one as the For you post it is: the same card, its picture or clip
// in its mockup, its before/after, its living link, its answers. Nothing new is drawn: where each one stands is told
// by the order and the post's own colour — what waits on the person first (its question, its choices right there),
// then what is done, then what is not finished as one quiet line each. A card under the eyes a moment is seen (For
// you's own rule), so weevboss never brings it again. The « new results » line over the thread (next/src/chat.tsx)
// unfolds the same digest for everything not seen yet.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { ForYouItem } from '../../shared/foryou.ts'
import { digestOrder, isResult, parseResultsBlock, RESULTS_FENCE, resultState, unseenResults, type ResultState } from '../../shared/results.ts'
import { useApp } from './app-context'
import { FENCE_VIEWS, useAuthors } from './bits'
import { ForYouItemView, SheetCtx, altsOf, openPostLink } from './foryou'
import { useForYouOpen } from './foryou-open'
import { itemSlot, useForYou } from './foryou-store'
import { postParts, worthShowing } from './foryou-format'
import { rawEngineeringNotice } from '../../shared/feed-text.ts'
import { Icon } from './icons'
import { useT } from '../i18n'
import M from '../i18n/results'

/** Cards shown at once; the others behind « N more ». */
export const DIGEST_SHOWN = 3

/** Every post the app knows right now: the stream as the server last sent it, and what For you shows. */
function usePool(fy: ReturnType<typeof useForYou>): ForYouItem[] {
  return useMemo(() => {
    const byId = new Map<string, ForYouItem>()
    for (const i of fy.feed?.items ?? []) byId.set(i.id, i)
    for (const i of fy.items) if (!byId.has(i.id)) byId.set(i.id, i)
    // Only what For you itself would draw: a count never promises a card that would not show.
    return [...byId.values()].filter((i) => worthShowing(i) && !rawEngineeringNotice(i.id, i.text))
  }, [fy.feed, fy.items])
}

/** The results not seen yet, newest first: the line over weevboss's thread counts them. */
export function useNewResults(): ForYouItem[] {
  const pool = usePool(useForYou())
  return useMemo(() => unseenResults(pool, Date.now()), [pool])
}

/** A tap on a card: where the post leads (its conversation, its page, its link), never a sheet. */
function useOpenItem() {
  const app = useApp()
  const open = useForYouOpen()
  return (item: ForYouItem) => {
    const target = item.work?.open ?? item.open ?? (item.sessionId ? ({ page: 'session', id: item.sessionId } as const) : undefined)
    if (target && target.page !== 'boss' && open(target, item.projectId)) return
    if (item.link) openPostLink(item.link, app)
  }
}

/** A one-line card (what is not finished) is seen once it stayed in view a moment, as a full card is. */
function SeenInView({ id, children }: { id: string; children: ReactNode }) {
  const fy = useForYou()
  const box = useRef<HTMLDivElement>(null)
  const { markSeen } = fy
  useEffect(() => {
    const el = box.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    let timer: ReturnType<typeof setTimeout> | undefined
    const io = new IntersectionObserver(([e]) => {
      clearTimeout(timer)
      if (e.isIntersecting) timer = setTimeout(() => markSeen([id]), 1200)
    }, { threshold: 0.6 })
    io.observe(el)
    return () => { io.disconnect(); clearTimeout(timer) }
  }, [id, markSeen])
  return <div ref={box}>{children}</div>
}

/**
 * The digest: one For you card per result, in the order of where they stand. `list`: the ids and titles weevboss
 * wrote (a ```results block), else every result not seen yet. An id no longer in the stream keeps the title weevboss
 * gave it, as plain words; without one it is left out.
 */
export function ResultsDigest({ list }: { list?: { id: string; title?: string }[] }) {
  const t = useT(M)
  const fy = useForYou()
  const pool = usePool(fy)
  const detailOnly = fy.feed?.detailOnly
  const { snap, colors } = useApp()
  const authors = useAuthors()
  const openItem = useOpenItem()
  const rows = useMemo(() => {
    const byId = new Map(pool.map((i) => [i.id, i]))
    const working = new Set(snap.sessions.filter((s) => s.status === 'working').map((s) => s.id))
    const wanted: { id: string; title?: string }[] = list ?? unseenResults(pool, Date.now()).map((i) => ({ id: i.id }))
    const found: { item: ForYouItem; state: ResultState; at: number }[] = []
    const gone: string[] = []
    for (const w of wanted) {
      if (detailOnly?.includes(w.id)) continue
      const item = byId.get(w.id)
      // Settled since (done, lapsed) or nothing to see: never brought back, not even by its title.
      if (item && !isResult(item)) continue
      if (item) found.push({ item, state: resultState(item, item.kind === 'session' && !!item.sessionId && working.has(item.sessionId)), at: item.at })
      else if (w.title && !w.id.startsWith('d:') && !w.id.startsWith('auto:')) gone.push(w.title)
    }
    return { cards: digestOrder(found), gone }
  }, [pool, list, snap.sessions, detailOnly])
  const [all, setAll] = useState(false)
  // At most a few at once: the rest is one tap away, in place (never a wall of cards in the thread).
  const shown = all ? rows.cards : rows.cards.slice(0, DIGEST_SHOWN)
  const hidden = rows.cards.length - shown.length
  const alts = useMemo(() => altsOf(shown.map((r) => r.item), (i) => String((itemSlot(i, colors, authors) as Record<string, unknown>)['--c'] ?? '')), [shown, colors, authors])
  if (!rows.cards.length && !rows.gone.length) return null
  return (
    <SheetCtx.Provider value={openItem}>
      <section className="wv-digest" aria-label={t.digest}>
        {shown.map((r, i) => r.state === 'unfinished' && !r.item.fixStatus ? (
          // Not finished: one quiet line, in its post's colour, the title alone; a tap opens where it runs.
          <SeenInView key={r.item.id} id={r.item.id}>
            <button type="button" className="band fy-strip wv-digest-quiet" style={itemSlot(r.item, colors, authors)} onClick={() => openItem(r.item)}>
              <span className="in fy-strip-in"><span className="fy-strip-text ellipsis">{postParts(r.item).title || r.item.text}</span></span>
            </button>
          </SeenInView>
        ) : <ForYouItemView key={r.item.id} item={r.item} alt={alts[i]} />)}
        {hidden > 0 && (
          <button type="button" className="band fy-strip wv-digest-more" onClick={() => setAll(true)}>
            <span className="in fy-strip-in"><span className="fy-strip-text">{t.more(hidden)}</span></span>
          </button>
        )}
        {(all || !hidden) && rows.gone.map((title) => <p key={title} className="wv-digest-gone">{title}</p>)}
      </section>
    </SheetCtx.Provider>
  )
}

/** A ```results block in a reply: weevboss's digest, drawn. */
function ResultsBlock({ body }: { body: string }) {
  const list = useMemo(() => parseResultsBlock(body), [body])
  return list.length ? <ResultsDigest list={list} /> : null
}
FENCE_VIEWS.set(RESULTS_FENCE, (body) => <ResultsBlock body={body} />)

/** The small line over weevboss's thread: how many results were not seen yet; a tap unfolds them at the thread's end
 *  (open), another folds them. Nothing when everything was seen and nothing is unfolded. */
export function NewResultsLine({ count, open, onToggle }: { count: number; open: boolean; onToggle: () => void }) {
  const t = useT(M)
  if (!count && !open) return null
  return (
    <div className="wv-results-row">
      <button type="button" className="wv-results-line" aria-expanded={open} aria-label={open ? t.hide : t.show} onClick={onToggle}>
        <span className="wv-results-n">{count ? t.fresh(count) : t.allSeen}</span>
        <Icon name="arrow" dir={open ? 'up' : 'down'} />
      </button>
    </div>
  )
}
