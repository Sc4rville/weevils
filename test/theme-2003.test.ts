// @vitest-environment happy-dom
import fs from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MotionGlobalConfig } from 'motion/react'
import { afterEach, expect, it } from 'vitest'
import { THEMES, THEME_COLOR } from '../src/ui/app-context'
import { dressOf, WORLDS } from '../src/ui/dress'
import { Icon, FilledIcon, Mark } from '../src/ui/icons'
import { wearMotion } from '../src/ui/y2003/era'
import { REACTIONS, reactionName } from '../shared/reactions'
// @ts-expect-error plain JavaScript, no types
import { allBitmaps, iconNames, iconSheet, markNames } from '../scripts/y2003-bitmaps.mjs'

// 2003 (docs/themes.md « 2003 », src/ui/y2003/CHALLENGE.md): weevils as if it had shipped in 2003, asked on 17 Dec
// with a challenge, « faut respecter le challenge »: nothing in its look that didn't exist in 2003. Its sheet is
// held to CSS2 here, its bitmaps to what the generator draws, and its signs to every name the app has.

const DIR = path.join('src', 'ui', 'y2003')
const sheet = fs.readFileSync(path.join(DIR, 'y2003.css'), 'utf8')
const icons = fs.readFileSync(path.join(DIR, 'y2003-icons.css'), 'utf8')
const bare = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')
const rules = (css: string) => [...bare(css).replace(/@import[^;]+;/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }))

afterEach(() => { MotionGlobalConfig.instantAnimations = false })

