// What every thread does when something happens in it (docs/conversation-life.md): a message arrives, your own leaves
// the box, a reply's words come in. Shared by weevboss's thread, a session's and a side talk's: bits.tsx Messages uses
// these, and so does any other place that draws a conversation.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { MotionGlobalConfig, motion } from 'motion/react'
import { LiveText, carried, justWritten } from './live'
import { useDraft } from './drafts'
import { shownText } from './cut'
import type { Message } from '../../../shared/api'
import { useT } from '../../i18n'
import PM from '../../i18n/presence'
import './life.css'

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
/** Nothing moves: reduced motion, or a test that asked for stillness. */
export const still = () => reduced() || MotionGlobalConfig.skipAnimations === true

const OUT = [0.23, 1, 0.32, 1] as const

/**
 * One item of a thread (a message, a line). New at the end while you watch: it is there at once, at its full height
 * (nothing is pushed by an animation), and settles from just under its place. `instant`: it was already there (the
 * thread opening, an older page, a reply taking the place of its own draft). When it goes it only fades: what leaves a
 * thread is above what you read, or replaced in the same paint (`cut`: gone at once, a stand-in its message replaces).
 */
export function Arrive({ children, instant = false, cut = false }: { children: ReactNode; instant?: boolean; cut?: boolean }) {
  return (
    <motion.div className="clip arrive" initial={instant ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: cut ? 0 : 0.12 } }} transition={{ duration: 0.24, ease: OUT }}>
      {children}
    </motion.div>
  )
}

// ---------------------------------------------------------------------------
// Your message leaves the box.

/** Where the last message was sent from: the box's field, as it stood when you sent. Read once by the bubble that
 *  shows it (a capture listener: before the box empties itself, in the same event). */
let sentFrom: { left: number; top: number; at: number } | null = null
if (typeof document !== 'undefined') {
  document.addEventListener('submit', (e) => {
    const form = e.target as HTMLElement | null
    const field = form?.matches?.('form.composer') ? form.querySelector<HTMLElement>('textarea, input:not([type=file])') : null
    if (!field) return
    const r = field.getBoundingClientRect()
    sentFrom = { left: r.left, top: r.top, at: performance.now() }
  }, true)
}

/** A bubble of yours that just showed: the move that brings it from the box (as CSS variables read by life.css
 *  .life-mine.flying), or null when it was not sent from here just now (another device, a reload, a queued send). */
export function flightFrom(el: HTMLElement): CSSProperties | null {
  const from = sentFrom
  if (!from || performance.now() - from.at > 1500 || still()) return null
  sentFrom = null
  const r = el.getBoundingClientRect()
  // Down to the box, whatever the distance (capped: a tall screen is not a runway); sideways only a hint of where the
  // words were, never a sweep across a wide screen.
  const y = Math.max(12, Math.min(from.top - r.top, 120))
  const x = Math.max(-36, Math.min(0, from.left - r.left))
  return { '--fly-x': `${x}px`, '--fly-y': `${y}px` } as CSSProperties
}

/** Where a message of yours is: on its way (the server does not have it yet), waiting behind the turn under way
 *  (received, not read by the agent yet), or in the thread. */
export type MineState = 'sending' | 'queued' | 'sent'

/** The classes and the flight of a bubble of yours. `sending`: its stand-in, the server does not have it yet.
 *  `queued`: it waits behind the turn under way (life.css draws it held back; it fills in when it is read).
 *  `flies`: it showed up just now, from the box (a stand-in always; a thread without stand-ins says so itself). */
export function useMine(ref: React.RefObject<HTMLElement | null>, mine: MineState | undefined, flies = mine === 'sending') {
  const [fly, setFly] = useState<CSSProperties | null>(null)
  const tried = useRef(false)
  useLayoutEffect(() => {
    if (tried.current || !flies || !ref.current) return
    tried.current = true
    setFly(flightFrom(ref.current))
  }, [flies, ref])
  if (!mine) return { className: '', style: undefined }
  return { className: ` life-mine${mine === 'sending' ? ' sending' : mine === 'queued' ? ' queued' : ''}${fly ? ' flying' : ''}`, style: fly ?? undefined }
}

/** Your message while it is on its way: the stand-in a thread shows until the server's copy is in it. */
export const isStandIn = (id: string) => id.startsWith('pending-')

/** A message the server has and the thread does not yet: it waits behind the turn under way (Message.queued), or is
 *  being read right now. Drawn at the thread's end, after what the agent is writing. */
export type Held = Message & { held: true }
export function held(waiting: readonly Message[] | undefined): Held[] {
  return (waiting ?? []).map((m) => ({ ...m, held: true as const }))
}
/** Not in the thread yet: a stand-in of this device, or a message the server holds. */
export const isAhead = (m: { id: string }) => isStandIn(m.id) || (m as { held?: boolean }).held === true

