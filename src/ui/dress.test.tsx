// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { DRESS, WORLDS } from './dress'
import { Icon } from './icons'
import { THEMES, type Theme } from './app-context'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const host = document.createElement('div')
document.body.appendChild(host)
let root: ReturnType<typeof createRoot> | null = null
afterEach(() => { act(() => root?.unmount()); root = null; delete document.documentElement.dataset.theme })
const show = (el: React.ReactElement) => { root = createRoot(host); act(() => root!.render(el)) }
const svg = () => host.querySelector('svg')!

describe('dressed themes', () => {
  it('every dressed theme is in the selector and draws its own working star', () => {
    for (const [theme, dress] of Object.entries(DRESS)) {
      expect(THEMES).toContain(theme as Theme)
      if (!WORLDS.includes(theme as Theme) && !dress!.bitmap) expect(dress!.icons.star, `${theme} star`).toBeDefined()
    }
  })

  it('a world draws the set in its own line and keeps weevils\' asterisk: the sign that says weevils', () => {
    for (const theme of WORLDS) {
      expect(DRESS[theme], theme).toBeDefined()
      expect(DRESS[theme]!.icons, `${theme} redraws no sign`).toEqual({})
    }
    document.documentElement.dataset.theme = 'toy'
    show(<Icon name="star" />)
    expect(svg().getAttribute('stroke-width')).toBe('3')
    expect(svg().getAttribute('stroke-linecap')).toBe('round')
    expect(svg().querySelector('path:not(.ic-halo)')!.getAttribute('d')).toBe('M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9')
  })

  it('every drawing is a plain path on the 24 grid', () => {
    for (const dress of Object.values(DRESS))
      for (const own of Object.values(dress!.icons)) {
        const parts = typeof own === 'string' ? [{ d: own }] : own!.parts
        for (const p of parts) expect(p.d).toMatch(/^M[\d\s.,MmLlHhVvCcSsQqAaZz-]+$/)
      }
  })

  it('an undressed theme keeps the set as it is: one path, a square line 2.5 wide', () => {
    document.documentElement.dataset.theme = 'light'
    show(<Icon name="star" />)
    expect(svg().getAttribute('stroke-width')).toBe('2.5')
    expect(svg().getAttribute('stroke-linecap')).toBe('square')
    expect(svg().querySelectorAll('path:not(.ic-halo)')).toHaveLength(1)
    expect(svg().querySelector('path:not(.ic-halo)')!.getAttribute('d')).toBe('M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9')
  })

  it('a dressed theme draws its line and its own signs, and follows a change of theme', () => {
    document.documentElement.dataset.theme = 'newsprint'
    show(<Icon name="star" />)
    // The printer's asterisk: six filled teardrops, turned around the centre.
    expect(svg().getAttribute('fill')).toBe('currentColor')
    expect(svg().querySelectorAll('path:not(.ic-halo)')).toHaveLength(6)
    act(() => { document.documentElement.dataset.theme = 'atlas' })
    return new Promise<void>((done) => setTimeout(() => {
      expect(svg().getAttribute('stroke-width')).toBe('1.75')
      expect(svg().getAttribute('stroke-linecap')).toBe('round')
      expect(svg().getAttribute('fill')).toBe('none')
      done()
    }, 0))
  })

  it('a turned sign keeps its direction in a dressed theme', () => {
    document.documentElement.dataset.theme = 'crt'
    show(<Icon name="chevron" dir="left" />)
    expect(svg().getAttribute('shape-rendering')).toBe('crispEdges')
    expect(svg().querySelector('path')!.getAttribute('transform')).toBe('rotate(270 12 12)')
  })
})
