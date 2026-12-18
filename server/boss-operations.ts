// Main weevboss's scheduler record. Exact inputs and partial output stay private; health remains in ProviderHealth.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Queued } from './boss-turns.ts'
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
  nativeTurnId?: string
  nativeMessageId?: string
  nativeInputAt?:number
  pane?: string
  input?: string
  context?: string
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
  queue?: Queued
  legacyDispatch?: Queued['dispatch']
  generation: string
  cancelGeneration: number
  cancelled: boolean
  parent?: string
  attempts: BossAttempt[]
  preparations?: BossAttempt[]
  fallbackUsed: boolean
  authorization?: BossRouteRequest['switchAuthorization']
  phase: 'pending' | 'queued' | 'running' | 'completed' | 'uncertain' | 'cancelled'
}
export class BossOperations {
  private file: string
  private records: Record<string, BossOperation> = {}
  private files:Record<string,{file?:string;phase:BossOperation['phase'];parent?:string;at:number;native:{id:string;message?:string}[]}>={}
  private bodyDir:string
  private persistenceFailed=false
  constructor(dir: string) {
    this.file = path.join(dir, 'operations.json')
    this.bodyDir=path.join(dir,'operation-records')
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      if(saved.v===2){
        if(!saved.files||typeof saved.files!=='object'||Array.isArray(saved.files)||!Object.values(saved.files).every((value:any)=>/^[a-f0-9]{64}\.json$/.test(value.file)&&Array.isArray(value.native)&&['pending','queued','running','completed','uncertain','cancelled'].includes(value.phase))||saved.checksum!==bossRevision(JSON.stringify(saved.files)))throw new Error('Invalid boss operation index') // i18n-ignore: storage invariant
        this.files=saved.files;return
      }
      if (saved.v !== 1 || !saved.operations || typeof saved.operations !== 'object' || Array.isArray(saved.operations) ||
        !Object.entries(saved.operations).every(([id, op]) => { const o=op as BossOperation;return o?.id===id && Array.isArray(o.requests) && o.requests.length && typeof o.text==='string' && typeof o.generation==='string' && Array.isArray(o.attempts) })) throw new Error('Invalid boss operation journal') // i18n-ignore: startup invariant
      this.records = saved.operations
      for(const [id,op] of Object.entries(this.records))this.files[id]=this.descriptor(op)
    } catch (error) { if (fs.existsSync(this.file)) throw error }
  }
  private descriptor(op:BossOperation,file?:string){return{...(file?{file}:{}),phase:op.phase,...(op.parent?{parent:op.parent}:{}),at:op.requests[0].at,native:op.attempts.filter(a=>a.nativeId).map(a=>({id:a.nativeId!,...(a.nativeMessageId?{message:a.nativeMessageId}:{})}))}}
  private raw(id:string):BossOperation|undefined{
    const descriptor=Object.hasOwn(this.files,id)?this.files[id]:undefined
    if(!descriptor)return
    if(!Object.hasOwn(this.records,id)){
      const text=fs.readFileSync(path.join(this.bodyDir,descriptor.file!),'utf8')
      if(bossRevision(text)+'.json'!==descriptor.file)throw new Error('Boss operation fingerprint mismatch') // i18n-ignore: storage invariant
      const op=JSON.parse(text) as BossOperation
      if(op.id!==id||!Array.isArray(op.requests)||!op.requests.length||!Array.isArray(op.attempts)||typeof op.text!=='string'||typeof op.generation!=='string')throw new Error('Invalid boss operation record') // i18n-ignore: startup invariant
      this.records[id]=op
    }
    return this.records[id]
  }
  private save(next: Record<string, BossOperation>) {
    try{
    fs.mkdirSync(this.bodyDir,{recursive:true,mode:0o700})
    const descriptors={...this.files},obsolete:string[]=[]
    // Immutable files precede ONE atomic index commit, so grouping/cancellation cannot become half visible.
    for(const [id,op] of Object.entries(next)){
      if(this.records[id]===op&&descriptors[id]?.file)continue
      const text=JSON.stringify(op),name=crypto.createHash('sha256').update(text).digest('hex')+'.json',target=path.join(this.bodyDir,name),temp=target+'.tmp'
      const fd=fs.openSync(temp,'w',0o600);try{fs.writeFileSync(fd,text);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
      fs.renameSync(temp,target)
      if(descriptors[id]?.file&&descriptors[id].file!==name)obsolete.push(descriptors[id].file!)
      Object.defineProperty(descriptors,id,{value:this.descriptor(op,name),enumerable:true,writable:true,configurable:true})
    }
    const bodies=fs.openSync(this.bodyDir,'r');try{fs.fsyncSync(bodies)}finally{fs.closeSync(bodies)}
    const temp=this.file+'.tmp',fd=fs.openSync(temp,'w',0o600)
    try{fs.writeFileSync(fd,JSON.stringify({v:2,files:descriptors,checksum:bossRevision(JSON.stringify(descriptors))}));fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
    fs.renameSync(temp,this.file)
    const dir=fs.openSync(path.dirname(this.file),'r');try{fs.fsyncSync(dir)}finally{fs.closeSync(dir)}
    this.records=next;this.files=descriptors
    const cached=Object.keys(this.records).filter(id=>this.files[id]?.parent||['completed','cancelled'].includes(this.files[id]?.phase)).sort((a,b)=>this.files[a].at-this.files[b].at)
    while(Object.keys(this.records).length>128&&cached.length)delete this.records[cached.shift()!]
    for(const file of obsolete)if(!Object.values(descriptors).some(d=>d.file===file))try{fs.unlinkSync(path.join(this.bodyDir,file))}catch{ /* an orphan is harmless; current evidence stays referenced */ }
    }catch(error){this.persistenceFailed=true;throw error}
  }
  get(id: string): BossOperation | undefined {
    const op=this.raw(id)
    return op ? structuredClone(op.parent ? this.raw(op.parent) : op) : undefined
  }
  all(): BossOperation[] { return Object.keys(this.files).filter(id=>!this.files[id].parent).map(id=>this.get(id)!) }
  active():BossOperation[]{return Object.keys(this.files).filter(id=>!this.files[id].parent&&!['completed','cancelled'].includes(this.files[id].phase)).map(id=>this.get(id)!)}
  recent(count=20):BossOperation[]{return Object.keys(this.files).filter(id=>!this.files[id].parent).sort((a,b)=>this.files[b].at-this.files[a].at).slice(0,count).map(id=>this.get(id)!)}
  forNative(nativeId:string,messages?:readonly string[]):BossOperation[]{const ids=messages?new Set(messages):undefined;return Object.keys(this.files).filter(id=>!this.files[id].parent&&this.files[id].native.some(n=>n.id===nativeId&&(!ids||!!n.message&&ids.has(n.message)))).map(id=>this.get(id)!)}
  update(id: string, change: (operation: BossOperation) => void): BossOperation {
    const op=this.get(id)
    if(!op)throw new Error('Unknown boss operation') // i18n-ignore: internal invariant
    const next={...this.records};change(op);if(op.cancelled)op.phase='cancelled';if(JSON.stringify(next[op.id])===JSON.stringify(op))return structuredClone(op);next[op.id]=op;this.save(next);return structuredClone(op)
  }
  accept(id: string, text: string, origin: BossOrigin, identity: BossRequestIdentity, preferred: Tool, at: number): BossOperation {
    const old = this.raw(id)
    if(old){
      const request=old.requests.find(r=>r.id===id)
      if(!request || request.text!==text || request.origin!==origin || JSON.stringify(request.identity)!==JSON.stringify(identity))throw new Error('Conflicting boss request identity') // i18n-ignore: internal invariant
      return this.get(id)!
    }
    const op:BossOperation={id,requests:[{id,text,origin,identity:structuredClone(identity),at}],text,preferred,inputRevision:bossRevision(text),contextRevision:'pending',generation:crypto.randomUUID(),cancelGeneration:0,cancelled:false,attempts:[],fallbackUsed:false,phase:'pending'}
    const next={...this.records};Object.defineProperty(next,id,{value:op,enumerable:true,writable:true,configurable:true});this.save(next);return structuredClone(op)
  }
  /** Combine only unsent requests, preserving every exact original and its identity. */
  combine(ids: readonly string[], text: string): BossOperation | undefined {
    const ops=[...new Map(ids.map(id=>this.get(id)).filter((op):op is BossOperation=>!!op).map(op=>[op.id,op])).values()]
    if(!ops.length)return undefined
    const root=ops[0]
    if(ops.length===1&&root.text===text)return root
    const retry=!!root.attempts.length&&root.attempts.at(-1)?.phase==='quota'&&!!root.attempts.at(-1)?.closedAt&&!root.fallbackUsed&&root.phase==='pending'
    if(ops.some(op=>op.cancelled||op.attempts.length&&!(op.id===root.id&&retry)||op.phase!=='pending'))return ops.length===1&&root.text===text?root:undefined
    const next={...this.records}, op=structuredClone(next[root.id]);next[root.id]=op
    op.requests=ops.flatMap(o=>o.requests);op.text=text;op.inputRevision=bossRevision(text);op.contextRevision='pending';delete op.context
    for(const child of ops.slice(1))next[child.id]={...next[child.id],parent:root.id}
    this.save(next);return this.get(root.id)!
  }
  authorize(id: string, authorization: BossRouteRequest['switchAuthorization']): BossOperation {
    return this.update(id,op=>{if(op.cancelled||['running','uncertain','completed'].includes(op.phase))throw new Error('Stale boss authorization');op.authorization=structuredClone(authorization)}) // i18n-ignore: internal invariant
  }
  context(id: string, text: string): BossOperation {
    return this.update(id,op=>{if(op.attempts.length && op.context!==text && !(op.attempts.at(-1)?.phase==='quota'&&op.attempts.at(-1)?.closedAt&&!op.fallbackUsed))throw new Error('Dispatched context is immutable');op.context=text;op.contextRevision=bossRevision(text)}) // i18n-ignore: internal invariant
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
    if(this.persistenceFailed || !op || op.cancelled || op.generation!==request.owner.generation || op.cancelGeneration!==request.owner.cancelGeneration || op.inputRevision!==request.inputRevision || op.contextRevision!==request.contextRevision || JSON.stringify(op.authorization??{kind:'none'})!==JSON.stringify(request.switchAuthorization))return false
    const last=op.attempts.at(-1)
    return JSON.stringify(this.request(op))===JSON.stringify(request) || !!last&&['reserved','queued','uncertain'].includes(last.phase)&&JSON.stringify(last.request)===JSON.stringify(request)
  }
  observationOwned(observation: ConfirmedQuotaObservation): boolean {
    const op=this.get(observation.operationId),attempt=op?.attempts.find(a=>a.id===observation.attemptRef)
    return !this.persistenceFailed&&!!attempt&&attempt.binding.tool===observation.tool&&attempt.binding.accountKey===observation.accountKey&&attempt.binding.machine===observation.machine&&attempt.binding.generation===observation.generation&&(!observation.nativeId||attempt.nativeId===observation.nativeId)&&JSON.stringify(attempt.quota)===JSON.stringify(observation)
  }
  reserve(id: string, route: Extract<BossRoute,{permitted:true}>, binding: BossBindingSnapshot, model: string, effort: string, at: number): BossAttempt {
    const attempt:BossAttempt={id:crypto.randomUUID(),at,binding:structuredClone(binding),model,effort,phase:'reserved',request:this.request(this.get(id)!),context:this.get(id)!.context}
    this.update(id,op=>{
      if(op.cancelled||op.inputRevision!==route.inputRevision||op.contextRevision!==route.contextRevision||binding.tool!==route.tool||binding.accountKey!==route.account||binding.generation!==route.generation||binding.machine!==route.machine)throw new Error('Stale boss launch intent') // i18n-ignore: internal invariant
      const previous=op.attempts.at(-1)
      if(previous){if(op.fallbackUsed||previous.phase!=='quota'||!previous.closedAt||previous.healthAck!=='applied'||previous.binding.tool===binding.tool)throw new Error('Boss counterpart is not confirmed');op.fallbackUsed=true} // i18n-ignore: internal invariant
      op.attempts.push(attempt);op.phase='queued'
    })
    return attempt
  }
  /** No transport began: retain the prepared intent, without spending a provider attempt or fallback right. */
  abandon(id:string,attemptRef:string){
    return this.update(id,op=>{const last=op.attempts.at(-1);if(last?.id!==attemptRef||last.phase!=='reserved')throw new Error('Ambiguous intent cannot be abandoned');op.preparations=[...(op.preparations??[]),op.attempts.pop()!];op.fallbackUsed=op.attempts.length>1;op.phase='pending'}) // i18n-ignore: internal invariant
  }
  cancel(at: number) {
    const next={...this.records};let changed=false
    for(const current of this.active())if(!current.cancelled&&current.requests.some(r=>r.at<=at)){
      const op=structuredClone(current);op.cancelled=true;op.cancelGeneration++;op.phase='cancelled';next[op.id]=op;changed=true
    }
    if(changed)try{this.save(next)}catch(error){
      // Saving can fail, but the live owner's launch rights are still revoked before owned shutdown is requested.
      this.records=next
      for(const [id,op] of Object.entries(next))if(op.cancelled)this.files[id]={...this.files[id],phase:'cancelled'}
      throw error
    }
  }
}
