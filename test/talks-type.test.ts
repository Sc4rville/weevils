// Talks are set in sentence case at normal tracking (2026-12-07): never small spaced capitals (« SUPPORT · WEEVILS »)
// on a talk card or in the room, in any theme. The talks' own styles never ask for them, no theme dresses a talk
// that way, and the talks' reset keeps a theme's capitals out.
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
  for (const f of ['talk-card.tsx', 'talk-room.tsx']) expect(fs.readFileSync(path.join(root, 'ui', f), 'utf8')).not.toMatch(CAPS)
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
  expect(talksCss).toMatch(/:is\(\.tk-card, \.tk-room\) :is\([^)]*\) \{ text-transform: none; font-variant-caps: normal; \}/)
})
