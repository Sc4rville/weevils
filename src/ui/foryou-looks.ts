// What the person really looks at in For you (docs/foryou.md « 3.6 What the person looks at »), on their own device:
// for each sitting (the page on screen), when it opened and on what kind of device; for each card, how long at least
// half of it stayed in view while the page was visible and in front, its place in the list, whether the end of the
// list was reached; and each tap, with what was tapped. Sent in batches (every 15 s at most, and when the page is
// left) to POST /api/foryou/looks, which keeps it on this machine only (server/foryou-looks.ts). Ids and kinds, never a
// post's words.
// Quiet by construction: two IntersectionObservers and a few listeners, no work on scroll, no layout read, nothing while
// hidden, covered or left alone a minute; it changes nothing the person sees. An automated browser sends nothing (an
// agent driving the person's own signed-in browser cannot be told from them); WEEVILS_LOOKS=0 stops it.
import { useEffect, useRef, type RefObject } from 'react'
import type { ForYouItem } from '../../shared/foryou'
import { formatOf } from '../../shared/foryou-format'
import type { LookBatch, LookCard, LookMeta, LookTap, LookTarget, LooksAnswer } from '../../shared/foryou-looks'
import { automatedBrowser } from '../automated'
import { isTopPage, onTopPage } from './shell'

export const LOOKS_URL = '/api/foryou/looks'
/** A batch at most this often. */
export const BATCH_MS = 15_000
/** Back after this long away: a new sitting. */
export const NEW_SITTING_MS = 10 * 60_000
/** No touch, key or wheel for this long: nobody is reading, time stops (a desk tab left open counts nothing). */
export const IDLE_MS = 60_000
const MAX_CARDS = 120
const MAX_TAPS = 60

/** WEEVILS_LOOKS=0 said so once: nothing more is sent until the app is opened again. */
let off = false

/** The sitting, kept across For you's mounts: closed and opened again within NEW_SITTING_MS, it goes on. */
let kept: { s: string; at: number; fields: Set<string>; awayAt?: number } | null = null
/** Tests: start with no sitting. */
export const forgetSitting = () => void (kept = null)

/** What covers For you while it stays the page on top (the side bar, a post's sheet, a lateral screen). */
let covers = 0
const coverWatchers = new Set<() => void>()
/** While it is mounted (and on), the cards under it count no time. */
export function useCoversLooks(on = true) {
  useEffect(() => {
    if (!on) return
    covers++
    for (const f of coverWatchers) f()
    return () => {
      covers--
      for (const f of coverWatchers) f()
    }
  }, [on])
}

/** What kind of card an item is, never what it says. */
export function lookMeta(i: ForYouItem): LookMeta {
  const format = formatOf(i)
  return {
    kind: i.kind === 'talk' && i.talk ? `talk-${i.talk.kind}` : i.kind,
    tone: i.tone,
    ...(format ? { format } : {}),
    ...(i.media?.length || i.composition || i.talk?.mediaId ? { pic: true } : {}),
  }
}

/** What a tap inside a card (or the sheet of a post) touched, or null when it touched nothing that acts. */
export function tapTarget(target: Element, card: Element): LookTarget | null {
  const at = (sel: string) => {
    const x = target.closest(sel)
    return x && card.contains(x) ? x : null
  }
  if (at('.tk-age, .tk-dial')) return 'dial'
  if (at('.tk-field')) return 'field'
  if (at('.tk-options')) return 'option'
  const hit = at('.fy-media-hit')
  if (hit) return hit.querySelector('video') ? 'clip' : 'picture'
  if (at('.tk-media')) return 'picture'
  const marked = at('[data-look]') as HTMLElement | null
  if (marked) return (marked.dataset.look as LookTarget) || null
  // « earlier » unfolds a talk's lines: it opens nothing.
  if (at('.tk-earlier')) return null
  // A living link (living-link.tsx): an answer or a do-link acts, a session's or a thread's opens it, even as an anchor.
  if (at('.lk-do')) return 'action'
  if (at('.lk-open')) return 'open'
  if (at('a[href]')) return 'link'
  if (at('.fy-post-head')) return 'post'
  if (at('button')) return 'action'
  return null
}

