import { afterEach, describe, expect, it, vi } from 'vitest'
import { resetWhenDrawn, whenDrawn } from './on-screen'

describe('a refresh asked while the window is not drawn', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    resetWhenDrawn()
  })

  it('waits for the next frame, and runs once however often it was asked', () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
    const load = vi.fn()
    for (let i = 0; i < 500; i++) whenDrawn(load)
    expect(load).not.toHaveBeenCalled()
    expect(frames).toHaveLength(1)
    frames[0](0)
    expect(load).toHaveBeenCalledTimes(1)
    whenDrawn(load)
    expect(frames).toHaveLength(2)
  })

  it('runs every different job at that frame, even when one of them fails', () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
    vi.stubGlobal('queueMicrotask', () => undefined)
    const a = vi.fn(() => { throw new Error('a') })
    const b = vi.fn()
    whenDrawn(a)
    whenDrawn(b)
    frames[0](0)
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)
  })

  it('runs at once where there are no frames at all', () => {
    vi.stubGlobal('requestAnimationFrame', undefined)
    const load = vi.fn()
    whenDrawn(load)
    expect(load).toHaveBeenCalledTimes(1)
  })
})
