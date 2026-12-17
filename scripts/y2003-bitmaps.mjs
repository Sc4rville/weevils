#!/usr/bin/env node
// The 2003 theme's bitmaps (src/ui/y2003/CHALLENGE.md): every icon, reaction and sprite it wears, drawn here as rows of
// pixels and written as GIF89a files (1989: one palette per image, one transparent colour, frame loops), the way a
// 2003 product shipped its art. Run it after changing a drawing: `node scripts/y2003-bitmaps.mjs`; `--check` only
// compares what it would write with what is in src/ui/y2003/px (test/theme-2003.test.ts runs that).
//
// Drawings are 16 × 16 unless said otherwise. One character per pixel: '.' is transparent, the others are the
// palette below. Shapes that are hard to draw by hand (the weevils mark, the turning star, rings) are computed from
// geometry and then kept as plain pixels; the few icons not drawn by hand are the app's own vector icon rasterised
// once at 16 px with hard edges (no smoothing), in ink.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const ROOT = path.resolve(import.meta.dirname, '..')
const OUT = path.join(ROOT, 'src', 'ui', 'y2003', 'px')

// ------------------------------------------------------------------ palette

const PAL = {
  k: '#000033', // ink
  d: '#4C4870', // bevel dark
  s: '#9C98B8', // bevel shadow
  f: '#E3E1EE', // face
  w: '#FFFFFF',
  v: '#6633CC', // weevils violet
  V: '#9966FF',
  l: '#CCCCFF', // lilac
  g: '#008000', // working green
  G: '#66CC33',
  L: '#99FF33', // lime, the star on a title bar
  h: '#003300', // the lime star's outline
  y: '#FFCC00',
  Y: '#FFFF99',
  o: '#FF9900',
  b: '#3366CC',
  B: '#99CCFF',
  r: '#CC3300',
  m: '#CC0099',
  M: '#FF99CC',
  n: '#996633',
  t: '#9F7AEA', // the logo's three tones (src/ui/weevil.tsx)
  u: '#49405F',
  e: '#211B2E',
}

// ------------------------------------------------------------------ GIF89a

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))

/** LZW for GIF: variable-width codes from minCode + 1 bits, cleared at 4096 (the same steps as any GIF encoder). */
function lzw(indices, minCode) {
  const out = [minCode]
  let block = []
  const flushBlock = (final) => {
    while (block.length >= 255 || (final && block.length)) {
      const n = Math.min(255, block.length)
      out.push(n, ...block.slice(0, n))
      block = block.slice(n)
    }
  }
  let cur = 0
  let shift = 0
  const clear = 1 << minCode
  const eoi = clear + 1
  let size = minCode + 1
  let next = eoi + 1
  let table = new Map()
  const emit = (code) => {
    cur |= code << shift
    shift += size
    while (shift >= 8) { block.push(cur & 0xff); cur >>= 8; shift -= 8; if (block.length >= 255) flushBlock(false) }
  }
  emit(clear)
  let prefix = indices[0]
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i]
    const key = (prefix << 8) | k
    const found = table.get(key)
    if (found !== undefined) { prefix = found; continue }
    emit(prefix)
    if (next === 4096) {
      emit(clear)
      table = new Map()
      size = minCode + 1
      next = eoi + 1
    } else {
      if (next >= 1 << size) size++
      table.set(key, next++)
    }
    prefix = k
  }
  emit(prefix)
  emit(eoi)
  if (shift > 0) block.push(cur & 0xff)
  flushBlock(true)
  out.push(0)
  return out
}

const u16 = (n) => [n & 0xff, (n >> 8) & 0xff]

/** frames: arrays of rows (same size); delays in hundredths of a second; loop: 0 forever, n times. */
function gif(frames, { delays = [], loop = 0, pal = PAL } = {}) {
  const h = frames[0].length
  const w = frames[0][0].length
  const used = [...new Set(frames.flatMap((f) => f.join('').split('')))].filter((c) => c !== '.').sort()
  for (const c of used) if (!pal[c]) throw new Error(`unknown colour '${c}'`)
  const transparent = frames.some((f) => f.some((r) => r.includes('.')))
  const colours = [...(transparent ? ['.'] : []), ...used]
  let bits = 1
  while (1 << bits < colours.length) bits++
  const size = 1 << bits
  const bytes = [...Buffer.from('GIF89a'), ...u16(w), ...u16(h), 0xf0 | (bits - 1), 0, 0]
  for (let i = 0; i < size; i++) bytes.push(...(colours[i] && colours[i] !== '.' ? hex(pal[colours[i]]) : [255, 255, 255]))
  if (frames.length > 1) bytes.push(0x21, 0xff, 0x0b, ...Buffer.from('NETSCAPE2.0'), 3, 1, ...u16(loop), 0)
  frames.forEach((f, n) => {
    if (f.length !== h || f.some((r) => r.length !== w)) throw new Error('frames of different sizes')
    if (frames.length > 1 || transparent) bytes.push(0x21, 0xf9, 4, (frames.length > 1 ? 2 << 2 : 0) | (transparent ? 1 : 0), ...u16(delays[n] ?? 10), 0, 0)
    bytes.push(0x2c, 0, 0, 0, 0, ...u16(w), ...u16(h), 0)
    const idx = f.join('').split('').map((c) => colours.indexOf(c))
    bytes.push(...lzw(idx, Math.max(2, bits)))
  })
  bytes.push(0x3b)
  return Buffer.from(bytes)
}

// ------------------------------------------------------------------ pixel tools

