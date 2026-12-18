/** Admission primitive for a future supported service transition. It never signals a process or schedules work.
 * Hosts must fence EVERY ingress and work producer; missing coverage fails closed. Not installed by importing it. */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'

export interface TransitionParticipant {
  name: string
  /** Synchronously prevent new work, while allowing previously owned work to finish naturally. */
  hold(): void
  release(): void
  snapshot(): { idle: boolean; revision: string }
}
export interface ExecutorEvidence { pid: number; started: string; scope: string; serviceScope: string }
interface Intent {
  id: string; token: string; from: string; to: string; expiresAt: number
  executor: ExecutorEvidence
  phase: 'holding' | 'ready' | 'committed' | 'complete' | 'aborted'
  permit?: string; revisions?: Record<string, string>
}
interface Dependencies {
  file: string
  source(): string
  executor(): ExecutorEvidence | undefined
  required: readonly string[]
  participants: readonly TransitionParticipant[]
  now?: () => number
}
export class TransitionBlocked extends Error {
  readonly code: string
  constructor(code: string) { super(code); this.code = code }
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const revision = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{40}$/.test(v)
const independent = (e: ExecutorEvidence | undefined): e is ExecutorEvidence => !!e && Number.isSafeInteger(e.pid) && e.pid > 0 && !!e.started && e.scope.startsWith('/') && e.serviceScope.startsWith('/') && e.scope !== e.serviceScope && !e.scope.startsWith(e.serviceScope + '/')
const fail = (code: string): never => { throw new TransitionBlocked(code) }

/** Read-only Linux controller identity. Unknown process/unit attribution is not independence proof.
 * Re-read at prepare/commit through Dependencies.executor; never use a caller's assertion instead. */
export function readExecutorEvidence(executorPid: number, servicePid: number, procRoot = '/proc'): ExecutorEvidence | undefined {
  if (![executorPid, servicePid].every(p => Number.isSafeInteger(p) && p > 0) || executorPid === servicePid) return
  const capture = (pid: number) => {
    const dir = path.join(procRoot, String(pid)), stat = () => fs.readFileSync(path.join(dir, 'stat'), 'utf8')
    const started = (s: string) => s.slice(s.lastIndexOf(')') + 2).split(/\s+/)[19]
    const first = started(stat()), scope = /^0::(.+)$/m.exec(fs.readFileSync(path.join(dir, 'cgroup'), 'utf8'))?.[1]
    if (!first || first !== started(stat()) || !scope) return
    return { started: first, scope }
  }
  try {
    const executor = capture(executorPid), service = capture(servicePid)
    const evidence = executor && service ? { pid: executorPid, ...executor, serviceScope: service.scope } : undefined
    return independent(evidence) ? evidence : undefined
  } catch { return }
}

export class ServiceTransition {
  private intent?: Intent
  private held = false
  private poisoned = false
  private active = 0
  private savedHash?: string
  private readonly now: () => number
  private readonly deps: Dependencies
  constructor(deps: Dependencies) {
    this.deps = deps; this.now = deps.now ?? Date.now
    const names = deps.participants.map(p => p.name)
    if (!deps.required.length || new Set(names).size !== names.length || deps.required.some(n => !names.includes(n))) fail('coverage_incomplete')
    try {
      const raw = fs.readFileSync(deps.file, 'utf8'), saved = JSON.parse(raw)
      if (saved.v !== 1 || !saved.intent || !revision(saved.intent.from) || !revision(saved.intent.to) ||
        !independent(saved.intent.executor) || typeof saved.intent.id !== 'string' || typeof saved.intent.token !== 'string' ||
        !Number.isFinite(saved.intent.expiresAt) || !['holding', 'ready', 'committed', 'complete', 'aborted'].includes(saved.intent.phase)) fail('invalid_transition_journal')
      this.intent = saved.intent
      this.savedHash = crypto.createHash('sha256').update(raw).digest('hex')
      const expected = saved.intent.phase === 'complete' ? saved.intent.to : saved.intent.from
      if (!['complete', 'aborted'].includes(saved.intent.phase) || deps.source() !== expected) this.hold()
    } catch (error) { if (fs.existsSync(deps.file)) throw error }
  }
  private hold() {
    this.held = true
    // A failed producer fence never reopens admission or claims complete coverage.
    try { for (const p of this.deps.participants) p.hold() } catch (error) { this.poisoned = true; throw error }
  }
  private save(intent: Intent) {
    let lock: number | undefined
    const lockFile = this.deps.file + '.lock'
    try {
      fs.mkdirSync(path.dirname(this.deps.file), { recursive: true, mode: 0o700 })
      lock = fs.openSync(lockFile, 'wx', 0o600)
      const current = fs.existsSync(this.deps.file) ? crypto.createHash('sha256').update(fs.readFileSync(this.deps.file)).digest('hex') : undefined
      if (current !== this.savedHash) fail('transition_journal_changed')
      const raw = JSON.stringify({ v: 1, intent })
      const tmp = `${this.deps.file}.tmp`, fd = fs.openSync(tmp, 'w', 0o600)
      try { fs.writeFileSync(fd, raw); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
      fs.renameSync(tmp, this.deps.file)
      const dir = fs.openSync(path.dirname(this.deps.file), 'r')
      try { fs.fsyncSync(dir) } finally { fs.closeSync(dir) }
      this.intent = intent
      this.savedHash = crypto.createHash('sha256').update(raw).digest('hex')
    } catch (error) { this.poisoned = true; this.held = true; throw error }
    finally { if (lock !== undefined) { fs.closeSync(lock); fs.unlinkSync(lockFile) } }
  }
  /** Lease lasts until owned work finishes, NOT merely until its client disconnects. */
  enter(): () => void {
    if (this.held || this.poisoned) fail('transition_not_accepting')
    this.active++
    let done = false
    return () => { if (!done) { done = true; this.active-- } }
  }
  status() { return { accepting: !this.held && !this.poisoned, active: this.active, phase: this.intent?.phase ?? 'open', recoveryRequired: this.poisoned || this.intent?.phase === 'committed' } }
  begin(from: string, to: string, lifetimeMs = 30_000): { id: string; token: string } {
    if (this.held || this.poisoned || !revision(from) || !revision(to) || this.deps.source() !== from) fail('source_or_transition_changed')
    const executor = this.deps.executor()
    if (!independent(executor)) throw new TransitionBlocked('executor_not_independent')
    if (!Number.isSafeInteger(lifetimeMs) || lifetimeMs < 1 || lifetimeMs > 60_000) fail('invalid_transition_lifetime')
    this.hold()
    const intent: Intent = { id: crypto.randomUUID(), token: crypto.randomBytes(32).toString('hex'), from, to,
      executor: structuredClone(executor), expiresAt: this.now() + lifetimeMs, phase: 'holding' }
    this.save(intent)
    return { id: intent.id, token: intent.token }
  }
  private owner(token: string): Intent {
    const i = this.intent
    if (!i || !same(i.token, token) || this.poisoned || !same(i.executor, this.deps.executor())) fail('transition_owner_changed')
    return i!
  }
  private quiescent(i: Intent): Record<string, string> {
    if (this.now() >= i.expiresAt || this.deps.source() !== i.from || this.active) fail('transition_not_quiescent')
    const revisions: Record<string, string> = {}
    for (const p of this.deps.participants) {
      const s = p.snapshot()
      if (s.idle !== true || !s.revision) fail('participant_not_quiescent')
      revisions[p.name] = s.revision
    }
    return revisions
  }
  prepare(token: string): string {
    const i = this.owner(token)
    if (i.phase !== 'holding' && i.phase !== 'ready') fail('transition_already_committed')
    const revisions = this.quiescent(i), permit = crypto.randomUUID()
    this.save({ ...i, phase: 'ready', permit, revisions })
    return permit
  }
  /** Synchronous final fence: no setup await between this check and the supplied external control handoff.
   * A thrown/ambiguous action stays COMMITTED and can never be automatically retried. */
  commit(token: string, permit: string, action: (receipt: Readonly<{ id: string; from: string; to: string }>) => undefined): void {
    const i = this.owner(token)
    if (i.phase !== 'ready' || i.permit !== permit || !same(i.revisions, this.quiescent(i))) fail('transition_permit_stale')
    this.save({ ...i, phase: 'committed' })
    // Persistence is the last preparation step; external/native facts can change while it blocks.
    if (!same(i.revisions, this.quiescent(this.owner(token)))) fail('transition_permit_stale')
    if (action(Object.freeze({ id: i.id, from: i.from, to: i.to })) !== undefined) fail('asynchronous_transition_action')
  }
  abort(token: string) {
    const i = this.owner(token)
    if (i.phase !== 'holding' && i.phase !== 'ready') fail('transition_reconciliation_required')
    this.save({ ...i, phase: 'aborted' })
    this.release()
  }
  /** Explicit post-transition reconciliation, after the trusted host verifies the served target and continuity. */
  complete(token: string, verify: () => boolean) {
    const i = this.owner(token)
    if (i.phase !== 'committed' || this.deps.source() !== i.to || !verify()) fail('transition_reconciliation_required')
    this.save({ ...i, phase: 'complete' })
    this.release()
  }
  private release() {
    try { for (const p of this.deps.participants) p.release(); this.held = false }
    catch (error) { this.poisoned = true; throw error }
  }
}

/** Wrap BEFORE every application/plugin/proxy route. This does not invent an authenticated control endpoint.
 * Rejects before body acceptance/dispatch with or without idempotency-key. Caller retains original draft/key. */
export function transitionHttp(gate: ServiceTransition, handler: (req: IncomingMessage, res: ServerResponse) => unknown | Promise<unknown>) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    let leave: () => void
    try { leave = gate.enter() } catch (error) {
      if (!(error instanceof TransitionBlocked)) throw error
      res.writeHead(503, { 'content-type': 'application/json', 'retry-after': '1', 'connection': 'close' })
      res.end(JSON.stringify({ error: 'service_transition', accepted: false, retryable: true }))
      return
    }
    let responseDone = false, handlerDone = false
    const finish = () => { responseDone = true; if (handlerDone) leave() }
    res.once('finish', finish); res.once('close', finish)
    try { await handler(req, res) } finally { handlerDone = true; if (responseDone) leave() }
  }
}

/** Upgrade ingress bypasses HTTP request listeners. Existing upgraded connections remain owned until closed. */
export function transitionUpgrade(gate: ServiceTransition, handler: (req: IncomingMessage, socket: Duplex, head: Buffer) => unknown | Promise<unknown>) {
  return async (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    let leave: () => void
    try { leave = gate.enter() } catch (error) {
      if (!(error instanceof TransitionBlocked)) throw error
      socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nRetry-After: 1\r\nContent-Length: 0\r\n\r\n')
      return
    }
    let closed = false, handlerDone = false
    socket.once('close', () => { closed = true; if (handlerDone) leave() })
    try { await handler(req, socket, head) } finally { handlerDone = true; if (closed) leave() }
  }
}
