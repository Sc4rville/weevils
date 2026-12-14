// A reply as it is written, for every conversation (docs/conversation-life.md, « words »): weevboss's thread, a
// session's, a side talk's. One reveal for all of them:
// - what arrived is a target, the shown part walks to it at a steady pace (./pace.ts), between words and never inside
//   what only reads whole (./cut.ts);
// - each new word fades in alone (a span per word, in the paragraph being written only), and the spans go once the
//   reply is whole: a finished message is plain text again;
// - a reply that takes the place of the words it was drafted with carries on from where they were (the ledger below):
//   nothing is shown twice, nothing blinks.
// Reduced motion, a hidden tab: the words are all there at once.
import { createContext, memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { caughtUp, startPace, stepPace, type Pace } from './pace'
import { shownText, shownUpTo } from './cut'
import './life.css'

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
/** At most this often does the growing reply reach React: the pace is per frame, the paint about thirty a second. */
const COMMIT_MS = 32

/**
 * How many characters of `text` are shown now. `from`: how many already were when this reply took over (0: a new
 * one). `plain`: no pace at all, the text is there (a message that was already on screen). Ticks on animation frames
 * only while something is left to show.
 */
export function useReveal(text: string, from = 0, plain = false): number {
  const still = plain || reduced()
  const pace = useRef<Pace | null>(null)
  if (!pace.current) pace.current = startPace(typeof performance !== 'undefined' ? performance.now() : 0, Math.min(from, text.length))
  const [shown, setShown] = useState(() => (still || hidden() ? text.length : Math.floor(pace.current!.shown)))
  const length = useRef(text.length)
  length.current = text.length
  /** The loop is at rest (everything shown): its clock is old, the next arrival starts from now. */
  const resting = useRef(true)
  useEffect(() => {
    if (still) return
    // Nobody watches a hidden tab (and it gets no frame): what arrived there is simply shown, and it has caught up
    // when it comes back.
    const catchUp = () => {
      pace.current = { ...pace.current!, shown: length.current, at: performance.now() }
      resting.current = true
      setShown(length.current)
    }
    if (hidden()) { catchUp(); document.addEventListener('visibilitychange', catchUp); return () => document.removeEventListener('visibilitychange', catchUp) }
    let raf = 0
    let last = 0
    if (resting.current) pace.current = { ...pace.current!, at: performance.now() }
    resting.current = false
    const tick = (now: number) => {
      pace.current = stepPace(pace.current!, length.current, now)
      const n = Math.floor(pace.current.shown)
      const over = caughtUp(pace.current, length.current)
      if (now - last >= COMMIT_MS || over) {
        last = now
        setShown((cur) => (cur === n ? cur : n))
      }
      if (over) { raf = 0; resting.current = true } else raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    const away = () => { if (hidden()) { cancelAnimationFrame(raf); catchUp() } }
    document.addEventListener('visibilitychange', away)
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', away) }
    // Restarted when more arrives: the loop stops by itself once everything is shown.
  }, [text.length, still])
  return still ? text.length : Math.min(shown, text.length)
}

// ---------------------------------------------------------------------------
// Words: only inside a reply being written.

type Live = { /** What mounts now was just revealed (false: it was already on screen before this reply took over). */ fresh: () => boolean }
const LiveCtx = createContext<Live | null>(null)

/** Decided once, when the element first shows: it arrives now, in a reply being written (it fades in), or not. */
export function useFresh(): boolean {
  const live = useContext(LiveCtx)
  const [fresh] = useState(() => !!live?.fresh())
  return fresh
}

/** The plain words of a reply (bits.tsx Rich). In a finished message: the string itself. In one being written: a span
 *  per word, so the ones that just came fade in and the others never move. */
export const Words = memo(function Words({ s }: { s: string }) {
  const live = useContext(LiveCtx)
  if (!live) return s
  return <LiveWords s={s} live={live} />
})

function LiveWords({ s, live }: { s: string; live: Live }) {
  const parts = useMemo(() => s.match(/\s*\S+\s*/g) ?? [s], [s])
  // The words that were there when this run of text first showed are not new.
  const [born] = useState(() => (live.fresh() ? 0 : parts.length))
  return parts.map((w, i) => <span key={i} className={i >= born ? 'lw lw-new' : 'lw'}>{w}</span>)
}

/** A block that only reads whole (code, a table, a diagram, a fold): it comes in one piece, with one fade. */
export function LiveBlock({ className, children }: { className?: string; children: ReactNode }) {
  const fresh = useFresh()
  return <div className={`${className ?? ''}${fresh ? ' life-in' : ''}`.trim() || undefined}>{children}</div>
}

// ---------------------------------------------------------------------------
// The ledger: where the reveal of a conversation's reply is, so the message that replaces its draft carries on.

type Note = { text: string; shown: number; at: number }
const ledger = new Map<string, Note>()
const KEEP_MS = 8000
/** Compared without what the server strips from a draft (setup chips) or adds around words (spaces). */
const flat = (s: string) => s.replace(/\[\[[a-z:-]+\]\]/gi, '').replace(/\s+/g, ' ').trim()

function note(conv: string, text: string, shown: number) {
  ledger.set(conv, { text, shown, at: Date.now() })
}

/** A message arriving in `conv`: how many of its characters are already on screen (it continues what was being
 *  written), or null when it is not the reply that was being revealed. */
export function carried(conv: string | undefined, text: string): number | null {
  const n = conv ? ledger.get(conv) : undefined
  if (!n || Date.now() - n.at > KEEP_MS) return null
  const a = flat(n.text), b = flat(text)
  const head = Math.min(a.length, b.length, 80)
  if (head < 1 || a.slice(0, head) !== b.slice(0, head)) return null
  // The same place in this text: as many shown characters, plus what the draft never had (chips) before them.
  const seen = flat(n.text.slice(0, n.shown)).length
  let i = 0
  for (let k = 0; i < text.length && k < seen; ) {
    const chip = /^\[\[[a-z:-]+\]\]/i.exec(text.slice(i))
    if (chip) { i += chip[0].length; continue }
    if (/\s/.test(text[i]) && (i === 0 || /\s/.test(text[i - 1]))) { i++; continue }
    i++
    k++
  }
  return i
}

/** A message that showed up while the screen was open, and was written just now: its words come in (a session's reply
 *  lands whole: paced honestly, see ./pace.ts wholeMs). One loaded with the page, or read again later, is just there. */
const RECENT_MS = 20_000
export const justWritten = (at: number) => Date.now() - at < RECENT_MS

// ---------------------------------------------------------------------------

/** How long the spans of a finished reveal stay: the last words' fade plays to its end, then the text is plain. */
const SETTLE_MS = 240

/**
 * A reply's text, drawn by `children` (bits.tsx Prose), which is given the part to show. `text`: what is there so far.
 * `whole`: nothing more will come (a finished message; false for a draft). `conv`: the conversation (the ledger's
 * key). `from`: characters already shown (carried). `plain`: no reveal at all, the text as it is (history). The same
 * element whatever its state: a reveal that ends, or a text that grows again, never rebuilds what it drew.
 */
export function LiveText({ text, whole, conv, from = 0, plain = false, children }: {
  text: string
  whole: boolean
  conv?: string
  from?: number
  plain?: boolean
  children: (shown: string, live: boolean) => ReactNode
}) {
  const shown = useReveal(text, from, plain)
  const reached = plain || (whole && shown >= text.length)
  // Where the shown part really ends: the pace may be past what only shows whole (a table still being written).
  const upTo = useMemo(() => (reached ? text.length : shownUpTo(text, shown, whole)), [text, shown, whole, reached])
  const part = useMemo(() => (reached ? text : shownText(text, shown, whole)), [text, shown, whole, reached])
  // The spans stay until the last words' fade has played; then the reply is plain text again.
  const [settled, setSettled] = useState(reached)
  useEffect(() => {
    if (!reached) return setSettled(false)
    if (plain) return setSettled(true)
    const id = setTimeout(() => setSettled(true), SETTLE_MS)
    return () => clearTimeout(id)
  }, [reached, plain])
  // What mounts in the first paint of a carried reply was already on screen.
  const started = useRef(from === 0)
  useEffect(() => { started.current = true }, [])
  const live = useMemo<Live>(() => ({ fresh: () => started.current }), [])
  useLayoutEffect(() => { if (conv && !plain) note(conv, text, upTo) }, [conv, text, upTo, plain])
  return <LiveCtx.Provider value={plain || (reached && settled) ? null : live}>{children(part, !reached)}</LiveCtx.Provider>
}
