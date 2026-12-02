// The layout of a weevils compare picture, as For you reads it back from its size (shared/compare-layout.ts).
import { describe, expect, it } from 'vitest'
import { COMPARE, compareFrames, pictureWidth } from './compare-layout.ts'

const px = (css: number) => css * COMPARE.scale

describe('compareFrames', () => {
  it('finds the two frames of a side-by-side picture, in fractions of it', () => {
    // Two 390 × 422 crops: 300 × 325 frames, the picture 694 × (34 + 40 + 325 + 42) CSS px.
    const r = compareFrames(px(pictureWidth('side')), px(441))!
    expect(r.layout).toBe('side')
    const [a, b] = r.frames.map((f) => ({ x: f.x * 694, y: f.y * 441, w: f.w * 694, h: f.h * 441 }))
    expect(a).toEqual({ x: 34, y: 74, w: 300, h: 325 })
    expect(b.x).toBeCloseTo(360)
    expect(b.y).toBeCloseTo(74)
  })
  it('finds them stacked', () => {
    // Two 560 × 207 frames: 34 + 40 + 207 + 34 + 40 + 207 + 42 = 604.
    const r = compareFrames(px(pictureWidth('stack')), px(604))!
    expect(r.layout).toBe('stack')
    expect(r.frames[1].y * 604).toBeCloseTo(74 + 207 + 34 + 40)
    expect(r.frames[1].h * 604).toBeCloseTo(207)
  })
  it('leaves any other picture whole: another width, frames of two sizes (one pixel wider), a height that does not split', () => {
    expect(compareFrames(1170, 2532)).toBeNull()
    expect(compareFrames(px(pictureWidth('side') + 1), px(441))).toBeNull()
    expect(compareFrames(px(pictureWidth('stack')), px(605))).toBeNull()
    expect(compareFrames(0, 0)).toBeNull()
  })
})
