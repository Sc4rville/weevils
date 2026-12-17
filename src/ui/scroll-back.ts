// Scrolling back in a thread, as far as it goes (Scarville, 2026-12-07: « pk ça s'arrête à 10 messages ??»). Near its
// top, the older part comes in on its own: first what the app already holds, then a page from the server
// (older-messages.ts). Nothing to tap, no spinner; what you were reading stays exactly where it was: the message at
// the top of the screen is measured before and put back after.
import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

/** How close to the top (in screens) the older part starts coming in: early enough that a finger rarely meets the top. */
const AHEAD_SCREENS = 2.5
/** A growth that changed nothing on screen frees the next one after this long. */
const RELEASE_MS = 2000

/** The element that scrolls `el` (its nearest ancestor that scrolls vertically), or null. */
export function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const y = getComputedStyle(p).overflowY
    if (y === 'auto' || y === 'scroll' || y === 'overlay') return p
  }
  return null
}

/** The first thing at the top of the visible part of `sc` (a message), and where it stands. */
function topAnchor(sc: HTMLElement): { el: Element | null; mid: string | null; top: number } {
  const edge = sc.getBoundingClientRect().top
  for (const el of sc.querySelectorAll('[data-mid]')) {
    const r = el.getBoundingClientRect()
    if (r.height > 0 && r.bottom > edge) return { el, mid: el.getAttribute('data-mid'), top: r.top }
  }
  // Nothing measurable: keep the distance from the bottom.
  return { el: null, mid: null, top: sc.scrollHeight - sc.scrollTop }
}

/**
 * Grows a thread upwards as its top comes near. edge: an element at the very top of the thread (its scroller is found
 * from it). can: there is more to show. grow: shows more (now, or once a page has come). first: a key of the first thing
 * shown, which changes when more came in at the top (the moment the position is put back).
 */
export function useScrollBack(edge: RefObject<HTMLElement | null>, can: boolean, grow: () => unknown, first: string) {
  const state = useRef<{ busy: boolean; anchor: { el: Element | null; mid: string | null; top: number } | null; timer: number }>({ busy: false, anchor: null, timer: 0 })
  const scroller = useRef<HTMLElement | null>(null)
  const canRef = useRef(can)
  canRef.current = can
  const growRef = useRef(grow)
  growRef.current = grow
  const check = useCallback(() => {
    const sc = scroller.current
    const s = state.current
    if (!sc || s.busy || !canRef.current || !sc.isConnected) return
    if (sc.scrollTop > Math.max(600, sc.clientHeight * AHEAD_SCREENS)) return
    s.anchor = topAnchor(sc)
    s.busy = true
    const release = () => {
      clearTimeout(s.timer)
      s.timer = window.setTimeout(() => {
        if (!s.busy) return
        s.busy = false
        s.anchor = null
      }, RELEASE_MS)
    }
    Promise.resolve()
      .then(() => growRef.current())
      .catch(() => undefined)
      .finally(release)
  }, [])
  useEffect(() => {
    const sc = (scroller.current = scrollParent(edge.current))
    if (!sc) return
    let frame = 0
    const on = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        check()
      })
    }
    sc.addEventListener('scroll', on, { passive: true })
    // At the very top no scroll comes any more: a finger or a wheel pulling further back asks again (a page that could
    // not come, a growth held while the last one was shown).
    const pull = (e: WheelEvent) => {
      if (e.deltaY < 0) on()
    }
    sc.addEventListener('wheel', pull, { passive: true })
    sc.addEventListener('touchmove', on, { passive: true })
    // A thread shorter than its screen: no scroll will ever come, the older part comes now.
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(on) : null
    ro?.observe(sc)
    on()
    return () => {
      sc.removeEventListener('scroll', on)
      sc.removeEventListener('wheel', pull)
      sc.removeEventListener('touchmove', on)
      ro?.disconnect()
      cancelAnimationFrame(frame)
      clearTimeout(state.current.timer)
    }
  }, [edge, check])
  // More came in at the top: what was at the top of the screen goes back where it stood, before anything is painted.
  useLayoutEffect(() => {
    const s = state.current
    const sc = scroller.current
    if (!s.anchor || !sc) return
    const a = s.anchor
    // The same message, even drawn anew (a card of what came while you were away may hold it now).
    const el = a.el?.isConnected ? a.el : a.mid ? sc.querySelector(`[data-mid="${CSS.escape(a.mid)}"]`) : null
    if (el) sc.scrollTop += el.getBoundingClientRect().top - a.top
    else if (!a.mid) sc.scrollTop = sc.scrollHeight - a.top
    s.anchor = null
    s.busy = false
    clearTimeout(s.timer)
    requestAnimationFrame(check)
  }, [first, check])
  // Something more to show than before (a page came, the window moved): look again.
  useEffect(() => {
    if (can) requestAnimationFrame(check)
  }, [can, check])
}
