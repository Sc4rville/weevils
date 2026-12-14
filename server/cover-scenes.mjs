// The cover of a For you post that came without a picture (docs/foryou.md « A picture on every post »): a small flat
// scene drawn by code, almost no words. A cover depicts what the post is about with a few objects from one vocabulary,
// in the weevils line (a 24-grid stroke, square ends, mitred corners, flat fills; no gradient, no shadow, no glow).
// This file is the pure part: the palette, the objects, the scenes and their parameters, the spec's validation and
// the no-model fallback. server/cover.mjs turns a spec into a PNG in a headless browser.
//
// A spec is { scene, params, hue, print, shift, v, alt }. Honesty is held here, in code, never left to a model:
//   - every parameter is clamped to what its scene can draw (cleanSpec);
//   - a count is drawn only when the post states that number, words only when the post holds them verbatim
//     (groundSpec); otherwise the scene draws itself without them, or is refused when it has nothing left to say;
//   - a scene or a state that asserts an outcome (paused, failed, ready, found, online) is drawn only when the post
//     itself says so (`says`, `claims`); a parameter nobody stated draws nothing that reads as a fact (no default
//     count, no hour, no mark);
//   - the fallback (fallbackSpec) shows the post's subject only (`plain`), never an outcome it cannot know.

export const W = 1200
export const H = 900
const SW = 11 // the line: 11 / 1200 is the icon set's 2.5 / 24 at the size a phone shows a cover (~350 css px)

// ---------------------------------------------------------------------------------------------------------------
// Palette: the post's hue (its project's slot in every theme, shared/color-slots.ts) on a ground; ink for every line.

/** A hue by name: weevboss's violet, the amber of a question, the green of a result with no project. */
export const NAMED_HUES = { agent: 293, h24: 85, ok: 146, calm: 165 }
export const PRINTS = ['paper', 'tint']
/** The accent and the planes may sit this far from the hue, so the posts of one project are a family, not one card
 *  ten times: the ground keeps the post's hue, what is drawn on it leans one step to a side. */
export const SHIFTS = [-26, 0, 26]

const hueOf = (h) => (typeof h === 'number' && Number.isFinite(h) ? ((h % 360) + 360) % 360 : NAMED_HUES[h] ?? NAMED_HUES.agent)

/** print: `paper` is a near-white ground (it stands out on a band of the same hue), `tint` is the hue's own tint (it
 *  keeps an edge on a near-white band, where paper would vanish). dark: the night twin. */
