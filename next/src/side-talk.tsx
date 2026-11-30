// Side talks (docs/next-interaction.md « follow, find, talk aside »): a small conversation with weevboss beside its
// thread, to think something through without filling the thread, as Raycast's quick chat or a side chat do. Started
// from the « + » under the menu, or from « discuss » in the explain bar with the selected text quoted on top. On a phone
// it rises as a sheet over the thread, one at a time; on a computer it sits at the bottom right, up to three side by
// side. Shrunk, it waits as a small square under the « + ». Its answers come from the explain bar's quick model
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

/** A phone shows one talk at a time; a computer up to three side by side. */
const room = () => (typeof matchMedia !== 'undefined' && matchMedia('(min-width: 760px) and (pointer: fine)').matches ? 3 : 1)

/** Open it, shrinking the oldest open ones beyond what the screen holds. */
export function showTalk(id: string, open = true) {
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
export const dropTalk = (id: string) => save(talks.filter((x) => x.id !== id))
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

/** The visible part of the screen, above a phone's keyboard. */
function useKeyboardRoom() {
  const [v, setV] = useState({ h: typeof innerHeight === 'number' ? innerHeight : 800, below: 0 })
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const read = () => setV({ h: vv.height, below: Math.max(0, innerHeight - vv.height - vv.offsetTop) })
    read()
    vv.addEventListener('resize', read)
    vv.addEventListener('scroll', read)
    return () => { vv.removeEventListener('resize', read); vv.removeEventListener('scroll', read) }
  }, [])
  return v
}

/** How far from the bottom the box to write in starts (weevboss's, or a page's): a window stands above it, never on it. */
function useComposerRoom(on: boolean): number {
  const [h, setH] = useState(150)
  useEffect(() => {
    if (!on) return
    const read = () => {
      const tops = [...document.querySelectorAll('.nx-composer, .nx-stage .page-foot')].map((el) => el.getBoundingClientRect()).filter((r) => r.height > 0).map((r) => r.top)
      setH(tops.length ? Math.max(0, Math.round(innerHeight - Math.min(...tops))) : 0)
    }
    read()
    const ro = new ResizeObserver(read)
    document.querySelectorAll('.nx-composer, .nx-stage .page-foot').forEach((el) => ro.observe(el))
    const mo = new MutationObserver(() => { ro.disconnect(); document.querySelectorAll('.nx-composer, .nx-stage .page-foot').forEach((el) => ro.observe(el)); read() })
    mo.observe(document.body, { childList: true, subtree: true })
    addEventListener('resize', read)
    return () => { ro.disconnect(); mo.disconnect(); removeEventListener('resize', read) }
  }, [on])
  return h
}

/** Every open talk: a sheet on a phone, windows at the bottom right on a computer. */
export function SideTalks() {
  const list = useTalks()
  const open = list.filter((x) => x.open).sort((a, b) => a.at - b.at)
  const wide = room() > 1
  const kb = useKeyboardRoom()
  const foot = useComposerRoom(wide && open.length > 0) + 12
  return (
    <>
      <AnimatePresence>
        {!wide && open.length > 0 && <motion.div key="veil" className="nx-talk-veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => showTalk(open[0].id, false)} />}
      </AnimatePresence>
      <AnimatePresence>
        {open.map((x, i) => (
          <TalkPanel key={x.id} talk={x} wide={wide}
            style={wide ? { right: 16 + (open.length - 1 - i) * 376, bottom: foot, height: `min(520px, calc(100vh - ${foot + 80}px))` } : { maxHeight: Math.min(kb.h * 0.82, kb.h - 48), bottom: kb.below }} />
        ))}
      </AnimatePresence>
    </>
  )
}

function TalkPanel({ talk, wide, style }: { talk: Talk; wide: boolean; style: React.CSSProperties }) {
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
  // A phone's sheet follows the finger from its head only (the talk inside scrolls as usual); pulled down far enough,
  // or flung, it shrinks to its square.
  const drag = useDragControls()
  const onEnd = (_: unknown, i: PanInfo) => { if (i.offset.y > 120 || i.velocity.y > 600) showTalk(talk.id, false) }

  return (
    <motion.section className={`nx-talk ${wide ? 'wide' : 'sheet'}`} style={style} role="dialog" aria-label={`${t.side}: ${title}`}
      initial={wide ? { y: 40, opacity: 0 } : { y: '100%' }} animate={{ y: 0, opacity: 1 }} exit={wide ? { y: 40, opacity: 0 } : { y: '100%' }} transition={spring}
      {...(wide ? {} : { drag: 'y' as const, dragConstraints: { top: 0, bottom: 0 }, dragElastic: { top: 0, bottom: 0.6 }, dragListener: false, dragControls: drag })}
      onDragEnd={onEnd}>
      <header className="nx-talk-head" onPointerDown={(e) => { if (!wide && !(e.target as Element).closest('button')) drag.start(e) }}>
        {!wide && <span className="nx-talk-grip" aria-hidden />}
        <span className="nx-talk-title">{title}</span>
        <button className="nx-find-btn" aria-label={t.shrink} onClick={() => showTalk(talk.id, false)}><Icon name="minus" /></button>
        <button className="nx-find-btn" aria-label={t.drop} onClick={() => dropTalk(talk.id)}><Icon name="close" /></button>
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
