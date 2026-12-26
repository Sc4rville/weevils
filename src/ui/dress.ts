// The dressed themes (docs/themes.md « Dress »): the same weevils, the same layout and square rule, in another
// outfit. A theme dresses its icons here (how the line is drawn, and its own drawing of the signs that carry the most
// character: the working star first, then send, +, ×, the chevron, the search and the mic); its typeface, label
// style and small details live in src/ui/dress.css. Nothing is laid over the content, ever (2026-12-02: « c pas une
// interface ca c du vandalisme »).
import { useSyncExternalStore } from 'react'
import type { IconName } from './icons'
import type { Theme } from './app-context'

/** One stroke or shape of a drawing, turned around the grid's centre (degrees) when it says so. */
export type Part = { d: string; rot?: number }
/** A sign drawn for a theme: parts in its stroke, or filled shapes (`fill`, pixels and brush strokes). */
export type Drawing = { parts: Part[]; fill?: boolean }
export type Dress = {
  /** The line: its width on the 24 grid, its ends and its corners. */
  w: number
  cap: 'square' | 'round' | 'butt'
  join: 'miter' | 'round'
  /** Pixel icons: edges kept sharp. */
  crisp?: boolean
  /** Signs drawn as bitmaps, not vectors (the 2003 theme, src/ui/y2003/CHALLENGE.md): every icon is a GIF its sheet
   *  puts in place, the star sky is plain elements instead of a canvas, and the app's motion is instant. */
  bitmap?: boolean
  icons: Partial<Record<IconName, string | Drawing>>
}

/** The same part turned n times around the centre (a star's rays, petals, lobes). */
const around = (d: string, n: number, from = 0): Part[] => Array.from({ length: n }, (_, i) => ({ d, rot: from + (360 / n) * i }))

// Voxel Vale draws on a two-unit grid. Filled steps stay square when a sign turns.
const pixels = (d: string): Drawing => ({ fill: true, parts: [{ d }] })
const peak = pixels('M2 14h2v-2h2v-2h2V8h2V6h4v2h2v2h2v2h2v2h2v4h-4v-2h-2v-2h-2v-2h-4v2H8v2H6v2H2z')

