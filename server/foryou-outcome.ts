import type { AutoRun, InterruptReason, Message, Snapshot } from '../shared/api.ts'
import type { ForYouItem } from '../shared/foryou.ts'
import type { Ask, Dispatch } from '../shared/ledger.ts'
import { tr } from './i18n.ts'
import M from './i18n/foryou.ts'

export const technicalCut = (reason?: InterruptReason) => reason === 'died' || reason === 'api'

type Signal = Pick<Message, 'role' | 'at' | 'coordination' | 'apiError' | 'stopped'>
export type Attempt = 'internal' | 'error' | 'stopped'

/** Only the last exchange. A tool error followed by a real answer is history. */
export function attemptOf(messages: readonly Signal[], until = Infinity): Attempt | undefined {
  const end = messages.findLast(m => m.at <= until && (m.stopped || m.apiError || m.role !== 'event'))
  if (end?.stopped) return 'stopped'
  if (end?.apiError) return 'error'
  const input = messages.findLast(m => m.at <= until && (m.role === 'orchestrator' || m.role === 'user'))
  if (input?.coordination) return 'internal'
}

interface Source {
  sessionId?: string
  at: number
  activityAt?: number
  cut?: InterruptReason
  mediaIds?: string[]
}
type Assessment = { outcome: 'detail' | 'blocked' | 'partial' | 'diagnosis' | 'question'; report?: string }
type Judgment = { ask: Ask; dispatch: Dispatch }

/** A permanent report URL, an exit code or a file count alone says nothing about this run's output. */
export function runOutput(run: AutoRun): boolean {
  return !!(run.merged || (run.summary && ((run.ok && run.page) || Object.keys(run.metrics ?? {}).length)))
}

/** One read-only index per projection. Never bind a recap to a session by proximity or by title. */
export class ResultEvidence {
  private judgments = new Map<string, Judgment[]>()
  private runs = new Map<string, AutoRun>()
  private jobs = new Set<string>()
  private pages = new Set<string>()
  private active = new Set<string>()
  private activity = new Map<string, number>()

  constructor(snap: Snapshot, asks: Ask[]) {
    for (const s of snap.sessions) {
      this.activity.set(s.id, s.lastActivityAt)
      if (s.status === 'working' || s.status === 'needs_user' || s.openQuestions?.length) this.active.add(s.id)
    }
    for (const ask of asks) for (const dispatch of ask.dispatches) {
      const list = this.judgments.get(dispatch.session) ?? []
      list.push({ ask, dispatch })
      this.judgments.set(dispatch.session, list)
    }
    for (const job of snap.optimizers ?? []) {
      if (job.resultsPage) this.pages.add('/p/' + job.resultsPage)
      if (job.sessionId && !job.handedOver?.includes(job.sessionId)) this.jobs.add(job.sessionId)
      for (const run of job.runs ?? []) {
        if (run.page) this.pages.add('/p/' + run.page)
        if (!run.sessionId || job.handedOver?.includes(run.sessionId)) continue
        if (run.handedOver) this.jobs.delete(run.sessionId)
        else if (!this.runs.has(run.sessionId)) this.runs.set(run.sessionId, run)
      }
    }
  }

  /** A generated recap linking only to a task's standing report has no independent delivery.
   * Keep the original in storage. The actual run, requested diagnosis or publication speaks for itself. */
  reportOnly(paths: string[]): boolean {
    return paths.length > 0 && paths.every(p => this.pages.has(p))
  }

  private judgment(sid: string, i: Source): Judgment | undefined {
    let latest: Judgment | undefined
    for (const j of this.judgments.get(sid) ?? []) {
      const d = j.dispatch
      if (d.at > i.at || (latest && latest.dispatch.at >= d.at)) continue
      // A new turn in the same session must not inherit the previous turn's failure.
      if (d.judgedAt !== undefined && d.judgedAt !== i.activityAt &&
          (i.activityAt !== undefined || (d.judgedAt !== this.activity.get(sid) && d.judgedAt > i.at))) continue
      latest = j
    }
    return latest
  }

  session(i: Source, attempt?: Attempt): Assessment | undefined {
    const sid = i.sessionId
    if (!sid) return
    const run = this.runs.get(sid)
    const latest = this.judgment(sid, i)
    const output = !!i.mediaIds?.length || !!latest?.dispatch.evidence || !!(run && runOutput(run))
    if (latest) {
      const { ask, dispatch } = latest
      const { report, outcome, delivery } = dispatch
      // A failed judgment pass may advance the read watermark while keeping
      // the previous report. It cannot certify the new stop.
      if (dispatch.reportAt && dispatch.judgedAt && dispatch.reportAt < dispatch.judgedAt && !i.mediaIds?.length)
        return { outcome: 'detail' }
      const open = ask.status === 'open' || ask.status === 'dispatched'
      const final = ask.dispatches.at(-1) === dispatch
      const waiting = ask.dispatches.some(d => this.active.has(d.session))
      // A dispatch can stop before its ledger verdict arrives. Its last line
      // must not briefly count as a successful delivery in the meantime.
      if (!outcome && !output && ask.from === 'user' && ask.status === 'dispatched' &&
          (i.activityAt ?? this.activity.get(sid) ?? 0) > dispatch.at + 5000) return { outcome: 'detail' }
      if (outcome === 'done' && (ask.kind === 'question' || delivery === 'diagnosis') && report)
        return { outcome: 'diagnosis', report }
      if (outcome === 'question')
        return open && final && !waiting && report ? { outcome: 'question', report } : { outcome: 'detail' }
      if (outcome === 'failed' || outcome === 'progress') {
        // A later successful dispatch supersedes the earlier attempt, including a partial delivery.
        if (!final && ask.status === 'done' && ask.dispatches.at(-1)?.outcome === 'done') return { outcome: 'detail' }
        if (output || delivery === 'partial') return { outcome: 'partial', report: report || run?.summary }
        if (outcome === 'failed' && dispatch.followUp === 'impact' && report && ask.from === 'user' && open && final && !waiting)
          return { outcome: 'blocked', report }
        return { outcome: 'detail' }
      }
    }
    if (technicalCut(i.cut) && !output) return { outcome: 'detail' }
    if (attempt || (run && !run.ok)) return { outcome: output ? 'partial' : 'detail', report: run?.summary }
    if (!output && (run || this.jobs.has(sid))) return { outcome: 'detail' }
  }
}

export function outcomeCard(item: ForYouItem): ForYouItem {
  if (item.outcome !== 'partial') return item
  return { ...item, card: { head: tr(M)[item.outcome], line: item.card?.line } }
}
