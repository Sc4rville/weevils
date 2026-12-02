import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

// docs/next-interaction.md « Every chat's box to write in is weevboss's own » (2026-11-24).
const css = fs.readFileSync(path.join(import.meta.dirname, '../next/src/next.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim())

it("next: every chat's box is drawn by weevboss's own rules, standing above the screen's edge", () => {
  const shared = ':is(.nx-composer, .nx-stage .page-foot, .nx-talk-field)' // a side talk's box too (2026-11-30)
  const place = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1].trim() === shared)
  expect(place?.[2]).toMatch(/padding:\s*0 0 calc\(var\(--safe-b\) \+ 10px\)/)
  expect(selectors).toContain(`${shared} .composer > .in`)
  expect(selectors).toContain(`${shared} .composer textarea`)
})

it('next: no chat reshapes its box on its own (it would drift from weevboss again)', () => {
  const own = selectors.filter((s) => /(\.composer|\.page-foot)/.test(s) && !s.startsWith(':is(.nx-composer, .nx-stage .page-foot, .nx-talk-field)') && !s.startsWith('.nx-composer.lab-on') && !QUIET.includes(s))
  expect(own).toEqual([])
})

// The one box asked small and quiet (2026-12-02, « une petite box en bas pour discuter »): For you's side on a computer
// (next/src/fy-side.tsx). Still the same box, drawn by the shared rule; only these three lines, and nothing more.
const QUIET = ['.fy-side .fy-side-box .composer', '.fy-side-box .composer > .in', '.fy-side-box .composer textarea']
it("next: For you's side box differs from weevboss's only by its band, its inset and its height at rest", () => {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => QUIET.includes(m[1].trim())).map((m) => m[2].trim())
  expect(rules).toEqual(['background: transparent;', 'padding-left: 22px; padding-right: 16px;', 'min-height: 1.4em;'])
})