export function palette(hue, { dark = false, print = 'paper', shift = 0 } = {}) {
  const h = hueOf(hue)
  const a = hueOf(h + (SHIFTS.includes(shift) ? shift : 0))
  const tint = print === 'tint'
  if (dark) return {
    G: `oklch(${tint ? 0.29 : 0.215} ${tint ? 0.04 : 0.012} ${h})`,
    // Lighter and more coloured than a dark band (oklch(~0.27 0.045 h)): a plane keeps its edge at night too.
    T: `oklch(${tint ? 0.38 : 0.35} ${tint ? 0.07 : 0.068} ${a})`,
    M: `oklch(${tint ? 0.49 : 0.46} 0.085 ${a})`,
    A: `oklch(0.72 0.14 ${a})`,
    D: `oklch(0.56 0.12 ${a})`,
    K: '#ece9f3',
    P: `oklch(${tint ? 0.22 : 0.26} 0.012 ${h})`,
    N: '#0f0e13',
    Q: '#4a4754', // a quiet bar on a night screen
    OK: '#39ff14',
    L: `oklch(0.9 0.06 ${h})`, // light itself (a lit doorway): stays light at night
    LA: `oklch(0.5 0.13 ${a})`,
  }
  // Yellows and greens sit lighter by nature: their accent goes a step darker so it holds against the paper.
  const warm = a >= 70 && a <= 150
  return {
    G: tint ? `oklch(0.925 0.042 ${h})` : `oklch(0.974 0.005 ${h})`,
    // A plane (floor, wall, field): deeper and more coloured than a band of the default theme (oklch(~0.92 0.045 h)), so
    // it never merges with the band it sits on and the cover keeps its whole shape.
    T: tint ? `oklch(0.87 0.07 ${a})` : `oklch(0.9 0.068 ${a})`,
    M: tint ? `oklch(0.79 0.09 ${a})` : `oklch(0.82 0.092 ${a})`, // a part, quiet
    A: `oklch(${warm ? 0.6 : 0.62} 0.15 ${a})`, // the one thing the picture is about
    D: `oklch(${warm ? 0.47 : 0.5} 0.13 ${a})`, // the accent's side, when an object has depth
    K: '#17151d', // ink (System's --ink)
    P: '#ffffff', // a screen, a sheet
    N: '#24222b', // night (a dark screen, the dark half)
    Q: '#4a4754',
    OK: 'oklch(0.5 0.17 146)', // the working star: green says « it works », only that
    L: '#ffffff',
    LA: `oklch(${warm ? 0.6 : 0.62} 0.15 ${a})`,
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Primitives. Everything is a rect, a polyline or a path: square ends, mitred corners.

let C // the palette of the cover being drawn
const n = (v) => Math.round(v * 10) / 10
const stroke = (s, sw) => (s ? ` stroke="${s}" stroke-width="${n(sw)}"` : '')
/** A part: filled, outlined in ink. */
const box = (x, y, w, h, f = C.P, s = C.K, sw = SW) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${f}"${stroke(s, sw)}/>`
/** A plane: flat colour, no line. */
const flat = (x, y, w, h, f) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${f}"/>`
const line = (pts, s = C.K, sw = SW) => `<polyline points="${pts.map(n).join(' ')}" fill="none"${stroke(s, sw)}/>`
const poly = (pts, f, s = C.K, sw = SW) => `<polygon points="${pts.map(n).join(' ')}" fill="${f}"${stroke(s, sw)}/>`
const path = (d, f = 'none', s = C.K, sw = SW) => `<path d="${d}" fill="${f}"${stroke(s, sw)}/>`
const group = (inner, t) => `<g transform="${t}">${inner}</g>`
const turned = (inner, deg, cx, cy) => group(inner, `rotate(${deg} ${n(cx)} ${n(cy)})`)
/** An arrow head (a filled triangle) pointing `dir`, its tip at x, y. */
function head(x, y, dir, f = C.K, s = 26) {
  const t = { right: [x, y, x - s, y - s * 0.62, x - s, y + s * 0.62], left: [x, y, x + s, y - s * 0.62, x + s, y + s * 0.62], down: [x, y, x - s * 0.62, y - s, x + s * 0.62, y - s], up: [x, y, x - s * 0.62, y + s, x + s * 0.62, y + s] }[dir]
  return poly(t, f, null)
}

/** The weevils icon set (src/ui/icons.tsx), placed at x, y, `size` px wide, its stroke kept at the cover's line. */
const ICONS = {
  check: 'M4 12.5l5 5L20 6.5',
  plus: 'M12 4v16M4 12h16',
  minus: 'M4 12h16',
  cross: 'M5 5l14 14M19 5L5 19',
  star: 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9',
  waits: 'M7 8V4h10v7h-5v4M12 19v1.5',
  pause: 'M8 5v14M16 5v14',
  quote: 'M8.5 5v6M15.5 5v6',
  sleep: 'M2 14h7l-7 7h7M11 7h7l-7 7h7M18 2h4l-4 4h4',
}
const FILLED = {
  devil: 'M4 9h16v12H4zM4 3h4v6H4zM16 3h4v6h-4zM8 13v3h3v-3zM13 13v3h3v-3z',
  ghost: 'M8 2h8v2h2v2h2v16h-3v-2h-2v2h-2v-2h-2v2h-2v-2H7v2H4V6h2V4h2zM8 9v4h3V9zM13 9v4h3V9z',
}
function icon(name, x, y, size, s = C.K, sw = SW) {
  const k = size / 24
  return `<path transform="translate(${n(x)} ${n(y)}) scale(${n(k * 1000) / 1000})" d="${ICONS[name]}" fill="none" stroke="${s}" stroke-width="${n((sw / k) * 100) / 100}"/>`
}
function pixel(name, x, y, size, f = C.K) {
  const k = size / 24
  return `<path transform="translate(${n(x)} ${n(y)}) scale(${n(k * 1000) / 1000})" d="${FILLED[name]}" fill="${f}" fill-rule="evenodd" shape-rendering="crispEdges"/>`
}

// ---------------------------------------------------------------------------------------------------------------
// Objects: the vocabulary scenes are made of. Each takes its box and a few words about its state.

/** A phone, its screen white; the bottom may run past the picture (that is how a phone is held). */
const phone = (x, y, w, h, screen = C.P) => box(x, y, w, h, screen) + line([x + w / 2 - 34, y + 34, x + w / 2 + 34, y + 34])
/** A row of an app: an icon square and a bar; `on` paints it as the thing the picture is about. */
function row(x, y, w, { on = false, sq = true, bar = 0.62, sub = 0.38, h = 56 } = {}) {
  let out = ''
  if (sq) out += box(x, y, h, h, on ? C.A : C.P)
  const bx = sq ? x + h + 26 : x
  out += flat(bx, y + 6, (w - (bx - x)) * bar, 18, on ? C.K : C.M)
  if (sub) out += flat(bx, y + 36, (w - (bx - x)) * sub, 12, on ? C.D : C.T)
  return out
}
/** A laptop: its screen, its base wider than the screen. */
function laptop(x, y, w, h, screen = C.P) {
  const lip = w * 0.09
  return box(x, y, w, h, screen) + box(x - lip, y + h + SW / 2 + 4, w + lip * 2, 18, C.M)
}
/** A computer screen on its foot. */
const monitor = (x, y, w, h, screen = C.P) => box(x + w / 2 - 14, y + h, 28, 48, C.M) + box(x + w / 2 - 90, y + h + 48, 180, 18, C.M) + box(x, y, w, h, screen)
/** A desktop window: its bar, three squares, the page under it. */
function windowFrame(x, y, w, h) {
  return box(x, y, w, h, C.P) + flat(x + SW / 2, y + SW / 2, w - SW, 64, C.T) + line([x, y + 64, x + w, y + 64]) +
    flat(x + 34, y + 24, 18, 18, C.K) + flat(x + 64, y + 24, 18, 18, C.K) + flat(x + 94, y + 24, 18, 18, C.K)
}
/** A server: units stacked, each with its slot and its light. */
function server(x, y, w, units = 2, uh = 96, lit = []) {
  let out = ''
  for (let i = 0; i < units; i++) {
    const uy = y + i * (uh + 22)
    out += box(x, uy, w, uh, C.P) + flat(x + 34, uy + uh / 2 - 7, 56, 14, C.K) + flat(x + w - 64, uy + uh / 2 - 12, 24, 24, lit.includes(i) ? C.OK : C.T)
  }
  return out
}
/** An envelope, front side, its flap closed. */
const envelope = (x, y, w, h, f = C.P) => box(x, y, w, h, f) + line([x, y, x + w / 2, y + h * 0.56, x + w, y])
/** A sheet of paper with its folded corner, and what it holds: lines, a zip, a picture, a table. */
function sheet(x, y, w, h, kind = 'text', f = C.P) {
  const c = Math.min(w, h) * 0.26
  let out = poly([x, y, x + w - c, y, x + w, y + c, x + w, y + h, x, y + h], f) + line([x + w - c, y, x + w - c, y + c, x + w, y + c])
  const ix = x + w * 0.2, iw = w * 0.6
  // (any other kind: the sheet alone, for a scene that writes on it itself)
  if (kind === 'text') for (let i = 0; i < 4; i++) out += flat(ix, y + h * 0.36 + i * h * 0.13, iw * (i === 3 ? 0.55 : 1), h * 0.05, C.M)
  if (kind === 'zip') for (let i = 0; i < 6; i++) out += flat(x + w / 2 - (i % 2 ? 0 : h * 0.07), y + h * 0.3 + i * h * 0.09, h * 0.07, h * 0.05, C.K)
  if (kind === 'photo') out += flat(ix, y + h * 0.36, iw, h * 0.44, C.T) + poly([ix, y + h * 0.8, ix + iw * 0.38, y + h * 0.5, ix + iw * 0.62, y + h * 0.66, ix + iw * 0.78, y + h * 0.56, ix + iw, y + h * 0.8], C.M, null) + flat(ix + iw * 0.66, y + h * 0.42, h * 0.06, h * 0.06, C.K)
  if (kind === 'table') for (let r = 0; r < 3; r++) for (let k = 0; k < 2; k++) out += flat(ix + k * iw * 0.54, y + h * 0.36 + r * h * 0.16, iw * 0.46, h * 0.1, r === 0 ? C.K : C.M)
  return out
}
/** A cube seen from above a corner: its three faces in three depths. */
function cube(cx, cy, s, top = C.T, left = C.A, right = C.D) {
  const a = s * 0.866, b = s * 0.5
  const T0 = [cx, cy - s], R0 = [cx + a, cy - b], B0 = [cx, cy], L0 = [cx - a, cy - b]
  const down = (p) => [p[0], p[1] + s]
  return poly([...T0, ...R0, ...B0, ...L0], top) + poly([...L0, ...B0, ...down(B0), ...down(L0)], left) + poly([...B0, ...R0, ...down(R0), ...down(B0)], right)
}
/** A film frame: its picture and the holes along both edges. */
function frame(x, y, w, h, inner = '') {
  let out = box(x, y, w, h, C.N)
  const holes = Math.floor(w / 46)
  for (let i = 0; i < holes; i++) out += flat(x + 18 + i * ((w - 36) / holes), y + 10, 18, 14, C.P) + flat(x + 18 + i * ((w - 36) / holes), y + h - 24, 18, 14, C.P)
  return out + flat(x + 14, y + 36, w - 28, h - 72, C.T) + inner
}
/** A door frame on a wall, the door swung in on `side`. */
const doorway = (x, y, w, h, side = -1) => box(x, y, w, h, C.L) + (side < 0
  ? poly([x, y, x - w * 0.42, y + h * 0.08, x - w * 0.42, y + h * 1.04, x, y + h], C.M)
  : poly([x + w, y, x + w * 1.42, y + h * 0.08, x + w * 1.42, y + h * 1.04, x + w, y + h], C.M))
/** A padlock: what only you can open; `open` lifts its shackle out on one side. */
function padlock(x, y, w, f = C.A, open = false) {
  const h = w * 0.8
  const shackle = open
    ? line([x + w * 0.24, y + h * 0.02, x + w * 0.24, y - h * 0.62, x + w * 0.76, y - h * 0.62, x + w * 0.76, y - h * 0.3])
    : line([x + w * 0.24, y + h * 0.02, x + w * 0.24, y - h * 0.5, x + w * 0.76, y - h * 0.5, x + w * 0.76, y + h * 0.02])
  return shackle + box(x, y, w, h, f) + flat(x + w / 2 - 12, y + h * 0.34, 24, h * 0.34, C.K)
}
/** A key: its square bow, its blade, two teeth. */
function key(x, y, s, f = C.A) {
  return box(x, y, s, s, f) + flat(x + s * 0.33, y + s * 0.33, s * 0.34, s * 0.34, C.G) + line([x + s, y + s / 2, x + s * 2.6, y + s / 2]) + line([x + s * 2.2, y + s / 2, x + s * 2.2, y + s * 0.95]) + line([x + s * 2.55, y + s / 2, x + s * 2.55, y + s * 0.85])
}
/** A table: its top and two legs, seen from the front. */
const table = (x, y, w) => box(x + 40, y + 34, 28, 400, C.M) + box(x + w - 68, y + 34, 28, 400, C.M) + box(x, y, w, 34, C.P)
/** A tray for letters, seen from the front: open, its back higher. */
const tray = (x, y, w, h) => box(x + 30, y - h * 0.5, w - 60, h * 0.5, C.T) + poly([x, y, x + w, y, x + w - 40, y + h, x + 40, y + h], C.P)
/** A mailbox, seen from the front: its round top, the inside, its flag (up or down), its post running out of the picture. */
function mailbox(x, y, w, h, flag = 'down') {
  const r = w / 2, top = y + r * 0.6
  let out = box(x + w / 2 - 32, y + h, 64, 900, C.M)
  out += flag === 'up' ? box(x + w - 6, y + 20, 22, h * 0.6, C.A) + box(x + w - 6, y + 20, 120, 76, C.A) : box(x + w, y + h * 0.52, 170, 22, C.A) + box(x + w + 110, y + h * 0.52 - 70, 60, 92, C.A)
  out += path(`M${x} ${y + h}V${top}A${r} ${r * 0.6} 0 0 1 ${x + w} ${top}V${y + h}Z`, C.P)
  return out + path(`M${x + 40} ${y + h}V${top + 14}A${r - 40} ${(r - 40) * 0.56} 0 0 1 ${x + w - 40} ${top + 14}V${y + h}Z`, C.N, null)
}
/** A cardboard box, closed, seen from the front: its lid, the tape down the middle, its label. */
function carton(x, y, w, h, f = C.M, label = true) {
  return box(x, y + h * 0.24, w, h * 0.76, f) + poly([x - w * 0.05, y + h * 0.24, x + w * 0.06, y, x + w * 0.94, y, x + w * 1.05, y + h * 0.24], C.T) +
    flat(x + w / 2 - w * 0.07, y + SW / 2, w * 0.14, h * 0.5, C.P) + (label ? box(x + w * 0.58, y + h * 0.56, w * 0.3, h * 0.26, C.P) + flat(x + w * 0.63, y + h * 0.64, w * 0.2, 12, C.K) + flat(x + w * 0.63, y + h * 0.72, w * 0.13, 10, C.M) : '')
}
/** A speech bubble: a square with its point below (the weevils bubble), on the left or the right. */
function bubble(x, y, w, h, f = C.P, side = 'left') {
  const t = side === 'left' ? [x + 60, y + h, x + 60, y + h + 64, x + 140, y + h] : [x + w - 60, y + h, x + w - 60, y + h + 64, x + w - 140, y + h]
  return poly(t, f) + box(x, y, w, h, f) + flat(side === 'left' ? x + 60 + SW / 2 : x + w - 140, y + h - SW, 80 - SW / 2, SW * 2, f)
}
/** The hand that taps (the icon set's « tap »), white with its ink line. */
function hand(x, y, size) {
  const k = size / 24
  return `<path transform="translate(${n(x)} ${n(y)}) scale(${n(k * 1000) / 1000})" d="M9 14V3h3v7h3v1.5h3V13h2v5l-2 4h-8l-5-6.5 1.8-1.5L9 14z" fill="${C.P}" stroke="${C.K}" stroke-width="${n((SW / k) * 100) / 100}"/>`
}
/** A square clock (the icon set's): its four marks, its two hands at `hour`. */
function clock(x, y, s, hour, f = C.P) {
  const cx = x + s / 2, cy = y + s / 2
  let out = box(x, y, s, s, f)
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) out += flat(cx + dx * s * 0.38 - 9, cy + dy * s * 0.38 - 9, 18, 18, C.K)
  const hr = ((hour % 12) / 12) * Math.PI * 2 - Math.PI / 2
  return out + line([cx, cy - s * 0.3, cx, cy]) + line([cx, cy, cx + Math.cos(hr) * s * 0.2, cy + Math.sin(hr) * s * 0.2], C.A, SW * 1.3) + flat(cx - 10, cy - 10, 20, 20, C.K)
}
/** A square lens and its handle (the icon set's « search »). */
const lens = (x, y, s, f = C.P) => line([x + s - 4, y + s - 4, x + s * 1.5, y + s * 1.5], C.K, SW * 2.2) + box(x, y, s, s, f, C.K, SW * 1.3)
/** A light bulb: its round glass narrowing to the neck (one outline), the filament, the screw under it. */
function bulb(cx, by, s, f = C.A) {
  const r = s * 0.42, nw = s * 0.2, top = by - s * 0.3
  const gy = top - s * 0.3 - r * 0.86 // the glass's centre
  return path(`M${n(cx - nw)} ${n(top)}V${n(gy + r * 0.86)}A${n(r)} ${n(r)} 0 1 1 ${n(cx + nw)} ${n(gy + r * 0.86)}V${n(top)}Z`, f) +
    line([cx - nw * 0.5, top, cx - nw * 0.5, gy + r * 0.2, cx + nw * 0.5, gy + r * 0.2, cx + nw * 0.5, top], C.K, SW * 0.8) +
    box(cx - nw - 10, top, nw * 2 + 20, s * 0.11, C.P) + box(cx - nw - 10, top + s * 0.11, nw * 2 + 20, s * 0.11, C.M) + flat(cx - nw * 0.5, top + s * 0.22 + SW / 2, nw, s * 0.08 - SW / 2, C.K)
}
/** At most three words, bold weevils type: only words the post itself says (groundSpec). `fit`: the width they must
 *  hold in; the size given is an estimate, server/cover.mjs measures the real line and shrinks it when it runs over. */
function words(text, x, y, size, fit, f = C.K, anchor = 'start') {
  const esc = String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  return `<text x="${n(x)}" y="${n(y)}" font-family="Adwaita Sans" font-weight="800" font-size="${size}" letter-spacing="-0.025em" fill="${f}" text-anchor="${anchor}"${fit ? ` data-fit="${n(fit)}"` : ''}>${esc}</text>`
}
/** What is not there: an outline in dashes (a letter that did not come, a row that was removed, an empty list). */
const dashed = (x, y, w, h) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="none" stroke="${C.M}" stroke-width="${SW}" stroke-dasharray="34 26"/>`
/** A pile of coins seen from the side, the top one in the accent. */
function coins(x, by, k, w = 150, h = 40) {
  let out = ''
  for (let i = 0; i < k; i++) out += box(x, by - (i + 1) * (h + 6), w, h, i === k - 1 ? C.A : C.P)
  return out
}
/** A bin, seen from the front: its lid, its ribs. */
function bin(x, y, w, h) {
  let out = poly([x, y, x + w, y, x + w - 36, y + h, x + 36, y + h], C.P)
  for (let i = 1; i <= 3; i++) out += line([x + (w * i) / 4, y + 50, x + 36 + ((w - 72) * i) / 4, y + h - 40], C.M, SW * 0.8)
  return out + box(x - 26, y - 44, w + 52, 44, C.M) + box(x + w / 2 - 50, y - 78, 100, 34, C.M)
}
const floor = (y = 700) => flat(0, y, W, H - y, C.T)
const wallL = (w = 540) => flat(0, 0, w, H, C.T)
const wallR = (w = 440) => flat(W - w, 0, w, H, C.T)
const wallTop = (h = 560) => flat(0, 0, W, h, C.T)

// ---------------------------------------------------------------------------------------------------------------
// Scenes. Each is generic (a kind of news, never one post), drawn from a few clamped parameters, with a second
// composition (v = 1) so the same scene twice in a row is not the same card, and a `plain` form that shows the
// subject alone (the fallback's). `about` and `params` are what the model reads to choose (server/foryou-covers.ts).
// What holds a scene to its post:
//   keys     words that name the scene's subject (English and French): the no-model fallback picks by them;
//   loose    everyday words that only hint at it (« app », « page »): tried when no scene's keys matched;
//   lead     the scene is an outcome the post states in so many words (it failed, nothing to do): its keys win over
//            a subject named earlier in the same line;
//   says     the scene asserts something: the model may choose it only for a post that holds one of these words;
//   claims   the same for one value of a parameter (a machine « ready », a cause « found »): unsaid, it is dropped;
//   stated   how one count must be stated, when its digits alone prove nothing (an hour: « 6 pm », « 18:00 », never
//            a stray « 18 »; a percentage: with its sign).

/** Whole words among these (letters with accents included; `\w*` runs to the end of the word). */
const K = (alts) => new RegExp(`(?<![\\p{L}\\d])(?:${alts.replaceAll('\\w*', '[\\p{L}\\d]*')})(?![\\p{L}\\d])`, 'iu')

const int = (v, lo, hi, d) => (Number.isFinite(+v) && v !== null && v !== '' && typeof v !== 'boolean' ? Math.max(lo, Math.min(hi, Math.round(+v))) : d)
const oneOf = (v, list, d = list[0]) => (list.includes(v) ? v : d)
const bool = (v, d) => (typeof v === 'boolean' ? v : d)

export const SCENES = {
  'screen-detail': {
    about: 'A detail of an interface fixed or changed: a row, a button, a text on a screen.',
    params: { device: 'phone | window', part: 'row | button | text', at: 'which of the 5 rows, 0 to 4' },
    keys: K('rows?|buttons?|layout|settings|interface|menus?|screens?|ui|icons?|align\\w*|bubbles?|cards?|écrans?|boutons?|réglages?|bulles?|icônes?|cartes?|mise en page|affichage'),
    loose: K('apps?|applications?|pages?|phones?|mobile|téléphones?|sites?|website|web'),
    clean: (p) => ({ device: oneOf(p.device, ['phone', 'window']), part: oneOf(p.part, ['row', 'button', 'text']), at: int(p.at, 0, 4, 2) }),
    draw(p, v) {
      if (p.plain) {
        // The subject alone: a screen and what it holds (a picture, a heading, words). A phone, or a window.
        const scene = (x, y, w, h) => flat(x, y, w, h, C.A) + poly([x, y + h, x + w * 0.36, y + h * 0.42, x + w * 0.58, y + h * 0.7, x + w * 0.76, y + h * 0.5, x + w, y + h], C.D, null) + flat(x + w * 0.72, y + h * 0.16, h * 0.18, h * 0.18, C.P)
        if (v) return wallL(420) + windowFrame(210, 130, 880, 900) + flat(270, 250, 200, 26, C.K) + flat(270, 310, 150, 20, C.M) + flat(270, 360, 180, 20, C.M) + flat(270, 410, 120, 20, C.M) + scene(540, 250, 490, 300) + flat(540, 600, 400, 30, C.K) + flat(540, 660, 490, 22, C.M) + flat(540, 710, 430, 22, C.M) + flat(540, 760, 300, 22, C.M)
        return wallR(520) + phone(330, 64, 500, 900) + scene(392, 180, 376, 260) + flat(392, 490, 300, 30, C.K) + flat(392, 550, 376, 22, C.M) + flat(392, 600, 330, 22, C.M) + flat(392, 650, 220, 22, C.M) + box(392, 730, 200, 76, C.P) + flat(432, 758, 120, 20, C.K)
      }
      if (p.device === 'window') {
        const x = v ? 110 : 250, y = 110
        let out = (v ? wallR(380) : wallL(420)) + windowFrame(x, y, 840, 900)
        const rows = [[0.5, 40], [0.78, 26], [0.62, 26], [0.7, 26], [0.44, 26]]
        rows.forEach(([k, h], i) => {
          const ry = y + 130 + i * 118, on = !p.plain && i === p.at
          if (p.part === 'button' && i === 4) return void (out += box(x + 70, ry, 300, 84, p.plain ? C.M : C.A) + flat(x + 120, ry + 32, 200, 20, p.plain ? C.K : C.P))
          if (on && p.part !== 'button') out += flat(x + SW / 2, ry - 30, 840 - SW, h + 60, C.T)
          out += p.part === 'row' ? row(x + 70, ry, 640, { on, h: 60, bar: k, sub: 0.3 }) : flat(x + 70, ry, 700 * k, h, on ? C.A : i === 0 ? C.K : C.M)
        })
        return out
      }
      const x = v ? 150 : 350, y = 64, w = 500
      let out = (v ? wallR(470) : wallL(540)) + phone(x, y, w, 900)
      const gx = x + 62
      for (let i = 0; i < 5; i++) {
        const ry = y + 150 + i * 140, on = !p.plain && i === p.at
        if (p.part === 'button' && i >= 3) continue
        if (on) out += flat(x + SW / 2, ry - 30, w - SW, 136, C.T)
        out += p.part === 'text' ? flat(gx, ry + 10, (w - 124) * [0.72, 0.9, 0.84, 0.6, 0.76][i], 26, on ? C.A : C.M) + flat(gx, ry + 56, (w - 124) * [0.5, 0.62, 0.3, 0.5, 0.38][i], 18, C.T)
          : row(gx, ry, w - 124, { on: on && p.part === 'row', h: 76, bar: [0.72, 0.5, 0.84, 0.6, 0.66][i], sub: [0.42, 0.62, 0.3, 0.5, 0.38][i] })
      }
      if (p.part === 'button') out += box(gx, y + 600, w - 124, 110, p.plain ? C.M : C.A) + flat(gx + 90, y + 644, w - 304, 22, p.plain ? C.K : C.P)
      // The guide: the row now sits on the same line as the others.
      if (p.part === 'row' && !p.plain) out += line([gx, 22, gx, H], C.A, 7) + line([gx - 22, 22, gx + 22, 22], C.A, 7)
      return out
    },
  },

  checks: {
    about: 'A run of checks or tests and how it went: N passed of M.',
    params: { total: 'how many checks, 1 to 8, only if the post states it', passed: 'how many passed, only if the post states it', result: 'passed | failed: how the whole run went, when the post says so without numbers', on: 'machines (each check is a machine) | list' },
    counts: ['total', 'passed'],
    keys: K('tests?|checks?|suite|passed|hardening|vérifi\\w*|essais?|contrôles?'),
    says: /test|check|suite|pass|fail|\brun|\bran\b|vérifi|essai|contrôl|réussi|échou/i,
    claims: { result: { passed: /pass|green|succe|all good|réussi|vert|\bok\b/i, failed: /fail|broke|error|\bred\b|échou|erreur|rouge/i } },
    clean(p) {
      const total = int(p.total, 1, 8, int(p.passed, 1, 8, undefined))
      // A total without « how many passed » ticks nothing: an outcome is never assumed.
      return { ...(total ? { total, passed: int(p.passed, 0, total, undefined) } : ['passed', 'failed'].includes(p.result) ? { result: p.result } : {}), on: oneOf(p.on, ['machines', 'list']) }
    },
    draw(p, v) {
      const counted = !p.plain && p.total
      const total = counted ? p.total : 4
      if (!counted && !p.plain && p.result) {
        // How the run went, with no count the post did not give: one sheet, one mark.
        const x = v ? 420 : 300, ok = p.result === 'passed'
        return (v ? wallL(560) : floor(640)) + box(x, 100, 600, 900, C.P) + box(x + 190, 60, 220, 80, C.M) + box(x + 150, 250, 300, 300, C.A) +
          icon(ok ? 'check' : 'minus', x + 190, 290, 220, C.P, SW * 2.2) + flat(x + 90, 640, 420, 28, C.K) + flat(x + 90, 710, 300, 24, C.M)
      }
      if (p.on === 'list' || !counted) {
        // A list on a clipboard: a box per check, ticked or marked.
        const x = v ? 420 : 300, y = 60, w = 600, rh = Math.min(150, 700 / total)
        let out = (v ? wallL(560) : floor(640)) + box(x, y + 40, w, 900, C.P) + box(x + w / 2 - 110, y, 220, 80, C.M)
        for (let i = 0; i < total; i++) {
          const ry = y + 150 + i * rh, s = Math.min(76, rh * 0.62), known = counted && p.passed !== undefined, ok = known && i < p.passed, bad = known && i >= p.passed
          // A check that did not pass is ink, never the accent: a post's accent may be green, and green reads as a pass.
          out += box(x + 60, ry, s, s, bad ? C.K : C.P) + flat(x + 60 + s + 34, ry + s / 2 - 12, (w - 200 - s) * [0.8, 0.6, 0.9, 0.7, 0.5, 0.85, 0.65, 0.75][i], 24, bad ? C.K : C.M)
          if (ok) out += icon('check', x + 60 + s * 0.1, ry + s * 0.1, s * 0.8, C.K, SW * 1.1)
          if (bad) out += icon('minus', x + 60 + s * 0.1, ry + s * 0.1, s * 0.8, C.P, SW * 1.3)
        }
        return out
      }
      // Never one alone on the last row: four are two by two, and a shorter last row sits in the middle.
      const cols = total <= 3 ? total : total === 4 ? 2 : total <= 6 ? 3 : 4, rows = Math.ceil(total / cols)
      // Wide enough apart that two bases never read as one bar.
      const cw = cols === 4 ? 210 : 270, ch = cw * 0.63, gx = cols === 4 ? 76 : 110, gy = 130
      const ox = (W - (cols * cw + (cols - 1) * gx)) / 2, oy = (H - (rows * ch + (rows - 1) * gy)) / 2 + (v ? 40 : 10)
      const last = total - (rows - 1) * cols, inset = ((cols - last) * (cw + gx)) / 2
      // The floor they stand on, or the wall behind them.
      let out = v ? wallTop(oy - 50 + (rows > 1 ? ch + gy / 2 : ch / 2) + 50) : flat(0, oy + (rows - 1) * (ch + gy) + ch + 28, W, H, C.T)
      for (let i = 0; i < total; i++) {
        const row = Math.floor(i / cols)
        const cx = ox + (i % cols) * (cw + gx) + (row === rows - 1 ? inset : 0), cy = oy + row * (ch + gy), known = p.passed !== undefined, ok = known && i < p.passed, s = ch * 0.66
        out += laptop(cx, cy, cw, ch, ok || !known ? C.P : C.K)
        if (known) out += ok ? icon('check', cx + cw / 2 - s / 2, cy + (ch - s) / 2, s, C.K, SW * 1.25) : icon('minus', cx + cw / 2 - s / 2, cy + (ch - s) / 2, s, C.P, SW * 1.5)
      }
      return out
    },
  },

  'mail-in': {
    about: 'A mail, a lead or a message from outside arrived.',
    params: { count: 'how many arrived, 1 to 3, only if the post states it' },
    counts: ['count'],
    keys: K('e-?mails?|mails?|inbox|leads?|opportunit\\w*|courriels?|boîte de réception|boîte mail|newsletters?|prospects?'),
    says: /mail|inbox|message|lead|opportunit|newsletter|courriel|boîte|letter|lettre|repl|répon|prospect|wrote|écrit/i,
    clean: (p) => ({ count: int(p.count, 1, 3, 1) }),
    draw(p, v) {
      if (p.plain) return v ? wallTop(520) + turned(envelope(300, 250, 600, 380, C.A), -4, 600, 440) : floor() + envelope(300, 330, 600, 370, C.P)
      if (v) {
        // Dropping into the tray.
        let out = wallL(600) + tray(250, 640, 700, 200)
        for (let i = 0; i < p.count; i++) out += turned(envelope(360 + i * 70, 150 + i * 120, 480, 280, i === p.count - 1 ? C.A : C.P), -8 + i * 6, 600, 300)
        return out
      }
      // What arrived, and nothing under it: a pile of older letters would be a count the post never gave.
      let out = floor(640)
      for (let i = 0; i < p.count; i++) {
        const ex = 330 + (i - (p.count - 1) / 2) * 170, ey = 250 + i * 50 - (p.count - 1) * 25
        out += turned(envelope(ex, ey, 540, 320, i === p.count - 1 ? C.A : C.P), -5 + i * 6, ex + 270, ey + 160)
      }
      return out
    },
  },

  'inbox-empty': {
    about: 'Mail only: a mailbox or an inbox checked and found empty, no new mail, no new message. Never for anything else that turned out to need nothing (that is « all-clear »).',
    params: {},
    says: /mail|inbox|message|lead|newsletter|courriel|boîte|lettre|letter|prospect/i,
    clean: () => ({}),
    draw(_p, v) {
      if (!v) return floor() + mailbox(380, 140, 400, 380, 'down')
      // The tray, and above it the outline of the letter that is not there.
      const dash = (pts) => `<polyline points="${pts.join(' ')}" fill="none" stroke="${C.M}" stroke-width="${SW}" stroke-dasharray="34 26"/>`
      return floor(620) + dash([380, 130, 820, 130, 820, 400, 380, 400, 380, 130]) + dash([380, 130, 600, 290, 820, 130]) + tray(210, 600, 780, 220) + flat(300, 560, 600, 34, C.N)
    },
  },

  'question-door': {
    about: 'Something waits for the person: a question, an approval, a decision only they can take.',
    params: {},
    keys: K('waiting for you|your ok|approval|approve|decide|decision|à toi|ton accord|ta décision|à vous'),
    says: /\?|wait|need|your|approv|decid|confirm|choose|choice|tell me|let me know|attend|besoin|accord|décid|chois|dis-moi|ton |ta |votre/i,
    clean: () => ({}),
    draw(p, v) {
      const x = v ? 300 : 430
      let out = floor() + (v ? poly([x, 700, x + 360, 700, x + 220, 900, x - 140, 900], C.L, null) : poly([x, 700, x + 360, 700, x + 500, 900, x - 140, 900], C.L, null))
      out += doorway(x, 110, 360, 590, v ? 1 : -1)
      return out + (p.plain ? '' : icon('waits', x + 30, 200, 300, C.LA, 40))
    },
  },

  'files-in': {
    about: 'Files handled: files a box or a field now accepts, files uploaded, attached, imported or packed.',
    params: { files: 'up to 4 of: text | zip | photo | table' },
    keys: K('files?|fichiers?|pdfs?|zips?|uploads?|attach\\w*|imports?|pièces? jointes?|téléversements?'),
    says: /file|fichier|pdf|zip|upload|attach|import|pièce|document|photo|image|téléver|archive|csv|export/i,
    clean: (p) => ({ files: (Array.isArray(p.files) && p.files.length ? p.files : ['text', 'zip', 'photo', 'table']).slice(0, 4).map((k) => oneOf(k, ['text', 'zip', 'photo', 'table'])) }),
    draw(p, v) {
      if (v) {
        // Into an open box, from above.
        let out = floor(660)
        p.files.forEach((k, i) => (out += turned(sheet(250 + i * 190, 70 + (i % 2) * 90, 170, 220, k), -10 + i * 7, 335 + i * 190, 180)))
        out += box(330, 520, 540, 300, C.M) + poly([330, 520, 240, 430, 380, 430, 330, 520], C.T) + poly([870, 520, 960, 430, 820, 430, 870, 520], C.T) + flat(330 + SW / 2, 520, 540 - SW, 40, C.N)
        return p.plain ? out : out + line([600, 330, 600, 440], C.A) + head(600, 470, 'down', C.A)
      }
      let out = flat(150, 0, 900, 640, C.T)
      const spots = [[200, 120, 200, 260], [450, 50, 200, 260], [560, 440, 200, 260], [840, 210, 180, 234]]
      p.files.forEach((k, i) => (out += sheet(...spots[i], k)))
      if (p.plain) return out
      // The writing box, its « + » in the accent: it takes them now.
      return out + box(80, 600, 1040, 190, C.P) + box(118, 638, 114, 114, C.A) + icon('plus', 137, 657, 76, C.P, SW * 1.4) + flat(276, 666, 8, 58, C.K)
    },
  },

  'link-jump': {
    about: 'A link or a tap that now leads somewhere: a link fixed, a jump to the right place, a new shortcut.',
    params: {},
    keys: K('links?|liens?|shortcuts?|raccourcis?'),
    says: /link|lien|jump|tap|click|open|shortcut|leads to|goes to|redirect|raccourci|ouvr|mène|renvoie|touch/i,
    clean: () => ({}),
    draw(p, v) {
      if (v) {
        // From one page to the next.
        let out = floor(720) + box(90, 150, 440, 560, C.P) + flat(140, 210, 300, 30, C.K)
        for (let i = 0; i < 3; i++) out += flat(140, 290 + i * 70, [330, 260, 300][i], 24, C.M)
        out += flat(140, 520, 230, 30, C.A) + hand(300, 500, 180)
        if (p.plain) return out
        out += line([370, 535, 600, 535, 600, 330, 640, 330], C.A) + head(664, 330, 'right', C.A)
        out += box(680, 110, 440, 560, C.P, C.A, SW * 1.3) + flat(730, 170, 280, 30, C.K)
        for (let i = 0; i < 4; i++) out += flat(730, 250 + i * 70, [330, 290, 320, 200][i], 24, C.M)
        return out
      }
      let out = wallL(270)
      const x = 330
      out += flat(x, 90, 460, 28, C.M) + flat(x, 140, 330, 28, C.M) + flat(x, 196, 280, 30, C.A)
      if (!p.plain) out += line([x + 280, 211, x + 770, 211, x + 770, 715, x + 700, 715], C.A) + head(x + 678, 715, 'left', C.A)
      out += hand(x + 196, 190, 190) + flat(x + 330, 330, 500, 96, C.T) + flat(x + 366, 364, 280, 26, C.K) + flat(x, 460, 420, 28, C.M) + flat(x, 510, 500, 28, C.M)
      return out + box(x - 30, 600, 700, 230, C.P, p.plain ? C.K : C.A, SW * 1.3) + flat(x + 10, 646, 520, 30, C.K) + flat(x + 10, 702, 590, 28, C.M) + flat(x + 10, 754, 380, 28, C.M)
    },
  },

  rename: {
    about: 'A thing renamed or given a name. The one scene with words: the new name, exactly as the post writes it.',
    params: { words: 'the new name, at most 3 words, copied verbatim from the post', figure: 'what was renamed: thing | agent | devil | file' },
    verbatim: ['words'],
    keys: K('renam\\w*|renomm\\w*|now called|new name|nouveau nom|s\'appelle désormais'),
    clean(p) {
      // Three words and 28 letters at most, and never a word cut in two (one word longer than that is cut).
      const parts = String(p.words ?? '').replace(/[«»"“”]/g, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 3)
      while (parts.length > 1 && parts.join(' ').length > 28) parts.pop()
      return { words: parts.join(' ').slice(0, 28), figure: oneOf(p.figure, ['thing', 'agent', 'devil', 'file']) }
    },
    draw(p, v) {
      const name = p.plain ? '' : p.words
      // The name on its tag, whole: on one line while it stays readable, else on two (never more than three words).
      // 0.6 em a letter is the bold face's width with room to spare; cover.mjs measures the real line and shrinks it.
      const EM = 0.6, ROOM = 510
      const fits = (t) => Math.min(84, Math.floor(ROOM / (Math.max(1, t.length) * EM)))
      let lines = [name]
      const parts = name.split(' ')
      if (fits(name) < 58 && parts.length > 1) {
        const cuts = parts.slice(1).map((_w, i) => [parts.slice(0, i + 1).join(' '), parts.slice(i + 1).join(' ')])
        lines = cuts.sort((a, b) => Math.max(a[0].length, a[1].length) - Math.max(b[0].length, b[1].length))[0]
      }
      const longest = Math.max(...lines.map((l) => l.length)), size = fits('x'.repeat(longest))
      const tw = Math.max(320, Math.min(640, longest * size * EM + 130)), th = lines.length > 1 ? 150 + size * 1.12 : 160
      const fx = v ? 640 : 150
      // Beside the figure, or under it: the tag never covers what it names.
      const tx = v ? Math.max(40, fx + 150 - tw) : Math.min(W - tw - 40, 600), ty = v ? 620 : 420
      let out = v ? wallR(600) : wallTop(500)
      out += flat(fx, v ? 110 : 150, 420, 420, C.A)
      const fy = v ? 110 : 150
      out += p.figure === 'agent' || p.figure === 'devil' ? pixel(p.figure === 'agent' ? 'ghost' : 'devil', fx + 42, fy + 42, 336, C.K) : p.figure === 'file' ? sheet(fx + 90, fy + 50, 240, 320, 'text') : cube(fx + 210, fy + 270, 130, C.P, C.T, C.M)
      // The tag on its string.
      out += v ? line([fx + 80, fy + 420, fx + 80, ty]) : line([fx + 420, 236, tx + 70, 236, tx + 70, 420])
      out += box(tx, ty, tw, th, C.P) + flat(tx + 32, ty + 32, 24, 24, C.K)
      if (!name) return out + flat(tx + 82, ty + 66, tw - 150, 28, C.M)
      lines.forEach((l, i) => (out += words(l, tx + 82, ty + (lines.length > 1 ? 58 + size * 0.5 : 80 + size * 0.31) + i * size * 1.12, size, tw - 82 - 40)))
      return out
    },
  },

  'build-once': {
    about: 'Made once and reused everywhere: a shared part, a template, one object that many screens or shots use.',
    params: { uses: 'how many reuse it, 2 to 4, only if the post states it', into: 'frames (film shots) | screens' },
    counts: ['uses'],
    keys: K('reus\\w*|templates?|components?|réutilis\\w*|gabarits?|composants?'),
    says: /reus|once|shared|template|component|same|every|each|common|réutilis|partag|gabarit|composant|même|chaque|commun|une seule fois/i,
    claims: { into: { frames: /film|video|shot|clip|frame|scene|trailer|vidéo|plan|séquence/i } },
    clean: (p) => ({ uses: int(p.uses, 2, 4, 2), into: oneOf(p.into, ['screens', 'frames']) }),
    draw(p, v) {
      const k = p.uses
      // The subject alone: the one part, and nothing said about where it goes.
      if (p.plain) return v ? wallTop(520) + cube(600, 520, 200) : wallL(520) + cube(520, 560, 220)
      if (v) {
        // The one on top, its uses in a row under it.
        let out = wallTop(400) + cube(600, 290, 150)
        const cw = k === 4 ? 220 : 280, gap = (W - 160 - k * cw) / (k - 1)
        for (let i = 0; i < k; i++) {
          const cx = 80 + i * (cw + gap)
          out += line([600, 440, 600, 500, cx + cw / 2, 500, cx + cw / 2, 540], C.A) + head(cx + cw / 2, 566, 'down', C.A)
          out += p.into === 'screens' ? laptop(cx, 580, cw, cw * 0.62) : frame(cx, 580, cw, cw * 0.72)
          out += cube(cx + cw / 2, 580 + cw * 0.4, cw * 0.13)
        }
        return out
      }
      let out = wallL(520) + cube(270, 480, 180)
      const fh = k === 4 ? 170 : k === 2 ? 260 : 220, gap = k === 4 ? 26 : 34, fy0 = (H - (k * fh + (k - 1) * gap)) / 2
      for (let i = 0; i < k; i++) {
        const fy = fy0 + i * (fh + gap), inner = cube(860 + (i - 1) * 60, fy + fh / 2 + fh * 0.12, fh * 0.26)
        out += p.into === 'screens' ? box(640, fy, 500, fh, C.P) + flat(640 + SW / 2, fy + SW / 2, 500 - SW, 30, C.T) + inner : frame(640, fy, 500, fh, inner)
        out += line([450, 480, 560, 480, 560, fy + fh / 2, 600, fy + fh / 2], C.A) + head(624, fy + fh / 2, 'right', C.A)
      }
      return out
    },
  },

  machine: {
    about: 'A machine and its state: a server or a computer waiting, costing money, busy, asleep or ready.',
    params: { kind: 'server | computer', state: 'none (just the machine) | waiting (on the person) | costing (a price, a bill) | busy | asleep | ready' },
    keys: K('servers?|vps|hosting|daemon|backend|gpus?|machines?|laptops?|computers?|serveurs?|hébergement|ordinateurs?'),
    claims: { state: {
      waiting: /wait|attend/i, costing: /cost|price|pric|bill|€|\$|month|coût|prix|factur|tarif/i, busy: /busy|working|running|load|full|occup|charg|tourne|satur/i,
      asleep: /sleep|asleep|idle|stopp|shut|\boff\b|veille|éteint|arrêt|endormi/i, ready: /ready|\bup\b|works|working|online|running|fixed|restart|prêt|fonctionne|en ligne|répar|relanc|redémarr/i,
    } },
    clean: (p) => ({ kind: oneOf(p.kind, ['server', 'computer']), state: oneOf(p.state, ['none', 'waiting', 'costing', 'busy', 'asleep', 'ready']) }),
    draw(p, v) {
      const mx = v ? 620 : 130
      let out = v ? wallL(520) : floor(720)
      out += p.kind === 'computer' ? monitor(mx, 220, 470, 330, C.P) : server(mx + 20, 190, 420, 3, 130, p.plain || p.state !== 'busy' ? [] : [0, 1, 2])
      if (p.plain || p.state === 'none') return out + (p.kind === 'computer' ? flat(mx + 60, 290, 240, 26, C.M) + flat(mx + 60, 350, 320, 26, C.M) + flat(mx + 60, 410, 180, 26, C.M) : '')
      const sx = v ? 130 : 700, sy = 250
      // Beside it, the one sign of its state.
      if (p.state === 'waiting') out += box(sx, sy, 340, 340, C.A) + icon('waits', sx + 60, sy + 60, 220, C.P, SW * 2.4)
      if (p.state === 'ready') out += box(sx, sy, 340, 340, C.A) + icon('check', sx + 50, sy + 50, 240, C.P, SW * 2.4)
      if (p.state === 'asleep') out += box(sx, sy, 340, 340, C.N) + icon('sleep', sx + 60, sy + 60, 220, C.P, SW * 1.6)
      if (p.state === 'busy') out += box(sx, sy, 340, 340, C.P) + icon('star', sx + 60, sy + 60, 220, C.OK, SW * 2.2)
      // One pile of coins: what it costs, with no figure and no direction (piles that rise would say « more »).
      if (p.state === 'costing') out += coins(sx + 30, sy + 370, 5, 280, 62)
      return out
    },
  },

  playing: {
    about: 'Something plays on a screen: a video, an episode, a clip, a recording, with or without subtitles.',
    params: { progress: 'how far it is, 0.15 to 0.85', subtitles: 'true when the post speaks of subtitles' },
    keys: K('videos?|episodes?|clips?|subtitles?|playing|reels?|films?|trailers?|vidéos?|sous-titres?|épisodes?|bande-annonce'),
    says: /video|episode|clip|play|record|film|reel|subtitle|trailer|vidéo|épisode|sous-titre|enregistr|bande-annonce|lecture/i,
    clean: (p) => ({ progress: Math.max(0.15, Math.min(0.85, Number(p.progress) || 0.42)), subtitles: bool(p.subtitles, false) }),
    draw(p, v) {
      const at = p.progress
      if (v) {
        // A phone held sideways, the play sign on its picture.
        let out = wallTop(450) + box(110, 190, 980, 500, C.N) + flat(170, 250, 860, 380, C.D) + poly([170, 630, 480, 380, 660, 520, 800, 430, 1030, 630], C.A, null)
        out += poly([540, 350, 700, 440, 540, 530], C.P)
        return out + (p.subtitles ? flat(410, 560, 380, 24, C.P) : '') + (p.plain ? '' : flat(170, 760, 860, 18, C.M) + flat(170, 760, 860 * at, 18, C.K) + box(170 + 860 * at - 16, 738, 32, 62, C.P))
      }
      let out = floor(650) + box(120, 60, 960, 540, C.N)
      out += flat(184, 124, 832, 360, C.D) + poly([184, 484, 450, 270, 640, 410, 800, 310, 1016, 484], C.A, null) + flat(830, 170, 80, 80, C.T)
      if (p.subtitles) out += flat(380, 512, 440, 26, C.P) + flat(450, 552, 300, 26, C.P)
      return out + (p.plain ? '' : flat(120, 690, 960, 18, C.M) + flat(120, 690, 960 * at, 18, C.K) + box(120 + 960 * at - 16, 668, 32, 62, C.P))
    },
  },

  'light-dark': {
    about: 'Light and dark: a theme, a look that follows day and night, a display setting.',
    params: {},
    twin: false, // it holds both halves itself: its night twin is the same picture
    keys: K('themes?|dark mode|light mode|dark theme|thèmes?|mode sombre|mode clair|appearance|apparence'),
    says: /theme|dark|light|night|\bday|appearance|thème|sombre|clair|nuit|jour|apparence/i,
    clean: () => ({}),
    draw(_p, v) {
      const bars = (x, y, f1, f2) => [0, 1, 2, 3].map((i) => flat(x, y + i * 120, [150, 110, 140, 90][i], 26, f1) + flat(x, y + i * 120 + 42, [100, 130, 80, 120][i], 16, f2)).join('')
      // A crescent: two arcs, one line.
      const moon = (cx, cy, r) => path(`M${n(cx + r * 0.35)} ${n(cy - r * 0.94)}A${r} ${r} 0 1 0 ${n(cx + r * 0.35)} ${n(cy + r * 0.94)}A${n(r * 1.25)} ${n(r * 1.25)} 0 0 1 ${n(cx + r * 0.35)} ${n(cy - r * 0.94)}Z`, '#ffffff', '#ece9f3')
      const sun = (cx, cy, s) => box(cx - s / 2, cy - s / 2, s, s, C.A) + [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => line([cx + dx * s * 0.86, cy + dy * s * 0.86, cx + dx * s * 1.24, cy + dy * s * 1.24], C.A)).join('')
      if (v) {
        // Two phones, the same screen by day and by night.
        return flat(600, 0, 600, H, C.N) + box(150, 170, 330, 900, '#ffffff') + bars(200, 300, C.M, C.T) + box(720, 170, 330, 900, C.N, '#ece9f3') + bars(770, 300, C.Q, '#36343e') + sun(315, 86, 70) + moon(880, 86, 62)
      }
      let out = flat(600, 0, 600, H, C.N) + flat(400, 130, 200, 900, '#ffffff') + flat(600, 130, 200, 900, '#17151d')
      out += bars(440, 290, C.M, C.T).replace(/width="(\d+(?:\.\d+)?)"/g, (_m, w) => `width="${Math.min(+w, 130)}"`) + bars(640, 290, C.Q, '#36343e').replace(/width="(\d+(?:\.\d+)?)"/g, (_m, w) => `width="${Math.min(+w, 130)}"`)
      out += line([600, 130, 400, 130, 400, H]) + line([600, 130, 800, 130, 800, H], '#ece9f3')
      return out + sun(200, 260, 120) + moon(990, 260, 110)
    },
  },

  idea: {
    about: 'An idea, a proposal, something imagined and not built yet, shown as an object.',
    params: { object: 'bulb (any idea) | gift (a product, an offer) | plant (something to grow) | box (a thing to make)' },
    keys: K('ideas?|idées?|proposals?|what if|imagine|concepts?|pitch|propositions?|et si'),
    clean: (p) => ({ object: oneOf(p.object, ['bulb', 'gift', 'plant', 'box']) }),
    draw(p, v) {
      const cx = v ? 780 : 600, ty = v ? 620 : 560
      let out = (v ? wallL(420) : wallTop(ty)) + (v ? box(cx - 190, ty, 380, 400, C.P) : table(170, ty, 860))
      if (p.object === 'bulb') out += bulb(cx, ty, 300)
      if (p.object === 'box') out += cube(cx, ty - 160, 160)
      if (p.object === 'plant') out += box(cx - 110, ty - 170, 220, 170, C.M) + box(cx - 130, ty - 200, 260, 40, C.M) + line([cx, ty - 200, cx, ty - 380]) + poly([cx, ty - 380, cx - 150, ty - 440, cx - 110, ty - 330], C.A) + poly([cx, ty - 320, cx + 150, ty - 400, cx + 120, ty - 280], C.A)
      if (p.object === 'gift') {
        const x = cx - 150, y = ty - 290, w = 300, h = 290, r = w * 0.13
        out += box(x, y, w, h, C.P) + flat(x + w / 2 - r / 2, y + SW / 2, r, h - SW, C.A) + flat(x + SW / 2, y + h * 0.36, w - SW, r * 0.8, C.A) + box(x - 18, y - 42, w + 36, 42, C.P) + flat(x + w / 2 - r / 2, y - 42 + SW / 2, r, 42 - SW, C.A) +
          poly([x + w / 2, y - 42, x + w / 2 - w * 0.3, y - 42 - w * 0.2, x + w / 2 - w * 0.3, y - 42], C.A) + poly([x + w / 2, y - 42, x + w / 2 + w * 0.3, y - 42 - w * 0.2, x + w / 2 + w * 0.3, y - 42], C.A)
      }
      return out
    },
  },

  audit: {
    about: 'A review of an app or a page: things found on a screen, some of them fixed.',
    params: { marks: 'how many things were found, 1 to 4, only if the post states it', fixed: 'how many were fixed, 0 to 6, only if the post states it', device: 'window | phone' },
    counts: ['marks', 'fixed'],
    keys: K('audits?|reviews?|inconsistenc\\w*|ux check|accessibility|incohérences?|revues?|accessibilité'),
    says: /audit|review|check|inconsisten|found|polish|pass\b|accessib|revue|vérifi|incohéren|trouv|relu|contrôl/i,
    clean: (p) => ({ marks: int(p.marks, 1, 4, undefined), fixed: int(p.fixed, 0, 6, 0), device: oneOf(p.device, ['window', 'phone']) }),
    draw(p, v) {
      // A finding is framed only when the post counts them: a review that found nothing shows the screen it looked at.
      const marks = p.plain ? 0 : p.marks ?? 0, fixed = p.plain ? 0 : p.fixed
      if (p.plain ? !!v : p.device === 'phone') {
        let out = (v && !p.plain ? wallL(400) : wallR(400)) + group(phone(250, 70, 480, 900), v && !p.plain ? 'translate(220 0)' : 'translate(0 0)')
        const dx = v && !p.plain ? 220 : 0
        const blocks = [[300, 190, 380, 200], [300, 430, 380, 40], [300, 500, 280, 26], [300, 570, 180, 130], [500, 570, 180, 130], [300, 740, 380, 40]]
        blocks.forEach(([bx, by, bw, bh]) => (out += flat(bx + dx, by, bw, bh, bh > 60 ? C.T : C.M)))
        ;[[300, 190, 380, 200], [500, 570, 180, 130], [300, 430, 380, 40], [300, 740, 380, 40]].slice(0, marks).forEach(([bx, by, bw, bh]) => (out += box(bx + dx - 20, by - 20, bw + 40, bh + 40, 'none', C.A, SW * 1.4)))
        for (let i = 0; i < fixed; i++) out += icon('check', (dx ? 90 : 860) + (i % 2) * 130, 200 + Math.floor(i / 2) * 150, 90, C.K, SW * 1.2)
        return out
      }
      // A window; its second composition stands on the other side.
      const flip = v && !p.plain ? (inner) => group(inner, `translate(${W} 0) scale(-1 1)`) : (inner) => inner
      let out = wallL(330) + windowFrame(420, 120, 900, 900)
      const blocks = [[470, 250, 300, 220], [810, 250, 360, 40], [810, 310, 280, 26], [810, 360, 330, 26], [810, 410, 220, 26], [470, 520, 700, 40], [470, 590, 520, 26], [470, 650, 300, 110], [810, 650, 300, 110]]
      blocks.forEach(([bx, by, bw, bh]) => (out += flat(bx, by, bw, bh, bh > 60 ? C.T : C.M)))
      ;[[470, 250, 300, 220], [810, 650, 300, 110], [470, 520, 700, 40], [810, 360, 330, 26]].slice(0, marks).forEach(([bx, by, bw, bh]) => (out += box(bx - 22, by - 22, bw + 44, bh + 44, 'none', C.A, SW * 1.4)))
      // Mirrored whole, the ticks drawn after it: a tick never reads backwards.
      out = flip(out)
      for (let i = 0; i < fixed; i++) out += icon('check', (v && !p.plain ? W - 330 : 0) + [70, 190][i % 2], 200 + Math.floor(i / 2) * 150, 90, C.K, SW * 1.2)
      return out
    },
  },

  route: {
    about: 'Work routed, moved or spread between machines: a job sent to a server, sessions placed elsewhere.',
    params: { to: 'how many machines receive it, 1 to 3, only if the post states or names them', from: 'computer | server' },
    counts: ['to'],
    keys: K('rout\\w*|offload\\w*|moved? to|migrat\\w*|placement|déplac\\w*|répart\\w*|bascul\\w*'),
    says: /rout|mov|sent|send|offload|plac|spread|migrat|dispatch|goes? to|go(?:es)? elsewhere|runs? on|déplac|envoy|répart|bascul|va sur|vont sur|tourne sur/i,
    clean: (p) => ({ to: int(p.to, 1, 3, 1), from: oneOf(p.from, ['computer', 'server']) }),
    draw(p, v) {
      const k = p.to
      if (v) {
        // From the top, down to each.
        let out = wallTop(380) + (p.from === 'server' ? server(420, 90, 360, 2, 90, [0]) : laptop(430, 80, 340, 210) + icon('star', 540, 125, 120, C.OK, SW * 1.5))
        const cw = 260, gap = k === 1 ? 0 : (W - 200 - k * cw) / (k - 1)
        for (let i = 0; i < k; i++) {
          const cx = k === 1 ? 470 : 100 + i * (cw + gap)
          out += server(cx, 600, cw, 2, 90, p.plain ? [] : [0])
          if (!p.plain) out += line([600, 330, 600, 470, cx + cw / 2, 470, cx + cw / 2, 550], C.A) + head(cx + cw / 2, 576, 'down', C.A)
        }
        return out
      }
      let out = wallR(440) + (p.from === 'server' ? server(110, 250, 400, 3, 100, [0]) : monitor(70, 220, 470, 330, C.P) + icon('star', 210, 290, 190, C.OK, SW * 1.6))
      const ys = k === 1 ? [320] : k === 2 ? [120, 500] : [60, 330, 600]
      for (const sy of ys) {
        const uh = k === 3 ? 76 : 100, ty = sy + uh + 11
        out += server(830, sy, 300, 2, uh, p.plain ? [] : [0])
        if (!p.plain) out += line([540, 385, 660, 385, 660, ty, 790, ty], C.A) + head(814, ty, 'right', C.A)
      }
      return out
    },
  },

  lock: {
    about: 'Security or a sign-in: a lock, a key, an access closed or opened, a secret kept safe.',
    params: { state: 'locked | open | key (a key, a token, a password handled)' },
    keys: K('security|secure\\w*|passwords?|log-?in|sign-?in|authenticat\\w*|secrets?|permissions?|mots? de passe|connexion|sécurité|sécuris\\w*|authentification'),
    claims: { state: { open: /open|unlock|access|grant|allow|ouvr|accès|déverrou|autoris/i, key: /key|token|password|secret|credential|clé|jeton|mot de passe|identifiant/i } },
    clean: (p) => ({ state: oneOf(p.state, ['locked', 'open', 'key']) }),
    draw(p, v) {
      if (v) {
        // The field where it is typed, and its lock.
        let out = wallTop(430) + box(120, 330, 960, 200, C.P)
        for (let i = 0; i < 5; i++) out += flat(190 + i * 96, 404, 52, 52, C.K)
        return out + padlock(820, 300, 240, p.plain ? C.M : C.A, !p.plain && p.state === 'open') + (!p.plain && p.state === 'key' ? key(200, 640, 110) : '')
      }
      let out = wallL(600) + box(390, 60, 420, 900, C.M) + flat(420, 90, 360, 900, C.T)
      out += padlock(430, 400, 340, p.plain ? C.P : C.A, !p.plain && p.state === 'open')
      return out + (!p.plain && p.state === 'key' ? key(830, 600, 110) : '')
    },
  },

  clock: {
    about: 'A schedule or an automation that runs on time: every morning, every night, a job that ran as planned.',
    params: { hour: 'the hour it runs, 0 to 23, only if the post states it', ran: 'true when the post says it ran' },
    counts: ['hour'],
    keys: K('schedul\\w*|cron|nightly|daily|every (?:day|morning|night|week|hour)|autopilot|automations?|chaque (?:jour|matin|nuit|semaine|heure)|planifi\\w*|quotidien\\w*|automatisations?'),
    says: /schedul|cron|nightly|daily|weekly|hourly|every|morning|night|automat|autopilot|o'clock|\d\s?(?:am|pm|h)\b|planifi|chaque|matin|soir|nuit|quotidien|hebdo/i,
    claims: { ran: { true: /\bran\b|\brun\b|done|finished|completed|passed|sent|checked|wrote|posted|a tourné|terminé|\bfait\b|envoyé|vérifié|publié/i } },
    // An hour is stated as an hour: « 6 pm » and « 18:00 » state 18, « 6 am », « 6 h », « 6 o'clock » state 6.
    stated: { hour: (text, h) => new RegExp(`(?<![\\d.,:])${h % 12 || 12}\\s?(?:${h >= 12 ? 'p' : 'a'}\\.?m\\b)`, 'i').test(text) || new RegExp(`(?<![\\d.,:])0?${h}\\s?(?::\\d\\d|h\\b|heures?\\b|o['’]clock)`, 'i').test(text) || (h === 12 && /\bnoon\b|\bmidi\b/i.test(text)) || (h === 0 && /\bmidnight\b|\bminuit\b/i.test(text)) },
    clean: (p) => ({ hour: int(p.hour, 0, 23, undefined), ran: bool(p.ran, false) }),
    draw(p, v) {
      const ran = !p.plain && p.ran
      // A clock face tells a time: it is drawn only at an hour the post states. Otherwise the week it runs in.
      if (v || p.plain || p.hour === undefined) {
        // A calendar, its day in the accent.
        const x = v ? 250 : 220
        let out = (v ? wallL(300) : floor(700)) + box(x, 110, 760, 720, C.P) + flat(x + SW / 2, 110 + SW / 2, 760 - SW, 120, C.T) + line([x, 230, x + 760, 230]) + box(x + 130, 60, 40, 110, C.M) + box(x + 590, 60, 40, 110, C.M)
        for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) {
          const on = v ? r === 1 && c === 2 : r === 0 && c === 3
          out += box(x + 60 + c * 136, 290 + r * 170, 96, 110, on ? C.A : C.G, on ? C.K : null) + (on && ran ? icon('check', x + 72 + c * 136, 309 + r * 170, 72, C.P, SW * 1.2) : '')
        }
        return out
      }
      let out = floor(690) + clock(330, 130, 540, p.hour)
      return out + (ran ? box(770, 540, 220, 220, C.A) + icon('check', 805, 575, 150, C.P, SW * 1.8) : '')
    },
  },

  bars: {
    about: 'Figures the post states, compared: counts, sizes, durations, before and after. Only with the real numbers.',
    params: { values: '2 to 6 numbers, each stated by the post, in its order', highlight: 'the index of the one that matters' },
    counts: ['values'],
    needs: ['values'],
    clean(p) {
      const values = (Array.isArray(p.values) ? p.values : []).map(Number).filter((x) => Number.isFinite(x) && x >= 0).slice(0, 6)
      return { ...(values.length >= 2 ? { values, highlight: int(p.highlight, 0, values.length - 1, values.length - 1) } : {}) }
    },
    draw(p, v) {
      const vals = p.values ?? [3, 5], max = Math.max(...vals, 1e-9), k = vals.length
      // No bar under a sliver: the smallest still shows it is there.
      const share = (x) => Math.max(0.05, x / max)
      if (v) {
        let out = wallL(180) + line([180, 90, 180, 820])
        const bh = Math.min(120, 620 / k), gap = (700 - k * bh) / (k + 1)
        vals.forEach((x, i) => (out += box(180, 100 + gap + i * (bh + gap), 900 * share(x), bh, i === p.highlight ? C.A : C.P)))
        return out
      }
      let out = floor(720) + line([80, 720, 1120, 720])
      const bw = Math.min(190, 860 / k), gap = (1000 - k * bw) / (k + 1)
      vals.forEach((x, i) => (out += box(100 + gap + i * (bw + gap), 720 - 580 * share(x), bw, 580 * share(x), i === p.highlight ? C.A : C.P)))
      return out
    },
  },

  document: {
    about: 'A text to read: a report, notes, a plan, a spec, documentation written or updated.',
    params: { pages: 'how many, 1 to 3', kind: 'text | table | list' },
    keys: K('release notes|notes de version|documents?|docs|documentation|notes?|reports?|rapports?|specs?|readme|changelog|translat\\w*|tradu\\w*|compte rendu|articles?|rédig\\w*'),
    clean: (p) => ({ pages: int(p.pages, 1, 3, 2), kind: oneOf(p.kind, ['text', 'table', 'list']) }),
    draw(p, v) {
      const x = v ? 470 : 330, y = 90, w = 540, h = 900
      let out = v ? wallL(400) : floor(700)
      for (let i = p.pages - 1; i > 0; i--) out += box(x + i * 34, y - i * 26, w, h, C.P)
      out += box(x, y, w, h, C.P) + flat(x + 60, y + 80, w * 0.6, 36, C.K)
      for (let i = 0; i < 6; i++) {
        const ry = y + 180 + i * 86
        if (p.kind === 'table') out += flat(x + 60, ry, 190, 44, i ? C.T : C.M) + flat(x + 270, ry, 210, 44, i ? C.T : C.M)
        else if (p.kind === 'list') out += box(x + 60, ry, 36, 36, C.P, C.K, SW * 0.7) + flat(x + 126, ry + 6, (w - 200) * [0.9, 0.7, 0.8, 0.6, 0.85, 0.5][i], 24, C.M)
        else out += flat(x + 60, ry, (w - 120) * [1, 0.92, 0.97, 0.6, 1, 0.8][i], 24, C.M)
      }
      // A marker on the line that matters, when the post is about one.
      return out + (v && !p.plain ? box(x - 44, y + 250, 150, 50, C.A) : '')
    },
  },

  magnifier: {
    about: 'An investigation: a bug looked into, a cause searched for or found, something checked closely.',
    params: { found: 'true only when the post says the cause was found', on: 'rows (logs, a list) | machine' },
    keys: K('bugs?|investigat\\w*|diagnos\\w*|root cause|the cause|looked into|tracked down|la cause|enquêt\\w*|bogues?'),
    says: /bug|cause|investigat|diagnos|look|search|track|check|inspect|debug|why|trace|enquêt|cherch|pourquoi|regard|examin|bogue/i,
    claims: { found: { true: /found|cause|because|turned out|culprit|came from|due to|trouv|à cause|venait|provenait/i } },
    clean: (p) => ({ found: bool(p.found, false), on: oneOf(p.on, ['rows', 'machine']) }),
    draw(p, v) {
      const found = !p.plain && p.found
      if (p.plain ? !!v : p.on === 'machine') {
        let out = (v && !p.plain ? floor(720) : wallR(500)) + server(160, 170, 520, 3, 140, [])
        return out + (found ? flat(194, 356, 110, 60, C.A) : '') + lens(520, 300, 300, 'none')
      }
      let out = (v && !p.plain ? wallR(420) : wallL(360)) + box(150, 90, 760, 900, C.P)
      for (let i = 0; i < 7; i++) out += flat(210, 160 + i * 100, 640 * [0.8, 0.6, 0.9, 0.7, 0.85, 0.5, 0.75][i], 30, found && i === 3 ? C.A : C.M)
      return out + lens(520, 330, 300, 'none')
    },
  },

  merge: {
    about: 'Work joined to the main line: a merge, a release, a change landed, a branch brought back.',
    params: { branches: 'how many joined, 1 to 3, only if the post states it' },
    counts: ['branches'],
    keys: K('merg\\w*|branch\\w*|landed|shipped to main|commits?|pull requests?|fusionn\\w*|branches?'),
    says: /merg|land|releas|ship|branch|\bmain\b|pull request|commit|rebase|fusion|livr|publi/i,
    clean: (p) => ({ branches: int(p.branches, 1, 3, 1) }),
    draw(p, v) {
      const k = p.branches
      const node = (x, y, f = C.P, s = 64) => box(x - s / 2, y - s / 2, s, s, f)
      const f = p.plain ? C.K : C.A
      if (v) {
        // Left to right: each branch leaves earlier than the one under it, all come back at the same point.
        let out = floor(640) + line([60, 450, 1140, 450], C.K, SW * 1.4)
        for (let i = k - 1; i >= 0; i--) {
          const y = 450 - (i + 1) * 115, x0 = 400 - i * 110
          out += line([x0, 450, x0, y, 880, y, 880, 450], f, SW * 1.4) + node((x0 + 880) / 2, y, p.plain ? C.P : C.A, 56)
        }
        return out + node(140, 450) + node(880, 450, p.plain ? C.P : C.A, 96) + node(1060, 450)
      }
      let out = wallL(430) + line([430, 40, 430, 860], C.K, SW * 1.4)
      for (let i = k - 1; i >= 0; i--) {
        const x = 430 + (i + 1) * 190, y0 = 520 + i * 100
        out += line([430, y0, x, y0, x, 240, 430, 240], f, SW * 1.4) + node(x, (y0 + 240) / 2, p.plain ? C.P : C.A, 56)
      }
      return out + node(430, 790) + node(430, 240, p.plain ? C.P : C.A, 100) + node(430, 100)
    },
  },

  parcel: {
    about: 'Something packed or delivered: a package, a bundle, a build, a version sent out.',
    params: { count: 'how many, 1 to 3, only if the post states it', state: 'packed | shipped' },
    counts: ['count'],
    keys: K('packages?|parcels?|bundles?|releases?|versions?|colis|paquets?|livraisons?'),
    claims: { state: { shipped: /ship|sent|deliver|publish|released|\blive\b|out\b|livr|envoy|publi|sorti/i } },
    clean: (p) => ({ count: int(p.count, 1, 3, 1), state: oneOf(p.state, ['packed', 'shipped']) }),
    draw(p, v) {
      const shipped = !p.plain && p.state === 'shipped'
      if (v) {
        let out = floor(600)
        for (let i = p.count - 1; i >= 0; i--) out += cube(430 + i * 250, 560 - (i % 2) * 110, 170, C.T, C.M, C.A)
        return out + (shipped ? line([120, 790, 1020, 790], C.A, SW * 1.3) + head(1054, 790, 'right', C.A, 34) : '')
      }
      let out = floor(700) + (shipped ? flat(900, 0, 300, 700, C.T) + box(930, 330, 300, 370, C.N) : '')
      const w = shipped ? [380, 300, 230][p.count - 1] : p.count === 1 ? 420 : 300
      for (let i = 0; i < p.count; i++) out += carton(shipped ? 100 + i * (w + 30) : (W - p.count * (w + 30)) / 2 + i * (w + 30), 700 - w * 0.8, w, w * 0.8, i === p.count - 1 ? C.A : C.M)
      return out + (shipped ? line([120, 800, 980, 800], C.A, SW * 1.3) + head(1014, 800, 'right', C.A, 34) : '')
    },
  },

  speech: {
    about: 'A conversation: a reply, an answer given, something said between the person and an agent.',
    params: { last: 'who spoke last: them | you' },
    keys: K('repl(?:y|ies|ied|ying)|conversations?|messages?|chat|voice messages?|réponses?|répond\\w*|discussions?|messages? vocaux'),
    says: /repl|answer|ask|said|told|conversation|message|chat|voice|talk|répon|demand|\bdit\b|discussion|vocal|parl/i,
    clean: (p) => ({ last: oneOf(p.last, ['them', 'you']) }),
    draw(p, v) {
      if (v) {
        // Two speech marks in one bubble.
        const ink = p.plain ? C.K : C.P
        const mark = (x, y) => poly([x, y, x + 110, y, x + 110, y + 110, x + 40, y + 190, x + 40, y + 110, x, y + 110], ink, null)
        return wallTop(520) + bubble(240, 140, 720, 500, p.plain ? C.P : C.A) + mark(320, 210) + mark(470, 210) + flat(320, 450, 520, 34, ink) + flat(320, 520, 360, 30, p.plain ? C.M : C.D)
      }
      const you = !p.plain && p.last === 'you', them = !p.plain && p.last === 'them'
      let out = wallR(560) + bubble(90, 110, 620, 260, them ? C.A : C.P) + flat(150, 180, 420, 30, them ? C.P : C.K) + flat(150, 250, 300, 26, them ? C.D : C.M)
      // Yours: square, on the right.
      return out + box(480, 500, 630, 230, you ? C.A : C.T, C.K) + flat(540, 566, 400, 30, you ? C.P : C.K) + flat(540, 636, 260, 26, you ? C.D : C.M)
    },
  },

  pause: {
    about: 'Work stopped before its end: a session paused, cut, interrupted or cancelled mid-work.',
    params: { sign: 'pause | stop' },
    keys: K('paused?|interrupt\\w*|cancel\\w*|cut off|mid-work|en pause|interromp\\w*|annul\\w*|suspend\\w*'),
    lead: true,
    says: /paus|stopp|interrupt|cancel|\bcut\b|halt|abort|kill|suspend|arrêt|annul|coup|interromp/i,
    clean: (p) => ({ sign: oneOf(p.sign, ['pause', 'stop']) }),
    draw(p, v) {
      const sign = (x, y, s) => box(x, y, s, s, C.A) + (p.sign === 'stop' ? flat(x + s * 0.3, y + s * 0.3, s * 0.4, s * 0.4, C.P) : flat(x + s * 0.28, y + s * 0.24, s * 0.15, s * 0.52, C.P) + flat(x + s * 0.57, y + s * 0.24, s * 0.15, s * 0.52, C.P))
      // The subject alone: the sign, and no line of work half done (how far it went is not known).
      if (p.plain) return v ? floor(640) + sign(420, 200, 360) : wallTop(520) + sign(420, 190, 360)
      if (v) {
        // On the machine that was at work.
        return floor(720) + laptop(250, 150, 700, 460, C.P) + sign(470, 250, 260)
      }
      // The work's line, cut where it stopped.
      let out = wallTop(470) + sign(420, 110, 360)
      out += box(120, 620, 960, 70, C.P) + flat(120 + SW / 2, 620 + SW / 2, 500, 70 - SW, C.K)
      return out
    },
  },

  sync: {
    about: 'Two places kept the same: a sync, a backup, a copy that follows the original.',
    params: { between: 'phone-server | machines | phone-computer' },
    keys: K('sync\\w*|synchron\\w*|backups?|sauvegardes?|mirror\\w*|in step'),
    says: /sync|backup|copy|copie|mirror|in step|sauvegard|synchron|restor/i,
    clean: (p) => ({ between: oneOf(p.between, ['phone-server', 'machines', 'phone-computer']) }),
    draw(p, v) {
      const left = p.between === 'machines' ? server(90, 280, 320, 3, 90, []) : phone(140, 170, 250, 520) + flat(180, 270, 170, 22, C.M) + flat(180, 330, 120, 22, C.M) + flat(180, 390, 150, 22, C.M)
      const right = p.between === 'phone-computer' ? laptop(800, 300, 320, 220) : server(790, 280, 320, 3, 90, [])
      let out = (v ? floor(640) : flat(430, 0, 340, H, C.T)) + left + right
      // The loop: one arrow there, one back.
      const f = p.plain ? C.K : C.A
      return out + line([480, 370, 710, 370], f, SW * 1.3) + head(748, 370, 'right', f, 34) + line([720, 530, 490, 530], f, SW * 1.3) + head(452, 530, 'left', f, 34)
    },
  },

  'data-stack': {
    about: 'Data kept or moved: a store, a database, a history, a cache, records saved or cleaned.',
    params: { layers: 'how many, 2 to 4', flow: 'in (saved, added) | out (read, exported, removed) | none' },
    keys: K('data|databases?|history|logs?|memory|cache|données|historique|mémoire|bases? de données|journaux'),
    claims: { flow: { in: /sav|add|stor|writ|kept|keep|record|import|enregistr|ajout|sauv|gard|écrit/i, out: /read|export|remov|delet|clean|purg|supprim|nettoy|\blu\b|vid/i } },
    clean: (p) => ({ layers: int(p.layers, 2, 4, 3), flow: oneOf(p.flow, ['none', 'in', 'out']) }),
    draw(p, v) {
      const k = p.layers, flow = p.plain ? 'none' : p.flow
      const x = v ? 520 : 330, w = 540, lh = 130, y0 = 790 - k * (lh + 20)
      let out = v ? wallL(420) : floor(740)
      for (let i = 0; i < k; i++) {
        const y = y0 + i * (lh + 20)
        out += box(x, y, w, lh, i === 0 && flow !== 'none' ? C.A : C.P)
        for (let c = 0; c < 4; c++) out += flat(x + 40 + c * 120, y + 46, 90, 38, i === 0 && flow !== 'none' ? C.P : c === 0 ? C.K : C.M)
      }
      if (flow === 'in') out += line([x + w / 2, 40, x + w / 2, y0 - 60], C.A) + head(x + w / 2, y0 - 30, 'down', C.A)
      if (flow === 'out') out += line([x + w / 2, y0 - 30, x + w / 2, 70], C.A) + head(x + w / 2, 40, 'up', C.A)
      return out
    },
  },

  'two-into-one': {
    about: 'Two things that were the same thing, now one: a duplicate removed, two rows merged, a double run found.',
    params: {},
    keys: K('duplicat\\w*|twice|doubl\\w*|deux fois|same row|one row|dedup\\w*|doublons?'),
    says: /duplic|twice|doubl|same|merge|dedup|deux fois|fusion|même/i,
    clean: () => ({}),
    draw(p, v) {
      const card = (x, y, w, on) => box(x, y, w, 140, C.P) + box(x + 40, y + 38, 64, 64, on ? C.A : C.P) + flat(x + 132, y + 46, w * 0.5, 24, on ? C.K : C.M) + flat(x + 132, y + 82, w * 0.3, 16, on ? C.D : C.T)
      if (v) {
        let out = floor(600) + card(110, 110, 440, false) + card(650, 110, 440, false)
        if (p.plain) return out
        return out + line([330, 250, 330, 400, 600, 400]) + line([870, 250, 870, 400, 600, 400]) + line([600, 400, 600, 500], C.A) + head(600, 526, 'down', C.A) + card(370, 550, 460, true)
      }
      let out = wallR(500) + card(90, 230, 460, false) + card(90, 530, 460, false)
      if (p.plain) return out
      return out + line([550, 300, 640, 300, 640, 450]) + line([550, 600, 640, 600, 640, 450]) + line([640, 450, 750, 450], C.A) + head(774, 450, 'right', C.A) + card(790, 380, 360, true)
    },
  },

  blocked: {
    about: 'Something failed or is blocked: an error, a job that could not finish, a step that did not go through.',
    params: { on: 'what it happened on: work (a job, a run) | machine | page' },
    keys: K('failed|fails|failing|failure|errors?|blocked|could not|couldn\'t|cannot|unable to|crash\\w*|timed out|timeout|refused|denied|échou\\w*|échecs?|erreurs?|bloqué\\w*|impossible|plant\\w*|n\'a pas pu|refusé\\w*'),
    lead: true,
    says: /fail|error|block|could not|couldn't|cannot|can't|unable|broke|crash|refus|denied|timeout|timed out|stuck|échou|échec|erreur|bloqu|impossible|plant|n'a pas pu|pas réussi/i,
    clean: (p) => ({ on: oneOf(p.on, ['work', 'machine', 'page']) }),
    draw(p, v) {
      const sign = (x, y, s) => box(x, y, s, s, C.A) + icon('cross', x + s * 0.2, y + s * 0.2, s * 0.6, C.P, SW * 2.2)
      if (v) {
        // On what it happened to.
        const thing = p.on === 'machine' ? server(360, 150, 480, 3, 130, []) : p.on === 'page' ? windowFrame(250, 130, 700, 900) : laptop(250, 150, 700, 460, C.P)
        return floor(720) + thing + sign(470, p.on === 'page' ? 330 : 250, 260)
      }
      // A barrier across the way.
      let out = floor(640) + box(230, 330, 44, 420, C.M) + box(926, 330, 44, 420, C.M) + box(150, 400, 900, 130, C.P)
      for (let i = 0; i < 5; i++) out += poly([230 + i * 180, 400 + SW / 2, 320 + i * 180, 400 + SW / 2, 250 + i * 180, 530 - SW / 2, 160 + i * 180, 530 - SW / 2], C.A, null)
      return out + box(150, 400, 900, 130, 'none') + sign(490, 90, 220)
    },
  },

  online: {
    about: 'A site, an app or a page put online: a deploy done, something now live at an address.',
    params: {},
    keys: K('deploy\\w*|online|went live|is live|now live|live at|launched|en ligne|déploy\\w*|mis en production|mise en ligne|publié\\w*'),
    says: /online|\blive\b|deploy|publish|launch|released|en ligne|déploy|publi|production|lancé/i,
    clean: () => ({}),
    draw(p, v) {
      // A page and the address it answers at; the green square says it answers (never on the subject alone).
      const bar = (x, y, w) => box(x, y, w, 76, C.P) + flat(x + 28, y + 26, 24, 24, p.plain ? C.M : C.OK) + flat(x + 76, y + 29, w * 0.5, 18, C.K)
      const view = (x, y, w, h) => flat(x, y, w, h, C.A) + poly([x, y + h, x + w * 0.36, y + h * 0.42, x + w * 0.58, y + h * 0.7, x + w * 0.76, y + h * 0.5, x + w, y + h], C.D, null)
      if (v) {
        // Sent up from where it was made.
        let out = floor(700) + monitor(420, 110, 620, 420, C.P) + bar(456, 146, 548) + view(456, 250, 548, 150) + flat(456, 430, 320, 26, C.K) + flat(456, 480, 440, 20, C.M)
        out += carton(110, 500, 220, 200, C.M, false)
        return p.plain ? out : out + line([220, 470, 220, 300, 360, 300], C.A) + head(390, 300, 'right', C.A)
      }
      return wallL(420) + windowFrame(210, 130, 880, 900) + bar(260, 226, 780) + view(260, 340, 780, 300) + flat(260, 690, 420, 30, C.K) + flat(260, 750, 640, 22, C.M) + flat(260, 800, 520, 22, C.M)
    },
  },

  cleanup: {
    about: 'Something removed or cleaned up: unused files, dead code, an old leftover deleted, a tidy-up.',
    params: { count: 'how many things were removed, 1 to 4, only if the post states it' },
    counts: ['count'],
    keys: K('remov\\w*|delet\\w*|clean(?:ed|ing|s)? up|cleanup|unused|dead code|purg\\w*|supprim\\w*|nettoy\\w*|retir\\w*|ménage|code mort|inutilisé\\w*'),
    says: /remov|delet|clean|purg|drop|prun|trim|unused|dead code|tidy|got rid|supprim|nettoy|retir|enlev|ménage|inutilis|code mort/i,
    clean: (p) => ({ count: int(p.count, 1, 4, undefined) }),
    draw(p, v) {
      const k = p.plain ? 1 : p.count ?? 1
      if (v) {
        // A list: what was removed is no longer there.
        let out = wallL(400) + box(300, 90, 620, 900, C.P) + flat(360, 160, 300, 34, C.K)
        const gone = [1, 3, 4, 0].slice(0, k)
        for (let i = 0; i < 5; i++) out += gone.includes(i) ? dashed(360, 250 + i * 110, 500, 70) : box(360, 250 + i * 110, 70, 70, C.P) + flat(460, 272 + i * 110, 360 * [0.9, 0.7, 0.8, 0.6, 0.85][i], 26, C.M)
        return out
      }
      // Into the bin.
      let out = floor(700) + bin(410, 420, 380, 300)
      for (let i = 0; i < k; i++) out += turned(sheet(520 + (i - (k - 1) / 2) * 150, 110 + (i % 2) * 50, 150, 200, ['text', 'table', 'zip', 'photo'][i]), -12 + i * 9, 595 + (i - (k - 1) / 2) * 150, 210)
      return p.plain ? out : out + line([870, 150, 870, 330], C.A) + head(870, 360, 'down', C.A)
    },
  },

  money: {
    about: 'Money: a payment, an invoice, a revenue, a price or a budget (not the cost of a machine).',
    params: { kind: 'coins (a price, a cost, a revenue) | invoice (a bill, a receipt, a quote) | card (a payment)' },
    keys: K('payments?|invoices?|revenues?|pricing|prices?|budgets?|subscriptions?|refunds?|costs?|paiements?|factures?|revenus?|prix|tarifs?|abonnements?|remboursements?|coûts?|devis'),
    says: /pay|invoice|revenue|pric|cost|bill|€|\$|£|subscription|sale|refund|budget|spend|spent|paiement|pay[ée]|facture|revenu|prix|tarif|coût|abonnement|vente|rembours|dépens|devis/i,
    clean: (p) => ({ kind: oneOf(p.kind, ['coins', 'invoice', 'card']) }),
    draw(p, v) {
      const cx = v ? 760 : 600
      let out = v ? wallL(420) : floor(700)
      if (p.kind === 'invoice') {
        const x = cx - 240
        out += sheet(x, 90, 480, 640, 'none') + flat(x + 60, 170, 220, 34, C.K)
        for (let i = 0; i < 3; i++) out += flat(x + 60, 270 + i * 80, 200, 22, C.M) + flat(x + 320, 270 + i * 80, 100, 22, C.M)
        return out + line([x + 60, 530, x + 420, 530]) + flat(x + 60, 580, 140, 30, C.K) + box(x + 270, 562, 150, 66, p.plain ? C.M : C.A)
      }
      if (p.kind === 'card') return out + turned(box(cx - 290, 250, 580, 360, p.plain ? C.P : C.A) + flat(cx - 290 + SW / 2, 320, 580 - SW, 70, C.K) + box(cx - 230, 450, 110, 84, C.P) + flat(cx - 60, 480, 260, 24, p.plain ? C.M : C.P), -6, cx, 430)
      // One pile, on what it stands on: an amount, with no figure and no direction.
      return out + (v ? box(cx - 300, 600, 600, 400, C.P) + coins(cx - 170, 600, 5, 340, 68) : coins(cx - 210, 700, 6, 420, 76))
    },
  },

  research: {
    about: 'Research or a comparison: options, competitors or sources found and set side by side.',
    params: { options: 'how many are compared, 2 to 4, only if the post states it', pick: 'true only when the post says one was chosen or recommended' },
    counts: ['options'],
    keys: K('research\\w*|compar\\w*|competitors?|alternatives?|benchmark\\w*|surveys?|recherch\\w*|concurren\\w*|veille|options?'),
    says: /research|compar|option|competitor|alternativ|found|survey|benchmark|candidate|source|versus|\bvs\b|recherch|concurren|étud|veille|trouv/i,
    claims: { pick: { true: /chos|pick|recommend|best|winner|prefer|select|went with|retenu|choisi|recommand|meilleur|préf/i } },
    clean: (p) => ({ options: int(p.options, 2, 4, undefined), pick: bool(p.pick, false) }),
    draw(p, v) {
      const k = p.plain ? 2 : p.options ?? 2, pick = !p.plain && p.pick
      if (v) {
        // Row by row, the same things asked of each.
        let out = wallL(360) + box(200, 110, 800, 900, C.P)
        for (let i = 0; i < k; i++) {
          const y = 190 + i * (k > 3 ? 160 : 200), on = pick && i === 0
          out += box(260, y, 110, 110, on ? C.A : C.T) + flat(410, y + 12, 300, 28, on ? C.K : C.M) + flat(410, y + 62, 200, 20, C.T) + box(790, y + 20, 70, 70, C.P) + box(880, y + 20, 70, 70, on ? C.A : C.P)
        }
        return out
      }
      // Side by side, under the same lens.
      const cw = k > 3 ? 220 : k === 3 ? 280 : 360, gap = k > 3 ? 40 : 60, ox = (W - (k * cw + (k - 1) * gap)) / 2
      let out = wallTop(520)
      for (let i = 0; i < k; i++) {
        const x = ox + i * (cw + gap), on = pick && i === k - 1, y = on ? 150 : 190
        out += box(x, y, cw, 470, C.P, on ? C.A : C.K, on ? SW * 1.4 : SW) + flat(x + 30, y + 30, cw - 60, 150, on ? C.A : C.T) + flat(x + 30, y + 220, (cw - 60) * 0.8, 26, C.K) + flat(x + 30, y + 280, cw - 60, 18, C.M) + flat(x + 30, y + 330, (cw - 60) * 0.7, 18, C.M) + flat(x + 30, y + 380, (cw - 60) * 0.85, 18, C.M)
      }
      return out + lens(ox + cw * 0.5, 480, 170, 'none')
    },
  },

  level: {
    about: 'How full something is: a quota, a usage, a disk, a limit approached or reached.',
    params: { percent: 'how full, 0 to 100, only if the post states that percentage', of: 'usage (a quota, a plan, a time window) | disk' },
    counts: ['percent'],
    keys: K('quotas?|usage|limits?|disks?|storage|disk space|capacity|disques?|espace disque|limites?|stockage|utilisation|fenêtre'),
    says: /quota|usage|limit|disk|storage|space|full|%|percent|window|capacity|memory|disque|espace|plein|utilis|limite|stockage|mémoire|fenêtre|pour cent/i,
    stated: { percent: (text, n) => new RegExp(`(?<![\\d.,])${n}\\s?(?:%|percent|pour cent)`, 'i').test(text) },
    clean: (p) => ({ percent: int(p.percent, 0, 100, undefined), of: oneOf(p.of, ['usage', 'disk']) }),
    draw(p, v) {
      const pc = p.plain ? undefined : p.percent, high = pc !== undefined && pc >= 80
      if (v) {
        // A bar of ten, on the machine it measures (or alone).
        let out = floor(700) + (p.of === 'disk' ? server(390, 110, 420, 2, 110, []) : laptop(390, 110, 420, 250, C.P))
        out += box(120, 500, 960, 130, C.P)
        const on = pc === undefined ? 0 : Math.max(pc > 0 ? 1 : 0, Math.round(pc / 10))
        for (let i = 0; i < 10; i++) out += flat(150 + i * 91, 530, 75, 70, i < on ? (high ? C.A : C.K) : C.T)
        return out
      }
      // A tank and its marks; filled only to a level the post gives.
      let out = wallL(520) + box(430, 90, 340, 720, C.P)
      for (let i = 1; i < 4; i++) out += line([770, 90 + i * 180, 830, 90 + i * 180])
      if (pc !== undefined && pc > 0) out += flat(430 + SW / 2, 810 - SW / 2 - (720 - SW) * (pc / 100), 340 - SW, (720 - SW) * (pc / 100), high ? C.A : C.M)
      // The limit, at the top.
      return out + line([370, 90, 890, 90], C.K, SW * 1.4)
    },
  },

  'all-clear': {
    about: 'Checked, and nothing to do: nothing new, no change needed, nothing to add or to report. Not about mail.',
    params: {},
    keys: K('nothing (?:to|new|needs|needed|else|changed)|no (?:new|change|changes|action|issues?|problems?)|all clear|up to date|rien (?:à|de nouveau|n\'a changé)|aucun\\w* (?:nouveau|nouvelle|changement|action|problème)\\w*|à jour|pas de (?:nouveau|changement)\\w*'),
    lead: true,
    says: /nothing|no (?:new|change|action|issue|problem|need)|all clear|up to date|already|unchanged|\bnone\b|rien|aucun|à jour|déjà|inchangé|pas de/i,
    clean: () => ({}),
    draw(_p, v) {
      if (v) {
        // A window, and where things would be: outlines only.
        return wallL(420) + windowFrame(210, 130, 880, 900) + flat(270, 250, 260, 30, C.K) + dashed(270, 340, 760, 90) + dashed(270, 480, 760, 90) + dashed(270, 620, 760, 90) + dashed(270, 760, 760, 90)
      }
      // The list, and nothing on it.
      return floor(640) + box(300, 100, 600, 900, C.P) + box(490, 60, 220, 80, C.M) + flat(360, 210, 280, 30, C.K) + dashed(360, 300, 480, 80) + dashed(360, 430, 480, 80) + dashed(360, 560, 480, 80) + dashed(360, 690, 480, 80)
    },
  },

  subject: {
    about: 'Nothing above fits: the subject alone, as one object.',
    params: { object: 'sheet | agent | phone | window | server | box' },
    clean: (p) => ({ object: oneOf(p.object, ['sheet', 'agent', 'phone', 'window', 'server', 'box']) }),
    draw(p, v) {
      let out = v ? floor(620) : wallR(600)
      const cx = v ? 600 : 880, by = v ? 620 : 740
      if (p.object === 'server') out += server(cx - 200, by - 376, 400, 3, 110, [])
      if (p.object === 'phone') out += phone(cx - 150, by - 520, 300, 520) + flat(cx - 100, by - 400, 200, 24, C.M) + flat(cx - 100, by - 340, 140, 24, C.M) + flat(cx - 100, by - 280, 170, 24, C.M)
      if (p.object === 'window') out += windowFrame(cx - 250, by - 420, 500, 420) + flat(cx - 200, by - 300, 260, 26, C.M) + flat(cx - 200, by - 240, 360, 26, C.M) + flat(cx - 200, by - 180, 200, 26, C.M)
      if (p.object === 'sheet') out += sheet(cx - 160, by - 440, 320, 440, 'text')
      if (p.object === 'agent') out += flat(cx - 210, by - 420, 420, 420, C.A) + pixel('ghost', cx - 170, by - 380, 340, C.K)
      if (p.object === 'box') out += carton(cx - 200, by - 320, 400, 320, C.A)
      // What it stands beside: two quiet lines, the post's words left to the post.
      return out + (v ? '' : flat(110, 380, 300, 36, C.K) + flat(110, 450, 220, 28, C.M))
    },
  },
}

