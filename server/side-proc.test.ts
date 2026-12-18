// server/side-proc.ts against a fake `claude -p` in stream-json: started ahead, an effort switch before the message,
// the words handed over while written, the answer and what it cost.
import fs from 'node:fs'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import os from 'node:os'
import path from 'node:path'
import { expect, test, vi } from 'vitest'
import { STREAM_FLAGS, SideProc } from './side-proc.ts'

const FAKE = `
const fs=require('fs');let buf='';const log=process.env.FAKE_LOG
fs.appendFileSync(log,'args:'+process.argv.slice(2).join(' ')+'\\n')
const out=o=>process.stdout.write(JSON.stringify(o)+'\\n')
process.stdin.on('data',d=>{buf+=d;let i;while((i=buf.indexOf('\\n'))>=0){const m=JSON.parse(buf.slice(0,i));buf=buf.slice(i+1)
  fs.appendFileSync(log,(m.type==='user'?'user:'+m.message.content:m.request.subtype+(m.request.settings?':'+JSON.stringify(m.request.settings):''))+'\\n')
  if(m.type==='control_request'&&m.request.subtype==='initialize')out({type:'control_response',response:{subtype:'success',request_id:m.request_id}})
  else if(m.type==='control_request')setTimeout(()=>out({type:'control_response',response:{subtype:'success',request_id:m.request_id}}),100)
  else if(m.type==='user'){
    if(m.message.content==='fail'){out({type:'result',is_error:true,result:'Not logged in'});continue}
    out({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:'I look.'}}})
    out({type:'assistant',message:{content:[{type:'tool_use',name:'Bash'}]}})
    out({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:'Two '}}})
    out({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:'decisions.'}}})
    out({type:'result',result:'Two decisions.',total_cost_usd:0.04,duration_ms:1800,usage:{cache_read_input_tokens:53000,cache_creation_input_tokens:4000,input_tokens:2}})}
}})
process.stdin.on('end',()=>process.exit(0))`

const fake = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'side-proc-'))
  fs.writeFileSync(path.join(dir, 'fake.cjs'), FAKE)
  const log = path.join(dir, 'log')
  return { dir, log, lines: () => fs.readFileSync(log, 'utf8').trim().split('\n'), make: (id = 'S1') => new SideProc({ id, key: 'k', bin: process.execPath, args: [path.join(dir, 'fake.cjs'), '--session-id', id], cwd: dir, env: { ...process.env, FAKE_LOG: log } }) }
}

test('started ahead it waits; small talk switches the effort first; its words come while written; the answer is the result', async () => {
  const f = fake()
  const p = f.make()
  expect(await p.up()).toBe(true)
  expect(p.usable).toBe(true)
  const drafts: string[] = []
  const a = await p.run('hi', { effort: 'low', draft: (t) => drafts.push(t) })
  expect(a).toMatchObject({ text: 'Two decisions.', cost: 0.04, ms: 1800, cached: 53000, written: 4000, fresh: 2 })
  // A tool call starts the words again: what shows is the text since the last one.
  expect(drafts).toEqual(['I look.', 'Two ', 'Two decisions.'])
  expect(f.lines()).toEqual([`args:--session-id S1 ${STREAM_FLAGS.join(' ')}`, 'initialize', 'apply_flag_settings:{"effortLevel":"low"}', 'user:hi'])
  expect(p.usable).toBe(false)
  await expect(p.run('again')).rejects.toThrow(/gone/)
})

test('without an effort the message goes at once; an error result is refused with its words', async () => {
  const f = fake()
  const p = f.make('S2')
  await expect(p.run('fail')).rejects.toThrow(/Not logged in/)
  expect(f.lines().slice(1)).toEqual(['initialize', 'user:fail'])
})

test('terminal provider failure carries the owned child close acknowledgement before recovery can observe it', async () => {
  const f = fake(), proc = f.make('failure-native-id')
  const failure = await proc.run('fail').then(() => null, (error) => error)
  expect(failure).toMatchObject({ terminal: true, provider: { engine: 'claude' }, exit: { event: 'close', nativeId: 'failure-native-id' } })
})

