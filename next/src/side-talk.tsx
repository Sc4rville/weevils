// Side talks (docs/next-interaction.md « follow, find, talk aside »): a small conversation with weevboss beside its
// thread, to think something through without filling the thread, as Raycast's quick chat or a side chat do. Started
// from the « + » under the menu, or from « discuss » in the explain bar with the selected text quoted on top. On a phone
// it is the whole screen, a pane at a time, a swipe from the next; on a computer the thread slides left and the talks
// tile the room it frees, separated by colour alone (tiles.ts). Shrunk, it waits as a small square under the « + ». Its answers come from the explain bar's quick model
// (server/explain.ts, kind « ui »), with the talk and the thread's latest messages as context: it discusses, it does
// not act. « hand it to weevboss » sends the talk and what you typed to weevboss's thread as one message, where its
// reaction follows it like any other; something it is asked to do goes to weevboss straight away (the explain bar's
// own rule). Kept on this device only, four at most.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AnimatePresence, motion, useDragControls, type PanInfo } from 'motion/react'
import type { Message } from '../../shared/api.ts'
import { api } from '../../src/api.ts'
import { useT } from '../../src/i18n/index.ts'
import TM from '../../src/i18n/thread.ts'
import { WorkingMark, spring } from '../../src/ui/bits.tsx'
import { TILE, isWide, roomFor, talkWidth, tile, useWide, useWindowSize, type Tile } from './tiles.ts'
import { useApp } from '../../src/ui/app-context.tsx'
import { Icon } from '../../src/ui/icons.tsx'
import { userCaption } from '../../src/ui/format.ts'

export interface Turn { who: 'you' | 'boss'; text: string; at: number; kind?: 'forwarded' | 'failed' }
export interface Talk { id: string; quote?: string; where?: string; turns: Turn[]; at: number; open: boolean }

const KEY = 'weevils-side-talks'
export const MAX_TALKS = 4
const MAX_TURNS = 40
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const flat = (s: string) => s.replace(/\s+/g, ' ').trim()

// ------------------------------------------------------------------ the store (this device)

let talks: Talk[] = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Talk[]
    return Array.isArray(v) ? v.slice(0, MAX_TALKS) : []
  } catch { return [] }
})()
const subs = new Set<() => void>()
function save(next: Talk[]) {
  talks = next
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* no storage */ }
  subs.forEach((f) => f())
}
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f))
export const useTalks = () => useSyncExternalStore(subscribe, () => talks)

/** How many talks the screen holds open at once (tiles.ts roomFor). */
const room = () => (typeof innerWidth === 'number' ? roomFor(innerWidth, innerHeight, isWide()) : 1)

/** Which way a phone's pane moves next: 1 forward (in from the right), -1 back (out to the right, toward the thread). */
let heading = 1

/** Open it, shrinking the oldest open ones beyond what the screen holds. */
export function showTalk(id: string, open = true, way = open ? 1 : -1) {
  heading = way
  const max = room()
  let next = talks.map((x) => (x.id === id ? { ...x, open } : x))
  if (open) {
    const shown = next.filter((x) => x.open && x.id !== id).sort((a, b) => b.at - a.at)
    const keep = new Set(shown.slice(0, max - 1).map((x) => x.id))
    next = next.map((x) => (x.id === id ? { ...x, at: Date.now() } : x.open && !keep.has(x.id) ? { ...x, open: false } : x))
  }
  save(next)
}

/** A new talk, opened at once; with four already, the oldest goes. */
export function startTalk(o: { quote?: string; where?: string } = {}): string {
  const id = crypto.randomUUID()
  const t: Talk = { id, turns: [], at: Date.now(), open: false, ...(o.quote ? { quote: clip(flat(o.quote), 1200) } : {}), ...(o.where ? { where: o.where } : {}) }
  const kept = [...talks].sort((a, b) => b.at - a.at).slice(0, MAX_TALKS - 1)
  save([...kept, t])
  showTalk(id)
  return id
}
export const dropTalk = (id: string) => { heading = -1; save(talks.filter((x) => x.id !== id)) }
const addTurn = (id: string, turn: Turn) => save(talks.map((x) => (x.id === id ? { ...x, turns: [...x.turns, turn].slice(-MAX_TURNS) } : x)))