/** What the watcher needs from the browser; the defaults are the real ones (tests hand in their own). */
export interface LooksEnv {
  now(): number
  /** mid: the observer of a thin band across the middle of the screen (a card crossing it fills half the screen,
   *  whatever its height); else the one of half a card in view. */
  observe(cb: (entries: IntersectionObserverEntry[]) => void, mid: boolean): Pick<IntersectionObserver, 'observe' | 'disconnect'> | null
  /** The page is visible, For you is the page on top and nothing covers it. */
  front(): boolean
  /** Told when front() may have changed (visibility, another page on top, a cover); returns how to stop. */
  onFront(f: () => void): () => void
  /** Told on each touch, key or wheel (it only notes the time); returns how to stop. */
  onInput(f: () => void): () => void
  /** The page is being left (pagehide); returns how to stop. */
  onLeave(f: () => void): () => void
  phone(): boolean
  /** A batch while the page lives (its answer may say off), and one that must outlive it. */
  post(body: string): Promise<LooksAnswer | null>
  beacon(body: string): void
}

const INPUTS = ['pointerdown', 'keydown', 'wheel'] as const

export function browserEnv(root: HTMLElement): LooksEnv {
  return {
    now: () => Date.now(),
    observe: (cb, mid) => (typeof IntersectionObserver === 'undefined' ? null
      : new IntersectionObserver(cb, mid ? { rootMargin: '-49% 0px -49% 0px' } : { threshold: [0, 0.5] })),
    front: () => document.visibilityState === 'visible' && isTopPage(root) && covers === 0,
    onFront: (f) => {
      document.addEventListener('visibilitychange', f)
      coverWatchers.add(f)
      const stop = onTopPage(f)
      return () => { document.removeEventListener('visibilitychange', f); coverWatchers.delete(f); stop() }
    },
    onInput: (f) => {
      const on = { capture: true, passive: true }
      for (const t of INPUTS) document.addEventListener(t, f, on)
      return () => { for (const t of INPUTS) document.removeEventListener(t, f, on) }
    },
    onLeave: (f) => {
      addEventListener('pagehide', f)
      return () => removeEventListener('pagehide', f)
    },
    phone: () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse) and (max-width: 900px)').matches,
    post: (body) => fetch(LOOKS_URL, { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body })
      .then((r) => (r.ok ? (r.json() as Promise<LooksAnswer>) : null), () => null),
    beacon: (body) => {
      try {
        if (navigator.sendBeacon?.(LOOKS_URL, new Blob([body], { type: 'text/plain' }))) return
      } catch { /* not here */ }
      void fetch(LOOKS_URL, { method: 'POST', credentials: 'same-origin', keepalive: true, body }).catch(() => undefined)
    },
  }
}

interface Seen {
  meta: LookMeta
  rank: number
  /** Milliseconds counted, and how many of them were sent already. */
  ms: number
  sent: number
  /** Not sent at all yet in this sitting. */
  fresh: boolean
  /** On screen at all / at least half of it in view / crossing the middle of the screen (filling half of it). */
  on: boolean
  half: boolean
  mid: boolean
  /** Counting since then. */
  since?: number
}

export interface LooksWatch {
  /** The list changed: cards to follow, their places, its end. */
  sync(): void
  stop(): void
}

const rid = () => Math.random().toString(36).slice(2, 12)

