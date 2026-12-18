// Side talks beside a session (docs/next-interaction.md « side talks »): the same side talks as weevboss's
// (server/side-talks.ts: the talks, their turns, open or shrunk, their topic, the fold on close), answered by a fork of
// THAT session's agent. Each message forks the conversation as it is at that moment (Claude Code --resume
// --fork-session, Codex exec fork), so the side talk knows everything the session knows, its latest steps included,
// and never touches the session itself: the main turn keeps running, nothing queues behind it, nothing is written in
// its transcript, and the fork leaves no conversation of its own (--no-session-persistence, --ephemeral). The talk so
// far rides in the message, as in weevboss's side talks.
//
// Edits: refused. The fork runs in the session's own folder while the main turn may be writing there; a side talk
// reads, explains and proposes, never changes (server/side-guard.mjs for Claude, a PreToolUse hook that keeps the
// fork's tools and prompt cache identical to the session's; Codex's own read-only sandbox for Codex). A change the
// person wants goes to the main conversation, by them.
//
// Closed, it leaves one line in the session's thread (SideNotes): what was said there, in a sentence. Never sent to
// the agent.
import fs from 'node:fs'
import { stateReadEvidence, type InlineStateRead } from './inline-state.ts'
import { redactToolText } from './codex-command-details.ts'
import { codexQuotaScope } from './quota-event.ts'
import { SideTurnFailure } from './side-turn-failure.ts'
export { SideTurnFailure } from './side-turn-failure.ts'
import path from 'node:path'
import { spawn } from 'node:child_process'
import type { Message } from '../shared/api.ts'
import { quoteLine, type ForkAnswer, type ForkHooks, type SideTalk } from './side-talks.ts'
import { nowLine } from './boss-live.ts'

export const GUARD = path.join(import.meta.dirname, 'side-guard.mjs')
const flat = (s: string) => s.replace(/\s+/g, ' ').trim()
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** Claude Code's settings for the fork: the guard before every tool call. */
export const guardSettings = (node = process.execPath, guard = GUARD) =>
  JSON.stringify({ hooks: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: `'${node}' '${guard}'`, timeout: 10 }] }] } })

/** The fork of a Claude Code session, one message, nothing kept. Its tools and prompt stay the session's (the guard is
 *  a hook, not a tool list), so the long prefix comes from the session's prompt cache. */
export function claudeForkArgs(o: { session: string; model?: string; effort?: string }): string[] {
  return ['claude', '-p', '--resume', o.session, '--fork-session', '--no-session-persistence', '--permission-mode', 'default', '--settings', guardSettings(),
    ...(o.model ? ['--model', o.model] : []), ...(o.effort ? ['--effort', o.effort] : [])]
}

/** The fork of a Codex session: read-only sandbox, never an approval to wait for, nothing kept; the message on stdin. */
export function codexForkArgs(o: { session: string; model?: string }): string[] {
  return ['codex', 'exec', 'fork', o.session, '--ephemeral', '--json', '--skip-git-repo-check', '-c', 'sandbox_mode="read-only"', '-c', 'approval_policy="never"',
    ...(o.model ? ['-m', o.model] : []), '-']
}

/** What the fork reads: where it is, what it may do, the talk so far, the person's message. */
export function sessionBrief(talk: SideTalk, text: string, title?: string, now = Date.now()): string {
  const said = talk.turns.filter((x) => !x.kind).slice(0, -1).slice(-16)
  return [
    `[weevils side talk${title ? ` beside « ${clip(flat(title), 80)} »` : ''}] The person opened a side talk beside this conversation. You are a copy of this agent, forked from the conversation as it is right now and running at the same time as it: the main conversation keeps working on its own, and nothing you say here reaches it.`, // i18n-ignore: model context, never shown
    // The person's own clock (server/user-time.ts): this machine's may be UTC.
    `For the person it is now ${nowLine(now)}.`, // i18n-ignore: model context, never shown
    'Answer the person here, short and concrete, in the language they write in. Do not carry on with the main task. Look things up when it helps (files, git, logs, the web) and answer on what you found.', // i18n-ignore: model context, never shown
    'This side talk is read-only: the main conversation may be changing these same files right now, so edits, writes, commits, installs, messages and commands that change anything are refused here. When the person wants a change, say exactly what you would change; they can send it to the main conversation.', // i18n-ignore: model context, never shown
    quoteLine(talk, 'in this conversation'),
    said.length ? `The side talk so far:\n${said.map((x) => `${x.who === 'you' ? 'the person' : 'you'}: ${clip(x.text, 1500)}`).join('\n')}` : '', // i18n-ignore: model context, never shown
  ].filter(Boolean).join('\n\n') + `\n\nThe person, now: ${text}`
}

