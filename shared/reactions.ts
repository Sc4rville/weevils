// What a request's reaction is, read from real state (docs/AGENT_CONVENTIONS.md « Reactions »): one rule for the server,
// which puts the reaction on the person's message (server/reactions.ts), and for the app, which shows one emoji per thing
// being done and opens what each one did (next/src/reactions.tsx).
import type { SessionStatus } from './api.ts'
import type { Ask } from './ledger.ts'

/** The whole vocabulary: small and obvious. */
export const REACTIONS = {
  seen: '👀',
  sent: '📤',
  working: '🛠️',
  /** The session stopped on it (it reported, or worked since it was sent) and weevboss has not checked it done yet. */
  finished: '☑️',
  done: '✅',
  waiting: '❓',
  answered: '💬',
  ignored: '🤷',
} as const
export type Reaction = (typeof REACTIONS)[keyof typeof REACTIONS]
/** A reaction's state by its emoji (`seen`, `working`…), for a theme that draws it as a bitmap (2003). */
export const reactionName = (emoji: string): string | undefined => (Object.keys(REACTIONS) as (keyof typeof REACTIONS)[]).find((k) => REACTIONS[k] === emoji)

type AskState = Pick<Ask, 'status' | 'kind' | 'dispatches'>
type StatusOf = (id: string) => SessionStatus | undefined
/** When a session last did something (Session.lastActivityAt), when the caller knows it. */
type ActiveAt = (id: string) => number | undefined
/** Activity this long after a request was sent is the session's own work on it, not the brief arriving. */
const WORKED_MS = 20_000

/** Progress order for a message holding several asks: it shows the step all of them have reached. */
const STEP: Record<string, number> = { [REACTIONS.seen]: 0, [REACTIONS.sent]: 1, [REACTIONS.working]: 2, [REACTIONS.finished]: 2.5, [REACTIONS.done]: 3, [REACTIONS.answered]: 3 }

/** One ask's reaction, from its status and the live state of the session it was last sent to: 📤 only while the session
 *  has not touched it; once it worked on it and stopped, ☑️ until weevboss checks it done. */
export function askReaction(a: AskState, sessionStatus: StatusOf, activeAt?: ActiveAt): Reaction {
  if (a.status === 'dropped') return REACTIONS.ignored
  if (a.status === 'done') return a.kind === 'question' ? REACTIONS.answered : REACTIONS.done
  const d = a.dispatches.at(-1)
  if (!d) return REACTIONS.seen
  const s = sessionStatus(d.session)
  if (s === 'needs_user') return REACTIONS.waiting
  if (s === 'working') return REACTIONS.working
  const worked = !!(d.report || d.reportAt || d.outcome || d.judgedAt) || (activeAt?.(d.session) ?? 0) > d.at + WORKED_MS
  return worked ? REACTIONS.finished : REACTIONS.sent
}

/** A message's reaction from the asks it became: a question to you wins (it waits on you), then all dropped is 🤷,
 *  else the step every live ask has reached (dropped ones aside). */
export function messageReaction(asks: AskState[], sessionStatus: StatusOf, activeAt?: ActiveAt): Reaction | undefined {
  if (!asks.length) return undefined
  const all = asks.map((a) => askReaction(a, sessionStatus, activeAt))
  if (all.includes(REACTIONS.waiting)) return REACTIONS.waiting
  const live = all.filter((r) => r !== REACTIONS.ignored)
  if (!live.length) return REACTIONS.ignored
  const min = Math.min(...live.map((r) => STEP[r]))
  const at = live.filter((r) => STEP[r] === min)
  // All done: ✅ when any of them was work, 💬 when they were all questions.
  if (min === 3) return at.includes(REACTIONS.done) ? REACTIONS.done : REACTIONS.answered
  return at[0]
}

/** Does this message carry that ledger source (a transcript entry's uuid; a message cut in parts adds « -t » or « -n »)? */
export const fromSrc = (id: string, src: string) => !!src && (id === src || id.startsWith(`${src}-`))

/** One thing being done for a message: the asks that went to one session (or were answered right in the thread). */
export interface ReactionGroup<A extends AskState = AskState> {
  /** The session they went to; none: answered in weevboss's thread, or not sent yet. */
  session?: string
  asks: A[]
  reaction: Reaction
}

/**
 * The things a message became, one per session it went to, in the order they were asked; dropped ones aside (all
 * dropped: one group). Never more than `max`: the last one holds the rest. One group or none: the message wears one
 * emoji, as before.
 */
export function reactionGroups<A extends AskState & Pick<Ask, 'at' | 'id'>>(asks: A[], sessionStatus: StatusOf, max = 3, activeAt?: ActiveAt): ReactionGroup<A>[] {
  if (!asks.length) return []
  const live = asks.filter((a) => a.status !== 'dropped')
  const order = [...(live.length ? live : asks)].sort((a, b) => a.at - b.at || Number(a.id.slice(1)) - Number(b.id.slice(1)))
  const by = new Map<string, A[]>()
  for (const a of order) {
    const k = a.dispatches.at(-1)?.session ?? ''
    by.set(k, [...(by.get(k) ?? []), a])
  }
  const groups = [...by.entries()].map(([session, list]) => ({ ...(session ? { session } : {}), asks: list }))
  const kept = groups.length > max ? [...groups.slice(0, max - 1), { asks: groups.slice(max - 1).flatMap((g) => g.asks) }] : groups
  return kept.map((g) => ({ ...g, reaction: messageReaction(g.asks, sessionStatus, activeAt)! }))
}
