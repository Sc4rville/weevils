// The mockup bank: which device or support a media of « For you » is shown in (shared/mockup.ts).
import { describe, expect, it } from 'vitest'
import { isMockup, pickMockup, screenRatio } from './mockup.ts'

const img = (name: string, w?: number, h?: number, mockup?: unknown) => ({ type: 'image' as const, name, w, h, mockup })
const vid = (name: string, w?: number, h?: number) => ({ type: 'video' as const, name, w, h })

describe('pickMockup', () => {
  it('a phone capture, a long scrolling one and a phone clip go in the phone', () => {
    expect(pickMockup(img('lab.png', 1170, 2532))).toBe('phone')
    expect(pickMockup(img('thread-long.png', 390, 2400))).toBe('phone')
    expect(pickMockup(vid('onboarding.mp4', 780, 1688))).toBe('phone')
  })

  it('a wide capture of a screen goes in a window, a wide render on a print, a wide clip on a screen', () => {
    expect(pickMockup(img('dashboard-desktop.png', 1440, 900))).toBe('browser')
    expect(pickMockup(img('screenshot-2026.png', 1920, 1080))).toBe('browser')
    expect(pickMockup(img('hero-render.png', 1920, 1080))).toBe('print')
    expect(pickMockup(vid('trailer.mp4', 1920, 1080))).toBe('cinema')
    expect(pickMockup(vid('browser-run.webm', 1280, 720))).toBe('browser')
  })

  it('4:3 named like a screen is a tablet; a square still is a print', () => {
    expect(pickMockup(img('settings-screen.png', 1536, 2048))).toBe('tablet')
    expect(pickMockup(img('app-ipad.png', 2048, 1536))).toBe('tablet')
    expect(pickMockup(img('cover.jpg', 1200, 1200))).toBe('print')
  })

  it('a diagram is a board, a before/after a calm pair, whatever its shape', () => {
    expect(pickMockup(img('flow.diagram.png', 900, 1600))).toBe('board')
    expect(pickMockup(img('feed.compare.png', 1600, 1100))).toBe('pair')
    expect(pickMockup(vid('nav.compare.mp4', 1080, 1920))).toBe('pair')
    expect(screenRatio('pair', 1988 / 1256)).toBeCloseTo(1988 / 1256)
  })

  it('a cover weevils drew is shown flat, as a print of the post: by what it is, or by its file name; never a file merely called cover', () => {
    expect(pickMockup({ ...img('s-1.abc.png', 1200, 900), made: 'cover' })).toBe('cover')
    expect(pickMockup(img('s-1.abc.cover.png', 1200, 900))).toBe('cover')
    expect(pickMockup(img('s-1.abc.i.cover.dark.png', 1200, 900))).toBe('cover')
    expect(pickMockup(img('cover.png', 1200, 900))).toBe('print')
    // The two other pictures weevils makes keep the mockup their shape calls for: a page is a phone, a diagram a board.
    expect(pickMockup({ ...img('s-1.abc.page.png', 780, 1688), made: 'page' })).toBe('phone')
    expect(pickMockup({ ...img('s-1.abc.diagram.png', 1125, 1500), made: 'diagram' })).toBe('board')
    expect(isMockup('cover')).toBe(true)
    // Drawn 4:3; unknown size yet, the same shape (nothing jumps when the bytes arrive).
    expect(screenRatio('cover', 900 / 1200)).toBe(0.75)
    expect(screenRatio('cover', 0)).toBe(0.75)
    expect(screenRatio('cover', 3)).toBe(1)
  })

  it('size unknown yet: a still is a print, a clip a screen; a forced mockup always wins', () => {
    expect(pickMockup(img('picture.png'))).toBe('print')
    expect(pickMockup(vid('clip.mp4'))).toBe('cinema')
    expect(pickMockup(img('lab.png', 1170, 2532, 'browser'))).toBe('browser')
    expect(pickMockup(img('lab.png', 1170, 2532, 'hologram'))).toBe('phone')
    expect(isMockup('board')).toBe(true)
    expect(isMockup('hologram')).toBe(false)
  })
})

describe('screenRatio', () => {
  it('keeps the media whole when the device allows, shows the top of a longer capture, never cuts a diagram', () => {
    expect(screenRatio('phone', 844 / 390)).toBeCloseTo(844 / 390)
    expect(screenRatio('phone', 2400 / 390)).toBe(2.17)
    expect(screenRatio('board', 1600 / 900)).toBeCloseTo(1600 / 900)
    expect(screenRatio('cinema', 0)).toBe(0.5625)
  })
})
