import fs from 'node:fs'
import { expect, it } from 'vitest'
import { DEFAULT_THEME, THEMES } from '../src/ui/app-context'
import { PANE_GROUNDS } from '../shared/link-colors'
import { WORLDS } from '../src/ui/dress'
// Themes added by the nightly theme runs (docs/themes.md): every one is held to the same measured bar. The four
// original themes have their own hand-checked notes in src/styles.css (light's star relies on a halo, for instance).
const ADDED = ['desert', 'synthwave', 'botanical', 'vaporwave', 'chalkdust', 'film', 'kiln', 'velvet', 'woodblock', 'swiss', 'console', 'aurora', 'toy', 'y2003', 'voxelvale'] as const
const css = ['src/styles.css', 'src/ui/h24.css'].map((f) => fs.readFileSync(f, 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '')
type Lab = [number, number, number]
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
function lab(value: string): Lab {
  if (value.startsWith('oklch')) {
    const [l, c, h] = value.match(/[\d.]+/g)!.map(Number)
    return [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)]
  }
  const hex = value.slice(1)
  const [r, g, b] = [0, 2, 4].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
function luminance([L, a, b]: Lab) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const [r, g, bl] = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((v) => Math.max(0, Math.min(1, v)))
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl
}
const ratio = (x: Lab, y: Lab) => {
  const [a, b] = [luminance(x), luminance(y)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}
/** Every custom property a theme sets, across its blocks (main block, AutoMark, alert, 24/7 title). */
function vars(theme: string) {
  const out: Record<string, string> = {}
  for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g))
    if (m[1].split(',').some((sel) => sel.trim() === `:root[data-theme='${theme}']`))
      for (const v of m[2].matchAll(/--([\w-]+):\s*([^;]+);/g)) out[v[1]] = v[2].trim()
  return out
}

it('lists every added theme in the selector', () => {
  expect(THEMES.filter((id) => id !== 'system')).toHaveLength(22)
  for (const theme of ADDED) expect(THEMES).toContain(theme)
})

const ADDED_HALVES = [...ADDED, 'voxelvale-dark'] as const
it.each(ADDED_HALVES)('%s: text, working star, AutoMark and 24/7 title read on every band and sub-band; no red alert of its own', (theme) => {
  const v = vars(theme)
  const dl = Number(v.dl)
  const bands = ['agent', 'h24', 'devil', 'devil-reply', 'calm', ...Array.from({ length: 16 }, (_, i) => `p${i}`)].flatMap((k) => {
    const base = lab(v[k])
    return [base, [base[0] + dl, base[1] * 1.06, base[2] * 1.06] as Lab]
  })
  for (const bg of bands) {
    expect(ratio(lab(v.ink), bg), `${theme} ink`).toBeGreaterThanOrEqual(6)
    expect(ratio(lab(v.fluo), bg), `${theme} working star`).toBeGreaterThanOrEqual(3)
    expect(ratio(lab(v['auto-fluo']), bg), `${theme} AutoMark`).toBeGreaterThanOrEqual(3)
    expect(ratio(lab(v['automated-ink']), bg), `${theme} 24/7 title`).toBeGreaterThanOrEqual(3)
  }
  // A state is never an alarm (2026-11-26): a paused session or a failure reads in the theme's colours, no red fill.
  expect(v.alert, `${theme} sets no alert colour`).toBeUndefined()
})

it.each(ADDED_HALVES)('%s: two project slots at least 2 apart stay distinct (For you cards, feed bands)', (theme) => {
  const v = vars(theme)
  const slots = Array.from({ length: 16 }, (_, i) => lab(v[`p${i}`]))
  for (let i = 0; i < 16; i++)
    for (let j = i + 2; j < 16; j++) {
      const d = Math.hypot(...slots[i].map((x, k) => x - slots[j][k]))
      expect(d, `${theme} p${i} / p${j}`).toBeGreaterThanOrEqual(0.05)
    }
})

