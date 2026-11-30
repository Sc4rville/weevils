import { describe, expect, it } from 'vitest'
import { roomFor, talkWidth, tile } from './tiles.ts'

describe('side talk tiles', () => {
  it('leave the thread half the screen beside one talk, 40 % beside more, between its reading width and a bit more', () => {
    expect(talkWidth(1440, 0)).toBe(0)
    expect(talkWidth(1440, 1)).toBe(720)
    expect(talkWidth(1440, 2)).toBe(864)
    expect(talkWidth(800, 2)).toBe(300)
    expect(talkWidth(2560, 1)).toBe(1740)
  })
  it('split the last tile across its longer side, as a tiling window manager does', () => {
    const r = { x: 720, y: 0, w: 720, h: 900 }
    expect(tile(1, r)).toEqual([{ ...r, from: 'right' }])
    expect(tile(2, r)).toEqual([{ x: 720, y: 0, w: 720, h: 450, from: 'right' }, { x: 720, y: 450, w: 720, h: 450, from: 'bottom' }])
    const three = tile(3, r)
    expect(three.slice(1)).toEqual([{ x: 720, y: 450, w: 360, h: 450, from: 'bottom' }, { x: 1080, y: 450, w: 360, h: 450, from: 'right' }])
    // the tiles cover the room exactly
    expect(three.reduce((a, t) => a + t.w * t.h, 0)).toBe(720 * 900)
  })
  it('hold as many talks as stay roomy: one on a phone, three on a laptop, two on a smaller one, one on a narrow window', () => {
    expect(roomFor(390, 844, false)).toBe(1)
    expect(roomFor(1440, 900, true)).toBe(3)
    expect(roomFor(1280, 800, true)).toBe(2)
    expect(roomFor(1024, 768, true)).toBe(2)
    expect(roomFor(860, 700, true)).toBe(1)
  })
})
