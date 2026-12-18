import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { ProviderHealth } from './provider-health.ts'
import {ProviderHealth as PreviousProviderHealth} from './fixtures/provider-health-legacy.ts'
import type { QuotaInfo } from '../shared/infra.ts'

const dirs: string[] = []
const file = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'provider-health-')); dirs.push(d); return path.join(d, 'health.json') }
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
const now = 1794586000000
const quota = (percent: number, at = now, reset: number | null = now + 3600000): QuotaInfo => ({ ok: true, at, source: 'fixture', windows: [{ kind: 'week', percent, resetsAt: reset }] })

it('persists both exhausted providers, keeps a real reset, and waits for evidence rather than expiring the hold', async () => {
  const f = file(), read = vi.fn(async () => ({ claude: quota(100), codex: quota(100, now, null) }))
  const h = new ProviderHealth(f, read, () => true)
  await h.refresh(now)
  expect(h.canUse('claude')).toBe(false); expect(h.canUse('codex')).toBe(false)
  expect(h.block('codex')?.resetAt).toBeNull()
  expect(h.block('claude')?.resetAt).toBe(now + 3600000)
  const reload = new ProviderHealth(f, read, () => true)
  await reload.refresh(now + 7200000) // old observation cannot prove a reset
  expect(reload.canUse('claude')).toBe(false)
  expect(reload.canUse('codex')).toBe(false)
  expect(fs.statSync(f).mode & 0o777).toBe(0o600)
  read.mockResolvedValue({ claude: quota(0, now + 7260000), codex: quota(100, now + 7260000, null) })
  await reload.refresh(now + 7260000)
  expect(reload.canUse('claude')).toBe(true); expect(reload.canUse('codex')).toBe(false)
})

it('records a quota stop once, rejects stale/error evidence and polls without aggressive retries', async () => {
  const read = vi.fn(async () => ({ claude: quota(0), codex: quota(54) })), h = new ProviderHealth(file(), read, () => true)
  await h.refresh(now)
  h.stop('codex', now + 1)
  expect(h.canUse('codex')).toBe(false)
  for (let i = 1; i < 60; i++) await h.refresh(now + i * 1000)
  expect(read).toHaveBeenCalledOnce()
  read.mockResolvedValue({ claude: quota(0), codex: { ...quota(0, now + 60000), error: 'offline' } })
  await h.refresh(now + 60000)
  expect(h.canUse('codex')).toBe(false)
  read.mockResolvedValue({ claude: quota(0), codex: quota(0, now + 120000) })
  await h.refresh(now + 120000)
  h.stop('codex', now + 1)
  expect(h.canUse('codex')).toBe(true)
})

it('never treats credentials missing as ready or malformed quota values as a recovery', async () => {
  const h = new ProviderHealth(file(), async () => ({ claude: quota(0), codex: quota(NaN) }), t => t !== 'claude')
  h.stop('codex', now - 1)
  await h.refresh(now)
  expect(h.canUse('claude')).toBe(false); expect(h.canUse('codex')).toBe(false)
})

it('does not erase persisted holds when the state file is corrupt', () => {
  const f = file(), read = vi.fn(async () => ({ claude: quota(0), codex: quota(0) }))
  for (const content of ['{', '{"claude":{},"codex":null}']) {
    fs.writeFileSync(f, content)
    expect(() => new ProviderHealth(f, read, () => true)).toThrow()
    expect(fs.readFileSync(f, 'utf8')).toBe(content)
  }
  expect(read).not.toHaveBeenCalled()
})



