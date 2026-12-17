// What came back, inside weevboss's thread (r1398–r1407, shared/results.ts). Each result is news in the thread: it
// lands at its moment, under the message it followed, as the For you post it is (the same card, its picture or clip in
// its mockup, its before/after, its living link, its answers), and it stays there, seen or not, as far back as the
// thread's history goes (GET /api/results/thread, wider than For you's stream). Seen only lowers the count of the
// « new results » line over the thread (next/src/chat.tsx); nothing ever leaves because it was seen (17 Dec, « dès que
// je le vois, ça se supprime »).
//
// Each one folds: a tap on its card folds it to one slim line (its colour, a thumbnail, where it comes from, its
// title), a tap on that line unfolds it. A phone gets them folded, a computer unfolded; what the person folds or
// unfolds by hand wins, remembered on this device. Folding never marks anything seen. weevboss can also bring results
// back in a reply (a ```results block, one For you id per line): the same folding cards, in its order. The « new
// results » line over the thread stays as the owner validated it (17 Dec): a tap unfolds every unseen result at the
// thread's end, cards open, another tap folds them away.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { ForYouItem } from '../../shared/foryou.ts'
import type { Message } from '../../shared/api.ts'
import { digestOrder, isResult, parseResultsBlock, RESULTS_FENCE, resultState, unseenResults, type ResultState } from '../../shared/results.ts'
import { api } from '../api'
import { useApp } from './app-context'
import { FENCE_VIEWS, useAuthors } from './bits'
import { ForYouItemView, SheetCtx, altsOf, openPostLink, postSource } from './foryou'
import { useForYouOpen } from './foryou-open'
import { itemSlot, useForYou } from './foryou-store'
import { postParts, worthShowing } from './foryou-format'
import { rawEngineeringNotice } from '../../shared/feed-text.ts'
import { Icon } from './icons'
import { getLang, useT } from '../i18n'
import M from '../i18n/results'

/** Cards of a ```results block shown at once; the others behind « N more ». */
export const DIGEST_SHOWN = 3

/** How far back the thread holds results as news: as long as the server keeps them (server/foryou.ts KEEP_MS). */
export const NEWS_REACH_MS = 14 * 86400_000

// ------------------------------------------------------------------ the results the thread holds

let threadItems: ForYouItem[] = []
const NONE: ForYouItem[] = []
let threadKey = ''
const threadListeners = new Set<() => void>()
const readThread = () => threadItems

/** The results kept for the thread, fetched again whenever the stream's revision (or the language) changes. */
function useThreadResults(rev: number | undefined): ForYouItem[] {
  const items = useSyncExternalStore((l) => (threadListeners.add(l), () => void threadListeners.delete(l)), readThread, readThread)
  useEffect(() => {
    if (rev === undefined) return
    const key = `${rev}:${getLang()}`
    if (key === threadKey) return
    threadKey = key
    // An older server (no route yet) or a blip: the stream alone, as before; the next revision asks again.
    api.resultsThread?.()
      .then((r) => {
        threadItems = Array.isArray(r?.items) ? r.items : []
        threadListeners.forEach((l) => l())
      })
      .catch(() => { if (threadKey === key) threadKey = '' })
  }, [rev])
  return items
}

/** Every post the app knows right now: the stream as the server last sent it, what For you shows, and the results kept
 *  for the thread (the stream's own copy wins: it carries what was just seen or answered). */
function usePool(withKept = true): ForYouItem[] {
  const fy = useForYou()
  const all = useThreadResults(fy.feed?.rev)
  const kept = withKept ? all : NONE
  return useMemo(() => {
    const byId = new Map<string, ForYouItem>()
    for (const i of fy.feed?.items ?? []) byId.set(i.id, i)
    for (const i of fy.items) if (!byId.has(i.id)) byId.set(i.id, i)
    for (const i of kept) if (!byId.has(i.id)) byId.set(i.id, i)
    // Only what For you itself would draw: a count never promises a card that would not show.
    return [...byId.values()].filter((i) => worthShowing(i) && !rawEngineeringNotice(i.id, i.text))
  }, [fy.feed, fy.items, kept])
}

/** The results not seen yet, newest first: the line over weevboss's thread counts them. */
export function useNewResults(): ForYouItem[] {
  // The stream's own, as the line counted them when the owner validated it (17 Dec).
  const pool = usePool(false)
  return useMemo(() => unseenResults(pool, Date.now()), [pool])
}

/** Every result the thread shows as news, oldest first. */
export function useThreadNews(): ForYouItem[] {
  const pool = usePool()
  return useMemo(() => {
    const now = Date.now()
    return pool.filter((i) => isResult(i) && i.at > 0 && now - i.at < NEWS_REACH_MS).sort((a, b) => a.at - b.at)
  }, [pool])
}

