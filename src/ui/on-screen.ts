// What the live stream asks for (a new snapshot) waits until the screen draws again. A window nobody sees gets no
// frames: a background tab, a minimised window, or a window on another workspace (on Wayland the browser still calls
// that window « visible », it only stops drawing it). The page kept fetching and rendering there, and every message
// leaving the screen waited for an exit animation that only runs on a frame: all of them stayed on the page. A
// next window left like that for a day on a busy weevils reached several GB (Brave on the author's PC, 2026-12-14).
// Now such a window does nothing: the refresh runs once, at its first frame back, with the newest snapshot.

let waiting: Set<() => void> | null = null

/** Runs `job` at the next frame the browser draws (at once where there are no frames: a test, a server). Asked again
 *  before that frame, it still runs once. */
export function whenDrawn(job: () => void): void {
  const raf = globalThis.requestAnimationFrame
  if (typeof raf !== 'function') return job()
  if (waiting) return void waiting.add(job)
  waiting = new Set([job])
  raf(() => {
    const jobs = waiting
    waiting = null
    jobs?.forEach((j) => {
      try {
        j()
      } catch (e) {
        queueMicrotask(() => { throw e })
      }
    })
  })
}

/** Tests: forgets a frame that never came. */
export function resetWhenDrawn(): void {
  waiting = null
}
