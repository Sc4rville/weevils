import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { ProviderHealth } from './provider-health.ts'
import { BossProviderRouting } from './boss-provider-routing.ts'
import { SideTalks } from './side-talks.ts'
import { createInlineRuntime, inlineRevision } from './inline-runtime.ts'
import { InlinePending,runInlineOperation } from './inline-operation.ts'
import { SideTurnFailure } from './side-turn-failure.ts'
import type { BossBindingSnapshot } from './boss-bindings.ts'
const consent=vi.hoisted(()=>({enabled:true,since:1}))
vi.mock('./quota-continuity.ts',()=>({readQuotaContinuity:()=>({...consent})}))
afterEach(()=>{vi.restoreAllMocks();consent.enabled=true})
const tick=()=>new Promise(r=>setTimeout(r,0))

for(const preferred of ['claude','codex'] as const)it(`uses real SideTalk ownership and canonical routing from ${preferred}, freezes context and retries once after bound quota/close`,async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inline-real-owner-')),at=Date.now()
 const bindings:Record<'claude'|'codex',BossBindingSnapshot>={claude:{tool:'claude',accountKey:'claude-account',machine:'here',generation:'c1',readRevision:'c1',env:{}},codex:{tool:'codex',accountKey:'codex-account',machine:'here',generation:'x1',readRevision:'x1',env:{}}}
 const health=new ProviderHealth(path.join(dir,'health.json'),async()=>({claude:{ok:false,at:0,source:'fixture',windows:[]},codex:{ok:false,at:0,source:'fixture',windows:[]}}),()=>true)
 for(const tool of ['claude','codex'] as const)health.observeAccountReading({tool,account:bindings[tool].accountKey,machine:'here'},{ok:true,at,source:'fixture',windows:[{kind:'week',percent:0,resetsAt:null}]},at)
 const calls:string[]=[],inputs:string[]=[]
 let talks:SideTalks
 const providers=new BossProviderRouting({health,machine:'here',binding:t=>bindings[t],eligible:()=>true,read:async()=>null,policy:()=>consent,owns:r=>talks.ownsInlineRoute(r),observationOwned:o=>talks.ownsInlineObservation(o),permits:r=>talks.ownsInlineRoute(r)&&!r.restrictions.length})
 const runtime=createInlineRuntime({providers,binding:t=>bindings[t],policy:()=>({model:'configured-model',effort:'high',supported:true}),context:async(op,brief)=>{op.system='personality and journal';op.contextRevision=inlineRevision(brief);return brief},run:async(s,a,context,h)=>{
  calls.push(s.engine);inputs.push(context);a.transportBegun=true;h.persistInline!();h.started(`native-${a.id}`)
  const exit={event:'close' as const,at:Date.now(),code:s.engine===preferred?1:0,signal:null,nativeId:`native-${a.id}`,attemptRef:a.id,generation:s.accountGeneration}
  if(s.engine===preferred)throw new SideTurnFailure('usage limit reached','An incomplete sentence',true,{engine:s.engine,at:exit.at,code:'UsageLimitExceeded',scope:'account',
    ...(preferred==='claude'?{evidence:{kind:'claude-rate-limit' as const,sessionId:exit.nativeId,eventId:'rejected',inputAt:a.launchAt,at:exit.at,failedSubtype:'error_during_execution' as const,resultId:'result',resultAt:exit.at,rateLimitType:'seven_day'}}:{evidence:{kind:'codex-usage-limit' as const,at:exit.at,eventId:'terminal',code:'UsageLimitExceeded'}})},exit)
  return {text:'A useful complete answer.',exit}
 }})
 talks=new SideTalks(dir,{fork:async(_t,b,_id,h)=>runInlineOperation(h!.operation!,b,h!,runtime),fold:async()=>null,record:()=>{},changed:()=>{}})
 const t=talks.inlineSay('  what is a queue  ','exact-original-request',false,{root:'exact-original-request',acceptedAt:at,preferred,identity:{author:{role:'user',id:'user'},allowedProviders:['claude','codex']},limits:{maxAttempts:2,timeoutMs:1000}})
 for(let n=0;n<10&&!t.turns.some(q=>q.who==='boss');n++)await tick()
 expect(calls).toEqual([preferred,preferred==='claude'?'codex':'claude'])
 expect(inputs[0]).toBe(inputs[1])
 expect(t.turns.find(q=>q.who==='boss')?.text).toBe('A useful complete answer.')
 expect(t.operations![0].acceptedAt).toBe(at)
 expect(t.operations![0].attempts[0].quotaPublication).toMatchObject({status:'applied',ack:{status:'applied'}})
 expect(t.operations![0].requests[0].text).toBe('  what is a queue  ')
 talks.inlineSay('  what is a queue  ','exact-original-request',false)
 expect(calls).toHaveLength(2)
})