/**
 * Where each result lands in the thread: under the last message said before it (yours or weevboss's), so it sits at
 * its moment. One older than every message held is left for when that part of the thread is loaded (scrolling back).
 */
export function anchorNews<T extends { at: number }>(messages: readonly Pick<Message, 'id' | 'at' | 'role' | 'notice' | 'aside'>[], news: readonly T[]): Map<string, T[]> {
  const marks = messages.filter((m) => (m.role === 'user' || m.role === 'assistant' || m.role === 'orchestrator') && !m.notice && !m.aside && m.at > 0)
  const out = new Map<string, T[]>()
  if (!marks.length) return out
  for (const n of news) {
    if (n.at < marks[0].at) continue
    let k = marks.length - 1
    while (k > 0 && marks[k].at > n.at) k--
    const list = out.get(marks[k].id) ?? []
    list.push(n)
    out.set(marks[k].id, list)
  }
  return out
}

// ------------------------------------------------------------------ folding, remembered

const FOLD_KEY = 'weevils-news-folded'
const FOLD_MAX = 400
let folds: { raw: string | null; on: Record<string, 0 | 1> } = { raw: null, on: {} }
const foldListeners = new Set<() => void>()
/** Read from the device each time (another tab may have folded one), parsed again only when it changed. */
function readFolds(): Record<string, 0 | 1> {
  let raw: string | null = null
  try { raw = localStorage.getItem(FOLD_KEY) } catch { return folds.on }
  if (raw === folds.raw) return folds.on
  let on: Record<string, 0 | 1> = {}
  try { on = JSON.parse(raw || '{}') ?? {} } catch { /* unreadable: start again */ }
  folds = { raw, on }
  return on
}
/** The person's own fold of a result (1 folded, 0 unfolded), kept on this device over its default. */
export function setFold(id: string, folded: boolean) {
  const next = { ...readFolds() }
  delete next[id]
  next[id] = folded ? 1 : 0
  const ids = Object.keys(next)
  for (const old of ids.slice(0, Math.max(0, ids.length - FOLD_MAX))) delete next[old]
  const raw = JSON.stringify(next)
  folds = { raw, on: next }
  try { localStorage.setItem(FOLD_KEY, raw) } catch { /* private mode: this visit only */ }
  foldListeners.forEach((l) => l())
}
const useFolds = () => useSyncExternalStore((l) => (foldListeners.add(l), () => void foldListeners.delete(l)), readFolds, readFolds)

const WIDE = '(min-width: 760px) and (pointer: fine)'
const wideNow = () => (typeof matchMedia === 'undefined' ? false : matchMedia(WIDE).matches)
/** A computer's screen (a mouse, room to read), else a phone's: results come unfolded on the first, folded on the other. */
function useWideScreen(): boolean {
  return useSyncExternalStore((f) => {
    const m = typeof matchMedia === 'undefined' ? null : matchMedia(WIDE)
    m?.addEventListener('change', f)
    return () => m?.removeEventListener('change', f)
  }, wideNow, () => false)
}

/** A result's thumbnail on its folded line: its picture, or its clip's first frame; none without one. */
export function thumbOf(item: ForYouItem): string | undefined {
  const media = item.resultGroup?.final ? [item.resultGroup.final] : (item.media ?? [])
  for (const m of media) {
    if (m.type === 'image') return m.url
    if (m.poster) return m.poster
  }
  return undefined
}

/** A tap on a card of the line's digest: where the post leads (its conversation, its page, its link), never a sheet. */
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

// ------------------------------------------------------------------ one result, as news

/** One result: its For you card, or folded, one slim line. A tap on the card's words folds it, on the line unfolds it;
 *  its picture, link and answers work as in For you. */
export function NewsItem({ item, state, alt }: { item: ForYouItem; state: ResultState; alt?: boolean }) {
  const { snap, colors } = useApp()
  const authors = useAuthors()
  const own = useFolds()[item.id]
  const wide = useWideScreen()
  // Not finished: one line wherever it is read, until it comes back done (a new item, unfolded as the screen wants).
  const folded = own === undefined ? !wide || state === 'unfinished' : own === 1
  const fold = useMemo(() => () => setFold(item.id, true), [item.id])
  if (!folded) {
    return (
      <SheetCtx.Provider value={fold}>
        <ForYouItemView item={item} alt={alt} />
      </SheetCtx.Provider>
    )
  }
  const thumb = thumbOf(item)
  const { title } = postParts(item)
  return (
    <button type="button" className={`band fy-strip wv-news-line${state === 'unfinished' ? ' quiet' : ''}`} style={itemSlot(item, colors, authors)} data-fy={item.id}
      aria-expanded={false} onClick={() => setFold(item.id, false)}>
      <span className="in fy-strip-in">
        {thumb && <img className="wv-news-thumb" src={thumb} alt="" loading="lazy" decoding="async" />}
        <span className="fy-strip-text ellipsis"><span className="wv-news-src">{postSource(item, snap.projects, authors)}</span> {title || item.text}</span>
      </span>
    </button>
  )
}

