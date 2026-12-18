// Reactions (docs/AGENT_CONVENTIONS.md « Reactions »): a small emoji on the corner of a message the person wrote, saying
// what is being done with it, like a WhatsApp reaction. Read from real state only, never from what a model wrote: the
// request ledger (the asks a message became, and the sessions they were sent to), weevboss's turn (received, working),
// and, where none of these speaks, a reaction an agent set explicitly (`weevils react`).
import fs from 'node:fs'
import path from 'node:path'
import type { Message, SessionStatus } from '../shared/api.ts'
import type { Ask } from '../shared/ledger.ts'
import { askWin } from '../shared/wins.ts'
import { REACTIONS, fromSrc, messageReaction } from '../shared/reactions.ts'

// The rule itself is shared with the app (shared/reactions.ts): every import of it from here keeps working.
export { REACTIONS, askReaction, messageReaction, type Reaction } from '../shared/reactions.ts'

/** Reactions explicitly set by an agent, by message id (kept on disk; the newest per message). */
export class ExplicitReactions {
  private map: Record<string, { emoji: string; at: number; by?: string }> = {}
  private file: string
  constructor(file: string) {
    this.file = file
    try { this.map = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { this.map = {} }
  }
  get(id: string) { return this.map[id]?.emoji }
  /** emoji empty: the explicit reaction is removed (the state-driven one shows again). */
  set(id: string, emoji: string, by?: string, at = Date.now()) {
    if (emoji) this.map[id] = { emoji, at, ...(by ? { by } : {}) }
    else delete this.map[id]
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    const tmp = `${this.file}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(this.map), { mode: 0o600 })
    fs.renameSync(tmp, this.file)
  }
}

/** One emoji, at most a few code points (flags, skin tones, ZWJ sequences): never text. */
export function isEmoji(s: string): boolean {
  const t = s.trim()
  const rest = t.replace(/\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\uFE0F|\u200D|[#*0-9]\uFE0F?\u20E3/gu, '')
  return !!t && [...t].length <= 10 && rest === ''
}

/** The state vocabulary (📤 🛠️ ✅ ❓…) is weevils' own, read from real state: an agent never sets one by hand (2026-11-30:
 *  « sent, not started yet » shown on work that was not true to the real state). */
export function isStateReaction(emoji: string): boolean {
  const bare = (e: string) => e.replace(/\uFE0F/g, '')
  return (Object.values(REACTIONS) as string[]).some((r) => bare(r) === bare(emoji.trim()))
}

/**
 * weevboss's thread: each of the person's messages with its reaction. The asks the ledger made of it, read against the
 * sessions' real state, win; else an explicit one (`weevils react`); else, for the latest message while weevboss works
 * on it (or it waits in the ledger's inbox), 👀. A message from outside (`outside`: a connected agent's) is read the same way.
 */
export function withBossReactions(msgs: Message[], o: { asks: Ask[]; sessionStatus: (id: string) => SessionStatus | undefined; activeAt?: (id: string) => number | undefined; working: boolean; pendingSince?: number; explicit?: ExplicitReactions; /** Another author's message weevboss acts on as on the person's (a ChatGPT bubble, 18 Dec: nothing said it was seen for two minutes). */ outside?: (m: Message) => boolean }): Message[] {
  const asked = (m: Message) => m.role === 'user' || !!o.outside?.(m)
  const lastUser = msgs.findLastIndex(asked)
  return msgs.map((m, i) => {
    if (!asked(m)) return m
    const explicit = o.explicit?.get(m.id)
    // Received and not read into the ledger yet (its turn runs, or the ledger has it waiting): 👀.
    // Stopped by the person after it (a « Stopped » line follows): nothing is being done with it any more, no 👀.
    const stopped = msgs.slice(i + 1).some((x) => x.stopped)
    const seen = !stopped && ((i === lastUser && o.working) || (o.pendingSince !== undefined && m.at >= o.pendingSince - 5_000))
    const asks = o.asks.filter((a) => fromSrc(m.id, a.src))
    const found = messageReaction(asks, o.sessionStatus, o.activeAt) ?? explicit ?? (seen ? REACTIONS.seen : undefined)
    const r = stopped && found === REACTIONS.seen ? undefined : found
    // Waiting on the person: which session asks, so the thread can say it and open it in one tap.
    const waitingOn = r === REACTIONS.waiting ? asks.map((a) => a.dispatches.at(-1)?.session).find((id) => !!id && o.sessionStatus(id) === 'needs_user') : undefined
    // Its request verified done (a landed commit as evidence): the ✅ arrives with a celebration, once.
    const win = r === REACTIONS.done ? asks.map(askWin).filter((w) => !!w).sort((a, b) => b.at - a.at)[0] : undefined
    return r ? { ...m, reaction: r, ...(waitingOn ? { waitingOn } : {}), ...(win ? { win } : {}) } : m
  })
}

/**
 * A session's thread: the person's (or another author's) latest message says what the session does with it: 🛠️ while
 * it works, ❓ when it asks you; the session's state wins over an explicit one. Older ones carry only an explicit reaction.
 */
export function withSessionReactions(msgs: Message[], o: { status: SessionStatus | undefined; explicit?: ExplicitReactions }): Message[] {
  const asked = (m: Message) => m.role === 'user' || m.role === 'orchestrator'
  const last = msgs.findLastIndex(asked)
  return msgs.map((m, i) => {
    if (!asked(m)) return m
    const live = i === last ? (o.status === 'working' ? REACTIONS.working : o.status === 'needs_user' ? REACTIONS.waiting : undefined) : undefined
    const r = live ?? o.explicit?.get(m.id)
    return r ? { ...m, reaction: r } : m
  })
}
