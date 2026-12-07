// Where an automation was made: the conversation that created and coded it (an agent session that called the
// automations API, often the person asking « build me an automation that… »). The automation's « Conversation » opens
// that session, to see what was done and to keep shaping it there. Found from the sessions open when it was created:
// the one that mentioned its id first (the create call's own answer carries it, seconds after creation). Pure: the
// server (server/optimizers.ts traceOrigin) and an app talking to an older server (next/src/auto.tsx) both use it.
import type { Message, Session } from './api.ts'

/** Clock slack around its creation: a session opened just after (a fresh one that only created it) still counts. */
export const ORIGIN_SLACK = 2 * 60_000
/** Sessions read at most, the closest to its creation first. */
export const ORIGIN_MAX = 12

/** The sessions that may have made it: open around its creation, never one of its own runs. */
export function originCandidates(
  o: { id: string; createdAt: number; sessionId?: string; runs?: { sessionId?: string }[]; handedOver?: string[] },
  sessions: readonly Pick<Session, 'id' | 'openedAt' | 'lastActivityAt'>[],
): string[] {
  const own = new Set([o.sessionId, ...(o.runs ?? []).map((r) => r.sessionId), ...(o.handedOver ?? [])].filter(Boolean))
  return sessions
    .filter((s) => !own.has(s.id) && s.openedAt <= o.createdAt + ORIGIN_SLACK && s.lastActivityAt >= o.createdAt - ORIGIN_SLACK)
    .sort((a, b) => Math.abs(a.openedAt - o.createdAt) - Math.abs(b.openedAt - o.createdAt))
    .slice(0, ORIGIN_MAX)
    .map((s) => s.id)
}

/** When a conversation first mentioned the automation's id (in a message, a command or its output), if ever. */
export function firstMention(messages: readonly Pick<Message, 'at' | 'text' | 'toolDetails'>[], id: string): number | undefined {
  let first: number | undefined
  for (const m of messages) {
    const d = m.toolDetails
    const hit = m.text?.includes(id) || d?.output?.includes(id) || d?.commands?.some((c) => c.includes(id))
    if (hit && (first === undefined || m.at < first)) first = m.at
  }
  return first
}

/** The one that mentioned it first, of those that did. */
export function pickOrigin(found: readonly { id: string; at: number | undefined }[]): string | undefined {
  let best: { id: string; at: number } | undefined
  for (const f of found) if (f.at !== undefined && (!best || f.at < best.at)) best = { id: f.id, at: f.at }
  return best?.id
}
