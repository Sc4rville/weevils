// Talks are set in sentence case at normal tracking (2026-12-07): never small spaced capitals (« SUPPORT · WEEVILS »)
// on a talk card, its thread or its dial, in any theme. The talks' own styles never ask for them, no theme dresses a
// talk that way, and the talks' reset keeps a theme's capitals out. The card is flat like the rest of the app: no
// shadow, no glow, no rounded corner, no rule; what can be tapped in it is a living link, never a button shape.
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

const root = path.join(import.meta.dirname, '..', 'src')
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)])
const talksCss = fs.readFileSync(path.join(root, 'ui', 'talks.css'), 'utf8')
const CAPS = /text-transform\s*:\s*(?:uppercase|capitalize)|font-variant(?:-caps)?\s*:\s*[^;}]*small-caps|textTransform\s*:\s*['"]uppercase/

it('the talks never ask for capitals or spaced letters', () => {
  const lines = talksCss.split('\n').map((l, i) => [i + 1, l] as const)
  expect(lines.filter(([, l]) => CAPS.test(l)).map(([n, l]) => `${n}: ${l.trim()}`)).toEqual([])
  // Letter-spacing only ever tightens a big headline; it never spreads letters apart.
  const spread = lines.filter(([, l]) => [...l.matchAll(/letter-spacing\s*:\s*([^;}]+)/g)].some((m) => !/^(?:-|0\b|normal)/.test(m[1].trim()))).map(([n, l]) => `${n}: ${l.trim()}`)
  expect(spread).toEqual([])
  for (const f of ['talk-card.tsx', 'talk-age.tsx']) expect(fs.readFileSync(path.join(root, 'ui', f), 'utf8')).not.toMatch(CAPS)
})

it('no separator lines in a talk: no rule above a recap or a masthead, none between figures or paths', () => {
  // Only drawings keep a stroke: the arrow from what shipped to what comes next, a machine's outline.
  const rules = talksCss.split('}').filter((r) => /border(?:-(?:top|bottom|left|right))?\s*:\s*[\d.]+px solid/.test(r) && !/\.tk-next-line|\.tk-machine-box/.test(r.split('{')[0] ?? ''))
  expect(rules.map((r) => r.trim().slice(0, 90))).toEqual([])
})

it('no theme dresses a talk in capitals, and the talks keep sentence case whatever the theme', () => {
  const themed = files(root).filter((f) => f.endsWith('.css') && !f.endsWith('talks.css'))
    .flatMap((f) => fs.readFileSync(f, 'utf8').split('}').filter((rule) => /\.tk-/.test(rule.split('{')[0] ?? '') && CAPS.test(rule)).map((r) => `${path.relative(root, f)}: ${r.trim().slice(0, 80)}`))
  expect(themed).toEqual([])
  expect(talksCss).toMatch(/\.tk-card :is\([^)]*\) \{ text-transform: none; font-variant-caps: normal; \}/)
})

it('the card is flat: no shadow, no glow, no blur, no rounded corner', () => {
  const rules = talksCss.replace(/\/\*[\s\S]*?\*\//g, '').split('}')
  const dressed = rules.filter((r) => /(?:box-shadow|text-shadow)\s*:(?!\s*none)|filter\s*:\s*(?:blur|drop-shadow)|border-radius\s*:(?!\s*0\b)/.test(r.split('{')[1] ?? ''))
  expect(dressed.map((r) => r.trim().slice(0, 90))).toEqual([])
})

it('what can be tapped in a talk is a living link or the app\'s own box: the card draws no button shape of its own', () => {
  const card = ['talk-card.tsx', 'talk-age.tsx'].map((f) => fs.readFileSync(path.join(root, 'ui', f), 'utf8')).join('\n')
  // Every <button> of the card wears the living-link colours, but the dial's own « Mental age 5 » (plain words and a number).
  const buttons = [...card.matchAll(/<button\b[^>]*className=(?:"([^"]*)"|\{`([^`]*)`\})/g)].map((m) => m[1] ?? m[2])
  expect(buttons.length).toBeGreaterThan(5)
  expect(buttons.filter((c) => !/\bliving lk-(?:do|open)\b/.test(c) && c !== 'tk-age')).toEqual([])
  // No tap opens the card: no hit area over it, no dialog.
  expect(card).not.toMatch(/tk-hit|aria-haspopup/)
  // Its buttons have no fill, no frame, no padding of their own.
  expect(talksCss).toMatch(/\.tk-card button\.living \{ background-color: transparent; border: 0; padding: 0;/)
})

it('a link in a talk is quiet and still easy to hit: a 40px area around its words that moves nothing, and two never meet', () => {
  const css = talksCss.replace(/\/\*[\s\S]*?\*\//g, '')
  expect(css).toMatch(/\.tk-card button\.living::after \{ content: ''; position: absolute; inset: min\(0px, \(100% - 40px\) \/ 2\) -8px; \}/)
  const of = (sel: string, prop: string) => new RegExp(`(?:^|\\n)${sel.replace(/[.]/g, '\\.')} \\{[^}]*?${prop}: ([^;}]+)`).exec(css)?.[1] ?? ''
  // Links one under the other: a line of text (about 22px) and its gap make a 40px step.
  expect(parseInt(of('.tk-acts', '(?<!-)gap'))).toBeGreaterThanOrEqual(18)
  expect(parseInt(of('.tk-options', '(?<!-)gap'))).toBeGreaterThanOrEqual(18)
  // « Wrap up » ends the talk, « Not now » sends it away: clear of each other, and of the send arrow above.
  const aside = of('.tk-aside', '(?<!-)gap').split(' ').map((v) => parseInt(v))
  expect(aside[1]).toBeGreaterThanOrEqual(32)
  expect(parseInt(of('.tk-aside', 'margin-top'))).toBeGreaterThanOrEqual(16)
  // A fork's whole path is its target: the label's area is the path's box.
  expect(css).toMatch(/\.tk-path \{ position: relative;/)
  expect(css).toMatch(/\.tk-card \.tk-path button\.living \{ position: static; \}/)
  expect(css).toMatch(/\.tk-card \.tk-path button\.living::after \{ inset: -8px -10px; z-index: 1; \}/)
})

it('a telling and an answer set their type on the block: a list or a heading reads like the paragraphs around it', () => {
  const css = talksCss.replace(/\/\*[\s\S]*?\*\//g, '')
  expect(css.split('}').filter((r) => /\.md p\b/.test(r.split('{')[0] ?? '') && /font-(?:size|weight)|line-height/.test(r.split('{')[1] ?? '')).map((r) => r.trim())).toEqual([])
  expect(css).toMatch(/\.tk-tell \.md \{ font-size: /)
  expect(css).toMatch(/\.tk-turn \.md \{ font-size: /)
  expect(css).toMatch(/\.md \.md-h \{ font-size: inherit; font-weight: 800;/)
})

it('a milestone and an idea keep their own headline size at every mental age', () => {
  const css = talksCss.replace(/\/\*[\s\S]*?\*\//g, '')
  const aged = css.split('}').map((r) => (r.split('{')[0] ?? '').trim()).filter((sel) => /\.age-(?:low|high)/.test(sel) && /\.tk-head/.test(sel))
  expect(aged.length).toBeGreaterThanOrEqual(3)
  expect(aged.filter((sel) => !sel.includes(':not(.tk-k-milestone, .tk-k-idea)'))).toEqual([])
})
