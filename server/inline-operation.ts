// SideTalks owns these durable operations. Provider selection/context/health belong to the shared boss runtime.
import crypto from 'node:crypto'
import { codexQuotaScope, confirmedClaudeQuotaScope } from './quota-event.ts'
import { SideTurnFailure, type ProviderExit } from './side-turn-failure.ts'
import { stopErrorOf, type StopError } from './transcripts.ts'
import { readQuotaContinuity, type QuotaContinuity } from './quota-continuity.ts'
import type { ForkAnswer, ForkHooks } from './side-talks.ts'
import type { BossRouteRequest, BossRoute } from './boss-provider-routing.ts'
import type { BossBindingSnapshot } from './boss-bindings.ts'
import type { BossRequestIdentity } from './boss-operations.ts'
import type { Tool } from '../shared/api.ts'

/** Local durable handoff data; this is not an implemented canonical adapter API. */
export interface InlineQuotaObservation {
  id: string
  operationId: string
  root: string
  requestKeys: string[]
  attemptRef: string
  nativeId?: string
  providerEvidence?: import('./boss-provider-routing.ts').ProviderQuotaEvidence
  tool: Tool
  accountKey: string
  machine: string
  accountGeneration?: string
  model?: string
  failure: StopError & { reason: 'quota'; kind?: string; code?: string; scope: 'account' | 'model' | 'unknown'; model?: string; resetAt: number | null } // i18n-ignore: private failure discriminator
}
/** Check persisted evidence again on replay. A legacy result timestamp cannot date a rejection. */
export function validSideQuota(o: Readonly<InlineQuotaObservation>): boolean {
  const e = o.providerEvidence
  if (o.tool === 'codex') return e?.kind === 'codex-usage-limit' && !!e.eventId && e.at === o.failure.at &&
    e.code === o.failure.code && !!codexQuotaScope(e.code) && o.failure.scope === 'account' && o.failure.reason === 'quota'
  if (!e || e.kind !== 'claude-rate-limit' || e.failedSubtype !== 'error_during_execution' ||
      !o.nativeId || e.sessionId !== o.nativeId || !e.inputAt || !e.resultAt || !Number.isFinite(e.resultAt) ||
      e.at !== o.failure.at || o.failure.reason !== 'quota' ||
      /auth|permission|budget|max[_ -]?turn/i.test([o.failure.kind, o.failure.code].join(' '))) return false
  const scope = confirmedClaudeQuotaScope({
    id: e.eventId, at: e.at, inputAt: e.inputAt, sessionId: o.nativeId, resultId: e.resultId,
    errorCode: e.code, rateLimitType: e.rateLimitType,
  }, o.nativeId, e.inputAt, e.resultAt)
  return !!scope && scope.scope === o.failure.scope && scope.model === o.failure.model
}

export type InlineQuotaAck = {
  observationId: string
  status: 'applied' | 'stale' | 'unscoped'
  revision?: number | string
}
export interface InlineQuotaPublication {
  observation: InlineQuotaObservation
  status: 'pending' | 'applied' | 'stale' | 'unscoped'
  ack?: InlineQuotaAck
}

