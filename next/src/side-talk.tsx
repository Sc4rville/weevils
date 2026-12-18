// Side talks (docs/next-interaction.md « side talks: weevboss in parallel »): weevboss again, beside its thread, to
// think something through or get something done without filling the thread. Started from the « + » under the menu, or
// from « discuss » in the explain bar with the selected text quoted on top. On a phone it is the whole screen, a pane at
// a time, a swipe from the next; on a computer the thread slides left and the talks tile the room it frees, separated
// by colour alone (tiles.ts). Shrunk, it waits as a thin stroke of colour down the left edge (TalkStrokes). What a talk is (its turns, its
// weevboss answering, closing it folds it back into the main thread) lives in side-talk-data.ts; this file draws it.
// A session has the same talks (its fork answers, server/session-talks.ts), drawn the same way: started from the « + »
// in the session's header (SessionTalkControls), their shrunk strokes down the session thread's left edge.
import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useDragControls, type PanInfo } from 'motion/react'
import type { Snapshot } from '../../shared/api.ts'
import { useT } from '../../src/i18n/index.ts'
import TM from '../../src/i18n/thread.ts'
import { FindBar } from './find.tsx'
import { Composer, Prose, UserPhotos, spring } from '../../src/ui/bits.tsx'
import { Presence } from '../../src/ui/convo/presence.tsx'
import { namesVoice } from '../../src/ui/convo/speakers.ts'
import { WideToggle } from './wide.tsx'
import { Mine, QueueTag, Reply, StreamedDraft, useWatched } from '../../src/ui/convo/thread.tsx'
import { useFollow } from '../../src/ui/follow.ts'
import { FollowDown } from '../../src/ui/followdown.tsx'
import { userCaption, userPhotos } from '../../src/ui/format.ts'
import { TILE, isWide, roomFor, talkWidth, tile, useWide, useWindowSize, type Tile } from './tiles.ts'
import { FilledIcon, Icon } from '../../src/ui/icons.tsx'
import DM from '../../src/i18n/devil.ts'
import { useApp } from '../../src/ui/app-context.tsx'
import { projectColor } from '../../src/ui/project-color.ts'
import { MAX_TALKS, closeTalk, markSeen, say, setRoom, setTalkDevil, stopTalk, showTalk as show, startTalk, talkTitle, useSideTalksHere, useTalkDevil, useTalkOwner, useTalks, aheadIn, type Talk, type Turn } from './side-talk-data.ts'

export { MAX_TALKS, setTalkOwner, startTalk, talkTitle, useSideTalksHere, useTalks, type Talk, type Turn } from './side-talk-data.ts'

/** How many talks the screen holds open at once (tiles.ts roomFor). */
setRoom(() => (typeof innerWidth === 'number' ? roomFor(innerWidth, innerHeight, isWide()) : 1))

/** Which way a phone's pane moves next: 1 forward (in from the right), -1 back (out to the right, toward the thread). */
let heading = 1

/** Open it (or shrink it) here, the phone's pane moving the way you go. */
export function showTalk(id: string, open = true, way = open ? 1 : -1) {
  heading = way
  show(id, open)
}
const dropTalk = (id: string) => { heading = -1; closeTalk(id) }

/** A topic after « about »: its first letter small, unless the word is a name (« about Remaking the page » reads as
 *  « about remaking the page »; « about GitHub sign-in » keeps its capital). */
export const aboutWords = (topic: string) => (/^\p{Lu}\p{Ll}*(\s|$)/u.test(topic) ? topic.charAt(0).toLowerCase() + topic.slice(1) : topic)

/** What you sent: your words, and the pictures that went with them (their paths ride in the text, as in the thread). */
function YourTurn({ text }: { text: string }) {
  const photos = userPhotos(text)
  const words = userCaption(text)
  return (
    <>
      {words && <p>{words}</p>}
      <UserPhotos files={photos} />
    </>
  )
}

// ------------------------------------------------------------------ the shrunk talks' strokes

/** More than this many shrunk talks: one stroke with their number. */
const MERGE_OVER = 3