test('terminal result does not settle a source failure before the owned child close acknowledgement', async () => {
  const child = new EventEmitter() as EventEmitter & { stdout: PassThrough; stdin: PassThrough; kill: ReturnType<typeof vi.fn> }
  child.stdout = new PassThrough(); child.stdin = new PassThrough(); child.kill = vi.fn()
  const proc = new SideProc({ id: 'actual-launch-session-id', key: '', bin: 'claude', args: [], cwd: '/', env: {}, spawnFn: (() => child) as never })
  let settled = false
  const answer = proc.run('question').then(() => null, (error) => { settled = true; return error })
  child.stdout.write(JSON.stringify({ type: 'result', is_error: true, result: 'usage limit reached' }) + '\n')
  await new Promise<void>((resolve) => setImmediate(resolve))
  expect(settled).toBe(false)
  child.emit('close', 1, null)
  expect(await answer).toMatchObject({ terminal: true, exit: { event: 'close', nativeId: 'actual-launch-session-id', code: 1 } })
})

test('terminal success waits for a successful owned child close',async()=>{
 const child=new EventEmitter() as EventEmitter&{stdout:PassThrough;stdin:PassThrough;kill:ReturnType<typeof vi.fn>}
 child.stdout=new PassThrough();child.stdin=new PassThrough();child.kill=vi.fn()
 const proc=new SideProc({id:'bound-native-id',key:'',bin:'claude',args:['--session-id','bound-native-id','--no-session-persistence'],cwd:'/',env:{},launch:{attemptRef:'unique-attempt',generation:'captured-generation'},spawnFn:(()=>child)as never})
 let completed=false
 const promise=proc.run('question').then(a=>{completed=true;return a})
 child.stdout.write(JSON.stringify({type:'result',result:'Useful answer'})+'\n')
 await new Promise<void>(r=>setImmediate(r));expect(completed).toBe(false)
 child.emit('close',0,null)
 expect(await promise).toMatchObject({text:'Useful answer',exit:{event:'close',code:0,attemptRef:'unique-attempt',generation:'captured-generation',launchSessionId:'bound-native-id'}})
})

test('synthetic API failure cannot become a normal answer when the result text exists',async()=>{
 const child=new EventEmitter() as EventEmitter&{stdout:PassThrough;stdin:PassThrough;kill:ReturnType<typeof vi.fn>}
 child.stdout=new PassThrough();child.stdin=new PassThrough();child.kill=vi.fn()
 const proc=new SideProc({id:'native',key:'',bin:'claude',args:[],cwd:'/',env:{},spawnFn:(()=>child)as never})
 const promise=proc.run('question').catch(e=>e)
 child.stdout.write(JSON.stringify({type:'assistant',isApiErrorMessage:true,error:'authentication_error',message:{content:[{type:'text',text:'Sign in again'}]}})+'\n')
 child.stdout.write(JSON.stringify({type:'result',result:'Sign in again'})+'\n')
 child.emit('close',1,null)
 expect(await promise).toMatchObject({terminal:true,message:'Sign in again',provider:{engine:'claude',kind:'authentication_error'}})
})

test('matches Claude state evidence to its actual named tool call instead of user-shaped output',async()=>{
 const child=new EventEmitter()as EventEmitter&{stdout:PassThrough;stdin:PassThrough;kill:ReturnType<typeof vi.fn>}
 child.stdout=new PassThrough();child.stdin=new PassThrough();child.kill=vi.fn()
 const proc=new SideProc({id:'native',key:'',bin:'claude',args:[],cwd:'/',env:{},spawnFn:(()=>child)as never}),answer=proc.run('question'),now=Date.now()
 const payload=JSON.stringify({fresh:true,state:{v:1,observedAt:now,expiresAt:now+5000,main:{working:true}}}),out=(e:unknown)=>child.stdout.write(JSON.stringify(e)+'\n')
 out({type:'user',message:{content:[{type:'tool_result',tool_use_id:'unmatched',content:payload}]}})
 out({type:'assistant',message:{content:[{type:'tool_use',id:'actual-state-call',name:'mcp__weevils_state__read_state',input:{}}]}})
 out({type:'user',message:{content:[{type:'tool_result',tool_use_id:'actual-state-call',content:payload}]}})
 out({type:'result',result:'The task is still running.'});child.emit('close',0,null)
 expect((await answer).reads).toMatchObject([{eventId:'actual-state-call',observedAt:now,mainWorking:true}])
})