export interface InlineAttempt {
  id: string
  engine: Tool
  launchAt?: number
  machine: string
  account: string
  accountGeneration?: string
  model?: string
  nativeId?: string
  exit?: ProviderExit
  state: 'prepared' | 'launching' | 'started' | 'completed' | 'quota' | 'uncertain' | 'revoked'
  partial: string
  visiblePartial?: string
  error?: string
  failure?: StopError & { kind?: string; code?: string; scope?: 'account' | 'model' | 'unknown'; model?: string; resetAt?: number | null }
  quotaPublication?: InlineQuotaPublication
  request?: BossRouteRequest
  binding?: BossBindingSnapshot
  effort?: string
  transportBegun?: boolean
  input?: string
  reads?: import('./inline-state.ts').InlineStateRead[]
}
export interface InlineOperation {
  manual?: true
  id: string
  root: string
  dispatchId?: string
  acceptedAt?: number
  preferred?: Tool
  identity?: BossRequestIdentity
  generation?: string
  cancelGeneration?: number
  inputRevision?: string
  contextRevision?: string
  limits?: { maxAttempts: number; timeoutMs: number }
  requests: { key: string; text: string; origin: 'device'; author: 'user' }[]
  state: 'pending' | 'running' | 'completed' | 'uncertain' | 'revoked'
  /** Context is constructed once by the adaptive runtime and reused verbatim across attempts. No environment/secrets. */
  system?: string
  context?: string
  contextAt?: number
  attempts: InlineAttempt[]
  fallbackUsed: boolean
  completedAt?: number
  continuity?: { policySince: number; sourceAttempt: string; failedAt: number }
}
export interface InlineSelection { engine: Tool; machine: string; account: string; accountGeneration?: string; model?: string; effort?: string; binding?: BossBindingSnapshot; request?: BossRouteRequest; route?: Extract<BossRoute,{permitted:true}> }
/** Supplied by the adaptive owner, using the existing shared ProviderHealth; no independent selector or health writer. */
export interface InlineRuntime {
  /** Delegate to ONE canonical request-aware authority with account-attributed binding, strict consent/off/login and pins. */
  select(operation: Readonly<InlineOperation>): Promise<InlineSelection | null>
  /** The adaptive journal/memory/policy view, including this brief and exact request identities. */
  context(operation: Readonly<InlineOperation>, brief: string): Promise<string>
  /** Recheck account, restrictions and shared health immediately before launch. */
  eligible(selection: InlineSelection, operation: Readonly<InlineOperation>): Promise<boolean>
  /** Application-specific consent/pins/restrictions for this exact user operation and failed source attempt. */
  continuity(operation: Readonly<InlineOperation>, source: Readonly<InlineAttempt>, target: InlineSelection, policy: QuotaContinuity): Promise<boolean>
  /** Canonical shared owner records evidence against the CAPTURED launch account, machine and attempt.
   * It must not block a different current account or rotate/sign in/switch machine. Reset is only a refresh boundary. */
  quota(observation: Readonly<InlineQuotaObservation>): Promise<InlineQuotaAck>
  /** Enforced read-only tools/network policy on BOTH engines. Recheck hooks.owns after internal awaits and before spawn;
   * call stoppable immediately and started with the actual native id. Only explicit terminal success may resolve. */
  run(selection: InlineSelection, attempt: Readonly<InlineAttempt>, context: string, hooks: ForkHooks): Promise<ForkAnswer>
}
export class InlinePending extends Error {
  uncertain: boolean
  constructor(uncertain = false) { super('inline operation pending'); this.uncertain=uncertain } // i18n-ignore: internal
}