/** Where the shrunk talks wait: thin strokes of colour down the left edge, one per talk, in the colours of its
 *  « about » (the same win gradient, a step along it per talk). At rest a coloured margin, never buttons; the one with
 *  a new answer breathes. A tap opens it; a finger sliding along them shows each one's topic in thin floating words, like a
 *  phone's alphabet index (the mouse's hover does the same), and lifting it opens the one under it. Beyond three, one
 *  stroke and their number. Each stroke's target is far wider and taller than it looks. */
export function TalkStrokes({ owner, className = '' }: { owner: string | null; className?: string }) {
  const list = useTalks()
  const front = useTalkOwner() === owner
  const t = useT(TM)
  const pinned = list.filter((x) => !x.open).sort((a, b) => a.at - b.at)
  const merged = pinned.length > MERGE_OVER
  const box = useRef<HTMLDivElement>(null)
  /** The stroke under the finger or the mouse, and whether a finger is on them. */
  const [at, setAt] = useState<{ i: number; held: boolean } | null>(null)
  const start = useRef<{ x: number; id: number } | null>(null)
  const n = pinned.length
  useEffect(() => { if (at && at.i >= n) setAt(null) }, [n, at])
  // Only beside the thread in front: a thread still on screen behind another never shows the other's talks.
  if (!n || !front) return null

  const under = (y: number) => {
    const items = [...(box.current?.querySelectorAll<HTMLElement>('.nx-stroke') ?? [])]
    let best = 0
    let dist = Infinity
    items.forEach((el, i) => {
      const r = el.getBoundingClientRect()
      const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0
      if (d < dist) { dist = d; best = i }
    })
    return best
  }
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    // Theirs alone: no page swipe, no thread scroll, no text selection starts under them.
    e.stopPropagation()
    e.preventDefault()
    box.current?.setPointerCapture(e.pointerId)
    start.current = { x: e.clientX, id: e.pointerId }
    setAt({ i: under(e.clientY), held: true })
  }
  const move = (e: React.PointerEvent) => {
    if (start.current?.id === e.pointerId) setAt({ i: under(e.clientY), held: true })
    else if (e.pointerType === 'mouse' && !start.current) setAt({ i: under(e.clientY), held: false })
  }
  const up = (e: React.PointerEvent) => {
    const s = start.current
    if (s?.id !== e.pointerId) return
    start.current = null
    // Lifted under a stroke (not dragged far off sideways): that talk opens.
    const x = Math.abs(e.clientX - s.x) < 90 ? pinned[under(e.clientY)] : undefined
    setAt(null)
    if (x) showTalk(x.id)
  }
  const cancel = () => { start.current = null; setAt(null) }
  const shown = at ? pinned[at.i] : undefined
  const tone = (i: number) => (n === 1 ? 50 : Math.round((i / (n - 1)) * 100))

  return (
    <div ref={box} className={`nx-strokes${merged ? ' merged' : ''}${pinned.some((x) => x.news) ? ' news' : ''} ${className}`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onLostPointerCapture={() => { start.current = null }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse' && !start.current) setAt(null) }}>
      {pinned.map((x, i) => {
        const title = x.topic ?? talkTitle(x, t.side)
        return (
          // A keyboard's Enter or Space still opens it (detail 0); a finger or the mouse go through the strokes above.
          <button key={x.id} className={`nx-stroke${x.news ? ' news' : ''}${at?.i === i ? ' on' : ''}`} style={{ '--tone': `${tone(i)}%` } as React.CSSProperties}
            aria-label={`${t.side}: ${title}`} onClick={(e) => { if (e.detail === 0) showTalk(x.id) }}>
            <i />
          </button>
        )
      })}
      {merged && <span className="nx-strokes-n" aria-hidden>{n}</span>}
      <AnimatePresence>
        {shown && (
          <motion.span key="bubble" className="nx-stroke-bubble" aria-hidden
            style={{ top: (box.current?.querySelectorAll<HTMLElement>('.nx-stroke')[at!.i]?.offsetTop ?? 0) + (box.current?.querySelectorAll<HTMLElement>('.nx-stroke')[at!.i]?.offsetHeight ?? 0) / 2 }}
            initial={{ opacity: 0, x: -2 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.22, ease: 'easeOut' }}>
            <span>{aboutWords(shown.topic ?? talkTitle(shown, t.side))}</span>
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  )
}

// ------------------------------------------------------------------ the talks themselves

/** The visible part of the screen, above a phone's keyboard: where it starts and how tall it is. */
function useKeyboardRoom() {
  const [v, setV] = useState({ top: 0, h: typeof innerHeight === 'number' ? innerHeight : 800 })
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const read = () => setV({ top: vv.offsetTop, h: vv.height })
    read()
    vv.addEventListener('resize', read)
    vv.addEventListener('scroll', read)
    return () => { vv.removeEventListener('resize', read); vv.removeEventListener('scroll', read) }
  }, [])
  return v
}

/** The width the open talks take on the right of a computer's screen (0 on a phone, or with none open): main.tsx
 *  narrows the stage by as much, with the same spring, so the thread's column slides left as the panes come in. */
export function useTalkWidth(snap: Pick<Snapshot, 'sideTalks' | 'sessionTalks'> | null): number {
  const list = useTalks(snap)
  const wide = useWide()
  const { w } = useWindowSize()
  return wide ? talkWidth(w, list.filter((x) => x.open).length) : 0
}

/** Every open talk. On a computer, panes tiled on the right of the thread (tiles.ts), each its own shade of
 *  weevboss's colour; on a phone, one pane over the whole screen, a swipe away from the next talk or the thread. */
export function SideTalks() {
  const list = useTalks()
  const open = list.filter((x) => x.open).sort((a, b) => a.at - b.at)
  const wide = useWide()
  const { w, h } = useWindowSize()
  const kb = useKeyboardRoom()
  if (!wide) {
    const x = open.at(-1)
    const i = x ? list.indexOf(x) : -1
    return (
      <AnimatePresence custom={heading} initial={false}>
        {x && (
          <TalkPanel key={x.id} talk={x} wide={false} shade={i} way={{ prev: list[i - 1]?.id, next: list[i + 1]?.id, at: i, of: list.length }}
            style={{ top: kb.top, height: kb.h }} />
        )}
      </AnimatePresence>
    )
  }
  const tw = talkWidth(w, open.length)
  const tiles = tile(open.length, { x: w - tw, y: 0, w: tw, h })
  return (
    <div className="nx-tiles">
      <AnimatePresence custom={{ left: open.length, w, h }}>
        {open.map((x, i) => <TalkPanel key={x.id} talk={x} wide shade={i} tile={tiles[i]} />)}
      </AnimatePresence>
    </div>
  )
}

/** A pane's moves. On a computer it comes in from the outer side of the cut that made its tile, its neighbours
 *  making room in step; it leaves by fading under the ones that take its place, or, the last one, back out to the
 *  right as the thread recentres. On a phone it slides in from the right and out the way you go. */
const PHONE = {
  in: (d: number) => ({ x: d > 0 ? '100%' : '-28%', opacity: d > 0 ? 1 : 0 }),
  at: { x: 0, opacity: 1, pointerEvents: 'auto' as const },
  out: (d: number) => ({ ...(d > 0 ? { x: '-28%', opacity: 0 } : { x: '100%', opacity: 1 }), pointerEvents: 'none' as const }),
}
const tileMoves = (t: Tile) => ({
  in: t.from === 'right' ? { left: t.x + t.w, top: t.y, width: t.w, height: t.h, opacity: 1 } : { left: t.x, top: t.y + t.h, width: t.w, height: t.h, opacity: 1 },
  at: { left: t.x, top: t.y, width: t.w, height: t.h, opacity: 1, zIndex: 1, pointerEvents: 'auto' as const },
  out: (c: { left: number; w: number }) => ({ ...(c.left === 0 ? { left: c.w } : { opacity: 0, transition: { duration: 0.22 } }), zIndex: 0, pointerEvents: 'none' as const }),
})

/** A talk's pane. `shade`: its place among the talks, its colour one small step further from the thread's for each.
 *  On a computer, `tile` is where it stands; on a phone, `way` is where a swipe leads (the talk before, the one after,
 *  this one's place among them all). */
function TalkPanel({ talk, wide, shade, tile: at, way, style }: {
  talk: Talk; wide: boolean; shade: number; tile?: Tile; way?: { prev?: string; next?: string; at: number; of: number }; style?: React.CSSProperties
}) {
  const t = useT(TM)
  const { snap, colors } = useApp()
  // Who answers: weevboss, or the session's own agent (its fork), the pane in the session's colour.
  const owner = talk.session ? snap.sessions.find((x) => x.id === talk.session) : undefined
  const who = talk.session ? (owner?.tool ?? 'claude') : 'weevboss'
  const tint = owner ? { '--agent': projectColor(snap.projects.find((p) => p.id === owner.projectId), colors) } : {}
  const waiting = !!talk.working && !talk.wait
  // « obliterated » (server/devil.ts): where a devil model is plugged in, the box has its switch; on, what you send goes
  // to that model, its answers in this talk under its name, the box in the devil's colour (as weevboss's box).
  const td = useT(DM)
  const devilHere = !!snap.devil?.enabled && !!snap.devil.talks
  const devilOn = useTalkDevil(talk.id) && devilHere
  const devilAnswers = !!talk.turns.filter((x) => x.who === 'you').at(-1)?.devil
  const answerer = waiting && devilAnswers ? td.devil : who
  const body = useRef<HTMLDivElement>(null)
  const bodyEl = useCallback(() => body.current, [])
  const title = talk.topic ?? talkTitle(talk, t.side)
  // A new talk opens ready to write (the keyboard comes up on a phone: you opened it to write).
  const [fresh] = useState(() => !talk.turns.length)

  // The thread's own life (src/ui/convo/, docs/conversation-life.md): its end is followed while it is written unless
  // you read above (then a mark says there is more), your words leave the box, an answer's words come in.
  const follow = useFollow(body, true, 80, `${talk.turns.length}:${waiting}`)
  const cameLater = useWatched()
  const conv = `side:${talk.id}`
  // On screen: its answers are read (shrunk, the next one makes its stroke breathe).
  const answered = talk.turns.filter((x) => x.who === 'boss').length
  useEffect(() => markSeen(talk.id, answered), [talk.id, answered])
  // A phone's pane follows the finger sideways (the talk inside still scrolls up and down): to the right, back to the
  // talk before, or to the thread from the first; to the left, on to the next talk. Far enough, or flung, it goes.
  const drag = useDragControls()
  const onEnd = (_: unknown, i: PanInfo) => {
    if (i.offset.x > 90 || i.velocity.x > 500) showTalk(way?.prev ?? talk.id, !!way?.prev, -1)
    else if (way?.next && (i.offset.x < -90 || i.velocity.x < -500)) showTalk(way.next, true, 1)
  }
  const moves = at ? tileMoves(at) : PHONE

  // Each turn keeps its own element wherever the talk puts it (a message that waited moves after the answer before
  // it): told by who said it and when, never by its rank.
  const keys = new Map<string, number>()
  const keyOf = (x: Turn) => {
    // Yours: the id this device gave it, the same here and back from the server (its time differs between the two).
    const k = x.who === 'you' && x.key ? `you:${x.key}` : `${x.who}:${x.at}`
    const n = keys.get(k) ?? 0
    keys.set(k, n + 1)
    return n ? `${k}:${n}` : k
  }
  const keyed = talk.turns.map((x) => ({ x, key: keyOf(x) }))
  const inTalk = keyed.filter(({ x }) => !aheadIn(x))
  const ahead = keyed.filter(({ x }) => aheadIn(x))
  // One sign for all that wait, on the last of them: « send now » stops the answer under way, the server answers
  // what waited next (server/side-talks.ts stop).
  const tagged = [...ahead].reverse().find(({ x }) => aheadIn(x) === 'queued')?.key
  const stops = (waiting || talk.wait && talk.wait.reason !== 'interrupted') && snap.stops && !talk.id.startsWith('draft-') ? () => stopTalk(talk.id) : undefined
  // A name only where the voice changes, never weevboss's after your words (convo/speakers.ts, as in every thread).
  const voiceOf = (x: Turn) => (x.who === 'you' ? 'you' : x.devil ? 'devil' : 'agent')
  const named = new Map<string, boolean>()
  let prevVoice: string | undefined
  for (const { x, key } of inTalk) { named.set(key, namesVoice(voiceOf(x), prevVoice)); prevVoice = voiceOf(x) }
  const draftNamed = namesVoice(devilAnswers ? 'devil' : 'agent', prevVoice)
  if (waiting) prevVoice = devilAnswers ? 'devil' : 'agent'
  for (const { x, key } of ahead) { named.set(key, namesVoice(voiceOf(x), prevVoice)); prevVoice = voiceOf(x) }
  const turn = ({ x, key }: { x: Turn; key: string }) => {
    const came = cameLater(`${talk.id}:${key}`)
    const cls = `nx-talk-turn ${x.who}${x.kind ? ` ${x.kind}` : ''}${x.devil ? ' devil' : ''}`
    const inner = (
      <>
        {named.get(key) && <span className="who">{x.who === 'you' ? t.you : x.devil ? td.devil : who}</span>}
        {x.kind === 'failed' ? <p>{t.failed}</p> : x.who === 'boss' ? (
          <Reply id={`${talk.id}:${key}`} text={x.text} at={came ? Date.now() : 0} conv={conv} watched={came}>{(part) => <Prose text={part} />}</Reply>
        ) : <YourTurn text={x.text} />}
        {x.kind === 'stopped' && <p className="nx-talk-stopped">{t.stopped}</p>}
      </>
    )
    return x.who === 'you'
      ? <Mine key={key} className={cls} flies={came} state={aheadIn(x) ?? 'sent'} tag={key === tagged ? <QueueTag author={answerer} onNow={stops} /> : undefined}>{inner}</Mine>
      : <div key={key} className={cls}>{inner}</div>
  }
  return (
    <motion.section className={`nx-talk ${wide ? 'tiled' : 'full'}${devilOn ? ' devil-on' : ''}`} style={{ ...style, ...tint, '--k': shade } as unknown as React.CSSProperties} role="region" aria-label={`${t.side}: ${title}`}
      custom={heading} variants={moves} initial="in" animate="at" exit="out" transition={wide ? TILE : spring}
      {...(wide ? {} : { drag: 'x' as const, dragDirectionLock: true, dragConstraints: { left: 0, right: 0 }, dragElastic: { left: way?.next ? 0.5 : 0.08, right: 0.7 }, dragListener: false, dragControls: drag, onDragEnd: onEnd })}
      onPointerDown={(e) => { if (!wide && !(e.target as Element).closest('button, textarea, input, a')) drag.start(e) }}>
      <header className="nx-talk-head">
        {!wide && <button className="nx-find-btn nx-talk-back" aria-label={t.back} onClick={() => showTalk(talk.id, false)}><Icon name="chevron" dir="left" /></button>}
        <span className="nx-talk-title" title={talk.topic ? `${t.side} · ${t.about} ${talk.topic}` : t.side}>
          <span className="nx-talk-name">{t.side}</span>
          {/* What it is about (server/side-talk-topic.ts): written once there is something to name, renamed only when
              the subject really changes; the new words fade in over the old ones and the colours run through them once. */}
          <AnimatePresence initial={false} mode="popLayout">
            {talk.topic && (
              <motion.span key={talk.topic} className="nx-talk-about" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.45 }}>
                {t.about} <b className="win win-shine">{aboutWords(talk.topic)}</b>
              </motion.span>
            )}
          </AnimatePresence>
        </span>
        {way && way.of > 1 && <span className="nx-talk-dots" aria-label={`${way.at + 1} / ${way.of}`}>{Array.from({ length: way.of }, (_, i) => <i key={i} className={i === way.at ? 'on' : ''} />)}</span>}
        {wide && <button className="nx-find-btn" aria-label={t.shrink} title={t.shrink} onClick={() => showTalk(talk.id, false)}><Icon name="minus" /></button>}
        <button className="nx-find-btn" aria-label={t.drop} title={t.drop} onClick={() => dropTalk(talk.id)}><Icon name="close" /></button>
      </header>
      <div className="nx-talk-body" ref={body}
        // A picture that arrives after the talk was drawn would push its end out of sight: kept in view when you were there.
        onLoadCapture={(e) => { const el = body.current; if (el && e.target instanceof HTMLImageElement && el.scrollHeight - el.scrollTop - el.clientHeight < e.target.offsetHeight + 80) el.scrollTop = el.scrollHeight }}>
        {talk.quote && <blockquote className="nx-talk-quote">{talk.quote}</blockquote>}
        {/* One list, so a message that waited keeps its element when it takes its place in the talk: the talk, its
            answer as it is written (the server streams it; the answer itself then takes its place and carries on
            from the same word), then yours that are not in the talk yet (on their way, or waiting behind the answer
            under way). */}
        {[
          ...inTalk.map(turn),
          waiting && (
            <StreamedDraft key="draft" k={conv} snap={talk.draft} conv={conv} frame={(words) => <div className={`nx-talk-turn boss draft${devilAnswers ? ' devil' : ''}`}>{draftNamed && <span className="who">{answerer}</span>}{words}</div>}>
              {(part) => <Prose text={part} />}
            </StreamedDraft>
          ),
          ...ahead.map(turn),
        ]}
        {talk.wait && <div className="nx-talk-turn boss nx-talk-wait" role="status"><p>{t.sideWait(talk.wait)}</p></div>}
        {/* The line at work: what it does now in its own words (the fork's real tool step), rolling when they change. */}
        {/* Its place is kept while nobody works: an answer landing moves nothing. */}
        <div className={`nx-talk-turn boss working${waiting ? '' : ' at-rest'}`} aria-hidden={!waiting || undefined}>{waiting ? <Presence author={answerer} words={talk.doing || undefined} writing={!!talk.draft} /> : <span className="who presence">{'\u00a0'}</span>}</div>
      </div>
      <div className="nx-more"><FollowDown show={follow.behind} body={body} toEnd={follow.toEnd} /></div>
      {/* Find in this talk, its signs over the box's own buttons (find.tsx), as in the thread. */}
      <div className="nx-find-row"><FindBar thread={bodyEl} /></div>
      {/* The thread's own box to write in, the same component and the same buttons (files and photos, the camera's
          capture, dictation): what you send, words and pictures, goes to this talk's weevboss. Escape shrinks it. */}
      <div className="nx-talk-field" onKeyDown={(e) => { if (e.key === 'Escape') showTalk(talk.id, false) }}>
        <Composer multiline voice voiceSends={!talk.session} sayErrors autoFocus={fresh} draftKey={`side:${talk.id}`} placeholder={devilOn ? td.placeholder : talk.session ? t.sideSessionPh : t.sidePh} label={devilOn ? td.placeholder : talk.session ? t.sideSessionPh : t.sidePh}
          captureTo={talk.session ? { to: talk.session, feedback: false } : { to: 'weevboss', feedback: true }}
          onSend={(text) => say(talk.id, text, undefined, devilOn)} onAttach={(text, files) => say(talk.id, text, files, devilOn)}
          tools={devilHere && (
            <button type="button" className={`tool-btn talk-devil${devilOn ? ' on' : ''}`} aria-pressed={devilOn} aria-label={td.devil} title={td.devil} onClick={() => setTalkDevil(talk.id, !devilOn)}>
              <FilledIcon name="devil" />
            </button>
          )}
          onStop={stops} />
      </div>
    </motion.section>
  )
}

// ------------------------------------------------------------------ a session's entry

/** In a session's header, before its model line (src/ui/pages.tsx SessionTalkSlot): the « + » that opens a side talk
 *  beside it (a read-only fork of its agent), inline in the header's own row. Its shrunk talks wait down the thread's
 *  left edge (SessionTalkEdge, TalkStrokes), as weevboss's do. */
export function SessionTalkControls() {
  const here = useSideTalksHere()
  const list = useTalks()
  const t = useT(TM)
  return (
    <span className="nx-head-talks">
      <WideToggle className="nx-head-btn" />
      {here && list.length < MAX_TALKS && <button className="nx-head-btn" aria-label={t.newSessionSide} title={t.newSessionSide} onClick={() => startTalk()}><Icon name="aside" /></button>}
    </span>
  )
}

/** Down a session thread's left edge (src/ui/pages.tsx SessionTalkEdge): its shrunk side talks. */
export const sessionTalkEdge = (session: string) => <TalkStrokes owner={session} className="in-session" />