/** Its name: the quoted words, else its first message, a few words. */
export function talkTitle(t: Talk, fallback: string): string {
  const from = t.quote ?? t.turns.find((x) => x.who === 'you')?.text ?? ''
  const words = flat(from).split(' ').filter(Boolean)
  return words.length ? `${words.slice(0, 5).join(' ')}${words.length > 5 ? '…' : ''}` : fallback
}

// ------------------------------------------------------------------ what is sent

type Words = (typeof TM)['fr']

/** The context the quick model reads: the talk so far, then weevboss's latest messages. */
export function contextOf(talk: Talk, main: Message[], t: Words): string {
  const turns = talk.turns.filter((x) => !x.kind).map((x) => `${x.who === 'you' ? t.you : 'weevboss'}: ${x.text}`)
  const thread = main.filter((m) => m.role === 'user' || m.role === 'assistant').slice(-8)
    .map((m) => `${m.role === 'user' ? t.you : 'weevboss'}: ${clip(flat(m.role === 'user' ? userCaption(m.text) : m.text), 500)}`)
  return [t.talk, ...(turns.length ? turns : ['—']), '', t.thread, ...thread].join('\n')
}

/** The one message weevboss gets when the talk is handed over: what it was about, the talk, and what you typed. */
export function handOffText(talk: Talk, typed: string, t: Words): string {
  const head = talk.quote ? t.from(clip(talk.quote, 300)) : t.plain
  const turns = talk.turns.filter((x) => !x.kind).map((x) => `${x.who === 'you' ? t.you : 'weevboss'}: ${x.text}`)
  return [head, ...turns, ...(typed.trim() ? ['', typed.trim()] : [])].join('\n')
}

// ------------------------------------------------------------------ the rail's squares

