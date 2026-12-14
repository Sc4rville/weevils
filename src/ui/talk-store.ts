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
import AM from '../i18n/app'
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

/** A line sent whose call is still open (the server holds it open for the whole answer). */
export interface Flight {
  /** Its stand-in's key. */
  key: string
  /** The talk's lines when it left: its answer is none of them. */
  known: ReadonlySet<string>
  /** How many lines of the team must land for it to be answered: its own, and one for each line sent before it that
   *  was still unanswered then (the server answers them in turn). */
  need: number
}

export interface TalkLocal {
  /** The talk as the server last answered this device, fresher than the stream's until the stream has it. */
  talk: Talk | null
  pending: StandIn[]
  /** Server line → the stand-in it took the place of (its key in the thread). */
  alias: Record<string, string>
  /** The lines sent whose call has not answered yet, oldest first. */
  flights: Flight[]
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

const EMPTY: TalkLocal = { talk: null, pending: [], alias: {}, flights: [], since: 0, wrapping: false, acting: '', error: '', back: null }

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

/** What the person wrote, tidied the way the server keeps it (server/talks.ts ownWords): line breaks stay, one blank
 *  line at most between two, runs of spaces and tabs become one space, none around a line break. */
export const tidyWords = (s: string) => s.replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()

/** The server's copy of a line says the same words: tidied alike, and a very long one cut short with « … ». */
function sameWords(mine: string, copy: string) {
  const x = tidyWords(mine), y = tidyWords(copy)
  return x === y || (y.endsWith('…') && y.length > 1 && x.startsWith(y.slice(0, -1).trimEnd()))
}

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

const answersSince = (lines: readonly TalkLine[], known: ReadonlySet<string>) => lines.reduce((n, l) => n + (l.who === 'team' && !known.has(l.id) ? 1 : 0), 0)

/** A line this device sent still waits for the team's answer. Not merely « its call is still open »: the server lands
 *  the answer in the talk first and only then works out what to offer under it, so the stream may hold the answer
 *  seconds before the call returns. */
export function awaitsAnswer(lines: readonly TalkLine[], flights: readonly Flight[]): boolean {
  return flights.some((f) => answersSince(lines, f.known) < f.need)
}

// ------------------------------------------------------------------ the stream and the server's answers

/** The stream brought this talk (its card drew, or its item changed): what the device held ahead of it is dropped
 *  once the stream has it; its telling and the person's age are noted. */
export function streamTalk(talk: Talk) {
  streamed.set(talk.id, talk)
  const cur = local(talk.id)
  if (cur.talk && freshTalk(talk, cur.talk) === talk) patch(talk.id, { talk: null })
  if (talk.telling) keepTelling(talk.id, talk.telling)
  streamAge(talk.age)
  if (talk.thinking && talk.state === 'open') watch(talk.id)
}

/** The talk as the stream last brought it: what a call that failed is checked against. */
const streamed = new Map<string, Talk>()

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
    if (local(id).flights.length || tries > 40) return void watched.delete(id)
    void api.talk(id).then((talk) => {
      if (!talk?.thinking) { watched.delete(id); if (talk) patch(id, { talk }) } else watch(id, tries + 1)
    }, () => void watched.delete(id))
  }, 4000)
}

/** The server's own sentence when it gave one (a refusal written for the person: « This talk is over. »), else the
 *  card's. The app's generic words for a failed call are a toast's, not a line of the card. */
const words = (e: unknown, fallback: string) => (e instanceof ApiError && e.message && e.message !== tr(AM).failed(e.status) ? e.message : fallback)

/** How long a failed send waits to learn whether the server has the line after all. */
const HELD_ASK_MS = 4000
const holds = (talk: Talk | null | undefined, mine: StandIn) => !!talk && pairStandIns(talk.lines ?? [], [mine]).waiting.length === 0

/** The call of a line failed. It is held open for the whole answer, so a phone that slept or a proxy that cut it loses
 *  the call while the server has the line and is answering: the talk that holds its copy, when one does. Looked for
 *  in what the device already knows, else asked once. */
async function heldBy(id: string, mine: StandIn): Promise<Talk | null> {
  const known = () => [streamed.get(id), local(id).talk].find((t) => holds(t, mine)) ?? null
  const had = known()
  if (had) return had
  const asked = await Promise.race([api.talk(id).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), HELD_ASK_MS))])
  return holds(asked, mine) ? asked : known()
}

let seq = 0
/** The person wrote (or dictated) a line, or tapped a choice: shown at once, the team's answer follows (its words on
 *  the event stream). Several may be on their way: the server answers them in turn. A line that did not reach the
 *  server gives its words back; a choice simply stands to be tapped again. */
