#!/usr/bin/env node
// Structured Claude session (WEEVILS_STRUCTURED=1, new sessions only). Runs inside the session's tmux pane, so tmux stays
// the registry and the session outlives weevilsd restarts. It owns `claude -p --input-format stream-json` and:
//  - takes orders from weevilsd on a unix socket (<dir>/<name>.sock), one JSON line per request:
//      {op:'send', text, effort?}  {op:'interrupt'}  {op:'answer', choice:<option id>}  {op:'model', model}  {op:'state'}
//  - writes its state to <dir>/<name>.json at every change (working, the open question, queued messages);
//  - prints a readable log in the pane (what `screen` shows), never something weevils has to parse.
// When claude exits, the pump exits with its code and the tmux session closes like an ordinary one.
// Usage: node claude-pump.mjs <dir> <name> <first-message-file|-> -- claude <args…>
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import crypto from 'node:crypto'
import {captureClaudeQuotaEvent} from './quota-event.ts'

const [dir, name, firstFile, sep, ...cmd] = process.argv.slice(2)
if (!dir || !name || sep !== '--' || !cmd.length) { console.error('usage: claude-pump <dir> <name> <first|-> -- claude …'); process.exit(2) }
fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
const sockPath = path.join(dir, `${name}.sock`)
const stateFile = path.join(dir, `${name}.json`)
const sessionId = cmd[cmd.indexOf('--session-id') + 1] || cmd[cmd.indexOf('--resume') + 1] || ''
/** WEEVILS_PUMP_ONESHOT=1: a single message, then claude ends (weevboss's turn started ahead, server/boss-warm.ts). */
const ONESHOT = process.env.WEEVILS_PUMP_ONESHOT === '1'
let sent = 0
let inputAt=0,quotaEvent=null

/** A turn ended and the next one has not started. */
let ended = false
/** The moment given to the next turn to start before a list of waiting messages is known to be empty. */
let settle
// waiting: the messages written to Claude's input while a turn runs, in order: it reads them one turn after the other.
const state = { pid: process.pid, sessionId, ready: false, working: false, queued: 0, waiting: [], question: null, exited: null, at: Date.now() }
/** With --include-partial-messages: the words of the text block being written, in state.draft (at most every 150 ms). */
const DRAFTS = cmd.includes('--include-partial-messages')
let draftSaved = 0
let draftTimer = null
function saveDraft() {
  const wait = 150 - (Date.now() - draftSaved)
  if (wait > 0) { draftTimer ??= setTimeout(() => { draftTimer = null; saveDraft() }, wait); return }
  draftSaved = Date.now()
  save()
}
/** Control requests waiting for Claude Code's answer (an effort switch before a message). */
const answered = new Map()
function save() {
  state.at = Date.now()
  const tmp = stateFile + '.tmp'
  try { fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 }); fs.renameSync(tmp, stateFile) } catch { /* disk full: memory still answers {op:'state'} */ }
}
const log = (s) => process.stdout.write(s.replace(/\s+$/, '') + '\n')

const child = spawn(cmd[0], cmd.slice(1), { stdio: ['pipe', 'pipe', 'inherit'], env: process.env })
const write = (o) => { if (child.stdin.writable) child.stdin.write(JSON.stringify(o) + '\n') }
const userMessage = (text) => {if(ONESHOT){inputAt=Date.now();quotaEvent=null}write({ type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null, session_id: sessionId })}

/** Pending permission/question: the claude request, and for AskUserQuestion the answers collected so far. */
let pending = null
/** Started without permission prompts (the person's choice, server/agent-launch.ts): a tool Claude asks about anyway is
 *  allowed here, never left waiting for a tap. Its own questions (AskUserQuestion) and a plan to approve still go to
 *  the person. */
