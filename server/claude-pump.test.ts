// server/claude-pump.mjs against a fake `claude -p --input-format stream-json`: handshake, message, question, interrupt.
import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, test } from 'vitest'

const FAKE = `
let buf=''
const out=o=>process.stdout.write(JSON.stringify(o)+'\\n')
process.stdin.on('data',d=>{buf+=d;let i;while((i=buf.indexOf('\\n'))>=0){const m=JSON.parse(buf.slice(0,i));buf=buf.slice(i+1)
  if(m.type==='control_request'&&m.request.subtype==='initialize')out({type:'control_response',response:{subtype:'success',request_id:m.request_id}})
  else if(m.type==='control_request'&&m.request.subtype==='interrupt')out({type:'result',subtype:'error_during_execution',is_error:true})
  else if(m.type==='user'){out({type:'system',subtype:'init'})
    if(m.message.content==='bash')out({type:'control_request',request_id:'r2',request:{subtype:'can_use_tool',tool_name:'Bash',input:{command:'find . -name x'}}})
    else if(m.message.content==='ask')out({type:'control_request',request_id:'r1',request:{subtype:'can_use_tool',tool_name:'AskUserQuestion',input:{questions:[{question:'Which?',options:[{label:'A'},{label:'B'}]}]}}})
    else if(m.message.content!=='hang'){out({type:'assistant',message:{content:[{type:'text',text:'echo '+m.message.content}]}});out({type:'result',subtype:'success'})}}
  else if(m.type==='control_response'){out({type:'assistant',message:{content:[{type:'text',text:'answer '+JSON.stringify(m.response.response.updatedInput.answers??m.response.response.behavior)}]}});out({type:'result',subtype:'success'})}
}})
process.stdin.on('end',()=>process.exit(0))`

let child: ChildProcess | undefined
afterEach(() => child?.kill('SIGKILL'))

const call = (sock: string, req: object) => new Promise<any>((resolve, reject) => {
  const c = net.createConnection(sock); let out = ''
  c.on('connect', () => c.write(JSON.stringify(req) + '\n')); c.on('data', (d) => { out += d }); c.on('end', () => resolve(JSON.parse(out))); c.on('error', reject)
})
const until = async (f: () => boolean) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 30)); expect(f()).toBe(true) }
test.each(['account','warning','wrong-session','model'])('one-shot captures %s rate evidence only between its exact input and failed result',async(kind)=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pump-quota-')),first=path.join(dir,'first'),fake=path.join(dir,'fake.mjs')
 const frame={type:'rate_limit_event',session_id:kind==='wrong-session'?'another':'owned',uuid:'rate-id',rate_limit_info:{status:kind==='warning'?'allowed_warning':'rejected',rateLimitType:kind==='model'?'seven_day_opus':'five_hour'}}
 fs.writeFileSync(first,'Exact owned input')
 fs.writeFileSync(fake,`let buf='';const out=o=>process.stdout.write(JSON.stringify(o)+'\\n');process.stdin.on('data',d=>{buf+=d;let i;while((i=buf.indexOf('\\n'))>=0){const m=JSON.parse(buf.slice(0,i));buf=buf.slice(i+1);if(m.type==='control_request')out({type:'control_response',response:{subtype:'success',request_id:m.request_id}});if(m.type==='user'){out(${JSON.stringify(frame)});out({type:'result',session_id:'owned',uuid:'result-id',is_error:true,subtype:'error_during_execution',errors:['Usage limit reached']})}}});process.stdin.on('end',()=>process.exit(0))`)
 child=spawn(process.execPath,[path.join(import.meta.dirname,'claude-pump.mjs'),dir,'owned',first,'--',process.execPath,fake,'--session-id','owned'],{stdio:['ignore','pipe','inherit'],env:{...process.env,WEEVILS_PUMP_ONESHOT:'1'}})
 const state=()=>{try{return JSON.parse(fs.readFileSync(path.join(dir,'owned.json'),'utf8'))}catch{return{}}}
 await until(()=>!!state().closed)
 expect(state().result.failed).toBe(true)
 if(['account','model'].includes(kind))expect(state().result.quotaEvent).toMatchObject({id:'rate-id',sessionId:'owned',resultId:'result-id',rateLimitType:frame.rate_limit_info.rateLimitType})
 else expect(state().result.quotaEvent).toBeUndefined()
 fs.rmSync(dir,{recursive:true,force:true})
})