/** A tool call, in a few plain words, for the talk's « doing ». */
export function doingOf(name: string, input: Record<string, unknown>): string {
  const base = (v: unknown) => (typeof v === 'string' ? v.split('/').filter(Boolean).pop() ?? v : '')
  if (name === 'Read') return `reading ${base(input.file_path)}`.trim()
  if (name === 'Grep' || name === 'Glob') return 'searching the code'
  if (name === 'WebFetch' || name === 'WebSearch') return 'looking it up on the web'
  if (name === 'Task' || name === 'Agent') return 'asking a helper'
  if (name === 'Bash') {
    const c = flat(String(input.command ?? ''))
    const git = /\bgit\s+(?:-C\s+\S+\s+)?([a-z-]+)/.exec(c)?.[1]
    return git ? `reading git ${git}` : `running ${clip(c.split(' ').slice(0, 2).join(' '), 30)}`
  }
  return 'looking something up'
}

/** A Codex fork's JSONL events: its last message is the answer, each message the draft, each command the « doing ». */
export function readCodexEvents(lines: string[], hooks?: Pick<ForkHooks, 'draft' | 'doing'> & Partial<Pick<ForkHooks, 'started'>>): { text: string; completed: boolean; failed: boolean; errorKind?: string; errorCode?: string; error?: string; failure?: {index:number;text:string;kind?:string;code?:string;eventId?:string;turnId?:string}; fresh?: number; cached?: number } {
  let text = ''
  let completed = false
  let failed = false
  let error: string | undefined
  let errorKind: string | undefined
  let errorCode: string | undefined
  let failure: {index:number;text:string;kind?:string;code?:string;eventId?:string;turnId?:string}|undefined
  let usage: { input_tokens?: number; cached_input_tokens?: number } | undefined
  for (const [index,raw] of lines.entries()) {
    let e: { type?: string; id?:string; turn_id?:string; thread_id?: string; item?: { type?: string; text?: string; command?: string }; usage?: typeof usage; message?: string; error?: { message?: string; type?: string; code?: string } }
    try { e = JSON.parse(raw) } catch { continue }
    if (e.type === 'thread.started' && e.thread_id) hooks?.started?.(e.thread_id)
    else if ((e.type === 'item.completed'||e.type==='item.updated') && e.item?.type === 'agent_message' && e.item.text) { text = e.item.text.trim(); hooks?.draft(text) }
    else if (e.type === 'item.started' && e.item?.type === 'command_execution') hooks?.doing?.(doingOf('Bash', { command: String(e.item.command ?? '').replace(/^\S*sh -lc '?|'$/g, '') }))
    else if (e.type === 'turn.completed') { completed = true; usage = e.usage }
    else if (e.type === 'turn.failed' || e.type === 'error') {
      if(e.type==='turn.failed'&&!failed){failure={index,text:e.error?.message??e.message??'codex failed',kind:e.error?.type,code:e.error?.code,eventId:e.id,turnId:e.turn_id};failed=true}
      if(!failed){errorKind=e.error?.type;errorCode=e.error?.code;error=e.error?.message??e.message??'codex failed'}
    } // i18n-ignore: internal
  }
  if(failure){error=failure.text;errorKind=failure.kind;errorCode=failure.code}
  return { ...(failure?{failure}:{}),text, completed: completed && !error, failed, ...(errorKind ? { errorKind } : {}), ...(errorCode ? { errorCode } : {}), ...(error ? { error } : {}), ...(usage ? { fresh: usage.input_tokens, cached: usage.cached_input_tokens } : {}) }
}

