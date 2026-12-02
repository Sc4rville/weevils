// Where a request stands, read from facts: its ledger row and the real state of the session it was last sent to.
// One rule for every reader: the requests list (src/ui/requests.tsx re-exports it) and the server, which counts with
// it how many requests wait on the person. Pure, tested in request-chip.test.ts.

import type { SessionStatus } from './api.ts'
import type { AskStatus, Outcome } from './ledger.ts'
import { decisionLeft } from './run-line.ts'

export type Chip = 'queued' | 'running' | 'blocked' | 'needs' | 'answered' | 'check' | 'paused' | 'done' | 'dropped'

/** What the rule reads of a request: a row of the ledger's view fits, and so does the server's own ask (which has no
 *  `stale` of its own: staleness never decides « needs you », read before it). */
export interface ChipAsk {
  status: AskStatus
  /** 'question': the person asked something (« why… », « how… »), rather than for work. */
  kind?: 'task' | 'question'
  dispatches: readonly { session: string; at: number; outcome?: Outcome; report?: string }[]
  stale?: boolean
}

/** What the rule reads of a session. */
export interface ChipSession {
  id: string
  status: SessionStatus
  workStartedAt?: number | null
}

/** A session's state as a request reads it: 'gone' when it no longer exists, undefined when nothing was sent. */
export type ChipState = SessionStatus | 'gone' | undefined

/**
 * The one word that says where a request stands, read from the real session it was sent to (never from the ledger's
 * « dispatched » alone: a session gone for days is not running). `session`: its state, 'gone' when it no longer
 * exists, undefined when nothing was sent.
 *
 * « needs you » is strict (2026-12-02: nearly every row said it, for restarts, sign-ins, tries and questions the person
 * had asked themselves): only a session that waits on the person right now for this very brief (stateIn), or a report
 * that leaves them a real decision of their own, still open (decisionLeft: money, publishing, deleting, a choice, keep
 * or undo), while the session that asked still exists. Everything else reads a neutral word: a question the person
 * asked that came back is « answered »; a session's part done with only a chore left for them is « to check ».
 */
export function chipOf(a: ChipAsk, session?: SessionStatus | 'gone'): Chip {
  if (a.status === 'done') return 'done'
  if (a.status === 'dropped') return 'dropped'
  const d = a.dispatches.at(-1)
  if (!d) return 'queued'
  if (session === 'working') return 'running'
  if (session === 'needs_user') return 'needs'
  // Nobody is left to take the answer once the session is gone: the request rests, its report still says what was asked.
  if (d.outcome === 'question' && session !== 'gone' && decisionLeft(d.report)) return 'needs'
  if (a.kind === 'question' && (d.outcome === 'done' || d.outcome === 'question')) return 'answered'
  // Its session finished long ago, or no longer exists, and nobody closed it: nothing is happening, said plainly
  // (a failure days old included: it opens with the report).
  if (a.stale || session === 'gone') return 'paused'
  if (session === 'interrupted' || d.outcome === 'failed') return 'blocked'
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
export function stateIn(asks: readonly ChipAsk[], sessions: readonly ChipSession[]): (a: ChipAsk) => ChipState {
  const byId = new Map(sessions.map((x) => [x.id, x]))
  const latest = new Map<string, number>()
  for (const a of asks) {
    const d = a.dispatches.at(-1)
    if (d) latest.set(d.session, Math.max(latest.get(d.session) ?? 0, d.at))
  }
  return (a) => {
    const d = a.dispatches.at(-1)
    if (!d) return undefined
    const s = byId.get(d.session)
    if (!s) return 'gone'
    if (s.status !== 'working' && s.status !== 'needs_user') return s.status
    // A session that works, or waits on the person, does so for its latest brief: an older request it was sent rests.
    const current = d.at >= (latest.get(d.session) ?? 0) - SAME_BRIEF_MS || (s.status === 'working' && !!s.workStartedAt && d.at >= s.workStartedAt - 60_000)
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