export const SCENE_NAMES = Object.keys(SCENES)

// ---------------------------------------------------------------------------------------------------------------
// Specs.

/** A spec made safe to draw, whatever it was: an unknown scene is the subject, every parameter is clamped. Never throws. */
export function cleanSpec(raw) {
  const s = raw && typeof raw === 'object' ? raw : {}
  const scene = typeof s.scene === 'string' && Object.hasOwn(SCENES, s.scene) ? s.scene : 'subject'
  const given = s.params && typeof s.params === 'object' && !Array.isArray(s.params) ? s.params : {}
  let params
  try { params = SCENES[scene].clean(given) } catch { params = SCENES[scene].clean({}) }
  for (const k of Object.keys(params)) if (params[k] === undefined) delete params[k]
  if (given.plain === true) params.plain = true
  return {
    scene, params,
    hue: typeof s.hue === 'number' && Number.isFinite(s.hue) ? ((s.hue % 360) + 360) % 360 : Object.hasOwn(NAMED_HUES, s.hue) ? s.hue : 'agent',
    print: oneOf(s.print, PRINTS),
    shift: SHIFTS.includes(s.shift) ? s.shift : 0,
    v: s.v === 1 ? 1 : 0,
    alt: String(s.alt ?? '').replace(/\s+/g, ' ').trim().slice(0, 200),
  }
}

