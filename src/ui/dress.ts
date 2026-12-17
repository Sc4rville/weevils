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

/** Cells of a 7 × 7 pixel grid (3 units each, from 1.5) as one path: « X » is a lit pixel. */
function pix(rows: string[]): Drawing {
  let d = ''
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (c === 'X') d += `M${1.5 + x * 3} ${1.5 + y * 3}h3v3h-3z` }))
  return { parts: [{ d }], fill: true }
}
/** The same part turned n times around the centre (a star's rays, petals, lobes). */
const around = (d: string, n: number, from = 0): Part[] => Array.from({ length: n }, (_, i) => ({ d, rot: from + (360 / n) * i }))

export const DRESS: Partial<Record<Theme, Dress>> = {
  // Art déco: a fine gold line, sharp ends; the star is a sunburst around a diamond, + carries a diamond, send has a
  // stepped double head, the mic its grille.
  deco: {
    w: 1.75, cap: 'butt', join: 'miter',
    icons: {
      star: 'M12 8.6l3.4 3.4-3.4 3.4-3.4-3.4zM12 1.5v5.2M12 17.3v5.2M1.5 12h5.2M17.3 12h5.2M4.6 4.6l3.7 3.7M15.7 15.7l3.7 3.7M19.4 4.6l-3.7 3.7M8.3 15.7l-3.7 3.7',
      arrow: 'M12 21V4M5.5 10.5L12 4l6.5 6.5M8.5 14L12 10.5l3.5 3.5',
      plus: 'M12 2.5v6M12 15.5v6M2.5 12h6M15.5 12h6M12 8.5l3.5 3.5-3.5 3.5-3.5-3.5z',
      mic: 'M9 3h6v10H9zM9 6.3h6M9 9.6h6M5 10v6h14v-6M12 16v5M8 21h8',
      chevron: 'M5 16l7-7 7 7M9 16l3-3 3 3',
      search: 'M4 4h11v11H4zM6.5 6.5h6v6h-6zM15 15l5.5 5.5',
    },
  },
  // Tableau noir: written by hand in chalk, round ends, every line a little off true.
  chalkboard: {
    w: 2.4, cap: 'round', join: 'round',
    icons: {
      star: 'M12.3 3.2c-.4 5.8.3 11.6-.5 17.6M4.6 7.9c5 2.6 10.2 5.4 15 8.3M4.1 16.3c5.3-2.7 10.4-6 15.6-8.6',
      arrow: 'M12.2 20.5c-.3-5-.1-10.2.1-15.3M5.3 11.6c2.4-2.2 4.4-4.4 6.9-6.6 2.2 2.4 4.5 4.6 6.6 6.9',
      plus: 'M12.3 4.2c-.5 5.2-.2 10.4-.6 15.7M4.3 12.4c5.2-.6 10.5-.3 15.6-.8',
      chevron: 'M5.3 15.2c2.3-2.3 4.5-4.6 6.8-7 2.3 2.4 4.6 4.6 6.7 7.1',
      close: 'M5.4 5.2c4.4 4.3 8.8 9.2 13.2 13.6M18.7 5.5C14.2 9.8 9.6 14.4 5.2 18.9',
      check: 'M4.3 12.9c1.7 1.5 3.3 3.2 4.8 4.8 3.6-3.9 7.2-7.6 10.8-11.3',
      search: 'M10.5 4.2c3.5-.2 6 2.4 6 5.9s-2.6 6.2-6 6.1-6.2-2.6-6.1-6.1 2.5-5.8 6.1-5.9zM15 15.3l5.3 5.2',
      mic: 'M9.2 3.4c2-.2 3.8-.1 5.7 0 .2 3.2.1 6.4 0 9.6-1.9.2-3.8.1-5.7 0-.1-3.2-.2-6.4 0-9.6zM5.3 10.2c-.2 2-.1 4 .1 5.9 4.4.2 9 .1 13.4-.1.2-1.9.1-3.9-.1-5.8M12 16.2v4.6M8.2 20.9c2.6-.2 5.1-.2 7.7 0',
      stop: 'M6.2 6.1c3.9-.3 7.8-.2 11.7 0 .2 3.9.1 7.9-.1 11.8-3.9.2-7.8.2-11.7 0-.2-3.9-.2-7.9.1-11.8z',
    },
  },
  // Atlas: an engraver's fine line, round; the star is a compass rose, send a fletched arrow, search a loupe.
  atlas: {
    w: 1.75, cap: 'round', join: 'round',
    icons: {
      star: 'M12 2.5l2.2 7.3 7.3 2.2-7.3 2.2-2.2 7.3-2.2-7.3L2.5 12l7.3-2.2zM6.3 6.3l2.4 2.4M17.7 6.3l-2.4 2.4M6.3 17.7l2.4-2.4M17.7 17.7l-2.4-2.4',
      arrow: 'M12 21V4M7 9.5L12 4l5 5.5M9.5 21.5l2.5-2.5 2.5 2.5M9.5 18.5L12 16l2.5 2.5',
      search: 'M10.5 3.5a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM15.5 15.5l5 5',
      mic: 'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7',
      plus: 'M12 4v16M4 12h16M12 10.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z',
    },
  },
  // Cathodique: the terminal's own pixels, sharp, on a 7 × 7 grid.
  crt: {
    w: 3, cap: 'square', join: 'miter', crisp: true,
    icons: {
      star: pix(['X..X..X', '.X.X.X.', '..XXX..', 'XXXXXXX', '..XXX..', '.X.X.X.', 'X..X..X']),
      arrow: pix(['...X...', '..XXX..', '.X.X.X.', 'X..X..X', '...X...', '...X...', '...X...']),
      chevron: pix(['.......', '...X...', '..X.X..', '.X...X.', 'X.....X', '.......', '.......']),
      plus: pix(['...X...', '...X...', '...X...', 'XXXXXXX', '...X...', '...X...', '...X...']),
      close: pix(['X.....X', '.X...X.', '..X.X..', '...X...', '..X.X..', '.X...X.', 'X.....X']),
      check: pix(['.......', '......X', '.....X.', 'X...X..', '.X.X...', '..X....', '.......']),
      search: pix(['XXXX...', 'X..X...', 'X..X...', 'XXXX...', '....X..', '.....X.', '......X']),
      mic: pix(['..XXX..', '..XXX..', 'X.XXX.X', 'X.....X', '.XXXXX.', '...X...', '.XXXXX.']),
      stop: pix(['.......', '.XXXXX.', '.X...X.', '.X...X.', '.X...X.', '.XXXXX.', '.......']),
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
  // Départs: the station's signs, heavy and square; send is the solid arrow of a sign, + and the star solid too.
  departures: {
    w: 3, cap: 'square', join: 'miter',
    icons: {
      star: { parts: [{ d: 'M10.4 2h3.2v20h-3.2z' }, { d: 'M10.4 2h3.2v20h-3.2z', rot: 60 }, { d: 'M10.4 2h3.2v20h-3.2z', rot: 120 }], fill: true },
      arrow: { parts: [{ d: 'M12 2.5l8.5 8.5h-5.6v10.5H9.1V11H3.5z' }], fill: true },
      plus: { parts: [{ d: 'M10.4 3h3.2v7.4H21v3.2h-7.4V21h-3.2v-7.4H3v-3.2h7.4z' }], fill: true },
      stop: { parts: [{ d: 'M5.5 5.5h13v13h-13z' }], fill: true },
    },
  },
  // Papier journal: a hairline, cut flat; the star is the printer's asterisk (six teardrops), send a long thin arrow.
  newsprint: {
    w: 1.5, cap: 'butt', join: 'miter',
    icons: {
      star: { parts: around('M12 11.4c-1.1-2.6-1.7-5.3-1.2-7.2.3-1 .7-1.5 1.2-1.5s.9.5 1.2 1.5c.5 1.9-.1 4.6-1.2 7.2z', 6), fill: true },
      arrow: 'M12 21.5V3M8 7.5L12 3l4 4.5',
      search: 'M10 3.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM14.8 14.8L21 21',
      mic: 'M9.5 3.5h5v9.5h-5zM9.5 6.5h5M9.5 9.5h5M6 10.5c0 3.5 2.5 5.5 6 5.5s6-2 6-5.5M12 16v5M8.5 21h7',
    },
  },
  // Blueprint: a drafting pen, fine and round; the star is a draughtsman's centre mark, a cross through a circle.
  blueprint: {
    w: 1.5, cap: 'round', join: 'round',
    icons: {
      star: 'M12 2v6.2M12 15.8V22M2 12h6.2M15.8 12H22M12 8.2a3.8 3.8 0 1 1 0 7.6 3.8 3.8 0 0 1 0-7.6z',
      plus: 'M12 3.5v17M3.5 12h17M12 10.5v3M10.5 12h3',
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
  // Sea glass: soft, rounded, worn smooth; the star is a pebble-round asterisk.
  seaglass: {
    w: 2.75, cap: 'round', join: 'round',
    icons: {
      star: 'M12 4.5v15M5.5 8.25l13 7.5M5.5 15.75l13-7.5',
    },
  },
  // The worlds (src/ui/worlds.css): each draws the whole set in its own line, and none redraws a sign. The asterisk
  // that turns while something works stays weevils' own in all of them: it is what says weevils there.
  swiss: { w: 2.5, cap: 'butt', join: 'miter', icons: {} },
  paper: { w: 1.6, cap: 'round', join: 'round', icons: {} },
  console: { w: 1.5, cap: 'square', join: 'miter', icons: {} },
  aurora: { w: 1.75, cap: 'round', join: 'round', icons: {} },
  frost: { w: 1.75, cap: 'round', join: 'round', icons: {} },
  mist: { w: 1.75, cap: 'round', join: 'round', icons: {} },
  glade: { w: 1.75, cap: 'round', join: 'round', icons: {} },
  floe: { w: 1.75, cap: 'round', join: 'round', icons: {} },
  orbit: { w: 1.75, cap: 'round', join: 'round', icons: {} },
  arcade: { w: 3, cap: 'round', join: 'round', icons: {} },
  ribbon: { w: 1.75, cap: 'round', join: 'round', icons: {} },
  toy: { w: 3, cap: 'round', join: 'round', icons: {} },
  // 2003: every sign a 16 × 16 GIF (src/ui/y2003/px); the line below only draws the moment before the sheet arrives.
  y2003: { w: 2.5, cap: 'square', join: 'miter', crisp: true, bitmap: true, icons: {} },
}

/** The worlds: themes that change the shape of things (src/ui/worlds.css) and keep weevils' own signs. */
export const WORLDS: Theme[] = ['swiss', 'paper', 'console', 'aurora', 'frost', 'mist', 'glade', 'floe', 'orbit', 'arcade', 'ribbon', 'toy']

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
