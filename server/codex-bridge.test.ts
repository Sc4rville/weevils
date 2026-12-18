import { expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CodexBridge } from './codex-bridge.ts'
const fixture = (active = false) => {
  const queue: any[] = []
  const calls: string[] = []
  const rpc = vi.fn(async (method: string, p: any = {}) => {
    calls.push(method)
    if (method === 'thread/loaded/list') return { data: ['existing'], nextCursor: null }
    if (method === 'thread/read') return { thread: { status: { type: active ? 'active' : 'idle' } } }
    if (method === 'thread/queue/list') return { data: queue }
    if (method === 'thread/queue/add') { const q = { id: 'queued', ...p }; queue.push(q); return { queuedSubmission: q } }
    if (method === 'thread/queue/start') { queue.shift(); return {} }
    throw new Error('unexpected method')
  })
  const transport = async <T>(_socket: string, run: (rpc: any) => Promise<T>) => run(rpc)
  return { queue, calls, rpc, transport, idle: () => { active = false } }
}

it('inspects actual pending input without starting, deleting, resuming or refreshing work', async () => {
  const calls: string[] = [], input = [{ type: 'text', text: 'Exact input with original identity' }]
  const transport = async <T>(_s: string, run: (rpc: any) => Promise<T>) => run(async (method: string) => {
    calls.push(method)
    if (method === 'thread/read') return { thread: { id: 'existing', status: { type: 'idle' } } }
    if (method === 'thread/queue/list') return { data: [{ id: 'queued-owned', clientUserMessageId: 'weevils:original', input }] }
    throw new Error('Unexpected mutation')
  })
  const bridge = new CodexBridge('/fixture/socket', transport)
  expect(await bridge.pendingEvidence('existing')).toMatchObject({ threadId: 'existing', status: 'idle', entries: [{ queuedId: 'queued-owned', clientMessageId: 'weevils:original', inputRevision: expect.stringMatching(/^[a-f0-9]{64}$/) }] })
  expect(calls).toEqual(['thread/read', 'thread/queue/list', 'thread/read'])
  expect(bridge.queuedOf('existing')).toBeUndefined() // inspection does not refresh or reinterpret a UI projection
})
it('does not present a mismatched native thread or changing activity as verified empty pending input', async () => {
  let count = 0
  const transport = async <T>(_s: string, run: (rpc: any) => Promise<T>) => run(async (method: string) => method === 'thread/read'
    ? { thread: { id: 'existing', status: { type: count++ ? 'active' : 'idle' } } } : { data: [] })
  expect(await new CodexBridge('/fixture/socket', transport).pendingEvidence('existing')).toBeUndefined()
  expect(await new CodexBridge('/fixture/socket', transport).pendingEvidence('another-thread')).toBeUndefined()
  expect(await new CodexBridge('').pendingEvidence('existing')).toBeUndefined()
})
it('refuses malformed native queue entries rather than inspecting them as a verified empty queue', async () => {
  const transport = async <T>(_s: string, run: (rpc: any) => Promise<T>) => run(async (method: string) => method === 'thread/read'
    ? { thread: { id: 'existing', status: { type: 'idle' } } } : { data: [{ input: [] }] })
  await expect(new CodexBridge('/fixture/socket', transport).pendingEvidence('existing')).rejects.toThrow()
})

