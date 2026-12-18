import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { BossJournal, BossSummaries, buildView } from './boss-view.ts'
import { BossTurns } from './boss-turns.ts'
import { recordOrigin } from './boss-origins.ts'
import { bossTiming } from './boss-timing.ts'
const tmp = () => fs.mkdtempSync(path.join(process.env.HOME!, 'shared-'))
const at = Date.parse('2026-12-01T10:00:00Z')
const msg = (id: string, text: string, role: 'user' | 'assistant' | 'orchestrator' = 'user', over = {}) => ({ id, text, role, at, ...over })
const turn = (id = 'turn') => ({ id, command: [], args: [], prompt: '', stableTokens: 0, recentTokens: 0, rebuilt: false })

describe('one private durable context across engines', () => {
 it('keeps literal signatures in a trusted human burst and isolates trusted agent deliveries across restart',async()=>{
  const dir=tmp(),b=new BossTurns(async()=> '{}',dir,path.join(dir,'claude'))
  b.enqueue('[from:codex] is the literal label',undefined,undefined,false,'one','user')
  await b.prepare({id:'turn',claude:['claude'],memory:'',instructions:'# Personality'})
  b.enqueue('Correction: keep the full quote',undefined,undefined,false,'two','user')
  expect(b.mergePrepared(b.queue[0])).toBe(true)
  b.enqueue('Build verified',undefined,undefined,false,'three','agent')
  b.enqueue('Correction: ask the user',undefined,undefined,false,'four','agent')
  const restored=new BossTurns(async()=> '{}',dir,path.join(dir,'claude'))
  expect(restored.queue).toHaveLength(3)
  expect(restored.queue[0].said?.map(m=>m.id)).toEqual(['one','two'])
  expect(restored.queue[0].text).toContain('[from:codex] is the literal label\nCorrection: keep the full quote')
  expect(restored.queue.map(q=>q.authorRole)).toEqual(['user','agent','agent'])
 })
 it('retains exact recorded sources, authors and direct users, idempotently across restart', () => {
  const dir=tmp(), transcripts=path.join(dir,'claude'), data=path.join(dir,'boss')
  recordOrigin(data,'Keep the blue button','device',at)
  const j=new BossJournal(transcripts,data)
  const messages=[msg('u','Keep the blue button ⟦weevils — hidden⟧'),msg('a','The blue button stays.','assistant'),msg('coord','Build accepted, not verified.','orchestrator',{author:'codex',sourceThreadId:'worker'}),msg('literal','[from:codex] is the literal text I want')]
  expect(j.ingestCodex([{id:'native',messages}])).toBe(4)
  expect(j.ingestCodex([{id:'native',messages}])).toBe(0)
  expect(j.entries()[0]).toMatchObject({text:'Keep the blue button',origin:'device',role:'user',source:{engine:'codex',threadId:'native',messageId:'u'}})
  expect(j.entries()[2]).toMatchObject({role:'agent',author:'codex',source:{sourceThreadId:'worker'}})
  expect(j.entries()[3].role).toBe('user')
  const again=new BossJournal(transcripts,data)
  expect(again.ingestCodex([{id:'native',messages}])).toBe(0)
  expect(again.entries()).toEqual(j.entries())
  expect(fs.statSync(path.join(data,'journal.jsonl')).mode&0o777).toBe(0o600)
  expect(messages[0].text).toContain('⟦weevils')
 })
 it('recalls exact originals after a handover and compaction without importing another user’s memory', async () => {
  const dir=tmp(), summarize=vi.fn(async()=>{throw new Error('No input-path model call')})
  const b=new BossTurns(summarize,path.join(dir,'boss'),path.join(dir,'claude'),8000)
  b.journal.ingestCodex([{id:'native',messages:[msg('old','Use the blue button'),msg('fix','Correction: use the green button', 'user',{at:at+1000}),msg('answer','Work is accepted; deployment is not verified.','assistant',{at:at+2000})]}])
  const original=b.journal.entries()[1]
  b.command('/compact')
  const context=await b.context({memory:'Prefers concise explanations',instructions:'# Shared personality'})
  expect(context).toContain('Correction: use the green button')
  expect(context).toContain('deployment is not verified')
  expect(context).toContain('Prefers concise explanations')
  expect(b.recall(original.id)).toContain(original.text)
  expect(summarize).not.toHaveBeenCalled()
  const isolated=new BossTurns(summarize,path.join(dir,'other'),path.join(dir,'absent'),8000)
  expect(await isolated.context({memory:'',instructions:'# Shared personality'})).not.toContain('green button')
  expect(isolated.recall(original.id)).toBeNull()
 })
 it('preserves a torn private journal fragment and recovers subsequent valid records', () => {
  const dir=tmp();fs.writeFileSync(path.join(dir,'journal.jsonl'),'{"interrupted":')
  const j=new BossJournal(path.join(dir,'missing'),dir)
  j.ingestCodex([{id:'native',messages:[msg('new','A durable correction')]}])
  expect(fs.readFileSync(path.join(dir,'journal.jsonl'),'utf8')).toMatch(/^\{"interrupted":\n/)
  expect(new BossJournal(path.join(dir,'missing'),dir).entries()).toHaveLength(1)
 })
 it('invalidates the stable ladder when older cross-engine history arrives late', async () => {
  const dir=tmp(), summaries=new BossSummaries(dir,async()=>{throw new Error('No model')}), state={}
  const entries=Array.from({length:100},(_,n)=>({id:`a${String(n).padStart(7,'0')}`,at:at+n*1000,role:'user' as const,text:`Message ${n} ${'bounded '.repeat(60)}`}))
  const build=()=>buildView({entries,summaries,state,budget:8000,dataDir:dir,head:'',instructions:'# Personality',summaryMs:0,now:at+200_000})
  const first=await build();expect((await build()).rebuilt).toBe(false)
  entries.unshift({id:'c0000000',at:at-1000,role:'user',text:'An earlier source correction'})
  const next=await build();expect(next.rebuilt).toBe(true);expect(next.stableFile).not.toBe(first.stableFile)
 })
 it('keeps manual effort first and persists the explicit return to adaptive reasoning', async () => {
  const dir=tmp(), b=new BossTurns(async()=> '{}',dir,path.join(dir,'claude'))
  b.choose('opus','high');b.enqueue('Hi')
  expect((await b.prepare({id:'a',claude:['claude'],memory:'',instructions:'# Personality'})).policy).toMatchObject({effort:'high',source:'manual'})
  b.choose('opus','medium','adaptive')
  const again=new BossTurns(async()=> '{}',dir,path.join(dir,'claude'))
  expect(again.reasoningMode).toBe('adaptive')
  expect(again.policy('Hi')).toMatchObject({effort:'medium',source:'adaptive'})
  expect(again.policy('Deep analysis')).toMatchObject({effort:'max'})
  expect(()=>again.command('/effort xhigh')).toThrow()
 })
 it('deduplicates replayed deliveries after dispatch and retains uncertain launch identity on restart', () => {
  const dir=tmp(), b=new BossTurns(async()=> '{}',dir,path.join(dir,'claude'))
  b.enqueue('First ask','c1',undefined,false,'delivery-one')
  const q=b.queue[0];b.reserveDispatch(q,'reserved-session','claude');b.dispatchFailed(q,false)
  const again=new BossTurns(async()=> '{}',dir,path.join(dir,'claude'))
  expect(again.queue[0].dispatch).toMatchObject({id:'reserved-session',uncertain:true})
  again.started(turn('reserved-session'));again.enqueue('First ask','c1',undefined,false,'delivery-one')
  expect(again.queue).toHaveLength(0)
  expect(new BossTurns(async()=> '{}',dir,path.join(dir,'claude')).queue).toHaveLength(0)
 })
 it('timing output excludes arbitrary payload fields and remains private', () => {
  const dir=tmp();bossTiming(dir,'id','claude','prepared',{contextMs:12,queueMs:3,text:'PRIVATE_SENTINEL'} as any)
  const file=path.join(dir,'performance.jsonl'),raw=fs.readFileSync(file,'utf8')
  expect(raw).not.toContain('PRIVATE_SENTINEL');expect(JSON.parse(raw)).toMatchObject({contextMs:12,queueMs:3})
  expect(fs.statSync(file).mode&0o777).toBe(0o600)
 })
})

it('relevant recall stays bounded and carries source ids without another model call',async()=>{
 const {relevantKnowledge}=await import('./boss-context.ts')
 const knowledge=Array.from({length:40},(_,n)=>({id:`k${n}`,kind:'fact' as const,text:`Project checkout fact ${n} ${'details '.repeat(20)}`,at,updatedAt:at+n,src:[`source${n}`],seen:1}))
 const recall=relevantKnowledge(knowledge,'checkout',500)
 expect(recall.length).toBeLessThan(600)
 expect(recall).toContain('source39')
 expect(relevantKnowledge(knowledge,'unrelated')).toBe('')
})

it('a correction arriving during preparation is rebuilt before dispatch with original delivery ids', async()=>{
 const dir=tmp(), b=new BossTurns(async()=> '{}',dir,path.join(dir,'claude'))
 let release!:()=>void
 const pending=new Promise<void>(r=>release=r)
 b.enqueue('Use the blue button','c1',undefined,false,'first-delivery')
 const preparing=b.prepare({id:'turn',claude:['claude'],memory:'',instructions:'# Personality',chat:async()=> ''})
 b.enqueue('No, use the green button','c2',undefined,false,'second-delivery')
 await preparing
 expect(b.mergePrepared(b.queue[0])).toBe(true)
 expect(b.queue).toHaveLength(1)
 const combined=await b.prepare({id:'turn',claude:['claude'],memory:'',instructions:'# Personality'})
 expect(combined.prompt).toMatch(/^Use the blue button\nNo, use the green button/)
 expect(b.queue[0].said?.map(m=>m.id)).toEqual(['first-delivery','second-delivery'])
 expect(b.queue[0].more).toEqual(['c2'])
 release();await pending
})

it('prepares adaptive startup at medium and raises effort before a hard request without another routing model',async()=>{
 const dir=tmp(), b=new BossTurns(async()=> '{}',dir,path.join(dir,'claude'))
 b.choose('opus','high','adaptive')
 const ahead=await b.ahead({id:'ahead',claude:['claude'],memory:'',instructions:'# Personality'})
 expect(ahead.args[ahead.args.indexOf('--effort')+1]).toBe('medium')
 b.enqueue('Deep analysis of the failure')
 const next=await b.prepare({id:'ahead',claude:['claude'],memory:'',instructions:'# Personality'})
 expect(next.key).toBe(ahead.key)
 expect(next.liveEffort).toBe('max')
})

it('keeps exact original words and capture/delivery ids after a combined turn leaves the queue',()=>{
 const dir=tmp(), b=new BossTurns(async()=> '{}',dir,path.join(dir,'claude'))
 b.enqueue('Use blue','c1',undefined,false,'delivery-blue')
 b.enqueue('Correction: green','c2',undefined,false,'delivery-green')
 b.started(turn('provider-turn'))
 const receipts=fs.readFileSync(path.join(dir,'input-receipts.jsonl'),'utf8').trim().split('\n').map(l=>JSON.parse(l))
 expect(receipts[0]).toMatchObject({turn:'provider-turn',captures:['c1','c2']})
 expect(receipts[0].said.map((m:any)=>[m.id,m.text])).toEqual([['delivery-blue','Use blue'],['delivery-green','Correction: green']])
})
