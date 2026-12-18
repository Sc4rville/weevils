import type { AvailableModel, ModelControls, ModelSelection } from '../shared/model-controls.ts'
import MC from './i18n/model-controls.ts'
import { deliveryContext } from './outbox.ts'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import WebSocket from 'ws'
import { tr } from './i18n.ts'
import M from './i18n/codex-bridge.ts'

type Rpc = (method: string, params?: object) => Promise<any>
type Connect = <T>(socket: string, run: (rpc: Rpc) => Promise<T>) => Promise<T>
/** Connect only to the explicitly configured, already running daemon. Never spawn or resume. */
const connect: Connect = async (socket, run) => {
  const stat = fs.statSync(socket)
  if (!stat.isSocket() || stat.uid !== process.getuid?.()) throw new Error(tr(M).unavailable)
  const ws = new WebSocket(`ws+unix://${socket}:/`)
  let seq = 0
  const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>()
  const fail = () => { for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error(tr(M).uncertain)) }; pending.clear() }
  ws.on('error', fail); ws.on('close', fail)
  ws.on('message', data => {
    let m: any
    try { m = JSON.parse(data.toString()) } catch { return }
    const p = pending.get(m.id)
    if (!p) return // Never answer approvals or tool requests owned by another client.
    pending.delete(m.id); clearTimeout(p.timer)
    if (m.error) p.reject(new Error(tr(M).unavailable))
    else p.resolve(m.result)
  })
  const rpc: Rpc = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(tr(M).uncertain)) }, 5000)
    pending.set(id, { resolve, reject, timer })
    ws.send(JSON.stringify({ id, method, params }), err => { if (err) { clearTimeout(timer); pending.delete(id); reject(new Error(tr(M).unavailable)) } })
  })
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(tr(M).unavailable)), 3000)
      ws.once('open', () => { clearTimeout(timer); resolve() })
      ws.once('error', () => { clearTimeout(timer); reject(new Error(tr(M).unavailable)) })
    })
    await rpc('initialize', { clientInfo: { name: 'weevils', version: '0.1.0' }, capabilities: { experimentalApi: true } })
    ws.send(JSON.stringify({ method: 'initialized' }))
    return await run(rpc)
  } finally { fail(); ws.terminate() }
}