it('persists shared names for unloaded threads across restart and outages without starting or queuing work',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'codex-names-')),file=path.join(dir,'names.json')
 const calls:string[]=[];let name:string|null='Interface and navigation'
 const transport=async<T>(_socket:string,run:(rpc:any)=>Promise<T>)=>run(async(method:string,p:any)=>{
  calls.push(method)
  if(method==='thread/loaded/list')return{data:[]}
  if(method==='thread/read'){expect(p).toEqual({threadId:'stored-thread',includeTurns:false});return{thread:{name,preview:'Old French first prompt'}}}
  throw new Error('Unexpected model or queue operation')
 })
 try{
  const bridge=new CodexBridge('/test/socket',transport,()=>{},file,()=>['stored-thread'])
  await bridge.refresh()
  expect(bridge.nameOf('stored-thread')).toBe('Interface and navigation')
  expect(bridge.can('stored-thread')).toBe(false)
  const offline=new CodexBridge('/test/socket',async()=>{throw new Error('offline')},()=>{},file)
  expect(offline.nameOf('stored-thread')).toBe('Interface and navigation')
  await offline.refresh();expect(offline.nameOf('stored-thread')).toBe('Interface and navigation')
  const again=new CodexBridge('/test/socket',transport,()=>{},file,()=>['stored-thread'])
  await again.refresh();expect(again.nameOf('stored-thread')).toBe('Interface and navigation')
  name=null
  const cleared=new CodexBridge('/test/socket',transport,()=>{},file,()=>['stored-thread'])
  await cleared.refresh();expect(cleared.nameOf('stored-thread')).toBeUndefined()
  expect(new CodexBridge('',transport,()=>{},file).nameOf('stored-thread')).toBeUndefined()
  expect(calls.every(x=>['thread/loaded/list','thread/read'].includes(x))).toBe(true)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})
