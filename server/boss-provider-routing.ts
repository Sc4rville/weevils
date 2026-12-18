// ONE request-aware route/observation authority. Delivery and retry scheduling stay with each operation's owner.
import crypto from 'node:crypto'
import type { Tool } from '../shared/api.ts'
import type { QuotaInfo } from '../shared/infra.ts'
import type { BossOrigin } from './boss-origins.ts'
import type { BossBindingSnapshot } from './boss-bindings.ts'
import { sameBossBinding } from './boss-bindings.ts'
import type { ProviderBlock, ProviderHealth } from './provider-health.ts'
import type { QuotaContinuity } from './quota-continuity.ts'

export interface ProviderQuotaEvidence {
  kind:'claude-rate-limit'|'codex-usage-limit'
  eventId:string
  at:number
  sessionId?:string
  inputAt?:number
  resultId?:string
  resultAt?:number
  failedSubtype?:'error_during_execution'
  resetsAt?:number
  turnId?:string
  rateLimitType?:string
  code?:string
}
export interface ConfirmedQuotaObservation {
  evidenceId: string
  operationId: string
  attemptRef: string
  nativeId?: string
  tool: Tool
  accountKey: string
  machine: string
  generation: string
  at: number
  resetAt: number | null
  scope: 'account' | 'model' | 'unknown'
  model?: string
  providerConfirmed: true
  providerEvidence?:ProviderQuotaEvidence
}
export interface BossRouteRequest {
  operationId: string
  requestIds: readonly string[]
  origin: BossOrigin
  author: { role: 'user' | 'agent' | 'automation' | 'server'; id: string; sourceThreadId?: string }
  runId?: string
  acceptedAt: number
  preferred: Tool
  allowedProviders: readonly Tool[]
  pinnedProvider?: Tool
  restrictions: readonly string[]
  inputRevision: string
  contextRevision: string
  owner: { id: string; generation: string; cancelGeneration: number; cancelled: boolean; inFlight: boolean }
  source?: { attemptRef: string; tool: Tool; accountKey: string; machine: string; generation: string; stopped: boolean; quota: ConfirmedQuotaObservation }
  fallbackUsed: boolean
  switchAuthorization: { kind: 'none' } | { kind: 'explicit'; decisionId: string; target: Tool }
    | { kind: 'confirmed-quota'; policySince: number; evidenceId: string; blockSince?: number }
}
export interface BossAvailability {
  tool: Tool
  canAttempt: boolean
  account: string | null
  machine: string
  generation?: string
  healthRevision: string
  block?: ProviderBlock
  reason?: 'disconnected' | 'unknown-account' | 'quota-or-unverified'
}
export type BossRoute = { permitted: true; tool: Tool; account: string; machine: string; generation: string; healthRevision: string; operationId: string; inputRevision: string; contextRevision: string }
  | { permitted: false; reason: string; retryAt: number; operationId: string }
