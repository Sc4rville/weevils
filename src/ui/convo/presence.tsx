// The presence line (docs/conversation-life.md): the sign that someone is at work, the same in weevboss's thread, a
// session's and a side talk's. Everything on it comes from real state handed in by the caller: who works, what they do
// now in plain words (a tool step's sentence, a side talk's « doing »), whether your message waits behind this turn,
// since when. Nothing here invents activity.
// - The words roll: the old ones leave upwards, the new ones come from below, in a slot one line high whose width
//   never animates. A phrase stays long enough to be read; a burst of changes shows the first, then the latest.
// - The mark breathes (weevboss's logo, calmer than a dance; anyone else's green star) and rests while the reply is
//   being written: then the words arriving are the sign of life.
// - A long turn that ends while you look gets one quiet moment, « done in 2 min » (useTurnEnd, Done); a quick reply
//   gets nothing.
// Reduced motion: nothing moves, the words swap with a short fade. A hidden tab: every loop stops.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Icon } from '../icons'
import { Weevil } from '../weevil'
import { useT } from '../../i18n'
import M from '../../i18n/bits'
import PM from '../../i18n/presence'
import './life.css'
import './presence.css'

/** The curve of everything that arrives (life.css --life-out), for Motion. */
export const LIFE_OUT = [0.23, 1, 0.32, 1] as const

/** A phrase stays on screen at least this long, so it can be read. */
export const MIN_MS = 700
/** How long the words that leave take to go (presence.css .roll-out). */
export const OUT_MS = 120
/** Under this, a turn is not worth timing on screen: no elapsed time on the line. */
export const TIME_AFTER_MS = 10_000
/** A turn shorter than this ends with nothing: a quick reply is its own sign. */
export const LONG_TURN_MS = 20_000
/** How long the completion moment stays (presence.css .presence.done). */
export const DONE_MS = 1600

const isHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
const onVisibility = (f: () => void) => {
  document.addEventListener('visibilitychange', f)
  return () => document.removeEventListener('visibilitychange', f)
}
/** The tab is out of sight: loops stop (nobody watches them, the phone's battery does). */
export const usePageHidden = (): boolean => useSyncExternalStore(onVisibility, isHidden, () => false)

type Said = typeof PM.en
/** A short calm duration: « 40 s », « 3 min », « 1 h 05 ». `step`: seconds round down to it (10: the elapsed time on a
 *  live line moves every ten seconds, not every second). */
export function spanOf(ms: number, t: Said, step = 1): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return t.seconds(Math.floor(s / step) * step)
  const m = Math.floor(s / 60)
  if (m < 60) return t.minutes(m)
  return t.hours(Math.floor(m / 60), String(m % 60).padStart(2, '0'))
}

export type Rolled = { /** On screen now. */ now: string; /** Leaving, for OUT_MS. */ was: string | null; /** How many swaps so far (0: nothing has rolled yet). */ turn: number }

/**
 * Rolling words: `text` as it should read, the words actually shown. A change shows at once if the phrase on screen has
 * been read long enough (MIN_MS), else when it has; whatever came meanwhile, only the latest is shown.
 */
export function useRolling(text: string, min = MIN_MS): Rolled {
  const [r, setR] = useState<Rolled>({ now: text, was: null, turn: 0 })
  const shownAt = useRef(Date.now())
  const latest = useRef(text)
  latest.current = text
  useEffect(() => {
    if (text === r.now) return
    const swap = () => {
      shownAt.current = Date.now()
      setR((p) => (p.now === latest.current ? p : { now: latest.current, was: p.now, turn: p.turn + 1 }))
    }
    // Nothing on screen yet: nothing to finish reading.
    const wait = r.now ? shownAt.current + min - Date.now() : 0
    if (wait <= 0) return swap()
    const id = setTimeout(swap, wait)
    return () => clearTimeout(id)
  }, [text, r.now, min])
  // The words that left are gone once their way out is played.
  useEffect(() => {
    if (r.was === null) return
    const turn = r.turn
    const id = setTimeout(() => setR((p) => (p.turn === turn ? { ...p, was: null } : p)), OUT_MS)
    return () => clearTimeout(id)
  }, [r.turn, r.was])
  return r
}

/** One line of words that roll when they change (useRolling). `quiet`: hidden from screen readers (the line it sits
 *  in says its state once, in its own label). */
export function Rolling({ text, quiet = false }: { text: string; quiet?: boolean }) {
  const r = useRolling(text)
  const blank = !r.now && r.was === null
  return (
    <span className={blank ? 'roll blank' : 'roll'} aria-hidden={quiet || undefined}>
      {r.was !== null && <span key={`out${r.turn}`} className="roll-out" aria-hidden>{r.was}</span>}
      <span key={r.turn} className={r.turn ? 'roll-now roll-in' : 'roll-now'}>{r.now}</span>
    </span>
  )
}

