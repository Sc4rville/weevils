// The colours of living links (docs/LINKS.md). Colour means « you can tap this », and nothing else wears it: bold is
// plain bold (2026-12-07). What a tap does is one of four categories, each with its two hues, the same everywhere in
// the app; each theme gets the shade of them that reads on every background a link can sit on there, at WCAG AA
// (4.5:1) or better. Computed, not hand-picked: a theme's grounds are listed below from src/styles.css, and for each
// hue the most vivid shade that clears all of them is chosen. The app injects the result as CSS
// (src/ui/living-link.tsx); the pages weevils builds use the page-light / page-dark rows (server/pages.ts). Tested in
// shared/link-colors.test.ts. No dependency.

export type Rgb = [number, number, number] // sRGB, 0..1
type Lch = [number, number, number] // OKLCH: lightness 0..1, chroma, hue in degrees

/** What a tap on a coloured word does, in four categories (no more, so they are learnt at a glance):
 *  look: a result to look at, in place (one of weevils' pages, whatever its kind; the rest of a long message);
 *  open: a place in the app (a conversation, a session, For you);
 *  do: something done right there (connect, sign in, answer, copy, try, skip, resume, a For you choice);
 *  web: another site, in a new tab. */
export const LINK_CATEGORIES = ['look', 'open', 'do', 'web'] as const
export type LinkCategory = (typeof LINK_CATEGORIES)[number]

/** The two hues of each category (the gradient runs from the first to the second): violet, blue, green, amber. */
export const LINK_HUES: Record<LinkCategory, [number, number]> = {
  look: [300, 335],
  open: [215, 250],
  do: [150, 115],
  web: [70, 40],
}

const APP_THEMES = ['system', 'system-dark', 'swiss', 'paper', 'console', 'aurora', 'frost', 'frost-dark', 'mist', 'glade', 'floe', 'orbit', 'arcade', 'ribbon', 'mist-dark', 'glade-dark', 'floe-dark', 'toy', 'y2003', 'light', 'dark', 'zen', 'graphite', 'desert', 'synthwave', 'botanical', 'vaporwave', 'deco', 'chalkboard', 'chalkdust', 'blueprint', 'film', 'kiln', 'velvet', 'seaglass', 'atlas', 'crt', 'woodblock', 'departures', 'newsprint'] as const
type AppTheme = (typeof APP_THEMES)[number]
export type LinkTheme = AppTheme | `${AppTheme}-bubble` | `${AppTheme}-ext` | 'page-light' | 'page-dark'
export const LINK_THEMES: LinkTheme[] = [...APP_THEMES, ...APP_THEMES.map((t) => `${t}-bubble` as const), ...APP_THEMES.map((t) => `${t}-ext` as const), 'page-light', 'page-dark']

// ---------------------------------------------------------------- colour maths (OKLab, sRGB, WCAG)

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const toGamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)

/** OKLCH to sRGB, unclamped (a channel outside 0..1 means out of gamut). */
export function oklchToRgb([l, c, h]: Lch): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180)
  const b = c * Math.sin((h * Math.PI) / 180)
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    toGamma(4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_),
    toGamma(-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_),
    toGamma(-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_),
  ]
}

export function rgbToOklch([r, g, b]: Rgb): Lch {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)]
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [L, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360]
}

const inGamut = (rgb: Rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4)
const clamp = (rgb: Rgb): Rgb => rgb.map((v) => Math.min(1, Math.max(0, v))) as Rgb

export const hexToRgb = (hex: string): Rgb => {
  const x = hex.replace('#', '')
  return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16) / 255) as Rgb
}
export const rgbToHex = (rgb: Rgb) => `#${clamp(rgb).map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`

