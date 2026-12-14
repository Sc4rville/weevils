// How much of a text that is still arriving is shown now (docs/conversation-life.md, « words »).
// The words reach the screen in bursts: a whole snapshot's worth at a time for weevboss, a whole message at a time for
// a session. Shown as they land, they are « blocks that arrive ». Here the arrival and the reveal are two things: what
// arrived is a target, and the shown part walks towards it at a steady pace, fast enough never to trail far behind.
// Pure: time in, a length out. No timer, no DOM (the hook that ticks it is ./live.tsx).

/** The slowest the words ever come, in characters a second: the last ones of a turn never crawl. */
export const MIN_CPS = 90
/** A burst is shown within this long, however big: the screen never trails a finished answer further than this. */
export const MAX_LAG_MS = 1400
/** …and never faster than this, however small: three words do not blink in. */
export const MIN_LAG_MS = 240
/** A whole message that arrives at once (a session's): how long its reveal takes, by its length. */
export const wholeMs = (chars: number) => Math.min(MAX_LAG_MS, Math.max(MIN_LAG_MS, 260 + chars * 0.75))

export type Pace = {
  /** Characters shown, as a real number: a frame may add a fraction. */
  shown: number
  /** Characters a second, set when words arrive and kept until they are all shown (a steady line, never a decay). */
  cps: number
  /** The length of the text when it last grew, and when. */
  len: number
  grewAt: number
  /** The usual time between two arrivals, smoothed: a stream is revealed over about that long, so the words run
   *  without stopping between two bursts. 0 until two arrivals were seen. */
  gap: number
  /** The clock at the last step. */
  at: number
}

export const startPace = (now: number, shown = 0): Pace => ({ shown, cps: MIN_CPS, len: shown, grewAt: now, gap: 0, at: now })

/** One step: `length` is how long the text is now, `now` the clock. Returns the same object when nothing moved. */
export function stepPace(p: Pace, length: number, now: number): Pace {
  let { shown, cps, len, grewAt, gap } = p
  // The text was replaced by a shorter one (a draft rewritten): what is shown can only be what exists.
  if (length < shown) shown = length
  if (length !== len) {
    if (length > len) {
      const since = now - grewAt
      // A second arrival tells the rhythm; a long silence (a tool ran between two sentences) is not a rhythm.
      if (len > 0 && since > 0 && since < 4000) gap = gap ? gap * 0.6 + since * 0.4 : since
      const backlog = length - shown
      // A stream: shown over a little more than the time to the next burst. A lone arrival: by its length.
      const over = gap ? Math.min(MAX_LAG_MS, Math.max(MIN_LAG_MS, gap * 1.15)) : wholeMs(backlog)
      cps = Math.max(MIN_CPS, (backlog / over) * 1000)
    }
    len = length
    grewAt = now
  }
  const dt = Math.max(0, Math.min(now - p.at, 250)) // a tab that slept does not burst on its return
  const next = Math.min(length, shown + (cps * dt) / 1000)
  if (next === p.shown && cps === p.cps && len === p.len && gap === p.gap && now === p.at) return p
  return { shown: next, cps, len, grewAt, gap, at: now }
}

/** Everything that arrived is shown. */
export const caughtUp = (p: Pace, length: number) => p.shown >= length