/** Follows the cards ([data-fy]) and the taps under root, for this sitting and the ones after while root lives. */
export function watchLooks(root: HTMLElement, meta: (id: string) => LookMeta | undefined, env: LooksEnv = browserEnv(root)): LooksWatch {
  const dev: LookBatch['dev'] = env.phone() ? 'phone' : 'desk'
  const start = env.now()
  // For you closed and opened again soon (another page, weevboss's side in next): the same sitting goes on.
  let sitting = kept?.awayAt !== undefined && start - kept.awayAt <= NEW_SITTING_MS ? kept : { s: rid(), at: start, fields: new Set<string>() }
  sitting.awayAt = undefined
  kept = sitting
  const cards = new Map<string, Seen>()
  const ids = new WeakMap<Element, string>()
  const ranks = new WeakMap<Element, number>()
  let taps: LookTap[] = []
  let n = 0
  let last: Element | null = null
  let end = false
  let endSent = false
  let front = env.front()
  let awayAt = start
  let input = start
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false

  const idle = (now: number) => now - input > IDLE_MS
  const later = () => {
    if (!timer && front && !stopped) timer = setTimeout(() => { timer = undefined; flush(false) }, BATCH_MS)
  }
  /** Closes a card's count; time after the last input's minute is nobody's. */
  const count = (c: Seen, now: number) => {
    if (c.since === undefined) return
    c.ms += Math.max(0, Math.min(now, input + IDLE_MS) - c.since)
    c.since = undefined
  }
  const counting = (now: number) => front && !idle(now)
  const flush = (leaving: boolean) => {
    if (timer) { clearTimeout(timer); timer = undefined }
    const now = env.now()
    for (const c of cards.values()) if (c.since !== undefined) { count(c, now); if (counting(now)) c.since = now }
    const out: LookCard[] = []
    for (const [id, c] of cards) {
      if (out.length >= MAX_CARDS) break
      const ms = Math.round(c.ms - c.sent)
      if (!c.fresh && ms <= 0) continue
      out.push({ id, ...c.meta, rank: c.rank, ms: Math.max(0, ms) })
      c.sent += Math.max(0, ms)
      c.fresh = false
    }
    const sendEnd = end && !endSent
    if (out.length || taps.length || sendEnd) {
      const batch: LookBatch = { s: sitting.s, at: sitting.at, dev, n, ...(sendEnd ? { end: true } : {}), cards: out, taps: taps.splice(0, MAX_TAPS) }
      endSent = end
      const body = JSON.stringify(batch)
      if (leaving) env.beacon(body)
      else void env.post(body).then((a) => { if (a?.off) { off = true; stop() } })
    }
    // Reading goes on: the time it adds goes in the next batch. Left alone, nothing more goes.
    if ([...cards.values()].some((c) => c.since !== undefined) || taps.length) later()
  }

  const seen = (mid: boolean) => (entries: IntersectionObserverEntry[]) => {
    const now = env.now()
    for (const e of entries) {
      const id = ids.get(e.target)
      if (!id) continue
      let c = cards.get(id)
      if (!c && e.isIntersecting) {
        cards.set(id, (c = { meta: meta(id) ?? { kind: 'unknown', tone: 'neutral' }, rank: ranks.get(e.target) ?? n, ms: 0, sent: 0, fresh: true, on: false, half: false, mid: false }))
        later()
      }
      if (!c) continue
      if (mid) c.mid = e.isIntersecting
      else {
        c.on = e.isIntersecting
        c.half = e.isIntersecting && e.intersectionRatio >= 0.5
        if (!c.on) c.mid = false
      }
      if (c.half || c.mid) {
        if (c.since === undefined && counting(now)) { c.since = now; later() }
      } else count(c, now)
      if (!mid && e.isIntersecting && e.target === last && !end) { end = true; later() }
    }
  }
  const io = env.observe(seen(false), false)
  const band = env.observe(seen(true), true)

  const sync = () => {
    if (stopped) return
    const els = [...root.querySelectorAll<HTMLElement>('[data-fy]')]
    n = els.length
    last = els.at(-1) ?? null
    els.forEach((el, i) => {
      ranks.set(el, i)
      if (ids.has(el) || !el.dataset.fy) return
      ids.set(el, el.dataset.fy)
      io?.observe(el)
      band?.observe(el)
    })
  }

  /** Counting again, from now, what is in view. */
  const resume = (now: number) => {
    for (const c of cards.values()) if ((c.half || c.mid) && c.since === undefined) c.since = now
    later()
  }

  const turned = () => {
    const now = env.now()
    const f = env.front()
    if (f === front) return
    front = f
    if (!f) {
      for (const c of cards.values()) count(c, now)
      flush(typeof document !== 'undefined' && document.visibilityState === 'hidden')
      awayAt = now
      return
    }
    input = now
    if (now - awayAt > NEW_SITTING_MS) {
      // Back after a long while: a new sitting, with what is on screen now.
      sitting = kept = { s: rid(), at: now, fields: new Set() }
      for (const [id, c] of cards) {
        if (!c.on) cards.delete(id)
        else Object.assign(c, { ms: 0, sent: 0, fresh: true })
      }
      taps = []
      end = endSent = false
    }
    resume(now)
  }

  // A touch, a key, the wheel: someone is there. It only notes the time, unless time had stopped.
  const active = () => {
    const now = env.now()
    if (!idle(now)) return void (input = now)
    for (const c of cards.values()) count(c, now)
    input = now
    if (front && !stopped) resume(now)
  }

  const tapped = (e: Event) => {
    const t = e.target
    if (!(t instanceof Element)) return
    const card = t.closest<HTMLElement>('[data-fy], [data-fy-sheet]')
    if (!card || !root.contains(card)) return
    const id = card.dataset.fy ?? card.dataset.fySheet
    const on = id ? tapTarget(t, card) : null
    if (!id || !on) return
    // A field counts once per card and sitting: its focus comes and goes as the person writes.
    if (on === 'field') {
      if (sitting.fields.has(id)) return
      sitting.fields.add(id)
    } else if (e.type === 'focusin') return
    if (taps.length < MAX_TAPS) taps.push({ id, on, at: env.now() })
    later()
  }

  // The page is being left (or put aside whole, it may come back): what was counted goes in a request that outlives it.
  const leave = () => flush(true)

  root.addEventListener('click', tapped, { capture: true, passive: true })
  root.addEventListener('focusin', tapped, { capture: true, passive: true })
  const stopFront = env.onFront(turned)
  const stopLeave = env.onLeave(leave)
  const stopInput = env.onInput(active)
  sync()

  function stop() {
    if (stopped) return
    stopped = true
    if (timer) clearTimeout(timer)
    io?.disconnect()
    band?.disconnect()
    root.removeEventListener('click', tapped, { capture: true })
    root.removeEventListener('focusin', tapped, { capture: true })
    stopFront()
    stopLeave()
    stopInput()
  }

  return {
    sync,
    stop: () => {
      if (stopped) return
      // The page closes: what was counted goes now, in a request that outlives it.
      const now = env.now()
      sitting.awayAt = front ? now : awayAt
      for (const c of cards.values()) count(c, now)
      front = false
      flush(false)
      stop()
    },
  }
}

/** For you's page: follows what is on screen while it lives. items: the list drawn, for each card's kind. */
export function useLooks(root: RefObject<HTMLElement | null>, items: ForYouItem[]) {
  const metas = useRef(new Map<string, LookMeta>())
  const watch = useRef<LooksWatch | null>(null)
  useEffect(() => {
    for (const i of items) if (!metas.current.has(i.id)) metas.current.set(i.id, lookMeta(i))
    watch.current?.sync()
  }, [items])
  useEffect(() => {
    const el = root.current
    if (!el || off || automatedBrowser()) return
    const w = watchLooks(el, (id) => metas.current.get(id))
    watch.current = w
    return () => {
      watch.current = null
      w.stop()
    }
  }, [root])
}
