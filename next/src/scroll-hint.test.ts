import { describe, expect, it } from 'vitest'
import { thumb } from './scroll-hint.ts'

describe('scroll hint thumb', () => {
  it('nothing when it all fits', () => expect(thumb(500, 500, 0, 492)).toBeNull())
  it('sized by the share in view, never under 28', () => {
    expect(thumb(500, 1000, 0, 500)).toEqual({ size: 250, at: 0 })
    expect(thumb(500, 100000, 0, 500)!.size).toBe(28)
  })
  it('runs from top to bottom with the scroll', () => {
    expect(thumb(500, 1000, 500, 500)).toEqual({ size: 250, at: 250 })
    expect(thumb(500, 1000, 250, 500)!.at).toBe(125)
  })
})
