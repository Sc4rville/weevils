import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { afterEach, expect, it, vi } from 'vitest'
import { BossProviderRouting } from './boss-provider-routing.ts'
import type { BossBindingSnapshot } from './boss-bindings.ts'
import { ProviderHealth } from './provider-health.ts'
import { SideProc } from './side-proc.ts'
import { SideTalks, type SideTalk } from './side-talks.ts'
import { InlinePending, runInlineOperation } from './inline-operation.ts'
import { createInlineRuntime, inlineEvidence, inlineRevision } from './inline-runtime.ts'

const policy = vi.hoisted(() => ({ enabled: true, since: 1 }))
vi.mock('./quota-continuity.ts', () => ({ readQuotaContinuity: () => ({ ...policy }) }))
afterEach(() => { vi.restoreAllMocks(); policy.since = 1 })

// Only stdout, stdin, close and the clock are simulated. The operation, routing and both stores are real.
async function fixture(options: { recovery?: boolean; result?: object; event?: object; intervening?: object; lateConsent?: boolean } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inline-rejection-'))
  const file = path.join(dir,'side-talks.json'), start = Date.now()
  let now = start
  vi.spyOn(Date,'now').mockImplementation(() => now)
  const bindings: Record<'claude'|'codex',BossBindingSnapshot> = {
    claude:{tool:'claude',accountKey:'claude-a',machine:'here',generation:'c1',readRevision:'r',env:{}},
    codex:{tool:'codex',accountKey:'codex-b',machine:'here',generation:'x1',readRevision:'s',env:{}},
  }
  const health = new ProviderHealth(path.join(dir,'health.json'), async () => { throw Error('unexpected read') }, () => true)
  const reading = (tool:'claude'|'codex') => health.observeAccountReading({ tool, account:bindings[tool].accountKey, machine:'here' },
    {ok:true,at:now,source:'fixture',windows:[{kind:'week',percent:0,resetsAt:null}]},now)
  reading('claude'); reading('codex')
  const calls:string[] = []
  let owner:SideTalks
  const providers = new BossProviderRouting({
    health, machine:'here', binding:t=>bindings[t], eligible:()=>true, read:async()=>null, policy:()=>policy,
    owns:r=>owner.ownsInlineRoute(r), observationOwned:o=>owner.ownsInlineObservation(o), permits:r=>owner.ownsInlineRoute(r),
  })
  const publish = vi.spyOn(providers,'observeQuotaReceipt')
  const runtime = createInlineRuntime({
    providers,binding:t=>bindings[t],policy:()=>({model:'configured-model',effort:'high',supported:true}),
    context:async(op,brief)=>{op.system='fixed';op.contextRevision=inlineRevision(brief);return brief},
    run:async(s,a,context,h)=>{
      calls.push(s.engine)
      a.transportBegun=true
      const id='native-'+a.id
      h.started(id)
      if(s.engine==='codex')return {text:'An answer',exit:{event:'close',at:now,code:0,signal:null,nativeId:id,attemptRef:a.id,generation:s.accountGeneration}}
      const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:new PassThrough(),kill:vi.fn()})
      const proc=new SideProc({id,key:'',bin:'claude',args:['--session-id',id,'--no-session-persistence'],env:{},cwd:dir,
        launch:{attemptRef:a.id,generation:'c1'},spawnFn:(()=>child) as never,onClose:h.closed})
      const out=(m:object)=>child.stdout.write(JSON.stringify({session_id:id,...m})+'\n')
      const answer=proc.run(context)
      now=start+10
      out({type:'rate_limit_event',uuid:'reject',rate_limit_info:{status:'rejected',errorCode:'credits_required'},...options.event})
      now=start+20
      if(options.recovery)reading('claude')
      if(options.lateConsent)policy.since=now
      if(options.intervening)out(options.intervening)
      now=start+30
      out({type:'result',is_error:true,subtype:'error_during_execution',uuid:'terminal',result:'Request failed',...options.result})
      now=start+40
      child.emit('close',options.result && 'is_error' in options.result && !options.result.is_error ? 0 : 1,null)
      return answer
    },
  })
  const load=()=>new SideTalks(dir,{fork:async(_t,b,_id,h)=>runInlineOperation(h!.operation!,b,h!,runtime),fold:async()=>null,record:()=>{},changed:()=>{}})
  owner=load()
  const t=owner.inlineSay('what is a queue','original-input',false,{root:'original-input',acceptedAt:start,preferred:'claude',
    identity:{author:{role:'user',id:'user'},allowedProviders:['claude','codex']},limits:{maxAttempts:2,timeoutMs:1000}})
  const settle=()=>new Promise<void>(r=>setImmediate(r))
  await settle()
  const op=t.operations![0], source=op.attempts[0]
  return {start,calls,providers,runtime,publish,op,source,
    reload:async(change?:(talk:SideTalk)=>void)=>{
      const [saved]:SideTalk[]=JSON.parse(fs.readFileSync(file,'utf8'))
      change?.(saved)
      fs.writeFileSync(file,JSON.stringify([saved]))
      owner=load()
      owner.resumeInline(Date.now(),true)
      await settle()
      return owner
    }}
}