test('the pump drives a stream-json Claude: ready, message, question and answer, interrupt', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pump-'))
  fs.writeFileSync(path.join(dir, 'fake.mjs'), FAKE)
  fs.writeFileSync(path.join(dir, 'first'), 'hello')
  child = spawn(process.execPath, [path.join(import.meta.dirname, 'claude-pump.mjs'), dir, 'wv-t', path.join(dir, 'first'), '--', process.execPath, path.join(dir, 'fake.mjs'), '--session-id', 'S1'], { stdio: ['ignore', 'pipe', 'inherit'] })
  let screen = ''
  child.stdout!.on('data', (d) => { screen += d })
  const state = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'wv-t.json'), 'utf8')) } catch { return {} } }
  await until(() => state().ready && screen.includes('echo hello') && !state().working)
  expect(state().sessionId).toBe('S1')
  expect(fs.existsSync(path.join(dir, 'first'))).toBe(false)

  const sock = path.join(dir, 'wv-t.sock')
  expect((await call(sock, { op: 'send', text: 'ask' })).ok).toBe(true)
  await until(() => !!state().question)
  const q = state().question
  expect(q.question).toBe('Which?')
  expect((await call(sock, { op: 'answer', choice: 'q:stale:0:0' })).ok).toBe(false) // a stale tap is refused
  expect((await call(sock, { op: 'answer', choice: q.options[1].id })).ok).toBe(true)
  await until(() => screen.includes('answer {"Which?":"B"}') && !state().working && !state().question)

  await call(sock, { op: 'send', text: 'hang' })
  await until(() => state().working)
  await call(sock, { op: 'interrupt' })
  await until(() => !state().working)
})

test('self-healing: files removed under a running pump come back, and it answers again on its socket', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pump-'))
  fs.writeFileSync(path.join(dir, 'fake.mjs'), FAKE)
  child = spawn(process.execPath, [path.join(import.meta.dirname, 'claude-pump.mjs'), dir, 'wv-h', '-', '--', process.execPath, path.join(dir, 'fake.mjs'), '--session-id', 'S2'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, WEEVILS_PUMP_HEAL_MS: '100' } })
  let screen = ''
  child.stdout!.on('data', (d) => { screen += d })
  const sock = path.join(dir, 'wv-h.sock')
  const json = path.join(dir, 'wv-h.json')
  await until(() => fs.existsSync(sock) && fs.existsSync(json))
  await until(() => { try { return JSON.parse(fs.readFileSync(json, 'utf8')).ready } catch { return false } })
  fs.unlinkSync(sock); fs.unlinkSync(json)
  await expect(call(sock, { op: 'state' })).rejects.toThrow(/ENOENT/)
  await until(() => fs.existsSync(sock) && fs.existsSync(json))
  await until(() => screen.includes('socket restored')) // the pipe and filesystem are independent event channels
  expect((await call(sock, { op: 'send', text: 'again' })).ok).toBe(true)
  await until(() => screen.includes('echo again'))
  fs.rmSync(dir, { recursive: true, force: true })
})

test('one-shot (weevboss turn started ahead): ready before any message, one message, one reply, then it exits', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pump-'))
  fs.writeFileSync(path.join(dir, 'fake.mjs'), FAKE)
  child = spawn(process.execPath, [path.join(import.meta.dirname, 'claude-pump.mjs'), dir, 'T1', '-', '--', process.execPath, path.join(dir, 'fake.mjs'), '--session-id', 'T1'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, WEEVILS_PUMP_ONESHOT: '1' } })
  let screen = ''
  child.stdout!.on('data', (d) => { screen += d })
  const state = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'T1.json'), 'utf8')) } catch { return {} } }
  await until(() => state().ready && !state().working)
  const exited = new Promise<number | null>((r) => child!.on('exit', (code) => r(code)))
  const sock = path.join(dir, 'T1.sock')
  expect((await call(sock, { op: 'send', text: 'yo' })).ok).toBe(true)
  expect(await exited).toBe(0)
  expect(screen).toContain('echo yo')
  expect(state().exited).toMatchObject({ code: 0 })
  expect(state().closed).toMatchObject({event:'close',code:0})
  expect(state().result?.success).toBe(false) // Missing explicit provider success cannot prove a completed answer.
  fs.rmSync(dir, { recursive: true, force: true })
})

