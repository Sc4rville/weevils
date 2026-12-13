import fs from 'node:fs'
import { expect, it } from 'vitest'
import { THEMES } from '../src/ui/app-context'
// Themes added by the nightly theme runs (docs/themes.md): every one is held to the same measured bar. The four
// original themes have their own hand-checked notes in src/styles.css (light's star relies on a halo, for instance).
const ADDED = ['desert', 'synthwave', 'botanical', 'vaporwave', 'deco', 'chalkboard', 'chalkdust', 'blueprint', 'film', 'kiln', 'velvet', 'seaglass', 'atlas', 'crt', 'woodblock', 'departures', 'newsprint'] as const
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
  for (const theme of ADDED) expect(THEMES).toContain(theme)
})

it.each(ADDED)('%s: text, working star, AutoMark and 24/7 title read on every band and sub-band; no red alert of its own', (theme) => {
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

it.each(ADDED)('%s: two project slots at least 2 apart stay distinct (For you cards, feed bands)', (theme) => {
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
const GRAIN = ['chalkdust', 'blueprint', 'film', 'kiln', 'velvet', 'seaglass']
it('no theme lays a texture or an overlay over the window, the grain themes\' fine grain alone', () => {
  const all = ['src/styles.css', 'src/ui/dress.css', 'next/src/next.css'].map((f) => fs.readFileSync(f, 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '')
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
const DRESSED = { deco: 'Josefin Sans', chalkboard: 'Kalam', atlas: 'Alegreya', crt: 'VT323', woodblock: 'Shippori Mincho', departures: 'Barlow Condensed', newsprint: 'Newsreader', blueprint: 'Architects Daughter', film: 'Courier Prime', kiln: 'Fraunces', velvet: 'Cormorant Garamond', seaglass: 'Quicksand' } as const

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

it('dress colours read (WCAG AA, 4.5:1): art déco\'s gold names, the chalk names, the woodblock seal, the selections', () => {
  for (const theme of ['deco', 'chalkboard', 'blueprint', 'film', 'kiln', 'velvet']) {
    const name = dressCss.match(new RegExp(`:root\\[data-theme='${theme}'\\] \\{[^}]*--who-ink: (oklch\\([^)]+\\))`))![1]
    for (const bg of grounds(theme)) expect(ratio(lab(name), bg), `${theme} names`).toBeGreaterThanOrEqual(4.5)
  }
  for (const t of ['deco', 'departures', 'blueprint', 'film', 'kiln', 'velvet']) expect(ratio(lab(vars(t).fluo), lab(vars(t).calm)), `${t} selection`).toBeGreaterThanOrEqual(4.5)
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
    if (rest('light').length && rest('zen').length) { light++; expect(rest('system'), m[1].trim().slice(0, 60)).toEqual(rest('light')) }
  }
  expect(dark).toBeGreaterThanOrEqual(7)
  expect(light).toBeGreaterThanOrEqual(2)
})

it('system\'s grounds are said once more as oklch where shades are derived from them, with the very same values', () => {
  const again = fs.readFileSync('src/styles.css', 'utf8').match(/@supports \(color: oklch\(from red l c h\)\) \{([\s\S]*?)\n\}/)![1]
  for (const theme of SYSTEM) expect(again).toContain(`:root[data-theme='${theme}'] { --agent: ${vars(theme).agent}; }`)
})