it('queues while active and starts the same durable entry only after idle', async () => {
  const f = fixture(true), bridge = new CodexBridge('/test/socket', f.transport)
  await bridge.refresh()
  expect(bridge.can('existing')).toBe(true)
  const recorded: string[] = []
  await bridge.send('existing', 'a user answer', key => recorded.push(key))
  expect(f.queue).toHaveLength(1)
  expect(bridge.queuedOf('existing')).toBe(1)
  // Which message waits, in the daemon's own words: the app shows it waiting, under the same id while it does.
  expect(bridge.waitingOf('existing')).toMatchObject([{ text: 'a user answer' }])
  expect(bridge.waitingOf('existing')![0].id).toMatch(/^weevils:/)
  expect(recorded).toEqual([bridge.waitingOf('existing')![0].clientId])
  expect(bridge.waitingOf('existing')![0].queuedId).toBe(f.queue[0].id)
  expect(f.calls).not.toContain('thread/queue/start')
  const input = f.rpc.mock.calls.find(c => c[0] === 'thread/queue/add')![1].input
  expect(input[0].text).toBe('a user answer')
  f.idle()
  // A fresh weevils instance recovers the queue from the existing daemon.
  const recovered=new CodexBridge('/test/socket', f.transport)
  await recovered.refresh()
  expect(recovered.queuedOf('existing')).toBe(0)
  expect(recovered.waitingOf('existing')).toEqual([])
  expect(f.queue).toHaveLength(0)
  expect(f.calls.filter(c => c === 'thread/queue/add')).toHaveLength(1)
  expect(f.calls.some(c => /resume|interrupt|steer|thread\/start/.test(c))).toBe(false)
})
it('never loads missing threads, and a disabled bridge never connects', async () => {
  const f = fixture(), bridge = new CodexBridge('/test/socket', f.transport)
  await expect(bridge.send('missing', 'hello')).rejects.toThrow()
  expect(f.calls).toEqual(['thread/loaded/list'])
  f.calls.length = 0
  await new CodexBridge('', f.transport).refresh()
  expect(f.calls).toEqual([])
})
it('keeps an acknowledged message queued if starting fails without resending', async () => {
  const f = fixture()
  const transport = async <T>(_s: string, run: (rpc: any) => Promise<T>) => run((m: string, p: any) => m === 'thread/queue/start' ? Promise.reject(new Error('offline')) : f.rpc(m, p))
  await new CodexBridge('/test/socket', transport).send('existing', 'hello')
  expect(f.queue).toHaveLength(1)
  expect(f.calls.filter(c => c === 'thread/queue/add')).toHaveLength(1)
})
it('uses the real Unix WebSocket transport and acknowledges a queued user message', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path')
  const { createServer } = await import('node:http')
  const { WebSocketServer } = await import('ws')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-bridge-'))
  const socket = path.join(dir, 'rpc.sock'), http = createServer(), server = new WebSocketServer({ server: http })
  const f = fixture()
  server.on('connection', ws => ws.on('message', async data => {
    const m = JSON.parse(data.toString())
    if (!m.id) return
    const result = m.method === 'initialize' ? {} : await f.rpc(m.method, m.params)
    ws.send(JSON.stringify({ id: m.id, result }))
  }))
  await new Promise<void>(resolve => http.listen(socket, resolve))
  try {
    const bridge = new CodexBridge(socket)
    await bridge.refresh()
    expect(bridge.can('existing')).toBe(true)
    await bridge.send('existing', 'Exact user wording')
    expect(f.calls.filter(m => m === 'thread/queue/add')).toHaveLength(1)
    expect(f.calls.filter(m => m === 'thread/queue/start')).toHaveLength(1)
  } finally {
    for (const client of server.clients) client.terminate()
    await new Promise<void>(resolve => server.close(() => http.close(() => resolve())))
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

it('keeps other loaded threads writable when one queued delivery cannot start yet', async () => {
 const f = fixture()
 const transport = async <T>(_s: string, run: (rpc: any) => Promise<T>) => run((m: string, p: any) => m === 'thread/read' ? Promise.reject(new Error('thread changed')) : f.rpc(m, p))
 const bridge = new CodexBridge('/test/socket', transport)
 await bridge.refresh()
 expect(bridge.can('existing')).toBe(true)
})

it('changes only future settings on an existing active thread and verifies readback', async()=>{
 const calls:string[]=[]
 let selected={model:'real-model',reasoningEffort:'low'}
 const rpc=async(method:string,p:any)=>{
  calls.push(method)
  if(method==='thread/loaded/list')return{data:['existing']}
  if(method==='model/list')return{data:[{model:'real-model',displayName:'Real model',supportedReasoningEfforts:[{reasoningEffort:'low'},{reasoningEffort:'high'}]}]}
  if(method==='thread/settings/update'){expect(p).toEqual({threadId:'existing',model:'real-model',effort:'high'});selected={model:p.model,reasoningEffort:p.effort};return{}}
  if(method==='thread/read')return{thread:{...selected,status:{type:'active'}}}
  throw new Error('Unexpected operation')
 }
 const bridge=new CodexBridge('/test/socket',async(_s,run)=>run(rpc))
 const result=await bridge.modelControls('existing',{model:'real-model',effort:'high'})
 expect(result.selected).toEqual({model:'real-model',effort:'high'})
 expect(result.active).toBe(true)
 expect(result.appliesTo).toBe('next-turn')
 expect(calls).toEqual(['thread/loaded/list','model/list','thread/settings/update','thread/read'])
 await expect(bridge.modelControls('existing',{model:'invented',effort:'high'})).rejects.toThrow()
 expect(calls.filter(m=>m==='thread/settings/update')).toHaveLength(1)
})
it('does not claim success when daemon readback disagrees',async()=>{
 const rpc=async(method:string)=>method==='thread/loaded/list'?{data:['existing']}:method==='model/list'?{data:[{model:'real',displayName:'Real',supportedReasoningEfforts:[{reasoningEffort:'high'}]}]}:method==='thread/read'?{thread:{model:'real',reasoningEffort:'low'}}:{}
 const bridge=new CodexBridge('/test/socket',async(_s,run)=>run(rpc))
 await expect(bridge.modelControls('existing',{model:'real',effort:'high'})).rejects.toThrow()
})

it('reads an explicit shared thread name independently of model state and never guesses it from prompt text',async()=>{
 let name:string|null='Think'
 const rpc=async(method:string)=>{
  if(method==='thread/loaded/list')return{data:['existing']}
  if(method==='thread/read')return{thread:{name,status:{type:'active'}}}
  if(method==='thread/queue/list')return{data:[]}
  throw new Error(method)
 }
 const bridge=new CodexBridge('/test/socket',async(_socket,run)=>run(rpc))
 await bridge.refresh()
 expect(bridge.nameOf('existing')).toBe('Think')
 expect(bridge.nameOf('unknown')).toBeUndefined()
 name='Think renamed';await bridge.refresh();expect(bridge.nameOf('existing')).toBe('Think renamed')
 name=null;await bridge.refresh();expect(bridge.nameOf('existing')).toBeUndefined()
})

it('checks an existing daemon owner on demand without sending, starting or draining anything',async()=>{
 const f=fixture(true),bridge=new CodexBridge('/test/socket',f.transport)
 expect(bridge.can('existing')).toBe(false)
 expect(await bridge.reachable('existing')).toBe(true)
 expect(bridge.can('existing')).toBe(true)
 expect(await bridge.reachable('missing')).toBe(false)
 expect(f.calls).toEqual(['thread/loaded/list','thread/loaded/list'])
})

it('interrupts only the live turn, waits for idle and starts the correction ahead of queued work', async () => {
  const calls: string[] = []
  let reads = 0
  const rpc = vi.fn(async (method: string, params: any) => {
    calls.push(method)
    if (method === 'thread/loaded/list') return { data: ['existing'] }
    if (method === 'thread/read') return { thread: { status: { type: ++reads >= 3 ? 'idle' : 'active' }, turns: [{ id: 'current', status: 'inProgress' }] } }
    if (method === 'turn/interrupt') {
      expect(params).toEqual({ threadId: 'existing', turnId: 'current' })
      return {}
    }
    if (method === 'turn/start') {
      expect(params.input[0].text).toBe('Correct this now')
      return { turn: { id: 'next' } }
    }
    throw Error('unexpected queue operation')
  })
  const b = new CodexBridge('/test/socket', async (_, run) => run(rpc))
  await b.interrupt('existing', 'Correct this now')
  expect(calls).toEqual(['thread/loaded/list','thread/read','turn/interrupt','thread/read','thread/read','turn/start'])
})

it('does not queue a correction or guess a turn when an active thread has no turn ID', async () => {
  const f = fixture(true)
  await expect(new CodexBridge('/test/socket', f.transport).interrupt('existing','Stop')).rejects.toThrow()
  expect(f.calls).toEqual(['thread/loaded/list', 'thread/read'])
})

it('reads all native queue pages without losing late corrections and starts only the first owned entry',async()=>{
 let active=true
 const entries=Array.from({length:251},(_,n)=>({id:`q${n}`,clientUserMessageId:`weevils:${n}`,input:[{type:'text',text:n===250?'Correction: retain the original author':`message ${n}`}]}))
 const calls:{method:string;p:any}[]=[]
 const transport=async<T>(_socket:string,run:(rpc:any)=>Promise<T>)=>run(async(method:string,p:any)=>{
  calls.push({method,p})
  if(method==='thread/loaded/list')return{data:['boss']}
  if(method==='thread/read')return{thread:{status:{type:active?'active':'idle'}}}
  if(method==='thread/queue/list'){
   const start=Number(p.cursor??0);expect(p.limit).toBe(100)
   return{data:entries.slice(start,start+100),nextCursor:start+100<entries.length?String(start+100):null}
  }
  if(method==='thread/queue/start'){expect(p.queuedSubmissionId).toBe('q0');entries.shift();return{}}
  throw new Error('Unexpected transport mutation')
 })
 const bridge=new CodexBridge('/test/socket',transport)
 await bridge.refresh()
 expect(bridge.queuedOf('boss')).toBe(251)
 expect(bridge.waitingOf('boss')?.at(-1)?.text).toBe('Correction: retain the original author')
 expect(calls.filter(c=>c.method==='thread/queue/start')).toHaveLength(0)
 active=false;await bridge.refresh()
 expect(bridge.queuedOf('boss')).toBe(250)
 expect(calls.filter(c=>c.method==='thread/queue/start')).toHaveLength(1)
 expect(bridge.waitingOf('boss')?.[0]?.id).toBe('weevils:1')
 expect(calls.some(c=>/turn\/|thread\/(start|resume)|queue\/add/.test(c.method))).toBe(false)
})

it('never drains or publishes an incomplete queue after a repeated pagination cursor',async()=>{
 const methods:string[]=[]
 const transport=async<T>(_socket:string,run:(rpc:any)=>Promise<T>)=>run(async(method:string)=>{
  methods.push(method)
  if(method==='thread/loaded/list')return{data:['boss']}
  if(method==='thread/read')return{thread:{status:{type:'idle'}}}
  if(method==='thread/queue/list')return{data:[{id:'q',clientUserMessageId:'weevils:one',input:[{type:'text',text:'one'}]}],nextCursor:'repeated'}
  throw new Error('Must not dispatch')
 })
 const bridge=new CodexBridge('/test/socket',transport)
 await bridge.refresh()
 expect(bridge.queuedOf('boss')).toBeUndefined()
 expect(methods.filter(m=>m==='thread/queue/list')).toHaveLength(2)
 expect(methods).not.toContain('thread/queue/start')
})

it('uses the actual app-server workspace account and holds unknown native launch identity without mutating auth',async()=>{
 let workspace:string|null='actual-workspace',permit=false
 const methods:string[]=[],starts:any[]=[]
 const guard={required:()=>true,beforeStart:vi.fn(async(input:any)=>{starts.push(input);return permit&&!!input.accountKey})}
 const transport=async<T>(_socket:string,run:(rpc:any)=>Promise<T>)=>run(async(method:string)=>{
  methods.push(method)
  if(method==='thread/loaded/list')return{data:['boss']}
  if(method==='thread/read')return{thread:{status:{type:'idle'}}}
  if(method==='thread/queue/list')return{data:[{id:'durable-entry',clientUserMessageId:'weevils:owned',input:[{type:'text',text:'Exact original'}]}]}
  if(method==='account/read')return{userId:'different-user',account:{email:'private@example.invalid'},workspaceRouting:workspace?{chatgptAccountId:workspace}:null}
  if(method==='thread/queue/start')return{}
  throw new Error('Unapproved provider action')
 })
 const bridge=new CodexBridge('/test/socket',transport,()=>{},'',()=>[],guard)
 const hash=(await import('node:crypto')).createHash('sha256').update('actual-workspace').digest('hex').slice(0,6)
 expect(await bridge.nativeAccountKey()).toBe(hash)
 await bridge.refresh();expect(starts[0]).toMatchObject({accountKey:hash,messageId:'weevils:owned',queuedId:'durable-entry'})
 expect(methods).not.toContain('thread/queue/start')
 permit=true;workspace=null;await bridge.refresh();expect(methods).not.toContain('thread/queue/start')
 workspace='actual-workspace';await bridge.refresh();expect(methods.filter(m=>m==='thread/queue/start')).toHaveLength(1)
 expect(methods.some(m=>/login|turn\/|thread\/(start|resume)|settings/.test(m))).toBe(false)
})
it.each(['cancel','consent','off','pin','configuration','unchanged'])('rechecks %s synchronously after the last account read before native start',async(change)=>{
 let reads=0,authorized=true,queued=true,release!:()=>void,paused!:()=>void
 const waiting=new Promise<void>(resolve=>{paused=resolve}),resume=new Promise<void>(resolve=>{release=resolve}),methods:string[]=[]
 const guard={required:()=>true,beforeStart:vi.fn(async()=>true),finalCheck:vi.fn(()=>authorized)}
 const transport=async<T>(_socket:string,run:(rpc:any)=>Promise<T>)=>run(async(method:string,params:any)=>{
  methods.push(method)
  if(method==='thread/loaded/list')return{data:['boss']}
  if(method==='thread/read')return{thread:{status:{type:'idle'}}}
  if(method==='thread/queue/list')return{data:queued?[{id:'exact-entry',clientUserMessageId:'weevils:owned',input:[{type:'text',text:'Exact input'}]}]:[]}
  if(method==='account/read'){if(++reads===2){paused();await resume}return{workspaceRouting:{chatgptAccountId:'same-account'}}}
  if(method==='thread/queue/start'){expect(params.queuedSubmissionId).toBe('exact-entry');queued=false;return{turn:{id:'actual-turn'}}}
  throw new Error('Unapproved provider action')
 })
 const bridge=new CodexBridge('/test/socket',transport,()=>{},'',()=>[],guard),pending=bridge.refresh()
 await waiting;authorized=change==='unchanged';release();await pending
 expect(guard.beforeStart).toHaveBeenCalledTimes(1);expect(guard.finalCheck).toHaveBeenCalledTimes(1)
 expect(methods.filter(m=>m==='thread/queue/start')).toHaveLength(change==='unchanged'?1:0)
 expect(methods).not.toContain('thread/queue/add')
 if(change==='unchanged'){await bridge.refresh();expect(methods.filter(m=>m==='thread/queue/start')).toHaveLength(1)}
})
it('removes only an exactly owned cancelled queue entry with readback, letting a later request proceed',async()=>{
 let queue=[{id:'cancelled',clientUserMessageId:'weevils:old',input:[{type:'text',text:'Exact cancelled input'}]},{id:'new',clientUserMessageId:'weevils:new',input:[{type:'text',text:'New user request'}]}]
 const removed:string[]=[],started:string[]=[]
 const guard={required:()=>true,cancelled:(input:any)=>input.messageId==='weevils:old'&&input.text==='Exact cancelled input',beforeStart:async()=>true,finalCheck:()=>true}
 const transport=async<T>(_socket:string,run:(rpc:any)=>Promise<T>)=>run(async(method:string,params:any)=>{
  if(method==='thread/loaded/list')return{data:['boss']}
  if(method==='thread/read')return{thread:{status:{type:'idle'}}}
  if(method==='thread/queue/list')return{data:queue}
  if(method==='thread/queue/delete'){removed.push(params.queuedSubmissionId);queue=queue.filter(q=>q.id!==params.queuedSubmissionId);return{deleted:true}}
  if(method==='account/read')return{workspaceRouting:{chatgptAccountId:'account'}}
  if(method==='thread/queue/start'){started.push(params.queuedSubmissionId);queue=queue.filter(q=>q.id!==params.queuedSubmissionId);return{turn:{id:'next-turn'}}}
  throw new Error('Unapproved provider action')
 })
 const bridge=new CodexBridge('/test/socket',transport,()=>{},'',()=>[],guard)
 await bridge.refresh();await bridge.refresh()
 expect(removed).toEqual(['cancelled']);expect(started).toEqual(['new']);expect(bridge.queuedOf('boss')).toBe(0)
})
it.each([undefined,'foreign:cancelled'])('never offers a missing or foreign queue key for cancellation: %s',async(clientUserMessageId)=>{
 const cancelled=vi.fn(()=>{throw new Error('Foreign entry must stay untouched')}),methods:string[]=[]
 const transport=async<T>(_socket:string,run:(rpc:any)=>Promise<T>)=>run(async(method:string)=>{
  methods.push(method)
  if(method==='thread/loaded/list')return{data:['boss']}
  if(method==='thread/read')return{thread:{status:{type:'idle'}}}
  if(method==='thread/queue/list')return{data:[{id:'foreign',clientUserMessageId,input:[{type:'text',text:'Exact cancelled input'}]}]}
  throw new Error('Unapproved provider action')
 })
 const bridge=new CodexBridge('/test/socket',transport,()=>{},'',()=>[],{required:()=>true,cancelled,beforeStart:async()=>false})
 await bridge.refresh();expect(cancelled).not.toHaveBeenCalled();expect(methods).not.toContain('thread/queue/delete');expect(methods).not.toContain('thread/queue/start')
})
