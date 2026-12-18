// What came back for the person (r1398–r1407): the For you posts that are results of work — a session's closing report or
// its question, a picture or clip shown (`weevils show`), a post (`weevils post`), a proposal to tick, a milestone —
// and whether the person has had them under their eyes. Seen is For you's own state (server/foryou.ts seen()): a
// post looked at in For you, its session opened, its page opened, on any device. weevboss reads the unseen ones
// (`weevils results`, its ⟦weevils⟧ block) and brings them back as a digest in its thread (a ```results block, drawn by
// src/ui/results.tsx); the small « new results » line over its thread counts them.
import type { ForYouItem } from './foryou.ts'

/** Where a result stands, told by the digest's layout: what waits on the person first, what is done, what is not. */
export type ResultState = 'waiting' | 'done' | 'unfinished' | 'blocked' | 'partial'

/** One result as weevboss reads it (GET /api/results, `weevils results`). */
export interface ResultLine {
  id: string
  title: string
  text?: string
  state: ResultState
  at: number
  seen: boolean
  sessionId?: string
  link?: string
  media?: number
  project?: string
}

/** A result is still news this long: older and never seen, it is history, not something to bring back. */
export const RESULT_WINDOW_MS = 3 * 86400_000

/** The digest's fence: weevboss writes ```results, one For you id per line (`id | short title` optional). */
export const RESULTS_FENCE = 'results'

const RESULT_KINDS = new Set<ForYouItem['kind']>(['session', 'media', 'boss', 'proposals', 'milestone'])

/** A post that is a result of work (not a mail, a talk, a tip, a figure). */
export function isResult(i: Pick<ForYouItem, 'kind' | 'id' | 'live' | 'actions' | 'decisions' | 'visualProposal' | 'evidence'> & { quiet?: boolean; settled?: unknown; tone?: ForYouItem['tone'] }): boolean {
  // Nothing to see, or settled since (done, lapsed): never brought back as news.
  if (!RESULT_KINDS.has(i.kind) || i.quiet || i.settled) return false
  // A generated digest recaps other results. The source cards carry the outcomes.
  if (i.kind === 'boss' && (i.id.startsWith('d:') || i.id.startsWith('auto:')) &&
      !i.actions?.length && !i.decisions?.length && !i.visualProposal && !i.evidence && i.tone !== 'question' && i.tone !== 'alert') return false
  // The live proposals band is the auto band's offers, not work that came back.
  return !(i.kind === 'proposals' && i.live)
}

/** Waiting on the person (a question, a choice, buttons nobody pressed), not finished (cut, still running), or done. */
export function resultState(i: Pick<ForYouItem, 'tone' | 'kind' | 'actions' | 'decisions' | 'visualProposal' | 'work' | 'fixStatus' | 'outcome'>, working = false): ResultState {
  if (working) return 'unfinished'
  if (i.work && i.work.status !== 'completed') return 'unfinished'
  if (i.tone === 'alert') return 'unfinished'
  if (i.tone === 'question' || i.decisions?.some((d) => !d.answer) || i.visualProposal || i.kind === 'proposals' || !!i.actions?.length) return 'waiting'
  if (i.outcome === 'blocked' || i.outcome === 'partial') return i.outcome
  if (i.fixStatus && i.fixStatus !== 'running') return 'unfinished'
  return 'done'
}

/** Unseen results worth bringing back now, newest first. */
export function unseenResults<T extends Pick<ForYouItem, 'kind' | 'id' | 'live' | 'seen' | 'at'>>(items: readonly T[], now: number): T[] {
  return items.filter((i) => isResult(i) && !i.seen && now - i.at < RESULT_WINDOW_MS).sort((a, b) => b.at - a.at)
}

/** The ids (and optional titles) a ```results block lists, in its order, each once. */
export function parseResultsBlock(body: string): { id: string; title?: string }[] {
  const out: { id: string; title?: string }[] = []
  const seen = new Set<string>()
  for (const raw of body.split('\n')) {
    const line = raw.replace(/^\s*[-*•]\s*/, '').trim()
    if (!line || line.startsWith('#')) continue
    const [idPart, ...rest] = line.split('|')
    const id = idPart.trim()
    if (!/^[\w:.-]{1,120}$/.test(id) || seen.has(id)) continue
    seen.add(id)
    const title = rest.join('|').trim()
    out.push(title ? { id, title } : { id })
  }
  return out
}

/** The order of a digest: what waits on the person, then what is done, then what is not finished; newest first in each. */
export function digestOrder<T extends { state: ResultState; at: number }>(list: readonly T[]): T[] {
  const rank: Record<ResultState, number> = { waiting: 0, blocked: 1, partial: 2, done: 2, unfinished: 3 }
  return [...list].sort((a, b) => rank[a.state] - rank[b.state] || b.at - a.at)
}
