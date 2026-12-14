// The words being written, as fresh as the event stream brings them (server/draft-stream.ts): weevboss's draft
// (« main »), a side talk's (« side:<talk id> »), the devil model's answer (« devil:<message id> »). A tiny store outside
// React state: a delta re-renders only the bubble that reads its key, never the whole app.
//
// Two sources meet here. The stream's deltas, each cut against the text the stream already gave (base); and the
// snapshot, still the source of truth, which may be ahead (the stream holds back the word being written) or behind (a
// snapshot fetched a moment before the last deltas). What is shown is the freshest of the two that agree.
import { useCallback, useSyncExternalStore } from 'react'
import type { Snapshot } from '../../../shared/api.ts'

export type DraftDelta = { k: string; base: number; add: string }

/** How long the stream's copy of a finished draft is kept. */
const FORGET_MS = 30_000

type Entry = {
  /** The text as the stream gave it, delta after delta (its own copy: a snapshot never changes it). */
  sent?: string
  /** What is shown: the stream's text or the snapshot's, the freshest. */
  held?: string
}

const entries = new Map<string, Entry>()
const listeners = new Map<string, Set<() => void>>()

function set(k: string, e: Entry) {
  const before = entries.get(k)?.held
  if (e.sent === undefined && e.held === undefined) entries.delete(k)
  else entries.set(k, e)
  if (before !== e.held) for (const fn of listeners.get(k) ?? []) fn()
}

/** A delta from the stream. Taken when its base is the length of the text the stream gave so far, or 0 (the whole text
 *  anew); otherwise refused (a gap: the next snapshot fills it). Returns whether it was taken. */
export function applyDelta({ k, base, add }: DraftDelta): boolean {
  const e = entries.get(k) ?? {}
  let sent: string
  if (base === 0) sent = add
  else if (e.sent !== undefined && base === e.sent.length) sent = e.sent + add
  else return false
  const held = e.held
  // The stream catches up with the snapshot or passes it: shown. The snapshot still ahead (the word being written,
  // held back by the stream): kept. The two disagree (a secret masked since, a draft rewritten): the stream, newer.
  const show = held === undefined || sent.startsWith(held) || !held.startsWith(sent) ? sent : held
  set(k, { sent, held: show })
  return true
}

/** The data of an `event: draft`, as it comes; anything malformed is ignored. */
export function applyDraftEvent(data: string): boolean {
  try {
    const d = JSON.parse(data) as Partial<DraftDelta>
    if (typeof d?.k !== 'string' || typeof d.base !== 'number' || typeof d.add !== 'string' || d.base < 0) return false
    return applyDelta({ k: d.k, base: d.base, add: d.add })
  } catch {
    return false
  }
}

/** A snapshot's draft for key k: it replaces the one shown when longer, or when it does not lead to it (a newer text);
 *  undefined: the draft is over, nothing shown. The stream's own copy stays: its next delta still fits. */
export function syncDraft(k: string, text: string | undefined) {
  const e = entries.get(k) ?? {}
  const held = e.held
  if (text === undefined) {
    // Over. The stream's copy stays a moment (a snapshot fetched before the draft began may land after its first
    // deltas: the next one must still fit), then the key is forgotten: nothing piles up over days.
    set(k, { sent: e.sent })
    if (e.sent !== undefined) setTimeout(() => { if (entries.get(k)?.held === undefined) entries.delete(k) }, FORGET_MS)
    return
  }
  if (held === undefined || text.length > held.length || !held.startsWith(text)) set(k, { ...e, held: text })
}

/** Every draft a snapshot carries, synced at once: weevboss's, the side talks', the devil model's answer under way.
 *  A key it no longer carries is over. */
export function syncSnapshot(s: Pick<Snapshot, 'mainDraft' | 'sideTalks' | 'sessionTalks' | 'main' | 'devil'>) {
  const now = new Map<string, string>()
  if (s.mainDraft !== undefined) now.set('main', s.mainDraft)
  for (const t of [...(s.sideTalks ?? []), ...(s.sessionTalks ?? [])]) if (t.draft !== undefined) now.set(`side:${t.id}`, t.draft)
  if (s.devil?.working) {
    const m = [...s.main].reverse().find((x) => x.devil && x.role === 'assistant')
    if (m) now.set(`devil:${m.id}`, m.text)
  }
  for (const k of [...entries.keys()]) if (!now.has(k) && /^(?:main$|side:|devil:)/.test(k)) syncDraft(k, undefined)
  for (const [k, text] of now) syncDraft(k, text)
}

/** Everything forgotten (signed out, tests). */
export function resetDrafts() {
  for (const k of [...entries.keys()]) set(k, {})
}

/** The text shown now for key k (undefined: none held). */
export const heldDraft = (k: string) => entries.get(k)?.held

/** The freshest words of the draft under key k. snapshotText is what the snapshot the view draws carries for it:
 *  undefined there means no draft (none started yet, or over), whatever the stream holds. */
export function useDraft(k: string, snapshotText: string | undefined): string | undefined {
  const subscribe = useCallback((fn: () => void) => {
    const set = listeners.get(k) ?? new Set()
    set.add(fn)
    listeners.set(k, set)
    return () => {
      set.delete(fn)
      if (!set.size) listeners.delete(k)
    }
  }, [k])
  const held = useSyncExternalStore(subscribe, () => heldDraft(k), () => undefined)
  return freshest(held, snapshotText)
}

/** The fresher of what the store holds and what the snapshot carries (pure: what useDraft returns). */
export function freshest(held: string | undefined, snapshotText: string | undefined): string | undefined {
  if (snapshotText === undefined) return undefined
  if (held === undefined) return snapshotText
  return held.startsWith(snapshotText) || !snapshotText.startsWith(held) ? held : snapshotText
}
