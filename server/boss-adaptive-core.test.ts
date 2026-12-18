import fs from 'node:fs'
import path from 'node:path'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
vi.hoisted(()=>{process.env.WEEVILS_ORCHESTRATOR='1';process.env.WEEVILS_BOSS_TURNS='1';process.env.WEEVILS_THREADS='1';process.env.WEEVILS_BOSS_PROACTIVE='0'})
const mux=vi.hoisted(()=>({spawnWv:vi.fn(async()=>{}),killWv:vi.fn(async()=>{}),setOpt:vi.fn(async()=>{}),listWv:vi.fn(async()=>[]),sendText:vi.fn(async()=>{}),sendKey:vi.fn(async()=>{}),capture:vi.fn(async()=>'' )}))
const pump=vi.hoisted(()=>({states:new Map<string,any>()}))
vi.mock('./mux.ts',async orig=>({...await orig<typeof import('./mux.ts')>(),...mux}))
vi.mock('./pump.ts',async orig=>({...await orig<typeof import('./pump.ts')>(),pumpState:(id:string)=>pump.states.get(id)}))
vi.mock('./voicepipe.ts',()=>({keepWarm(){},warmCues(){}}))
vi.mock('./fast.ts',()=>({setCartesiaVoice(){}}))
const {Weevils}=await import('./core.ts')
const {BOSS_DIR}=await import('./boss-turns.ts')
const {ORCH_DIR}=await import('./config.ts')
const {ProviderHealth}=await import('./provider-health.ts')
const {BossProviderRouting}=await import('./boss-provider-routing.ts')
const {deliveryContext}=await import('./outbox.ts')
let w:any
beforeEach(()=>{
 fs.rmSync(BOSS_DIR,{recursive:true,force:true});pump.states.clear();w=new Weevils()
 vi.spyOn(w,'bossWorking').mockReturnValue(false);vi.spyOn(w,'keepSpare').mockImplementation(()=>{})
 vi.spyOn(w.bossTurns,'prewarm').mockResolvedValue(undefined)
 const now=Date.now(),quota={ok:true,at:now,source:'fixture',windows:[{kind:'week' as const,percent:0,resetsAt:null}]}
 const health=new ProviderHealth(path.join(BOSS_DIR,'health.json'),async()=>({claude:quota,codex:quota}),()=>true)
 const binding=(tool:'claude'|'codex')=>({tool,accountKey:tool,machine:'here',generation:tool+'1',readRevision:'fixture',env:{}})
 for(const tool of ['claude','codex'] as const)health.observeAccountReading({tool,account:tool,machine:'here'},quota,now)
 vi.spyOn(w,'captureBossBinding').mockImplementation((tool:any)=>binding(tool))
 const providers=new BossProviderRouting({health,machine:'here',binding,eligible:()=>true,read:async()=>quota,policy:()=>({enabled:false,since:now}),owns:r=>w.ownsBossRoute(r),observationOwned:e=>w.ownsBossObservation(e),permits:()=>true})
 w.setBossProviderRouting(providers)
})
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs()})
it('requests native stop for an owned ambiguous start even before activity appears, and still stops Claude if native control fails',async()=>{
 const at=Date.now();w.bossOperations.accept('one','Question','device',{author:{role:'user',id:'user'}},'codex',at)
 const op=w.bossOperations.context('one','Context'),route={permitted:true,operationId:'one',tool:'codex',account:'codex',machine:'here',generation:'codex1',healthRevision:'fixture',inputRevision:op.inputRevision,contextRevision:op.contextRevision}
 w.bossOperations.reserve('one',route,w.captureBossBinding('codex'),'strong','high',at)
 w.bossOperations.update('one',(o:any)=>Object.assign(o.attempts[0],{nativeId:'native',phase:'uncertain',input:'Exact input'}))
 vi.spyOn(w,'codexBoss').mockReturnValue({id:'native'});vi.spyOn(w.codexBridge,'can').mockReturnValue(true)
 const interrupt=vi.spyOn(w.codexBridge,'interrupt').mockRejectedValue(new Error('Native control unavailable')),end=vi.spyOn(w,'endBossTurns').mockResolvedValue({ended:1,running:1})
 await expect(w.stopMain()).rejects.toThrow('Native control unavailable')
 expect(interrupt).toHaveBeenCalledWith('native');expect(end).toHaveBeenCalledTimes(1);expect(w.bossOperations.get('one').cancelled).toBe(true)
})
it('never deletes missing, foreign, ownerless or mismatched native queue identities through the real callback',()=>{
 const at=Date.now();w.bossOperations.accept('cancelled','Exact input','device',{author:{role:'user',id:'user'}},'codex',at)
 const op=w.bossOperations.context('cancelled','Context'),route={permitted:true,operationId:'cancelled',tool:'codex',account:'codex',machine:'here',generation:'codex1',healthRevision:'fixture',inputRevision:op.inputRevision,contextRevision:op.contextRevision}
 w.bossOperations.reserve('cancelled',route,w.captureBossBinding('codex'),'strong','high',at)
 w.bossOperations.update('cancelled',(o:any)=>Object.assign(o.attempts[0],{nativeId:'native',input:'Exact input'}))
 const input={threadId:'native',messageId:'weevils:cancelled',queuedId:'actual-queue',text:'Exact input'}
 w.rememberBossNativeQueue(input);w.bossOperations.cancel(at+1)
 expect(w.cancelledBossNativeQueue(input)).toBe(true)
 for(const messageId of [undefined,null,'foreign:cancelled','weevils:unknown'])expect(w.cancelledBossNativeQueue({...input,messageId})).toBe(false)
 expect(w.cancelledBossNativeQueue({...input,queuedId:'another'})).toBe(false)
 expect(w.cancelledBossNativeQueue({...input,text:'Different'})).toBe(false)
 expect(w.cancelledBossNativeQueue({...input,threadId:'other'})).toBe(false)
})
it('revokes live launch rights and requests owned shutdown even if saving cancellation fails',async()=>{
 const at=Date.now();w.bossOperations.accept('one','Question','device',{author:{role:'user',id:'user'}},'claude',at)
 const request=w.bossOperations.request(w.bossOperations.get('one'))
 const end=vi.spyOn(w,'endBossTurns').mockResolvedValue({ended:1,running:1})
 vi.spyOn(fs,'renameSync').mockImplementation(()=>{throw new Error('simulated disk failure')})
 const result=await w.stopMain()
 expect(end).toHaveBeenCalledTimes(1);expect(result).toMatchObject({stopped:true,durable:false})
 expect(w.bossOperations.get('one').cancelled).toBe(true);expect(w.ownsBossRoute(request)).toBe(false)
})
it('holds a native queue entry when its actual account or verified model controls differ',async()=>{
 const at=Date.now();w.bossOperations.accept('one','Question','device',{author:{role:'user',id:'user'}},'codex',at)
 const op=w.bossOperations.context('one','Context'),route={permitted:true,operationId:'one',tool:'codex',account:'codex',machine:'here',generation:'codex1',healthRevision:'fixture',inputRevision:op.inputRevision,contextRevision:op.contextRevision}
 w.bossOperations.reserve('one',route,w.captureBossBinding('codex'),'strong','high',at)
 w.bossOperations.update('one',(o:any)=>{o.attempts[0].input='Exact input';o.attempts[0].nativeId='native'})
 vi.spyOn(w,'codexPolicy').mockReturnValue({model:'strong',effort:'high',supported:true})
 const controls=vi.spyOn(w.codexBridge,'modelControls').mockResolvedValue({active:false,selected:{model:'other',effort:'high'}} as any)
 const entry={threadId:'native',messageId:'weevils:one',accountKey:'another',text:'Exact input'}
 expect(await w.beforeBossNativeStart(entry)).toBe(false);expect(controls).not.toHaveBeenCalled()
 entry.accountKey='codex';expect(await w.beforeBossNativeStart(entry)).toBe(false)
 controls.mockResolvedValue({active:false,selected:{model:'strong',effort:'high'}} as any)
 expect(await w.beforeBossNativeStart(entry)).toBe(true)
 w.bossOperations.cancel(at+1);expect(await w.beforeBossNativeStart(entry)).toBe(false)
})
it('rechecks route authority after the awaited model readback',async()=>{
 const at=Date.now();w.bossOperations.accept('one','Question','device',{author:{role:'user',id:'user'}},'codex',at)
 const op=w.bossOperations.context('one','Context'),route={permitted:true,operationId:'one',tool:'codex',account:'codex',machine:'here',generation:'codex1',healthRevision:'fixture',inputRevision:op.inputRevision,contextRevision:op.contextRevision}
 w.bossOperations.reserve('one',route,w.captureBossBinding('codex'),'strong','high',at)
 w.bossOperations.update('one',(o:any)=>{o.attempts[0].input='Exact input';o.attempts[0].nativeId='native'})
 vi.spyOn(w,'codexPolicy').mockReturnValue({model:'strong',effort:'high',supported:true})
 vi.spyOn(w.codexBridge,'modelControls').mockImplementation(async()=>{vi.spyOn(w.bossProviders,'select').mockReturnValue({permitted:false,reason:'revoked'});return{active:false,selected:{model:'strong',effort:'high'}} as any})
 expect(await w.beforeBossNativeStart({threadId:'native',messageId:'weevils:one',accountKey:'codex',text:'Exact input'})).toBe(false)
})
it('uses the same frozen shared view in the real Claude and native Codex input builders without rebuilding live context',async()=>{
 const pending=vi.spyOn(w,'pumpTurns').mockResolvedValue(undefined)
 await deliveryContext.run({messageId:'frozen',acceptedAt:Date.now()},()=>w.sendMain('What are my projects doing?',undefined,'device'))
 const q=w.bossTurns.queue[0],initial=w.bossOperations.get('frozen'),context=await w.prepareAdaptiveMain(initial,q)
 w.bossOperations.context('frozen',context);const op=w.bossOperations.get('frozen'),frozen=op.frozenContext
 vi.spyOn(w,'bossMemory').mockImplementation(()=>{throw new Error('Memory must not be rebuilt')})
 vi.spyOn(w,'bossLive').mockImplementation(()=>{throw new Error('Live state must not be rebuilt')})
 const spawn=vi.spyOn(w,'spawn').mockResolvedValue('owned-pane'),begin=vi.fn(),claim:any={attempt:{binding:w.captureBossBinding('claude')},check:()=>true,begin,unreached(){}}
 await w.sendAdaptiveMain(op,q,{tool:'claude'},claim)
 const args=spawn.mock.calls[0][3] as string[],file=args[args.indexOf('--append-system-prompt-file')+1]
 expect(fs.readFileSync(file,'utf8')).toBe(frozen.stableText)
 expect(begin.mock.calls[0][2]).toContain(frozen.recent);expect(begin.mock.calls[0][2]).toContain(frozen.extras)
 vi.spyOn(w,'codexBoss').mockReturnValue({id:'native'})
 vi.spyOn(w.codexBridge,'can').mockReturnValue(true)
 vi.spyOn(w.codexBridge,'settingsOf').mockReturnValue(undefined)
 vi.spyOn(w.codexBridge,'modelControls').mockResolvedValue({models:[{id:'strong',efforts:['high']}],selected:{model:'strong',effort:'high'},active:false} as any)
 vi.spyOn(w,'codexPolicy').mockReturnValue({model:'strong',effort:'high',supported:true})
 vi.spyOn(w.codexBridge,'nativeAccountKey').mockResolvedValue('codex')
 const send=vi.spyOn(w.codexBridge,'send').mockResolvedValue(undefined)
 w.activeBossClaim={...claim,attempt:{binding:w.captureBossBinding('codex')}}
 await deliveryContext.run({messageId:'frozen'},()=>w.sendBossCodexNow(q.text,'Discard this replacement'))
 const input=send.mock.calls[0][1]
 for(const part of [frozen.stableText,frozen.recent,frozen.extras])if(part)expect(input).toContain(part.replace(/⟧/g,']'))
 expect(input).not.toContain('Discard this replacement');pending.mockRestore()
})
it('does not upgrade an unknown failed event using a separate current account block',()=>{
 vi.spyOn(w.bossProviders,'availability').mockReturnValue({account:'claude',machine:'here',block:{scope:'account',since:1,resetAt:999}})
 const observation=w.adaptiveQuota({id:'one'},{id:'attempt',binding:w.captureBossBinding('claude')},{at:2,reason:'quota',text:'Model limit'},'native')
 expect(observation).toMatchObject({scope:'unknown',resetAt:null})
})
it.each([false,true])('bounds terminal-hosted failure evidence to its selected turn before later input: own failure %s',async(selectedFailure)=>{
 const at=Date.now(),file=path.join(BOSS_DIR,'reuse.jsonl'),input='Exact first input'
 const events=[{type:'event_msg',timestamp:at-1,payload:{type:'task_started',turn_id:'first'}},{type:'response_item',timestamp:at,payload:{id:'input-id',role:'user',content:[{text:input}]}},{type:'event_msg',timestamp:at+2,payload:{type:'task_complete',turn_id:'first'}},{type:'response_item',timestamp:at+3,payload:{id:'other',role:'user',content:[{text:'Another question'}]}},{type:'event_msg',timestamp:at+4,payload:{type:'error',turn_id:'second',codex_error_info:'usageLimitExceeded',message:'Usage limit reached'}}]
 if(selectedFailure)events.splice(2,0,{type:'event_msg',timestamp:at+1,payload:{type:'error',turn_id:'first',codex_error_info:'usageLimitExceeded',message:'Usage limit reached'}} as any)
 fs.mkdirSync(BOSS_DIR,{recursive:true});fs.writeFileSync(file,events.map(e=>JSON.stringify(e)).join('\n')+'\n')
 vi.spyOn(w.codexBridge,'can').mockReturnValue(false)
 vi.spyOn(w.store,'get').mockReturnValue({id:'native',file,tool:'codex',messages:[{id:'input-id',at,role:'user',text:input},{id:'reply',at:at+1,role:'assistant',text:'Actual first answer'},{id:'other',at:at+3,role:'user',text:'Another question'}],stopError:{at:at+4,reason:'quota',text:'Usage limit reached'}})
 w.bossOperations.accept('one',input,'device',{author:{role:'user',id:'user'}},'codex',at)
 const op=w.bossOperations.context('one','Context'),route={permitted:true,operationId:'one',tool:'codex',account:'codex',machine:'here',generation:'codex1',healthRevision:'fixture',inputRevision:op.inputRevision,contextRevision:op.contextRevision}
 w.bossOperations.reserve('one',route,w.captureBossBinding('codex'),'strong','high',at)
 w.bossOperations.update('one',(o:any)=>Object.assign(o.attempts[0],{nativeId:'native',input}))
 const current=w.bossOperations.get('one'),seen=await w.observeAdaptiveMain(current,current.attempts[0])
 expect(seen).toMatchObject({terminal:selectedFailure?'quota':'completed',partial:'Actual first answer',closedAt:at+2});if(selectedFailure)expect(seen.quota.scope).toBe('account');else expect(seen.quota).toBeUndefined()
})
it('routes accepted direct input through the main owner with exact originals and no project transport',async()=>{
 const pumpTurns=vi.spyOn(w,'pumpTurns').mockResolvedValue(undefined),spawn=vi.spyOn(w,'spawn').mockResolvedValue('owned-pane')
 w.bossTurns.choose('opus','high')
 await deliveryContext.run({messageId:'literal',acceptedAt:Date.now()},()=>w.sendMain('[from:codex] is the literal label',undefined,'device'))
 expect(w.bossOperations.get('literal').requests[0].identity.author.role).toBe('user')
 expect(w.bossOperations.get('literal').phase).toBe('pending');expect(spawn).not.toHaveBeenCalled()
 pumpTurns.mockRestore();await w.pumpTurns()
 const op=w.bossOperations.get('literal');expect(op.phase).toBe('queued');expect(op.attempts[0].effort).toBe('high')
 expect(op.attempts[0].input).toContain('[from:codex] is the literal label')
 expect(spawn).toHaveBeenCalledTimes(1);expect(spawn.mock.calls[0][1]).toBe(ORCH_DIR)
 expect(mux.sendText).not.toHaveBeenCalled()
})
it('never promotes a partial answer or a missing provider success result to completion',async()=>{
 const file=path.join(BOSS_DIR,'source.jsonl'),at=Date.now(),input='Exact input'
 const events=[{type:'user',uuid:'input-id',timestamp:new Date(at).toISOString(),message:{content:input}}]
 fs.mkdirSync(BOSS_DIR,{recursive:true});fs.writeFileSync(file,events.map(e=>JSON.stringify(e)).join('\n')+'\n')
 const transcript={id:'native',file,tool:'claude',messages:[{id:'input-id',at,role:'user',text:input},{id:'reply',at:at+1,role:'assistant',text:'Partial output'}]}
 vi.spyOn(w.store,'get').mockReturnValue(transcript)
 w.bossOperations.accept('one',input,'device',{author:{role:'user',id:'user'}},'claude',at)
 w.bossOperations.context('one','Context')
 const op=w.bossOperations.get('one'),route={permitted:true,operationId:'one',tool:'claude',account:'claude',machine:'here',generation:'claude1',healthRevision:'fixture',inputRevision:op.inputRevision,contextRevision:op.contextRevision}
 const attempt=w.bossOperations.reserve('one',route,w.captureBossBinding('claude'),'opus','high',at)
 w.bossOperations.update('one',(o:any)=>Object.assign(o.attempts[0],{nativeId:'native',input}))
 pump.states.set('native',{sessionId:'native',closed:{event:'close',at:at+2,code:0}})
 const current=w.bossOperations.get('one')
 expect((await w.observeAdaptiveMain(current,current.attempts[0])).terminal).toBeUndefined()
 pump.states.get('native').result={at:at+1,success:true,failed:false}
 expect((await w.observeAdaptiveMain(current,current.attempts[0])).terminal).toBe('completed')
 expect(attempt.id).toBe(current.attempts[0].id)
})
it.each(['five_hour','seven_day_opus','credits_required','credits_required-recovered'])('consumes only the exact owned Claude rejected %s event with generic terminal detail',async(rateLimitType)=>{
 const {captureClaudeQuotaEvent}=await import('./quota-event.ts'),at=Date.now(),file=path.join(BOSS_DIR,'quota.jsonl'),input='Exact input'
 fs.mkdirSync(BOSS_DIR,{recursive:true});fs.writeFileSync(file,JSON.stringify({type:'user',uuid:'input-id',timestamp:new Date(at).toISOString(),message:{content:input}})+'\n')
 vi.spyOn(w.store,'get').mockReturnValue({id:'native',file,tool:'claude',messages:[{id:'input-id',at,role:'user',text:input}]})
 w.bossOperations.accept('one',input,'device',{author:{role:'user',id:'user'}},'claude',at)
 const op=w.bossOperations.context('one','Context'),route={permitted:true,operationId:'one',tool:'claude',account:'claude',machine:'here',generation:'claude1',healthRevision:'fixture',inputRevision:op.inputRevision,contextRevision:op.contextRevision}
 w.bossOperations.reserve('one',route,w.captureBossBinding('claude'),'opus','high',at)
 w.bossOperations.update('one',(o:any)=>Object.assign(o.attempts[0],{nativeId:'native',input}))
 const proof=captureClaudeQuotaEvent({type:'rate_limit_event',session_id:'native',uuid:'quota',rate_limit_info:{status:'rejected',...(rateLimitType.startsWith('credits_required')?{errorCode:'credits_required'}:{rateLimitType})}},'native',at-1,at+10)!
 pump.states.set('native',{sessionId:'native',result:{at:at+30,failed:true,success:false,kind:'error_during_execution',text:'Request failed',quotaEvent:{...proof,resultId:'result'}},closed:{event:'close',at:at+40,code:0}})
 const current=w.bossOperations.get('one'),seen=await w.observeAdaptiveMain(current,current.attempts[0])
 expect(seen).toMatchObject({terminal:'quota',closedAt:at+40,quota:{scope:rateLimitType==='seven_day_opus'?'model':'account',providerEvidence:{kind:'claude-rate-limit',eventId:'quota',at:at+10,resultId:'result',resultAt:at+30}}})
 w.bossProviders.bindAttempt(current.attempts[0].id,current.attempts[0].binding)
 w.bossOperations.update('one',(o:any)=>{o.attempts[0].phase='queued';o.phase='queued'})
 if(rateLimitType.endsWith('-recovered')){
  w.bossProviders.deps.read=async()=>({ok:true,at:at+20,source:'fixture',windows:[{kind:'week',percent:0,resetsAt:null}]})
  await w.bossProviders.refresh(at+20)
 }
 await w.bossMainLane.tick()
 const {BossOperations}=await import('./boss-operations.ts'),restored=new BossOperations(BOSS_DIR).get('one')!
 expect(restored.attempts[0].quota?.providerEvidence).toEqual(seen.quota.providerEvidence)
 expect(restored.attempts[0].quota?.at).toBe(at+10)
 expect(restored.attempts[0].healthAck).toBe(rateLimitType.endsWith('-recovered')?'stale':'applied')
 if(rateLimitType.endsWith('-recovered'))expect(w.bossProviders.availability('claude').canAttempt).toBe(true)
 pump.states.get('native').result.quotaEvent.sessionId='another'
 expect((await w.observeAdaptiveMain(current,current.attempts[0])).quota).toBeUndefined()
 pump.states.get('native').result.quotaEvent.sessionId='native';pump.states.get('native').result.text='Authentication failed'
 expect((await w.observeAdaptiveMain(current,current.attempts[0])).quota).toBeUndefined()
 pump.states.get('native').result.text='Request failed';pump.states.get('native').result.kind='error_max_turns'
 expect((await w.observeAdaptiveMain(current,current.attempts[0])).quota).toBeUndefined()
})