const luminance = (rgb: Rgb) => {
  const [r, g, b] = clamp(rgb).map(toLinear)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** WCAG 2 contrast ratio between two colours. */
export function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

/** The CSS `oklch(from <base> calc(l + d) calc(c * k) h)` of the app's bubbles, in gamut. */
const shift = (base: Rgb, dl: number, k: number): Rgb => {
  const [l, c, h] = rgbToOklch(base)
  return clamp(oklchToRgb([l + dl, c * k, h]))
}

// ---------------------------------------------------------------- the grounds of each theme (src/styles.css)

const ok = (l: number, c: number, h: number) => clamp(oklchToRgb([l, c, h]))
const palette = (l: number, c: number) => Array.from({ length: 16 }, (_, i) => ok(l, c, 5 + 22.5 * i))
/** The nightly themes' slots (src/styles.css): one hue arc from h0 to h1, lightness cycling over ls. */
const arc = (h0: number, h1: number, ls: number[], c: number) => Array.from({ length: 16 }, (_, i) => ok(ls[i % ls.length], c, (((h0 + ((h1 - h0) * i) / 15) % 360) + 360) % 360))
/** Each app theme's weevboss band (--agent) and its --dl. */
const AGENT: Record<(typeof APP_THEMES)[number], { agent: Rgb; dl: number }> = {
  system: { agent: ok(0.98, 0.005, 290), dl: -0.045 },
  'system-dark': { agent: ok(0.18, 0.01, 285), dl: 0.045 },
  swiss: { agent: ok(1, 0, 0), dl: -0.05 },
  paper: { agent: ok(0.975, 0.008, 85), dl: -0.04 },
  console: { agent: ok(0.145, 0, 0), dl: 0.04 },
  aurora: { agent: ok(0.2, 0.055, 285), dl: 0.05 },
  frost: { agent: ok(0.95, 0.006, 85), dl: -0.05 },
  'frost-dark': { agent: ok(0.2, 0.006, 270), dl: 0.05 },
  'mist': { agent: ok(0.95, 0.006, 85), dl: -0.05 },
  'glade': { agent: ok(0.95, 0.006, 85), dl: -0.05 },
  'floe': { agent: ok(0.95, 0.006, 85), dl: -0.05 },
  'orbit': { agent: ok(0.2, 0.006, 270), dl: 0.05 },
  'arcade': { agent: ok(0.95, 0.006, 85), dl: -0.05 },
  'ribbon': { agent: ok(0.95, 0.006, 85), dl: -0.05 },
  'mist-dark': { agent: ok(0.2, 0.006, 270), dl: 0.05 },
  'glade-dark': { agent: ok(0.2, 0.006, 270), dl: 0.05 },
  'floe-dark': { agent: ok(0.2, 0.006, 270), dl: 0.05 },
  toy: { agent: ok(0.957, 0.02, 292), dl: -0.05 },
  y2003: { agent: hexToRgb('#ffffff'), dl: -0.03 },
  light: { agent: hexToRgb('#b39bff'), dl: -0.075 },
  dark: { agent: hexToRgb('#5522b5'), dl: 0.07 },
  zen: { agent: ok(0.83, 0.03, 315), dl: -0.06 },
  graphite: { agent: ok(0.82, 0, 0), dl: -0.045 },
  desert: { agent: hexToRgb('#d9a07e'), dl: -0.06 },
  synthwave: { agent: hexToRgb('#1e0b3a'), dl: 0.06 },
  botanical: { agent: hexToRgb('#a6d2a7'), dl: -0.06 },
  vaporwave: { agent: hexToRgb('#0d3343'), dl: 0.06 },
  deco: { agent: ok(0.2, 0.028, 85), dl: 0.06 },
  chalkboard: { agent: ok(0.27, 0.03, 165), dl: 0.06 },
  chalkdust: { agent: ok(0.27, 0.03, 165), dl: 0.06 },
  blueprint: { agent: ok(0.31, 0.095, 256), dl: 0.06 },
  film: { agent: ok(0.25, 0.022, 62), dl: 0.06 },
  kiln: { agent: ok(0.37, 0.1, 42), dl: 0.05 },
  velvet: { agent: ok(0.25, 0.075, 345), dl: 0.06 },
  seaglass: { agent: ok(0.86, 0.05, 188), dl: -0.05 },
  atlas: { agent: ok(0.9, 0.055, 85), dl: -0.05 },
  crt: { agent: ok(0.19, 0.03, 65), dl: 0.05 },
  woodblock: { agent: ok(0.27, 0.075, 258), dl: 0.05 },
  departures: { agent: ok(0.2, 0, 0), dl: 0.05 },
  newsprint: { agent: ok(0.87, 0.02, 90), dl: -0.05 },
}
/** System's light slots (src/styles.css): each hue as pale as a screen shows it while slots 2 apart stay distinct. */
const SYSTEM_LIGHT_SLOTS = [0.88, 0.875, 0.92, 0.915, 0.96, 0.955, 0.92, 0.91, 0.96, 0.95, 0.92, 0.91, 0.88, 0.87, 0.94, 0.93]
/** System's tint under the person's own words in weevboss's thread (src/ui/dress.css --mine-bg): weevils' violet. */
const SYSTEM_MINE = { light: ok(0.92, 0.05, 293), dark: ok(0.31, 0.075, 290) }
/** Themes whose grounds are dark: their links are lighter than the grounds, the others darker. */
const DARK = new Set<AppTheme>(['orbit', 'mist-dark', 'glade-dark', 'floe-dark', 'system-dark', 'console', 'aurora', 'frost-dark', 'dark', 'synthwave', 'vaporwave', 'deco', 'chalkboard', 'chalkdust', 'blueprint', 'film', 'kiln', 'velvet', 'crt', 'woodblock', 'departures'])
/** The worlds (src/ui/worlds.css): the 16 slots walk the whole circle like light's, at four lightnesses. */
const world = (ls: number[], c: number) => arc(5, 342.5, ls, c)
/** Frost's glass over its sky (src/ui/worlds.css): a veil of white over the lightest and the deepest light of each
 *  half's sky, the range a brief, the box to write in or an outside author's words really sit on. */
const FROST_GLASS = { light: [hexToRgb('#ffffff'), ok(0.94, 0.008, 250)], dark: [ok(0.24, 0.005, 270), ok(0.37, 0.012, 265)] }
/** What a world puts under weevboss's brief in a session, besides its page. */
const WORLD_BRIEF: Partial<Record<AppTheme, Rgb[]>> = { swiss: [], paper: [], console: [], aurora: [ok(0.3, 0.05, 285)], frost: FROST_GLASS.light, 'frost-dark': FROST_GLASS.dark, toy: [hexToRgb('#ffffff')], y2003: [hexToRgb('#f3f2f8')] }
/** 2003 (src/ui/y2003/y2003.css): its web-safe slots, and the grounds it paints besides them: the 24/7, devil and
 *  calm bands, what you wrote (lilac), weevboss's note (yellow), the face of its panels, a brief's pane. */
const Y2003_SLOTS = ['#ffcccc', '#ff9999', '#ffcc99', '#ffff99', '#ffffcc', '#ccff99', '#ccffcc', '#99ffcc', '#ccffff', '#99ffff', '#99ccff', '#ccccff', '#ccaaff', '#ffccff', '#ff99ff', '#ff99cc']
const Y2003_GROUNDS = ['#ffffcc', '#ffcc99', '#ccffcc', '#e3e1ee', '#eeeeff', '#f3f2f8']
const baseOf = (theme: LinkTheme) => theme.replace(/-(bubble|ext)$/, '') as AppTheme

/** An outside author's bubble in a session thread (src/styles.css .msg.orch.ext): the author's own colour brought to
 *  one lightness per theme (0.82, 0.44 on the dark themes, 0.86 on zen), its chroma scaled, then shifted like
 *  weevboss's bubble. Its grounds: the authors the rendered check uses (scripts/check-living-links.mjs), a blue, a
 *  pink, a yellow and a violet, plus a grey. */
const EXT_AUTHORS = ['#3fc1f0', '#ff6b8a', '#ffcc00', '#a020ff', '#808080']
function extGrounds(theme: AppTheme): Rgb[] {
  const { dl } = AGENT[theme]
  // Frost draws an outside author's words on the same glass as a brief, whoever the author.
  if (theme === 'frost') return FROST_GLASS.light
  if (theme === 'frost-dark') return FROST_GLASS.dark
  const [l, k] = theme === 'system' ? [0.9 + dl * 1.8, 0.3 * 1.1] : theme === 'system-dark' ? [0.3 + dl, 0.5 * 1.1] : DARK.has(theme) ? [0.44 + dl, 0.95 * 1.1] : theme === 'zen' ? [0.86 + dl * 1.8, 0.35 * 1.1] : [0.82 + dl * 1.8, 0.55 * 1.1]
  return EXT_AUTHORS.map((hex) => {
    const [, c, h] = rgbToOklch(hexToRgb(hex))
    return ok(l, c * k, h)
  })
}

/** Each ground and its sub-band (the app's `.tone`: one --dl deeper or brighter, same hue). */
const tones = (gs: Rgb[], dl: number): Rgb[] => gs.flatMap((g) => [g, shift(g, dl, 1.06)])

// The pane worlds share Frost's slots and tone shifts. Also bound the skies, glass,
// writing docks and folded sheets where a link can appear (src/ui/worlds.css).
export const PANE_GROUNDS: Partial<Record<AppTheme, { base: 'frost' | 'frost-dark'; colors: string[] }>> = {
  mist: { base: 'frost', colors: ['#e1e4ef', '#f6e8df', '#f8f8fc'] },
  'mist-dark': { base: 'frost-dark', colors: ['#282738', '#171922', '#261f23', '#343942'] },
  glade: { base: 'frost', colors: ['#fbf9df', '#c0e2d4', '#e6f4ea', '#c4dfd9', '#d3eee2'] },
  'glade-dark': { base: 'frost-dark', colors: ['#213d33', '#102720', '#0c1719', '#193532', '#244035'] },
  floe: { base: 'frost', colors: ['#fbfdff', '#b6d6f1', '#dcebf7', '#c1d9f6', '#d7eaff'] },
  'floe-dark': { base: 'frost-dark', colors: ['#233851', '#0f233e', '#0d1320', '#172a46', '#253853'] },
  orbit: { base: 'frost-dark', colors: ['#090e1b', '#182945', '#0e162a', '#132339', '#231f38', '#10192d', '#163746', '#121f34'] },
  arcade: { base: 'frost', colors: ['#e6deff', '#fff9ee', '#f9ed88', '#9af4d6', '#ffc9dd'] },
  ribbon: { base: 'frost', colors: ['#f8eadd', '#ecd7ca', '#fff8eb', '#ffe3d7'] },
}

/** Every background a living link can sit on: in a theme, the page, the weevboss band, the project bands (--p0…--p15),
 *  the h24, devil and calm bands; in a « -bubble » row, weevboss's message inside a session thread (.msg.orch: its band
 *  shifted by 1.8 × --dl), a mid-tone that gets its own shade; in an « -ext » row, an outside author's bubble. */
function grounds(theme: LinkTheme): Rgb[] {
  const pane = PANE_GROUNDS[baseOf(theme)]
  if (pane) {
    const suffix = theme.endsWith('-bubble') ? '-bubble' : theme.endsWith('-ext') ? '-ext' : ''
    return [...grounds(`${pane.base}${suffix}` as LinkTheme), ...pane.colors.map(hexToRgb)]
  }
  if (theme.endsWith('-bubble')) {
    const { agent, dl } = AGENT[baseOf(theme)]
    // System: weevboss's words in a session sit on its own paper (src/ui/dress.css), someone else's on the shifted tone.
    // A world (src/ui/worlds.css) gives a brief a ground of its own: the page, a white key, a pane of glass.
    const brief = WORLD_BRIEF[baseOf(theme)]
    if (brief) return [shift(agent, dl * 1.8, 1.1), agent, ...brief]
    return baseOf(theme).startsWith('system') ? [shift(agent, dl * 1.8, 1.1), agent] : [shift(agent, dl * 1.8, 1.1)]
  }
  if (theme.endsWith('-ext')) return extGrounds(baseOf(theme))
  switch (theme) {
    // System holds a link at 4.5:1 on the sub-bands too (a pause card, a toned row): each ground and its `.tone`.
    case 'system':
      return tones([AGENT.system.agent, ...arc(5, 342.5, SYSTEM_LIGHT_SLOTS, 0.045), ok(0.925, 0.045, 85), ok(0.87, 0.075, 55), ok(0.9, 0.06, 150), ok(0.95, 0.022, 165), SYSTEM_MINE.light], AGENT.system.dl)
    case 'system-dark':
      return tones([AGENT['system-dark'].agent, ...arc(5, 342.5, [0.25, 0.27, 0.29, 0.31], 0.045), ok(0.3, 0.045, 85), ok(0.33, 0.08, 50), ok(0.31, 0.06, 150), ok(0.24, 0.022, 165), SYSTEM_MINE.dark], AGENT['system-dark'].dl)
    // The worlds hold a link on every ground they really paint, sub-bands included: the page, the slots (a tab, a
    // tint, a key), and what you wrote (console's frame, aurora's and toy's bubbles in each slot's colour).
    case 'swiss':
      return tones([AGENT.swiss.agent, ...world([0.95, 0.92, 0.89, 0.86], 0.05), ok(0.93, 0.1, 98), ok(0.88, 0.075, 50), ok(0.9, 0.08, 150), ok(0.955, 0, 0)], AGENT.swiss.dl)
    case 'paper':
      return tones([AGENT.paper.agent, ...world([0.94, 0.9, 0.86, 0.82], 0.04), ok(0.92, 0.045, 90), ok(0.86, 0.06, 50), ok(0.89, 0.045, 150), ok(0.955, 0.012, 85)], AGENT.paper.dl)
    case 'console':
      return tones([AGENT.console.agent, ...world([0.2, 0.22, 0.24, 0.26], 0.045), ok(0.25, 0.045, 80), ok(0.27, 0.08, 35), ok(0.25, 0.05, 150), ok(0.115, 0, 0), ok(0.175, 0, 0), ok(0.2, 0, 0)], AGENT.console.dl)
    case 'aurora':
      return tones([AGENT.aurora.agent, ...world([0.27, 0.3, 0.33, 0.36], 0.075), ok(0.34, 0.075, 75), ok(0.36, 0.11, 35), ok(0.34, 0.08, 160), ok(0.19, 0.045, 250), ok(0.17, 0.045, 280), ok(0.36, 0.12, 290), ...world([0.38], 0.12)], AGENT.aurora.dl)
    // Frost: aurora's grounds on a neutral sky. Each half's page, its slots (a whisper of each hue), its
    // bands, the four lights of its sky, a session's sky through a slot, and what you wrote.
    case 'frost':
      return tones([AGENT.frost.agent, ...world([0.935, 0.95, 0.965, 0.915], 0.018), ok(0.93, 0.03, 85), ok(0.9, 0.04, 45), ok(0.92, 0.03, 155), ok(0.94, 0.006, 250), ok(0.975, 0.006, 90), ok(0.87, 0.014, 250), ok(0.89, 0.022, 65), ok(0.915, 0.008, 85), ...world([0.87], 0.018), hexToRgb('#ffffff')], AGENT.frost.dl)
    case 'frost-dark':
      return tones([AGENT['frost-dark'].agent, ...world([0.26, 0.285, 0.31, 0.335], 0.018), ok(0.31, 0.03, 80), ok(0.33, 0.05, 40), ok(0.31, 0.035, 160), ok(0.185, 0.006, 250), ok(0.165, 0.005, 270), ok(0.31, 0.012, 265), ok(0.27, 0.01, 220), ok(0.28, 0.014, 55), ...world([0.36], 0.018), ...FROST_GLASS.dark], AGENT['frost-dark'].dl)
    case 'toy':
      return tones([AGENT.toy.agent, ...world([0.92, 0.89, 0.86, 0.83], 0.08), ok(0.92, 0.1, 95), ok(0.87, 0.075, 50), ok(0.89, 0.09, 155), ok(0.95, 0.035, 210), hexToRgb('#ffffff'), ok(0.9, 0.075, 292), ...world([0.87, 0.84, 0.81, 0.78], 0.16)], AGENT.toy.dl)
    case 'y2003':
      return tones([AGENT.y2003.agent, ...[...Y2003_SLOTS, ...Y2003_GROUNDS].map(hexToRgb)], AGENT.y2003.dl)
    case 'light':
      return [hexToRgb('#ffffff'), AGENT.light.agent, ...palette(0.8, 0.14), hexToRgb('#ffc64c'), hexToRgb('#ff9a3c'), hexToRgb('#7fe0a0'), ok(0.91, 0.045, 165)]
    case 'dark':
      return [hexToRgb('#000000'), AGENT.dark.agent, ...palette(0.44, 0.13), hexToRgb('#744900'), hexToRgb('#a8470a'), hexToRgb('#1d6b3f'), ok(0.3, 0.04, 165)]
    case 'zen':
      return [AGENT.zen.agent, ...palette(0.84, 0.05), ok(0.89, 0.04, 85), ok(0.78, 0.075, 50), ok(0.86, 0.05, 150), ok(0.9, 0.025, 165)]
    case 'graphite':
      return [AGENT.graphite.agent, ...Array.from({ length: 16 }, (_, i) => ok(0.97 - 0.011 * i, 0, 0)), ok(0.88, 0, 0), ok(0.77, 0, 0), ok(0.93, 0, 0), ok(0.94, 0, 0)]
    case 'desert':
      return [AGENT.desert.agent, ...arc(150, -30, [0.92, 0.87, 0.82, 0.77], 0.065), ok(0.86, 0.04, 140), ok(0.8, 0.07, 20), ok(0.89, 0.035, 70), ok(0.96, 0.016, 80)]
    case 'synthwave':
      return [AGENT.synthwave.agent, ...arc(300, 445, [0.22, 0.28, 0.34, 0.4], 0.12), ok(0.32, 0.13, 335), ok(0.32, 0.1, 20), ok(0.3, 0.08, 280), ok(0.17, 0.05, 295)]
    case 'botanical':
      return [AGENT.botanical.agent, ...arc(100, 240, [0.92, 0.86, 0.8, 0.74], 0.085), ok(0.89, 0.045, 350), ok(0.82, 0.07, 30), ok(0.9, 0.04, 100), ok(0.97, 0.016, 105)]
    case 'vaporwave':
      return [AGENT.vaporwave.agent, ...arc(180, 360, [0.22, 0.28, 0.34, 0.4], 0.075), ok(0.34, 0.08, 340), ok(0.33, 0.08, 15), ok(0.3, 0.06, 290), ok(0.18, 0.04, 275)]
    case 'deco':
      return [AGENT.deco.agent, ...arc(175, 35, [0.22, 0.28, 0.34, 0.4], 0.085), ok(0.3, 0.07, 165), ok(0.3, 0.09, 20), ok(0.28, 0.04, 85), ok(0.15, 0.022, 85)]
    case 'chalkboard':
    case 'chalkdust':
      return [AGENT.chalkboard.agent, ...arc(10, 347.5, [0.265, 0.31, 0.355, 0.4], 0.055), ok(0.31, 0.05, 60), ok(0.32, 0.08, 25), ok(0.3, 0.04, 140), ok(0.21, 0.025, 170)]
    case 'blueprint':
      return [AGENT.blueprint.agent, ...arc(175, 320, [0.25, 0.3, 0.35, 0.4], 0.085), ok(0.34, 0.07, 228), ok(0.33, 0.1, 18), ok(0.32, 0.06, 195), ok(0.235, 0.08, 258)]
    case 'film':
      return [AGENT.film.agent, ...arc(25, 205, [0.24, 0.29, 0.34, 0.39], 0.065), ok(0.31, 0.05, 72), ok(0.31, 0.085, 26), ok(0.29, 0.04, 185), ok(0.175, 0.014, 60)]
    case 'kiln':
      return [AGENT.kiln.agent, ...arc(5, 165, [0.29, 0.33, 0.37, 0.41], 0.075), ok(0.36, 0.065, 80), ok(0.31, 0.1, 15), ok(0.33, 0.05, 150), ok(0.28, 0.075, 40)]
    case 'velvet':
      return [AGENT.velvet.agent, ...arc(270, 410, [0.23, 0.28, 0.33, 0.38], 0.08), ok(0.29, 0.065, 300), ok(0.3, 0.1, 22), ok(0.28, 0.055, 165), ok(0.175, 0.055, 340)]
    case 'seaglass':
      return [AGENT.seaglass.agent, ...arc(60, 300, [0.9, 0.86, 0.82, 0.78], 0.055), ok(0.88, 0.055, 140), ok(0.85, 0.06, 25), ok(0.89, 0.045, 235), ok(0.94, 0.022, 182)]
    case 'atlas':
      return [AGENT.atlas.agent, ...arc(205, -5, [0.91, 0.86, 0.81, 0.76], 0.06), ok(0.87, 0.04, 185), ok(0.83, 0.07, 25), ok(0.9, 0.05, 135), ok(0.955, 0.03, 88)]
    case 'crt':
      return [AGENT.crt.agent, ...arc(100, -180, [0.2, 0.25, 0.3, 0.35], 0.075), ok(0.29, 0.06, 60), ok(0.29, 0.09, 25), ok(0.28, 0.05, 150), ok(0.15, 0.025, 65)]
    case 'woodblock':
      return [AGENT.woodblock.agent, ...arc(265, -5, [0.22, 0.27, 0.32, 0.37], 0.07), ok(0.3, 0.05, 70), ok(0.33, 0.11, 30), ok(0.3, 0.05, 170), ok(0.17, 0.04, 262)]
    case 'departures':
      return [AGENT.departures.agent, ...arc(250, -80, [0.24, 0.29, 0.34, 0.39], 0.065), ok(0.31, 0.1, 262), ok(0.33, 0.11, 28), ok(0.3, 0.06, 150), ok(0.14, 0, 0)]
    case 'newsprint':
      return [AGENT.newsprint.agent, ...arc(350, 650, [0.9, 0.86, 0.82, 0.78], 0.045), ok(0.86, 0.06, 45), ok(0.8, 0.08, 28), ok(0.89, 0.045, 145), ok(0.93, 0.02, 90)]
    case 'page-light':
      return [hexToRgb('#ffffff')]
    default:
      return [hexToRgb('#000000')]
  }
}
export const LINK_GROUNDS: Record<LinkTheme, Rgb[]> = Object.fromEntries(LINK_THEMES.map((t) => [t, grounds(t)])) as Record<LinkTheme, Rgb[]>
/** Rows whose grounds are dark: their links are lighter than the grounds, the others darker. */
const lightText = (theme: LinkTheme) => theme === 'page-dark' || (theme !== 'page-light' && DARK.has(baseOf(theme)))

// ---------------------------------------------------------------- the shade of each hue

/** What every link must clear (a margin above 4.5:1 for browser gamut mapping and gradient interpolation). */
export const LINK_MIN_CONTRAST = 4.8
const MAX_CHROMA = 0.2

/** The most vivid in-gamut colour of hue h at lightness l, chroma at most max. */
function vivid(l: number, h: number, max = MAX_CHROMA): Rgb {
  let lo = 0
  let hi = max
  if (inGamut(oklchToRgb([l, hi, h]))) return oklchToRgb([l, hi, h])
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (inGamut(oklchToRgb([l, mid, h]))) lo = mid
    else hi = mid
  }
  return clamp(oklchToRgb([l, lo, h]))
}