/**
 * The small sign on the last message that waits: it says so, and offers to send it now. « Send now » cuts the turn
 * under way through the conversation's own stop (`onNow`); the runtime then reads what waited, in order (the server
 * makes sure of it: docs/conversation-life.md). Astride the bubble's edge: it takes no room, nothing moves when it goes.
 */
export function QueueTag({ author, onNow }: { author: string; onNow?: () => unknown }) {
  const p = useT(PM)
  const [going, setGoing] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const go = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (going || !onNow) return
    setGoing(true)
    navigator.vibrate?.(8)
    // The tag leaves with the queue once the message is read; a stop that did not take gives the gesture back.
    timer.current = window.setTimeout(() => setGoing(false), 10_000)
    void Promise.resolve().then(onNow).catch(() => setGoing(false))
  }
  if (!onNow) return <span className="q-tag" role="status"><span className="q-dot" aria-hidden />{p.waits}</span>
  return (
    <button type="button" className={`q-tag q-now${going ? ' going' : ''}`} onClick={go} onPointerDown={(e) => e.stopPropagation()} aria-label={p.nowAria(author)} aria-busy={going || undefined}>
      <span className="q-dot" aria-hidden />{going ? p.sendingNow : p.now}
    </button>
  )
}

// ---------------------------------------------------------------------------
// A reply's words.

/** Replies already revealed once: read again (the thread reopened, a fold opened), they are just there. */
const revealed = new Set<string>()

/**
 * A reply's text. `watched`: it showed up while this thread was on screen. Then, written just now, its words come in
 * at the pace of ./pace.ts; taking the place of the draft it was written as, it carries on from the same word. Any
 * other time (a thread opening, an older message) the text is simply there. `growing`: more may still be added to it
 * (another model's answer written straight into the thread).
 */
export function Reply({ id, text: given, at, conv, watched, growing = false, stream, children }: {
  id: string
  text: string
  at: number
  /** The conversation it belongs to (the ledger's key): a session's id, « main », a side talk's. */
  conv?: string
  watched: boolean
  growing?: boolean
  /** While it grows: the key its words travel under on the open stream (./drafts.ts), fresher than the thread's copy. */
  stream?: string
  children: (shown: string) => ReactNode
}) {
  const text = useDraft(stream ?? `reply:${id}`, growing && stream ? given : undefined) ?? given
  const [from] = useState<number | null>(() => {
    if (!watched || still() || hidden() || revealed.has(id)) return null
    const c = carried(conv, text)
    return c ?? (justWritten(at) ? 0 : null)
  })
  useEffect(() => { if (from !== null) revealed.add(id) }, [from, id])
  // One element whatever its state: a reveal that ends, or a text that starts growing, never rebuilds the reply.
  return <LiveText text={text} whole={!growing} conv={conv} from={from ?? text.length} plain={from === null && !growing}>{(shown) => children(shown)}</LiveText>
}

/** True when this reply takes the place of what was being written in `conv`: it is not a new arrival. */
export const continues = (conv: string | undefined, text: string) => carried(conv, text) !== null

/** The words of a reply while they are written (the draft the server streams): the same reveal, never whole. */
export function Draft({ text, conv, children }: { text: string; conv: string; children: (shown: string) => ReactNode }) {
  // No pace when stillness is asked for, but still never cut where its markdown would show raw.
  if (still()) return children(shownText(text, text.length, false))
  return <LiveText text={text} whole={false} conv={conv}>{(shown) => children(shown)}</LiveText>
}

/** The draft under key `k` of the open stream (./drafts.ts), fresher than the snapshot's copy `snap`; nothing when the
 *  snapshot has none. A component of its own: a few words arriving redraw this bubble, never the thread around it. */
export function StreamedDraft({ k, snap, conv, frame, children }: {
  k: string
  snap: string | undefined
  conv: string
  /** What goes around the words (the bubble), drawn only while there is a draft. */
  frame: (words: ReactNode) => ReactNode
  children: (shown: string) => ReactNode
}) {
  const text = useDraft(k, snap)
  if (!text) return null
  return frame(<Draft text={text} conv={conv}>{children}</Draft>)
}

/** Which of a list's items showed up after it was first drawn: the function it returns is false for those there at
 *  the start, true (for good) for those that came while you watched. */
export function useWatched() {
  const first = useRef(true)
  const old = useRef(new Set<string>())
  useEffect(() => { first.current = false }, [])
  return (key: string) => {
    if (first.current) old.current.add(key)
    return !old.current.has(key)
  }
}

/** A message of yours in a thread that draws its own turns (a side talk): the same flight from the box, the same
 *  look while it waits (`state`), the same sign on the last one that waits (`tag`). */
export function Mine({ className, flies, state = 'sent', tag, children }: { className: string; flies: boolean; state?: MineState; tag?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const life = useMine(ref, state, flies)
  return <div ref={ref} className={`${className}${life.className}`} style={life.style}>{children}{tag}</div>
}