const allowAll = cmd.includes('--dangerously-skip-permissions')
const PERSON_TOOLS = new Set(['AskUserQuestion', 'ExitPlanMode'])
function ask(m) {
  const input = m.request.input ?? {}
  const tool = m.request.tool_name
  if (allowAll && !PERSON_TOOLS.has(tool)) {
    log(`· ${tool} allowed (permission prompts are off)`)
    write({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { behavior: 'allow', updatedInput: input } } })
    return
  }
  if (tool === 'AskUserQuestion' && Array.isArray(input.questions) && input.questions.length) {
    pending = { requestId: m.request_id, input, tool, index: 0, answers: {} }
  } else pending = { requestId: m.request_id, input, tool }
  showQuestion()
}
function showQuestion() {
  if (!pending) { state.question = null; save(); return }
  if (pending.tool === 'AskUserQuestion') {
    const q = pending.input.questions[pending.index]
    state.question = { id: `${pending.requestId}:${pending.index}`, name: 'choice', question: q.question, options: (q.options ?? []).map((o, i) => ({ id: `q:${pending.requestId}:${pending.index}:${i}`, label: o.label })) }
  } else {
    const detail = pending.input.command ?? pending.input.file_path ?? pending.input.url ?? undefined
    state.question = {
      id: pending.requestId, name: 'permission', question: `Allow ${pending.tool}?`, ...(detail ? { detail: String(detail).slice(0, 400) } : {}),
      options: [{ id: `q:${pending.requestId}:allow`, label: 'Yes' }, { id: `q:${pending.requestId}:deny`, label: 'No' }],
    }
  }
  log(`? ${state.question.question}${state.question.options.map((o) => `\n   - ${o.label}`).join('')}`)
  save()
}
function reply(response) {
  write({ type: 'control_response', response: { subtype: 'success', request_id: pending.requestId, response } })
  pending = null
  showQuestion()
}
/** An answer from the app (an option id) or, with text, words typed while a question is open. */
function answer(choice, text) {
  if (!pending) throw new Error('no question')
  if (pending.tool === 'AskUserQuestion') {
    const q = pending.input.questions[pending.index]
    let value = text
    if (choice !== undefined) {
      const [, rid, qi, oi] = String(choice).split(':')
      if (rid !== pending.requestId || Number(qi) !== pending.index || !q.options?.[Number(oi)]) throw new Error('question gone')
      value = q.options[Number(oi)].label
    }
    pending.answers[q.question] = value
    if (++pending.index < pending.input.questions.length) return showQuestion()
    log(`> ${Object.values(pending.answers).join(', ')}`)
    return reply({ behavior: 'allow', updatedInput: { ...pending.input, answers: pending.answers } })
  }
  const [, rid, verdict] = String(choice ?? '').split(':')
  if (text !== undefined) { log('> no (answered by a message)'); return reply({ behavior: 'deny', message: `The user declined and said: ${text}` }) }
  if (rid !== pending.requestId || !['allow', 'deny'].includes(verdict)) throw new Error('question gone')
  log(`> ${verdict}`)
  reply(verdict === 'allow' ? { behavior: 'allow', updatedInput: pending.input } : { behavior: 'deny', message: 'The user declined.' })
}

let buf = ''
let initId = null
child.stdout.on('data', (d) => {
  buf += d
  let i
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1)
    let m
    try { m = JSON.parse(line) } catch { continue }
    if (m.type === 'control_response' && answered.has(m.response?.request_id)) { answered.get(m.response.request_id)(); answered.delete(m.response.request_id) }
    if (m.type === 'control_response' && m.response?.request_id === initId) { state.ready = true; save(); log('· ready') }
    else if (m.type === 'stream_event') {
      const e = m.event
      if (DRAFTS && e?.type === 'content_block_start' && e.content_block?.type === 'text') { state.draft = ''; }
      else if (DRAFTS && e?.type === 'content_block_delta' && e.delta?.type === 'text_delta' && e.delta.text) { state.draft = (state.draft ?? '') + e.delta.text; saveDraft() }
    }
    else if(m.type==='rate_limit_event'){
      if(ONESHOT&&m.session_id===sessionId)quotaEvent=captureClaudeQuotaEvent(m,sessionId,inputAt,Date.now())
    }
    else if (m.type === 'system' && m.subtype === 'init') {
      // A turn starts right after another ended: it is the oldest message that waited.
      if (ended && state.waiting.length) { state.waiting.shift(); state.queued = state.waiting.length; state.working = false }
      ended = false
      clearTimeout(settle)
      if (!state.working) { state.working = true; save() }
    }
    else if (m.type === 'assistant') {
      for (const c of m.message?.content ?? []) {
        if (c.type === 'text' && c.text.trim()) log(c.text)
        else if (c.type === 'tool_use') log(`· ${c.name} ${JSON.stringify(c.input ?? {}).slice(0, 100)}`)
      }
    } else if (m.type === 'result') {
      if (ONESHOT) state.result = { at: Date.now(), success: m.is_error === false, failed: m.is_error === true, kind: m.subtype, text: String(m.is_error ? (m.errors ?? m.result ?? '') : '').slice(0, 500),...(m.is_error===true&&m.session_id===sessionId&&typeof m.uuid==='string'&&quotaEvent?{quotaEvent:{...quotaEvent,resultId:m.uuid}}:{}) }
      // A turn ended: the oldest message that waited is the next turn (it leaves the list when that turn starts).
      ended = true
      state.working = false; state.queued = state.waiting.length; delete state.draft; save()
      // No turn follows: nothing was waiting after all (read inside the turn that just ended, or with another one).
      clearTimeout(settle)
      settle = setTimeout(() => { if (ended && state.waiting.length) { state.waiting = []; state.queued = 0; save() } }, 4000)
      log(`· done${m.is_error ? ' (error)' : ''}`)
      // One-shot (a weevboss turn started ahead of its message, server/boss-warm.ts): one message, one reply, then
      // claude exits like a `claude -p` run and the pane closes.
      if (ONESHOT) child.stdin.end()
    } else if (m.type === 'control_request' && m.request?.subtype === 'can_use_tool') ask(m)
    else if (m.type === 'control_cancel_request' && pending?.requestId === m.request_id) { pending = null; showQuestion() }
  }
})