it('contains sustained pending fsync failures and always requests owned shutdown on stop and close',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inline-write-fail-')),stop=vi.fn()
 let parked!:(v?:unknown)=>void
 const talks=new SideTalks(dir,{fork:async(_t,_b,_id,h)=>{h!.operation!.attempts.push({id:'owned-attempt',engine:'claude',account:'account',machine:'here',state:'started',partial:''});h!.stoppable!(stop);await new Promise(r=>parked=r);throw new InlinePending()},fold:async()=>null,record:()=>{},changed:()=>{}})
 const t=talks.inlineSay('what is a queue','first-durable-key',false);await tick()
 const sync=vi.spyOn(fs,'fsyncSync').mockImplementation(()=>{throw Error('disk unavailable')})
 parked();await tick();await tick()
 expect(t.suspended).toBe(true)
 expect(()=>talks.stop(t.id)).toThrow('disk unavailable')
 expect(stop).toHaveBeenCalled()
 await expect(talks.close(t.id)).rejects.toThrow('disk unavailable')
 expect(stop.mock.calls.length).toBeGreaterThanOrEqual(2)
 sync.mockRestore()
})

it('suspended follow-up and duplicate acceptance must cross the durable barrier',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inline-followup-durable-'))
 const talks=new SideTalks(dir,{fork:async()=>{throw new InlinePending()},fold:async()=>null,record:()=>{},changed:()=>{}})
 const t=talks.inlineSay('what is a queue','root-durable-key',false);await tick()
 const sync=vi.spyOn(fs,'fsyncSync').mockImplementation(()=>{throw Error('disk unavailable')})
 expect(()=>talks.inlineSay('why is that','followup-durable-key',true)).toThrow()
 expect(()=>talks.inlineSay('why is that','followup-durable-key',true)).toThrow()
 sync.mockRestore()
 talks.inlineSay('why is that','followup-durable-key',true)
 const loaded=new SideTalks(dir,{fork:async()=>{throw new InlinePending()},fold:async()=>null,record:()=>{},changed:()=>{}})
 expect(loaded.get(t.id)?.turns.filter(q=>q.key==='followup-durable-key')).toHaveLength(1)
})

it('canonical inline eligibility denies pins, off states and changed launch binding without a transport',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inline-policy-')),at=Date.now()
 const binding:BossBindingSnapshot={tool:'claude',accountKey:'account',machine:'here',generation:'g1',readRevision:'r1',env:{}}
 const health=new ProviderHealth(path.join(dir,'health.json'),async()=>({claude:{ok:false,at:0,source:'fixture',windows:[]},codex:{ok:false,at:0,source:'fixture',windows:[]}}),()=>true)
 health.observeAccountReading({tool:'claude',account:'account',machine:'here'},{ok:true,at,source:'fixture',windows:[{kind:'week',percent:0,resetsAt:null}]},at)
 let enabled=true,current=binding
 const providers=new BossProviderRouting({health,machine:'here',binding:()=>current,eligible:()=>enabled,read:async()=>null,policy:()=>consent,owns:()=>true,observationOwned:()=>true,permits:()=>true})
 const op={id:'op',root:'root',dispatchId:'run',acceptedAt:at,preferred:'claude' as const,identity:{author:{role:'user' as const,id:'user'},allowedProviders:['claude' as const],pinnedProvider:'claude' as const},generation:'owner1',inputRevision:'input',contextRevision:'context',requests:[{key:'root',text:'what is this',origin:'device' as const,author:'user' as const}],state:'pending' as const,attempts:[],fallbackUsed:false}
 const run=vi.fn(),runtime=createInlineRuntime({providers,binding:()=>current,policy:()=>({model:'configured',effort:'high',supported:true}),context:async()=>'',run})
 const selected=(await runtime.select(op))!
 expect(selected.engine).toBe('claude')
 enabled=false;expect(await runtime.eligible(selected,op)).toBe(false)
 enabled=true;current={...binding,generation:'g2'};expect(await runtime.eligible(selected,op)).toBe(false)
 expect(run).not.toHaveBeenCalled()
})

