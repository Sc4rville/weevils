// A transport/context facade over the ONE canonical route authority. SideTalks retains scheduling and durability.
import crypto from 'node:crypto'
import type { BossProviderRouting, BossRouteRequest, ConfirmedQuotaObservation } from './boss-provider-routing.ts'
import type { BossBindingSnapshot } from './boss-bindings.ts'
import { sameBossBinding } from './boss-bindings.ts'
import { readQuotaContinuity } from './quota-continuity.ts'
import { validSideQuota, InlinePending, type InlineOperation, type InlineAttempt, type InlineRuntime, type InlineSelection, type InlineQuotaObservation } from './inline-operation.ts'
import type { ForkAnswer, ForkHooks } from './side-talks.ts'
import type { SideWait, Tool } from '../shared/api.ts'

export const inlineRevision = (value: string) => crypto.createHash('sha256').update(value).digest('hex')
export const inlineEvidence = (o: Readonly<InlineQuotaObservation>): ConfirmedQuotaObservation => ({ evidenceId:o.id,operationId:o.operationId,attemptRef:o.attemptRef,...(o.nativeId?{nativeId:o.nativeId}:{}),tool:o.tool,accountKey:o.accountKey,machine:o.machine,generation:o.accountGeneration??'',at:o.failure.at,resetAt:o.failure.resetAt,scope:o.failure.scope,...(o.failure.scope==='model'&&(o.failure.model??o.model)?{model:o.failure.model??o.model}:{}),providerConfirmed:true,...(o.providerEvidence?{providerEvidence:o.providerEvidence}:{}) })
export function inlineRequest(op: Readonly<InlineOperation>, providers: BossProviderRouting): BossRouteRequest | null {
  if(!op.identity || op.identity.author.role!=='user' || op.identity.runId || !op.acceptedAt || !op.preferred || !op.generation || !op.dispatchId || !op.inputRevision || !op.contextRevision || op.contextRevision==='pending')return null
  const source=op.attempts.at(-1), publication=source?.quotaPublication,policy=readQuotaContinuity()
  let authorization:BossRouteRequest['switchAuthorization']={kind:'none'}
  if(policy.enabled){
    if(source?.state==='quota'&&publication?.status==='applied'&&source.exit?.event==='close')authorization={kind:'confirmed-quota',policySince:policy.since,evidenceId:publication.observation.id}
    else if(!source){const available=providers.availability(op.preferred);if(available.block?.scope==='account')authorization={kind:'confirmed-quota',policySince:policy.since,blockSince:available.block.since,evidenceId:`block:${op.preferred}:${available.account}:${available.block.since}`}}
  }
  return {operationId:op.id,requestIds:op.requests.map(q=>q.key),origin:'device',author:op.identity.author,acceptedAt:op.acceptedAt,preferred:op.preferred,allowedProviders:op.identity.allowedProviders??[op.preferred],...(op.identity.pinnedProvider?{pinnedProvider:op.identity.pinnedProvider}:{}),restrictions:op.identity.restrictions??[],inputRevision:op.inputRevision,contextRevision:op.contextRevision,
    owner:{id:(op.manual?'side:':'inline:')+op.root,generation:`${op.generation}:${op.dispatchId}`,cancelGeneration:op.cancelGeneration??0,cancelled:op.state==='revoked',inFlight:false},
    ...(source&&publication?{source:{attemptRef:source.id,tool:source.engine,accountKey:source.account,machine:source.machine,generation:source.accountGeneration??'',stopped:source.exit?.event==='close',quota:inlineEvidence(publication.observation)}}:{}),fallbackUsed:op.fallbackUsed,switchAuthorization:authorization}
}
// Availability is used for the explanation only. Only select() may grant a launch.
export function sideWait(op: InlineOperation, providers: BossProviderRouting, now = Date.now()): SideWait | undefined {
  const preferred = op.preferred
  const last = op.attempts.at(-1), publication = last?.quotaPublication
  if (last?.failure?.reason === 'auth') return { reason: 'auth', causes: [] }
  if (op.state === 'uncertain' || last?.transportBegun && !last.exit) return { reason: 'interrupted', causes: [] }
  if (!preferred || !op.identity || last && (!publication || publication.status !== 'applied' ||
      !validSideQuota(publication.observation))) return { reason: 'unconfirmed', causes: [] }
  const policy = readQuotaContinuity()
  const causes: SideWait['causes'] = []
  function describe(tool: Tool) {
    const { block, canAttempt, reason } = providers.availability(tool)
    if (!canAttempt) {
      const weekly = block?.window === 'week' || op.attempts.some(a => a.engine === tool &&
        a.failure?.at === block?.since && a.quotaPublication?.observation.providerEvidence?.rateLimitType === 'seven_day')
      causes.push({ tool, reason: block ? (block.scope === 'model' ? 'model' : weekly ? 'weekly' : 'quota')
        : reason === 'disconnected' ? 'disconnected' : 'unknown',
        ...(block?.resetAt && block.resetAt > now ? { resetAt: block.resetAt } : {}) })
    }
    return { block, canAttempt }
  }
  const first = describe(preferred)
  if (!last && first.canAttempt) return undefined
  if (last && !first.block) return { reason: 'unconfirmed', causes }
  if (first.block?.scope !== 'account') return { reason: 'waiting', causes }
  if (!policy.enabled || !op.acceptedAt || op.acceptedAt < policy.since || last && (last.failure?.at ?? 0) < policy.since)
    return { reason: 'consent', causes }
  const other = preferred === 'claude' ? 'codex' : 'claude'
  if (op.identity.pinnedProvider || !op.identity.allowedProviders?.includes(other) || op.identity.restrictions?.length)
    return { reason: 'restricted', causes }
  const second = describe(other)
  if (!second.canAttempt || op.fallbackUsed || last?.engine === other) return { reason: 'waiting', causes }
  return undefined
}