test('started without permission prompts: a tool Claude asks about anyway is allowed by the pump, its own questions still reach the person', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pump-'))
  fs.writeFileSync(path.join(dir, 'fake.mjs'), FAKE)
  child = spawn(process.execPath, [path.join(import.meta.dirname, 'claude-pump.mjs'), dir, 'wv-a', '-', '--', process.execPath, path.join(dir, 'fake.mjs'), '--dangerously-skip-permissions', '--session-id', 'S3'], { stdio: ['ignore', 'pipe', 'inherit'] })
  let screen = ''
  child.stdout!.on('data', (d) => { screen += d })
  const state = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'wv-a.json'), 'utf8')) } catch { return {} } }
  await until(() => !!state().ready)
  const sock = path.join(dir, 'wv-a.sock')
  await call(sock, { op: 'send', text: 'bash' })
  await until(() => screen.includes('answer "allow"') && !state().working)
  expect(state().question).toBeNull()
  expect(screen).toContain('Bash allowed')
  await call(sock, { op: 'send', text: 'ask' })
  await until(() => state().question?.question === 'Which?')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('asking (no skip flag): a tool request is the person\'s question', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pump-'))
  fs.writeFileSync(path.join(dir, 'fake.mjs'), FAKE)
  child = spawn(process.execPath, [path.join(import.meta.dirname, 'claude-pump.mjs'), dir, 'wv-q', '-', '--', process.execPath, path.join(dir, 'fake.mjs'), '--permission-mode', 'default', '--session-id', 'S4'], { stdio: ['ignore', 'pipe', 'inherit'] })
  const state = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'wv-q.json'), 'utf8')) } catch { return {} } }
  await until(() => !!state().ready)
  await call(path.join(dir, 'wv-q.sock'), { op: 'send', text: 'bash' })
  await until(() => state().question?.name === 'permission')
  expect(state().question.detail).toBe('find . -name x')
  fs.rmSync(dir, { recursive: true, force: true })
})

// A fake that logs what it reads, acknowledges an effort switch late, and writes its answer in pieces.
const STREAMING = `
const fs=require('fs');let buf='';const log=process.env.FAKE_LOG
const out=o=>process.stdout.write(JSON.stringify(o)+'\\n')
const later=(ms,f)=>setTimeout(f,ms)
process.stdin.on('data',d=>{buf+=d;let i;while((i=buf.indexOf('\\n'))>=0){const m=JSON.parse(buf.slice(0,i));buf=buf.slice(i+1)
  fs.appendFileSync(log,(m.type==='user'?'user:'+m.message.content:m.request.subtype+(m.request.settings?':'+JSON.stringify(m.request.settings):''))+'\\n')
  if(m.type==='control_request'&&m.request.subtype==='initialize')out({type:'control_response',response:{subtype:'success',request_id:m.request_id}})
  else if(m.type==='control_request')later(150,()=>out({type:'control_response',response:{subtype:'success',request_id:m.request_id}}))
  else if(m.type==='user'){out({type:'stream_event',event:{type:'content_block_start',content_block:{type:'text'}}})
    later(50,()=>out({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:'Hel'}}}))
    later(400,()=>out({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:'lo'}}}))
    later(800,()=>{out({type:'assistant',message:{content:[{type:'text',text:'Hello'}]}});out({type:'result',subtype:'success'})})}
}})
process.stdin.on('end',()=>process.exit(0))`

test('small talk in a turn started ahead: the effort switches before the message, and its words are handed over while written', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pump-'))
  fs.writeFileSync(path.join(dir, 'fake.cjs'), STREAMING)
  const log = path.join(dir, 'log')
  child = spawn(process.execPath, [path.join(import.meta.dirname, 'claude-pump.mjs'), dir, 'T2', '-', '--', process.execPath, path.join(dir, 'fake.cjs'), '--session-id', 'T2', '--include-partial-messages'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, WEEVILS_PUMP_ONESHOT: '1', FAKE_LOG: log } })
  const state = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'T2.json'), 'utf8')) } catch { return {} } }
  await until(() => state().ready && !state().working)
  const exited = new Promise<number | null>((r) => child!.on('exit', (code) => r(code)))
  expect((await call(path.join(dir, 'T2.sock'), { op: 'send', text: 'hi', effort: 'low' })).ok).toBe(true)
  await until(() => state().draft === 'Hel')
  await until(() => state().draft === 'Hello')
  expect(await exited).toBe(0)
  expect(state().draft).toBeUndefined()
  expect(fs.readFileSync(log, 'utf8').trim().split('\n')).toEqual(['initialize', 'apply_flag_settings:{"effortLevel":"low"}', 'user:hi'])
  fs.rmSync(dir, { recursive: true, force: true })
})