/** The results under one message of the thread, as they came (next/src/chat.tsx puts them in place). */
export function ThreadNews({ items }: { items: ForYouItem[] }) {
  const t = useT(M)
  const { snap, colors } = useApp()
  const authors = useAuthors()
  const working = useMemo(() => new Set(snap.sessions.filter((s) => s.status === 'working').map((s) => s.id)), [snap.sessions])
  const alts = useMemo(() => altsOf(items, (i) => String((itemSlot(i, colors, authors) as Record<string, unknown>)['--c'] ?? '')), [items, colors, authors])
  if (!items.length) return null
  return (
    <div className="msg band nx-digest wv-news">
      <div className="in">
        <section className="wv-digest" aria-label={t.digest}>
          {items.map((item, i) => (
            <NewsItem key={item.id} item={item} alt={alts[i]} state={resultState(item, item.kind === 'session' && !!item.sessionId && working.has(item.sessionId))} />
          ))}
        </section>
      </div>
    </div>
  )
}

/**
 * A digest: one card per result listed, in the order of where they stand. An id no longer kept keeps the title
 * weevboss gave it, as plain words; without one it is left out. A ```results block in a reply: the folding news cards.
 * unfolded: the « new results » line's digest, as the owner validated it (17 Dec): every card open, a tap opens where
 * it leads, what is not finished one quiet line.
 */
export function ResultsDigest({ list, unfolded }: { list: { id: string; title?: string }[]; unfolded?: boolean }) {
  const t = useT(M)
  const pool = usePool()
  const openItem = useOpenItem()
  const { snap, colors } = useApp()
  const authors = useAuthors()
  const rows = useMemo(() => {
    const byId = new Map(pool.map((i) => [i.id, i]))
    const working = new Set(snap.sessions.filter((s) => s.status === 'working').map((s) => s.id))
    const found: { item: ForYouItem; state: ResultState; at: number }[] = []
    const gone: string[] = []
    for (const w of list) {
      const item = byId.get(w.id)
      if (item) found.push({ item, state: resultState(item, item.kind === 'session' && !!item.sessionId && working.has(item.sessionId)), at: item.at })
      else if (w.title) gone.push(w.title)
    }
    return { cards: digestOrder(found), gone }
  }, [pool, list, snap.sessions])
  const [all, setAll] = useState(false)
  // At most a few at once: the rest is one tap away, in place (never a wall of cards in the thread).
  const shown = all ? rows.cards : rows.cards.slice(0, DIGEST_SHOWN)
  const hidden = rows.cards.length - shown.length
  const alts = useMemo(() => altsOf(shown.map((r) => r.item), (i) => String((itemSlot(i, colors, authors) as Record<string, unknown>)['--c'] ?? '')), [shown, colors, authors])
  if (!rows.cards.length && !rows.gone.length) return null
  const cards = unfolded
    ? shown.map((r, i) => r.state === 'unfinished' ? (
      // Not finished: one quiet line, in its post's colour, the title alone; a tap opens where it runs.
      <SeenInView key={r.item.id} id={r.item.id}>
        <button type="button" className="band fy-strip wv-digest-quiet" style={itemSlot(r.item, colors, authors)} onClick={() => openItem(r.item)}>
          <span className="in fy-strip-in"><span className="fy-strip-text ellipsis">{postParts(r.item).title || r.item.text}</span></span>
        </button>
      </SeenInView>
    ) : <ForYouItemView key={r.item.id} item={r.item} alt={alts[i]} />)
    : shown.map((r, i) => <NewsItem key={r.item.id} item={r.item} state={r.state} alt={alts[i]} />)
  const body = (
    <section className="wv-digest" aria-label={t.digest}>
      {cards}
      {hidden > 0 && (
        <button type="button" className="band fy-strip wv-digest-more" onClick={() => setAll(true)}>
          <span className="in fy-strip-in"><span className="fy-strip-text">{t.more(hidden)}</span></span>
        </button>
      )}
      {(all || !hidden) && rows.gone.map((title) => <p key={title} className="wv-digest-gone">{title}</p>)}
    </section>
  )
  return unfolded ? <SheetCtx.Provider value={openItem}>{body}</SheetCtx.Provider> : body
}

/** A ```results block in a reply: weevboss's digest, drawn. */
function ResultsBlock({ body }: { body: string }) {
  const list = useMemo(() => parseResultsBlock(body), [body])
  return list.length ? <ResultsDigest list={list} /> : null
}
FENCE_VIEWS.set(RESULTS_FENCE, (body) => <ResultsBlock body={body} />)

/** The small line over weevboss's thread: how many results were not seen yet; a tap unfolds them at the thread's end
 *  (open), another folds them. Nothing when everything was seen and nothing is unfolded. Validated as it is (17 Dec). */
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