const NUMBER_WORDS = {
  en: ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'],
  fr: ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze'],
}
/** The post states this number: in digits, or in words up to twelve (« five of six », « deux fois »). */
export function statesNumber(text, value) {
  const t = String(text ?? '').toLowerCase()
  if (!Number.isFinite(value)) return false
  const digits = String(value).replace('.', '[.,]')
  if (new RegExp(`(?<![\\d.,])${digits}(?![\\d]|[.,]\\d)`).test(t)) return true
  if (!Number.isInteger(value) || value < 0 || value > 12) return false
  return [NUMBER_WORDS.en[value], NUMBER_WORDS.fr[value], ...(value === 1 ? ['a', 'an', 'une'] : []), ...(value === 2 ? ['both', 'twice'] : [])].some((w) => new RegExp(`(?<![\\p{L}\\d])${w}(?![\\p{L}\\d])`, 'u').test(t))
}

/**
 * A model's spec held to what the post says: a count the post does not state is dropped (the scene then draws itself
 * without it), words the post does not hold verbatim are dropped, and a scene left with nothing it needs is refused
 * (null: the caller keeps the cover it has). `text` is the post's own words (title, text, body): what a count or a
 * name must be found in. `shown` is what the post shows next to its picture (title and text, without the long report
 * behind it): what an outcome must be said in.
 */
