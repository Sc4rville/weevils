// Where side talks stand on a computer (docs/next-interaction.md « follow, find, talk aside »): tiled beside weevboss's
// thread, the way a tiling window manager lays windows out, with nothing but colour between them. The thread keeps its
// column on the left; the talks share the rest, each new one splitting the last in two, across the longer side (a tall
// room is cut top and bottom, a wide one left and right). One talk: the right half; two: stacked; three: the second
// half cut again; and so on. Only geometry here: side-talk.tsx draws the panes, main.tsx narrows the stage.
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Transition } from 'motion/react'

export interface Rect { x: number; y: number; w: number; h: number }
/** A tile, and the side its pane comes in from and leaves by (the outer side of the cut that made it). */
export interface Tile extends Rect { from: 'right' | 'bottom' }

/** The width the talks take on a screen `w` wide with `open` of them: what the thread's column leaves. The thread keeps
 *  half the screen beside one talk and 40 % beside more (they need the room more than its margins do), never under
 *  500 px (its reading width) nor over 820 px (more would only widen its margins). */
export function talkWidth(w: number, open: number): number {
  if (open <= 0) return 0
  const main = Math.round(Math.min(820, Math.max(500, w * (open === 1 ? 0.5 : 0.4))))
  return Math.max(0, w - main)
}

/** `n` tiles in `r`: each one takes the first half of what is left, cut across its longer side; the last takes all
 *  that remains. */
export function tile(n: number, r: Rect): Tile[] {
  const out: Tile[] = []
  let left: Rect = r
  let from: Tile['from'] = 'right'
  for (let i = 0; i < n; i++) {
    if (i === n - 1) { out.push({ ...left, from }); break }
    if (left.w > left.h * 1.15) {
      const a = Math.round(left.w / 2)
      out.push({ x: left.x, y: left.y, w: a, h: left.h, from })
      left = { x: left.x + a, y: left.y, w: left.w - a, h: left.h }
      from = 'right'
    } else {
      const a = Math.round(left.h / 2)
      out.push({ x: left.x, y: left.y, w: left.w, h: a, from })
      left = { x: left.x, y: left.y + a, w: left.w, h: left.h - a }
      from = 'bottom'
    }
  }
  return out
}

/** How many talks a screen `w` × `h` holds open at once: one on a phone (a pane at a time); on a computer as many as
 *  keep every tile comfortable to read and write in (400 × 320 px, its box to write in as roomy as the thread's), four
 *  at most: a narrow window gets fewer talks rather than cramped ones. */
export const ROOMY = { w: 400, h: 320 }
export function roomFor(w: number, h: number, wide: boolean): number {
  if (!wide) return 1
  let n = 1
  while (n < 4 && tile(n + 1, { x: 0, y: 0, w: talkWidth(w, n + 1), h }).every((t) => t.w >= ROOMY.w && t.h >= ROOMY.h)) n++
  return n
}

/** One move for everything that shifts as talks open and close (the thread's column and every pane), so their shared
 *  edges travel together: a long ease that starts gently and settles softly, no bounce (a spring's first frame jumped
 *  most of the way). */
export const TILE: Transition = { type: 'tween', duration: 0.56, ease: [0.32, 0.72, 0, 1] }

// ------------------------------------------------------------------ the screen

const WIDE = '(min-width: 760px) and (pointer: fine)'
const mq = () => (typeof matchMedia === 'undefined' ? null : matchMedia(WIDE))
/** A computer's screen (a mouse, room for a thread and talks side by side), else a phone's. */
export const isWide = () => mq()?.matches ?? false
export function useWide(): boolean {
  return useSyncExternalStore((f) => {
    const m = mq()
    m?.addEventListener('change', f)
    return () => m?.removeEventListener('change', f)
  }, isWide)
}

/** The window's size, followed. */
export function useWindowSize(): { w: number; h: number } {
  const [s, setS] = useState(() => ({ w: typeof innerWidth === 'number' ? innerWidth : 1280, h: typeof innerHeight === 'number' ? innerHeight : 800 }))
  useEffect(() => {
    const read = () => setS({ w: innerWidth, h: innerHeight })
    addEventListener('resize', read)
    return () => removeEventListener('resize', read)
  }, [])
  return s
}
