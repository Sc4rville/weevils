// Side talks (docs/next-interaction.md « side talks: weevboss in parallel »): weevboss again, beside its thread, to
// think something through or get something done without filling the thread. Started from the « + » under the menu, or
// from « discuss » in the explain bar with the selected text quoted on top. On a phone it is the whole screen, a pane at
// a time, a swipe from the next; on a computer the thread slides left and the talks tile the room it frees, separated
// by colour alone (tiles.ts). Shrunk, it waits as a small square under the « + ». What a talk is (its turns, its
// weevboss answering, closing it folds it back into the main thread) lives in side-talk-data.ts; this file draws it.
// A session has the same talks (its fork answers, server/session-talks.ts), drawn the same way: started from the « + »
// in the session's header, their shrunk squares beside it (SessionTalkControls).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useDragControls, type PanInfo } from 'motion/react'
import type { Snapshot } from '../../shared/api.ts'
import { useT } from '../../src/i18n/index.ts'
import TM from '../../src/i18n/thread.ts'
import { FindBar } from './find.tsx'
import { Composer, Prose, UserPhotos, WorkingMark, spring } from '../../src/ui/bits.tsx'
import { userCaption, userPhotos } from '../../src/ui/format.ts'
import { TILE, isWide, roomFor, talkWidth, tile, useWide, useWindowSize, type Tile } from './tiles.ts'
import { Icon } from '../../src/ui/icons.tsx'
import { useApp } from '../../src/ui/app-context.tsx'
import { projectColor } from '../../src/ui/project-color.ts'
import { MAX_TALKS, closeTalk, say, setRoom, showTalk as show, startTalk, talkTitle, useSideTalksHere, useTalks, type Talk } from './side-talk-data.ts'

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

// ------------------------------------------------------------------ the rail's squares

/** Under the « + »: one small square per shrunk talk, its first letter; a tap brings it back. */
export function TalkHeads({ className = 'nx-rail-btn' }: { className?: string } = {}) {
  const list = useTalks()
  const t = useT(TM)
  return (
    <AnimatePresence initial={false}>
      {list.filter((x) => !x.open).sort((a, b) => a.at - b.at).map((x) => {
        const title = talkTitle(x, t.side)
        return (
          <motion.button key={x.id} className={`${className} nx-shrunk`} aria-label={`${t.side}: ${title}`} title={title}
            initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} transition={spring}
            onClick={() => showTalk(x.id)}>
            {[...title][0]?.toUpperCase() ?? '·'}
          </motion.button>
        )
      })}
    </AnimatePresence>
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
  const waiting = !!talk.working
  const body = useRef<HTMLDivElement>(null)
  const bodyEl = useCallback(() => body.current, [])
  const title = talk.topic ?? talkTitle(talk, t.side)
  // A new talk opens ready to write (the keyboard comes up on a phone: you opened it to write).
  const [fresh] = useState(() => !talk.turns.length)

  useLayoutEffect(() => { const el = body.current; if (el) el.scrollTop = el.scrollHeight }, [talk.turns.length, waiting, talk.draft?.length])
  // A phone's pane follows the finger sideways (the talk inside still scrolls up and down): to the right, back to the
  // talk before, or to the thread from the first; to the left, on to the next talk. Far enough, or flung, it goes.
  const drag = useDragControls()
  const onEnd = (_: unknown, i: PanInfo) => {
    if (i.offset.x > 90 || i.velocity.x > 500) showTalk(way?.prev ?? talk.id, !!way?.prev, -1)
    else if (way?.next && (i.offset.x < -90 || i.velocity.x < -500)) showTalk(way.next, true, 1)
  }
  const moves = at ? tileMoves(at) : PHONE

  return (
    <motion.section className={`nx-talk ${wide ? 'tiled' : 'full'}`} style={{ ...style, ...tint, '--k': shade } as unknown as React.CSSProperties} role="region" aria-label={`${t.side}: ${title}`}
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
        {talk.turns.map((x, i) => (
          <div key={i} className={`nx-talk-turn ${x.who}${x.kind ? ` ${x.kind}` : ''}`}>
            <span className="who">{x.who === 'you' ? t.you : who}</span>
            {x.kind === 'failed' ? <p>{t.failed}</p> : x.who === 'boss' ? <Prose text={x.text} /> : <YourTurn text={x.text} />}
          </div>
        ))}
        {/* Its answer as it is written (the server streams it), then the answer itself takes its place. */}
        {waiting && talk.draft && <div className="nx-talk-turn boss draft"><span className="who">{who}</span><Prose text={talk.draft} /></div>}
        {waiting && <div className="nx-talk-turn boss working"><WorkingMark author={who} />{talk.doing && <span className="nx-talk-doing">{talk.doing}</span>}</div>}
      </div>
      {/* Find in this talk, its signs over the box's own buttons (find.tsx), as in the thread. */}
      <div className="nx-find-row"><FindBar thread={bodyEl} /></div>
      {/* The thread's own box to write in, the same component and the same buttons (files and photos, the camera's
          capture, dictation): what you send, words and pictures, goes to this talk's weevboss. Escape shrinks it. */}
      <div className="nx-talk-field" onKeyDown={(e) => { if (e.key === 'Escape') showTalk(talk.id, false) }}>
        <Composer multiline voice anyFile sayErrors autoFocus={fresh} draftKey={`side:${talk.id}`} placeholder={talk.session ? t.sideSessionPh : t.sidePh} label={talk.session ? t.sideSessionPh : t.sidePh}
          captureTo={talk.session ? { to: talk.session, feedback: false } : { to: 'weevboss', feedback: true }}
          onSend={(text) => say(talk.id, text)} onAttach={(text, files) => say(talk.id, text, files)} />
      </div>
    </motion.section>
  )
}

// ------------------------------------------------------------------ a session's entry

/** In a session's header, before its model line (src/ui/pages.tsx SessionTalkSlot): the « + » that opens a side talk
 *  beside it (a read-only fork of its agent), then one small square per talk shrunk out of the way. The same entry as
 *  weevboss's rail, inline in the header's own row. */
export function SessionTalkControls() {
  const here = useSideTalksHere()
  const list = useTalks()
  const t = useT(TM)
  if (!here) return null
  return (
    <span className="nx-head-talks">
      <TalkHeads className="nx-head-btn" />
      {list.length < MAX_TALKS && <button className="nx-head-btn" aria-label={t.newSessionSide} title={t.newSessionSide} onClick={() => startTalk()}><Icon name="aside" /></button>}
    </span>
  )
}
