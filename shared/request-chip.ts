// Where a request stands, read from facts: its ledger row and the real state of the session it was last sent to.
// One rule for every reader: the requests list (src/ui/requests.tsx re-exports it) and the server, which counts with
// it how many requests wait on the person. Pure, tested in request-chip.test.ts.

import type { SessionStatus } from './api.ts'
import type { AskStatus, Dispatch } from './ledger.ts'
import { decisionLeft } from './run-line.ts'

export type Chip = 'queued' | 'running' | 'blocked' | 'needs' | 'answered' | 'check' | 'partial' | 'closed' | 'paused' | 'done' | 'dropped'

/** What the rule reads of a request: a row of the ledger's view fits, and so does the server's own ask (which has no
 *  `stale` of its own: staleness never decides « needs you », read before it). */
export interface ChipAsk {
  status: AskStatus
  /** 'question': the person asked something (« why… », « how… »), rather than for work. */
  kind?: 'task' | 'question'
  dispatches: readonly Dispatch[]
  more?: readonly { at: number }[]
  closedBy?: 'user' | 'auto' | 'weevboss'
  stale?: boolean
}

/** What the rule reads of a session. */
export interface ChipSession {
  id: string
  status: SessionStatus
  workStartedAt?: number | null
  openQuestions?: readonly { text: string }[]
}

/** A session's state as a request reads it: 'gone' when it no longer exists, undefined when nothing was sent. */
export type ChipState = SessionStatus | 'gone' | undefined

// A later amendment or a failed judgement pass can leave the old report on
// disk. It still belongs in the history, never at the head of the new attempt.
export function currentDispatch(a: ChipAsk): Dispatch | undefined {
  const d = a.dispatches.at(-1)
  if (!d || (d.reportAt !== undefined && d.reportAt < (d.judgedAt ?? d.at))) return
  if ((a.more?.at(-1)?.at ?? 0) > (d.judgedAt ?? d.reportAt ?? d.at)) return
  return d
}

/** Closing a request is distinct from delivering it. An explicit user closure
 * stands. A contradictory automatic closure stays closed without a success. */
export function chipOf(a: ChipAsk, session?: ChipState): Chip {
  const d = currentDispatch(a)
  const partial = d?.delivery === 'partial' && !!d.report?.trim()
  if (a.status === 'dropped') return 'dropped'
  if (a.status === 'done') {
    if (a.closedBy === 'user') return 'done'
    if (partial) return 'partial'
    if ((!d && a.dispatches.length) || (d?.outcome && d.outcome !== 'done')) return 'closed'
    return 'done'
  }
  if (!a.dispatches.length) return 'queued'
  if (session === 'working') return 'running'
  if (session === 'needs_user') return 'needs'
  if (d?.outcome === 'question' && session !== 'gone' && decisionLeft(d.report)) return 'needs'
  if (partial) return 'partial'
  if (d?.outcome === 'failed' && d.followUp === 'impact' && d.report?.trim()) return 'blocked'
  if (d?.outcome === 'done' && d.report?.trim() && (a.kind === 'question' || d.delivery === 'diagnosis')) return 'answered'
  // A cut, a failed attempt, a commit or a stopped process cannot by itself
  // tell us whether the request succeeded or whether anyone needs to act.
  if (a.stale || session === 'gone') return 'paused'
  return 'check'
}

/** Requests sent to one session within this long of its latest one came in the same brief: one job. */
const SAME_BRIEF_MS = 2 * 60_000

/**
 * The state of the session a request was last sent to, as the list reads it. A working session works on what it was
 * sent last (the latest brief, or anything sent since its current turn began): an older request on that same session
 * is not « running » any more, its turn ended, so it reads as a session at rest (it came back, to check). A session
 * that waits on the person waits for its latest brief too: an older request on it does not read « needs you ».
 */
export function stateIn(asks: readonly ChipAsk[], sessions: readonly ChipSession[], resolve?: (id: string) => string): (a: ChipAsk) => ChipState {
  const byId = new Map(sessions.map((x) => [x.id, x]))
  const aliases = new Map<string, string>()
  const sessionId = (id: string) => {
    if (byId.has(id) || !resolve) return id
    if (!aliases.has(id)) aliases.set(id, resolve(id))
    return aliases.get(id)!
  }
  const latest = new Map<string, number>()
  for (const a of asks) {
    for (const d of a.dispatches) {
      const id = sessionId(d.session)
      latest.set(id, Math.max(latest.get(id) ?? 0, d.at))
    }
  }
  return (a) => {
    const d = a.dispatches.at(-1)
    if (!d) return undefined
    const s = byId.get(sessionId(d.session))
    if (!s) return 'gone'
    if (s.status !== 'working' && s.status !== 'needs_user' && s.status !== 'interrupted') return s.status
    // A session that works, or waits on the person, does so for its latest brief: an older request it was sent rests.
    // A concrete live question or stop belongs to the newest assignment,
    // even if several requests were sent to that session seconds apart.
    const window = s.status === 'interrupted' || (s.status === 'needs_user' && s.openQuestions?.length) ? 0 : SAME_BRIEF_MS
    const current = d.at >= (latest.get(s.id) ?? 0) - window || (s.status === 'working' && !!s.workStartedAt && d.at >= s.workStartedAt - 60_000)
    return current ? s.status : 'idle'
  }
}

/**
 * How many requests wait on the person: the open ones (open or sent) whose row reads « needs you » in the list. Give
 * it the same requests as the list, closed ones included: a session's latest brief may be a request closed since, and
 * that is what tells an older question on a working session from the work in hand. One pass over the list to find
 * each session's latest brief, then one word read per open request; nothing is read for a closed one.
 */
export function waitingCount(asks: readonly ChipAsk[], sessions: readonly ChipSession[]): number {
  const state = stateIn(asks, sessions)
  let n = 0
  for (const a of asks) {
    if (a.status !== 'open' && a.status !== 'dispatched') continue
    if (chipOf(a, state(a)) === 'needs') n++
  }
  return n
}