interface InlineHost {
  providers: BossProviderRouting
  binding(tool:Tool):BossBindingSnapshot|null
  policy(tool:Tool,text:string):{model:string;effort:string;supported:boolean}
  context(op:InlineOperation,brief:string):Promise<string>
  run(selection:InlineSelection,attempt:InlineAttempt,context:string,hooks:ForkHooks):Promise<ForkAnswer>
}
export function createInlineRuntime(host:InlineHost):InlineRuntime {
  return {
    context:(op,brief)=>host.context(op as InlineOperation,brief),
    select:async op=>{
      const request=inlineRequest(op,host.providers)
      if(!request)return null
      const route=host.providers.select(request)
      if(!route.permitted)return null
      const binding=host.binding(route.tool),policy=host.policy(route.tool,op.requests.map(q=>q.text).join('\n\n'))
      if(!binding||!policy.supported||binding.accountKey!==route.account||binding.generation!==route.generation||binding.machine!==route.machine)return null
      return {engine:route.tool,account:route.account,machine:route.machine,accountGeneration:route.generation,model:policy.model,effort:policy.effort,binding,request,route}
    },
    eligible:async (selected,op)=>{
      if(!selected.request||!selected.binding)return false
      const route=host.providers.select(selected.request),policy=host.policy(selected.engine,op.requests.map(q=>q.text).join('\n\n'))
      return route.permitted&&route.tool===selected.engine&&route.account===selected.account&&route.generation===selected.accountGeneration&&sameBossBinding(selected.binding,host.binding(selected.engine))&&policy.supported&&policy.model===selected.model&&policy.effort===selected.effort
    },
    continuity:async (_op,_source,selected)=>!!selected.request&&host.providers.select(selected.request).permitted,
    quota:async observation=>{
      if (!validSideQuota(observation)) return { observationId: observation.id, status: 'unscoped' }
      const receipt=host.providers.observeQuotaReceipt(inlineEvidence(observation))
      return {observationId:observation.id,status:receipt.status,revision:receipt.revision}
    },
    run:async (selection,attempt,context,hooks)=>{
      if(!hooks.owns?.()||!attempt.request||!selection.binding||attempt.transportBegun)throw new InlinePending(true)
      const route=host.providers.select(attempt.request),policy=host.policy(selection.engine,hooks.said)
      if(!route.permitted||route.tool!==selection.engine||route.account!==selection.account||route.generation!==selection.accountGeneration||!sameBossBinding(selection.binding,host.binding(selection.engine))||!policy.supported||policy.model!==selection.model||policy.effort!==selection.effort)throw new InlinePending()
      if(!host.providers.bindAttempt(attempt.id,selection.binding))throw new InlinePending()
      return host.run(selection,attempt,context,hooks)
    },
  }
}