/** A durable fence BEFORE launch, checked after every await. No main outbox or Threads dispatcher recovery. */
export async function runInlineOperation(op: InlineOperation, brief: string, hooks: ForkHooks, runtime: InlineRuntime | null): Promise<ForkAnswer> {
  const owns = () => hooks.owns?.() === true && op.state !== 'revoked'
  const save = () => {
    if (!owns() || !hooks.persistInline) throw new InlinePending(true)
    const previous=op.attempts.map(a=>[a,a.visiblePartial] as const)
    for(const a of op.attempts)a.visiblePartial=a.partial
    try { hooks.persistInline() } catch { for(const [a,partial] of previous)a.visiblePartial=partial;throw new InlinePending(true) }
  }
  if (!owns() || !hooks.persistInline || op.state === 'uncertain') throw new InlinePending(true)
  if (!runtime) throw new InlinePending()
  const policyNow = () => readQuotaContinuity()
  while (true) {
    const source = op.attempts.at(-1)
    if (source?.state === 'quota') {
      const publication = source.quotaPublication
      // Legacy/missing evidence is not reconstructed from a current account or a plain quota string.
      if (!publication || publication.observation.operationId !== op.id || publication.observation.attemptRef !== source.id) throw new InlinePending()
      const evidence = publication.observation
      if (evidence.tool !== source.engine || evidence.root !== op.root ||
          evidence.nativeId !== source.nativeId || evidence.accountKey !== source.account ||
          evidence.accountGeneration !== source.accountGeneration || evidence.machine !== source.machine ||
          evidence.failure.at !== source.failure?.at || evidence.failure.scope !== source.failure?.scope || !validSideQuota(evidence)) throw new InlinePending(true)
      if (publication.status === 'pending') {
        save() // publication-pending is durable before invoking the sole canonical observation entry
        const ack = await Promise.resolve().then(() => {
          if (!owns()) throw new InlinePending(true)
          return runtime.quota(structuredClone(publication.observation))
        }).catch(() => { throw new InlinePending() })
        if (!owns()) throw new InlinePending(true)
        const revisionValid = (typeof ack?.revision === 'number' && Number.isFinite(ack.revision)) || (typeof ack?.revision === 'string' && ack.revision.length > 0)
        if (!ack || ack.observationId !== publication.observation.id || !['applied', 'stale', 'unscoped'].includes(ack.status) || (ack.status === 'applied' && !revisionValid)) throw new InlinePending()
        publication.ack = structuredClone(ack)
        publication.status = ack.status
        try { save() } catch {
          publication.status = 'pending'
          publication.ack = undefined
          throw new InlinePending(true)
        } // An unpersisted ACK must be re-driven, even within the same process, before route selection.
      }
      if (publication.status !== 'applied' || publication.ack?.status !== 'applied' || publication.ack.observationId !== publication.observation.id || publication.observation.failure.scope !== 'account') throw new InlinePending()
    }
    const maxAttempts=op.limits?.maxAttempts??2
    if(!Number.isInteger(maxAttempts)||maxAttempts<1)throw new InlinePending()
    if (op.attempts.length >= Math.min(2,maxAttempts)) { op.state = 'pending'; save(); throw new InlinePending() }
    const policy = source ? policyNow() : undefined
    const allowedByPolicy = () => {
      if (!source) return true
      const current = policyNow()
      return source.state === 'quota' && source.failure?.reason === 'quota' && source.exit?.event === 'close' &&
        !!source.nativeId && source.exit.nativeId === source.nativeId && source.exit.attemptRef === source.id && source.exit.generation === source.accountGeneration &&
        current.enabled && current.since > 0 && current.since === policy?.since && source.failure.at >= current.since &&
        op.requests.every((q) => q.origin === 'device' && q.author === 'user')
    }
    if (!allowedByPolicy()) throw new InlinePending()
    if (op.context === undefined) {
      const context = await runtime.context(op, brief).catch(() => { throw new InlinePending() })
      if (!owns()) throw new InlinePending(true)
      op.context = context
      op.contextAt=Date.now()
      save()
    }
    const selected = await runtime.select(op).catch(() => null)
    if (!owns()) throw new InlinePending(true)
    if (!selected || op.attempts.some((a) => a.engine === selected.engine)) throw new InlinePending()
    if(!source && Date.now()-(op.contextAt??0)>15_000){
      const context=await runtime.context(op,brief).catch(()=>{throw new InlinePending()})
      if(!owns())throw new InlinePending(true)
      op.context=context;op.contextAt=Date.now();save();continue // fresh authorization for the revised, still-unlaunched context
    }
    if (source && (!policy || !await runtime.continuity(op, source, selected, policy).catch(() => false))) throw new InlinePending()
    if (!owns()) throw new InlinePending(true)
    if (!allowedByPolicy()) throw new InlinePending()
    if (!await runtime.eligible(selected, op).catch(() => false)) {
      if (!owns()) throw new InlinePending(true)
      throw new InlinePending()
    }
    if (!owns()) throw new InlinePending(true)
    if (!allowedByPolicy()) throw new InlinePending()
    // A previous launch without an explicit terminal quota cannot be replayed automatically.
    if (op.attempts.some((a) => a.state !== 'quota')) throw new InlinePending(true)
    const attempt: InlineAttempt = { ...selected, id: crypto.randomUUID(),launchAt:Date.now(), state: 'prepared', partial: '',visiblePartial:'' }
    if (op.attempts.length) {
      if (op.fallbackUsed) throw new InlinePending()
      op.fallbackUsed = true
      op.continuity = { policySince: policy!.since, sourceAttempt: source!.id, failedAt: source!.failure!.at }
    }
    op.attempts.push(attempt)
    op.state = 'running'
    save() // attempt identity and fallback fence precede any transport side effect
    attempt.state = 'launching'
    save() // restart here is ambiguous: never replay automatically
    let persistenceFault = false
    let stopAttempt: (() => void) | undefined
    const ownsAttempt = () => !persistenceFault && owns() && allowedByPolicy() && op.attempts.at(-1)?.id === attempt.id && (attempt.state === 'launching' || attempt.state === 'started')
    let draftTimer: NodeJS.Timeout | undefined
    let lastPublished = 0
    const persistEvent = () => {
      try { save(); return true } catch {
        persistenceFault = true
        attempt.state = 'uncertain'
        op.state = 'uncertain'
        try { stopAttempt?.() } catch { /* shutdown request is not close proof */ }
        return false
      }
    }
    const publish = () => {
      if (!ownsAttempt()) return
      if (!persistEvent()) return
      hooks.draft(attempt.partial)
      lastPublished = Date.now()
    }
    const flush = () => { if (draftTimer) clearTimeout(draftTimer); draftTimer = undefined; publish() }
    const attemptHooks: ForkHooks = {
      ...hooks,
      owns: ownsAttempt,
      closed: exit => {
        if(exit.attemptRef!==attempt.id||exit.generation!==attempt.accountGeneration||exit.event!=='close')return
        if(attempt.nativeId&&exit.nativeId&&attempt.nativeId!==exit.nativeId)return
        attempt.exit=exit // closure is a fact even after revocation; it never completes an answer or grants launch rights
        try { hooks.persistInline?.() } catch { /* retain exact lifecycle evidence and cancellation control */ }
      },
      started: (nativeId) => {
        if (!ownsAttempt()) return
        attempt.nativeId = nativeId
        attempt.state = 'started'
        persistEvent()
      },
      draft: (words) => {
        if (!ownsAttempt()) return
        attempt.partial = words
        // Only publish words after durable storage; coalesce token traffic so main work stays responsive.
        if (Date.now() - lastPublished >= 150) flush()
        else if (!draftTimer) draftTimer = setTimeout(() => { draftTimer = undefined; publish() }, 150)
      },
      stoppable: (stop) => { stopAttempt = stop; if (ownsAttempt()) hooks.stoppable?.(stop); else stop() },
    }
    try {
      const answer = await runtime.run(selected, attempt, op.context, attemptHooks)
      if (draftTimer) clearTimeout(draftTimer)
      if (!ownsAttempt()) throw new InlinePending(true)
      if (!answer.text.trim()) throw new SideTurnFailure('empty terminal answer', attempt.partial, true) // i18n-ignore: internal
      if (!answer.exit || answer.exit.event!=='close' || answer.exit.code!==0) throw new SideTurnFailure('side turn close uncertain',answer.text,false,undefined,answer.exit) // i18n-ignore: internal
      attempt.exit = answer.exit
      if(answer.reads?.length)attempt.reads=answer.reads.slice(-8)
      attempt.state = 'completed'
      attempt.partial = answer.text
      op.state = 'completed'
      op.completedAt=Date.now()
      save()
      return answer
    } catch (error) {
      if (draftTimer) clearTimeout(draftTimer)
      if (!owns()) throw new InlinePending(true)
      const detail = (error instanceof Error ? error.message : String(error)).slice(0, 1000)
      // Classification is restricted to a provider-declared failed attempt with matching captured engine identity.
      const terminal = error instanceof SideTurnFailure ? error : undefined
      if (terminal?.partial !== undefined) attempt.partial = terminal.partial
      attempt.error = detail
      if (terminal?.exit) attempt.exit = terminal.exit
      const provider = terminal?.provider
      const failure = terminal?.terminal === true && provider?.engine === attempt.engine && Number.isFinite(provider.at) && provider.at >= (attempt.launchAt??0)-5000 && provider.at <= Date.now()+5000
        ? stopErrorOf(provider.at, provider.code ?? provider.kind, detail) : undefined
      if(failure&&/auth|permission/i.test(`${provider?.code??''} ${provider?.kind??''}`))failure.reason='auth'
      if (failure && provider?.evidence?.kind === 'claude-rate-limit' && provider.scope && failure.reason !== 'auth') {
        failure.reason = 'quota'
        failure.at = provider.evidence.at
      }
      if (failure) attempt.failure = { ...failure, scope: provider?.scope ?? 'unknown', ...(provider?.model ? { model: provider.model } : {}), resetAt: provider?.resetAt ?? null, ...(provider?.kind ? { kind: provider.kind } : {}), ...(provider?.code ? { code: provider.code } : {}) }
      if (failure?.reason === 'quota' && provider?.evidence) {
        attempt.state = 'quota'
        op.state = 'pending'
        attempt.quotaPublication = {
          status: 'pending',
          observation: {
            id: crypto.randomUUID(), operationId: op.id, root: op.root,
            requestKeys: op.requests.map((q) => q.key), attemptRef: attempt.id,
            tool: attempt.engine, accountKey: attempt.account, machine: attempt.machine,
            ...(attempt.nativeId ? { nativeId: attempt.nativeId } : {}),
            ...(provider?.evidence ? { providerEvidence: provider.evidence } : {}),
            ...(attempt.accountGeneration ? { accountGeneration: attempt.accountGeneration } : {}),
            ...(attempt.model ? { model: attempt.model } : {}),
            failure: { ...failure, reason: 'quota', scope: provider?.scope ?? 'unknown', ...(provider?.model ? { model: provider.model } : {}), resetAt: provider?.resetAt ?? null, // i18n-ignore: private failure discriminator
              ...(provider?.kind ? { kind: provider.kind } : {}), ...(provider?.code ? { code: provider.code } : {}) },
          },
        }
        save() // stable observation identity and failure precede publication; resume re-drives the SAME record
        if (!owns()) throw new InlinePending(true)
        hooks.draft('') // clear only this attempt's active stream; durable partial stays in attempts
      } else {
        attempt.state = 'uncertain'
        op.state = 'uncertain'
        save()
        throw new InlinePending(true)
      }
    }
  }
}