/** Under the « + »: one small square per shrunk talk, its first letter; a tap brings it back. */
export function TalkHeads() {
  const list = useTalks()
  const t = useT(TM)
  return (
    <AnimatePresence initial={false}>
      {list.filter((x) => !x.open).sort((a, b) => a.at - b.at).map((x) => {
        const title = talkTitle(x, t.side)
        return (
          <motion.button key={x.id} className="nx-rail-btn nx-shrunk" aria-label={`${t.side}: ${title}`} title={title}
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
export function useTalkWidth(): number {
  const list = useTalks()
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
  const { snap } = useApp()
  const [draft, setDraft] = useState('')
  const [waiting, setWaiting] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const title = talkTitle(talk, t.side)

  // A new talk: straight to the field (the keyboard comes up on a phone: you opened it to write).
  useEffect(() => { if (!talk.turns.length) field.current?.focus({ preventScroll: true }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { const el = body.current; if (el) el.scrollTop = el.scrollHeight }, [talk.turns.length, waiting])

  const ask = async () => {
    const q = draft.trim()
    if (!q || waiting) return
    setDraft('')
    addTurn(talk.id, { who: 'you', text: q, at: Date.now() })
    setWaiting(true)
    const now = talks.find((x) => x.id === talk.id) ?? talk
    try {
      const r = await api.explain({ mode: 'ask', kind: 'ui', repo: '', path: '', from: 0, to: 0, title: talk.where || t.where, selection: talk.quote ?? q, around: contextOf({ ...now, turns: now.turns.slice(0, -1) }, snap.main ?? [], t), question: q })
      if (r.forwarded) addTurn(talk.id, { who: 'boss', text: t.forwarded, at: Date.now(), kind: 'forwarded' })
      else addTurn(talk.id, { who: 'boss', text: r.text || t.failed, at: Date.now(), ...(r.text ? {} : { kind: 'failed' as const }) })
    } catch {
      addTurn(talk.id, { who: 'boss', text: t.failed, at: Date.now(), kind: 'failed' })
    } finally {
      setWaiting(false)
    }
  }
  const [handing, setHanding] = useState(false)
  const handOff = async () => {
    if (handing) return
    setHanding(true)
    try {
      await api.main(handOffText(talks.find((x) => x.id === talk.id) ?? talk, draft, t))
      dropTalk(talk.id)
    } catch {
      setHanding(false)
    }
  }
  // A phone's pane follows the finger sideways (the talk inside still scrolls up and down): to the right, back to the
  // talk before, or to the thread from the first; to the left, on to the next talk. Far enough, or flung, it goes.
  const drag = useDragControls()
  const onEnd = (_: unknown, i: PanInfo) => {
    if (i.offset.x > 90 || i.velocity.x > 500) showTalk(way?.prev ?? talk.id, !!way?.prev, -1)
    else if (way?.next && (i.offset.x < -90 || i.velocity.x < -500)) showTalk(way.next, true, 1)
  }
  const moves = at ? tileMoves(at) : PHONE
  const quiet = !talk.quote && !talk.turns.some((x) => x.who === 'you')

  return (
    <motion.section className={`nx-talk ${wide ? 'tiled' : 'full'}`} style={{ ...style, '--k': shade } as React.CSSProperties} role="region" aria-label={`${t.side}: ${title}`}
      custom={heading} variants={moves} initial="in" animate="at" exit="out" transition={wide ? TILE : spring}
      {...(wide ? {} : { drag: 'x' as const, dragDirectionLock: true, dragConstraints: { left: 0, right: 0 }, dragElastic: { left: way?.next ? 0.5 : 0.08, right: 0.7 }, dragListener: false, dragControls: drag, onDragEnd: onEnd })}
      onPointerDown={(e) => { if (!wide && !(e.target as Element).closest('button, textarea, a')) drag.start(e) }}>
      <header className="nx-talk-head">
        {!wide && <button className="nx-find-btn nx-talk-back" aria-label={t.back} onClick={() => showTalk(talk.id, false)}><Icon name="chevron" dir="left" /></button>}
        <span className={`nx-talk-title${quiet ? ' quiet' : ''}`} title={title}>{title}</span>
        {way && way.of > 1 && <span className="nx-talk-dots" aria-label={`${way.at + 1} / ${way.of}`}>{Array.from({ length: way.of }, (_, i) => <i key={i} className={i === way.at ? 'on' : ''} />)}</span>}
        {wide && <button className="nx-find-btn" aria-label={t.shrink} title={t.shrink} onClick={() => showTalk(talk.id, false)}><Icon name="minus" /></button>}
        <button className="nx-find-btn" aria-label={t.drop} title={t.drop} onClick={() => dropTalk(talk.id)}><Icon name="close" /></button>
      </header>
      <div className="nx-talk-body" ref={body}>
        {talk.quote && <blockquote className="nx-talk-quote">{talk.quote}</blockquote>}
        {talk.turns.map((x, i) => (
          <div key={i} className={`nx-talk-turn ${x.who}${x.kind ? ` ${x.kind}` : ''}`}>
            <span className="who">{x.who === 'you' ? t.you : 'weevboss'}</span>
            <p>{x.text}</p>
          </div>
        ))}
        {waiting && <div className="nx-talk-turn boss working"><WorkingMark author="weevboss" /></div>}
        {(talk.turns.length > 0 || talk.quote) && (
          <p className="nx-talk-hand">
            {t.handA}<button type="button" className="living lk-preview" disabled={handing} onClick={() => void handOff()}>{t.handOff}</button>{t.handB}
          </p>
        )}
      </div>
      <form className="nx-talk-field" onSubmit={(e) => { e.preventDefault(); void ask() }}>
        <textarea ref={field} rows={1} value={draft} placeholder={t.sidePh} aria-label={t.sidePh} enterKeyHint="send"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask() }
            if (e.key === 'Escape') showTalk(talk.id, false)
          }} />
        <button type="submit" className="nx-talk-send" aria-label={t.send} disabled={!draft.trim() || waiting}><Icon name="arrow" /></button>
      </form>
    </motion.section>
  )
}