it('rejects a fabricated route identity even when its operation id is known',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inline-forgery-'))
 const talks=new SideTalks(dir,{fork:async()=>{throw new InlinePending()},fold:async()=>null,record:()=>{},changed:()=>{}})
 const t=talks.inlineSay('what is a queue','trusted-original-key',false,{root:'trusted-original-key',acceptedAt:123,preferred:'claude',identity:{author:{role:'user',id:'user'},allowedProviders:['claude','codex']},limits:{maxAttempts:2,timeoutMs:1000}})
 await tick()
 const op=t.operations![0];op.dispatchId='dispatch';op.contextRevision='context';t.running='dispatch'
 const base={operationId:op.id,requestIds:['trusted-original-key'],origin:'device' as const,author:{role:'user' as const,id:'user'},acceptedAt:123,preferred:'claude' as const,allowedProviders:['claude' as const,'codex' as const],restrictions:[],inputRevision:op.inputRevision!,contextRevision:'context',owner:{id:'inline:trusted-original-key',generation:`${op.generation}:dispatch`,cancelGeneration:0,cancelled:false,inFlight:false},fallbackUsed:false,switchAuthorization:{kind:'none' as const}}
 expect(talks.ownsInlineRoute(base)).toBe(true)
 expect(talks.ownsInlineRoute({...base,switchAuthorization:{kind:'explicit',decisionId:'fabricated',target:'codex'}})).toBe(false)
 expect(talks.ownsInlineRoute({...base,fallbackUsed:true})).toBe(false)
 expect(talks.ownsInlineRoute({...base,acceptedAt:999})).toBe(false)
 expect(talks.ownsInlineRoute({...base,author:{role:'agent',id:'forged'}})).toBe(false)
 expect(talks.ownsInlineRoute({...base,allowedProviders:['codex']})).toBe(false)
 expect(talks.ownsInlineRoute({...base,owner:{...base.owner,generation:'other-owner'}})).toBe(false)
})

it('pins follow-up targeting independently of later answer completion and group creation',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inline-fixed-root-'))
 const talks=new SideTalks(dir,{fork:async()=>{throw new InlinePending()},fold:async()=>null,record:()=>{},changed:()=>{}})
 const intake=(root:string)=>({root,acceptedAt:Date.now(),preferred:'claude' as const,identity:{author:{role:'user' as const,id:'user'},allowedProviders:['claude' as const]},limits:{maxAttempts:2,timeoutMs:1000}})
 const first=talks.inlineSay('what is a queue','first-group-original-key',false,intake('first-group-original-key'))
 talks.inlineSay('why is it slow','second-group-original-key',false,intake('second-group-original-key'))
 await tick()
 const follow=talks.inlineSay('why is that','followup-original-key',false,intake('first-group-original-key'))
 expect(follow.id).toBe(first.id)
 expect(follow.operations?.at(-1)?.root).toBe('first-group-original-key')
 expect(follow.turns.at(-1)?.text).toBe('why is that')
})

it('counts uncertain live children against the two slots and only frees one after exact late close evidence',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inline-slots-'))
 const children:{hooks:import('./side-talks.ts').ForkHooks;attempt:import('./inline-operation.ts').InlineAttempt;fail:(e:Error)=>void}[]=[]
 const runtime:import('./inline-operation.ts').InlineRuntime={context:async()=> 'frozen context',select:async()=>({engine:'claude',account:'account',machine:'here',accountGeneration:'g1'}),eligible:async()=>true,continuity:async()=>false,quota:async o=>({observationId:o.id,status:'unscoped'}),run:async(_s,a,_c,h)=>{
  (a as import('./inline-operation.ts').InlineAttempt).transportBegun=true;h.persistInline!();h.started(`native-${a.id}`);h.stoppable!(()=>{})
  return new Promise((_resolve,reject)=>children.push({hooks:h,attempt:a,fail:reject}))
 }}
 const talks=new SideTalks(dir,{fork:async(_t,b,_id,h)=>runInlineOperation(h!.operation!,b,h!,runtime),fold:async()=>null,record:()=>{},changed:()=>{}})
 talks.inlineSay('what is a queue','first-slot-key-111',false)
 talks.inlineSay('why is it slow','second-slot-key-222',false)
 await tick();expect(children).toHaveLength(2)
 children[0].fail(new SideTurnFailure('timeout','partial',false));children[1].fail(new SideTurnFailure('timeout','partial',false));await tick()
 const third=talks.inlineSay('how does it work','third-slot-key-333',false)
 await tick();expect(children).toHaveLength(2)
 const old=children[0]
 old.hooks.closed!({event:'close',at:Date.now(),code:1,signal:null,nativeId:`native-${old.attempt.id}`,attemptRef:old.attempt.id,generation:'g1'})
 talks.resumeInline(Date.now(),true);await tick()
 expect(children).toHaveLength(3)
 expect(third.running).toBeTruthy()
 old.hooks.draft('late words must not become an answer')
 expect(old.attempt.partial).toBe('partial')
})

