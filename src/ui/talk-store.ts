// Talks on the device (shared/talks.ts). A talk rides whole in its For you item, so the card (talk-card.tsx) draws
// from the stream; this store only keeps what the device knows ahead of it:
// - the talk as the server last answered a call of this device (a line said, an action, a wrap-up), until the stream
//   has caught up;
// - the lines the person just sent, shown at once as stand-ins and paired with the server's copies so none shows twice;
// - the mental age (one for every card, changed here before the server knows) and each talk's telling per age.
import { useSyncExternalStore } from 'react'
import { ACTION_KINDS, AGE_DEFAULT, clampAge, tellingDraftKey, type Talk, type TalkAct, type TalkLine, type TalkOption, type TalkSay, type TalkTelling } from '../../shared/talks.ts'
import type { ForYouItem } from '../../shared/foryou.ts'
import { ApiError, api } from '../api'
import { tr } from '../i18n'
import M from '../i18n/talks'
import { syncDraft } from './convo/drafts'
import { keepInStream, leaveStream } from './foryou-store'
import { noteEnded } from './talk-ended'

/** A line of the person on its way: shown at once, until the server's copy is in the talk. */
export interface StandIn {
  /** Its key in the thread (the server's copy takes it over: the same bubble, never drawn twice). */
  key: string
  text: string
  /** The talk's lines when it was sent: its copy is none of them. */
  known: ReadonlySet<string>
}

export interface TalkLocal {
  /** The talk as the server last answered this device, fresher than the stream's until the stream has it. */
  talk: Talk | null
  pending: StandIn[]
  /** Server line → the stand-in it took the place of (its key in the thread). */
  alias: Record<string, string>
  /** Lines sent whose answer is not back yet. */
  saying: number
  /** When the first of them left (the line at work says since when). */
  since: number
  /** The recap is being written. */
  wrapping: boolean
  /** An action (or the talk) is on its way to weevboss. */
  acting: '' | 'action' | 'boss'
  /** One calm line when something did not get through. */
  error: string
  /** Words given back to the field after a failed send (n changes with each). */
  back: { text: string; n: number } | null
}

const EMPTY: TalkLocal = { talk: null, pending: [], alias: {}, saying: 0, since: 0, wrapping: false, acting: '', error: '', back: null }

const locals = new Map<string, TalkLocal>()
const listeners = new Set<() => void>()
let rev = 0
const emit = () => { rev++; for (const l of listeners) l() }
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))
const local = (id: string) => locals.get(id) ?? EMPTY
function patch(id: string, p: Partial<TalkLocal>) {
  locals.set(id, { ...local(id), ...p })
  emit()
}

/** What the device knows of this talk ahead of the stream. */
export const useTalkLocal = (id: string) => useSyncExternalStore(subscribe, () => local(id), () => local(id))

// ------------------------------------------------------------------ pure helpers (tested)

/** The fresher of the stream's talk and the one the server last answered this device with. Lines only ever get
 *  added, so the one that holds the other's last line is the newer; an ended talk beats an open one. */
export function freshTalk(item: Talk, mine: Talk | null): Talk {
  if (!mine || mine.id !== item.id || item.state !== 'open') return item
  if (mine.state !== 'open') return mine
  const last = mine.lines?.at(-1)
  if (!last) return item
  return item.lines?.some((l) => l.id === last.id) ? item : mine
}

/** The server may clip a long line: the same words, as far as the shorter goes. */
const sameWords = (a: string, b: string) => { const x = a.trim(), y = b.trim(); return x === y || (y.length >= 200 && x.startsWith(y)) || (x.length >= 200 && y.startsWith(x)) }

/** Stand-ins against the talk's lines: each one whose copy the server now holds is paired with it (`alias`: that
 *  line takes the stand-in's key), the others still wait. */
