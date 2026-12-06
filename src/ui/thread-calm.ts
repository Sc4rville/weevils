// A thread that reads like a chat, at every time scale (2026-12-07, after « weevboss » over every bubble and a night of
// separate bubbles every morning):
// - a name over a message only when the author changes (src/ui/bits.tsx Messages: speakers);
// - messages close in time read as one moment; after a pause, one quiet time over the next one (timeLabel);
// - in weevboss's thread, what piled up while the person was away (presence.ts) is one card: a few words of what
//   happened, the messages one tap away (folds). Never what they read as it came, never their own words, never a
//   message that waits for them (a button to tap).
import type { Message } from '../../shared/api.ts'
import { locale, type Lang } from '../../shared/i18n.ts'
import type { Span } from './presence'

/** What weevboss says this soon after a message of yours is the conversation: you just wrote, you are there. */
export const AFTER_YOU_MS = 10 * 60_000
/** From this many messages that piled up, one card. */
export const FOLD_MIN = 3
/** A pause this long puts the time over the next message. */
export const PAUSE_MS = 30 * 60_000
/** The device clock and the server's may differ a little. */
const SLACK_MS = 60_000

export type Fold = {
  /** Its messages' ids, the summary's handle (server/thread-digest.ts) and the card's. */
  key: string
  /** The message the card stands in place of (the first one it holds). */
  first: string
  /** Every message the card holds: what weevboss said, then weevils' own notices among them. */
  ids: string[]
  said: Message[]
  notices: Message[]
  from: number
  to: number
}

/** A message that waits for the person (a button to tap: a key, a sign-in): always in view, never folded. */
const waits = (m: Message) => !!m.chips?.length

const presentAt = (at: number, spans: readonly Span[]) => spans.some(([a, b]) => at >= a - SLACK_MS && at <= b + SLACK_MS)

/** The cards of weevboss's thread: each stretch of its messages that came while the person was away, when there are
 *  FOLD_MIN or more of them. A message of theirs, a stop, or one they saw come ends a stretch. */
export function folds(messages: readonly Message[], spans: readonly Span[]): Fold[] {
  const out: Fold[] = []
  let run: Message[] = []
  const flush = () => {
    const said = run.filter((m) => !m.notice && !waits(m))
    if (said.length >= FOLD_MIN) {
      const held = run.filter((m) => !waits(m))
      out.push({ key: said.map((m) => m.id).join('|'), first: held[0].id, ids: held.map((m) => m.id), said, notices: held.filter((m) => m.notice), from: held[0].at, to: held[held.length - 1].at })
    }
    run = []
  }
  let you = -Infinity
  for (const m of messages) {
    if (m.role === 'user' || m.stopped) {
      flush()
      if (m.role === 'user') you = m.at
      continue
    }
    if (m.role === 'event' || m.aside) continue
    if (m.at - you <= AFTER_YOU_MS || presentAt(m.at, spans)) {
      flush()
      continue
    }
    run.push(m)
  }
  flush()
  return out
}

const dayOf = (t: number) => {
  const d = new Date(t)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/** The time over a message after a pause: « 8:06 AM » today, « Yesterday 11:19 PM », « Sat 1:57 AM » this week, then
 *  « Dec 5, 1:57 AM ». */
export function timeLabel(at: number, now: number, lang: Lang, yesterday: (time: string) => string): string {
  const loc = locale(lang)
  // « 8:06 AM » in English, « 08:06 » in French.
  const hour = lang === 'fr' ? '2-digit' : 'numeric'
  const time = new Intl.DateTimeFormat(loc, { hour, minute: '2-digit' }).format(at)
  const days = Math.round((dayOf(now) - dayOf(at)) / 86_400_000)
  if (days <= 0) return time
  if (days === 1) return yesterday(time)
  if (days < 7) return new Intl.DateTimeFormat(loc, { weekday: 'short', hour, minute: '2-digit' }).format(at)
  return new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short', hour, minute: '2-digit' }).format(at)
}

/** A card over a night: one of its messages came between midnight and 6, and it spans two hours or more. */
export function overnight(f: Pick<Fold, 'said' | 'from' | 'to'>): boolean {
  return f.to - f.from >= 2 * 3600_000 && f.said.some((m) => new Date(m.at).getHours() < 6)
}

/** A message's first sentence, plain (no marks, no link targets): what the card says while its few words are written,
 *  or when no model answers. */
export function firstWords(text: string): string {
  const t = text
    .replace(/\[\[win\]\]/g, '')
    .replace(/\[\[setup:[^\]]+\]\]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*|__|`/g, '')
    .replace(/^[\s✓✔•-]+/u, '')
    .trim()
  const s = (t.split(/(?<=[.!?])\s|\n/)[0] ?? '').trim()
  if (s.length <= 140) return /[.!?…]$/.test(s) ? s : s ? `${s}.` : ''
  const cut = s.lastIndexOf(' ', 138)
  return `${s.slice(0, cut > 60 ? cut : 138)}…`
}

/** The card's own line until its few words are there: the latest two messages, their first sentence each. */
export const fallbackLine = (said: readonly Message[]) => said.slice(-2).map((m) => firstWords(m.text)).filter(Boolean).join(' ')