it('public snapshots never advance a partial beyond its last durable publication during sustained I/O failure',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inline-publication-'))
 let sync:ReturnType<typeof vi.spyOn>|undefined
 const talks=new SideTalks(dir,{fork:async(_t,b,_id,h)=>runInlineOperation(h!.operation!,b,h!,{
  context:async()=> 'context',select:async()=>({engine:'claude',account:'account',machine:'here',accountGeneration:'g1'}),eligible:async()=>true,continuity:async()=>false,quota:async o=>({observationId:o.id,status:'unscoped'}),run:async(_s,_a,_c,h)=>{
   h.started('native');h.stoppable!(()=>{});h.draft('Words already shown.')
   sync=vi.spyOn(fs,'fsyncSync').mockImplementation(()=>{throw Error('persistent I/O failure')})
   h.draft('New words not yet committed.')
   await new Promise(r=>setTimeout(r,200))
   throw new SideTurnFailure('stream closed','New words not yet committed.',false)
  }
 }),fold:async()=>null,record:()=>{},changed:()=>{}})
 const t=talks.inlineSay('what is a queue','publication-original-key',false)
 await new Promise(r=>setTimeout(r,250))
 expect(talks.view().find(x=>x.id===t.id)!.inlineOperations![0].attempts[0].partial).toBe('Words already shown.')
 sync!.mockRestore()
 talks.create({})
 const loaded=new SideTalks(dir,{fork:async()=>{throw new InlinePending()},fold:async()=>null,record:()=>{},changed:()=>{}})
 expect(loaded.view().find(x=>x.id===t.id)!.inlineOperations![0].attempts[0].partial).toBe('Words already shown.')
})
it('a durable completed operation retains one answer if later metrics/turn persistence fails',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inline-completion-'))
 let sync:ReturnType<typeof vi.spyOn>|undefined
 const talks=new SideTalks(dir,{fork:async(_t,b,_id,h)=>runInlineOperation(h!.operation!,b,h!,{
  context:async()=> 'context',select:async()=>({engine:'claude',account:'account',machine:'here',accountGeneration:'g1'}),eligible:async()=>true,continuity:async()=>false,quota:async o=>({observationId:o.id,status:'unscoped'}),run:async(_s,a,_c,h)=>{
   h.started('native')
   const real=fs.fsyncSync;let writes=0
   sync=vi.spyOn(fs,'fsyncSync').mockImplementation(fd=>{if(++writes>2)throw Error('metrics persistence failed');real(fd)})
   return{text:'A complete useful answer. [[setup:fake]]',exit:{event:'close',at:Date.now(),code:0,signal:null,nativeId:'native',attemptRef:a.id,generation:'g1'}}
  }
 }),fold:async()=>null,record:()=>{},changed:()=>{}})
 const t=talks.inlineSay('what is a queue','completion-original-key',false)
 await tick();await tick()
 expect(talks.view().find(x=>x.id===t.id)!.turns.filter(x=>x.who==='boss').map(x=>x.text)).toEqual(['A complete useful answer.'])
 sync!.mockRestore()
 const loaded=new SideTalks(dir,{fork:async()=>{throw new InlinePending()},fold:async()=>null,record:()=>{},changed:()=>{}})
 expect(loaded.view().find(x=>x.id===t.id)!.turns.filter(x=>x.who==='boss').map(x=>x.text)).toEqual(['A complete useful answer.'])
})

it('extra client fields on manual creation cannot assign inline ownership or claim a root',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inline-manual-owner-'))
 const talks=new SideTalks(dir,{fork:async()=>({text:'manual answer'}),fold:async()=>null,record:()=>{},changed:()=>{}})
 const t=talks.create({inline:{root:'forged-root-key'},quote:'a manual selection'} as never)
 expect(t.inline).toBeUndefined()
 expect(talks.inlineMessages()).toEqual([])
})