const A={tool:'claude' as const,account:'A',machine:'here'},B={...A,account:'B'}
it.each(['unknown','bad','missing','model','last-stop','model-placement'])('rejects malformed persisted scoped evidence: %s, preserving corrupt bytes',kind=>{
 const f=file(),read=async()=>({claude:quota(0),codex:quota(0)}),h=new ProviderHealth(f,read,()=>true)
 h.observeAccountReading(A,quota(0),now);h.observeAccountStop(A,{at:now+1,attemptId:'one',scope:'account',resetAt:null})
 const saved=JSON.parse(fs.readFileSync(f,'utf8')),state=saved.accounts[JSON.stringify(['claude','A','here'])]
 if(kind==='last-stop')state.lastStop.attemptId=17
 else if(kind==='model-placement')state.models={opus:{block:{since:now,source:'quota',resetAt:null,scope:'account'}}}
 else if(kind==='missing')delete state.block.scope
 else state.block.scope=kind
 const raw=JSON.stringify(saved);fs.writeFileSync(f,raw)
 expect(()=>new ProviderHealth(f,read,()=>true)).toThrow('persisted account health');expect(fs.readFileSync(f,'utf8')).toBe(raw)
})
it('invalidates an older event ACK after a distinct newer stop rather than granting another owner a receipt',()=>{
 const h=new ProviderHealth(file(),async()=>({claude:quota(0),codex:quota(0)}),()=>true),stop={at:now+1,attemptId:'one',scope:'account' as const,resetAt:null}
 h.observeAccountReading(A,quota(0),now);h.observeAccountStop(A,stop)
 h.observeAccountStop(A,{...stop,at:now+2,attemptId:'two'})
 expect(h.accountStopAcknowledged(A,stop)).toBe(false);expect(h.observeAccountStop(A,stop)).toBe('stale')
})
it('distinguishes an idempotent applied event from stale or recovered evidence after restart',()=>{
 const f=file(),read=async()=>({claude:quota(0),codex:quota(0)}),h=new ProviderHealth(f,read,()=>true),stop={at:now+1,attemptId:'exact',scope:'account' as const,resetAt:null}
 h.observeAccountReading(A,quota(0),now)
 expect(h.observeAccountStop(A,stop)).toBe('applied')
 const restored=new ProviderHealth(f,read,()=>true)
 expect(restored.observeAccountStop(A,stop)).toBe('applied');expect(restored.accountStopAcknowledged(A,stop)).toBe(true)
 expect(restored.observeAccountStop(A,{...stop,attemptId:'other'})).toBe('stale')
 restored.observeAccountReading(A,quota(0,now+2),now+2)
 expect(restored.observeAccountStop(A,stop)).toBe('stale');expect(restored.accountStopAcknowledged(A,stop)).toBe(false)
})
it('matches actual configured model IDs to quota families and retains exact-version isolation',()=>{
 const h=new ProviderHealth(file(),async()=>({claude:quota(0),codex:quota(0)}),()=>true)
 h.observeAccountReading(A,quota(0),now)
 h.observeAccountStop(A,{at:now+1,attemptId:'family',scope:'model',model:'Opus',resetAt:null})
 expect(h.accountState(A,'claude-opus-5-5').blocked).toBe(true);expect(h.accountState(A,'claude-sonnet-5').blocked).toBe(false)
 expect(h.accountState(B,'claude-opus-5-5').block).toBeUndefined()
 h.observeAccountReading(A,{...quota(0,now+2),windows:[...quota(0).windows,{kind:'model',label:'Opus',percent:0,resetsAt:null}]},now+2)
 h.observeAccountStop(A,{at:now+3,attemptId:'version',scope:'model',model:'Opus 5.5',resetAt:null})
 expect(h.accountState(A,'claude-opus-5-5').blocked).toBe(true);expect(h.accountState(A,'claude-opus-4-6').blocked).toBe(false)
})
it('round-trips through the previous backend with a conservative hold and preserves newer account history',async()=>{
 const f=file(),read=async()=>({claude:quota(0,now+60_000),codex:quota(0,now+60_000)}),h=new ProviderHealth(f,read,()=>true)
 h.observeAccountReading(A,quota(0),now);h.observeAccountReading(B,quota(0),now)
 h.observeAccountStop(A,{at:now+1,attemptId:'A',scope:'account',resetAt:null})
 const previous=new PreviousProviderHealth(f,read,()=>true)
 expect(previous.canUse('claude')).toBe(false)
 await previous.refresh(now+60_000);expect(previous.canUse('claude')).toBe(true)
 const restored=new ProviderHealth(f,read,()=>true)
 expect(restored.accountState(A).block?.since).toBe(now+1)
 expect(restored.accountState(B).known).toBe(false) // unbound legacy observation needs a newer scoped read
 restored.observeAccountReading(B,quota(0,now+60_001),now+60_001)
 expect(restored.accountState(B).blocked).toBe(false);expect(restored.accountState(A).blocked).toBe(true)
 expect(new PreviousProviderHealth(f,read,()=>true).canUse('claude')).toBe(false)
})
it('retains A evidence through B and restart without attributing late A failures to B',()=>{
 const f=file(),read=async()=>({claude:quota(0),codex:quota(0)}),h=new ProviderHealth(f,read,()=>true)
 expect(h.accountState(A).known).toBe(false)
 h.observeAccountReading(A,quota(0),now);h.observeAccountReading(B,quota(0),now)
 expect(h.observeAccountStop(A,{at:now+1,attemptId:'A-attempt',resetAt:null,scope:'account'})).toBe('applied')
 expect(h.accountState(A).blocked).toBe(true);expect(h.accountState(B).blocked).toBe(false)
 const reload=new ProviderHealth(f,read,()=>true)
 expect(reload.accountState(A).block?.since).toBe(now+1)
 expect(reload.accountState(B).blocked).toBe(false)
 reload.observeAccountReading(A,quota(0,now+1),now+1);expect(reload.accountState(A).blocked).toBe(true)
 reload.observeAccountReading(A,quota(0,now+2),now+2);expect(reload.accountState(A).blocked).toBe(false)
 expect(reload.observeAccountStop(A,{at:now+1,attemptId:'A-attempt',resetAt:null,scope:'account'})).toBe('stale')
 expect(reload.accountState({...A,machine:'other'}).known).toBe(false)
 expect(reload.accountState({...A,account:'unknown'}).known).toBe(false)
})
it('migrates provider-only state as unbound barriers and retains legacy-mode behavior',async()=>{
 const f=file(),read=async()=>({claude:quota(0),codex:quota(0)})
 fs.writeFileSync(f,JSON.stringify({claude:{stopAt:now,block:{since:now,resetAt:null,source:'transcript'}},codex:{}}))
 const h=new ProviderHealth(f,read,()=>true)
 h.observeAccountReading(A,quota(0),now);expect(h.accountState(A).known).toBe(false)
 h.observeAccountReading(A,quota(0,now+1),now+1);expect(h.accountState(A).blocked).toBe(false)
 h.observeAccountStop(A,{at:now+2,attemptId:'A',resetAt:null,scope:'account'})
 h.clear('claude',now+3);expect(h.accountState(A).blocked).toBe(true) // legacy clear does not erase account evidence
 const saved=JSON.parse(fs.readFileSync(f,'utf8'));expect(saved.v).toBe(2);expect(saved.legacy.codex).toEqual({});expect(Object.keys(saved.accounts)).toHaveLength(1)
 await h.refresh(now+60_000);expect(h.canUse('claude')).toBe(true) // legacy rotation behavior remains unchanged
 expect(new ProviderHealth(f,read,()=>true).accountState(A).block?.since).toBe(now+2)
})
it('isolates model quotas, leaves unknown scope unbound and refuses malformed/stale recovery',()=>{
 const h=new ProviderHealth(file(),async()=>({claude:quota(0),codex:quota(0)}),()=>true)
 h.observeAccountReading(A,quota(0),now)
 expect(h.observeAccountStop(A,{at:now+1,attemptId:'opus',resetAt:null,scope:'model',model:'opus'})).toBe('applied')
 expect(h.accountState(A,'opus').blocked).toBe(true);expect(h.accountState(A,'sonnet').blocked).toBe(false)
 expect(h.observeAccountStop(A,{at:now+2,attemptId:'unknown',resetAt:null,scope:'unknown'})).toBe('unscoped')
 expect(h.observeAccountStop(A,{at:now+2,attemptId:'no-model',resetAt:null,scope:'model'})).toBe('unscoped')
 for(const q of [quota(NaN),quota(0,now-300001),quota(0,now+5001),{...quota(0),stale:true},{...quota(0),error:'offline'}])expect(h.observeAccountReading(A,q,now)).toBe('invalid')
 h.observeAccountReading(A,{...quota(0,now+2),windows:[...quota(0).windows,{kind:'model',label:'Opus',percent:0,resetsAt:null}]},now+2)
 expect(h.accountState(A,'opus').blocked).toBe(false)
 expect(h.observeAccountStop(A,{at:now+1,attemptId:'opus',resetAt:null,scope:'model',model:'opus'})).toBe('stale')
})
it('persists immutable attempt metadata, preserves corrupt state and refuses storage-failure ACKs',()=>{
 const f=file(),read=async()=>({claude:quota(0),codex:quota(0)}),h=new ProviderHealth(f,read,()=>true)
 const binding={tool:'claude' as const,accountKey:'A',machine:'here',generation:'captured'}
 h.bindSession('attempt',binding);h.bindSession('attempt',binding)
 expect(()=>h.bindSession('attempt',{...binding,generation:'other'})).toThrow('rebound')
 expect(new ProviderHealth(f,read,()=>true).bindingFor('attempt')).toEqual(binding)
 h.observeAccountReading(A,quota(0),now)
 const original=fs.readFileSync(f,'utf8'),rename=vi.spyOn(fs,'renameSync').mockImplementation(()=>{throw new Error('simulated disk failure')})
 try{expect(()=>h.observeAccountStop(A,{at:now+1,attemptId:'attempt',resetAt:null,scope:'account'})).toThrow('disk');expect(h.accountState(A).known).toBe(false);expect(fs.readFileSync(f,'utf8')).toBe(original)}finally{rename.mockRestore()}
 const corrupt=JSON.parse(original);corrupt.accounts[JSON.stringify(['claude','A','here'])].observedAt='bad';const raw=JSON.stringify(corrupt);fs.writeFileSync(f,raw)
 expect(()=>new ProviderHealth(f,read,()=>true)).toThrow();expect(fs.readFileSync(f,'utf8')).toBe(raw)
})