/** One Codex fork, run to its end. */
export function runCodexFork(o: { args: string[]; cwd: string; env: NodeJS.ProcessEnv; prompt: string; hooks?: ForkHooks; timeoutMs?: number; launch?:{attemptRef:string;generation:string}; beforeInput?:()=>boolean; spawnFn?: typeof spawn }): Promise<ForkAnswer> {
  if(o.launch&&(!(o.args[1]==='exec'||o.args[1]==='--search'&&o.args[2]==='exec')||o.args.includes('fork')||o.args.includes('resume')))return Promise.reject(new Error('Unbound stateless inline launch')) // i18n-ignore: internal
  const t0 = Date.now()
  return new Promise((resolve, reject) => {
    const [bin, ...args] = o.args
    const child = (o.spawnFn ?? spawn)(bin, args, { cwd: o.cwd, env: o.env, stdio: ['pipe', 'pipe', 'pipe'] })
    const lines: string[] = []
    let buf = ''
    let stderr = ''
    child.stderr?.on('data', (d: Buffer) => { stderr = (stderr + String(d)).slice(-4096) })
    let lastChunkAt = t0
    const receivedAt:number[]=[]
    const reads:InlineStateRead[]=[]
    let nativeId: string | undefined
    const timer = setTimeout(() => { child.kill('SIGTERM'); reject(new SideTurnFailure('side turn timed out', readCodexEvents(lines).text, false)) }, o.timeoutMs ?? 15 * 60_000) // i18n-ignore: internal
    o.hooks?.stoppable?.(() => child.kill('SIGTERM'))
    child.stdout?.on('data', (d: Buffer) => {
      lastChunkAt = Date.now()
      buf += String(d)
      let i
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i)
        buf = buf.slice(i + 1)
        lines.push(line);receivedAt.push(lastChunkAt)
        try{const e=JSON.parse(line),item=e.item;if(e.type==='item.completed'&&item?.type==='mcp_tool_call'&&item.server==='weevils_state'&&item.tool==='read_state'&&!item.error){const read=stateReadEvidence(item.result?.content,lastChunkAt);if(read&&reads.length<8)reads.push({...read,...(item.id?{eventId:String(item.id)}:{})})}}catch{/* non-JSON or unrelated native event */}
        readCodexEvents([line], { draft: (words) => o.hooks?.draft(words), doing: o.hooks?.doing, started: (id) => { nativeId = id; o.hooks?.started(id) } })
      }
    })
    child.on('error', (e) => { clearTimeout(timer); reject(e) })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      if (buf.trim()){lines.push(buf);receivedAt.push(lastChunkAt)}
      const r = readCodexEvents(lines)
      const exit={event:'close' as const,at:Date.now(),code,signal,...(nativeId?{nativeId}:{}),...(o.launch??{})}
      try{o.hooks?.closed?.(exit)}catch{/* owned lifecycle callback must stay contained */}
      if (code !== 0 || !r.completed || r.error || !r.text) {
        const f=r.failure,at=f?receivedAt[f.index]:undefined,scope=codexQuotaScope(f?.code)
        return reject(new SideTurnFailure(r.error ?? (stderr.trim() ? redactToolText(stderr.trim(), 1000) : 'side turn ended without terminal completion'),r.text,r.failed,f&&at?{engine:'codex',at,kind:f.kind,code:f.code,...(scope?{...scope,evidence:{kind:'codex-usage-limit',eventId:f.eventId??`${o.launch?.attemptRef??nativeId}:${f.index}`,at,turnId:f.turnId,code:f.code}}:{})}:undefined,exit)) // i18n-ignore: internal
      }
      resolve({exit,...(reads.length?{reads}:{}),text:r.text,ms:Date.now()-t0,...(r.fresh!==undefined?{fresh:r.fresh}:{}),...(r.cached!==undefined?{cached:r.cached}:{})})
    })
    child.stdin?.on('error', () => undefined)
    if(o.launch&&(!o.hooks?.owns?.()||o.beforeInput&&!o.beforeInput())){child.kill('SIGTERM');clearTimeout(timer);reject(new SideTurnFailure('inline ownership revoked before input','',false));return} // i18n-ignore: internal
    child.stdin?.end(o.prompt)
  })
}

/** The short summarizer's instructions for a session's side talk: one sentence, for the session's thread. */
export function sessionFoldPrompt(t: SideTalk, title?: string): string {
  const said = t.turns.filter((x) => !x.kind).map((x) => `${x.who === 'you' ? 'PERSON' : 'AGENT'}: ${clip(x.text, 2000)}`).join('\n')
  return `A side talk beside a coding conversation${title ? ` (« ${clip(flat(title), 80)} »)` : ''} just closed: the person asked a forked copy of the agent questions while the main conversation kept working. Write one plain sentence, under 25 words, in the talk's language: what was asked and what came out of it. Answer with that sentence only.${t.quote ? `\n\nIt started on: « ${clip(t.quote, 600)} »` : ''}\n\n${said}` // i18n-ignore: model context, never shown
}

// ------------------------------------------------------------------ the lines left in the sessions' threads

export interface SideNote { session: string; talk: string; at: number; text: string; topic?: string }
const KEEP_PER_SESSION = 40

/** The closed side talks' lines, per session: kept on disk, shown in the session's thread at their time. */
export class SideNotes {
  private notes: SideNote[] = []
  private readonly file: string
  private readonly changed: () => void
  constructor(file: string, changed: () => void = () => undefined) {
    this.file = file
    this.changed = changed
    try {
      const v = JSON.parse(fs.readFileSync(file, 'utf8')) as SideNote[]
      if (Array.isArray(v)) this.notes = v.filter((x) => x && typeof x.session === 'string' && typeof x.text === 'string')
    } catch { /* first run */ }
  }

  add(n: SideNote) {
    if (!n.text.trim() || this.notes.some((x) => x.talk === n.talk)) return
    this.notes.push({ ...n, text: clip(flat(n.text), 300) })
    const mine = this.notes.filter((x) => x.session === n.session)
    if (mine.length > KEEP_PER_SESSION) { const drop = new Set(mine.slice(0, mine.length - KEEP_PER_SESSION)); this.notes = this.notes.filter((x) => !drop.has(x)) }
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.notes, null, 1))
    fs.renameSync(`${this.file}.tmp`, this.file)
    this.changed()
  }

  /** The thread with its side talks' lines, each at its time (role event: never a message to or from the agent). */
  attach(session: string, messages: Message[]): Message[] {
    const mine = this.notes.filter((x) => x.session === session)
    if (!mine.length) return messages
    const out = [...messages]
    for (const n of mine) {
      const m: Message = { id: `aside:${n.talk}`, role: 'event', text: n.text, at: n.at, aside: { talk: n.talk, ...(n.topic ? { topic: n.topic } : {}) } }
      const i = out.findIndex((x) => x.at > n.at)
      if (i < 0) out.push(m)
      else out.splice(i, 0, m)
    }
    return out
  }
}