const blank = (w = 16, h = 16) => Array.from({ length: h }, () => Array(w).fill('.'))
const rows = (g) => g.map((r) => r.join(''))
const grid = (rs) => {
  const w = rs[0].length
  for (const r of rs) if (r.length !== w) throw new Error(`row « ${r} » is ${r.length} wide, not ${w}`)
  return rs.map((r) => r.split(''))
}
const put = (g, x, y, c) => { if (y >= 0 && y < g.length && x >= 0 && x < g[0].length) g[y][x] = c }
function rect(g, x, y, w, h, c) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) put(g, i, j, c) }
function frame(g, x, y, w, h, c) { rect(g, x, y, w, 1, c); rect(g, x, y + h - 1, w, 1, c); rect(g, x, y, 1, h, c); rect(g, x + w - 1, y, 1, h, c) }
/** Every pixel whose centre, sampled 4 × 4, is more than half inside `inside(x, y)`. */
function fill(g, inside, c) {
  for (let y = 0; y < g.length; y++)
    for (let x = 0; x < g[0].length; x++) {
      let n = 0
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (inside(x + (i + 0.5) / 4, y + (j + 0.5) / 4)) n++
      if (n > 8) g[y][x] = c
    }
}
const segDist = (px, py, x0, y0, x1, y1) => {
  const dx = x1 - x0
  const dy = y1 - y0
  const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(px - x0 - t * dx, py - y0 - t * dy)
}
const line = (g, x0, y0, x1, y1, wd, c) => fill(g, (x, y) => segDist(x, y, x0, y0, x1, y1) <= wd / 2, c)
const disc = (g, cx, cy, r, c) => fill(g, (x, y) => Math.hypot(x - cx, y - cy) <= r, c)
/** A ring between two radii, `skip(angle in degrees, 0 = right, clockwise)` leaves a gap. */
const ring = (g, cx, cy, r0, r1, c, skip = () => false) => fill(g, (x, y) => {
  const d = Math.hypot(x - cx, y - cy)
  const a = ((Math.atan2(y - cy, x - cx) * 180) / Math.PI + 360) % 360
  return d >= r0 && d <= r1 && !skip(a)
}, c)
function inPoly(pts, x, y) {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]
    const [xj, yj] = pts[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
const poly = (g, pts, c) => fill(g, (x, y) => inPoly(pts, x, y), c)
/** A 1px outline of colour `c` around every non-transparent pixel (4 neighbours), on transparent pixels only. */
function outline(g, c, diagonal = false) {
  const src = g.map((r) => [...r])
  const n = diagonal ? [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] : [[1, 0], [-1, 0], [0, 1], [0, -1]]
  for (let y = 0; y < g.length; y++)
    for (let x = 0; x < g[0].length; x++)
      if (src[y][x] === '.' && n.some(([i, j]) => src[y + j]?.[x + i] && src[y + j][x + i] !== '.')) g[y][x] = c
  return g
}
/** The same drawing turned a quarter clockwise, n times. */
function turn(rs, n) {
  let g = grid(rs)
  for (let k = 0; k < n; k++) g = g[0].map((_, x) => g.map((r) => r[x]).reverse())
  return rows(g)
}
/** A greyed button's icon, as 2003 drew it: the shape in shadow grey, a white copy one pixel down and right. */
function embossed(rs) {
  const g = grid(rs)
  const out = blank(g[0].length, g.length)
  for (let y = 0; y < g.length; y++) for (let x = 0; x < g[0].length; x++) if (g[y][x] !== '.' && g[y][x] !== 'w') put(out, x + 1, y + 1, 'w')
  for (let y = 0; y < g.length; y++) for (let x = 0; x < g[0].length; x++) if (g[y][x] !== '.' && g[y][x] !== 'w') out[y][x] = 's'
  return rows(out)
}
/** Each pixel as a block of n × n (sprites drawn at half size). */
const scale = (rs, n) => rs.flatMap((r) => Array(n).fill(r.split('').map((c) => c.repeat(n)).join('')))

// ------------------------------------------------------------------ icons drawn by hand

const HAND = {
  // A bin: its lid with a handle, ribs down its side (delete).
  trash: [
    '................',
    '......kkkk......',
    '.....k....k.....',
    '.kkkkkkkkkkkkkk.',
    '.kwwwwwwwwwwwsk.',
    '.kkkkkkkkkkkkkk.',
    '..kwfswfswfsdk..',
    '..kwfswfswfsdk..',
    '..kwfswfswfsdk..',
    '..kwfswfswfsdk..',
    '..kwfswfswfsdk..',
    '..kwfswfswfsdk..',
    '..kwfswfswfsdk..',
    '..kwfswfswfsdk..',
    '...kkkkkkkkkk...',
    '................',
  ],
  arrow: [
    '.......kk.......',
    '......kwvk......',
    '.....kwvvvk.....',
    '....kwvvvvvk....',
    '...kwvvvvvvvk...',
    '..kwvvvvvvvvvk..',
    '.kkkkkvvvvkkkkk.',
    '.....kwvvvk.....',
    '.....kwvvvk.....',
    '.....kwvvvk.....',
    '.....kwvvvk.....',
    '.....kwvvvk.....',
    '.....kwvvvk.....',
    '.....kwvvvk.....',
    '.....kkkkkk.....',
    '................',
  ],
  chevron: [
    '................',
    '................',
    '................',
    '................',
    '................',
    '.......kk.......',
    '......kkkk......',
    '.....kkkkkk.....',
    '....kkk..kkk....',
    '...kkk....kkk...',
    '..kkk......kkk..',
    '..kk........kk..',
    '................',
    '................',
    '................',
    '................',
  ],
  earlier: [
    '................',
    '................',
    '................',
    '..kkkkkkkkkkkk..',
    '................',
    '.......kk.......',
    '......kkkk......',
    '.....kkkkkk.....',
    '....kkk..kkk....',
    '...kkk....kkk...',
    '..kkk......kkk..',
    '..kk........kk..',
    '................',
    '................',
    '................',
    '................',
  ],
  check: [
    '................',
    '................',
    '................',
    '............kkk.',
    '...........kgggk',
    '..........kgggk.',
    '.kkk.....kgggk..',
    'kgggk...kgggk...',
    '.kgggk.kgggk....',
    '..kgggkgggk.....',
    '...kgggggk......',
    '....kgggk.......',
    '.....kkk........',
    '................',
    '................',
    '................',
  ],
  bulb: [
    '................',
    '.....kkkkkk.....',
    '....kYYYYYYk....',
    '...kYYwYYYYyk...',
    '...kYwYYYYYyk...',
    '...kYYYYYYYyk...',
    '...kYYYYYYYyk...',
    '....kYYYYYyk....',
    '.....kYYYyk.....',
    '.....kkkkkk.....',
    '.....kssssk.....',
    '.....kkkkkk.....',
    '.....kssssk.....',
    '......kkkk......',
    '................',
    '................',
  ],
  plus: [
    '................',
    '......kkkk......',
    '......kGgk......',
    '......kGgk......',
    '......kGgk......',
    '......kGgk......',
    '.kkkkkkGgkkkkkk.',
    '.kGGGGGGGGGGGGk.',
    '.kggggggggggggk.',
    '.kkkkkkGgkkkkkk.',
    '......kGgk......',
    '......kGgk......',
    '......kGgk......',
    '......kGgk......',
    '......kkkk......',
    '................',
  ],
  minus: [
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '.kkkkkkkkkkkkkk.',
    '.kVVVVVVVVVVVVk.',
    '.kvvvvvvvvvvvvk.',
    '.kkkkkkkkkkkkkk.',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  search: [
    '................',
    '...kkkkk........',
    '..kwBBBBk.......',
    '.kwBBBBBBk......',
    '.kBBBBBBBk......',
    '.kBBBBBBBk......',
    '.kBBBBBBBk......',
    '..kBBBBBk.......',
    '...kkkkkdd......',
    '.........ddd....',
    '..........ddd...',
    '...........ddd..',
    '............dd..',
    '................',
    '................',
    '................',
  ],
  aside: [
    '................',
    '.kkkkkkkkkkkkkk.',
    '.kwwwwwwwwwwwwk.',
    '.kwwwwwggwwwwwk.',
    '.kwwwwwggwwwwwk.',
    '.kwwwggggggwwwk.',
    '.kwwwggggggwwwk.',
    '.kwwwwwggwwwwwk.',
    '.kwwwwwggwwwwwk.',
    '.kwwwwwwwwwwwwk.',
    '.kkkkwwkkkkkkkk.',
    '....kwk.........',
    '....kk..........',
    '................',
    '................',
    '................',
  ],
  bubble: [
    '................',
    '.kkkkkkkkkkkkkk.',
    '.kwwwwwwwwwwwwk.',
    '.kwlllllllllllk.',
    '.kwlllllllllllk.',
    '.kwlllllllllllk.',
    '.kwlllllllllllk.',
    '.kwlllllllllllk.',
    '.kwlllllllllllk.',
    '.kllllllllllllk.',
    '.kkkkllkkkkkkkk.',
    '....klk.........',
    '....kk..........',
    '................',
    '................',
    '................',
  ],
  stop: [
    '................',
    '................',
    '................',
    '...kkkkkkkkkk...',
    '...ksssssssdk...',
    '...ksddddddsk...',
    '...ksddddddsk...',
    '...ksddddddsk...',
    '...ksddddddsk...',
    '...ksddddddsk...',
    '...ksddddddsk...',
    '...kddddddddk...',
    '...kkkkkkkkkk...',
    '................',
    '................',
    '................',
  ],
  close: [
    '................',
    '................',
    '..kk........kk..',
    '..kkk......kkk..',
    '...kkk....kkk...',
    '....kkk..kkk....',
    '.....kkkkkk.....',
    '......kkkk......',
    '......kkkk......',
    '.....kkkkkk.....',
    '....kkk..kkk....',
    '...kkk....kkk...',
    '..kkk......kkk..',
    '..kk........kk..',
    '................',
    '................',
  ],
  idle: [
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '...dddddddddd...',
    '...dddddddddd...',
    '................',
    '................',
    '................',
  ],
  pin: [
    '.....kkkkkk.....',
    '......kVvk......',
    '......kVvk......',
    '......kVvk......',
    '.....kVVvvk.....',
    '....kVVvvvvk....',
    '...kkkkkkkkkk...',
    '.......kk.......',
    '.......kk.......',
    '.......ss.......',
    '.......ss.......',
    '.......s........',
    '................',
    '................',
    '................',
    '................',
  ],
  bang: [
    '.......kk.......',
    '......kyyk......',
    '......kyyk......',
    '.....kyyyyk.....',
    '.....kykkyk.....',
    '....kyykkyyk....',
    '....kyykkyyk....',
    '...kyyykkyyyk...',
    '...kyyykkyyyk...',
    '..kyyyykkyyyyk..',
    '..kyyyyyyyyyyk..',
    '.kyyyyykkyyyyyk.',
    '.kyyyyykkyyyyyk.',
    'kyyyyyyyyyyyyyyk',
    'kkkkkkkkkkkkkkkk',
    '................',
  ],
  waits: [
    '.....kkkkkk.....',
    '...kkbbbbbbkk...',
    '..kbbbwwwwbbbk..',
    '.kbbbwwbbwwbbbk.',
    '.kbbbbbbbwwbbbk.',
    'kbbbbbbbwwbbbbbk',
    'kbbbbbbwwbbbbbbk',
    'kbbbbbbwwbbbbbbk',
    'kbbbbbbbbbbbbbbk',
    'kbbbbbbwwbbbbbbk',
    '.kbbbbbwwbbbbbk.',
    '.kbbbbbbbbbbbbk.',
    '..kbbbbbbbbbbk..',
    '...kkbbbbbbkk...',
    '.....kkkkkk.....',
    '................',
  ],
  slash: [
    '................',
    '...........kk...',
    '...........kk...',
    '..........kk....',
    '..........kk....',
    '.........kk.....',
    '.........kk.....',
    '........kk......',
    '........kk......',
    '.......kk.......',
    '.......kk.......',
    '......kk........',
    '......kk........',
    '.....kk.........',
    '.....kk.........',
    '................',
  ],
  quote: [
    '................',
    '................',
    '................',
    '....kk....kk....',
    '....kk....kk....',
    '....kk....kk....',
    '.....k.....k....',
    '....k.....k.....',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  machine: [
    '................',
    'kkkkkkkkkkkkkkkk',
    'kffffffffffffffk',
    'kfkkkkkkkkkkkkfk',
    'kfkBBbbbbbbbbkfk',
    'kfkBbbbbbbbbbkfk',
    'kfkbbbbbbbbbbkfk',
    'kfkbbbbbbbbbbkfk',
    'kfkbbbbbbbbbbkfk',
    'kfkkkkkkkkkkkkfk',
    'kffffffffffffffk',
    'kkkkkkkkkkkkkkkk',
    '......kffk......',
    '....kkkkkkkk....',
    '....kffffffk....',
    '....kkkkkkkk....',
  ],
  server: [
    '................',
    '.kkkkkkkkkkkkkk.',
    '.kffffffffffffk.',
    '.kfdddddffffGfk.',
    '.kffffffffffffk.',
    '.kkkkkkkkkkkkkk.',
    '................',
    '.kkkkkkkkkkkkkk.',
    '.kffffffffffffk.',
    '.kfdddddffffGfk.',
    '.kffffffffffffk.',
    '.kkkkkkkkkkkkkk.',
    '................',
    '..kk........kk..',
    '................',
    '................',
  ],
  more: [
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '..kk...kk...kk..',
    '..kk...kk...kk..',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  mic: [
    '......kkkk......',
    '.....kwssdk.....',
    '.....kwssdk.....',
    '.....kwssdk.....',
    '.....kwssdk.....',
    '.....kwssdk.....',
    '...k.kssddk.k...',
    '...k..kkkk..k...',
    '...kk......kk...',
    '....kkk..kkk....',
    '......kkkk......',
    '.......kk.......',
    '.......kk.......',
    '....kkkkkkkk....',
    '....kkkkkkkk....',
    '................',
  ],
  enter: [
    '................',
    '............kk..',
    '............kk..',
    '............kk..',
    '............kk..',
    '.....k......kk..',
    '....kk......kk..',
    '...kkkkkkkkkkk..',
    '...kkkkkkkkkkk..',
    '....kk..........',
    '.....k..........',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  compact: [
    '......kkkk......',
    '......kvvk......',
    '......kvvk......',
    '......kvvk......',
    '..kkkkkvvkkkkk..',
    '...kvvvvvvvvk...',
    '....kvvvvvvk....',
    '.....kvvvvk.....',
    '......kvvk......',
    '.......kk.......',
    '................',
    '.kkkkkkkkkkkkkk.',
    '.kddddddddddddk.',
    '.kkkkkkkkkkkkkk.',
    '................',
    '................',
  ],
  // Save to the device: a floppy disk, what « save » looked like in 2003.
  save: [
    'kkkkkkkkkkkkkkk.',
    'kbbksssssskbbbk.',
    'kbbksskssskbbbk.',
    'kbbksskssskbbbk.',
    'kbbkkkkkkkkbbbk.',
    'kbbbbbbbbbbbbbk.',
    'kbbbbbbbbbbbbbk.',
    'kbbwwwwwwwwwbbk.',
    'kbbwwwwwwwwwbbk.',
    'kbbwssssssswbbk.',
    'kbbwwwwwwwwwbbk.',
    'kbbwssssssswbbk.',
    'kbbwwwwwwwwwbbk.',
    'kbbwwwwwwwwwbbk.',
    'kkkkkkkkkkkkkkk.',
    '................',
  ],
  camera: [
    '................',
    '.....kkkkk......',
    '....kfffffk.....',
    'kkkkkkkkkkkkkkkk',
    'kffffkkkkkkffffk',
    'kfffkBBbbbbkfffk',
    'kffkBbbbbbbbkffk',
    'kffkbbbkkbbbkffk',
    'kffkbbbkkbbbkffk',
    'kffkbbbbbbbbkffk',
    'kfffkbbbbbbkfffk',
    'kffffkkkkkkffffk',
    'kffffffffffffffk',
    'kkkkkkkkkkkkkkkk',
    '................',
    '................',
  ],
  // The camera's hint: a pointing hand, the cursor over a link in 2003 (drawn anew).
  tap: [
    '.....kk.........',
    '....kwwk........',
    '....kwwk........',
    '....kwwk........',
    '....kwwkkk......',
    '....kwwkwwkkk...',
    '.kk.kwwkwwkwwkk.',
    'kwwkkwwwwwwwwwwk',
    'kwwwkwwwwwwwwwwk',
    '.kwwwwwwwwwwwwwk',
    '..kwwwwwwwwwwwwk',
    '..kwwwwwwwwwwwk.',
    '...kwwwwwwwwwwk.',
    '....kwwwwwwwwk..',
    '....kkkkkkkkkk..',
    '................',
  ],
  // The theme line: a painter's palette.
  theme: [
    '................',
    '....kkkkkkk.....',
    '..kkwwwwwwwkk...',
    '.kwwrrwwwbbwwk..',
    '.kwwrrwwwbbwwwk.',
    'kwwwwwwwwwwwwwk.',
    'kwyywwwkkwwwwwk.',
    'kwyywwk..kwGGwk.',
    'kwwwwwwkkwwGGwk.',
    'kwwwwwwwwwwwwwk.',
    '.kwvvwwwwwwwwk..',
    '.kwvvwwwwwwkk...',
    '..kkwwwwwkk.....',
    '....kkkkk.......',
    '................',
    '................',
  ],
  usage: [
    '................',
    '................',
    '...........kkkk.',
    '...........kGgk.',
    '...........kGgk.',
    '......kkkk.kGgk.',
    '......kBbk.kGgk.',
    '......kBbk.kGgk.',
    '......kBbk.kGgk.',
    '.kkkk.kBbk.kGgk.',
    '.kYyk.kBbk.kGgk.',
    '.kYyk.kBbk.kGgk.',
    '.kYyk.kBbk.kGgk.',
    'kkkkkkkkkkkkkkkk',
    '................',
    '................',
  ],
  // Language: a globe.
  language: [
    '.....kkkkkk.....',
    '...kkbbbbbbkk...',
    '..kbBGGbbbbbbk..',
    '.kbbGGGGbbbGGbk.',
    '.kbGGGGGbbGGGbk.',
    'kbbGGGGbbbGGGbbk',
    'kbbbGGbbbbbGGbbk',
    'kbbbbGbbbbbbbbbk',
    'kbbbbbGGGbbbbbbk',
    'kbbbbbGGGGbbbbbk',
    'kbbbbbbGGGGbbbbk',
    '.kbbbbbGGGbbbbk.',
    '.kbbbbbbGbbbbbk.',
    '..kbbbbbbbbbbk..',
    '...kkbbbbbbkk...',
    '.....kkkkkk.....',
  ],
  logout: [
    '................',
    '................',
    'kkkkkkkk........',
    'knnnnnnk........',
    'knnnnnnk........',
    'knnnnnnk....k...',
    'knnnnnnk....kk..',
    'knnnnyykkkkkkkkk',
    'knnnnyykkkkkkkkk',
    'knnnnnnk....kk..',
    'knnnnnnk....k...',
    'knnnnnnk........',
    'knnnnnnk........',
    'kkkkkkkk........',
    '................',
    '................',
  ],
  // The side bar, opened from the top left: a window with its folder pane (2003 had no « hamburger »).
  agents: [
    '................',
    'kkkkkkkkkkkkkkkk',
    'kvvvvvvvvvvvvvvk',
    'kkkkkkkkkkkkkkkk',
    'kllllkwwwwwwwwwk',
    'kdddlkwsssssswwk',
    'kllllkwwwwwwwwwk',
    'kldddkwsssswwwwk',
    'kllllkwwwwwwwwwk',
    'kldddkwssssssswk',
    'kllllkwwwwwwwwwk',
    'kdddlkwsssswwwwk',
    'kllllkwwwwwwwwwk',
    'kkkkkkkkkkkkkkkk',
    '................',
    '................',
  ],
  terminal: [
    '................',
    'dddddddddddddddd',
    'dvvvvvvvvvvvvvvd',
    'dddddddddddddddd',
    'dkkkkkkkkkkkkkkd',
    'dkGkkkkkkkkkkkkd',
    'dkkGkkkkkkkkkkkd',
    'dkkkGkkkkkkkkkkd',
    'dkkGkkkkkkkkkkkd',
    'dkGkkkGGGGkkkkkd',
    'dkkkkkkkkkkkkkkd',
    'dkkkkkkkkkkkkkkd',
    'dkkkkkkkkkkkkkkd',
    'dddddddddddddddd',
    '................',
    '................',
  ],
  hash: [
    '................',
    '....kk....kk....',
    '....kk....kk....',
    '....kk....kk....',
    '....kk....kk....',
    '.kkkkkkkkkkkkkk.',
    '.kkkkkkkkkkkkkk.',
    '....kk....kk....',
    '....kk....kk....',
    '....kk....kk....',
    '.kkkkkkkkkkkkkk.',
    '.kkkkkkkkkkkkkk.',
    '....kk....kk....',
    '....kk....kk....',
    '....kk....kk....',
    '................',
  ],
  pause: [
    '................',
    '................',
    '...kkkk..kkkk...',
    '...kwsk..kwsk...',
    '...kwdk..kwdk...',
    '...kwdk..kwdk...',
    '...kwdk..kwdk...',
    '...kwdk..kwdk...',
    '...kwdk..kwdk...',
    '...kwdk..kwdk...',
    '...kwdk..kwdk...',
    '...kwdk..kwdk...',
    '...kddk..kddk...',
    '...kkkk..kkkk...',
    '................',
    '................',
  ],
  grip: [
    '................',
    '................',
    '................',
    '................',
    '................',
    '...ws.ws.ws.ws..',
    '...sd.sd.sd.sd..',
    '................',
    '................',
    '...ws.ws.ws.ws..',
    '...sd.sd.sd.sd..',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  file: [
    '................',
    '..kkkkkkkkk.....',
    '..kwwwwwwwkk....',
    '..kwwwwwwwksk...',
    '..kwwwwwwwkkkk..',
    '..kwwwwwwwwwwk..',
    '..kwsssssssswk..',
    '..kwwwwwwwwwwk..',
    '..kwsssssssswk..',
    '..kwwwwwwwwwwk..',
    '..kwssssssswwk..',
    '..kwwwwwwwwwwk..',
    '..kwsssssswwwk..',
    '..kwwwwwwwwwwk..',
    '..kkkkkkkkkkkk..',
    '................',
  ],
  // A page: a little browser window, its title bar and two links.
  page: [
    '................',
    'kkkkkkkkkkkkkkkk',
    'kvvvvvvvvvvvfkfk',
    'kkkkkkkkkkkkkkkk',
    'kwwwwwwwwwwwwwwk',
    'kwbbbbbbbbwwwwwk',
    'kwwwwwwwwwwwwwwk',
    'kwsssssssssssswk',
    'kwsssssssssswwwk',
    'kwwwwwwwwwwwwwwk',
    'kwbbbbbbwwwwwwwk',
    'kwwwwwwwwwwwwwwk',
    'kwssssssssswwwwk',
    'kkkkkkkkkkkkkkkk',
    '................',
    '................',
  ],
  // A repository: a folder.
  repo: [
    '................',
    '................',
    '.kkkkk..........',
    'kYYYYYk.........',
    'kYyyyyykkkkkkkk.',
    'kYYYYYYYYYYYYYYk',
    'kYyyyyyyyyyyyyyk',
    'kYyyyyyyyyyyyyyk',
    'kYyyyyyyyyyyyyyk',
    'kYyyyyyyyyyyyyyk',
    'kYyyyyyyyyyyyyyk',
    'kYyyyyyyyyyyyyyk',
    'kyyyyyyyyyyyyyyk',
    'kkkkkkkkkkkkkkkk',
    '................',
    '................',
  ],
  factory: [
    '................',
    '...........kkk..',
    '...........knk..',
    '...........knk..',
    '.k.....k...knk..',
    '.kk....kk..knk..',
    '.kfk...kfk.knk..',
    '.kffk..kffkknk..',
    '.kfffk.kfffknk..',
    '.kffffkkffffkkk.',
    '.kffffffffffffk.',
    '.kfbbffbbffbbfk.',
    '.kfbbffbbffbbfk.',
    '.kffffffffffffk.',
    '.kkkkkkkkkkkkkk.',
    '................',
  ],
}

// ------------------------------------------------------------------ icons computed from geometry

function computed() {
  const out = {}
  // The working star: weevils' asterisk (icons.tsx `star`), three bars through the middle.
  const star = (deg, c, edge) => {
    const g = blank()
    for (const a of [90, 30, -30]) {
      const r = ((a + deg) * Math.PI) / 180
      const [dx, dy] = [Math.cos(r) * 6.2, -Math.sin(r) * 6.2]
      line(g, 8 - dx, 8 - dy, 8 + dx, 8 + dy, 2.3, c)
    }
    if (edge) outline(g, edge)
    return rows(g)
  }
  out.star = star(0, 'g')
  out.starFrames = [0, 15, 30, 45].map((d) => star(d, 'g'))
  out.starBarFrames = [0, 15, 30, 45].map((d) => star(d, 'L', 'h'))
  // Play: a green triangle.
  { const g = blank(); poly(g, [[4, 2], [13.5, 8], [4, 14]], 'g'); outline(g, 'k'); out.play = rows(g) }
  // Reload: a green ring with its arrowhead.
  {
    const g = blank()
    ring(g, 8, 8, 3.6, 6.2, 'G', (a) => a > 290 && a < 345)
    poly(g, [[9.2, 0.6], [14.6, 2.8], [10.4, 7]], 'G')
    outline(g, 'k')
    out.reload = rows(g)
  }
  // External: a window and an arrow leaving it by its corner.
  {
    const g = blank()
    frame(g, 0, 4, 12, 12, 'k'); frame(g, 1, 5, 10, 10, 'w'); rect(g, 2, 6, 8, 8, 'w')
    rect(g, 6, 3, 7, 7, '.')
    line(g, 6.5, 9.5, 14, 2, 2, 'v')
    poly(g, [[9, 0], [16, 0], [16, 7]], 'v')
    out.external = rows(g)
  }
  // Settings: a grey gear.
  {
    const g = blank()
    disc(g, 8, 8, 5.2, 's')
    for (let i = 0; i < 8; i++) { const r = (i * Math.PI) / 4; line(g, 8, 8, 8 + Math.cos(r) * 7.3, 8 + Math.sin(r) * 7.3, 2.6, 's') }
    disc(g, 8, 8, 2.1, '.')
    outline(g, 'k')
    out.settings = rows(g)
  }
  // Copy: two sheets.
  {
    const g = blank()
    rect(g, 1, 1, 9, 11, 'k'); rect(g, 2, 2, 7, 9, 'w')
    rect(g, 5, 4, 10, 12, 'k'); rect(g, 6, 5, 8, 10, 'w')
    for (const y of [7, 9, 11, 13]) rect(g, 7, y, 6, 1, 's')
    out.copy = rows(g)
  }
  // Repeat: a violet loop and its head.
  {
    const g = blank()
    frame(g, 2, 4, 12, 10, 'v'); frame(g, 3, 5, 10, 8, 'v')
    rect(g, 2, 4, 5, 2, '.')
    poly(g, [[1, 5], [6.5, 1.5], [6.5, 8.5]], 'v')
    out.cycle = rows(g)
    const m = g.map((r) => r.map((c) => (c === 'v' ? 'm' : c)))
    out.autoMark = rows(m)
    // Running alone: a white spark goes round the loop, 8 frames.
    const path = [[3, 13], [7, 13], [11, 13], [13, 11], [13, 7], [13, 5], [10, 4], [7, 4]]
    out.autoFrames = path.map(([x, y]) => { const f = m.map((r) => [...r]); rect(f, x - 1, y - 1, 2, 2, 'M'); return rows(f) })
  }
  // A clock: white face, ink hands.
  {
    const g = blank()
    disc(g, 8, 8, 7.4, 'k'); disc(g, 8, 8, 6.2, 'w')
    line(g, 8, 8, 8, 3.2, 1.6, 'k'); line(g, 8, 8, 11.6, 8, 1.6, 'k')
    out.clock = rows(g)
  }
  // Sleep: three z, smallest last.
  {
    const g = blank()
    const z = (x, y, n) => { rect(g, x, y, n, 1, 'b'); rect(g, x, y + n - 1, n, 1, 'b'); for (let i = 1; i < n - 1; i++) put(g, x + n - 1 - i, y + i, 'b') }
    z(0, 9, 6); z(6, 4, 5); z(12, 0, 4)
    out.sleep = rows(g)
  }
  // Tempo's five modes: a tank open at the top, filled with green blocks to the mode's level; Pause, empty, two bars.
  const tank = (levels, bars) => {
    const g = blank()
    rect(g, 2, 1, 2, 14, 'k'); rect(g, 12, 1, 2, 14, 'k'); rect(g, 2, 13, 12, 2, 'k')
    for (let i = 0; i < levels; i++) { rect(g, 5, 10 - i * 3, 6, 2, 'g'); rect(g, 5, 10 - i * 3, 6, 1, 'G') }
    if (bars) { rect(g, 5, 4, 2, 7, 'd'); rect(g, 9, 4, 2, 7, 'd') }
    return rows(g)
  }
  out.tempoPause = tank(0, true)
  out.tempoStandby = tank(1)
  out.tempoCruise = tank(2)
  out.tempoTurbo = tank(3)
  out.tempoMax = tank(4)
  return out
}

// ------------------------------------------------------------------ reactions, filled icons, marks

const REACTIONS = {
  seen: [
    '................',
    '................',
    '................',
    '..kkkk....kkkk..',
    '.kwwwwk..kwwwwk.',
    'kwwwwwwkkwwwwwwk',
    'kwwwkkwkkwwwkkwk',
    'kwwwkkwkkwwwkkwk',
    'kwwwkkwkkwwwkkwk',
    'kwwwwwwkkwwwwwwk',
    '.kwwwwk..kwwwwk.',
    '..kkkk....kkkk..',
    '................',
    '................',
    '................',
    '................',
  ],
  sent: [
    '.......kk.......',
    '......kbbk......',
    '.....kbbbbk.....',
    '....kbbbbbbk....',
    '...kkkkbbkkkk...',
    '......kbbk......',
    '......kbbk......',
    'kkkk..kbbk..kkkk',
    'kffk..kkkk..kffk',
    'kffk........kffk',
    'kfffkkkkkkkkfffk',
    'kffffffffffffffk',
    'kffffffffffffffk',
    'kddddddddddddddk',
    'kkkkkkkkkkkkkkkk',
    '................',
  ],
  // At work: a spanner.
  working: [
    '................',
    '..........kkk...',
    '.........kssk...',
    '........kssk..k.',
    '........kssk.ksk',
    '........ksssssk.',
    '.......kssssssk.',
    '......kssskkkk..',
    '.....ksssk......',
    '....ksssk.......',
    '...ksssk........',
    '..ksssk.........',
    '.ksssk..........',
    '.kssk...........',
    '..kk............',
    '................',
  ],
  finished: [
    '................',
    'kkkkkkkkkkkkkkkk',
    'kwwwwwwwwwwwwwwk',
    'kwwwwwwwwwwwkkwk',
    'kwwwwwwwwwwkkkwk',
    'kwwwwwwwwwkkkwwk',
    'kwkkwwwwwkkkwwwk',
    'kwkkkwwwkkkwwwwk',
    'kwwkkkwkkkwwwwwk',
    'kwwwkkkkkwwwwwwk',
    'kwwwwkkkwwwwwwwk',
    'kwwwwwkwwwwwwwwk',
    'kwwwwwwwwwwwwwwk',
    'kwwwwwwwwwwwwwwk',
    'kkkkkkkkkkkkkkkk',
    '................',
  ],
  done: [
    '................',
    'kkkkkkkkkkkkkkkk',
    'kGGGGGGGGGGGGGGk',
    'kGgggggggggggwgk',
    'kGggggggggggwwgk',
    'kGgggggggggwwwgk',
    'kGwwgggggwwwgggk',
    'kGwwwgggwwwggggk',
    'kGgwwwgwwwgggggk',
    'kGggwwwwwggggggk',
    'kGgggwwwgggggggk',
    'kGggggwggggggggk',
    'kGgggggggggggggk',
    'kggggggggggggggk',
    'kkkkkkkkkkkkkkkk',
    '................',
  ],
  waiting: [
    '................',
    '.....kkkkkk.....',
    '....kooooook....',
    '...kookkkkook...',
    '...kook..kook...',
    '...kkk...kook...',
    '........kook....',
    '.......kook.....',
    '......kook......',
    '......kook......',
    '......kkkk......',
    '................',
    '......kkkk......',
    '......kook......',
    '......kkkk......',
    '................',
  ],
  // Shrugged: a face, its two hands up.
  ignored: [
    '................',
    'kk............kk',
    'kyk..........kyk',
    '.kyk..kkkk..kyk.',
    '..kykkyyyykkyk..',
    '...kyykyykyyk...',
    '....kyyyyyyk....',
    '....kykkkkyk....',
    '....kyyyyyyk....',
    '.....kkkkkk.....',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
}
REACTIONS.answered = HAND.bubble

const FILLED = {
  devil: [
    '................',
    '.kk..........kk.',
    'krrk........krrk',
    'krrk........krrk',
    'krrrkkkkkkkkrrrk',
    'krrrrrrrrrrrrrrk',
    'krrkkkrrrrkkkrrk',
    'krrkwkrrrrkwkrrk',
    'krrkkkrrrrkkkrrk',
    'krrrrrrrrrrrrrrk',
    'krrrrkkkkkkrrrrk',
    'krrrrrrrrrrrrrrk',
    'krrrrrrrrrrrrrrk',
    'kkkkkkkkkkkkkkkk',
    '................',
    '................',
  ],
  ghost: [
    '.....kkkkkk.....',
    '...kkwwwwwwkk...',
    '..kwwwwwwwwwwk..',
    '.kwwwwwwwwwwwwk.',
    '.kwwkkwwwwkkwwk.',
    '.kwwkkwwwwkkwwk.',
    'kwwwwwwwwwwwwwwk',
    'kwwwwwwwwwwwwwwk',
    'kwwwwwwwwwwwwwwk',
    'kwwwwwwwwwwwwwwk',
    'kwwwwwwwwwwwwwwk',
    'kwwwwwwwwwwwwwwk',
    'kwwkwwwkkwwwkwwk',
    'kwk.kwk..kwk.kwk',
    'kk...k....k...kk',
    '................',
  ],
}

const MARKS = {
  machines: HAND.machine,
  chat: HAND.bubble,
  bolt: [
    '.........kkkk...',
    '........kyyk....',
    '.......kyyk.....',
    '......kyyk......',
    '.....kyyk.......',
    '....kyyykkkkk...',
    '...kyyyyyyyyk...',
    '...kkkkkyyyk....',
    '.......kyyk.....',
    '......kyyk......',
    '.....kyyk.......',
    '....kyyk........',
    '...kyk..........',
    '...kk...........',
    '................',
    '................',
  ],
  brain: [
    '................',
    '....kkkk.kkkk...',
    '..kkMMMMkMMMMkk.',
    '.kMMMkMMkMMkMMMk',
    '.kMkkMMMkMMMkkMk',
    'kMMMMMkMkMkMMMMk',
    'kMkkMMMMkMMMMkMk',
    'kMMMkkMMkMMkkMMk',
    'kMMMMMMMkMMMMMMk',
    '.kMkkkMMkMMkkkMk',
    '.kMMMMMMkMMMMMMk',
    '..kkMMMMkMMMMkk.',
    '....kkkk.kkkk...',
    '................',
    '................',
    '................',
  ],
}

// ------------------------------------------------------------------ the weevils mark, pixelated

/** The official mark's flat faces, read from src/ui/weevil.tsx (one drawing for the app and for these sprites). */
function weevilFaces() {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'weevil.tsx'), 'utf8')
  const read = (name) => [...new RegExp(`const ${name}: Face\\[\\] = (\\[.*\\])`).exec(src)[1].matchAll(/\['([tlr])', '([\d ]+)'\]/g)]
    .map((m) => ({ tone: m[1], pts: m[2].trim().split(/\s+/).map(Number).reduce((a, v, i) => (i % 2 ? a[a.length - 1].push(v) : a.push([v]), a), []) }))
  return { LEG3: read('LEG3'), BODY: read('BODY'), SNOUT: read('SNOUT'), HEAD: read('HEAD'), LEG2: read('LEG2'), LEG1: read('LEG1') }
}
const TONE = { t: 't', r: 'u', l: 'e' }
/** One pose of the mark, w × h pixels, its parts moved by `pose` (the same joints as weevil.css). */
function weevil(w, h, pose = {}) {
  const F = weevilFaces()
  const [vx, vy, vw, vh] = [-24, -36, 983, 852]
  const k = Math.min(w / vw, h / vh)
  const move = (faces, dx = 0, dy = 0, rot = 0, ox = 0, oy = 0) => faces.map((f) => ({ tone: f.tone, pts: f.pts.map(([x, y]) => {
    const r = (rot * Math.PI) / 180
    const [cx, cy] = [x - ox, y - oy]
    return [ox + cx * Math.cos(r) - cy * Math.sin(r) + dx, oy + cx * Math.sin(r) + cy * Math.cos(r) + dy]
  }) }))
  const p = { torso: 0, head: 0, snout: 0, leg1: [0, 0], leg2: [0, 0], leg3: [0, 0], ...pose }
  const torso = (faces) => move(faces, 0, p.torso)
  const head = (faces) => torso(move(faces, 0, 0, p.head, 483, 231))
  const order = [
    ...move(F.LEG3, ...p.leg3),
    ...torso(F.BODY),
    ...head(move(F.SNOUT, 0, 0, p.snout, 664, 312)),
    ...head(F.HEAD),
    ...move(F.LEG2, ...p.leg2),
    ...move(F.LEG1, ...p.leg1),
  ]
  // Each face's box, so a sample only tests the faces that could hold it.
  for (const f of order) f.box = [Math.min(...f.pts.map((q) => q[0])), Math.min(...f.pts.map((q) => q[1])), Math.max(...f.pts.map((q) => q[0])), Math.max(...f.pts.map((q) => q[1]))]
  const g = blank(w, h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const votes = {}
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const sx = vx + (x + (i + 0.5) / 4) / k
        const sy = vy + (y + (j + 0.5) / 4) / k
        let c = '.'
        for (const f of order) if (sx >= f.box[0] && sx <= f.box[2] && sy >= f.box[1] && sy <= f.box[3] && inPoly(f.pts, sx, sy)) c = TONE[f.tone]
        votes[c] = (votes[c] ?? 0) + 1
      }
      const [best, n] = Object.entries(votes).sort((a, b) => b[1] - a[1])[0]
      g[y][x] = best === '.' && n < 10 ? Object.entries(votes).filter(([c]) => c !== '.').sort((a, b) => b[1] - a[1])[0][0] : best
    }
  return rows(g)
}
/** The stride of weevil.css, sampled: a foot slides back while it carries, lifts, swings forward. */
function stride(t) {
  const keys = [[0, 18, 8], [0.56, -18, -8], [0.72, -6, -36], [0.88, 13, -20], [1, 18, 8]]
  const u = ((t % 1) + 1) % 1
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, x0, y0] = keys[i]
    const [t1, x1, y1] = keys[i + 1]
    if (u <= t1) { const f = (u - t0) / (t1 - t0); return [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f] }
  }
  return [18, 8]
}
const walkPose = (t) => ({
  torso: 3 - 14 * (0.5 - 0.5 * Math.cos(t * 4 * Math.PI)),
  head: 1.6 * Math.sin((t + 0.12) * 2 * Math.PI),
  snout: -0.75 + 2.25 * Math.cos((t + 0.2) * 4 * Math.PI),
  leg1: stride(t), leg2: stride(t + 0.5), leg3: stride(t + 0.08),
})
const REST = [
  [{}, 60], [{ torso: -5 }, 40], [{ torso: -10 }, 60], [{ torso: -5 }, 40], [{}, 50],
  [{ head: -4 }, 30], [{ head: -4, snout: -7 }, 12], [{ head: -4, snout: -1 }, 12], [{ head: -4, snout: -7 }, 12], [{ head: -4 }, 30],
  [{ leg1: [5, -16] }, 14], [{}, 40],
]

// ------------------------------------------------------------------ chrome: gloss, blocks, caret, desk

/** A vertical run of colours, one per pixel row, as a 1 px wide opaque bitmap (tiled across with repeat-x). */
function gradient(stops, h) {
  const out = []
  for (let y = 0; y < h; y++) {
    let i = 0
    while (i < stops.length - 2 && y >= stops[i + 1][0]) i++
    const [y0, c0] = stops[i]
    const [y1, c1] = stops[i + 1]
    const f = y1 === y0 ? 0 : Math.max(0, Math.min(1, (y - y0) / (y1 - y0)))
    const [a, b] = [hex(c0), hex(c1)]
    out.push(`#${a.map((v, k) => Math.round(v + (b[k] - v) * f).toString(16).padStart(2, '0')).join('').toUpperCase()}`)
  }
  return out
}
/** A bitmap from colours directly (rows of hex), for the chrome's gloss: its own palette. */
function gifOfColours(colourRows) {
  const keys = [...new Set(colourRows.flat())]
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-'
  if (keys.length > chars.length) throw new Error('too many colours')
  const pal = Object.fromEntries(keys.map((c, i) => [chars[i], c]))
  return gif([colourRows.map((r) => r.map((c) => chars[keys.indexOf(c)]).join(''))], { pal })
}
const column = (colours) => colours.map((c) => [c])

function chrome() {
  const out = {}
  // The title bar: a highlight line, an upper gloss, its horizon, the deeper half (weevils' violet in the middle).
  out['title.gif'] = gifOfColours(column(gradient([[0, '#C9B8FF'], [1, '#A98DF7'], [20, '#7B52E3'], [21, '#6633CC'], [22, '#5A2BC2'], [51, '#3F1896']], 52)))
  // The same, small: a window's own title strip (a post in For you).
  out['title-s.gif'] = gifOfColours(column(gradient([[0, '#B9A3FF'], [1, '#9A7AF0'], [8, '#7B52E3'], [9, '#6633CC'], [10, '#5A2BC2'], [21, '#3F1896']], 22)))
  // A button's face: white at the top to the face colour, a touch deeper at the foot.
  out['btn.gif'] = gifOfColours(column(gradient([[0, '#FFFFFF'], [14, '#F1F0F7'], [30, '#E3E1EE'], [47, '#D2CFE2']], 48)))
  // A pressed toggle on a title bar.
  out['toggle.gif'] = gifOfColours(column(gradient([[0, '#3A158C'], [2, '#4B1FA6'], [39, '#5A2BC2']], 40)))
  // The side bar's panel heads and the status bar: a face that catches the light at the top.
  out['face.gif'] = gifOfColours(column(gradient([[0, '#FFFFFF'], [1, '#F4F3F9'], [20, '#E3E1EE'], [31, '#DCD9EA']], 32)))
  // The desk behind For you's windows: a 4 × 4 tile, two lilacs.
  out['desk.gif'] = gif([['DEDE', 'EDED', 'DEDE', 'EDED']], { pal: { D: '#9999CC', E: '#9292C6' } })
  return out
}

/** The « Loading… » blocks: blue blocks marching through an empty track, 15 frames. */
function blocks() {
  const W = 96
  const frames = []
  for (let f = 0; f < 15; f++) {
    const g = blank(W, 10)
    for (let b = 0; b < 3; b++) {
      const x = f * 8 + b * 8 - 24
      if (x + 6 <= 0 || x >= W) continue
      rect(g, x, 1, 6, 8, 'b')
      rect(g, x, 1, 6, 1, 'B')
    }
    frames.push(rows(g))
  }
  return gif(frames, { delays: Array(15).fill(8) })
}

// ------------------------------------------------------------------ all of it

function bitmaps() {
  const files = {}
  const add = (name, rs) => { files[`${name}.gif`] = gif([rs]) }
  const icons = { ...HAND, ...computed() }
  const { starFrames, starBarFrames, autoFrames, ...still } = icons
  for (const [name, rs] of Object.entries(still)) add(`i-${name}`, rs)
  // Directions: the drawing turned (icons.tsx turns its paths the same way).
  for (const name of ['arrow', 'chevron']) for (const [dir, n] of [['right', 1], ['down', 2], ['left', 3]]) add(`i-${name}-${dir}`, turn(HAND[name], n))
  // Greyed buttons.
  for (const name of ['arrow', 'chevron', 'search', 'earlier', 'mic', 'bulb', 'plus', 'stop', 'close', 'check', 'enter']) add(`i-${name}-off`, embossed(HAND[name]))
  for (const name of ['arrow', 'chevron']) for (const [dir, n] of [['right', 1], ['down', 2], ['left', 3]]) add(`i-${name}-${dir}-off`, embossed(turn(HAND[name], n)))
  for (const [name, rs] of Object.entries(FILLED)) add(`f-${name}`, rs)
  for (const [name, rs] of Object.entries(MARKS)) add(`m-${name}`, rs)
  for (const [name, rs] of Object.entries(REACTIONS)) add(`r-${name}`, rs)
  files['star-run.gif'] = gif(starFrames, { delays: [11, 11, 11, 11] })
  files['star-bar.gif'] = gif(starBarFrames, { delays: [11, 11, 11, 11] })
  files['auto-run.gif'] = gif(autoFrames, { delays: Array(8).fill(12) })
  // The weevils mark: walking (a wait), breathing and sniffing (an empty place); big and in a row.
  for (const [name, w, h, n] of [['weevil', 48, 42, 2], ['weevil-mini', 24, 21, 1]]) {
    const walk = Array.from({ length: 8 }, (_, i) => weevil(w, h, walkPose(i / 8)))
    files[`${name}-walk.gif`] = gif(walk.map((f) => scale(f, n)), { delays: Array(8).fill(14) })
    files[`${name}-rest.gif`] = gif(REST.map(([p]) => scale(weevil(w, h, p), n)), { delays: REST.map(([, d]) => d) })
  }
  files['blocks.gif'] = blocks()
  // The caret at rest: on, off, every 530 ms (Windows' own rate), eight times like the app's, then it stays.
  files['caret.gif'] = gif([Array(20).fill('kk'), Array(20).fill('..')], { delays: [53, 53], loop: 8 })
  Object.assign(files, chrome())
  // A drop-down's button, beside a value in the settings (a 2003 combo box).
  files['drop.gif'] = gif([[
    'wwwwwwwwwwwwwwwd', 'wfffffffffffffsd', 'wfffffffffffffsd', 'wfffffffffffffsd', 'wfffffffffffffsd', 'wffffkkkkkkfffsd',
    'wfffffkkkkffffsd', 'wffffffkkfffffsd', 'wfffffffffffffsd', 'wfffffffffffffsd', 'wfffffffffffffsd', 'wfffffffffffffsd',
    'wfffffffffffffsd', 'wfffffffffffffsd', 'wssssssssssssssd', 'dddddddddddddddd',
  ]])
  // The status bar's corner: the size grip's dots.
  files['grip.gif'] = gif([[
    '............', '..........w.', '.........ws.', '............', '......w...w.', '.....ws..ws.',
    '............', '..w...w...w.', '.ws..ws..ws.', '............', '............', '............',
  ]])
  // weevboss's note: an « i » in a blue round.
  files['info.gif'] = gif([[
    '.....kkkkkk.....', '...kkbbbbbbkk...', '..kbbbbwwbbbbk..', '.kbbbbbwwbbbbbk.', '.kbbbbbbbbbbbbk.', 'kbbbbbwwwbbbbbbk',
    'kbbbbbbwwbbbbbbk', 'kbbbbbbwwbbbbbbk', 'kbbbbbbwwbbbbbbk', 'kbbbbbbwwbbbbbbk', '.kbbbbbwwbbbbbk.', '.kbbbbwwwwbbbbk.',
    '..kbbbbbbbbbbk..', '...kkbbbbbbkk...', '.....kkkkkk.....', '................',
  ]])
  return files
}

/** weevboss's face: the app's cutout (public/branding/weevboss-cutout.png) brought down to the sizes it shows at, in
 *  the logo's own three tones (src/ui/logo.tsx keeps them as a filter, 2003 had none: they are baked into the pixels),
 *  one transparent colour; and in reds while the microphone listens. */
function logos() {
  const require = createRequire(import.meta.url)
  let Resvg
  try { ({ Resvg } = require('@resvg/resvg-js')) } catch { return {} }
  const png = fs.readFileSync(path.join(ROOT, 'public', 'branding', 'weevboss-cutout.png')).toString('base64')
  const out = {}
  // The tones of the cutout through the theme's --logo-filter, brightness(.6), baked in (2003 had no filter): a dark
  // weevil that reads on every project colour. On a violet title bar, a light one; while the microphone listens, red.
  const tones = { still: { e: '#140F1B', u: '#2C2639', t: '#5F498C' }, light: { e: '#9999CC', u: '#CCCCFF', t: '#FFFFFF' }, rec: { e: '#990000', u: '#CC0000', t: '#FF3333' } }
  for (const n of [18, 26, 44]) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="106 126 1046 1046"><image href="data:image/png;base64,${png}" width="1254" height="1254"/></svg>`
    const px = new Resvg(svg).render().pixels // premultiplied
    const rs = Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => {
      const i = (y * n + x) * 4
      const a = px[i + 3]
      if (a < 128) return '.'
      const grey = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / a
      return 'euttt'[Math.min(4, Math.floor(grey * 5))]
    }).join(''))
    out[`logo-${n}.gif`] = gif([rs], { pal: tones.still })
    if (n === 26) out['logo-26-light.gif'] = gif([rs], { pal: tones.light })
    if (n === 44) out['logo-44-rec.gif'] = gif([rs], { pal: tones.rec })
  }
  return out
}

/** The app's vector icons not drawn by hand above, rasterised once at 16 px with hard edges, in ink. */
function rasterised(names) {
  const require = createRequire(import.meta.url)
  let Resvg
  try { ({ Resvg } = require('@resvg/resvg-js')) } catch { return {} }
  const src = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'icons.tsx'), 'utf8')
  const out = {}
  for (const name of names) {
    const m = new RegExp(`\\n\\s+${name}: '([^']+)'`).exec(src)
    if (!m) continue
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" shape-rendering="crispEdges"><path d="${m[1]}" fill="none" stroke="#000" stroke-width="2.5" stroke-linecap="square" stroke-linejoin="miter"/></svg>`
    const px = new Resvg(svg).render().pixels
    out[`i-${name}.gif`] = gif([Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => (px[(y * 16 + x) * 4 + 3] > 127 ? 'k' : '.')).join(''))])
  }
  return out
}

