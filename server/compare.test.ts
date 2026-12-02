// weevils compare (server/compare.mjs) and the before/after check in `weevils show` (server/weevils-cli).
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JS, no types
import { checkCrop, comparePage, frameBoxes, labelsFor, layoutFor, parseCrop } from './compare.mjs'

const cli = path.join(import.meta.dirname, 'weevils-cli')
const show = (file: string, caption: string) => spawnSync('bash', [cli, 'show', file, caption], { encoding: 'utf8', env: { ...process.env, WEEVILS_PORT: '1', WEEVILS_LANG: 'en' } })

describe('weevils compare', () => {
  it('reads a crop and picks the layout from its shape', () => {
    expect(parseCrop('10,20,300,400')).toEqual({ x: 10, y: 20, w: 300, h: 400 })
    expect(() => parseCrop('1,2,3')).toThrow(/bad crop/)
    expect(() => checkCrop({ x: 0, y: 700, w: 780, h: 400 }, { w: 390, h: 844 }, 'before')).toThrow(/390×844/)
    expect(layoutFor({ w: 390, h: 844 }, { w: 390, h: 844 })).toBe('side')
    expect(layoutFor({ w: 780, h: 700 }, { w: 780, h: 700 })).toBe('side') // square-ish: still side by side
    expect(layoutFor({ w: 1170, h: 600 }, { w: 1170, h: 600 })).toBe('stack') // a desktop shot
    expect(layoutFor({ w: 780, h: 288 }, { w: 780, h: 288 })).toBe('stack') // a thin strip
    expect(layoutFor({ w: 1170, h: 600 }, { w: 1170, h: 600 }, 'side')).toBe('side')
  })
  it('draws two fine mockups under plain Before / After, each showing only its crop, at one scale', () => {
    const frames = frameBoxes([
      { kind: 'before', src: 'a.png', w: 1000, h: 2000, crop: { x: 100, y: 200, w: 500, h: 250 } },
      { kind: 'after', src: 'b.png', w: 1000, h: 2000, crop: { x: 100, y: 200, w: 500, h: 250 } },
    ], 'stack')
    const html = comparePage(frames, 'stack')
    expect(html.indexOf('>Before<')).toBeLessThan(html.indexOf('>After<'))
    expect(html).toContain('width:1120px;left:-112px;top:-224px') // zoomed ×1.12 to the 560 px column, offset by the crop
    expect(html).toContain('height:280px')
    expect(html).toContain('border-radius:12px')
    expect(html).not.toMatch(/border:\s*\d+px solid|BEFORE|AFTER|#1fd60a/) // no thick edge, no tag box, no green
    // Two crops of different widths keep one scale: the smaller one is drawn smaller, not stretched.
    const mixed = frameBoxes([
      { kind: 'before', src: 'a.png', w: 800, h: 1600, crop: { x: 0, y: 0, w: 400, h: 800 } },
      { kind: 'after', src: 'b.png', w: 800, h: 1600, crop: { x: 0, y: 0, w: 600, h: 1200 } },
    ], 'side')
    expect(mixed.map((f: { bw: number }) => f.bw)).toEqual([200, 300])
    // …and the picture says so with one more pixel on the right, so For you shows it whole (shared/compare-layout.ts).
    expect(comparePage(mixed, 'side')).toContain('padding:34px 35px 42px 34px')
    expect(html).toContain('padding:34px 34px 42px 34px')
  })
  it('writes the labels in the app language', () => {
    expect(labelsFor('fr')).toEqual({ before: 'Avant', after: 'Après' })
    expect(labelsFor('en')).toEqual({ before: 'Before', after: 'After' })
    expect(labelsFor(undefined)).toEqual({ before: 'Before', after: 'After' })
    const frames = frameBoxes([
      { kind: 'before', src: 'a.png', w: 390, h: 844, crop: { x: 0, y: 0, w: 390, h: 844 } },
      { kind: 'after', src: 'b.png', w: 390, h: 844, crop: { x: 0, y: 0, w: 390, h: 844 } },
    ], 'side')
    expect(comparePage(frames, 'side', { lang: 'fr' })).toMatch(/>Avant<[\s\S]*>Après</)
  })
})

describe('weevils show and a before/after', () => {
  it('refuses a raw before/after and points to weevils compare', () => {
    for (const [file, caption] of [['/tmp/x.png', 'Before and after the fix'], ['/tmp/before-after.png', 'the card'], ['/tmp/x.png', 'avant / après']]) {
      const r = show(file, caption)
      expect(r.status).toBe(1)
      expect(r.stderr).toMatch(/weevils compare/)
    }
  })
  it('lets a compare output and an ordinary picture through to the server', () => {
    expect(show('/tmp/x.compare.png', 'Before and after').stderr).not.toMatch(/weevils compare/)
    expect(show('/tmp/x.png', 'The new card').stderr).not.toMatch(/weevils compare/)
  })
})
