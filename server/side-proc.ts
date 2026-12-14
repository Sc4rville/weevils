// One side talk turn as a Claude Code process in stream-json (server/side-talks.ts, BossTurns.fork). Measured on
// 2026-12-01: each side talk message used to start `claude -p --output-format json` and show nothing until the whole
// answer was there (« hey »: 6 s, « hi »: 3.8 s before a word). Here the process can be started ahead of the message
// (it waits on its input: memory only, no request is sent), its words are handed over while they are written
// (--include-partial-messages), and small talk switches it to low effort before it reads the message (the same
// control request the Agent SDK sends).
import { spawn, type ChildProcess } from 'node:child_process'
import crypto from 'node:crypto'
import type { ForkAnswer } from './side-talks.ts'
import { withMacGuard } from './agent-launch.ts'

/** The stream-json flags a side turn runs with, after the turn's own flags. */
export const STREAM_FLAGS = ['--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages']

interface Line { type?: string; subtype?: string; request_id?: string; response?: { request_id?: string; subtype?: string; error?: string }; event?: { type?: string; delta?: { type?: string; text?: string } }; result?: string; is_error?: boolean; total_cost_usd?: number; duration_ms?: number; usage?: { cache_read_input_tokens?: number; cache_creation_input_tokens?: number; input_tokens?: number; output_tokens?: number }; message?: { content?: { type: string; text?: string; name?: string; input?: Record<string, unknown> }[] } }

export class SideProc {
  readonly id: string
  readonly key: string
  readonly at = Date.now()
  private child: ChildProcess
  private buf = ''
  private waiters = new Map<string, () => void>()
  private onLine: ((m: Line) => void) | null = null
  private exited = false
  private used = false
  private initId = crypto.randomUUID()
  /** Answered Claude Code's handshake: it reads its input. */
  ready = false

  /** `spawnFn` for the tests. */
  constructor(o: { id: string; key: string; bin: string; args: string[]; cwd: string; env: NodeJS.ProcessEnv; spawnFn?: typeof spawn }) {
    this.id = o.id
    this.key = o.key
    // On a Mac, the guard that keeps agents out of the private folders (server/mac-guard.mjs).
    const [bin, ...args] = withMacGuard([o.bin, ...o.args])
    this.child = (o.spawnFn ?? spawn)(bin, [...args, ...STREAM_FLAGS], { cwd: o.cwd, env: o.env, stdio: ['pipe', 'pipe', 'ignore'] })
    this.child.stdout?.on('data', (d: Buffer) => this.read(String(d)))
    this.child.on('exit', () => { this.exited = true; this.onLine?.({ type: 'exit' }) })
    this.child.on('error', () => { this.exited = true; this.onLine?.({ type: 'exit' }) })
    this.child.stdin?.on('error', () => undefined)
    this.write({ type: 'control_request', request_id: this.initId, request: { subtype: 'initialize', hooks: null } })
  }

  /** Still able to take a message: alive and not used yet. */
  get usable() { return !this.exited && !this.used }

  private write(o: unknown) { if (this.child.stdin?.writable) this.child.stdin.write(JSON.stringify(o) + '\n') }

  private read(d: string) {
    this.buf += d
    let i
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const raw = this.buf.slice(0, i)
      this.buf = this.buf.slice(i + 1)
      let m: Line
      try { m = JSON.parse(raw) } catch { continue }
      if (m.type === 'control_response') {
        const rid = m.response?.request_id
        if (rid === this.initId) this.ready = true
        if (rid) { this.waiters.get(rid)?.(); this.waiters.delete(rid) }
        continue
      }
      this.onLine?.(m)
    }
  }

  /** A control request, answered (or not) within `ms`. */
  private control(request: Record<string, unknown>, ms: number): Promise<void> {
    const id = crypto.randomUUID()
    return new Promise((resolve) => {
      const t = setTimeout(() => { this.waiters.delete(id); resolve() }, ms)
      this.waiters.set(id, () => { clearTimeout(t); resolve() })
      this.write({ type: 'control_request', request_id: id, request })
    })
  }

  /**
   * The message, once: its answer when the turn ends. `effort` switches the process before it reads the message (it
   * waits for the switch to be acknowledged, at most 2 s). `draft` gets the words of the text being written, as they
   * come (the text since the last tool call).
   */
  run(text: string, o: { effort?: string; draft?: (text: string) => void; tool?: (name: string, input: Record<string, unknown>) => void; timeoutMs?: number } = {}): Promise<ForkAnswer> {
    if (!this.usable) return Promise.reject(new Error('side turn process gone')) // i18n-ignore: internal
    this.used = true
    return new Promise<ForkAnswer>((resolve, reject) => {
      let draft = ''
      // Timed out: nothing it still writes is handed over (words may be on their way in the pipe).
      const timer = setTimeout(() => { this.onLine = null; this.kill(); reject(new Error('side turn timed out')) }, o.timeoutMs ?? 15 * 60_000) // i18n-ignore: internal
      this.onLine = (m) => {
        if (m.type === 'stream_event' && m.event?.type === 'content_block_delta' && m.event.delta?.type === 'text_delta' && m.event.delta.text) {
          draft += m.event.delta.text
          o.draft?.(draft)
        } else if (m.type === 'assistant' && m.message?.content?.some((c) => c.type === 'tool_use')) {
          draft = ''
          for (const c of m.message.content) if (c.type === 'tool_use' && c.name) o.tool?.(c.name, c.input ?? {})
        } else if (m.type === 'result') {
          clearTimeout(timer)
          this.onLine = null
          this.child.stdin?.end()
          if (m.is_error) return reject(new Error(String(m.result ?? 'error').slice(0, 300)))
          resolve({ text: String(m.result ?? ''), cost: m.total_cost_usd, ms: m.duration_ms, cached: m.usage?.cache_read_input_tokens, written: m.usage?.cache_creation_input_tokens, fresh: m.usage?.input_tokens, out: m.usage?.output_tokens })
        } else if (m.type === 'exit') {
          clearTimeout(timer)
          reject(new Error('side turn ended without an answer')) // i18n-ignore: internal
        }
      }
      const send = () => this.write({ type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null, session_id: this.id })
      if (o.effort) void this.control({ subtype: 'apply_flag_settings', settings: { effortLevel: o.effort } }, 2000).then(send)
      else send()
    })
  }

  /** Waits until it answered its handshake (false if it died or `ms` passed). */
  async up(ms = 4000): Promise<boolean> {
    for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) {
      if (this.exited) return false
      if (this.ready) return true
    }
    return this.ready && !this.exited
  }

  kill() {
    if (this.exited) return
    try { this.child.kill('SIGTERM') } catch { /* gone */ }
  }
}