export interface NativeQueueGuard {
  required(threadId: string, messageId: string): boolean
  canInspect?(threadId:string,messageId:string):boolean
  cancelled?(input:{threadId:string;messageId:string;queuedId:string;text:string}):boolean
  queued?(input:{threadId:string;messageId:string;queuedId:string;text:string}):void
  beforeStart(input: {threadId:string;messageId:string;queuedId:string;accountKey:string|null;text:string}): Promise<boolean>
  finalCheck?(input:{threadId:string;messageId:string;queuedId:string;accountKey:string|null;text:string}):boolean
  started?(input:{threadId:string;messageId:string;turnId?:string}):void
  sessionStarted?(thread: string, text: string, delivery: string, turn: string): void
}
export interface NativePendingEvidence {
  threadId: string
  observedAt: number
  status: 'active' | 'idle' | 'other'
  entries: { queuedId: string; clientMessageId?: string; inputRevision: string }[]
}
const nativeAccount = (response: any): string | null => {
  const id=response?.workspaceRouting?.chatgptAccountId
  return typeof id==='string'&&id ? crypto.createHash('sha256').update(id).digest('hex').slice(0,6) : null
}
export class CodexBridge {
  private loaded = new Set<string>()
  private stopping = new Set<string>()
  private activity = new Map<string, { type: 'active' | 'idle'; waiting: boolean; at: number }>()
  private queued = new Map<string,{count:number;at:number;items?:{id:string;text:string;at:number;clientId?:string;queuedId?:string}[]}>()
  /** When each entry of a native queue was first seen there (the daemon gives no time for them). */
  private queuedSince = new Map<string,number>()
  queuedOf(id:string) {
    const q=this.queued.get(id)
    return this.can(id) && q && Date.now()-q.at<20_000 ? q.count : undefined
  }
  /** The messages waiting in the daemon's own queue for this thread, in order, as last read (within 20 s). */
  waitingOf(id:string) {
    const q=this.queued.get(id)
    return this.can(id) && q && Date.now()-q.at<20_000 ? q.items ?? [] : undefined
  }
  /** Read-only supported bridge inspection. Unlike refresh(), this NEVER drains/starts/deletes queued work.
   * Intended for transition assessment: transcript/screen projections are not proof of native pending input. */
  async pendingEvidence(id: string): Promise<NativePendingEvidence | undefined> {
    if (!this.socket) return
    return this.transport(this.socket, async rpc => {
      const read = async () => (await rpc('thread/read', { threadId: id, includeTurns: false })).thread
      const before = await read(), entries = await this.queueEntries(rpc, id, true), after = await read()
      if (before?.id !== id || after?.id !== id || JSON.stringify(before.status) !== JSON.stringify(after.status)) return
      return { threadId: id, observedAt: Date.now(), status: after.status?.type === 'active' ? 'active' : after.status?.type === 'idle' ? 'idle' : 'other',
        entries: entries.map(entry => ({ queuedId: entry.id,
          ...(typeof entry.clientUserMessageId === 'string' ? { clientMessageId: entry.clientUserMessageId } : {}),
          inputRevision: crypto.createHash('sha256').update(JSON.stringify(entry.input ?? [])).digest('hex') })) }
    })
  }
  private items(id:string,data:any[]|undefined,from=0) {
    const now=Date.now(),seen=new Set<string>()
    const items=(data??[]).slice(from).flatMap((e:any)=>{
      const text=Array.isArray(e?.input) ? e.input.filter((p:any)=>p?.type==='text'&&typeof p.text==='string').map((p:any)=>p.text).join('\n') : ''
      const qid=String(e?.clientUserMessageId??e?.id??'')
      if (!text.trim()||!qid) return []
      const key=`${id}\n${qid}`
      seen.add(key)
      if (!this.queuedSince.has(key)) this.queuedSince.set(key,now)
      return [{id:qid,text,at:this.queuedSince.get(key)!,
        ...(typeof e.clientUserMessageId==='string'?{clientId:e.clientUserMessageId}:{}),
        ...(typeof e.id==='string'?{queuedId:e.id}:{})}]
    })
    for (const key of this.queuedSince.keys()) if (key.startsWith(`${id}\n`)&&!seen.has(key)) this.queuedSince.delete(key)
    return items
  }
  private names = new Map<string,string>()
  private nameReads = new Map<string,number>()
  private nameFile: string
  private guard?: NativeQueueGuard
  private knownThreads: () => string[]
  /** Explicit shared daemon metadata outranks generated topic titles. Retain last confirmed name offline. */
  nameOf(id:string) { return this.names.get(id) }
  private settings = new Map<string, { model?: string; effort?: string; at: number }>()
  settingsOf(id: string) {
    const s = this.settings.get(id)
    return this.can(id) && s && Date.now()-s.at < 20_000 ? { model: s.model, effort: s.effort } : undefined
  }
  private remember(id: string, thread: any) {
    this.rememberName(id, thread)
    this.settings.set(id, {model: typeof thread?.model === 'string' ? thread.model : undefined, effort: typeof thread?.reasoningEffort === 'string' ? thread.reasoningEffort : undefined, at: Date.now()})
  }
  private rememberName(id: string, thread: any) {
    if (!thread || !('name' in thread) || (thread.name !== null && typeof thread.name !== 'string')) return
    const name = thread.name?.trim() || undefined
    if (this.names.get(id) === name) return
    if (name) this.names.set(id, name); else this.names.delete(id)
    if (this.nameFile) {
      fs.mkdirSync(path.dirname(this.nameFile), {recursive:true,mode:0o700})
      const tmp = this.nameFile + '.tmp'
      fs.writeFileSync(tmp, JSON.stringify([...this.names]), {mode:0o600})
      const fd=fs.openSync(tmp,'r');try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
      fs.renameSync(tmp,this.nameFile)
    }
  }
  private checked = 0
  private busy = false
  private socket: string
  private transport: Connect
  private changed: () => void
  constructor(socket = '', transport: Connect = connect, changed = () => {}, nameFile = '', knownThreads: () => string[] = () => [], guard?: NativeQueueGuard) {
    this.guard = guard
    this.socket = socket; this.transport = transport; this.changed = changed; this.nameFile = nameFile; this.knownThreads = knownThreads
    if (nameFile) try {
      const saved = JSON.parse(fs.readFileSync(nameFile,'utf8'))
      if (Array.isArray(saved)) for (const entry of saved) if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string' && entry[1].trim()) this.names.set(entry[0],entry[1].trim())
    } catch { /* The daemon remains authoritative; a missing cache cannot create a name. */ }
  }
  can(id: string) { return !!this.socket && Date.now() - this.checked < 20_000 && this.loaded.has(id) }
  /** Read current capability at dispatch time; a stale poll must not reject a connected owner. */
  async reachable(id:string):Promise<boolean>{
    if(!this.socket)return false
    try{return await this.transport(this.socket,async rpc=>{this.loaded=await this.ids(rpc);this.checked=Date.now();this.changed();return this.loaded.has(id)})}catch{return false}
  }
  activityOf(id: string) {
    const state = this.activity.get(id)
    return this.can(id) && state && Date.now()-state.at < 20_000 ? state : undefined
  }
  private async ids(rpc: Rpc) {
    const ids = new Set<string>(); let cursor: string | undefined
    do {
      const page = await rpc('thread/loaded/list', cursor ? { cursor } : {})
      for (const id of page.data ?? []) if (typeof id === 'string') ids.add(id)
      cursor = page.nextCursor || undefined
    } while (cursor)
    return ids
  }
  /** Read every native page before publishing a count or starting its first owned entry. */
  private async queueEntries(rpc: Rpc, id: string, strict = false): Promise<any[]> {
    const entries: any[] = [], cursors = new Set<string>(), ids = new Set<string>()
    let cursor: string | undefined
    do {
      const page = await rpc('thread/queue/list', { threadId: id, limit: 100, ...(cursor ? { cursor } : {}) })
      if (!Array.isArray(page.data)) throw new Error(tr(M).unavailable)
      for (const entry of page.data) {
        if (strict && (typeof entry?.id !== 'string' || !entry.id || ids.has(entry.id))) throw new Error(tr(M).uncertain)
        if (typeof entry?.id !== 'string' || ids.has(entry.id)) continue
        ids.add(entry.id); entries.push(entry)
      }
      cursor = page.nextCursor || undefined
      // A repeated/malformed cursor is uncertainty, never a partial queue presented as complete.
      if (cursor && (typeof cursor !== 'string' || cursors.has(cursor) || cursors.size >= 100)) throw new Error(tr(M).uncertain)
      if (cursor) cursors.add(cursor)
    } while (cursor)
    return entries
  }
  /** Native durable queue survives both disconnects and weevils restarts. */
  private async drain(rpc: Rpc, id: string) {
    const state = await rpc('thread/read', { threadId: id, includeTurns: false })
    this.remember(id, state.thread)
    const status = state.thread?.status
    if (status?.type === 'active' || status?.type === 'idle') this.activity.set(id, { type: status.type, waiting: Array.isArray(status.activeFlags) && status.activeFlags.some((f: string) => f === 'waitingOnApproval' || f === 'waitingOnUserInput'), at: Date.now() })
    const queue = { data: await this.queueEntries(rpc, id) }
    const cancelled=queue.data.filter(entry=>typeof entry.clientUserMessageId==='string'&&entry.clientUserMessageId.startsWith('weevils:')&&this.guard?.required(id,entry.clientUserMessageId)&&this.guard.cancelled?.({threadId:id,messageId:entry.clientUserMessageId,queuedId:entry.id,text:(entry.input??[]).filter((part:any)=>part.type==='text').map((part:any)=>part.text).join('\n')}))
    for(const entry of cancelled)await rpc('thread/queue/delete',{threadId:id,queuedSubmissionId:entry.id})
    if(cancelled.length){
      queue.data=await this.queueEntries(rpc,id)
      if(queue.data.some(entry=>cancelled.some(old=>old.id===entry.id)))return // Removal without readback is not completion.
    }
    this.queued.set(id,{count:queue.data?.length??0,at:Date.now(),items:this.items(id,queue.data)})
    if (status?.type !== 'idle' || this.stopping.has(id)) return
    const first = queue.data?.[0]
    if (!first?.clientUserMessageId?.startsWith('weevils:')) return
    let fence:{threadId:string;messageId:string;queuedId:string;accountKey:string|null;text:string}|undefined
    if(this.guard?.required(id,first.clientUserMessageId)){
      if(this.guard.canInspect?.(id,first.clientUserMessageId)===false)return
      const accountKey=nativeAccount(await rpc('account/read',{refreshToken:false}))
      const text=(first.input??[]).filter((part:any)=>part.type==='text').map((part:any)=>part.text).join('\n')
      if(!await this.guard.beforeStart({threadId:id,messageId:first.clientUserMessageId,queuedId:first.id,accountKey,text}))return
      if(nativeAccount(await rpc('account/read',{refreshToken:false}))!==accountKey)return
      fence={threadId:id,messageId:first.clientUserMessageId,queuedId:first.id,accountKey,text}
    }
    const remaining=Math.max(0,(queue.data?.length??1)-1)
    if(this.stopping.has(id)||fence&&this.guard?.finalCheck?.(fence)===false)return
    const started=await rpc('thread/queue/start', { threadId: id, queuedSubmissionId: first.id })
    if(this.guard?.required(id,first.clientUserMessageId))this.guard.started?.({threadId:id,messageId:first.clientUserMessageId,turnId:started.turn?.id})
    this.queued.set(id,{count:remaining,at:Date.now(),items:this.items(id,queue.data,1)})
    if (!fence && this.guard?.sessionStarted && typeof started.turn?.id === 'string' && Array.isArray(first.input)) {
      const text = first.input.filter((part: any) => part?.type === 'text').map((part: any) => part.text).join('\n')
      try { this.guard.sessionStarted(id, text, first.clientUserMessageId.slice('weevils:'.length), started.turn.id) }
      catch { /* Display evidence must never change the outcome of an accepted send. */ }
    }
  }
  async refresh() {
    if (!this.socket || this.busy) return
    this.busy = true
    try {
      await this.transport(this.socket, async rpc => {
        this.loaded = await this.ids(rpc); this.checked = Date.now(); this.changed()
        for (const id of this.loaded) {
          try { await this.drain(rpc, id) } catch { /* One busy or unloaded thread must not disable the other channels. */ }
        }
        // Stored/idle threads also own explicit names. Reading metadata never loads, resumes or queues a turn.
        const now = Date.now()
        const due = [...new Set(this.knownThreads())].filter(id => !this.loaded.has(id) && now - (this.nameReads.get(id) ?? 0) >= 60_000).slice(0,20)
        for (const id of due) {
          this.nameReads.set(id,now)
          try { const state=await rpc('thread/read',{threadId:id,includeTurns:false});this.rememberName(id,state.thread) } catch { /* Keep the last confirmed shared name offline. */ }
        }
        this.changed()
      })
    } catch { this.loaded.clear(); this.checked = 0; this.changed() }
    finally { this.busy = false }
  }
  private async catalog(rpc: Rpc): Promise<AvailableModel[]> {
    const models: AvailableModel[] = []; let cursor: string | undefined
    const seen = new Set<string>()
    do {
      const page = await rpc('model/list', { limit: 100, includeHidden: false, ...(cursor ? {cursor} : {}) })
      for (const m of page.data ?? []) {
        if (m.hidden || typeof m.model !== 'string' || typeof m.displayName !== 'string' || !Array.isArray(m.supportedReasoningEfforts)) continue
        models.push({id:m.model,label:m.displayName,efforts:m.supportedReasoningEfforts.map((e:any)=>e.reasoningEffort).filter((e:unknown)=>typeof e==='string'),defaultEffort:typeof m.defaultReasoningEffort==='string'?m.defaultReasoningEffort:undefined})
      }
      cursor=page.nextCursor || undefined
      if (cursor && seen.has(cursor)) throw new Error(tr(MC).unavailable)
      if (cursor) seen.add(cursor)
    } while (cursor)
    return models
  }
  async modelControls(id: string, selection?: ModelSelection): Promise<ModelControls> {
    if (!this.socket) throw new Error(tr(MC).unavailable)
    return this.transport(this.socket, async rpc => {
      if (!(await this.ids(rpc)).has(id)) throw new Error(tr(MC).unavailable)
      const models = await this.catalog(rpc)
      if (!models.length) throw new Error(tr(MC).unavailable)
      if (selection !== undefined) {
        if (!selection || typeof selection !== 'object' || Object.keys(selection).some(k=>!['model','effort'].includes(k)) || !models.some(m=>m.id===selection.model && m.efforts.includes(selection.effort))) throw new Error(tr(MC).invalid)
        // Future turns only: no resume, new thread, turn start, steer or interruption.
        await rpc('thread/settings/update', {threadId:id,model:selection.model,effort:selection.effort})
      }
      let state: any
      try { state=await rpc('thread/read',{threadId:id,includeTurns:false}) } catch(e) { if(selection)throw new Error(tr(MC).unconfirmed);throw e }
      if (selection && (state.thread?.model!==selection.model || state.thread?.reasoningEffort!==selection.effort)) throw new Error(tr(MC).unconfirmed)
      this.remember(id,state.thread)
      this.changed()
      return {threadId:id,tool:'codex',models,selected:{model:state.thread?.model??undefined,effort:state.thread?.reasoningEffort??undefined},active:state.thread?.status?.type==='active',appliesTo:'next-turn'}
    })
  }
  /** Stop only the observed turn. A correction starts directly, ahead of the durable follow-up queue. */
  async interrupt(id: string, correction?: string) {
    if (!this.socket || this.stopping.has(id)) throw new Error(tr(M).unavailable)
    this.stopping.add(id)
    try {
      await this.transport(this.socket, async rpc => {
        if (!(await this.ids(rpc)).has(id)) throw new Error(tr(M).unavailable)
        const read = async (includeTurns = false) => (await rpc('thread/read', { threadId: id, includeTurns })).thread
        const current = await read(true)
        if (current?.status?.type === 'active') {
          const turn = current.turns?.findLast((t: { status: string }) => t.status === 'inProgress')
          if (!turn?.id) throw new Error(tr(M).unavailable)
          await rpc('turn/interrupt', { threadId: id, turnId: turn.id })
          const deadline = Date.now() + 20_000
          while ((await read())?.status?.type !== 'idle') {
            if (Date.now() >= deadline) throw new Error(tr(M).unavailable)
            await new Promise(resolve => setTimeout(resolve, 150))
          }
        } else if (current?.status?.type !== 'idle') throw new Error(tr(M).unavailable)
        this.activity.set(id, { type: 'idle', waiting: false, at: Date.now() })
        if (correction) {
          const result = await rpc('turn/start', { threadId: id,
            clientUserMessageId: `weevils:${deliveryContext.getStore()?.messageId ?? crypto.randomUUID()}`,
            input: [{ type: 'text', text: correction, text_elements: [] }] })
          if (!result.turn?.id) throw new Error(tr(M).uncertain)
          this.activity.set(id, { type: 'active', waiting: false, at: Date.now() })
        }
      })
    } finally { this.stopping.delete(id); this.changed() }
  }