// Nothing lies over the content (2026-12-02: the textured themes laid one pattern over the whole window, text, posts
// and boxes included, « du vandalisme »). A theme dresses weevils instead (src/ui/dress.css, src/ui/dress.ts).
// One exception, asked by the person the same day: the grain (chalk dust first, the chalkboard as it was: « celui avec
// le grain la, il etait si beau », then « envoi de autre thems dust »). A grain is a material, never a motif: fine
// noise (feTurbulence) and soft radial gradients, nothing else, at 12 % at most in screen blend, never catching a tap,
// and only on the themes listed here.
const GRAIN = ['chalkdust', 'film', 'kiln', 'velvet']
it('no theme lays a texture or an overlay over the window, the grain themes\' fine grain alone', () => {
  const all = ['src/styles.css', 'src/ui/dress.css', 'src/ui/worlds.css', 'next/src/next.css'].map((f) => fs.readFileSync(f, 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '')
  expect(all).not.toMatch(/--texture/)
  expect(all).not.toMatch(/(^|[\s,}])(html|body|:root)::(after|before)/)
  const overlays = [...all.matchAll(/([^{}]+)::(after|before)\s*\{([^}]*position:\s*fixed[^}]*)\}/g)].filter((m) => /data-theme|^\s*(html|body|:root)/.test(m[1].trim()))
  expect(overlays).toHaveLength(1)
  expect([...overlays[0][1].matchAll(/data-theme='([\w-]+)'/g)].map((m) => m[1])).toEqual(GRAIN)
  const layer = overlays[0][3]
  expect(layer).toMatch(/pointer-events:\s*none/)
  expect(layer).toMatch(/mix-blend-mode:\s*screen/)
  expect(Number(layer.match(/opacity:\s*([\d.]+)/)![1])).toBeLessThanOrEqual(0.12)
  const setters = [...all.matchAll(/([^{}]+)\{[^}]*--grain:/g)].map((m) => m[1].trim())
  expect(setters.sort()).toEqual(GRAIN.map((t) => `:root[data-theme='${t}']`).sort())
  for (const t of GRAIN) {
    const grain = vars(t).grain ?? all.match(new RegExp(`:root\\[data-theme='${t}'\\] \\{[^}]*--grain: ([^;]+);`))![1]
    const layers = grain.split(/,\s*(?=url\(|radial-gradient\()/)
    for (const l of layers) expect(l, `${t} grain layer`).toMatch(/^(url\("data:image\/svg\+xml,[^"]*feTurbulence[^"]*"\)|radial-gradient\()/)
  }
})

const dressCss = fs.readFileSync('src/ui/dress.css', 'utf8')
const DRESSED = { woodblock: 'Shippori Mincho', film: 'Courier Prime', kiln: 'Fraunces', velvet: 'Cormorant Garamond' } as const

it.each(Object.entries(DRESSED))('%s wears its own typeface (%s), served by weevils itself', (theme, family) => {
  expect(vars(theme).font.startsWith(`'${family}'`), `${theme} --font`).toBe(true)
  const faces = [...dressCss.matchAll(new RegExp(`@font-face \\{ font-family: '${family}'; src: url\\('([^']+)'\\)`, 'g'))].map((m) => m[1])
  expect(faces.length, `${family} @font-face`).toBeGreaterThan(0)
  for (const f of faces) expect(fs.existsSync(`src/ui/${f}`), f).toBe(true)
})

it('the dress fetches nothing from elsewhere', () => {
  expect(dressCss).not.toMatch(/url\(\s*["']?(https?:|\/\/)/)
})

/** Every band a speaker's name or a selection can sit on in a theme: the bands and sub-bands of the contrast test. */
function grounds(theme: string): Lab[] {
  const v = vars(theme)
  const dl = Number(v.dl)
  return ['agent', 'h24', 'devil', 'devil-reply', 'calm', ...Array.from({ length: 16 }, (_, i) => `p${i}`)].flatMap((k) => {
    const base = lab(v[k])
    return [base, [base[0] + dl, base[1] * 1.06, base[2] * 1.06] as Lab]
  })
}

it('dress colours read (WCAG AA, 4.5:1): the grain themes\' names, the woodblock seal, the selections', () => {
  for (const theme of ['film', 'kiln', 'velvet']) {
    const name = dressCss.match(new RegExp(`:root\\[data-theme='${theme}'\\] \\{[^}]*--who-ink: (oklch\\([^)]+\\))`))![1]
    for (const bg of grounds(theme)) expect(ratio(lab(name), bg), `${theme} names`).toBeGreaterThanOrEqual(4.5)
  }
  for (const t of ['film', 'kiln', 'velvet']) expect(ratio(lab(vars(t).fluo), lab(vars(t).calm)), `${t} selection`).toBeGreaterThanOrEqual(4.5)
  const seal = dressCss.match(/--seal: (oklch\([^)]+\))/)![1]
  const sealInk = dressCss.match(/--seal-ink: (#[0-9a-f]{6})/)![1]
  expect(ratio(lab(sealInk), lab(seal)), 'woodblock seal').toBeGreaterThanOrEqual(4.5)
})

// System (docs/themes.md « System »): the theme a new install wears, light or dark with the device, held to a higher
// bar than the others because most people keep it: text at 7:1 (AAA) on every band and sub-band, the signs at 3:1,
// quiet words at 4.5:1 once dimmed, slots apart like everyone's, and its dark half in every dark-theme rule.
const SYSTEM = ['system', 'system-dark'] as const
const appCss = ['src/styles.css', 'src/ui/dress.css', 'src/ui/h24.css', 'src/ui/infra.css', 'src/ui/hints.css', 'src/ui/ask.css', 'src/ui/foryou.css', 'next/src/next.css'].map((f) => fs.readFileSync(f, 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '')
const over = (fg: Lab, bg: Lab, a: number) => fg.map((x, i) => x * a + bg[i] * (1 - a)) as Lab

it('system is the first theme of the selector and the one a new device wears; its dark half is worn, never picked', async () => {
  const { DEFAULT_THEME, SYSTEM_DARK, wornTheme, themeColor, isTheme } = await import('../src/ui/app-context')
  expect(THEMES[0]).toBe('system')
  expect(DEFAULT_THEME).toBe('system')
  expect(isTheme(SYSTEM_DARK)).toBe(false)
  expect([wornTheme('system', false), wornTheme('system', true), wornTheme('dark', false), wornTheme('light', true)]).toEqual(['system', 'system-dark', 'dark', 'light'])
  // The status bar wears each half's own ground (the hex of its --agent).
  for (const [dark, id] of [[false, 'system'], [true, 'system-dark']] as const) {
    const [a, b] = [lab(themeColor('system', dark).toLowerCase()), lab(vars(id).agent)]
    expect(Math.hypot(...a.map((x, i) => x - b[i])), `${id} status bar`).toBeLessThan(0.012)
  }
  // The first paint wears it too, before the app loads (index.html of both apps).
  for (const f of ['index.html', 'next/index.html']) {
    const html = fs.readFileSync(f, 'utf8')
    expect(html, f).toContain("localStorage.getItem('weevils-theme')")
    expect(html, f).toContain("t = 'system-dark'")
  }
})

it.each(SYSTEM)('%s: text at 7:1 on every band and sub-band, signs at 3:1, quiet words at 4.5:1, no alert of its own', (theme) => {
  const v = vars(theme)
  const mine = lab(dressCss.match(new RegExp(`:root\\[data-theme='${theme}'\\] \\{[^}]*--mine-violet: (oklch\\([^)]+\\))`))![1])
  const quiet = Number(dressCss.match(/\.nx-row-machine,[\s\S]*?\{ opacity: ([\d.]+); \}/)![1])
  for (const bg of [...grounds(theme), mine]) {
    expect(ratio(lab(v.ink), bg), `${theme} ink`).toBeGreaterThanOrEqual(7)
    expect(ratio(over(lab(v.ink), bg, quiet), bg), `${theme} quiet words`).toBeGreaterThanOrEqual(4.5)
    expect(ratio(lab(v.fluo), bg), `${theme} working star`).toBeGreaterThanOrEqual(3)
    expect(ratio(lab(v['auto-fluo']), bg), `${theme} AutoMark`).toBeGreaterThanOrEqual(3)
    expect(ratio(lab(v['automated-ink']), bg), `${theme} 24/7 title`).toBeGreaterThanOrEqual(3)
  }
  const caret = lab(dressCss.match(new RegExp(`:root\\[data-theme='${theme}'\\] \\{[^}]*--caret: (oklch\\([^)]+\\))`))![1])
  for (const bg of grounds(theme)) expect(ratio(caret, bg), `${theme} caret`).toBeGreaterThanOrEqual(3)
  expect(v.alert, `${theme} sets no alert colour`).toBeUndefined()
  expect(v.font, `${theme} wears the app's own face`).toBeUndefined()
})

it.each(SYSTEM)('%s: two project slots at least 2 apart stay distinct, and every slot stays in the screen\'s gamut', (theme) => {
  const v = vars(theme)
  const slots = Array.from({ length: 16 }, (_, i) => lab(v[`p${i}`]))
  for (let i = 0; i < 16; i++)
    for (let j = i + 2; j < 16; j++) expect(Math.hypot(...slots[i].map((x, k) => x - slots[j][k])), `${theme} p${i} / p${j}`).toBeGreaterThanOrEqual(0.05)
  // A project keeps the hue it has in light and dark: System only whispers it.
  for (let i = 0; i < 16; i++) expect(v[`p${i}`], `${theme} p${i} hue`).toMatch(new RegExp(` ${5 + 22.5 * i}\\)$`))
  // In gamut (sRGB), with a hair of tolerance: a clipped slot would be closer to its neighbours than measured above.
  for (const [L, a, b] of slots) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
    for (const ch of [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]) {
      expect(ch, `${theme} slot in gamut`).toBeGreaterThanOrEqual(-0.004)
      expect(ch, `${theme} slot in gamut`).toBeLessThanOrEqual(1.004)
    }
  }
})

it('system-dark stands in every rule made for the dark themes, system in every one made for the light ones', () => {
  let dark = 0
  let light = 0
  for (const m of appCss.matchAll(/(?:^|[{}])([^{}]+)\{/g)) {
    const sels = m[1].split(',').map((s) => s.trim())
    if (sels.length < 2) continue
    const rest = (id: string) => sels.filter((s) => s.includes(`[data-theme='${id}']`)).map((s) => s.replace(/^:root/, '').replace(`[data-theme='${id}']`, ''))
    if (rest('dark').length && rest('synthwave').length) { dark++; expect(rest('system-dark'), m[1].trim().slice(0, 60)).toEqual(rest('dark')) }
    if (rest('light').length && rest('botanical').length) { light++; expect(rest('system'), m[1].trim().slice(0, 60)).toEqual(rest('light')) }
  }
  expect(dark).toBeGreaterThanOrEqual(7)
  expect(light).toBeGreaterThanOrEqual(2)
})

it('system\'s grounds are said once more as oklch where shades are derived from them, with the very same values', () => {
  const again = fs.readFileSync('src/styles.css', 'utf8').match(/@supports \(color: oklch\(from red l c h\)\) \{([\s\S]*?)\n\}/)![1]
  for (const theme of SYSTEM) expect(again).toContain(`:root[data-theme='${theme}'] { --agent: ${vars(theme).agent}; }`)
})

// The worlds (docs/themes.md « Worlds », src/ui/worlds.css): themes that keep the skeleton and change the shape of
// things. Held like System: text at 7:1 on every band and sub-band and on every ground a world paints by itself (its
// sky, what you wrote, a brief), each in a face weevils ships, System still the default, and weevils' asterisk kept.
const WORLD_FACES = { swiss: 'Archivo', console: 'Geist Mono', aurora: 'Figtree', frost: 'Figtree', mist: 'Figtree', glade: 'Figtree', arcade: 'Archivo', toy: 'Nunito' } as const
const worldsCss = fs.readFileSync('src/ui/worlds.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
it('the worlds come right after System in the selector, and System stays the theme a new install wears', () => {
  expect(THEMES.slice(0, 1 + Object.keys(WORLD_FACES).length)).toEqual(['system', ...Object.keys(WORLD_FACES)])
  expect(DEFAULT_THEME).toBe('system')
  expect([...WORLDS].sort()).toEqual(Object.keys(WORLD_FACES).sort())
})
it.each(Object.entries(WORLD_FACES))('%s: text at 7:1 on every band, in its own shipped face (%s)', (theme, family) => {
  const v = vars(theme)
  for (const bg of grounds(theme)) expect(ratio(lab(v.ink), bg), `${theme} ink`).toBeGreaterThanOrEqual(7)
  expect(v.font.startsWith(`'${family}'`), `${theme} --font`).toBe(true)
  const faces = [...worldsCss.matchAll(new RegExp(`@font-face \\{ font-family: '${family}'; src: url\\('([^']+)'\\)`, 'g'))].map((m) => m[1])
  expect(faces.length, `${family} @font-face`).toBeGreaterThan(0)
  for (const f of faces) expect(fs.existsSync(`src/ui/${f}`), f).toBe(true)
})
it('the grounds a world paints by itself hold its text at 7:1', () => {
  const block = (theme: string) => worldsCss.match(new RegExp(`:root\\[data-theme='${theme}'\\] \\{([^}]*)\\}`))![1]
  // Swiss: what you wrote is the page's white on the ink.
  expect(block('swiss')).toMatch(/--mine-bg: var\(--ink\)/)
  expect(ratio(lab(vars('swiss').agent), lab(vars('swiss').ink))).toBeGreaterThanOrEqual(7)
  // Aurora: every light of the sky, and the tint under what you wrote (its lightness is fixed, whatever the slot).
  const sky = block('aurora').match(/--sky: ([^;]+);/)![1]
  const lights = [...sky.matchAll(/oklch\([\d. ]+\)/g)].map((m) => m[0])
  expect(lights).toHaveLength(4)
  for (const c of lights) expect(ratio(lab(vars('aurora').ink), lab(c)), `aurora sky ${c}`).toBeGreaterThanOrEqual(7)
  const mine = Number(worldsCss.match(/--mine-bg: oklch\(from var\(--c, var\(--agent\)\) ([\d.]+) /)![1])
  expect(ratio(lab(vars('aurora').ink), lab(`oklch(${mine} 0.14 290)`))).toBeGreaterThanOrEqual(7)
  // Console: the box to write in. Toy: the key under what you wrote in weevboss's thread, and a white key.
  const box = worldsCss.match(/:root\[data-theme='console'\] [^{]*\.composer \{ background: (oklch\([^)]+\))/)![1]
  expect(ratio(lab(vars('console').ink), lab(box))).toBeGreaterThanOrEqual(7)
  const key = worldsCss.match(/:root\[data-theme='toy'\] \.nx-boss [^{]*\{ --mine-bg: (oklch\([^)]+\))/)![1]
  expect(ratio(lab(vars('toy').ink), lab(key))).toBeGreaterThanOrEqual(7)
  expect(ratio(lab(vars('toy').ink), lab('#ffffff'))).toBeGreaterThanOrEqual(7)
})
it('toy says its near-grey ground again as oklch, the same values, where the build leaves them alone', () => {
  const blocks = [...fs.readFileSync('src/styles.css', 'utf8').matchAll(/@supports \(color: oklch\(from red l c h\)\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n')
  for (const [theme, keys] of [['toy', ['agent']]] as const) {
    const again = blocks.match(new RegExp(`:root\\[data-theme='${theme}'\\] \\{([^}]*)\\}`))![1]
    for (const k of keys) expect(again).toContain(`--${k}: ${vars(theme)[k]};`)
  }
})
it('a world is CSS over the same skeleton: no overlay, nothing fetched, quiet words held like System\'s', () => {
  expect(worldsCss).not.toMatch(/url\(\s*["']?(https?:|\/\/)/)
  expect(worldsCss).not.toMatch(/position:\s*fixed/)
  const floor = worldsCss.match(/:root:is\(([^)]*)\) :is\(\s*\.nx-row-machine[^{]*\{ opacity: ([\d.]+); \}/)!
  expect(Number(floor[2])).toBeGreaterThanOrEqual(0.7)
  const floors = [...worldsCss.matchAll(/([^{}]+)\{ opacity: ([\d.]+); \}/g)].filter(m => m[1].includes('.nx-row-machine'))
  for (const t of [...Object.keys(WORLD_FACES), 'frost-dark']) expect(floors.some(m => m[1].includes(`[data-theme='${t}']`) && Number(m[2]) >= .7), `${t} quiet words`).toBe(true)
})

// Frost (docs/themes.md « Worlds »): aurora's glass on a neutral sky, one pick with two halves like System (`frost` on
// a light device, `frost-dark` on a dark one). Aurora's design is written once for both (the same rules, each theme
// only naming what its sky and its glass are made of); frost is held like System for what is read, and to its own
// bar for colour: neutral first, a project's hue only a whisper.
const FROST = ['frost', 'frost-dark'] as const
const GLASS = `:root:is([data-theme='aurora'], [data-theme='frost'], [data-theme='frost-dark'])`
const worldBlock = (theme: string) => worldsCss.match(new RegExp(`:root\\[data-theme='${theme}'\\] \\{([^}]*)\\}`))![1]
it('frost is one pick next to aurora; a dark device wears its dark half, from the first paint on', async () => {
  const { wornTheme, themeColor, isTheme } = await import('../src/ui/app-context')
  expect(THEMES[THEMES.indexOf('aurora') + 1]).toBe('frost')
  expect(isTheme('frost-dark')).toBe(false)
  expect([wornTheme('frost', false), wornTheme('frost', true), wornTheme('aurora', true)]).toEqual(['frost', 'frost-dark', 'aurora'])
  for (const [dark, id] of [[false, 'frost'], [true, 'frost-dark']] as const) {
    const [a, b] = [lab(themeColor('frost', dark).toLowerCase()), lab(vars(id).agent)]
    expect(Math.hypot(...a.map((x, i) => x - b[i])), `${id} status bar`).toBeLessThan(0.012)
  }
  for (const f of ['index.html', 'next/index.html']) expect(fs.readFileSync(f, 'utf8'), f).toContain("t = 'frost-dark'")
})
it.each(FROST)('%s: text at 7:1 on every band, every light of its sky and its own words; signs at 3:1, quiet words at 4.5:1', (theme) => {
  const v = vars(theme)
  const sky = [...worldBlock(theme).match(/--sky: ([^;]+);/)![1].matchAll(/oklch\([\d. ]+\)/g)].map((m) => lab(m[0]))
  expect(sky).toHaveLength(4)
  // What you wrote: one lightness whatever the slot, never more colour than the slot has.
  const mine = worldsCss.match(new RegExp(`:root\\[data-theme='${theme}'\\] [^{]*\\{ --mine-bg: oklch\\(from var\\(--c, var\\(--agent\\)\\) ([\\d.]+) `))![1]
  const quiet = Number(worldsCss.match(/\.nx-row-machine,[\s\S]*?\{ opacity: ([\d.]+); \}/)![1])
  for (const bg of [...grounds(theme), ...sky, lab(`oklch(${mine} 0.018 290)`)]) {
    expect(ratio(lab(v.ink), bg), `${theme} ink`).toBeGreaterThanOrEqual(7)
    expect(ratio(over(lab(v.ink), bg, quiet), bg), `${theme} quiet words`).toBeGreaterThanOrEqual(4.5)
    expect(ratio(lab(v.fluo), bg), `${theme} working star`).toBeGreaterThanOrEqual(3)
    expect(ratio(lab(v['auto-fluo']), bg), `${theme} AutoMark`).toBeGreaterThanOrEqual(3)
    expect(ratio(lab(v['automated-ink']), bg), `${theme} 24/7 title`).toBeGreaterThanOrEqual(3)
  }
  expect(v.alert, `${theme} sets no alert colour`).toBeUndefined()
  expect(v.font.startsWith(`'Figtree'`), `${theme} wears aurora's face`).toBe(true)
})
it.each(FROST)('%s is neutral: a project keeps its hue as a whisper, the sky and the page next to grey, one accent', (theme) => {
  const v = vars(theme)
  for (let i = 0; i < 16; i++) {
    expect(v[`p${i}`], `${theme} p${i} hue`).toMatch(new RegExp(` ${5 + 22.5 * i}\\)$`))
    const [L, a, b] = lab(v[`p${i}`])
    expect(Math.hypot(a, b), `${theme} p${i} chroma`).toBeLessThanOrEqual(0.02)
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
    for (const ch of [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]) {
      expect(ch, `${theme} slot in gamut`).toBeGreaterThanOrEqual(-0.004)
      expect(ch, `${theme} slot in gamut`).toBeLessThanOrEqual(1.004)
    }
  }
  // Panes are told apart by their step of lightness (and their edge and shadow), four of them.
  expect(new Set(Array.from({ length: 16 }, (_, i) => lab(v[`p${i}`])[0])).size).toBe(4)
  for (const k of ['agent', 'calm']) expect(Math.hypot(...lab(v[k]).slice(1)), `${theme} ${k}`).toBeLessThanOrEqual(0.01)
  for (const c of worldBlock(theme).match(/--sky: ([^;]+);/)![1].matchAll(/oklch\([\d. ]+\)/g)) expect(Math.hypot(...lab(c[0]).slice(1)), `${theme} sky ${c[0]}`).toBeLessThanOrEqual(0.025)
  // The one accent: what works, and nothing else of the theme's own is as vivid.
  expect(Math.hypot(...lab(v.fluo).slice(1))).toBeLessThanOrEqual(0.14)
  for (const k of ['auto-fluo', 'automated-ink', 'h24', 'devil', 'devil-reply']) expect(Math.hypot(...lab(v[k]).slice(1)), `${theme} ${k}`).toBeLessThanOrEqual(0.065)
})
it('frost is aurora\'s design: the shapes, the depth and the motion are written once for both, aurora\'s own values untouched', () => {
  // Every rule that shapes the glass is shared; a theme's own rules only name colours (its block, a session's sky,
  // what you wrote, the strip of recent messages).
  const own = (theme: string) => [...worldsCss.matchAll(new RegExp(`(?:^|\\})\\s*:root\\[data-theme='${theme}'\\]([^{]*)\\{([^}]*)\\}`, 'g'))].map((m) => [m[1].trim(), m[2]] as const)
  for (const theme of ['aurora', ...FROST]) {
    for (const [sel, body] of own(theme)) {
      if (sel === '') continue
      for (const prop of [...body.matchAll(/(?:^|;)\s*([\w-]+):/g)].map((m) => m[1])) expect(['background', 'box-shadow', '--mine-bg', '--mine-border', '--mine-r', '--mine-shadow'], `${theme} ${sel.slice(0, 40)} ${prop}`).toContain(prop)
    }
    const names = (t: string) => own(t).map(([sel]) => sel).filter(Boolean).sort()
    expect(names(theme), theme).toEqual(names('aurora'))
  }
  for (const shared of ['.nx-side-scroll { -webkit-backdrop-filter: blur(28px) saturate(1.6); backdrop-filter: blur(28px) saturate(1.6); }', '--card-r: 24px;', '--box-r: 28px;']) expect(worldsCss).toContain(shared)
  expect(worldsCss).toContain(`${GLASS} .nx-side-scroll {`)
  // Aurora itself, as it was.
  const a = worldBlock('aurora')
  for (const kept of ['oklch(0.36 0.12 290)', 'oklch(0.33 0.09 215)', 'oklch(0.33 0.11 345)', 'oklch(0.17 0.045 280)', '--glass: rgb(255 255 255 / 0.1);', '--glass-edge: inset 0 1px 0 rgb(255 255 255 / 0.2), inset 0 0 0 1px rgb(255 255 255 / 0.07);', '--pane-shadow: 0 10px 28px rgb(0 0 0 / 0.22);']) expect(a).toContain(kept)
  expect(vars('aurora').agent).toBe('oklch(0.2 0.055 285)')
  expect(vars('aurora').fluo).toBe('oklch(0.9 0.13 170)')
})
it('frost-dark stands in every rule made for the dark themes, frost in every one made for the light ones', () => {
  const all = appCss
  let dark = 0
  let light = 0
  for (const m of all.matchAll(/(?:^|[{}])([^{}]+)\{/g)) {
    const sels = m[1].split(',').map((s) => s.trim())
    if (sels.length < 2) continue
    const rest = (id: string) => sels.filter((s) => s.includes(`[data-theme='${id}']`)).map((s) => s.replace(/^:root/, '').replace(`[data-theme='${id}']`, ''))
    if (rest('dark').length && rest('synthwave').length) { dark++; expect(rest('frost-dark'), m[1].trim().slice(0, 60)).toEqual(rest('dark')) }
    if (rest('system').length && rest('swiss').length && rest('toy').length) { light++; expect(rest('frost'), m[1].trim().slice(0, 60)).toEqual(rest('swiss')) }
  }
  expect(dark).toBeGreaterThanOrEqual(7)
  expect(light).toBeGreaterThanOrEqual(2)
})
it('frost says its near-grey grounds again as oklch, the same values, where the build leaves them alone', () => {
  const blocks = [...fs.readFileSync('src/styles.css', 'utf8').matchAll(/@supports \(color: oklch\(from red l c h\)\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n')
  for (const theme of FROST) {
    const again = blocks.match(new RegExp(`:root\\[data-theme='${theme}'\\] \\{([^}]*)\\}`))![1]
    for (const k of ['agent', 'calm']) expect(again).toContain(`--${k}: ${vars(theme)[k]};`)
  }
})

const DEVICE_THEMES = ['mist', 'glade', 'voxelvale'] as const
it.each(DEVICE_THEMES)('%s follows the device, keeps its stored pick and supplies readable dark grounds', async theme => {
  const { wornTheme, isTheme } = await import('../src/ui/app-context')
  expect(isTheme(theme)).toBe(true)
  expect(isTheme(`${theme}-dark`)).toBe(false)
  expect(wornTheme(theme, true)).toBe(`${theme}-dark`)
  for (const half of [theme, `${theme}-dark`]) {
    for (const bg of grounds(half)) expect(ratio(lab(vars(half).ink), bg), half).toBeGreaterThanOrEqual(7)
  }
  for (const file of ['index.html', 'next/index.html']) expect(fs.readFileSync(file, 'utf8')).toContain("['mist', 'glade', 'voxelvale'].includes(t)")
})

it.each(['voxelvale', 'voxelvale-dark'])('%s keeps quiet text, the working star and the status bar legible', async half => {
  const { themeColor } = await import('../src/ui/app-context')
  const v = vars(half)
  expect(themeColor('voxelvale', half.endsWith('-dark')).toLowerCase()).toBe(v.agent)
  for (const bg of [...grounds(half), lab(v['vale-sky'])]) {
    expect(ratio(lab(v.ink), bg)).toBeGreaterThanOrEqual(7)
    expect(ratio(over(lab(v.ink), bg, Number(v['vale-quiet'])), bg)).toBeGreaterThanOrEqual(4.5)
    expect(ratio(lab(v.fluo), bg)).toBeGreaterThanOrEqual(3)
  }
})

it.each(Object.entries(PANE_GROUNDS))('%s: check the surfaces under text and signs, including the 24/7 title', (theme, pane) => {
  const v = vars(theme)
  for (const color of pane.colors) expect(worldsCss).toContain(color)
  for (const bg of [...grounds(theme), ...pane.colors.map(lab)]) {
    expect(ratio(lab(v.ink), bg), theme).toBeGreaterThanOrEqual(7)
    for (const key of ['fluo', 'auto-fluo', 'automated-ink']) {
      expect(ratio(lab(v[key]), bg), theme + ' ' + key).toBeGreaterThanOrEqual(3)
    }
  }
})


it('a retired theme, stored or in a link, is worn as the kept theme standing for it, from the first paint on', async () => {
  const { RETIRED_THEMES, themeOf, isTheme } = await import('../src/ui/app-context')
  const appStyles = ['src/styles.css', 'src/ui/worlds.css', 'src/ui/dress.css', 'next/src/next.css'].map((f) => fs.readFileSync(f, 'utf8')).join('\n')
  for (const [gone, kept] of Object.entries(RETIRED_THEMES)) {
    expect(isTheme(gone), gone).toBe(false)
    expect(isTheme(kept), `${gone} → ${kept}`).toBe(true)
    expect(themeOf(gone)).toBe(kept)
    expect(appStyles, `${gone} styles left`).not.toMatch(new RegExp(`\\[data-theme[|]?=['"]?${gone}(-dark)?['"]?\\]`))
    for (const file of ['index.html', 'next/index.html']) expect(fs.readFileSync(file, 'utf8'), file).toContain(`${gone}: '${kept}'`)
  }
})