export function pairStandIns(lines: readonly TalkLine[], pending: readonly StandIn[], alias: Record<string, string> = {}): { waiting: StandIn[]; alias: Record<string, string> } {
  const out = { ...alias }
  const taken = new Set(Object.keys(out))
  const waiting: StandIn[] = []
  for (const p of pending) {
    const copy = lines.find((l) => l.who === 'you' && !p.known.has(l.id) && !taken.has(l.id) && sameWords(p.text, l.text))
    if (!copy) { waiting.push(p); continue }
    taken.add(copy.id)
    out[copy.id] = p.key
  }
  return { waiting, alias: out }
}

// ------------------------------------------------------------------ the stream and the server's answers

/** The stream brought this talk (its card drew, or its item changed): what the device held ahead of it is dropped
 *  once the stream has it; its telling and the person's age are noted. */
export function streamTalk(talk: Talk) {
  const cur = local(talk.id)
  if (cur.talk && freshTalk(talk, cur.talk) === talk) patch(talk.id, { talk: null })
  if (talk.telling) keepTelling(talk.id, talk.telling)
  streamAge(talk.age)
  if (talk.thinking && talk.state === 'open') watch(talk.id)
}

function adopt(talk: Talk) {
  patch(talk.id, { talk })
  if (talk.telling) keepTelling(talk.id, talk.telling)
  if (talk.thinking && talk.state === 'open') watch(talk.id)
}

/** A talk that ended under the person's eyes stays in the stream for this visit, as it ended. */
function ended(item: ForYouItem, talk: Talk) {
  if (talk.state !== 'settled') return
  noteEnded(talk.id)
  keepInStream({ ...item, talk })
}

/** The team writes a line nobody is waiting on with an open call (a next move's proposal, an answer asked from
 *  another device): the stream's next item brings it; should that item be late, the talk is asked again. */
const watched = new Set<string>()
function watch(id: string, tries = 0) {
  if (tries === 0) { if (watched.has(id)) return; watched.add(id) }
  setTimeout(() => {
    if (local(id).saying || tries > 40) return void watched.delete(id)
    void api.talk(id).then((talk) => {
      if (!talk?.thinking) { watched.delete(id); if (talk) patch(id, { talk }) } else watch(id, tries + 1)
    }, () => void watched.delete(id))
  }, 4000)
}

const words = (e: unknown, fallback: string) => (e instanceof ApiError && e.message ? e.message : fallback)

let seq = 0
/** The person wrote (or dictated) a line: shown at once, the team's answer follows (its words on the event stream).
 *  Several may be on their way: the server answers them in turn. A failed one gives its words back. */
export async function sayInTalk(item: ForYouItem, say: TalkSay): Promise<void> {
  const base = item.talk
  const text = say.text.trim()
  if (!base || !text) return
  const id = base.id
  const cur = local(id)
  const now = freshTalk(base, cur.talk)
  if (now.state !== 'open' || cur.wrapping || cur.acting) return void patch(id, { back: { text, n: ++seq } })
  const mine: StandIn = { key: `pending-${++seq}`, text, known: new Set((now.lines ?? []).map((l) => l.id)) }
  patch(id, { pending: [...cur.pending, mine], saying: cur.saying + 1, since: cur.saying ? cur.since : Date.now(), error: '', back: null })
  try {
    const talk = await api.talkSay(id, { ...say, text })
    const l = local(id)
    // Its copy is in the answer: the line keeps the stand-in's place and key.
    const { alias } = pairStandIns(talk.lines ?? [], l.pending.filter((p) => p.key === mine.key), l.alias)
    patch(id, { talk, alias, pending: l.pending.filter((p) => p.key !== mine.key), saying: Math.max(0, l.saying - 1) })
    if (talk.telling) keepTelling(id, talk.telling)
    ended(item, talk)
  } catch (e) {
    const l = local(id)
    patch(id, { pending: l.pending.filter((p) => p.key !== mine.key), saying: Math.max(0, l.saying - 1), error: words(e, tr(M).notReached), back: { text, n: ++seq } })
  }
}