  /** Read only: exact recorded provider input + native turn identify evidence, never queue acceptance. */
  async turnEvidence(id:string,input:string,at:number,turnId?:string):Promise<{turnId:string;status:string;completedAt?:number;userId:string;reply:string;error?:{message:string;code?:unknown}}|null>{
    if(!this.socket)return null
    return this.transport(this.socket,async rpc=>{
      const thread=(await rpc('thread/read',{threadId:id,includeTurns:true})).thread
      const matches=(thread?.turns??[]).filter((turn:any)=> (!turnId||turn.id===turnId) && (turnId||Number.isFinite(turn.startedAt)&&turn.startedAt*1000>=at-60_000) &&
        turn.items?.some((item:any)=>item.type==='userMessage'&&(item.content??[]).filter((part:any)=>part.type==='text').map((part:any)=>part.text).join('\n')===input))
      if(matches.length!==1)return null
      const turn=matches[0],user=turn.items.find((item:any)=>item.type==='userMessage'&&(item.content??[]).filter((part:any)=>part.type==='text').map((part:any)=>part.text).join('\n')===input)
      return{turnId:turn.id,status:turn.status,userId:user.id,...(Number.isFinite(turn.completedAt)?{completedAt:turn.completedAt*1000}:{}),reply:turn.items.filter((item:any)=>item.type==='agentMessage').map((item:any)=>item.text??'').filter(Boolean).join('\n\n'),
        ...(turn.error?{error:{message:String(turn.error.message??''),code:turn.error.codexErrorInfo}}:{})}
    })
  }
  /** Actual app-server workspace used for a native launch; userId/email are never account identity. */
  async nativeAccountKey(): Promise<string|null> {
    if(!this.socket)return null
    return this.transport(this.socket,async rpc=>nativeAccount(await rpc('account/read',{refreshToken:false})))
  }
  async send(id: string, text: string, onKey?: (key: string) => void) {
    if (!this.socket) throw new Error(tr(M).unavailable)
    await this.transport(this.socket, async rpc => {
      if (!(await this.ids(rpc)).has(id)) throw new Error(tr(M).unavailable)
      const key = `weevils:${deliveryContext.getStore()?.messageId ?? crypto.randomUUID()}`
      onKey?.(key)
      const out = await rpc('thread/queue/add', { threadId: id, clientUserMessageId: key, input: [{ type: 'text', text, text_elements: [] }] })
      if (out.queuedSubmission?.clientUserMessageId !== key) throw new Error(tr(M).uncertain)
      if(this.guard?.required(id,key)){
        const queued=out.queuedSubmission,returned=(queued.input??[]).filter((part:any)=>part.type==='text').map((part:any)=>part.text).join('\n')
        if(typeof queued.id!=='string'||!queued.id||returned!==text)throw new Error(tr(M).uncertain)
        this.guard.queued?.({threadId:id,messageId:key,queuedId:queued.id,text})
      }
      // The queue acknowledgement is delivery. Failure to start must never trigger a resend.
      try { await this.drain(rpc, id) } catch { /* the next poll retries the same native queue entry */ }
    })
  }
}
