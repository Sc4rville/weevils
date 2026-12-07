// Talks on the device (shared/talks.ts): which talk's room is open, each talk as the server last sent it, the line the
// person just said (shown at once, before the team answers), and where they were in the room (kept per talk on the
// device, so coming back picks up mid-sentence). The room itself is src/ui/talk-room.tsx.
import { useSyncExternalStore } from 'react'
import type { Talk, TalkAct, TalkLine, TalkRole, TalkSay } from '../../shared/talks.ts'
import { api } from '../api'
import { tr } from '../i18n'
import M from '../i18n/talks'

export interface TalkView {
  talk: Talk | null
  /** The team is writing its answer (a line was said and is on its way). */
  thinking: boolean
  /** The recap is being written. */
  wrapping: boolean
  /** A calm word when something did not get through (shown in the room, never a red alert). */
  error: string
  /** Text given back after a failed send, so nothing said is lost. */
  draft: string
  /** An action (or the talk) is on its way to weevboss: the room is filling with colour. */
  acting: '' | 'action' | 'boss'
  /** The action on its way (shown in the colour while the server takes it). */
  actText: string
}

const EMPTY: TalkView = { talk: null, thinking: false, wrapping: false, error: '', draft: '', acting: '', actText: '' }

let openId: string | null = null
const views = new Map<string, TalkView>()
const listeners = new Set<() => void>()
const emit = () => { for (const l of listeners) l() }
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))
const view = (id: string) => views.get(id) ?? EMPTY
function patch(id: string, p: Partial<TalkView>) {
  views.set(id, { ...view(id), ...p })
  emit()
}

export const useOpenTalk = () => useSyncExternalStore(subscribe, () => openId, () => openId)
export const useTalk = (id: string) => useSyncExternalStore(subscribe, () => view(id), () => view(id))

/** A talk card tapped: the room opens at once with what the card knows, the whole talk follows. */
export function openTalk(id: string, card?: Talk | null) {
  openId = id
  if (card && !view(id).talk) views.set(id, { ...view(id), talk: card })
  emit()
  // The phone's back button (and the browser's) closes the room before it leaves For you.
  try { if (history.state?.talk !== id) history.pushState({ ...(history.state ?? {}), talk: id }, '') } catch { /* no history */ }
  void api.talkOpen(id).then((talk) => { patch(id, { talk, error: '' }); follow(id) }, () => api.talk(id).then((talk) => patch(id, { talk }), () => patch(id, { error: view(id).talk ? '' : tr(M).gone })))
}

/** While the team writes a line the person did not ask for (a next move's proposal, made when the room opens), the
 *  room asks again until it is there. */
function follow(id: string, tries = 0) {
  if (openId !== id || !view(id).talk?.thinking || tries > 30) return
  setTimeout(() => {
    if (openId !== id) return
    void api.talk(id).then((talk) => { if (!view(id).thinking) patch(id, { talk }); follow(id, tries + 1) }, () => undefined)
  }, 1500)
}

export function closeTalk() {
  if (!openId) return
  openId = null
  emit()
  try { if (history.state?.talk) history.back() } catch { /* no history */ }
}
if (typeof window !== 'undefined') addEventListener('popstate', () => { if (openId && history.state?.talk !== openId) { openId = null; emit() } })

/** For you left (the room's host unmounts): the room does not pop up again on the way back. */
export function forgetOpenTalk() {
  if (!openId) return
  openId = null
  emit()
}

/** Sets the talk aside: it leaves the stream (the server keeps it). */
export async function laterTalk(id: string) {
  closeTalk()
  try { await api.talkLater(id) } catch { /* it fades on its own anyway */ }
}

let seq = 0
/** The person said something (aloud or typed), or tapped an option: shown at once, the team's answer follows. */
export async function sayInTalk(id: string, say: TalkSay) {
  const text = say.text.trim()
  const cur = view(id)
  if (!text || !cur.talk || cur.thinking || cur.wrapping) return
  const mine: TalkLine = { id: `local:${++seq}`, who: 'you', text, at: Date.now(), via: say.via ?? 'text' }
  patch(id, { talk: { ...cur.talk, lines: [...cur.talk.lines, mine] }, thinking: true, error: '', draft: '' })
  try {
    const talk = await api.talkSay(id, { ...say, text })
    patch(id, { talk, thinking: false })
  } catch {
    const now = view(id).talk
    patch(id, { talk: now ? { ...now, lines: now.lines.filter((l) => l.id !== mine.id) } : now, thinking: false, error: tr(M).notReached, draft: text })
  }
}

/** A fast exit: the action (or the whole talk) goes to weevboss, a request in the ledger. The room fills with colour at
 *  once; if it did not get through, the colour leaves and a calm word says so. */
