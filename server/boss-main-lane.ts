// The main operation owner. No ordinary Threads/inline scheduler, account rotation or secondary health writer.
import type { BossTurns, Queued } from './boss-turns.ts'
import { BossOperations, type BossAttempt, type BossOperation } from './boss-operations.ts'
import { sameBossBinding, type BossBindingSnapshot } from './boss-bindings.ts'
import type { BossProviderRouting, BossRoute, ConfirmedQuotaObservation } from './boss-provider-routing.ts'
import type { Tool } from '../shared/api.ts'

export interface MainObservation {
 nativeId?:string
 pane?:string
 matched:boolean
 terminal?:'completed'|'quota'|'failed'
 partial?:string
 closedAt?:number
 quota?:ConfirmedQuotaObservation
}
export interface MainClaim {
 attempt:BossAttempt
 check():boolean
 /** Durable ambiguity fence immediately before the first transport side effect. */
 begin(nativeId?:string,pane?:string,input?:string):void
 /** Only a connection that provably never opened may remove the ambiguity fence. */
 unreached():void
 abandon():void
}
interface MainLaneHost {
 available():boolean
 prepare(operation:BossOperation,q:Queued):Promise<string>
 select(operation:BossOperation):BossRoute
 binding(tool:Tool):BossBindingSnapshot|null
 policy(tool:Tool,text:string):{model:string;effort:string;supported:boolean}
 send(operation:BossOperation,q:Queued,route:Extract<BossRoute,{permitted:true}>,claim:MainClaim):Promise<{id?:string;pane?:string}>
 observe(operation:BossOperation,attempt:BossAttempt):Promise<MainObservation>
 adopt(q:Queued):BossOperation|undefined
 attach(q:Queued,nativeId:string):void
}
export class BossMainLane {
 private busy=false
 private operations:BossOperations
 private turns:BossTurns
 private providers:BossProviderRouting
 private host:MainLaneHost
 constructor(operations:BossOperations,turns:BossTurns,providers:BossProviderRouting,host:MainLaneHost){this.operations=operations;this.turns=turns;this.providers=providers;this.host=host}
 private claim(op:BossOperation,q:Queued,route:Extract<BossRoute,{permitted:true}>):MainClaim|null{
  const policy=this.host.policy(route.tool,op.text),binding=this.host.binding(route.tool)
  if(!policy.supported||!binding||binding.accountKey!==route.account||binding.generation!==route.generation||binding.machine!==route.machine)return null
  let attempt=op.attempts.at(-1)
  if(!attempt||attempt.phase==='quota'){
   if(!op.context||op.contextRevision==='pending')return null
   attempt=this.operations.reserve(op.id,route,binding,policy.model,policy.effort,Date.now())
  }else if(attempt.phase!=='reserved')return null
  else if(attempt.model!==policy.model||attempt.effort!==policy.effort||!sameBossBinding(attempt.binding,binding)){this.operations.abandon(op.id,attempt.id);if(q.dispatch)this.turns.dispatchFailed(q,true);return this.claim(this.operations.get(op.id)!,q,route)}
  if(!this.providers.bindAttempt(attempt.id,binding))return null
  const ref=attempt.id,request=attempt.request
  let begun=false
  const check=()=>{
   const fresh=this.operations.get(op.id),last=fresh?.attempts.at(-1),selected=this.providers.select(request),currentPolicy=this.host.policy(route.tool,fresh?.text??op.text)
   return this.turns.queue.includes(q)&&q.text===op.text&&!!fresh&&!fresh.cancelled&&last?.id===ref&&(last.phase==='reserved'||begun&&last.phase==='uncertain')&&this.operations.owns(request)&&selected.permitted&&selected.tool===route.tool&&selected.account===route.account&&selected.generation===route.generation&&
    sameBossBinding(binding,this.host.binding(route.tool))&&currentPolicy.supported&&currentPolicy.model===policy.model&&currentPolicy.effort===policy.effort
  }
  return{attempt,check,begin:(nativeId,pane,input)=>{
   if(begun||!check())throw new Error('Main launch authority changed') // i18n-ignore: internal guard
   if(!q.dispatch)this.turns.reserveDispatch(q,nativeId??ref,route.tool)
   this.operations.update(op.id,o=>{const a=o.attempts.at(-1)!;a.phase='uncertain';if(nativeId)a.nativeId=nativeId;if(pane)a.pane=pane;if(input)a.input=input;o.phase='uncertain'});begun=true
  },unreached:()=>{
   this.operations.update(op.id,o=>{if(o.attempts.at(-1)?.id===ref){o.attempts.at(-1)!.phase='reserved';o.phase='pending'}})
   this.turns.dispatchFailed(q,true);begun=false
  },abandon:()=>{if(begun)throw new Error('Transport already began');this.operations.abandon(op.id,ref);if(q.dispatch)this.turns.dispatchFailed(q,true)}} // i18n-ignore: internal invariant
 }
 private async reconcile():Promise<boolean>{
  let working=false
  for(const initial of this.operations.active()){
   if(initial.cancelled||initial.phase==='completed')continue
   let op=initial,attempt=op.attempts.at(-1)
   if(!attempt)continue
   if(attempt.phase==='reserved')continue // write-ahead state proves transport has not begun
   if(attempt.phase!=='quota'){
    const observed=await this.host.observe(op,attempt)
    if(this.operations.get(op.id)?.cancelled)continue
    if(!observed.matched){working=true;continue}
    op=this.operations.update(op.id,o=>{
     const a=o.attempts.at(-1)!
     if(observed.nativeId)a.nativeId=observed.nativeId
     if(observed.pane)a.pane=observed.pane
     if(observed.partial!==undefined)a.partial=observed.partial
     if(observed.closedAt)a.closedAt=observed.closedAt
     if(observed.terminal==='quota'&&observed.quota){a.quota=observed.quota;a.phase='quota';o.phase='pending'}
     else if(observed.terminal==='completed'){a.phase='completed';o.phase='completed'}
     else if(observed.terminal==='failed'){a.phase='uncertain';o.phase='uncertain'}
     else{a.phase='running';o.phase='running'}
    })
    attempt=op.attempts.at(-1)!
    const q=this.turns.queue.find(q=>q.said?.some(s=>op.requests.some(r=>r.id===s.id)))
    if(q&&attempt.nativeId){this.host.attach(q,attempt.nativeId);this.turns.completeUser(q,attempt.nativeId)}
   }else if(!attempt.closedAt){
    const observed=await this.host.observe(op,attempt)
    if(this.operations.get(op.id)?.cancelled)continue
    if(observed.closedAt)op=this.operations.update(op.id,o=>{o.attempts.at(-1)!.closedAt=observed.closedAt})
    attempt=op.attempts.at(-1)!
   }
   if(attempt.phase==='quota'&&attempt.quota){
    // Owner's failure record survives a failed health write; redrive the same event, never infer an ACK.
    if(!attempt.healthAck){
     try{const ack=this.providers.observeQuota(attempt.quota);op=this.operations.update(op.id,o=>{o.attempts.at(-1)!.healthAck=ack})}catch{working=true;continue}
     attempt=op.attempts.at(-1)!
    }
    if(!attempt.closedAt){working=true;continue}
    if(attempt.healthAck!=='applied')continue
    if(op.fallbackUsed)continue
    const present=this.turns.queue.some(q=>q.said?.some(s=>op.requests.some(r=>r.id===s.id)))
    if(!present&&op.queue){const q=structuredClone(op.queue);delete q.dispatch;q.immutableInput=true;this.turns.putBack(q)}
   }else if(op.phase!=='completed')working=true
  }
  return working
 }
 /** true means the adaptive owner handled/held main work; false leaves proactive/warm ownership untouched. */
 async tick():Promise<boolean>{
  if(this.busy)return true
  this.busy=true
  try{
   if(await this.reconcile())return true
   let q=this.turns.queue[0]
   if(!q||q.proactive)return false
   if(!this.host.available())return true
   let op=this.host.adopt(q)
   if(!op)return true
   if(op.cancelled){this.turns.completeUser(q);return true}
   if(op.phase==='uncertain'||op.attempts.at(-1)?.phase==='uncertain')return true
   if(!op.context){
    const preparingText=q.text,context=await this.host.prepare(op,q)
    if(q.text!==preparingText||this.turns.queue[0]!==q||this.turns.mergePrepared(q))return true
    op=this.host.adopt(q)??op
    if(op.cancelled)return true
    op=this.operations.context(op.id,context)
   }
   const reserved=op.attempts.at(-1)
   const route=reserved?.phase==='reserved'?this.providers.select(reserved.request):this.host.select(op)
   if(!route.permitted)return true
   op=this.operations.get(op.id)!
   if(!op.queue)op=this.operations.update(op.id,o=>{o.queue=structuredClone(q)})
   const claim=this.claim(op,q,route)
   if(!claim)return true
   try{
    const sent=await this.host.send(op,q,route,claim)
    this.operations.update(op.id,o=>{const a=o.attempts.at(-1)!;if(a.id!==claim.attempt.id||o.cancelled)return;if(sent.id)a.nativeId=sent.id;if(sent.pane)a.pane=sent.pane;a.phase='queued';o.phase='queued'})
    if(sent.id)this.host.attach(q,sent.id)
    this.turns.completeUser(q,sent.id??claim.attempt.id)
   }catch{
    // Prepared intent is safely retryable; anything past begin remains uncertain until exact provider evidence.
    const current=this.operations.get(op.id)?.attempts.at(-1)
    if(current?.phase==='reserved'){this.operations.abandon(op.id,current.id);if(q.dispatch)this.turns.dispatchFailed(q,true);return true}
    if(q.dispatch)this.turns.dispatchFailed(q,false)
   }
   return true
  }finally{this.busy=false}
 }
}
