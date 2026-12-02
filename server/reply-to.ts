// Which of the person's messages a reply in weevboss's thread answers, read from real state, never from what the model
// wrote (the app quotes it on the reply when other messages came in between, like a WhatsApp reply):
//   - a turn the person started answers their message: every reply of that turn answers the last message of theirs
//     before it in the same transcript (one turn = one transcript; a burst joined into one turn is one message);
//   - a turn with no message of theirs (a follow-up: a session finished or asks something, a request went stale, a
//     Tempo start) answers the message its events are about: the request's own message (its ledger source) or, for a
//     session's result or question, the request last sent to that session. Events about different messages, or one
//     that is about no request (the self-check): no link, never a guess.
import type { Message, ReplyTo } from '../shared/api.ts'
import type { Ask } from '../shared/ledger.ts'
import { fromSrc } from '../shared/reactions.ts'
import type { WakeEvent } from './boss-wakeups.ts'

/** The message answered: its id (a transcript entry, or the ledger source of a request) and its words. */
export interface Answered {
  src: string
  text: string
}

/** The first words of a message, as a quote shows them: without its hidden context, photos and files, on one line. */
export function excerpt(text: string, max = 140): string {
  const flat = text
    .replace(/\s*⟦weevils\b[^⟧]*(?:⟧|$)/g, '')
    .replace(/\((?:photo|fichier|file)\s*:\s*\/[^)\n]+\)/g, '')
    .replace(/<\/?pasted_content[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat
}

/** One transcript, as the thread shows it: each reply → the person's message before it (else `before`, a follow-up's). */
export function answersInTranscript(msgs: readonly Message[], before?: Answered): Map<string, Answered> {
  const out = new Map<string, Answered>()
  let asked = before
  for (const m of msgs) {
    if (m.role === 'user') asked = { src: m.id, text: m.text }
    else if (m.role === 'assistant' && asked) out.set(m.id, asked)
  }
  return out
}

/** The request a session was sent last (its result or its question is about that one). */
function lastSentTo(asks: readonly Ask[], session: string): Ask | undefined {
  let best: { ask: Ask; at: number } | undefined
  for (const a of asks) for (const d of a.dispatches) if (d.session === session && (!best || d.at > best.at)) best = { ask: a, at: d.at }
  return best?.ask
}

/** A follow-up turn's events → the one message of the person they are all about, or nothing. */
export function eventsAnswer(events: readonly WakeEvent[], asks: readonly Ask[]): Answered | undefined {
  if (!events.length) return undefined
  const found = new Map<string, Answered>()
  for (const e of events) {
    const ask = e.request ? asks.find((a) => a.id === e.request) : e.session ? lastSentTo(asks, e.session) : undefined
    if (!ask?.src || ask.from !== 'user') return undefined
    found.set(ask.src, { src: ask.src, text: ask.quote || ask.text })
  }
  return found.size === 1 ? [...found.values()][0] : undefined
}

/** The message `a` is in this list (its id, or a part of a message cut in parts), if it is. */
const inList = (users: readonly Message[], a: Answered) => users.find((u) => fromSrc(u.id, a.src))

/** What a reply carries: the id of the message as the list has it, its words only when the list does not have it. */
export function replyRef(users: readonly Message[], a: Answered): ReplyTo {
  const shown = inList(users, a)
  return shown ? { id: shown.id } : { id: a.src, text: excerpt(a.text) }
}

/** The thread as shown: each reply with the message it answers. */
export function withReplyTo(msgs: Message[], answers: ReadonlyMap<string, Answered>): Message[] {
  const users = msgs.filter((m) => m.role === 'user')
  return msgs.map((m) => {
    const a = m.role === 'assistant' ? answers.get(m.id) : undefined
    return a ? { ...m, replyTo: replyRef(users, a) } : m
  })
}
