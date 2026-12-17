import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { AsyncLocalStorage } from 'node:async_hooks'
import type { OutboxReceipt } from '../shared/outbox.ts'
import { tr, type Lang } from './i18n.ts'
import M from './i18n/outbox.ts'

export const deliveryContext = new AsyncLocalStorage<{ messageId: string; startNow?: boolean; stepDue?: boolean }>()
export interface OutboxTask { locale?: Lang; url: string; body: Record<string, unknown>; lane: string }
interface Entry extends OutboxReceipt { hash: string; task?: OutboxTask; retryAt?: number; sequence?: number; startNow?: boolean; stepDue?: boolean }
export class OutboxError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}
/** Only throw before any transport side effect. Unlike uncertainty, this is safe to dispatch later. */
export class OutboxDeferred extends OutboxError {
  readonly retryAt: number
  readonly stepDue: boolean
  readonly whenSaved?: string
  constructor(retryAt: number, message: string, stepDue = false, whenSaved?: string) {
    super(429, message); this.retryAt = retryAt; this.stepDue = stepDue; this.whenSaved = whenSaved
  }
}
/** A socket that never connected (ENOENT, ECONNREFUSED): the message was never written anywhere. */
export const notConnected = (error: unknown) => ['ENOENT', 'ECONNREFUSED'].includes((error as { code?: string })?.code ?? '') && (error as { syscall?: string }).syscall === 'connect'
const canonical = (v: any): string => Array.isArray(v) ? `[${v.map(canonical).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map(k => JSON.stringify(k)+':'+canonical(v[k])).join(',')}}` : JSON.stringify(v)
const hashOf = (v: unknown) => crypto.createHash('sha256').update(canonical(v)).digest('hex')
/** At-most-once dispatch. An interrupted delivery is uncertain, never automatically reinjected. */
export class Outbox {
  private dir: string
  private run: (task: OutboxTask) => Promise<OutboxReceipt['result']>
  private entries = new Map<string, Entry>()
  private lanes = new Set<string>()
  private scheduled = false
  private sequence = 0
  private wake?: ReturnType<typeof setTimeout>
  constructor(dir: string, run: (task: OutboxTask) => Promise<OutboxReceipt['result']>) {
    this.dir = dir; this.run = run
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    for (const file of fs.readdirSync(dir).filter(f => /^[a-f0-9]{64}\.json$/.test(f))) {
      const e = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Entry
      this.sequence = Math.max(this.sequence, e.sequence ?? 0)
      if (e.status === 'delivering') { e.status = 'uncertain'; e.error = tr(M).uncertain; e.updatedAt = Date.now(); this.save(e) }
      this.entries.set(e.messageId, e)
    }
  }
  private save(e: Entry) {
    const file = path.join(this.dir, hashOf(e.messageId)+'.json'), temp = file+'.next'
    const fd = fs.openSync(temp, 'w', 0o600)
    try { fs.writeFileSync(fd, JSON.stringify(e)); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
    fs.renameSync(temp, file)
    const dir = fs.openSync(this.dir, 'r'); try { fs.fsyncSync(dir) } finally { fs.closeSync(dir) }
  }
  get(id: string): OutboxReceipt | undefined {
    const e = this.entries.get(id)
    if (!e) return
    const { hash: _hash, task: _task, startNow: _now, stepDue: _step, ...receipt } = e
    return receipt
  }
  accept(messageId: string, task: OutboxTask, id?: string, hold?: OutboxDeferred): OutboxReceipt {
    if (!/^[a-zA-Z0-9_-]{16,120}$/.test(messageId)) throw new OutboxError(400, tr(M).invalid)
    const identity = new URL(task.url, 'http://local')
    identity.searchParams.delete('lang'); identity.searchParams.sort()
    const hash = hashOf({ url: identity.pathname + identity.search, body: task.body })
    const old = this.entries.get(messageId)
    if (old) {
      if (old.hash !== hash) throw new OutboxError(409, tr(M).conflict)
      return this.get(messageId)!
    }
    const now = Date.now()
    const e: Entry = { messageId, hash, task, sequence: ++this.sequence, status: 'accepted', acceptedAt: now, updatedAt: now, ...(id ? { id } : {}) }
    if (hold) this.defer(e, hold)
    this.save(e); this.entries.set(messageId, e)
    console.log(`[outbox] ${messageId} accepted`)
    this.start()
    return this.get(messageId)!
  }
  private defer(e: Entry, error: OutboxDeferred) {
    e.status = 'accepted'; e.error = error.whenSaved ?? error.message; e.stepDue ||= error.stepDue
    const now = Date.now()
    e.retryAt = Number.isFinite(error.retryAt) && error.retryAt > now ? error.retryAt : now + 60_000
  }
  pending(lane: string) {
    for (const e of this.entries.values()) {
      if (e.task?.lane === lane && (e.status === 'accepted' || e.status === 'delivering')) return this.get(e.messageId)
    }
  }
  heldStarts() {
    return [...this.entries.values()].filter(e => (e.status === 'accepted' || e.status === 'delivering') && e.error && e.task && new URL(e.task.url, 'http://local').pathname === '/api/sessions')
      .map(e => ({ messageId: e.messageId, ask: e.task!.body.ask as string | undefined, text: String(e.task!.body.text ?? ''), error: e.error!, retryAt: e.retryAt }))
  }
  /** Re-evaluate saved starts under the new mode without turning them into user overrides. */
  recheckStarts() {
    for (const { messageId } of this.heldStarts()) {
      const entry = this.entries.get(messageId)!
      if (entry.status !== 'accepted') continue
      delete entry.retryAt
      this.save(entry)
    }
    this.start()
  }
  startNow(id: string) {
    const e = this.entries.get(id)
    if (!e || (e.status !== 'accepted' && !(e.status === 'delivering' && e.error)) || !e.task || new URL(e.task.url, 'http://local').pathname !== '/api/sessions') return false
    e.startNow = true; delete e.retryAt
    this.save(e); this.start()
    return true
  }
  start() {
    if (this.scheduled) return
    this.scheduled = true
    setImmediate(() => { this.scheduled = false; this.pump() })
  }
  private pump() {
    if (this.wake) clearTimeout(this.wake)
    const waiting = new Set<string>()
    let next = Infinity
    for (const e of [...this.entries.values()].sort((a,b) => Number(!!b.startNow)-Number(!!a.startNow) || a.acceptedAt-b.acceptedAt || (a.sequence ?? 0)-(b.sequence ?? 0))) {
      if (e.status !== 'accepted' || !e.task || this.lanes.has(e.task.lane) || waiting.has(e.task.lane)) continue
      if (e.retryAt && e.retryAt > Date.now()) { waiting.add(e.task.lane); next = Math.min(next, e.retryAt); continue }
      const lane = e.task.lane
      this.lanes.add(lane)
      e.status = 'delivering'; e.updatedAt = Date.now()
      try { this.save(e) } catch { e.status = 'uncertain'; e.error = tr(M).uncertain; this.lanes.delete(lane); console.error('[outbox] persistence failed before dispatch'); continue }
      const startNow = e.startNow
      void deliveryContext.run({ messageId: e.messageId, startNow, stepDue: e.stepDue }, () => this.run(e.task!)).then(result => {
        e.status = 'delivered'; e.result = result; if (result?.id) e.id = result.id
        delete e.task; delete e.retryAt; delete e.error; delete e.cause
      }, error => {
        if (error instanceof OutboxDeferred) {
          this.defer(e, error)
          // Start now may have arrived while this attempt was checking capacity.
          if (!startNow && e.startNow) delete e.retryAt
          return
        }
        // Only what proves nothing reached the agent is a failure: an explicit refusal before dispatch, or a connection
        // that never opened (the session's process is gone: nothing was written to it). Anything else is uncertain.
        const unreached = notConnected(error)
        e.status = unreached || (error instanceof OutboxError && error.status < 500) ? 'failed' : 'uncertain'
        e.error = unreached ? tr(M).unreachable : e.status === 'failed' ? error.message : tr(M).uncertain
        if (e.status === 'failed') e.cause = unreached ? 'unreachable' : 'refused'
      }).finally(() => {
        e.updatedAt = Date.now()
        try { this.save(e) } catch { console.error('[outbox] receipt persistence failed') }
        console.log(`[outbox] ${e.messageId} ${e.status} ${e.updatedAt-e.acceptedAt}ms`)
        this.lanes.delete(lane); this.start()
      })
    }
    if (Number.isFinite(next)) { this.wake = setTimeout(() => this.start(), Math.max(1, next - Date.now())); this.wake.unref?.() }
  }
}
