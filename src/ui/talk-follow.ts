// A talk grows in its For you card: with the words typed, with each line, with the answer as it is written. While the
// person writes in the card, or reads its end, the stream scrolls just enough to keep the field and the newest words
// in view, above a phone's keyboard. The logic of a thread's useFollow (follow.ts), applied to one card of a longer
// page: only the person's own gesture lets go (they scrolled the card's end out of sight), and coming back to the end,
// or writing again, takes it up again. It only ever scrolls down, never against a scroll the person is making.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Room kept under the card's end, so it never sits flush on the keyboard or the screen's edge. */
export const END_ROOM = 14
/** The end counts as read while it is this close to showing whole. */
export const END_STICK = 72

/** How far the scroller must go down for `end` (its bottom, from the viewport's top) to show above `floor` (the
 *  lowest visible line: the scroller's own bottom or the keyboard's top). 0: it shows already. */
export const scrollNeeded = (end: number, floor: number, room = END_ROOM) => Math.max(0, Math.ceil(end + room - floor))

/** The end is where the eyes are: on screen (not above the top), whole or nearly. */
export const endInSight = (end: number, top: number, floor: number, stick = END_STICK) => end > top + 24 && end <= floor + stick

/**
 * Keeps `end` (the end of the card: its thread and its field) in view inside the page's scroller while `on`. `grow`: a key that
 * changes when the card gets taller (followed at render, on top of the size observer).
 */
export function useEndInView(card: RefObject<HTMLElement | null>, end: RefObject<HTMLElement | null>, on: boolean, grow?: unknown) {
  const s = useRef({ away: false, atEnd: false, touching: false, moved: false, until: 0, gliding: false, stop: () => undefined as void })
  const pinRef = useRef<() => void>(() => undefined)

  useEffect(() => {
    const el = card.current
    const foot = end.current
    const scroller = el?.closest<HTMLElement>('[data-scroll]') ?? null
    if (!on || !el || !foot || !scroller) return
    const st = s.current
    const vv = window.visualViewport
    const floor = () => Math.min(scroller.getBoundingClientRect().bottom, vv ? vv.offsetTop + vv.height : window.innerHeight)
    const top = () => Math.max(scroller.getBoundingClientRect().top, vv?.offsetTop ?? 0)
    const writing = () => !!document.activeElement && foot.contains(document.activeElement)
    const sight = () => endInSight(foot.getBoundingClientRect().bottom, top(), floor())
    st.atEnd = sight()

    const glide = () => {
      if (st.gliding) return
      st.gliding = true
      let stopped = false
      const until = Date.now() + 900
      st.stop = () => void (stopped = true)
      const tick = () => {
        const d = scrollNeeded(foot.getBoundingClientRect().bottom, floor())
        if (stopped || !foot.isConnected || d < 1 || Date.now() > until) {
          if (!stopped && foot.isConnected && d >= 1) scroller.scrollTop += d
          st.gliding = false
          st.atEnd = sight()
          return
        }
        // Soft at both ends, never more than 90 px a frame (follow.ts glide).
        scroller.scrollTop += Math.min(d, 90, Math.max(2, d * 0.22))
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    }
    let later: ReturnType<typeof setTimeout> | undefined
    const pin = () => {
      if (!foot.isConnected || st.away) return
      // The finger is on the page, or its scroll still glides: looked at again once it has come to rest.
      if (st.touching || Date.now() < st.until) {
        clearTimeout(later)
        later = setTimeout(pin, Math.max(120, st.until - Date.now() + 40))
        return
      }
      if (!writing() && !st.atEnd) return
      const d = scrollNeeded(foot.getBoundingClientRect().bottom, floor())
      if (d < 1) return void (st.atEnd = true)
      // A word, a line of text: followed at once, frame by frame with what grows. A whole bubble: a short glide.
      if (d <= 40 || reduced()) { scroller.scrollTop += d; st.atEnd = true } else glide()
    }
    pinRef.current = pin

    const down = () => { st.touching = true; st.moved = false; st.stop() }
    const move = () => { st.touching = true; st.moved = true; st.stop() }
    // A finger that slid leaves the page gliding for a moment; a tap does not.
    const up = () => { st.touching = false; st.until = st.moved ? Date.now() + 1200 : 0 }
    // A tap in the card (a choice, a link, the field): the person is at this card, however they came to it.
    const tapped = () => { st.away = false; st.atEnd = sight() }
    const wheel = () => { st.stop(); st.until = Date.now() + 400 }
    const key = (e: KeyboardEvent) => { if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key) && !foot.contains(e.target as Node)) st.until = Date.now() + 600 }
    const onScroll = () => {
      const seen = sight()
      // Only the person's own scroll lets go of the end, or takes it up again; ours and the page's growth do not.
      if (st.touching || Date.now() < st.until) st.away = !seen
      if (!st.gliding) st.atEnd = seen
    }
    // The person writes (or put the caret in the field): they are here, whatever they scrolled to before.
    const here = () => { st.away = false; st.until = 0; requestAnimationFrame(pin) }
    // Only what grows at the end is followed (the thread, the field): the announcement told again, or the dial opening
    // at the top of the card, never move the page under the person.
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => pin()) : null
    ro?.observe(foot)
    const keyboard = () => { if (writing()) pin() }
    scroller.addEventListener('touchstart', down, { passive: true })
    scroller.addEventListener('touchmove', move, { passive: true })
    scroller.addEventListener('touchend', up, { passive: true })
    scroller.addEventListener('touchcancel', up, { passive: true })
    scroller.addEventListener('wheel', wheel, { passive: true })
    scroller.addEventListener('keydown', key)
    scroller.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('pointerdown', tapped, { passive: true })
    foot.addEventListener('focusin', here)
    foot.addEventListener('input', here)
    // The keyboard comes up (the visible part shrinks): the field stays above it.
    vv?.addEventListener('resize', keyboard)
    vv?.addEventListener('scroll', keyboard)
    return () => {
      st.stop()
      clearTimeout(later)
      el.removeEventListener('pointerdown', tapped)
      pinRef.current = () => undefined
      ro?.disconnect()
      scroller.removeEventListener('touchstart', down)
      scroller.removeEventListener('touchmove', move)
      scroller.removeEventListener('touchend', up)
      scroller.removeEventListener('touchcancel', up)
      scroller.removeEventListener('wheel', wheel)
      scroller.removeEventListener('keydown', key)
      scroller.removeEventListener('scroll', onScroll)
      foot.removeEventListener('focusin', here)
      foot.removeEventListener('input', here)
      vv?.removeEventListener('resize', keyboard)
      vv?.removeEventListener('scroll', keyboard)
    }
  }, [card, end, on])

  // What the card knows makes it taller (a line, the answer starting): followed before the frame is painted.
  useLayoutEffect(() => { pinRef.current() }, [grow])
}