export const DRESS: Partial<Record<Theme, Dress>> = {
  voxelvale: {
    w: 2.5, cap: 'square', join: 'miter', crisp: true,
    icons: {
      star: pixels('M10 0h4v6h2v2h2v2h6v4h-6v2h-2v2h-2v6h-4v-6H8v-2H6v-2H0v-4h6V8h2V6h2z'),
      arrow: pixels('M10 2h4v2h2v2h2v2h2v2h2v4h-4v-2h-2v-2h-2v12h-4V10H8v2H6v2H2v-4h2V8h2V6h2V4h2z'),
      chevron: peak,
      earlier: peak,
      plus: pixels('M10 2h4v8h8v4h-8v8h-4v-8H2v-4h8z'),
      close: { parts: around('M4 4h4v2h2v2h2v4H8v-2H6V8H4z', 4), fill: true },
      agents: pixels('M2 4h20v4H2zM2 10h16v4H2zM2 16h20v4H2z'),
      mic: pixels('M10 2h4v2h2v8h-2v2h-4v-2H8V4h2zM4 8h2v6h2v2h8v-2h2V8h2v8h-2v2h-4v2h4v2H6v-2h4v-2H6v-2H4z'),
      search: pixels('M6 2h8v2h2v2h2v8h-2v2h2v2h2v2h2v2h-4v-2h-2v-2h-2v-2H6v-2H4v-2H2V6h2V4h2zM6 6v6h8V6z'),
      check: pixels('M2 10h4v2h2v2h2v-2h2v-2h2V8h2V6h2V4h4v4h-2v2h-2v2h-2v2h-2v2h-2v2h-2v2H8v-2H6v-2H4v-2H2z'),
    },
  },
  // Estampe: a brush line, thick and round; the star is three tapered strokes of the brush.
  woodblock: {
    w: 2.75, cap: 'round', join: 'round',
    icons: {
      star: { parts: around('M12 2.2c1.5 3.2 1.7 15.6 0 19.6-1.7-4-1.5-16.4 0-19.6z', 3), fill: true },
      arrow: 'M12 20.5C12 15 11.6 9 12 4.5M5.5 11C8 9 10 7 12 4.5c2 2.5 4 4.5 6.5 6.5',
      plus: 'M12 4c.3 5 .3 11 0 16M4 12.3c5-.4 11-.4 16 0',
      close: 'M5.5 5.2c4.6 4.2 8.6 9 13 13.6M18.6 5.4c-4.5 4.4-8.7 8.8-13.1 13.4',
      chevron: 'M5 15.4c2.6-2 4.8-4.6 7-7.2 2.2 2.6 4.4 5.2 7 7.2',
    },
  },
  // Film stock: the projector's glint for a star, a four-point flare.
  film: {
    w: 2.25, cap: 'butt', join: 'miter',
    icons: {
      star: { parts: [{ d: 'M12 1.5c.7 5.8 2.7 9.8 10.5 10.5-7.8.7-9.8 4.7-10.5 10.5-.7-5.8-2.7-9.8-10.5-10.5 7.8-.7 9.8-4.7 10.5-10.5z' }], fill: true },
    },
  },
  // Kiln: a potter's stamp, six petals pressed in the clay.
  kiln: {
    w: 2.25, cap: 'round', join: 'round',
    icons: {
      star: { parts: around('M12 11.2c-1.9-1.9-2.4-5.3 0-8 2.4 2.7 1.9 6.1 0 8z', 6) },
    },
  },
  // Velvet: a sharp eight-pointed star, embroidered in gold thread.
  velvet: {
    w: 2, cap: 'round', join: 'round',
    icons: {
      star: { parts: [{ d: 'M12.00 1.50L13.61 8.12L19.42 4.58L15.88 10.39L22.50 12.00L15.88 13.61L19.42 19.42L13.61 15.88L12.00 22.50L10.39 15.88L4.58 19.42L8.12 13.61L1.50 12.00L8.12 10.39L4.58 4.58L10.39 8.12z' }], fill: true },
    },
  },
  // The worlds (src/ui/worlds.css): each draws the whole set in its own line, and none redraws a sign. The asterisk
  // that turns while something works stays weevils' own in all of them: it is what says weevils there.
  swiss: { w: 2.5, cap: 'butt', join: 'miter', icons: {} },
  console: { w: 1.5, cap: 'square', join: 'miter', icons: {} },
  aurora: { w: 1.75, cap: 'round', join: 'round', icons: {} },
  frost: { w: 1.75, cap: 'round', join: 'round', icons: {} },
  mist: { w: 1.75, cap: 'round', join: 'round', icons: {} },
  glade: { w: 1.75, cap: 'round', join: 'round', icons: {} },
  arcade: { w: 3, cap: 'round', join: 'round', icons: {} },
  toy: { w: 3, cap: 'round', join: 'round', icons: {} },
  // 2003: every sign a 16 × 16 GIF (src/ui/y2003/px); the line below only draws the moment before the sheet arrives.
  y2003: { w: 2.5, cap: 'square', join: 'miter', crisp: true, bitmap: true, icons: {} },
}

/** The worlds: themes that change the shape of things (src/ui/worlds.css) and keep weevils' own signs. */
export const WORLDS: Theme[] = ['swiss', 'console', 'aurora', 'frost', 'mist', 'glade', 'arcade', 'toy']

/** A theme's dress by what the page wears: the dark half of a pick (`frost-dark`, app-context.tsx wornTheme) is
 *  dressed like its pick. */
export const dressOf = (worn: string | undefined): Dress | undefined => (worn ? DRESS[worn.replace(/-dark$/, '') as Theme] : undefined)

/** A sign as the theme draws it: its own drawing, or the set's line as one part. */
export function drawn(name: IconName, base: string, theme: string | undefined): Drawing {
  const own = dressOf(theme)?.icons[name]
  if (!own) return { parts: [{ d: base }] }
  return typeof own === 'string' ? { parts: [{ d: own }] } : own
}

// The theme the page wears (<html data-theme>), followed by every icon on screen through one observer.
const listeners = new Set<() => void>()
let watching = false
function subscribe(fn: () => void) {
  listeners.add(fn)
  if (!watching && typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
    watching = true
    new MutationObserver(() => { for (const l of listeners) l() }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  }
  return () => { listeners.delete(fn) }
}
const read = () => (typeof document === 'undefined' ? undefined : document.documentElement.dataset.theme)

export function useWorn(): string | undefined {
  return useSyncExternalStore(subscribe, read, () => undefined)
}
