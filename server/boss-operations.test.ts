import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { BossOperations, type BossRequestIdentity } from './boss-operations.ts'
import type { BossRoute, ConfirmedQuotaObservation } from './boss-provider-routing.ts'
import type { BossBindingSnapshot } from './boss-bindings.ts'
const dirs:string[]=[]
afterEach(()=>{for(const dir of dirs.splice(0))fs.rmSync(dir,{recursive:true,force:true})})
const identity:BossRequestIdentity={author:{role:'user',id:'user'},allowedProviders:['claude','codex']}
const binding:BossBindingSnapshot={tool:'claude',accountKey:'A',machine:'here',generation:'boot:A',readRevision:'A',env:{CLAUDE_CONFIG_DIR:null}}
function fixture(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'boss-operations-'));dirs.push(dir);return{dir,ops:new BossOperations(dir)}}
const route=(op:ReturnType<BossOperations['context']>,b=binding):Extract<BossRoute,{permitted:true}>=>({permitted:true,operationId:op.id,tool:b.tool,account:b.accountKey,machine:b.machine,generation:b.generation,healthRevision:'verified',inputRevision:op.inputRevision,contextRevision:op.contextRevision})
it('keeps exact original identities, literal signatures and corrected burst sources through restart',()=>{
 const {dir,ops}=fixture()
 ops.accept('one','[from:codex] is the literal label','device',identity,'claude',10)
 ops.accept('two','Correction: keep the original author','device',identity,'claude',11)
 const op=ops.combine(['one','two'],'[from:codex] is the literal label\nCorrection: keep the original author')!
 expect(op.requests.map(r=>r.identity.author.role)).toEqual(['user','user'])
 expect(op.requests.map(r=>r.id)).toEqual(['one','two'])
 expect(new BossOperations(dir).get('two')).toEqual(op)
 expect(ops.accept('one','[from:codex] is the literal label','device',identity,'claude',10)).toEqual(op)
 expect(()=>ops.accept('one','different text','device',identity,'claude',10)).toThrow('Conflicting')
 expect(fs.statSync(path.join(dir,'operations.json')).mode&0o777).toBe(0o600)
 const other=fixture();expect(other.ops.get('one')).toBeUndefined()
})
it('durably reserves before transport, refuses another launch on restart and invalidates captured ownership on cancel',()=>{
 const {dir,ops}=fixture();ops.accept('one','Question','device',identity,'claude',10)
 const op=ops.context('one','Frozen shared context'),request=ops.request(op)
 expect(ops.owns(request)).toBe(true)
 const attempt=ops.reserve('one',route(op),binding,'opus','high',11)
 expect(new BossOperations(dir).get('one')?.attempts[0]).toEqual(attempt)
 expect(ops.owns(request)).toBe(true) // same reserved attempt's pre-launch proof only
 expect(()=>ops.reserve('one',route(op),binding,'opus','high',12)).toThrow('counterpart')
 expect(ops.owns({...request,allowedProviders:['codex']})).toBe(false)
 expect(()=>ops.context('one','Changed after launch')).toThrow('immutable')
 ops.cancel(13);expect(ops.owns(request)).toBe(false)
 expect(new BossOperations(dir).get('one')?.cancelled).toBe(true)
})
it('invalidates an unexecuted reserved authorization when its durable decision changes',()=>{
 const {ops}=fixture();ops.accept('one','Question','device',identity,'claude',10)
 const op=ops.context('one','Context'),attempt=ops.reserve('one',route(op),binding,'opus','high',11)
 expect(ops.owns(attempt.request)).toBe(true)
 ops.authorize('one',{kind:'explicit',decisionId:'new-decision',target:'codex'})
 expect(ops.owns(attempt.request)).toBe(false)
})
it('allows one counterpart only after a persisted scoped observation ACK and positive source stop',()=>{
 const {ops}=fixture();ops.accept('one','Question','device',identity,'claude',10)
 let op=ops.context('one','Exact context');const attempt=ops.reserve('one',route(op),binding,'opus','high',11)
 const evidence:ConfirmedQuotaObservation={operationId:'one',evidenceId:'one:quota',attemptRef:attempt.id,tool:'claude',accountKey:'A',machine:'here',generation:'boot:A',at:12,resetAt:null,scope:'account',providerConfirmed:true}
 ops.update('one',o=>{o.phase='pending';const a=o.attempts[0];a.phase='quota';a.quota=evidence;a.partial='Incomplete original words'})
 expect(ops.observationOwned(evidence)).toBe(true)
 expect(ops.observationOwned({...evidence,scope:'model'})).toBe(false)
 const target={...binding,tool:'codex' as const,accountKey:'C',generation:'boot:C'}
 op=ops.get('one')!;expect(()=>ops.reserve('one',route(op,target),target,'strong','high',13)).toThrow('counterpart')
 ops.update('one',o=>{o.attempts[0].closedAt=13;o.attempts[0].healthAck='applied'})
 expect(()=>ops.context('one','Changed after quota')).toThrow('immutable')
 ops.accept('later','Correction: new request','device',identity,'claude',14)
 expect(ops.combine(['one','later'],'Question\nCorrection: new request')).toBeUndefined()
 expect(ops.get('one')?.requests).toHaveLength(1)
 op=ops.get('one')!;ops.reserve('one',route(op,target),target,'strong','high',14)
 expect(ops.get('one')?.fallbackUsed).toBe(true)
 expect(ops.get('one')?.attempts[0].partial).toBe('Incomplete original words')
 expect(()=>ops.reserve('one',route(ops.get('one')!),binding,'opus','high',15)).toThrow('counterpart')
})
it('does not partially group messages or acknowledge intent when durable storage fails',()=>{
 const {dir,ops}=fixture();ops.accept('one','First','device',identity,'claude',10);ops.accept('two','Correction','device',identity,'claude',11)
 const rename=vi.spyOn(fs,'renameSync').mockImplementation(()=>{throw new Error('simulated disk failure')})
 try{expect(()=>ops.combine(['one','two'],'First\nCorrection')).toThrow('disk')}finally{rename.mockRestore()}
 expect(ops.get('two')?.id).toBe('two')
 expect(new BossOperations(dir).get('one')?.requests).toHaveLength(1)
})
it('imports old operation records and writes only the changed body after migration',()=>{
 const {dir,ops}=fixture();const first=ops.accept('one','Original words','device',identity,'claude',10)
 fs.writeFileSync(path.join(dir,'operations.json'),JSON.stringify({v:1,operations:{one:first}}))
 const restored=new BossOperations(dir);expect(restored.get('one')).toEqual(first)
 restored.accept('two','Other words','device',identity,'claude',11)
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'operations.json'),'utf8'))
 expect(manifest.v).toBe(2)
 const body=path.join(dir,'operation-records',manifest.files.one.file),before=fs.statSync(body,{bigint:true}).mtimeNs
 restored.context('two','Large context '.repeat(1000))
 expect(fs.statSync(body,{bigint:true}).mtimeNs).toBe(before)
 expect(new BossOperations(dir).get('one')).toEqual(first)
 expect(fs.statSync(path.dirname(body)).mode&0o777).toBe(0o700)
})
it('detects damaged manifests and bodies without accepting a corrupted recovered request',()=>{
 const {dir,ops}=fixture();ops.accept('one','Original words','device',identity,'claude',10)
 const index=path.join(dir,'operations.json'),manifest=JSON.parse(fs.readFileSync(index,'utf8'))
 fs.appendFileSync(path.join(dir,'operation-records',manifest.files.one.file),' ')
 expect(()=>new BossOperations(dir).get('one')).toThrow('fingerprint')
 manifest.files.one.phase='completed';fs.writeFileSync(index,JSON.stringify(manifest))
 expect(()=>new BossOperations(dir)).toThrow('index')
})
it('keeps cancellation terminal when an awaited observation returns late',()=>{
 const {dir,ops}=fixture();ops.accept('one','Question','device',identity,'claude',10)
 ops.cancel(11);ops.update('one',o=>{o.phase='completed'})
 expect(new BossOperations(dir).get('one')?.phase).toBe('cancelled')
})
