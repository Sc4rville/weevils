// Colour means « you can tap this » (docs/LINKS.md, 2026-12-07): every living element names what its tap does (look,
// open, do, web), every setup chip (a button in weevboss's words) is a living link, and nothing paints bold.
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'
import { LINK_CATEGORIES } from '../shared/link-colors.ts'

const root = path.join(import.meta.dirname, '..')
const sources = (dir: string): string[] =>
  fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dir, e.name)
    if (e.isDirectory()) return e.name === 'fixtures' ? [] : sources(rel)
    return /\.(tsx|ts)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [rel] : []
  })
const files = [...sources('src'), ...sources('next/src')]
/** Every className string literal or template that holds the word « living » or « setup-chip ». */
const classNames = (code: string) => [...code.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)].map((m) => m[1] ?? m[2])

it('every living element in the app names its category', () => {
  const bad: string[] = []
  for (const f of files) {
    const code = fs.readFileSync(path.join(root, f), 'utf8')
    for (const c of classNames(code)) {
      if (!/(^|\s)living(\s|$)/.test(c)) continue
      // A category, literal or chosen in an expression that only yields categories.
      const named = LINK_CATEGORIES.some((k) => c.includes(`lk-${k}`)) || /lk-\$\{/.test(c)
      if (!named) bad.push(`${f}: ${c}`)
    }
  }
  expect(bad).toEqual([])
})

it('a setup chip is always a living link (an onboarding button is never plain bold)', () => {
  const bad: string[] = []
  for (const f of files) {
    const code = fs.readFileSync(path.join(root, f), 'utf8')
    for (const c of classNames(code)) if (/(^|\s)setup-chip(\s|$)/.test(c) && !/(^|\s)living(\s|$)/.test(c)) bad.push(`${f}: ${c}`)
  }
  expect(bad).toEqual([])
})

it('no stylesheet paints bold: only living links and a celebration clip a gradient into text', () => {
  const css = ['src/styles.css', 'next/src/next.css', 'src/ui/foryou.css', 'src/ui/foryou-links.css'].map((f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')).join('\n')
  expect(css).not.toMatch(/strong[^{}]*\{[^}]*background-clip/)
  expect(css).not.toMatch(/--bd-a/)
  // A win is plain bold at rest: its colours live in the .win-shine celebration only.
  expect(css).not.toMatch(/strong\.win\s*\{/)
  expect(css).toMatch(/\.win-shine\s*\{[^}]*animation:\s*win-shine/)
})

it('no rule blanks a living word: its colours are its background clipped to its text (background: none hid them)', () => {
  // A living word is drawn by background-clip: text with a transparent fill (src/ui/living-link.css); a rule that names
  // it and resets the whole background leaves nothing to see (the automation's « Delete · Keep it », 2026-12-17).
  const css = (dir: string): string[] =>
    fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
      const rel = path.join(dir, e.name)
      return e.isDirectory() ? css(rel) : e.name.endsWith('.css') ? [rel] : []
    })
  const bad: string[] = []
  for (const f of [...css('src'), ...css('next/src')]) {
    const text = fs.readFileSync(path.join(root, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/\.living\b/.test(m[1]) || /\.living\.(busy|failed)\b/.test(m[1])) continue
      if (/(^|;|\s)background\s*:\s*(none|transparent)\b/.test(m[2])) bad.push(`${f}: ${m[1].trim()}`)
    }
  }
  expect(bad).toEqual([])
})
