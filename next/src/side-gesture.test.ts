import { describe, expect, it } from 'vitest'
import { closes, intent, pulls } from './side-gesture.ts'

// The side bar on a phone reacts only to a deliberate swipe (side-gesture.ts, 2026-12-17).
describe('a touch on the side bar', () => {
  it('a mostly vertical move is a scroll, decided early, even slanted', () => {
    expect(intent(4, 14)).toBe('scroll')
    expect(intent(-30, 40)).toBe('scroll')
    expect(intent(-45, -60)).toBe('scroll')
  })
  it('nothing is decided under the swipe distance, whatever the angle', () => {
    expect(intent(-40, 2)).toBeNull()
    expect(intent(59, 0)).toBeNull()
  })
  it('a swipe needs the distance and a clear sideways angle', () => {
    expect(intent(-60, 10)).toBe('swipe')
    expect(intent(70, -20)).toBe('swipe')
    expect(intent(-70, 40)).toBeNull()
  })
  it('settles closed only far enough or on a real fling', () => {
    expect(closes(-60, -100, 335)).toBe(false)
    expect(closes(-140, -100, 335)).toBe(true)
    expect(closes(-50, -900, 335)).toBe(true)
    expect(closes(-20, -900, 335)).toBe(false)
  })
})

describe('a strip pulled down', () => {
  it('a slip on the way to the words under it is nothing; only a deliberate pull brings the conversation down', () => {
    expect(pulls(3, 14)).toBe(false)
    expect(pulls(-12, 20)).toBe(false)
    expect(pulls(20, 30)).toBe(false)
    expect(pulls(8, 40)).toBe(true)
  })
})