export async function sayInTalk(item: ForYouItem, say: TalkSay): Promise<void> {
  const base = item.talk
  const text = say.text.trim()
  if (!base || !text) return
  const id = base.id
  const cur = local(id)
  const now = freshTalk(base, cur.talk)
  if (now.state !== 'open' || cur.wrapping || cur.acting) { if (!say.option) patch(id, { back: { text, n: ++seq } }); return }
  const known = new Set((now.lines ?? []).map((l) => l.id))
  const mine: StandIn = { key: `pending-${++seq}`, text, known }
  const flight: Flight = { key: mine.key, known, need: 1 + cur.flights.filter((f) => answersSince(now.lines ?? [], f.known) < f.need).length }
  patch(id, { pending: [...cur.pending, mine], flights: [...cur.flights, flight], since: cur.flights.length ? cur.since : Date.now(), error: '', back: null })
  const landed = () => { const l = local(id); return { pending: l.pending.filter((p) => p.key !== mine.key), flights: l.flights.filter((f) => f.key !== mine.key) } }
  try {
    const talk = await api.talkSay(id, { ...say, text })
    // Its copy is in the answer: the line keeps the stand-in's place and key.
    const { alias } = pairStandIns(talk.lines ?? [], [mine], local(id).alias)
    patch(id, { talk, alias, ...landed() })
    if (talk.telling) keepTelling(id, talk.telling)
    ended(item, talk)
  } catch (e) {
    const holder = await heldBy(id, mine)
    if (holder) {
      // The team has the line: it stays, nothing is said, and the answer comes by the stream (asked for if it is late).
      const l = local(id)
      const { alias } = pairStandIns(holder.lines ?? [], [mine], l.alias)
      patch(id, { alias, ...landed(), ...(freshTalk(holder, l.talk) === holder && holder !== streamed.get(id) ? { talk: holder } : {}) })
      if (holder.state === 'open') watch(id)
      else ended(item, holder)
      return
    }
    // A choice has no words to give back: it is there to tap again.
    patch(id, { ...landed(), error: words(e, say.option ? tr(M).notDone : tr(M).notReached), back: say.option ? null : { text, n: ++seq } })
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
/** The age on its way to the server, until its call answers: let go on the same one again, nothing more is sent. */
let sending: number | undefined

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

/** The choice is made (the finger let go, or nothing moved for a moment): this is the person's age now, for every
 *  talk. One call per choice, none when the server holds that age already. */
export function commitAge() {
  if (!moving) return
  moving = false
  const age = chosen ?? serverAge ?? AGE_DEFAULT
  chosenUntil = Date.now() + 20_000
  ageChanged()
  if (age === (sending ?? serverAge)) return
  sending = age
  void api.talkAge(age).then(
    (r) => {
      if (sending === age) sending = undefined
      // What the server holds now, whatever the dial did meanwhile: the next choice is compared with it.
      serverAge = clampAge(r?.age ?? age)
      ageChanged()
    },
    // Not kept: nothing is said, the cards go back to the age the server holds.
    () => { if (sending === age) sending = undefined; if (chosen === age && !moving) { chosen = null; ageChanged() } },
  )
}

// ------------------------------------------------------------------ a talk told at an age

const told = new Map<string, Map<number, TalkTelling>>()
const flights = new Set<string>()
const failed = new Map<string, number>()
/** The age asked last for each talk: the one whose words the server sends under the talk's telling key. */
const asked = new Map<string, number>()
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
/** It could not be written, and was not asked again since: the card keeps the words it has. */
export const tellingFailed = (id: string, age: number) => failed.has(tk(id, age))

/** Asks for the talk told at this age: once per talk and age. An answer that comes back after the age moved on is
 *  kept (the person may come back to it) and simply not shown. */
export function askTelling(id: string, age: number) {
  const k = tk(id, age)
  if (tellingOf(id, age)) return
  if (flights.has(k)) {
    if (asked.get(id) === age) return
    // Back on an age still being written, after another was asked for this talk: the server's key follows the age
    // asked last, so it is asked again (it joins the same write and gives the key back to this age's words).
    asked.set(id, age)
    syncDraft(tellingDraftKey(id), undefined)
    emit()
    void api.talkTelling(id, age).then((t) => { if (t) keepTelling(id, { ...t, age }) }, () => undefined)
    return
  }
  if (Date.now() - (failed.get(k) ?? -RETRY_MS) < RETRY_MS) return
  failed.delete(k)
  flights.add(k)
  asked.set(id, age)
  // What an earlier telling left under the key is not this one's beginning.
  syncDraft(tellingDraftKey(id), undefined)
  emit()
  void api.talkTelling(id, age).then(
    (t) => { if (t) keepTelling(id, { ...t, age }) },
    () => void failed.set(k, Date.now()),
  ).finally(() => {
    flights.delete(k)
    if (![...flights].some((f) => f.startsWith(`${id}:`))) { asked.delete(id); syncDraft(tellingDraftKey(id), undefined) }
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
  asked.clear()
  streamed.clear()
  serverAge = undefined
  chosen = null
  chosenUntil = 0
  moving = false
  touched = false
  sending = undefined
  ageView = { age: AGE_DEFAULT, moving: false, touched: false }
  emit()
}
