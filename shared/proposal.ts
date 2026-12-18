// Proposal pages (docs/LINKS.md « Proposals »): a pitch, a set of options, any choice the person has to make, as one
// page of weevils' own (kind « proposal », /p/proposal/<slug>). A session, an automation or weevboss publishes it from a
// small JSON with `weevils page proposal`; the app draws it itself, in place (never a frame, never another tab): one
// plain line per item with a box to tick, « Explain » unfolding an answer from the intelligence that knows the page,
// and one action at the bottom that sends the ticked items back to whoever published it. Each item then shows where
// it really stands (chosen, building, done and checked, not now), read from the request ledger and the sessions.
//
// Everything here is plumbing, written once: the format, its limits, the states and how they are read. No model
// decides any of it. Shared by the server (server/proposals.ts) and the app (src/ui/proposal.tsx).

import { chipOf, currentDispatch, type ChipAsk, type ChipState } from './request-chip.ts'

/** Only a working session is building. Review and partial results keep their
 * request, and a closure without a successful outcome is not a delivery. */
export const PROPOSAL_STATES = ['proposed', 'chosen', 'building', 'review', 'partial', 'closed', 'done', 'declined'] as const
export type ProposalState = typeof PROPOSAL_STATES[number]

/** What the source writes, one item. */
export interface ProposalItemInput {
  /** kebab-case, stable across republishing (derived from the title when absent). */
  id?: string
  /** The item in plain words, one line. */
  title: string
  /** One sentence: what the person gets. */
  what: string
  /** One line: what it costs or risks (time, money, a rule it changes). */
  cost?: string
  /** A few plain paragraphs, unfolded by « Explain ». */
  details?: string
  /** The one the source would go ahead with if the person says nothing (17 Dec 2026: a choice is never a gate). One
   *  per page at least: none marked, the first is. */
  recommended?: boolean
}

/** What `weevils page proposal <file.json>` reads. */
export interface ProposalInput {
  title: string
  /** One line: why this page, what is to be decided. */
  why: string
  items: ProposalItemInput[]
  /** Where the choice goes back: a session (its id or its first 8 characters). Default: the session that publishes. */
  session?: string
  /** The ledger request this page answers (r12), when there is one. */
  ask?: string
}

export const PROPOSAL_LIMITS = { title: 120, why: 280, items: 20, itemTitle: 140, what: 300, cost: 200, details: 6000, id: 60 } as const

/** One item as the app reads it. */
export interface ProposalItemView {
  id: string
  title: string
  what: string
  cost?: string
  details?: string
  /** What happens if the person picks nothing: the source goes ahead with it. */
  recommended?: boolean
  state: ProposalState
  /** Where it stands, one plain line (the session doing it, what came back, the commit that shows it). */
  note?: string
  /** building: the session works right now (its mark spins); attention: it waits on the person, or it is stuck. */
  live?: boolean
  attention?: 'question' | 'failed'
  /** done: a commit that landed shows it (its short id). */
  commit?: string
  /** The session doing it, to open. */
  session?: string
  /** Its request in the ledger. */
  ask?: string
  /** Its explanation's side talk, once asked; the person's own words when a follow-up of theirs opened it. */
  talk?: string
  talkWords?: string
  /** When its state last moved. */
  at?: number
}

/** One proposal page as the app reads it (GET /api/pages/<slug>/proposal). */
export interface ProposalView {
  slug: string
  path: string
  title: string
  why: string
  items: ProposalItemView[]
  /** Who published it, and whether it is still there to take the choice (otherwise weevboss takes it). */
  from: { label: string; session?: string; live: boolean }
  /** The last time the person sent a choice: when, and how many. */
  sent?: { at: number; count: number; to: 'session' | 'boss' }
  createdAt: number
  updatedAt: number
}

// ---------------------------------------------------------------- reading the JSON

export class ProposalInvalid extends Error {
  readonly field: string
  constructor(field: string) {
    super(`proposal: ${field}`)
    this.field = field
  }
}

const ID_RE = /^[a-z0-9][a-z0-9-]{0,59}$/