/** The marks not drawn by hand (GitHub's), rasterised the same way, filled. */
function rasterisedMarks(names) {
  const require = createRequire(import.meta.url)
  let Resvg
  try { ({ Resvg } = require('@resvg/resvg-js')) } catch { return {} }
  const src = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'icons.tsx'), 'utf8')
  const out = {}
  for (const name of names) {
    const m = new RegExp(`\\n\\s+${name}: '([^']+)'`).exec(src.slice(src.indexOf('const MARKS = {')))
    if (!m) continue
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" shape-rendering="crispEdges"><path d="${m[1]}" fill="#000" fill-rule="evenodd"/></svg>`
    const px = new Resvg(svg).render().pixels
    out[`m-${name}.gif`] = gif([Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => (px[(y * 16 + x) * 4 + 3] > 127 ? 'k' : '.')).join(''))])
  }
  return out
}

/** Every mark name of icons.tsx. */
export function markNames() {
  const s = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'icons.tsx'), 'utf8')
  const block = s.slice(s.indexOf('const MARKS = {'), s.indexOf('} as const', s.indexOf('const MARKS = {')))
  return [...block.matchAll(/^\s+(\w+):/gm)].map((m) => m[1])
}

/** Every icon name of icons.tsx, so none is left as a vector in this theme. */
export function iconNames() {
  const s = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'icons.tsx'), 'utf8')
  const block = s.slice(s.indexOf('const PATHS = {'), s.indexOf('} as const'))
  return [...block.matchAll(/^\s+(\w+):/gm)].map((m) => m[1])
}

