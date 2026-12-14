// The model that answers in a talk and writes its tellings (docs/talks.md « The model »): the person's own engine,
// strong and fast. On Claude: `claude -p --model sonnet --effort low`, no tools, no kept session, apart from the
// person's own Claude Code setup (server/quiet-calls.ts, as fast.ts smart()), in stream-json so its words are handed
// over while they are written (server/side-proc.ts, the same protocol as a side talk's turn). A process can be started
// ahead, when the person puts the caret in a talk's field: it waits on its input (memory only, no request is sent) and
// the next answer of that talk takes it. On Codex: the whole answer at low effort (fast.ts relay), which the app then
// paces. Never a Haiku-class model, never a paid fast mode.
//
// Measured on 2026-12-14 with the real CLI, a three-sentence answer, on a 4-core server (load 7 to 22): started
// cold, the first word after 1.5 to 2.4 s and the whole answer after 2.2 to 3.1 s; started ahead, the first word after
// 0.8 to 1.7 s and the whole answer after 1.5 to 2.6 s. A telling (a prompt of about 1 500 tokens) starts 1 to 3 s later
// when the machine is that busy.
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import { ledger, relay, toolCommand } from './fast.ts'
import { availableTool, providerStatus, providerUnavailable } from './provider.ts'
import { quietClaude } from './quiet-calls.ts'
import { SideProc } from './side-proc.ts'

export const TALK_MODEL_DEFAULT = 'sonnet'
/** A Haiku-class model, by its name. */
const SMALL = /haiku|instant/i
/** WEEVILS_TALK_MODEL, or Sonnet. A Haiku-class value is refused: a talk is never answered by a small model. */
export function talkModel(env = process.env.WEEVILS_TALK_MODEL): string {
  const m = env?.trim()
  return !m || SMALL.test(m) ? TALK_MODEL_DEFAULT : m
}

/** The names Claude Code reads a model from in its environment: the one a session runs on, and what the « sonnet » and
 *  « opus » aliases stand for. */
const MODEL_VARS = ['ANTHROPIC_MODEL', 'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL']
/** The environment of a talk's process: a setting that points an alias at a Haiku-class model (a common way to spend
 *  less in one's own sessions) is left out, so « sonnet » is Sonnet here whatever the person's sessions run on. */
export function talkEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out = { ...env }
  for (const k of MODEL_VARS) if (SMALL.test(out[k] ?? '')) delete out[k]
  return out
}

/** How long a process started ahead waits for its answer before it is ended. */
export const WARM_MS = 90_000
/** Processes started ahead at once, at most (a third one ends the oldest). */
export const WARM_MAX = 2
/** Starts ahead are paced: no more than WARM_MAX of them in this stretch, however often a caret moves from field to
 *  field (each one is a whole CLI process: the answer of a talk that got none simply starts cold). */
export const WARM_PACE_MS = 10_000
/** Answers and tellings written at once, at most: the next ones wait their turn. */
export const RUN_MAX = 4

// i18n-ignore-next-line: model context, never shown
const SYSTEM = 'You write short texts for the interface of an app, read by the person who uses it. Follow the instructions of the message to the letter. Answer with the text asked for and nothing else: no preamble, no comment about the task.'

/** The flags of one answer's process (the stream-json ones are added by SideProc). */
export function talkArgs(model = talkModel(), quiet: string[] = []): string[] {
  return ['-p', '--model', model, '--effort', 'low', '--tools', '', '--no-session-persistence', ...quiet, '--system-prompt', SYSTEM]
}

export interface TalkAsk {
  /** The talk whose process started ahead may answer this (TalkModel.warm). */
  warm?: string
  /** All the words written so far, each time some come (Claude only: Codex hands its answer whole). */
  onWords?: (all: string) => void
  timeoutMs?: number
  /** Who asked, for the cost ledger. */
  caller?: string
}

export interface TalkModelDeps {
  /** For the tests. */
  spawnFn?: typeof spawn
  /** The engine the person runs now (fast.ts availableTool); throws when none can run. */
  tool?: () => 'claude' | 'codex'
  /** How one Claude process is started: its command, flags, folder and environment. */
  launch?: () => { bin: string; args: string[]; cwd: string; env: NodeJS.ProcessEnv }
  /** The whole answer from Codex (fast.ts relay, low effort). */
  codex?: (prompt: string, timeoutMs: number) => Promise<string>
  /** Counts an answer's usage (the cost ledger). */
  record?: (caller: string, model: string, usage: Record<string, number | undefined>) => void
  warmMs?: number
  now?: () => number
}

export class TalkModel {
  private d: TalkModelDeps
  /** Started ahead, each waiting on its input for its talk's next answer. */
  private ahead = new Map<string, { proc: SideProc; timer: NodeJS.Timeout }>()
  /** Writing now. */
  private running = new Set<SideProc>()
  private waiting: (() => void)[] = []
  private busy = 0
  /** When the last processes were started ahead (WARM_PACE_MS). */
  private started: number[] = []

  constructor(deps: TalkModelDeps = {}) {
    this.d = deps
  }

  private tool(): 'claude' | 'codex' {
    return this.d.tool ? this.d.tool() : availableTool()
  }