export function groundSpec(raw, text, shown = text) {
  const spec = cleanSpec(raw)
  if (!raw || typeof raw !== 'object' || spec.scene !== raw.scene) return null
  const def = SCENES[spec.scene]
  const said = String(text ?? ''), seen = String(shown ?? '')
  // A scene that asserts something (work paused, a failure, a site online) only for a post that says so.
  if (def.says && !def.says.test(seen)) return null
  const p = { ...spec.params }
  for (const k of def.counts ?? []) {
    if (p[k] === undefined) continue
    const states = (x) => (def.stated?.[k] ? !!def.stated[k](said, x) : statesNumber(said, x))
    const ok = Array.isArray(p[k]) ? p[k].every(states) : states(p[k])
    if (!ok) delete p[k]
  }
  // A state the post does not speak of is not drawn: the scene shows itself without it.
  for (const [k, values] of Object.entries(def.claims ?? {})) {
    const needs = values[String(p[k])]
    if (needs && !needs.test(seen)) delete p[k]
  }
  for (const k of def.verbatim ?? []) {
    if (p[k] && !said.toLowerCase().includes(String(p[k]).toLowerCase())) delete p[k]
    // The post's own letters, capitals included.
    else if (p[k]) p[k] = said.slice(said.toLowerCase().indexOf(String(p[k]).toLowerCase())).slice(0, String(p[k]).length)
  }
  if ((def.needs ?? []).some((k) => p[k] === undefined) || (def.verbatim ?? []).some((k) => !p[k])) return null
  // Dropping a count may leave its neighbours without meaning (« passed » without a total): the scene's own rules again.
  return cleanSpec({ ...spec, params: p })
}