export async function actInTalk(id: string, act: TalkAct, fallback?: TalkSay) {
  const cur = view(id)
  if (!cur.talk || cur.thinking || cur.wrapping || cur.acting) return
  patch(id, { acting: act.to, actText: act.text ?? '', error: '' })
  try {
    const talk = await api.talkAct(id, act)
    patch(id, { talk, acting: '', actText: '' })
  } catch {
    // A server from before fast exits (not restarted yet): an option is then said, as it was.
    if (fallback) { patch(id, { acting: '', actText: '' }); return sayInTalk(id, fallback) }
    patch(id, { acting: '', actText: '', error: tr(M).notReached })
  }
}

/** Wrap up: the recap is written (the project's docs, the requests), then shown in the room. */
export async function settleTalk(id: string) {
  if (view(id).wrapping) return
  patch(id, { wrapping: true, error: '' })
  try {
    const talk = await api.talkSettle(id)
    patch(id, { talk, wrapping: false })
  } catch {
    patch(id, { wrapping: false, error: tr(M).notReached })
  }
}

export function resetTalks() {
  openId = null
  views.clear()
  emit()
}

// ------------------------------------------------------------------ the person's place in the room

/** Where the person was: the team line being said, and how many of its words were out. */
export interface TalkPlace { line: string; word: number }
const PLACE = (id: string) => `weevils-talk-place:${id}`

export function loadPlace(id: string): TalkPlace | null {
  try {
    const raw = JSON.parse(localStorage.getItem(PLACE(id)) ?? 'null') as TalkPlace | null
    return raw && typeof raw.line === 'string' && Number.isFinite(raw.word) ? raw : null
  } catch { return null }
}
export function savePlace(id: string, place: TalkPlace) {
  try { localStorage.setItem(PLACE(id), JSON.stringify(place)) } catch { /* no storage: it starts the line again */ }
}

// ------------------------------------------------------------------ pure helpers (tested)

/** Consecutive lines by the same speaker, under one label (never the same name twice in a row). */
export interface TalkRun { key: string; who: 'team' | 'you'; role?: TalkRole; lines: TalkLine[] }
export function runsOf(lines: readonly TalkLine[], talkRole: TalkRole): TalkRun[] {
  const out: TalkRun[] = []
  for (const l of lines) {
    const role = l.who === 'team' ? (l.role ?? talkRole) : undefined
    const last = out.at(-1)
    if (last && last.who === l.who && last.role === role) last.lines.push(l)
    else out.push({ key: l.id, who: l.who, role, lines: [l] })
  }
  return out
}

/** A line's words, as the room writes them one by one. */
export const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean)

/** Words a second when nothing is spoken: a calm reading pace. */
export const READ_WPS = 3.2
/** Words a second of the speech, used while a streamed clip has no known length yet. */
export const SPEAK_WPS = 2.6

/** How many words are out: with the speech, from where it is in the clip (its length known or not); without it, from
 *  the time since the line started at a reading pace. `from` words were already out (a line picked up mid-sentence). */
export function revealed(total: number, from: number, o: { audio?: { time: number; duration: number; ended: boolean }; elapsed?: number }): number {
  const left = Math.max(0, total - from)
  if (o.audio) {
    if (o.audio.ended) return total
    const share = Number.isFinite(o.audio.duration) && o.audio.duration > 0 ? o.audio.time / o.audio.duration : (o.audio.time * SPEAK_WPS) / Math.max(1, left)
    return Math.min(total, from + Math.ceil(Math.max(0, share) * left))
  }
  return Math.min(total, from + Math.floor(((o.elapsed ?? 0) / 1000) * READ_WPS) + 1)
}

/** The first team line not yet fully out, given the place kept on the device (every line before it is shown whole).
 *  No place: the first team line, from its first word. A place on a line that no longer exists: everything is out. */
export function pickUp(lines: readonly TalkLine[], place: TalkPlace | null): { index: number; word: number } {
  const firstTeam = lines.findIndex((l) => l.who === 'team')
  if (!place) return { index: firstTeam < 0 ? lines.length : firstTeam, word: 0 }
  const at = lines.findIndex((l) => l.id === place.line)
  if (at < 0) return { index: lines.length, word: 0 }
  const total = wordsOf(lines[at].text).length
  if (place.word < total) return { index: at, word: Math.max(0, place.word) }
  const next = lines.findIndex((l, i) => i > at && l.who === 'team')
  return { index: next < 0 ? lines.length : next, word: 0 }
}

// ------------------------------------------------------------------ the room's voice

/** The room's own audio element, unlocked by the tap that opens a talk (a phone plays nothing without a gesture). */
let audio: HTMLAudioElement | null = null
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='
export function talkAudio(): HTMLAudioElement | null {
  if (audio || typeof Audio === 'undefined') return audio
  try { audio = new Audio() } catch { return null }
  return audio
}
export function unlockTalkAudio() {
  const a = talkAudio()
  if (!a || a.src) return
  a.src = SILENT
  try { void a.play()?.catch(() => undefined) } catch { /* no audio here */ }
}