/** The shade of hue h for a theme: from a vivid lightness (0.52 on light grounds, 0.72 on dark ones), moving away from the grounds that clears every ground. When no
 *  shade of the hue can (a mid-tone ground on a dark theme), the hue fades towards the text colour until it does. */
export function linkShade(theme: LinkTheme, h: number, chroma = MAX_CHROMA): Rgb {
  const gs = LINK_GROUNDS[theme]
  const passes = (c: Rgb) => gs.every((g) => contrast(c, g) >= LINK_MIN_CONTRAST)
  const light = lightText(theme)
  for (let i = 0; i <= 100; i++) {
    const l = light ? 0.72 + i * 0.003 : 0.52 - i * 0.004
    const c = vivid(l, h, chroma)
    if (passes(rgbFromHex(c))) return rgbFromHex(c)
  }
  return light ? [1, 1, 1] : [0, 0, 0]
}
const rgbFromHex = (c: Rgb) => hexToRgb(rgbToHex(c))

/** The two colours of each category in each theme, as hex. */
export function linkColors(theme: LinkTheme): Record<LinkCategory, [string, string]> {
  return Object.fromEntries(Object.entries(LINK_HUES).map(([k, [a, b]]) => [k, [rgbToHex(linkShade(theme, a)), rgbToHex(linkShade(theme, b))]])) as Record<LinkCategory, [string, string]>
}

/** The app's rules: `[data-theme=…] .living.lk-<category>` gets its two colours (light is also the default theme),
 *  inside weevboss's message bubble its own, inside an outside author's bubble (.msg.orch.ext) its own. A living
 *  element given no category is an action (do): a tappable word never falls back to the text colour. */
export function linkCss(): string {
  const out: string[] = []
  const rule = (scope: string, theme: LinkTheme) => {
    for (const [k, [a, b]] of Object.entries(linkColors(theme))) {
      const sel = `${scope} .living.lk-${k}`
      out.push(`${k === 'do' ? `${sel},${scope} .living:not([class*='lk-'])` : sel}{--lk-a:${a};--lk-b:${b}}`)
    }
  }
  for (const theme of APP_THEMES) {
    const root = theme === 'light' ? ':root' : `:root[data-theme='${theme}']`
    rule(root, theme)
    rule(`${root} .msg.orch`, `${theme}-bubble`)
    rule(`${root} .msg.orch.ext`, `${theme}-ext`)
  }
  return out.join('\n')
}
