import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { ProviderHealth } from './provider-health.ts'
import { BossProviderRouting, type BossRouteRequest, type ConfirmedQuotaObservation } from './boss-provider-routing.ts'
import type { BossBindingSnapshot } from './boss-bindings.ts'
import type { Tool } from '../shared/api.ts'
const dirs:string[]=[];const now=1794586000000
const quota=(percent=0,at=now)=>({ok:true,at,source:'fixture',windows:[{kind:'week' as const,percent,resetsAt:null}]})
afterEach(()=>{for(const d of dirs.splice(0))fs.rmSync(d,{recursive:true,force:true})})
function fixture(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'boss-route-'));dirs.push(dir)
 const bindings:Record<Tool,BossBindingSnapshot|null>={claude:{tool:'claude',accountKey:'A',machine:'here',generation:'A1',readRevision:'A1',env:{}},codex:{tool:'codex',accountKey:'C',machine:'here',generation:'C1',readRevision:'C1',env:{}}}
 const health=new ProviderHealth(path.join(dir,'health.json'),async()=>({claude:quota(),codex:quota()}),()=>true)
 const eligible:Record<Tool,boolean>={claude:true,codex:true}
 let owns=true,permitted=true,policy={enabled:true,since:now-100}
 const read=vi.fn(async()=>quota())
 const route=new BossProviderRouting({health,machine:'here',binding:t=>bindings[t],eligible:t=>eligible[t],read,policy:()=>policy,owns:()=>owns,observationOwned:()=>owns,permits:()=>permitted,now:()=>now})
 for(const tool of ['claude','codex'] as const)health.observeAccountReading({tool,account:bindings[tool]!.accountKey,machine:'here'},quota(),now)
 const request:BossRouteRequest={operationId:'op',requestIds:['original'],origin:'device',author:{role:'user',id:'user'},acceptedAt:now,preferred:'claude',allowedProviders:['claude','codex'],restrictions:[],inputRevision:'input',contextRevision:'context',owner:{id:'main',generation:'one',cancelGeneration:0,cancelled:false,inFlight:false},fallbackUsed:false,switchAuthorization:{kind:'none'}}
 return{health,route,request,bindings,eligible,read,revoke:()=>{owns=false},restrict:()=>{permitted=false},disable:()=>{policy={enabled:false,since:now-100}}}
}
it('permits the selected provider only, with strict eligibility, pins and trusted ownership',()=>{
 const f=fixture();expect(f.route.select(f.request)).toMatchObject({permitted:true,tool:'claude'})
 f.eligible.claude=false;expect(f.route.select(f.request)).toMatchObject({permitted:false}) // usable counterpart grants no switch
 f.request.switchAuthorization={kind:'explicit',decisionId:'decision',target:'codex'}
 expect(f.route.select(f.request)).toMatchObject({permitted:true,tool:'codex'})
 f.request.pinnedProvider='claude';expect(f.route.select(f.request)).toMatchObject({permitted:false})
 delete f.request.pinnedProvider;f.restrict();expect(f.route.select(f.request)).toMatchObject({permitted:false})
 const g=fixture();g.revoke();expect(g.route.select(g.request)).toMatchObject({permitted:false})
 expect(g.route.availability('codex').canAttempt).toBe(true)
})
it.each(['claude','codex'] as const)('permits exactly one consented confirmed quota counterpart from %s with immutable account binding',tool=>{
 const f=fixture(),binding=f.bindings[tool]!,other=tool==='claude'?'codex':'claude'
 expect(f.route.bindAttempt('source-attempt',binding)).toBe(true)
 const evidence:ConfirmedQuotaObservation={evidenceId:'failure',operationId:'op',attemptRef:'source-attempt',tool,accountKey:binding.accountKey,machine:'here',generation:binding.generation,at:now+1,resetAt:null,scope:'account',providerConfirmed:true}
 expect(f.route.observeQuota(evidence)).toBe('applied')
 f.request.preferred=tool;f.request.source={attemptRef:'source-attempt',tool,accountKey:binding.accountKey,machine:'here',generation:binding.generation,stopped:true,quota:evidence}
 f.request.switchAuthorization={kind:'confirmed-quota',policySince:now-100,evidenceId:'failure'}
 expect(f.route.select(f.request)).toMatchObject({permitted:true,tool:other})
 f.request.source.stopped=false;expect(f.route.select(f.request)).toMatchObject({permitted:false})
 f.request.source.stopped=true;f.request.fallbackUsed=true;expect(f.route.select(f.request)).toMatchObject({permitted:false})
 f.request.fallbackUsed=false;f.disable();expect(f.route.select(f.request)).toMatchObject({permitted:false})
})
it('refuses stale or misbound stop metadata and revokes an applied switch right after newer recovery',()=>{
 const f=fixture(),binding=f.bindings.claude!
 f.route.bindAttempt('source',binding)
 const evidence:ConfirmedQuotaObservation={evidenceId:'failure',operationId:'op',attemptRef:'source',tool:'claude',accountKey:'A',machine:'here',generation:'A1',at:now+1,resetAt:null,scope:'account',providerConfirmed:true}
 expect(f.route.observeQuota({...evidence,generation:'other'})).toBe('unscoped')
 expect(f.route.observeQuota(evidence)).toBe('applied');expect(f.route.observeQuota(evidence)).toBe('applied')
 f.request.source={attemptRef:'source',tool:'claude',accountKey:'A',machine:'here',generation:'A1',stopped:true,quota:evidence}
 f.request.switchAuthorization={kind:'confirmed-quota',policySince:now-100,evidenceId:'failure'}
 expect(f.route.select(f.request).permitted).toBe(true)
 f.health.observeAccountReading({tool:'claude',account:'A',machine:'here'},quota(0,now+2),now+2)
 expect(f.route.observeQuota(evidence)).toBe('stale');expect(f.route.select(f.request).permitted).toBe(false)
})
it('keeps new questions pending without applicable standing consent, unknown scope or known native launch proof',()=>{
 const f=fixture();f.health.bindSession('old',f.bindings.claude!);f.health.observeAccountStop({tool:'claude',account:'A',machine:'here'},{at:now-1,attemptId:'old',resetAt:null,scope:'account'})
 f.request.switchAuthorization={kind:'confirmed-quota',policySince:now-100,evidenceId:`block:claude:A:${now-1}`,blockSince:now-1}
 // The older stop was recovered by the newer reading: it is not evidence to switch.
 expect(f.route.select(f.request)).toMatchObject({permitted:false})
 f.health.observeAccountStop({tool:'claude',account:'A',machine:'here'},{at:now+1,attemptId:'old',resetAt:null,scope:'account'});f.request.switchAuthorization={kind:'confirmed-quota',policySince:now-100,evidenceId:`block:claude:A:${now+1}`,blockSince:now+1}
 expect(f.route.select(f.request)).toMatchObject({permitted:true,tool:'codex'})
 f.request.origin='server';expect(f.route.select(f.request)).toMatchObject({permitted:false})
 f.bindings.codex=null;expect(f.route.availability('codex').canAttempt).toBe(false)
 expect(f.route.observeQuota({evidenceId:'unknown',operationId:'op',attemptRef:'unrecorded',tool:'codex',accountKey:'C',machine:'here',generation:'C1',at:now,resetAt:null,scope:'account',providerConfirmed:true})).toBe('unscoped')
})
it('attributes late failures only to their launch account and discards an async read when its binding changes',async()=>{
 const f=fixture(),a=f.bindings.claude!
 f.route.bindAttempt('A-attempt',a)
 f.bindings.claude={...a,accountKey:'B',generation:'B1'}
 expect(f.route.observeQuota({evidenceId:'A-failed',operationId:'op',attemptRef:'A-attempt',tool:'claude',accountKey:'A',machine:'here',generation:'A1',at:now+1,resetAt:null,scope:'account',providerConfirmed:true})).toBe('applied')
 expect(f.health.accountState({tool:'claude',account:'B',machine:'here'}).block).toBeUndefined()
 f.read.mockImplementation(async()=>{f.bindings.claude={...a,accountKey:'D',generation:'D1'};return quota()})
 await Promise.all([f.route.refresh(),f.route.refresh()])
 expect(f.read).toHaveBeenCalledTimes(2) // one reader per provider, no overlapping pump
 expect(f.health.accountState({tool:'claude',account:'B',machine:'here'}).known).toBe(false)
 expect(f.health.accountState({tool:'claude',account:'A',machine:'here'}).block?.since).toBe(now+1)
})