/** A fast exit: the action (or the whole talk) goes to weevboss; the talk ends there, in its card. */
export async function actInTalk(item: ForYouItem, act: TalkAct): Promise<void> {
  const id = item.talk?.id
  if (!id) return
  const cur = local(id)
  if (cur.wrapping || cur.acting) return
  patch(id, { acting: act.to, error: '' })
  try {
    const talk = await api.talkAct(id, act)
    patch(id, { talk, acting: '' })
    ended(item, talk)
  } catch (e) {
    patch(id, { acting: '', error: words(e, tr(M).notDone) })
  }
}

/** A choice of the card tapped (a fork's path, an agreement's option). On a topic an agent brought it is an action:
 *  it goes to weevboss at once. Otherwise it is said, as if written. */
export function chooseInTalk(item: ForYouItem, o: TalkOption): Promise<void> {
  if (item.talk && !o.setting && ACTION_KINDS.includes(item.talk.kind)) return actInTalk(item, { to: 'action', text: o.label })
  return sayInTalk(item, { text: o.label, via: 'text', option: o.id })
}

/** Wrap up: what is kept is written down (the project's docs, the requests); the talk's last line says it. */
export async function settleTalk(item: ForYouItem): Promise<void> {
  const id = item.talk?.id
  if (!id) return
  const cur = local(id)
  if (cur.wrapping || cur.acting) return
  patch(id, { wrapping: true, error: '' })
  try {
    const talk = await api.talkSettle(id)
    patch(id, { talk, wrapping: false })
    ended(item, talk)
  } catch (e) {
    patch(id, { wrapping: false, error: words(e, tr(M).notDone) })
  }
}

/** « Not now »: the card leaves the stream at once (the server keeps the topic); back if the server did not take it. */
export async function laterTalk(item: ForYouItem): Promise<void> {
  if (!item.talk) return
  leaveStream(item.id)
  try { await api.talkLater(item.talk.id) } catch { leaveStream(item.id, true) }
}

/** The card stayed under the person's eyes: said once per talk (a next move gets its proposal written then). */
const seenOnce = new Set<string>()
export function seenTalk(talk: Talk) {
  if (talk.opened || talk.state !== 'open' || seenOnce.has(talk.id)) return
  seenOnce.add(talk.id)
  void api.talkOpen(talk.id).then((t) => { if (t?.id === talk.id) adopt(t) }, () => undefined)
}

/** The person is about to write in this talk, or opened the dial over it: the model may be started ahead. */
export function warmTalk(id: string) {
  void api.talkWarm(id).catch(() => undefined)
}

/** The words given back are in the field now: given once. */
export function tookBack(id: string) {
  if (local(id).back) patch(id, { back: null })
}

/** The calm line was read (the person writes again). */
export function clearTalkError(id: string) {
  if (local(id).error) patch(id, { error: '' })
}

// ------------------------------------------------------------------ the mental age

/** The age the server last gave (every card carries it). */
let serverAge: number | undefined
/** The age chosen here, ahead of the server: shown on every card at once. */
let chosen: number | null = null
/** Until when a card still carrying the age from before the choice is not believed over it. */
let chosenUntil = 0
/** The dial is under the finger: the number follows, nothing is asked yet. */
let moving = false
/** The person changed the age in this tab: a card then steps back while it is told again. */
let touched = false
let sent: number | undefined

export interface AgeView {
  /** The number every card shows. */
  age: number
  /** Under the finger: not chosen yet. */
  moving: boolean
  touched: boolean
}
let ageView: AgeView = { age: AGE_DEFAULT, moving: false, touched: false }
function ageChanged() {
  const next: AgeView = { age: chosen ?? serverAge ?? AGE_DEFAULT, moving, touched }
  if (next.age === ageView.age && next.moving === ageView.moving && next.touched === ageView.touched) return
  ageView = next
  emit()
}
export const useAge = (): AgeView => useSyncExternalStore(subscribe, () => ageView, () => ageView)

