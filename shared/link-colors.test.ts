import { describe, expect, it } from 'vitest'
import { contrast, hexToRgb, LINK_CATEGORIES, LINK_GROUNDS, LINK_HUES, LINK_THEMES, linkColors, linkCss, rgbToOklch, type Rgb } from './link-colors.ts'

// Computed once: it walks every theme's grounds.
const css = linkCss()
const mid = (a: Rgb, b: Rgb): Rgb => a.map((v, i) => (v + b[i]) / 2) as Rgb

describe('living link colours', () => {
  it('every category reads at WCAG AA on every ground of every theme, gradient included', () => {
    for (const theme of LINK_THEMES) {
      const colors = linkColors(theme)
      for (const kind of LINK_CATEGORIES) {
        const [a, b] = colors[kind].map(hexToRgb)
        for (const g of LINK_GROUNDS[theme]) {
          for (const c of [a, b, mid(a, b)]) expect(contrast(c, g), `${kind} on ${theme}`).toBeGreaterThanOrEqual(4.5)
        }
      }
    }
  })

  it('keeps each category in its own hue', () => {
    for (const theme of ['light', 'zen', 'graphite', 'page-light', 'page-dark'] as const) {
      for (const kind of LINK_CATEGORIES) {
        const [l, c, h] = rgbToOklch(hexToRgb(linkColors(theme)[kind][0]))
        expect(c, `${kind} in ${theme}`).toBeGreaterThan(0.05)
        const d = Math.abs(((h - LINK_HUES[kind][0] + 540) % 360) - 180)
        expect(d, `${kind} hue in ${theme} (l ${l.toFixed(2)})`).toBeLessThan(25)
      }
    }
  })

  it('gives the app one rule per category and theme, one inside weevboss bubbles, one inside an outside author\'s', () => {
    for (const kind of LINK_CATEGORIES) {
      expect(css).toContain(`:root .living.lk-${kind}`)
      for (const t of ['system', 'system-dark', 'swiss', 'paper', 'console', 'aurora', 'frost', 'frost-dark', 'toy', 'y2003', 'dark', 'zen', 'graphite', 'desert', 'synthwave', 'botanical', 'vaporwave', 'deco', 'chalkboard', 'chalkdust', 'blueprint', 'film', 'kiln', 'velvet', 'seaglass', 'atlas', 'crt', 'woodblock', 'departures', 'newsprint']) expect(css).toContain(`:root[data-theme='${t}'] .living.lk-${kind}`)
      expect(css).toContain(`:root[data-theme='graphite'] .msg.orch .living.lk-${kind}`)
      expect(css).toContain(`:root[data-theme='graphite'] .msg.orch.ext .living.lk-${kind}`)
    }
    // An outside author's bubble no longer turns links into the text colour.
    expect(css).not.toContain('var(--ink)')
  })

  it('has four categories, far apart on the colour wheel, and a living word without one is an action', () => {
    expect(LINK_CATEGORIES).toHaveLength(4)
    const hues = LINK_CATEGORIES.map((k) => LINK_HUES[k][0])
    for (const a of hues) for (const b of hues) if (a !== b) expect(Math.abs(((a - b + 540) % 360) - 180), `${a} vs ${b}`).toBeGreaterThan(60)
    expect(css).toContain(":root .living.lk-do,:root .living:not([class*='lk-']){")
    expect(css).toContain(":root[data-theme='dark'] .msg.orch .living.lk-do,:root[data-theme='dark'] .msg.orch .living:not([class*='lk-']){")
  })

  it('never colours bold: no bold gradient is emitted any more', () => {
    expect(css).not.toContain('--bd-a')
  })
})