it('links generic detail to one rejected input, using the rejection for consent and preserving confirmation and close',async()=>{
  const {start,source,op,calls}=await fixture()
  expect(calls).toEqual(['claude','codex'])
  expect(source.quotaPublication).toMatchObject({status:'applied',observation:{failure:{at:start+10,scope:'account'},providerEvidence:{
    at:start+10,inputAt:start,eventId:'reject',resultId:'terminal',resultAt:start+30,failedSubtype:'error_during_execution',code:'credits_required'}}})
  expect(op.continuity?.failedAt).toBe(start+10)
  expect(source.exit?.at).toBe(start+40)
})
it('never treats consent granted after the rejection as permission to switch',async()=>{
  const f=await fixture({lateConsent:true})
  expect(f.source.quotaPublication?.status).toBe('applied')
  expect(f.calls).toEqual(['claude'])
})
it('keeps recovery between rejection and result effective through stale receipt, reload and publication retry',async()=>{
  const f=await fixture({recovery:true})
  const pub=f.source.quotaPublication!
  expect(pub.status).toBe('stale')
  expect(pub.ack?.status).toBe('stale')
  await f.reload()
  expect(f.publish).toHaveBeenCalledOnce()
  const owner=await f.reload(t=>{const p=t.operations![0].attempts[0].quotaPublication!;p.status='pending';delete p.ack})
  expect(f.publish).toHaveBeenCalledTimes(2)
  expect(owner.inlineOperation(f.op.id)?.attempts[0].quotaPublication).toMatchObject({status:'stale',ack:{observationId:pub.observation.id,status:'stale'}})
  expect(f.providers.availability('claude').canAttempt).toBe(true)
  expect(f.calls).toEqual(['claude'])
})
for(const mismatch of ['terminal time','legacy','wrong session','other result','wrong input','wrong reset','old applied receipt']){
  it('leaves ambiguous saved evidence untouched on reload: '+mismatch,async()=>{
    const f=await fixture({recovery:true})
    const id=f.source.quotaPublication!.observation.id
    const owner=await f.reload(t=>{
      const a=t.operations![0].attempts[0],p=a.quotaPublication!,proof=p.observation.providerEvidence!
      p.status='pending';delete p.ack
      if(mismatch==='legacy')delete proof.failedSubtype
      if(mismatch==='terminal time'||mismatch==='old applied receipt')p.observation.failure.at=a.failure!.at=proof.resultAt!
      if(mismatch==='wrong session')proof.sessionId='other'
      if(mismatch==='wrong input')proof.inputAt=f.start-1
      if(mismatch==='other result')proof.resultId='different'
      if(mismatch==='wrong reset')p.observation.failure.resetAt=a.failure!.resetAt=f.start+1000
      if(mismatch==='old applied receipt'){p.status='applied';p.ack={status:'applied',observationId:id,revision:1}}
    })
    expect(f.publish).toHaveBeenCalledOnce()
    const op=owner.inlineOperation(f.op.id)!,pub=op.attempts[0].quotaPublication!
    expect(pub.observation.id).toBe(id)
    expect(owner.ownsInlineObservation(inlineEvidence(pub.observation))).toBe(false)
    expect(f.providers.observeQuota(inlineEvidence(pub.observation))).toBe('unscoped')
    if(mismatch==='terminal time'||mismatch==='legacy')await expect(f.runtime.quota(pub.observation)).rejects.toBeInstanceOf(InlinePending)
    expect(f.providers.availability('claude').canAttempt).toBe(true)
    expect(f.calls).toEqual(['claude'])
    expect(op.fallbackUsed).toBe(false)
  })
}
for (const options of [
  {result:{is_error:false,subtype:'success',result:'Answer'}},{result:{subtype:'error_max_turns'}},{result:{subtype:'error_max_budget_usd'}},
  {result:{result:'Authentication failed'}},{result:{errors:['Permission denied']}},{result:{session_id:'other'}},{result:{uuid:'reject'}},
  {event:{session_id:'other'}},{event:{rate_limit_info:{status:'rejected',errorCode:'credits_required',rateLimitType:'overage'}}},
  {intervening:{type:'user',message:{content:'different input'}}},{intervening:{type:'assistant',isApiErrorMessage:true,error:'authentication_error'}},
  {intervening:{type:'rate_limit_event',uuid:'newer',rate_limit_info:{status:'allowed'}}},
])it('does not promote unrelated evidence '+JSON.stringify(options),async()=>{
  const f=await fixture(options)
  expect(f.publish).not.toHaveBeenCalled()
  expect(f.providers.availability('claude').canAttempt).toBe(true)
  expect(f.calls).toEqual(['claude'])
})