/** A control request; resolves on Claude Code's answer or after `ms`. */
function control(request, ms) {
  const id = crypto.randomUUID()
  return new Promise((resolve) => {
    const t = setTimeout(() => { answered.delete(id); resolve() }, ms)
    answered.set(id, () => { clearTimeout(t); resolve() })
    write({ type: 'control_request', request_id: id, request })
  })
}

/** `effort`: switch the effort first (small talk in a turn started at a higher one), the message once it is acknowledged. */
function send(text, effort) {
  if (pending) return answer(undefined, text) // a message while a question is open is its answer
  if (ONESHOT && sent++) throw new Error('one message only')
  // (Between a turn's end and the next one's start, a message that waited is about to be read: this one is behind it.)
  if (state.working || (ended && state.waiting.length)) state.waiting.push({ text: text.slice(0, 4000), at: Date.now() })
  // Sent at rest: it is read at once, so nothing can still be waiting.
  else state.waiting = []
  state.queued = state.waiting.length
  state.working = true
  save()
  log(`> ${text.replace(/\s+/g, ' ').slice(0, 200)}${effort ? ` (effort ${effort})` : ''}`)
  if (effort) void control({ subtype: 'apply_flag_settings', settings: { effortLevel: effort } }, 2000).then(() => userMessage(text))
  else userMessage(text)
}

const serve = (c) => {
  let input = ''
  c.on('data', (d) => {
    input += d
    const i = input.indexOf('\n')
    if (i < 0) return
    let req
    try { req = JSON.parse(input.slice(0, i)) } catch { return c.end(JSON.stringify({ ok: false, error: 'bad request' }) + '\n') }
    try {
      if (req.op === 'send' && typeof req.text === 'string' && req.text.trim()) send(req.text, typeof req.effort === 'string' && /^[a-z]+$/.test(req.effort) ? req.effort : undefined)
      else if (req.op === 'interrupt') { write({ type: 'control_request', request_id: crypto.randomUUID(), request: { subtype: 'interrupt' } }); log('· interrupted') }
      else if (req.op === 'answer') answer(req.choice)
      else if (req.op === 'model' && typeof req.model === 'string') write({ type: 'control_request', request_id: crypto.randomUUID(), request: { subtype: 'set_model', model: req.model } })
      else if (req.op !== 'state') throw new Error('unknown op')
      c.end(JSON.stringify({ ok: true, state }) + '\n')
    } catch (e) { c.end(JSON.stringify({ ok: false, error: e.message, state }) + '\n') }
  })
  c.on('error', () => undefined)
}
let server = net.createServer(serve)
try { fs.unlinkSync(sockPath) } catch { /* first start */ }
server.listen(sockPath, () => fs.chmodSync(sockPath, 0o600))

// Self-healing: if something removes this pump's files while it runs (on 21/11 a tmux listing that timed out under load
// made weevilsd forget every live pump, and seven sessions stopped receiving), the pump puts them back within seconds
// instead of running on unreachable. close() unlinks the path, so the old server is closed before the new one binds.
let healing = false
function heal() {
  if (healing || state.exited) return
  if (!fs.existsSync(stateFile)) save()
  if (fs.existsSync(sockPath)) return
  healing = true
  try { server.close() } catch { /* already closed */ }
  server = net.createServer(serve)
  server.on('error', (e) => { healing = false; log(`· socket not restored: ${e.message}`) })
  server.listen(sockPath, () => { healing = false; try { fs.chmodSync(sockPath, 0o600) } catch { /* gone again: next check */ } log('· socket restored') })
}
setInterval(heal, Number(process.env.WEEVILS_PUMP_HEAL_MS) || 3000).unref()

function stop(code) {
  state.exited = { code, at: Date.now() }; state.working = false; state.ready = false; save()
  try { server.close(); fs.unlinkSync(sockPath) } catch { /* already gone */ }
  process.exit(code ?? 0)
}
child.on('exit', (code, signal) => { log(`· claude exited (${code ?? signal})`); if (!ONESHOT) stop(code ?? 1) })
child.on('close', (code, signal) => { if (ONESHOT) { state.closed = { event: 'close', at: Date.now(), pid: child.pid, code, signal }; stop(code ?? 1) } })
child.on('error', (e) => { log(`· claude did not start: ${e.message}`); if (!ONESHOT) stop(127) })
for (const sig of ['SIGHUP', 'SIGTERM', 'SIGINT']) process.on(sig, () => { child.kill('SIGTERM'); setTimeout(() => stop(0), 3000).unref() })

initId = crypto.randomUUID()
write({ type: 'control_request', request_id: initId, request: { subtype: 'initialize', hooks: null } })
save()
if (firstFile && firstFile !== '-') {
  try { const text = fs.readFileSync(firstFile, 'utf8'); fs.unlinkSync(firstFile); if (text.trim()) send(text) } catch (e) { log(`· first message unreadable: ${e.message}`) }
}
