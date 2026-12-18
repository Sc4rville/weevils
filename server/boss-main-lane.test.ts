import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { BossMainLane, type MainObservation } from './boss-main-lane.ts'
import { BossOperations } from './boss-operations.ts'
import { BossTurns } from './boss-turns.ts'
import { ProviderHealth } from './provider-health.ts'
import { BossProviderRouting } from './boss-provider-routing.ts'
import type { BossBindingSnapshot } from './boss-bindings.ts'
import type { Tool } from '../shared/api.ts'
const dirs:string[]=[]
afterEach(()=>{for(const dir of dirs.splice(0))fs.rmSync(dir,{recursive:true,force:true})})
function fixture(preferred:Tool='claude'){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'boss-lane-'));dirs.push(dir)
 let ops=new BossOperations(dir),turns=new BossTurns(async()=>{throw new Error('No model round trip')},path.join(dir,'turns'),path.join(dir,'transcripts'))
 const now=Date.now(),policy={enabled:true,since:now-1000},bindings:Record<Tool,BossBindingSnapshot>={claude:{tool:'claude',accountKey:'A',machine:'here',generation:'A1',readRevision:'A1',env:{}},codex:{tool:'codex',accountKey:'C',machine:'here',generation:'C1',readRevision:'C1',env:{}}}
 const health=new ProviderHealth(path.join(dir,'health.json'),async()=>({claude:quota(),codex:quota()}),()=>true)
 function quota(){return{ok:true,at:now,source:'fixture',windows:[{kind:'week' as const,percent:0,resetsAt:null}]}}
 for(const tool of ['claude','codex'] as const)health.observeAccountReading({tool,account:bindings[tool].accountKey,machine:'here'},quota(),now)
 const providers=new BossProviderRouting({health,machine:'here',binding:tool=>bindings[tool],eligible:()=>true,read:async()=>quota(),policy:()=>policy,owns:r=>ops.owns(r),observationOwned:e=>ops.observationOwned(e),permits:()=>true})
 const observations=new Map<string,MainObservation>(),sent:{text:string;engine:Tool;attempt:string}[]=[]
 const prepare=vi.fn(async()=> 'Private frozen context')
 const send=vi.fn(async(op:any,_q:any,route:any,claim:any)=>{claim.begin(`native-${route.tool}`,undefined,`exact:${op.text}:${op.context}`);sent.push({text:op.text,engine:route.tool,attempt:claim.attempt.id});return{id:`native-${route.tool}`}})
 const host={available:()=>true,prepare,select:(op:any)=>{
  const source=op.attempts.at(-1),auth=source?.quota?{kind:'confirmed-quota' as const,policySince:policy.since,evidenceId:source.quota.evidenceId}:{kind:'none' as const}
  if(JSON.stringify(op.authorization)!==JSON.stringify(auth))op=ops.authorize(op.id,auth)
  return providers.select(ops.request(op))
 },binding:(tool:Tool)=>bindings[tool],policy:(tool:Tool)=>({model:tool==='claude'?'opus':'strong',effort:'high',supported:true}),send,observe:async(_op:any,attempt:any)=>observations.get(attempt.id)??{matched:false},
 adopt:(q:any)=>ops.combine(q.said?.map((m:any)=>m.id)??[],q.text),attach:vi.fn()}
 const lane=new BossMainLane(ops,turns,providers,host)
 const accept=(id='one',text='Exact original question')=>{ops.accept(id,text,'device',{author:{role:'user',id:'user'},allowedProviders:['claude','codex']},preferred,Date.now());turns.enqueue(text,undefined,undefined,false,id)}
 return{dir,get ops(){return ops},get turns(){return turns},providers,bindings,observations,sent,prepare,send,host,lane,accept,restart:()=>{ops=new BossOperations(dir);turns=new BossTurns(async()=>{throw new Error('No model round trip')},path.join(dir,'turns'),path.join(dir,'transcripts'));return new BossMainLane(ops,turns,providers,host)}}
}
it('acceptance is not completion; a verified provider terminal response completes only that main operation',async()=>{
 const f=fixture();f.accept();await f.lane.tick()
 expect(f.sent).toHaveLength(1);expect(f.ops.get('one')?.phase).toBe('queued');expect(f.turns.queue).toHaveLength(0)
 await f.lane.tick();expect(f.sent).toHaveLength(1)
 const attempt=f.ops.get('one')!.attempts[0]
 f.observations.set(attempt.id,{matched:true,nativeId:'native-claude',partial:'Recorded answer',closedAt:Date.now(),terminal:'completed'})
 await f.lane.tick();expect(f.ops.get('one')?.phase).toBe('completed')
 expect(f.host.attach).toHaveBeenCalledTimes(1)
})
it.each(['claude','codex'] as const)('continues %s quota once only after positive stop and durable scoped health ACK',async(tool)=>{
 const f=fixture(tool);f.accept();await f.lane.tick()
 const source=f.ops.get('one')!.attempts[0],at=Date.now()+1
 const evidence={operationId:'one',evidenceId:'declared-failure',attemptRef:source.id,tool,accountKey:source.binding.accountKey,machine:'here',generation:source.binding.generation,at,resetAt:null,scope:'account' as const,providerConfirmed:true as const}
 f.observations.set(source.id,{matched:true,terminal:'quota',partial:'Incomplete original words',quota:evidence})
 await f.lane.tick();expect(f.sent).toHaveLength(1)
 expect(f.ops.get('one')?.attempts[0].healthAck).toBe('applied')
 f.observations.set(source.id,{matched:true,terminal:'quota',closedAt:at+1,quota:evidence})
 await f.lane.tick();expect(f.sent).toHaveLength(2)
 const op=f.ops.get('one')!;expect(op.fallbackUsed).toBe(true);expect(op.attempts[0].partial).toBe('Incomplete original words')
 expect(op.requests[0].id).toBe('one');expect(f.sent[1].text).toBe(f.sent[0].text);expect(f.sent[1].engine).not.toBe(tool)
 await f.lane.tick();expect(f.sent).toHaveLength(2)
})
it('cancellation during awaited context preparation prevents any provider input',async()=>{
 const f=fixture();let done!:(context:string)=>void
 f.prepare.mockImplementation(()=>new Promise(resolve=>{done=resolve}))
 f.accept();const pending=f.lane.tick();await Promise.resolve();f.ops.cancel(Date.now()+1);done('Context')
 await pending;await f.lane.tick();expect(f.sent).toHaveLength(0);expect(f.ops.get('one')?.cancelled).toBe(true)
})
it('a correction arriving during context preparation rebuilds the same burst before transport',async()=>{
 const f=fixture();let done!:(context:string)=>void
 f.prepare.mockImplementationOnce(()=>new Promise(resolve=>{done=resolve}))
 f.accept();const pending=f.lane.tick();await Promise.resolve();f.accept('two','Correction: use the green button');done('Older context')
 await pending;expect(f.sent).toHaveLength(0)
 await f.lane.tick();expect(f.sent).toHaveLength(1);expect(f.sent[0].text).toContain('Correction: use the green button')
 expect(f.ops.get('one')?.requests.map(r=>r.id)).toEqual(['one','two'])
})
it('account changes before input abandon the unexecuted intent and never silently use the new account',async()=>{
 const f=fixture();f.send.mockImplementation(async(_op,_q,_route,claim)=>{f.bindings.claude={...f.bindings.claude,accountKey:'B',generation:'B1'};expect(claim.check()).toBe(false);throw new Error('binding changed')})
 f.accept();await f.lane.tick();expect(f.sent).toHaveLength(0)
 expect(f.ops.get('one')?.attempts).toHaveLength(0);expect(f.ops.get('one')?.preparations).toHaveLength(1)
 await f.lane.tick();expect(f.sent).toHaveLength(0)
})
it('an input with uncertain acknowledgement is never replayed, and exact recovery can finish it once',async()=>{
 const f=fixture();f.send.mockImplementation(async(op,_q,route,claim)=>{claim.begin('native-claude',undefined,'exact input');f.sent.push({text:op.text,engine:route.tool,attempt:claim.attempt.id});throw new Error('ack lost')})
 f.accept();await f.lane.tick();const attempt=f.ops.get('one')!.attempts[0]
 expect(attempt.phase).toBe('uncertain');expect(f.turns.queue).toHaveLength(1)
 await f.lane.tick();expect(f.sent).toHaveLength(1)
 f.observations.set(attempt.id,{matched:true,nativeId:'native-claude',terminal:'completed',partial:'Actual recorded answer',closedAt:Date.now()})
 await f.lane.tick();expect(f.ops.get('one')?.phase).toBe('completed');expect(f.turns.queue).toHaveLength(0);expect(f.sent).toHaveLength(1)
})
it('revoked quota permission keeps the exact failed operation pending without a counterpart launch',async()=>{
 const f=fixture();f.accept();await f.lane.tick();const source=f.ops.get('one')!.attempts[0]
 const evidence={operationId:'one',evidenceId:'failure',attemptRef:source.id,tool:'claude' as const,accountKey:'A',machine:'here',generation:'A1',at:Date.now()+1,resetAt:null,scope:'account' as const,providerConfirmed:true as const}
 f.observations.set(source.id,{matched:true,terminal:'quota',closedAt:Date.now()+2,quota:evidence})
 // Canonical authority sees the changed permission, independently from the owner's previously saved evidence.
 const select=vi.spyOn(f.providers,'select').mockReturnValue({permitted:false,operationId:'one',reason:'revoked',retryAt:Date.now()+60_000})
 await f.lane.tick();expect(f.sent).toHaveLength(1);expect(f.ops.get('one')?.phase).toBe('pending');expect(f.turns.queue[0].said?.[0].id).toBe('one');select.mockRestore()
})
it('keeps new input separate from the immutable failed request while a counterpart waits',async()=>{
 const f=fixture();f.accept();await f.lane.tick();const source=f.ops.get('one')!.attempts[0],original=f.ops.get('one')!
 const quota={operationId:'one',evidenceId:'failure',attemptRef:source.id,tool:'claude' as const,accountKey:'A',machine:'here',generation:'A1',at:Date.now()+1,resetAt:null,scope:'account' as const,providerConfirmed:true as const}
 f.observations.set(source.id,{matched:true,terminal:'quota',closedAt:Date.now()+2,quota})
 const select=vi.spyOn(f.providers,'select').mockReturnValue({permitted:false,operationId:'one',reason:'pending',retryAt:Date.now()+1000})
 await f.lane.tick();f.accept('two','Correction: a separate new instruction')
 expect(f.turns.queue).toHaveLength(2);expect(f.turns.queue[0].immutableInput).toBe(true)
 select.mockRestore();await f.lane.tick()
 expect(f.ops.get('one')?.context).toBe(original.context);expect(f.ops.get('one')?.inputRevision).toBe(original.inputRevision)
 expect(f.ops.get('one')?.requests).toHaveLength(1);expect(f.ops.get('two')?.requests[0].text).toBe('Correction: a separate new instruction')
 expect(f.sent[1].text).toBe(original.text)
})
it('recovers an uncertain transport after restart without sending the input twice',async()=>{
 const f=fixture();f.send.mockImplementation(async(op,_q,route,claim)=>{claim.begin('native-claude',undefined,'exact input');f.sent.push({text:op.text,engine:route.tool,attempt:claim.attempt.id});throw new Error('ack lost')})
 f.accept();await f.lane.tick();const attempt=f.ops.get('one')!.attempts[0]
 const resumed=f.restart();await resumed.tick();expect(f.sent).toHaveLength(1)
 f.observations.set(attempt.id,{matched:true,nativeId:'native-claude',terminal:'completed',partial:'Verified answer',closedAt:Date.now()})
 await resumed.tick();expect(f.ops.get('one')?.phase).toBe('completed');expect(f.sent).toHaveLength(1);expect(f.turns.queue).toHaveLength(0)
})
it('cancellation while reading provider evidence wins over late completion and quota handover',async()=>{
 const f=fixture();f.accept();await f.lane.tick()
 let done!:(observation:MainObservation)=>void
 f.host.observe=()=>new Promise(resolve=>{done=resolve})
 const pending=f.lane.tick();f.ops.cancel(Date.now()+1);done({matched:true,terminal:'completed',closedAt:Date.now()+2})
 await pending;expect(f.ops.get('one')?.phase).toBe('cancelled');expect(f.sent).toHaveLength(1)
})
it('redrives the persisted health event after an unavailable ACK before any counterpart input',async()=>{
 const f=fixture();f.accept();await f.lane.tick();const source=f.ops.get('one')!.attempts[0],at=Date.now()+1
 const quota={operationId:'one',evidenceId:'quota',attemptRef:source.id,tool:'claude' as const,accountKey:'A',machine:'here',generation:'A1',at,resetAt:null,scope:'account' as const,providerConfirmed:true as const}
 f.observations.set(source.id,{matched:true,terminal:'quota',quota,closedAt:at+1})
 const observe=vi.spyOn(f.providers,'observeQuota').mockImplementationOnce(()=>{throw new Error('No durable health ACK')})
 await f.lane.tick();expect(f.sent).toHaveLength(1);expect(f.ops.get('one')?.attempts[0].quota).toEqual(quota);expect(f.ops.get('one')?.attempts[0].healthAck).toBeUndefined()
 const resumed=f.restart();await resumed.tick();expect(f.sent).toHaveLength(2);expect(observe).toHaveBeenCalledTimes(2)
 await resumed.tick();expect(f.sent).toHaveLength(2)
})