/** One plain line: no markdown marks, no list bullet, no line breaks, clipped. */
export function plainLine(v: unknown, max: number): string {
  if (typeof v !== 'string') return ''
  const s = v
    .replace(/\*\*|__|`/g, '')
    .replace(/^\s*(?:#{1,6}|[-*•>]|\d+[.)])\s+/, '')
    .replace(/\s+/g, ' ')
    .trim()
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s
}

/** A few paragraphs: plain text, blank lines kept, clipped. */
function plainText(v: unknown, max: number): string {
  if (typeof v !== 'string') return ''
  const s = v.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s
}

const kebab = (s: string) =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, PROPOSAL_LIMITS.id).replace(/-+$/, '')

/** The JSON, checked and made plain; throws ProposalInvalid naming the first field that is wrong. */
export function readProposal(raw: unknown): ProposalInput {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const L = PROPOSAL_LIMITS
  const title = plainLine(b.title, L.title)
  if (!title) throw new ProposalInvalid('title')
  const why = plainLine(b.why, L.why)
  if (!why) throw new ProposalInvalid('why')
  if (!Array.isArray(b.items) || !b.items.length) throw new ProposalInvalid('items')
  if (b.items.length > L.items) throw new ProposalInvalid(`items (at most ${L.items})`)
  const seen = new Set<string>()
  const items = b.items.map((x, n): ProposalItemInput => {
    const it = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
    const t = plainLine(it.title, L.itemTitle)
    if (!t) throw new ProposalInvalid(`items[${n}].title`)
    const what = plainLine(it.what, L.what)
    if (!what) throw new ProposalInvalid(`items[${n}].what`)
    const given = typeof it.id === 'string' ? it.id.trim() : ''
    if (given && !ID_RE.test(given)) throw new ProposalInvalid(`items[${n}].id`)
    let id = given || kebab(t) || `item-${n + 1}`
    if (seen.has(id)) {
      if (given) throw new ProposalInvalid(`items[${n}].id (twice)`)
      const base = id.slice(0, L.id - 4)
      let i = 2
      while (seen.has(`${base}-${i}`)) i++
      id = `${base}-${i}`
    }
    seen.add(id)
    const cost = plainLine(it.cost, L.cost)
    const details = plainText(it.details, L.details)
    return { id, title: t, what, ...(cost ? { cost } : {}), ...(details ? { details } : {}), ...(it.recommended === true ? { recommended: true } : {}) }
  })
  // Never a gate: one option is always the one the work goes ahead with.
  if (!items.some((i) => i.recommended)) items[0] = { ...items[0], recommended: true }
  const session = typeof b.session === 'string' && /^[\w-]{8,80}$/.test(b.session.trim()) ? b.session.trim() : ''
  const ask = typeof b.ask === 'string' && /^[a-z0-9-]{1,40}$/i.test(b.ask) ? b.ask : ''
  return { title, why, items, ...(session ? { session } : {}), ...(ask ? { ask } : {}) }
}

// ---------------------------------------------------------------- the state of an item

/** The ledger's word on an item's request (shared/ledger.ts Ask, the parts read here). */
export interface AskFacts extends ChipAsk {
  note?: string
  closedAt?: number
  progressAt?: number
}

/** A session as the state reads it. */
export interface SessionFacts {
  id: string
  title: string
  status: string
  openQuestions?: readonly { text: string }[]
}

/** What the page keeps of an item's life: ticked and sent (with its request), or set aside. */
export interface ItemMarks {
  chosen?: { at: number; ask?: string }
  declined?: { at: number }
}

export function itemState(marks: ItemMarks, ask: AskFacts | undefined, session: (id: string) => SessionFacts | undefined,
  scoped?: (a: ChipAsk) => ChipState): Pick<ProposalItemView, 'state' | 'note' | 'live' | 'attention' | 'commit' | 'session' | 'at'> {
  const chosen = marks.chosen
  if (marks.declined && (!chosen || marks.declined.at >= chosen.at)) return { state: 'declined', at: marks.declined.at }
  if (!chosen) return { state: 'proposed' }
  if (!ask) return { state: 'chosen', at: chosen.at }
  const last = ask.dispatches.at(-1)
  const d = currentDispatch(ask)
  const s = last ? session(last.session) : undefined
  const status = scoped ? scoped(ask) : (s?.status as ChipState) ?? 'gone'
  const chip = chipOf(ask, status)
  const at = ask.closedAt ?? ask.progressAt ?? last?.at ?? chosen.at
  const ref = { at, ...(last ? { session: last.session } : {}) }
  const report = (d?.report ?? '').replace(/^(?:[0-9a-f]{7,40}\s*[·,]\s*)+/, '').trim()
  if (chip === 'dropped') return { state: 'declined', at, ...(ask.note ? { note: ask.note } : {}) }
  if (chip === 'closed') return { state: 'closed', ...ref }
  if (chip === 'done' || chip === 'answered') {
    // Proof belongs to this delivery only. Never reuse an earlier attempt's
    // commit or the request's old failure note after a handoff or a closure.
    const delivered = d && (!d.outcome || d.outcome === 'done')
    const note = delivered ? report : !last ? ask.note : undefined
    return { state: 'done', ...ref, ...(delivered && d.evidence ? { commit: d.evidence.slice(0, 7) } : {}), ...(note ? { note } : {}) }
  }
  if (chip === 'queued') return { state: 'chosen', at: chosen.at }
  if (chip === 'running') return { state: 'building', live: true, ...ref }
  if (chip === 'partial') return { state: 'partial', note: report, ...ref }
  if (chip === 'needs' || chip === 'blocked') {
    const attention = chip === 'needs' ? 'question' : 'failed'
    const note = chip === 'blocked' ? report :
      (status === 'needs_user' && s?.openQuestions?.[0]?.text) || (d?.outcome === 'question' && report)
    return { state: 'review', attention, ...ref, ...(note ? { note: plainLine(note, 200) } : {}) }
  }
  return { state: 'review', ...ref }
}

/** How many items are in each state: the page's one-line summary, the CLI's, weevboss's. */
export function stateCounts(items: readonly Pick<ProposalItemView, 'state'>[]): Record<ProposalState, number> {
  const out = { proposed: 0, chosen: 0, building: 0, review: 0, partial: 0, closed: 0, done: 0, declined: 0 }
  for (const i of items) out[i.state]++
  return out
}