interface RoutingDeps {
  health: ProviderHealth
  machine: string
  binding(tool: Tool): BossBindingSnapshot | null
  eligible(tool: Tool): boolean
  /** Attributed reader: its captured configuration MUST be used, with identity checked after awaits. */
  read(binding: BossBindingSnapshot): Promise<QuotaInfo | null>
  policy(): QuotaContinuity
  /** Trusted owner record, never a request's own assertion or a client-supplied identity. */
  owns(request: BossRouteRequest): boolean
  /** Resolve the exact immutable attempt/operation/evidence linkage held by its scheduler. */
  observationOwned(observation: ConfirmedQuotaObservation): boolean
  permits(request: BossRouteRequest, target: Tool): boolean
  model?(tool: Tool): string | undefined
  now?: () => number
}
export class BossProviderRouting {
  private observing = false
  private checkedAt = 0
  private now: () => number
  private deps: RoutingDeps
  constructor(deps: RoutingDeps) { this.deps = deps; this.now = deps.now ?? Date.now }
  availability(tool: Tool): BossAvailability {
    if(!this.deps.eligible(tool))return{tool,machine:this.deps.machine,account:null,healthRevision:'',canAttempt:false,reason:'disconnected'} // i18n-ignore: structural routing status
    const binding = this.deps.binding(tool)
    const base = { tool, machine: this.deps.machine, account: binding?.accountKey ?? null, healthRevision: '', ...(binding ? { generation: binding.generation } : {}) }
    if (!binding || binding.machine !== this.deps.machine) return { ...base, canAttempt: false, reason: 'unknown-account' }
    const state=this.deps.health.accountState({tool,account:binding.accountKey,machine:binding.machine},this.deps.model?.(tool))
    const healthRevision=crypto.createHash('sha256').update(JSON.stringify([binding.generation,state])).digest('hex')
    const canAttempt=state.known&&!state.blocked,block=state.block

    return { ...base, healthRevision, canAttempt, ...(block ? { block } : {}), ...(!canAttempt ? { reason: 'quota-or-unverified' as const } : {}) }
  }
  /** Pure authorization only. No fallback is inferred from connected/eligible state. */
  select(request: BossRouteRequest): BossRoute {
    const pending = (reason: string): BossRoute => ({ permitted: false, reason, retryAt: this.now() + 60_000, operationId: request.operationId })
    if (!request.operationId || !request.requestIds.length || !request.author.id || !request.inputRevision || !request.contextRevision ||
      !request.owner.id || !request.owner.generation || !Number.isFinite(request.acceptedAt) || request.owner.cancelled || request.owner.inFlight || !this.deps.owns(request)) return pending('owner-or-context')
    if (request.source && !request.source.stopped) return pending('source-stop-uncertain')
    let target = request.preferred
    const authorization = request.switchAuthorization
    if (authorization.kind === 'explicit') {
      if (!authorization.decisionId) return pending('missing-decision')
      target = authorization.target
    } else if (authorization.kind === 'confirmed-quota') {
      const policy = this.deps.policy(), source = request.source, preferred = this.availability(request.preferred)
      if (!policy.enabled || policy.since !== authorization.policySince || request.acceptedAt < policy.since || request.author.role !== 'user' ||
        !['device', 'live'].includes(request.origin) || request.runId || !authorization.evidenceId || request.fallbackUsed) return pending('quota-permission')
      if (source) {
        const evidence = source.quota, binding = this.deps.health.bindingFor(source.attemptRef), currentSource=this.deps.binding(source.tool)
        if (!source.stopped || currentSource?.accountKey!==source.accountKey || currentSource.machine!==source.machine || evidence.at < policy.since || evidence.evidenceId !== authorization.evidenceId || evidence.operationId !== request.operationId ||
          evidence.attemptRef !== source.attemptRef || evidence.tool !== source.tool || evidence.accountKey !== source.accountKey || evidence.machine !== source.machine ||
          evidence.generation !== source.generation || !evidence.providerConfirmed || evidence.scope !== 'account' || source.machine !== this.deps.machine ||
          binding?.tool !== source.tool || binding.accountKey !== source.accountKey || binding.machine!==source.machine || binding.generation!==source.generation || !this.deps.observationOwned(evidence) ||
          !this.deps.health.accountStopAcknowledged({tool:source.tool,account:source.accountKey,machine:source.machine},{at:evidence.at,attemptId:source.attemptRef,resetAt:evidence.resetAt,scope:'account'})) return pending('source-not-confirmed')
        target = source.tool === 'claude' ? 'codex' : 'claude'
      } else {
        // A NEW request may use a still-valid confirmed block; historical failed operations are never revived.
        if (!preferred.block || preferred.block.scope!=='account' || preferred.block.since !== authorization.blockSince ||
          authorization.evidenceId !== `block:${request.preferred}:${preferred.account}:${preferred.block.since}`) return pending('missing-quota-evidence')
        target = request.preferred === 'claude' ? 'codex' : 'claude'
      }
    } else if (request.source) return pending('missing-switch-permission')
    if (!request.allowedProviders.includes(target) || (request.pinnedProvider && request.pinnedProvider !== target) || !this.deps.permits(request, target)) return pending('provider-restriction')
    const available = this.availability(target)
    if (!available.canAttempt || !available.account || !available.generation) return pending(available.reason ?? 'unavailable')
    return { permitted: true, tool: target, account: available.account, machine: available.machine, generation: available.generation, healthRevision: available.healthRevision,
      operationId: request.operationId, inputRevision: request.inputRevision, contextRevision: request.contextRevision }
  }
  /** Call after the owner has persisted its unique attempt intent, BEFORE any provider transport. */
  bindAttempt(attemptRef: string, captured: BossBindingSnapshot): boolean {
    if (captured.machine !== this.deps.machine || !this.deps.eligible(captured.tool) || !sameBossBinding(captured, this.deps.binding(captured.tool))) return false
    this.deps.health.bindSession(attemptRef, captured)
    return true
  }
  observeQuota(observation: ConfirmedQuotaObservation): 'applied' | 'stale' | 'unscoped' {
    const binding = this.deps.health.bindingFor(observation.attemptRef)
    if (!observation.providerConfirmed || observation.scope === 'unknown' || observation.scope==='model'&&!observation.model || observation.machine !== this.deps.machine ||
      !observation.operationId || !observation.evidenceId || !observation.generation || !this.deps.observationOwned(observation) ||
      binding?.tool !== observation.tool || binding.accountKey !== observation.accountKey || binding.machine!==observation.machine || binding.generation!==observation.generation) return 'unscoped'
    return this.deps.health.observeAccountStop({tool:observation.tool,account:observation.accountKey,machine:observation.machine},{at:observation.at,attemptId:observation.attemptRef,resetAt:observation.resetAt,scope:observation.scope,...(observation.model?{model:observation.model}:{})})
  }
  /** Bound durable acknowledgement for an owner journal; never read the currently active account as a substitute. */
  observeQuotaReceipt(observation: ConfirmedQuotaObservation): { status: 'applied'|'stale'|'unscoped'; revision: number } {
    const status=this.observeQuota(observation)
    const revision=status==='unscoped'?0:this.deps.health.accountState({tool:observation.tool,account:observation.accountKey,machine:observation.machine},observation.model).revision
    return {status,revision}
  }
  /** ONE serialized, health-only pump in THREADS; legacy Relay owns the mutually exclusive mode. */
  async refresh(now = this.now()): Promise<void> {
    if (this.observing || (this.checkedAt && now - this.checkedAt < 60_000)) return
    this.observing = true; this.checkedAt = now
    try {
      const observations = await Promise.allSettled((['claude', 'codex'] as const).map(async tool => {
        if (!this.deps.eligible(tool)) return
        const captured = this.deps.binding(tool)
        if (!captured || captured.machine !== this.deps.machine) return
        // Observe the generation boundary BEFORE the attributed read begins.
        this.deps.health.accountState({tool,account:captured.accountKey,machine:captured.machine},this.deps.model?.(tool))
        const quota = await this.deps.read(captured).catch(() => null)
        // An unproven reader/config change is discarded; never relabel the result as the new active account.
        if (quota && sameBossBinding(captured, this.deps.binding(tool)) && captured.readRevision === this.deps.binding(tool)?.readRevision) this.deps.health.observeAccountReading({tool,account:captured.accountKey,machine:captured.machine},quota,this.now())
      }))
      const failure = observations.find(r => r.status === 'rejected')
      if (failure?.status === 'rejected') throw failure.reason
    } finally { this.observing = false }
  }
}
