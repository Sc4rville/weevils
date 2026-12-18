// A saved publication is a request to update shared health, never proof in its own right.
import { isDeepStrictEqual } from 'node:util'
import { confirmedClaudeQuotaScope } from './quota-event.ts'
import type { InlineAttempt, InlineOperation, InlineQuotaObservation } from './inline-operation.ts'
import type { ProviderFailure } from './side-turn-failure.ts'

type Failure = Pick<ProviderFailure, 'scope' | 'at' | 'model' | 'resetAt' | 'code' | 'kind'>

/** Re-derive the exact scope, reset and time without inferring an account stop from prose. */
export function confirmedInlineRejection(e: ProviderFailure['evidence'], nativeId: string | undefined, failure: Failure): boolean {
  if (!e || e.kind !== 'claude-rate-limit' || !nativeId || nativeId !== e.sessionId ||
      e.failedSubtype !== 'error_during_execution' || !e.resultId || e.resultId === e.eventId ||
      e.inputAt === undefined || e.resultAt === undefined || !Number.isFinite(e.resultAt) || e.at !== failure.at ||
      /auth|permission|budget|max_turns/i.test([failure.code, failure.kind].join(' '))) return false
  const scope = confirmedClaudeQuotaScope({
    id: e.eventId, at: e.at, inputAt: e.inputAt, sessionId: nativeId, resultId: e.resultId,
    errorCode: e.code, rateLimitType: e.rateLimitType, resetsAt: e.resetsAt,
  }, nativeId, e.inputAt, e.resultAt)
  return !!scope && scope.scope === failure.scope && scope.model === failure.model && scope.resetAt === (failure.resetAt ?? null)
}

/** Used at creation, re-drive and selection. Ambiguous pre-fix records retain their original id and pending state. */
export function validInlineObservation(o: Readonly<InlineQuotaObservation>): boolean {
  if (!o?.id || !o.failure || o.failure.reason !== 'quota') return false
  if (o.tool !== 'claude') return true
  return confirmedInlineRejection(o.providerEvidence, o.nativeId, o.failure)
}

export function ownsInlinePublication(op: Readonly<InlineOperation>, a: Readonly<InlineAttempt>): boolean {
  const o = a.quotaPublication?.observation
  if (!o || !validInlineObservation(o) || o.operationId !== op.id || o.root !== op.root ||
      !isDeepStrictEqual(o.requestKeys, op.requests.map(q => q.key)) || o.attemptRef !== a.id || o.tool !== a.engine ||
      o.machine !== a.machine || o.accountKey !== a.account || o.accountGeneration !== a.accountGeneration ||
      o.nativeId !== a.nativeId || o.model !== a.model || !isDeepStrictEqual(o.failure, a.failure)) return false
  if (a.engine !== 'claude') return true
  const evidence = a.claudeRejection
  return !!evidence && isDeepStrictEqual(evidence, o.providerEvidence) && !!a.launchAt &&
    evidence.inputAt! >= a.launchAt && (!a.exit || (a.exit.at >= evidence.resultAt! &&
      a.exit.nativeId === a.nativeId && a.exit.attemptRef === a.id && a.exit.generation === a.accountGeneration))
}
