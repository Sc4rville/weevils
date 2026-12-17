// The side bar's finger gestures (main.tsx SideBar and its edge swipe), only on a deliberate swipe (2026-12-17, the
// owner on his phone: « elle se ferme et s'ouvre au moindre mouvement latéral »). The direction is decided early:
// a finger that goes mostly up or down is a scroll and the bar ignores that touch to its end; a sideways swipe counts
// only past a clear distance and at a clear angle, and nothing moves before that. What scrolls sideways itself (a row,
// a code block) keeps its own swipe. On release the bar settles by how far and how fast it went, once.
import { animate, type MotionValue, type Transition } from 'motion/react'
import { EDGE_SWIPE_PX } from './swipe.ts'

/** Before anything moves: vertical past this is a scroll (the bar is out of it for the whole touch). */
export const LOCK_PX = 12
/** A swipe counts past this distance… */
export const SWIPE_PX = 60
/** …and only when it is at least this many times more sideways than up or down. */
export const ANGLE = 2
/** The edge a swipe opens the bar from (wider swipes from inside the screen are left to the screen). */
export const EDGE_PX = EDGE_SWIPE_PX

/** What a touch is so far: a scroll, a sideways swipe, or not decided yet. */
export function intent(dx: number, dy: number): 'scroll' | 'swipe' | null {
  if (Math.abs(dy) > LOCK_PX && Math.abs(dy) >= Math.abs(dx)) return 'scroll'
  if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) >= ANGLE * Math.abs(dy)) return 'swipe'
  return null
}

/** A strip pulled down (the conversation opened last over weevboss, weevboss over a conversation): only past this
 *  distance and mostly downwards; a tap stays a tap (under 10 px), anything between is nothing. */
export const PULL_PX = 24
export const pulls = (dx: number, dy: number) => dy >= PULL_PX && dy >= ANGLE * Math.abs(dx)

/** Where a closing drag settles: closed past 38 % of the bar (never under 110 px), or on a real fling leftwards. */
export const closes = (offset: number, velocity: number, width: number) => offset < -Math.max(110, width * 0.38) || (velocity < -600 && offset < -40)

/** Something under the finger that scrolls sideways itself: its swipe is its own. */
export function scrollsSideways(el: Element | null): boolean {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true
  }
  return false
}

/** One touch on the open bar: a deliberate leftward swipe drags it (the screen it pushes follows, main.tsx
 *  useSidePush) and settles it on release; anything else leaves it still. `dragged` tells a tap from a drag. */
export function followClose(e: TouchEvent, o: { x: MotionValue<number | string>; width: number; close: () => void; dragged: () => void; settle: Transition }) {
  const t0 = e.touches[0]
  if (!t0 || e.touches.length > 1 || scrollsSideways(e.target as Element | null)) return
  const x0 = t0.clientX
  const y0 = t0.clientY
  let state: 'scroll' | 'swipe' | null = null
  let from = 0
  let last = { x: x0, t: performance.now() }
  let speed = 0
  const move = (ev: TouchEvent) => {
    const t = ev.touches[0]
    if (!t || state === 'scroll') return
    const dx = t.clientX - x0
    const dy = t.clientY - y0
    if (!state) {
      state = intent(dx, dy)
      if (state === 'swipe' && dx > 0) state = 'scroll' // rightwards on an open bar: nothing to do
      if (state !== 'swipe') return
      from = dx // it starts moving from here: no jump by the distance it took to decide
      o.dragged()
    }
    const now = performance.now()
    speed = ((t.clientX - last.x) / Math.max(1, now - last.t)) * 1000
    last = { x: t.clientX, t: now }
    o.x.set(Math.min(0, dx - from))
  }
  const end = () => {
    removeEventListener('touchmove', move)
    removeEventListener('touchend', end)
    removeEventListener('touchcancel', end)
    if (state !== 'swipe') return
    const offset = Number(o.x.get()) || 0
    if (closes(offset, speed, o.width)) o.close()
    else void animate(o.x as MotionValue<number>, 0, o.settle)
  }
  addEventListener('touchmove', move, { passive: true })
  addEventListener('touchend', end)
  addEventListener('touchcancel', end)
}

/** The edge swipe that opens the bar: from the screen's left edge, a deliberate rightward swipe; a scroll never. */
export function followOpen(e: TouchEvent, open: () => void, allowed: () => boolean) {
  const t0 = e.touches[0]
  if (!t0 || e.touches.length > 1 || t0.clientX > EDGE_PX || !allowed()) return
  const x0 = t0.clientX
  const y0 = t0.clientY
  const move = (ev: TouchEvent) => {
    const t = ev.touches[0]
    if (!t) return
    const s = intent(t.clientX - x0, t.clientY - y0)
    if (!s) return
    stop()
    if (s === 'swipe' && t.clientX > x0) open()
  }
  const stop = () => {
    removeEventListener('touchmove', move)
    removeEventListener('touchend', stop)
    removeEventListener('touchcancel', stop)
  }
  addEventListener('touchmove', move, { passive: true })
  addEventListener('touchend', stop)
  addEventListener('touchcancel', stop)
}