/** The whole cover for a spec, as an <svg> string, 1200 × 900. Any spec draws: a broken one is the subject. */
export function coverSVG(raw, { dark = false } = {}) {
  const spec = cleanSpec(raw)
  const def = SCENES[spec.scene]
  C = palette(spec.hue, { dark: dark && def.twin !== false, print: spec.print, shift: spec.shift })
  let body
  try { body = def.draw(spec.params, spec.v) } catch { body = SCENES.subject.draw(SCENES.subject.clean({}), spec.v) }
  const alt = spec.alt.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${alt}" stroke-linecap="square" stroke-linejoin="miter" stroke-miterlimit="10"><rect width="${W}" height="${H}" fill="${C.G}"/>${body}</svg>`
}

/** True when the scene has a night twin of its own (light and dark holds both halves in one picture). */
export const hasTwin = (scene) => SCENES[scene]?.twin !== false

// ---------------------------------------------------------------------------------------------------------------
// The fallback: drawn from the post alone, at once, with no model. Facts the item itself carries choose first (it
// asks, it was cut, it is a mail, it is one of weevils' own warnings); then the words of its first line pick a
// subject, drawn `plain`: never an outcome, unless the post states that outcome in so many words (`lead`).

const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

/** « no », « not », « without »… right before a word in the same sentence: the post says that thing is absent. */
const NEGATED = /(?:(?<![\p{L}\d])(?:no|not|no longer|without|never|none|zero|nor|aucune?s?|pas|sans|ni|jamais)|n't)(?![\p{L}\d])[^.!?;:,]{0,22}$/iu
/** The same for an outcome: « stopped crashing », « fixed the failing test » say the failure is over. */
const UNDONE = /(?<![\p{L}\d])(?:stopp\w*|no longer|fix\w*|resolv\w*|solv\w*|repair\w*|corrig\w*|résol\w*|répar\w*|ne \w+ plus)(?![\p{L}\d])[^.!?;:,]{0,22}$/iu

/** Where a scene's words first name it in `text`, not negated (« found no new messages » names no mail); -1 if nowhere. */
function named(re, text, lead) {
  if (!re) return -1
  const all = new RegExp(re.source, `${re.flags.replace('g', '')}g`)
  for (const m of text.matchAll(all)) {
    const before = text.slice(Math.max(0, m.index - 30), m.index)
    if (!NEGATED.test(before) && !(lead && UNDONE.test(before))) return m.index
  }
  return -1
}

/** post: { id, kind, tone, title, text, asks } (asks: it carries choices or waits for an answer). */
export function fallbackSpec(post, look = {}) {
  const p = post && typeof post === 'object' ? post : {}
  const title = String(p.title ?? ''), about = `${title} ${String(p.text ?? '')}`.slice(0, 600)
  const id = String(p.id ?? '')
  const base = { hue: look.hue, print: look.print, shift: look.shift ?? SHIFTS[hash(id) % 3], v: look.v ?? hash(id + 'v') % 2 }
  const alt = title.replace(/\s+/g, ' ').trim().slice(0, 160)
  const spec = (scene, params = {}) => cleanSpec({ ...base, scene, params, alt })
  // What the item is, known without reading it.
  if (p.kind === 'alert') {
    // One of weevils' own warnings (usage, a disk, a machine, a job that failed): what it is about, never paused work.
    if (named(SCENES.level.keys, about) >= 0 || /%/.test(about)) return spec('level', { plain: true, of: /dis[kq]|storage|stockage|espace/i.test(about) ? 'disk' : 'usage' })
    if (named(SCENES.blocked.keys, about, true) >= 0) return spec('blocked', { plain: true, on: 'work' })
    return spec('machine', { plain: true })
  }
  // A session cut mid-work.
  if (p.tone === 'alert') return spec('pause', { plain: true })
  if (p.tone === 'question' || p.asks) return spec('question-door')
  if (p.kind === 'mail') return spec('mail-in', { plain: true })
  // The title speaks first (it is the outcome's own line), then the text. In each: an outcome the post states wins,
  // then the subject named first; everyday words (« app », « page ») only when nothing more precise was named.
  for (const tier of ['keys', 'loose']) {
    for (const words of [title, about]) {
      let best = null
      for (const name of SCENE_NAMES) {
        const def = SCENES[name]
        const at = named(def[tier], words, !!def.lead)
        if (at < 0) continue
        const rank = def.lead && tier === 'keys' ? 0 : 1
        if (!best || rank < best.rank || (rank === best.rank && at < best.at)) best = { name, at, rank }
      }
      if (!best) continue
      // Nothing new in a mailbox is the empty mailbox, not the empty list.
      if (best.name === 'all-clear' && named(SCENES['mail-in'].keys, words, true) >= 0) return spec('inbox-empty')
      // One check that failed among others is a run of checks, not a failure of the whole.
      if (best.name === 'blocked' && named(SCENES.checks.keys, words) >= 0) return spec('checks', { plain: true })
      const computer = best.name === 'machine' && /(?<![\p{L}\d])(laptops?|computers?|ordinateurs?)(?![\p{L}\d])/iu.test(words)
      return spec(best.name, { plain: true, ...(computer ? { kind: 'computer' } : {}) })
    }
  }
  return spec('subject', { object: p.kind === 'boss' ? 'agent' : ['sheet', 'window', 'phone'][hash(id) % 3] })
}