it('sits in the selector after the worlds, named « 2003 », its own kind (not a world)', () => {
  expect(THEMES).toContain('y2003')
  expect(THEMES[THEMES.indexOf('toy') + 1]).toBe('y2003')
  expect(WORLDS).not.toContain('y2003')
  expect(THEME_COLOR.y2003).toMatch(/^#[0-9A-F]{6}$/)
  const bands = fs.readFileSync('src/i18n/bands.ts', 'utf8')
  expect(bands.match(/theme === 'y2003' \? '2003'/g)).toHaveLength(4)
})

it('moves only by GIF frames: wearing it makes every Motion animation land at once, and leaving it gives them back', () => {
  expect(dressOf('y2003')?.bitmap).toBe(true)
  wearMotion('y2003')
  expect(MotionGlobalConfig.instantAnimations).toBe(true)
  wearMotion('system')
  expect(MotionGlobalConfig.instantAnimations).toBe(false)
})

it('its sheet is CSS2: its selectors, its units, its colours', () => {
  const rs = [...rules(sheet), ...rules(icons)]
  expect(rs.length).toBeGreaterThan(100)
  // At-rules: the one @import of the generated signs, nothing else (no @media, @supports, @keyframes, @font-face).
  expect(bare(sheet).match(/@[a-z-]+/g)).toEqual(['@import'])
  expect(bare(icons)).not.toMatch(/@[a-z]/)
  for (const { sel, body } of rs) {
    for (const s of sel.split(',')) expect(s.trim(), sel).toMatch(/^html\[data-theme='y2003'\] /)
    // CSS2 selectors: no pseudo-element double colon, no Selectors 3 pseudo-classes, no ~, no nesting.
    expect(sel, sel).not.toMatch(/::|:(not|is|has|where|nth-[a-z-]+|last-child|only-child|first-of-type|last-of-type|focus-visible|focus-within|disabled|enabled|checked|empty|root|target)\b|~|&/)
    const pseudo = [...sel.matchAll(/:([a-z-]+)/g)].map((m) => m[1])
    for (const p of pseudo) expect(['first-child', 'hover', 'active', 'focus', 'before', 'after', 'visited', 'link'], sel).toContain(p)
    // Values: px, em and %; hex colours; no function 2003 didn't have.
    expect(body, sel).not.toMatch(/rgba?\(|hsla?\(|oklch|oklab|lab\(|lch\(|color-mix|gradient\(|calc\(|clamp\(|min\(|max\(|\d(rem|vw|vh|dvh|svh|ch|vmin|vmax)\b/)
    for (const c of body.match(/#[0-9a-fA-F]+\b/g) ?? []) expect(c, sel).toMatch(/^#[0-9A-F]{6}$/)
    // A custom property only where weevils computes the colour for the ground (a living link's kind).
    for (const v of body.match(/var\([^)]*\)/g) ?? []) expect(v, sel).toBe('var(--lk-a, #0033CC)')
  }
})

/** CSS1 (1996) and CSS2 (1998) properties. */
const CSS2 = new Set(('background background-color background-image background-repeat background-position background-attachment ' +
  'border border-top border-right border-bottom border-left border-color border-style border-width border-top-color ' +
  'border-bottom-color border-left-color border-right-color border-top-width border-bottom-width border-collapse ' +
  'color font font-family font-size font-weight font-style font-variant line-height letter-spacing word-spacing text-align ' +
  'text-decoration text-indent text-transform white-space vertical-align display position top right bottom left z-index ' +
  'float clear width height min-width min-height max-width max-height margin margin-top margin-right margin-bottom ' +
  'margin-left padding padding-top padding-right padding-bottom padding-left overflow clip visibility cursor content ' +
  'outline outline-color outline-style outline-width list-style table-layout direction').split(' '))
/** Later properties, named only to switch them off (and the base app's ones the theme must not inherit). */
const OFF: Record<string, RegExp> = {
  'border-radius': /^0$/, 'box-shadow': /^none$/, 'text-shadow': /^none$/, transition: /^none$/, animation: /^none$/,
  filter: /^none$/, 'backdrop-filter': /^none$/, '-webkit-backdrop-filter': /^none$/, 'mask-image': /^none$/,
  '-webkit-mask-image': /^none$/, 'clip-path': /^none$/, transform: /^none$/, opacity: /^1$/,
  // Gradient text (a living link) turned back into plain text.
  '-webkit-text-fill-color': /^currentColor$/,
}
/** The one bend (CHALLENGE.md): on a screen of 2 or 3 device pixels per px, keep each bitmap pixel square. */
const BENT: Record<string, RegExp> = { 'image-rendering': /^pixelated$/ }

it('its sheet uses CSS2 properties only, a later one only to switch it off', () => {
  for (const { sel, body } of [...rules(sheet), ...rules(icons)])
    for (const d of body.split(';').map((x) => x.trim()).filter(Boolean)) {
      const [prop, ...rest] = d.split(':')
      const value = rest.join(':').replace(/\s*!important$/, '').trim()
      const p = prop.trim()
      if (CSS2.has(p)) continue
      const rule = OFF[p] ?? BENT[p]
      expect(rule, `${sel} { ${d} }`).toBeTruthy()
      expect(value, `${sel} { ${d} }`).toMatch(rule)
    }
})

it('every bitmap it names exists, and every one is a GIF89a', () => {
  const urls = [...(sheet + icons).matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map((m) => m[1]).filter((u) => !u.endsWith('.css'))
  expect(urls.length).toBeGreaterThan(80)
  for (const u of urls) {
    const f = path.join(DIR, u)
    expect(fs.existsSync(f), u).toBe(true)
    expect(fs.readFileSync(f).subarray(0, 6).toString('latin1'), u).toBe('GIF89a')
  }
})

it('the bitmaps and the sign sheet are what the generator draws (scripts/y2003-bitmaps.mjs)', () => {
  const files = allBitmaps() as Record<string, Buffer>
  const disk = fs.readdirSync(path.join(DIR, 'px')).sort()
  expect(disk).toEqual(Object.keys(files).sort())
  for (const [name, buf] of Object.entries(files)) expect(fs.readFileSync(path.join(DIR, 'px', name)).equals(buf), name).toBe(true)
  expect(icons).toBe(iconSheet(files))
}, 120_000)

it('no sign of the app is left a vector: every icon, mark, filled sign and reaction has its bitmap', () => {
  for (const n of iconNames() as string[]) expect(icons, n).toContain(`svg.ic[data-i='${n}'] { background-image: url(./px/i-${n}.gif)`)
  for (const n of markNames() as string[]) expect(icons, n).toContain(`svg.mark-${n} {`)
  for (const n of ['devil', 'ghost']) expect(icons, n).toContain(`svg.ic[data-i='${n}'] { background-image: url(./px/f-${n}.gif)`)
  for (const [name, emoji] of Object.entries(REACTIONS)) {
    expect(reactionName(emoji)).toBe(name)
    expect(sheet, name).toContain(`.reaction-emoji[data-r='${name}'] { background-image: url(./px/r-${name}.gif)`)
  }
})

it('the app names each sign so a bitmap can take its place', () => {
  const html = renderToStaticMarkup(createElement('div', null, createElement(Icon, { name: 'arrow', dir: 'right' }), createElement(Icon, { name: 'star' }), createElement(FilledIcon, { name: 'devil' }), createElement(Mark, { name: 'chat' })))
  expect(html).toContain('data-i="arrow" data-dir="right"')
  expect(html).toMatch(/data-i="star"(?! data-dir)/)
  expect(html).toContain('data-i="devil"')
  expect(html).toContain('class="mark mark-chat"')
})