export function allBitmaps() {
  const files = bitmaps()
  const missing = iconNames().filter((n) => !files[`i-${n}.gif`])
  Object.assign(files, rasterised(missing), rasterisedMarks(markNames().filter((n) => !files[`m-${n}.gif`])), logos())
  return files
}

/** The sheet that puts each bitmap in place of its vector sign: one rule per name (and per direction, per greyed
 *  button), written here so a new icon can't be forgotten. Plain CSS2: attribute selectors, url(), !important. */
export function iconSheet(files) {
  const T = "html[data-theme='y2003']"
  const url = (f) => `{ background-image: url(./px/${f}) !important; }`
  const out = ['/* Written by scripts/y2003-bitmaps.mjs (do not edit by hand): every sign of src/ui/icons.tsx as its bitmap, in', '   place of the vector, for the 2003 theme (y2003.css draws the box they sit in). */']
  for (const f of Object.keys(files).sort()) {
    let m
    if ((m = /^i-(\w+)\.gif$/.exec(f))) out.push(`${T} svg.ic[data-i='${m[1]}'] ${url(f)}`)
    else if ((m = /^i-(\w+)-(right|down|left)\.gif$/.exec(f))) out.push(`${T} svg.ic[data-i='${m[1]}'][data-dir='${m[2]}'] ${url(f)}`)
    else if ((m = /^f-(\w+)\.gif$/.exec(f))) out.push(`${T} svg.ic[data-i='${m[1]}'] ${url(f)}`)
    else if ((m = /^m-(\w+)\.gif$/.exec(f))) out.push(`${T} svg.mark-${m[1]} ${url(f)}`)
  }
  out.push('/* Greyed: a button that can\'t be pressed shows its sign embossed. */')
  for (const f of Object.keys(files).sort()) {
    let m
    if ((m = /^i-(\w+)-off\.gif$/.exec(f))) out.push(`${T} button[disabled] svg.ic[data-i='${m[1]}'] ${url(f)}`)
    else if ((m = /^i-(\w+)-(right|down|left)-off\.gif$/.exec(f))) out.push(`${T} button[disabled] svg.ic[data-i='${m[1]}'][data-dir='${m[2]}'] ${url(f)}`)
  }
  return out.join('\n') + '\n'
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const files = allBitmaps()
  const check = process.argv.includes('--check')
  let stale = 0
  const sheet = path.join(OUT, '..', 'y2003-icons.css')
  const css = iconSheet(files)
  const sameSheet = fs.existsSync(sheet) && fs.readFileSync(sheet, 'utf8') === css
  if (check && !sameSheet) { stale++; console.log('stale: y2003-icons.css') }
  if (!check && !sameSheet) fs.writeFileSync(sheet, css)
  if (!check) fs.mkdirSync(OUT, { recursive: true })
  for (const [name, buf] of Object.entries(files)) {
    const f = path.join(OUT, name)
    const same = fs.existsSync(f) && fs.readFileSync(f).equals(buf)
    if (check) { if (!same) { stale++; console.log(`stale: ${name}`) } } else if (!same) fs.writeFileSync(f, buf)
  }
  if (!check) for (const f of fs.readdirSync(OUT)) if (!files[f]) fs.rmSync(path.join(OUT, f))
  console.log(check ? (stale ? `${stale} bitmap(s) differ` : 'bitmaps up to date') : `${Object.keys(files).length} bitmaps in ${path.relative(ROOT, OUT)}`)
  if (check && stale) process.exit(1)
}