/** A card of the stream says the person's age. */
export function streamAge(age: number | undefined) {
  if (age === undefined) return
  const a = clampAge(age)
  // A stream fetched just before the choice still carries the age from before it.
  const ahead = chosen !== null && a !== chosen && (moving || Date.now() < chosenUntil)
  serverAge = a
  if (!ahead) chosen = null
  ageChanged()
}

/** The dial moves under the finger (or a key): every card shows the number at once. */
export function moveAge(age: number) {
  chosen = clampAge(age)
  moving = true
  touched = true
  ageChanged()
}

/** The finger let go: this is the person's age now, for every talk. One call per choice. */
export function commitAge() {
  if (!moving) return
  moving = false
  const age = chosen ?? serverAge ?? AGE_DEFAULT
  chosenUntil = Date.now() + 20_000
  ageChanged()
  if (age === (sent ?? serverAge)) return
  sent = age
  void api.talkAge(age).then(
    (r) => { if (chosen === age && !moving) { serverAge = clampAge(r?.age ?? age); ageChanged() } },
    // Not kept: nothing is said, the cards go back to the age the server holds.
    () => { if (sent === age) sent = undefined; if (chosen === age && !moving) { chosen = null; ageChanged() } },
  )
}

// ------------------------------------------------------------------ a talk told at an age

const told = new Map<string, Map<number, TalkTelling>>()
const flights = new Set<string>()
const failed = new Map<string, number>()
/** A telling that could not be written is not asked again for a while. */
const RETRY_MS = 60_000
const tk = (id: string, age: number) => `${id}:${age}`

function keepTelling(id: string, t: TalkTelling) {
  if (!t || typeof t.headline !== 'string' || typeof t.text !== 'string') return
  const age = clampAge(t.age)
  const of = told.get(id) ?? new Map<number, TalkTelling>()
  const had = of.get(age)
  if (had && had.headline === t.headline && had.text === t.text) return
  of.set(age, { ...t, age })
  told.set(id, of)
  emit()
}

/** The talk told at this age, when the device has it. */
export const tellingOf = (id: string, age: number): TalkTelling | undefined => told.get(id)?.get(age)
/** It is being written now (its words come on the event stream, under `telling:<talk id>`). */
export const tellingBusy = (id: string, age: number) => flights.has(tk(id, age))

/** Asks for the talk told at this age: once per talk and age. An answer that comes back after the age moved on is
 *  kept (the person may come back to it) and simply not shown. */
export function askTelling(id: string, age: number) {
  const k = tk(id, age)
  if (tellingOf(id, age) || flights.has(k) || Date.now() - (failed.get(k) ?? -RETRY_MS) < RETRY_MS) return
  flights.add(k)
  // What an earlier telling left under the key is not this one's beginning.
  syncDraft(tellingDraftKey(id), undefined)
  emit()
  void api.talkTelling(id, age).then(
    (t) => { if (t) keepTelling(id, { ...t, age }) },
    () => void failed.set(k, Date.now()),
  ).finally(() => {
    flights.delete(k)
    if (![...flights].some((f) => f.startsWith(`${id}:`))) syncDraft(tellingDraftKey(id), undefined)
    emit()
  })
}

/** Re-renders when anything of the talks changes (the tellings are read through tellingOf, tellingBusy). */
export const useTalksRev = () => useSyncExternalStore(subscribe, () => rev, () => rev)

/** Tests, and signing out: nothing kept. */
export function resetTalks() {
  locals.clear()
  watched.clear()
  seenOnce.clear()
  told.clear()
  flights.clear()
  failed.clear()
  serverAge = undefined
  chosen = null
  chosenUntil = 0
  moving = false
  touched = false
  sent = undefined
  ageView = { age: AGE_DEFAULT, moving: false, touched: false }
  emit()
}