  private start(): SideProc {
    const l = this.d.launch?.() ?? defaultLaunch()
    return new SideProc({ id: crypto.randomUUID(), key: '', ...l, ...(this.d.spawnFn ? { spawnFn: this.d.spawnFn } : {}) })
  }

  /** The person is about to write in this talk: its answer's process starts now and waits. False when nothing was
   *  started (Codex answers whole, no engine can run). */
  warm(id: string): boolean {
    let tool: string
    try { tool = this.tool() } catch { return false }
    if (tool !== 'claude') return false
    const had = this.ahead.get(id)
    if (had?.proc.usable) {
      // Still there: it waits a full stretch again from this focus.
      clearTimeout(had.timer)
      had.timer = this.expire(id)
      return true
    }
    const now = this.d.now?.() ?? Date.now()
    this.started = this.started.filter((at) => now - at < WARM_PACE_MS)
    // Too many started just now (a caret hopping between cards, a script): nothing is ended, nothing is started.
    if (this.started.length >= WARM_MAX) return false
    if (had) this.drop(id)
    while (this.ahead.size >= WARM_MAX) this.drop(this.ahead.keys().next().value!)
    let proc: SideProc
    try { proc = this.start() } catch (e) { console.error('[talks] start ahead', (e as Error).message); return false }
    this.started.push(now)
    this.ahead.set(id, { proc, timer: this.expire(id) })
    return true
  }

  private expire(id: string): NodeJS.Timeout {
    const t = setTimeout(() => this.drop(id), this.d.warmMs ?? WARM_MS)
    t.unref?.()
    return t
  }

  private drop(id: string) {
    const w = this.ahead.get(id)
    if (!w) return
    clearTimeout(w.timer)
    this.ahead.delete(id)
    w.proc.kill()
  }

  /** The process started ahead for this talk, if it can still take a message (it is then nobody's any more). */
  private take(id: string | undefined): SideProc | null {
    const w = id ? this.ahead.get(id) : undefined
    if (!w) return null
    clearTimeout(w.timer)
    this.ahead.delete(id!)
    if (w.proc.usable) return w.proc
    w.proc.kill()
    return null
  }

  /** Processes alive now: started ahead, and writing (the tests, and the server's log). */
  get alive(): { ahead: number; running: number } {
    return { ahead: this.ahead.size, running: this.running.size }
  }

  private async turn<T>(fn: () => Promise<T>): Promise<T> {
    if (this.busy >= RUN_MAX) await new Promise<void>((go) => this.waiting.push(go))
    this.busy++
    try { return await fn() } finally {
      this.busy--
      this.waiting.shift()?.()
    }
  }

  /** One answer: the text, whole. On Claude its words reach `onWords` while they are written. */
  async ask(prompt: string, o: TalkAsk = {}): Promise<string> {
    const timeoutMs = o.timeoutMs ?? 60_000
    if (this.tool() === 'codex') {
      this.drop(o.warm ?? '')
      return this.turn(() => (this.d.codex ?? codexAnswer)(prompt, timeoutMs))
    }
    const model = talkModel()
    const t0 = Date.now()
    const once = async (proc: SideProc, how: string, wrote: { any: boolean }): Promise<string> => {
      this.running.add(proc)
      let first = 0
      try {
        const a = await proc.run(prompt, { timeoutMs, draft: (all) => { first ||= Date.now(); wrote.any = true; o.onWords?.(all) } })
        console.log(`[talks] ${model} · ${how} · first word ${first ? first - t0 : '-'} ms · ${Date.now() - t0} ms`)
        if (a.out !== undefined || a.fresh !== undefined) (this.d.record ?? ((c, m, u) => ledger.record(c, m, u)))(o.caller ?? 'talks', model, { input_tokens: a.fresh, output_tokens: a.out, cache_creation_input_tokens: a.written, cache_read_input_tokens: a.cached })
        return a.text.trim()
      } finally {
        this.running.delete(proc)
        // Its answer given (or not), the process has nothing left to do: never one left behind.
        proc.kill()
      }
    }
    const ahead = this.take(o.warm)
    if (ahead) {
      const wrote = { any: false }
      try {
        return await once(ahead, 'started ahead', wrote)
      } catch (e) {
        // Gone while it waited (its sign-in changed, the machine took it back): once more from a fresh start, unless
        // some of its words already left.
        if (wrote.any) throw e
      }
    }
    return this.turn(() => once(this.start(), 'cold', { any: false }))
  }

  /** The server stops: nothing started here outlives it. */
  close() {
    for (const id of [...this.ahead.keys()]) this.drop(id)
    for (const p of this.running) p.kill()
    this.running.clear()
  }
}

function defaultLaunch() {
  const q = quietClaude()
  return { bin: toolCommand('claude'), args: talkArgs(talkModel(), q.args), cwd: q.cwd, env: talkEnv(q.env) }
}

function codexAnswer(prompt: string, timeoutMs: number): Promise<string> {
  const status = providerStatus('codex')
  if (!status.installed || !status.logged) return Promise.reject(new Error(providerUnavailable('codex')))
  return relay(prompt, timeoutMs)
}
