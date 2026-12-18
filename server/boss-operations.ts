// Main weevboss's scheduler record. Exact inputs and partial output stay private; health remains in ProviderHealth.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Tool } from '../shared/api.ts'
import type { BossOrigin } from './boss-origins.ts'
import type { BossBindingSnapshot } from './boss-bindings.ts'
import type { BossRoute, BossRouteRequest, ConfirmedQuotaObservation } from './boss-provider-routing.ts'

export const bossRevision = (value: string) => crypto.createHash('sha256').update(value).digest('hex')
export interface BossRequestIdentity {
  author: BossRouteRequest['author']
  requestOrigin?: string
  runId?: string
  allowedProviders?: Tool[]
  pinnedProvider?: Tool
  restrictions?: string[]
}
export interface BossAttempt {
  id: string
  at: number
  binding: BossBindingSnapshot
  model: string
  effort: string
  nativeId?: string
  request: BossRouteRequest
  phase: 'reserved' | 'queued' | 'running' | 'completed' | 'quota' | 'uncertain'
  partial?: string
  quota?: ConfirmedQuotaObservation
  healthAck?: 'applied' | 'stale' | 'unscoped'
  closedAt?: number
}
export interface BossOperation {
  id: string
  requests: { id: string; text: string; origin: BossOrigin; identity: BossRequestIdentity; at: number }[]
  text: string
  preferred: Tool
  inputRevision: string
  contextRevision: string
  context?: string
  generation: string
  cancelGeneration: number
  cancelled: boolean
  parent?: string
  attempts: BossAttempt[]
  fallbackUsed: boolean
  authorization?: BossRouteRequest['switchAuthorization']
  phase: 'pending' | 'queued' | 'running' | 'completed' | 'uncertain' | 'cancelled'
}
export class BossOperations {
  private file: string
  private records: Record<string, BossOperation> = {}
  constructor(dir: string) {
    this.file = path.join(dir, 'operations.json')
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      if (saved.v !== 1 || !saved.operations || typeof saved.operations !== 'object' || Array.isArray(saved.operations) ||
        !Object.entries(saved.operations).every(([id, op]) => { const o=op as BossOperation;return o?.id===id && Array.isArray(o.requests) && o.requests.length && typeof o.text==='string' && typeof o.generation==='string' && Array.isArray(o.attempts) })) throw new Error('Invalid boss operation journal') // i18n-ignore: startup invariant
      this.records = saved.operations
    } catch (error) { if (fs.existsSync(this.file)) throw error }
  }
  private save(next: Record<string, BossOperation>) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 })
    const temp = this.file + '.tmp', fd = fs.openSync(temp, 'w', 0o600)
    try { fs.writeFileSync(fd, JSON.stringify({ v: 1, operations: next })); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
    fs.renameSync(temp, this.file)
    const dir=fs.openSync(path.dirname(this.file),'r');try{fs.fsyncSync(dir)}finally{fs.closeSync(dir)}
    this.records = next
  }
  get(id: string): BossOperation | undefined {
    const op=Object.hasOwn(this.records,id)?this.records[id]:undefined
    return op ? structuredClone(op.parent ? this.records[op.parent] : op) : undefined
  }
  all(): BossOperation[] { return Object.values(this.records).filter(op=>!op.parent).map(op=>structuredClone(op)) }
  update(id: string, change: (operation: BossOperation) => void): BossOperation {
    const op=this.get(id)
    if(!op)throw new Error('Unknown boss operation') // i18n-ignore: internal invariant
    const next=structuredClone(this.records);change(op);next[op.id]=op;this.save(next);return structuredClone(op)
  }
  accept(id: string, text: string, origin: BossOrigin, identity: BossRequestIdentity, preferred: Tool, at: number): BossOperation {
    const old = Object.hasOwn(this.records,id)?this.records[id]:undefined
    if(old){
      const request=old.requests.find(r=>r.id===id)
      if(!request || request.text!==text || request.origin!==origin || JSON.stringify(request.identity)!==JSON.stringify(identity))throw new Error('Conflicting boss request identity') // i18n-ignore: internal invariant
      return this.get(id)!
    }
    const op:BossOperation={id,requests:[{id,text,origin,identity:structuredClone(identity),at}],text,preferred,inputRevision:bossRevision(text),contextRevision:'pending',generation:crypto.randomUUID(),cancelGeneration:0,cancelled:false,attempts:[],fallbackUsed:false,phase:'pending'}
    const next=structuredClone(this.records);Object.defineProperty(next,id,{value:op,enumerable:true,writable:true,configurable:true});this.save(next);return structuredClone(op)
  }
  /** Combine only unsent requests, preserving every exact original and its identity. */
  combine(ids: readonly string[], text: string): BossOperation | undefined {
    const ops=[...new Map(ids.map(id=>this.get(id)).filter((op):op is BossOperation=>!!op).map(op=>[op.id,op])).values()]
    if(!ops.length)return undefined
    const root=ops[0]
    if(ops.some(op=>op.cancelled||op.attempts.length||op.phase!=='pending'))return ops.length===1&&root.text===text?root:undefined
    const next=structuredClone(this.records), op=next[root.id]
    op.requests=ops.flatMap(o=>o.requests);op.text=text;op.inputRevision=bossRevision(text);op.contextRevision='pending';delete op.context
    for(const child of ops.slice(1))next[child.id].parent=root.id
    this.save(next);return this.get(root.id)!
  }
  authorize(id: string, authorization: BossRouteRequest['switchAuthorization']): BossOperation {
    return this.update(id,op=>{if(op.cancelled||['running','uncertain','completed'].includes(op.phase))throw new Error('Stale boss authorization');op.authorization=structuredClone(authorization)}) // i18n-ignore: internal invariant
  }
  context(id: string, text: string): BossOperation {
    return this.update(id,op=>{if(op.attempts.length && op.context!==text)throw new Error('Dispatched context is immutable');op.context=text;op.contextRevision=bossRevision(text)}) // i18n-ignore: internal invariant
  }
  request(op: BossOperation, authorization: BossRouteRequest['switchAuthorization'] = op.authorization ?? {kind:'none'}): BossRouteRequest {
    const first=op.requests[0],source=op.attempts.at(-1), identities=op.requests.map(r=>r.identity)
    const sourceQuota=source?.quota
    const allowed=(['claude','codex'] as const).filter(tool=>identities.every(i=>(i.allowedProviders??[op.preferred]).includes(tool)))
    return{operationId:op.id,requestIds:op.requests.map(r=>r.id),origin:first.origin,author:first.identity.author,...(first.identity.runId?{runId:first.identity.runId}:{}),acceptedAt:Math.min(...op.requests.map(r=>r.at)),preferred:op.preferred,
      allowedProviders:allowed,...(identities.some(i=>i.pinnedProvider)?{pinnedProvider:identities.find(i=>i.pinnedProvider)!.pinnedProvider}:{}),restrictions:identities.flatMap(i=>i.restrictions??[]),inputRevision:op.inputRevision,contextRevision:op.contextRevision,
      owner:{id:'main',generation:op.generation,cancelGeneration:op.cancelGeneration,cancelled:op.cancelled,inFlight:!!source&&['reserved','queued','running','uncertain'].includes(source.phase)},
      ...(source&&sourceQuota?{source:{attemptRef:source.id,tool:source.binding.tool,accountKey:source.binding.accountKey,machine:source.binding.machine,generation:source.binding.generation,stopped:!!source.closedAt,quota:sourceQuota}}:{}),fallbackUsed:op.fallbackUsed,switchAuthorization:authorization}
  }
  owns(request: BossRouteRequest): boolean {
    const op=this.get(request.operationId)
    if(!op || op.cancelled || op.generation!==request.owner.generation || op.cancelGeneration!==request.owner.cancelGeneration || op.inputRevision!==request.inputRevision || op.contextRevision!==request.contextRevision)return false
    const last=op.attempts.at(-1)
    return JSON.stringify(this.request(op))===JSON.stringify(request) || !!last&&['reserved','queued'].includes(last.phase)&&JSON.stringify(last.request)===JSON.stringify(request)
  }
  observationOwned(observation: ConfirmedQuotaObservation): boolean {
    const op=this.get(observation.operationId),attempt=op?.attempts.find(a=>a.id===observation.attemptRef)
    return !!attempt&&JSON.stringify(attempt.quota)===JSON.stringify(observation)
  }
  reserve(id: string, route: Extract<BossRoute,{permitted:true}>, binding: BossBindingSnapshot, model: string, effort: string, at: number): BossAttempt {
    const attempt:BossAttempt={id:crypto.randomUUID(),at,binding:structuredClone(binding),model,effort,phase:'reserved',request:this.request(this.get(id)!)}
    this.update(id,op=>{
      if(op.cancelled||op.inputRevision!==route.inputRevision||op.contextRevision!==route.contextRevision||binding.tool!==route.tool||binding.accountKey!==route.account||binding.generation!==route.generation||binding.machine!==route.machine)throw new Error('Stale boss launch intent') // i18n-ignore: internal invariant
      const previous=op.attempts.at(-1)
      if(previous){if(op.fallbackUsed||previous.phase!=='quota'||!previous.closedAt||previous.healthAck==='unscoped'||!previous.healthAck||previous.binding.tool===binding.tool)throw new Error('Boss counterpart is not confirmed');op.fallbackUsed=true} // i18n-ignore: internal invariant
      op.attempts.push(attempt);op.phase='queued'
    })
    return attempt
  }
  cancel(at: number) {
    const next=structuredClone(this.records)
    for(const op of Object.values(next))if(!op.parent&&op.phase!=='completed'&&op.requests.some(r=>r.at<=at)){op.cancelled=true;op.cancelGeneration++;op.phase='cancelled'}
    this.save(next)
  }
}