/** The elapsed time of a turn, once it is worth saying (TIME_AFTER_MS), in steps of ten seconds; still when hidden. */
function useElapsed(since: number | null | undefined, hidden: boolean): string {
  const t = useT(PM)
  const say = () => (since && Date.now() - since >= TIME_AFTER_MS ? spanOf(Date.now() - since, t, 10) : '')
  const [said, setSaid] = useState(say)
  useEffect(() => {
    setSaid(say())
    if (!since || hidden) return
    const id = setInterval(() => setSaid(say()), 1000)
    return () => clearInterval(id)
  }, [since, hidden, t]) // eslint-disable-line react-hooks/exhaustive-deps
  return said
}

/** The three dots: they breathe by opacity only; a static « … » under reduced motion or in a hidden tab. */
export const Dots = () => (
  <span className="dots" aria-hidden>
    <i />
    <i />
    <i />
  </span>
)

export type PresenceProps = {
  author: string
  /** What it does right now, in plain words, from real state. None: the author's default (weevboss: none). */
  words?: string
  /** Pending recorded search evidence, already redacted by the server. */
  search?: import('../../../shared/api.ts').SearchActivity
  /** weevboss's latest recorded action in its turn (server/boss-doing.ts): said when it is newer than the search. */
  doing?: import('../../../shared/api.ts').BossDoing
  /** The reply is being written: the mark rests, the words arriving are the sign of life. */
  writing?: boolean
  /** Your message waits behind the turn under way (Snapshot.mainQueued, Session.queued). */
  queued?: boolean
  /** When the turn began (the elapsed time shows after TIME_AFTER_MS). */
  since?: number | null
  /** The sign of life in place of the green star (AutoMark for an automation). weevboss always wears its logo. */
  mark?: ReactNode
}

/** Someone at work: a mark, what they do in words, a quiet elapsed time, the dots. Read out once by screen readers
 *  (its label says who works and whether your message waits), never at every change of words. */
export function Presence({ author, words, writing = false, queued = false, since, mark, search, doing }: PresenceProps) {
  const t = useT(M)
  const p = useT(PM)
  const boss = author === 'weevboss'
  const hidden = usePageHidden()
  const time = useElapsed(since, hidden)
  // The newest of what it searched and what it did, one line at a time (both from recorded tool events).
  const acted = doing && (!search || doing.at > search.at) ? doing : undefined
  const query = acted ? undefined : search?.queries.join(' · ')
  const activity = acted ? p.doing(acted) : query ? p.searching(query) : undefined
  const said = activity || (queued ? p.queued : words?.trim() || (boss ? '' : t.working(author)))
  const sign = boss ? <Weevil miniature walking={!writing} className="working-logo" /> : mark ?? <span className="spin fluo"><Icon name="star" /></span>
  const cls = ['who', 'presence', boss && 'boss-working', query && 'presence-search', writing && 'writing', hidden && 'presence-away'].filter(Boolean).join(' ')
  // Read out: who works and, when they say it, what they do (the caller's own words, not each frame of the roll).
  return (
    <span className={cls} title={activity} role="status" aria-label={p.label(activity || words?.trim() || t.working(author), queued)}>
      <span className="presence-mark" aria-hidden>{sign}</span>
      <Rolling key={acted ? `do:${acted.at}` : query ? `${search?.callId}:${query}` : 'activity'} text={said} quiet />
      {time && <span className="presence-time" aria-hidden>{said ? `· ${time}` : time}</span>}
      <Dots />
    </span>
  )
}

/**
 * The end of a turn worth marking: `done` for DONE_MS right after a turn of LONG_TURN_MS or more ends while the page is
 * in view (a quick reply, or one that ended out of sight, gets nothing). `since`: when the turn began, if known; else
 * from when this saw it working.
 */
export function useTurnEnd(working: boolean, since?: number | null): { done: boolean; tookMs: number } {
  const was = useRef(working)
  const began = useRef<number | null>(null)
  const [took, setTook] = useState<number | null>(null)
  useEffect(() => {
    if (working) {
      began.current = since ?? began.current ?? Date.now()
      if (!was.current) setTook(null)
      was.current = true
      return
    }
    if (!was.current) return
    was.current = false
    const start = began.current
    began.current = null
    if (start === null) return
    const ms = Date.now() - start
    if (ms >= LONG_TURN_MS && !isHidden()) setTook(ms)
  }, [working, since])
  useEffect(() => {
    if (took === null) return
    const id = setTimeout(() => setTook(null), DONE_MS)
    return () => clearTimeout(id)
  }, [took])
  return { done: took !== null, tookMs: took ?? 0 }
}

/** The completion moment, in the presence line's place: the star gives way to a small check, « done in 2 min », then
 *  the line goes (the caller unmounts it once useTurnEnd says so). */
export function Done({ tookMs }: { tookMs: number }) {
  const p = useT(PM)
  const said = p.doneIn(spanOf(tookMs, p))
  return (
    <span className="who presence done" role="status" aria-label={said}>
      <span className="presence-mark" aria-hidden><Icon name="check" /></span>
      <span className="roll" aria-hidden><span className="roll-now roll-in">{said}</span></span>
    </span>
  )
}
