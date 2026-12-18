import { searchQueries } from './search-activity.ts'
import { commandDetails, toolOutputDetails, callDetails, commandSummaries, redactToolText } from './codex-command-details.ts'
import { USAGE_LIMIT } from './usage-limit.ts'
import { codexToolLabel, codexToolKinds } from './codex-tool-label.ts'
// Lecture incrémentale des transcripts Claude Code (~/.claude/projects) et Codex (~/.codex/sessions).
// Formats non documentés : on lit ce qui est utile et on ignore le reste sans jamais planter.

import fs from 'node:fs'
import path from 'node:path'
import type { Message, Subagent, Tool } from '../shared/api.ts'
import { tr } from './i18n.ts'
import { OLDER_SAID, pageBefore, type Before } from './older.ts'
import M from './i18n/transcripts.ts'
import { authorName, parseSigned } from './authors.ts'
import { plainAgentText } from './connector/plain.ts'
import { backgroundOf, bgLine, emptyBg, procInfo as procInfoOf, type BgState, type ProcInfo } from './background.ts'

export interface Transcript {
  id: string
  tool: Tool
  file: string
  cwd: string
  branch?: string
  /** Titre automatique de l'outil (ai-title). */
  title?: string
  /** Titre choisi par l'utilisateur dans l'outil (/rename) : prime sur tout. */
  customTitle?: string
  firstPrompt?: string
  originator?: string
  /** A fork may embed its parent's session_meta after its own header. */
  codexOwner?: string
  codexTurn?: string
  searches?: import('../shared/api.ts').SearchActivity[]
  codexEndedAt?: number
  /** claude -p (entrypoint sdk-*) : un appel ponctuel d'un script, pas une session de travail. */
  headless?: boolean
  openedAt: number
  lastActivityAt: number
  workStartedAt: number | null
  /** Dernier état lu dans le fil. */
  phase: 'working' | 'idle'
  /** claude: when the person last stopped a turn (Escape, the stop sign: « [Request interrupted by user… »). The turn is
   *  over then, though no Stop hook comes: a hook older than this never says it still works. */
  stoppedAt?: number
  /** claude: each time the person stopped a turn (the last few): the thread shows a quiet « Stopped » line there. */
  stops?: number[]
  /** Le dernier tour s'est arrêté sur une erreur (limite d'usage, connexion expirée, erreur d'API, compaction ratée) :
   *  la session n'a pas fini son travail. Effacé dès que le fil repart (nouveau message, nouvelle réponse). */
  stopError?: StopError
  messages: Message[]
  /** Incoming bridge message IDs to source threads, for attribution after every source has been scanned. */
  delegationSources?: Map<string, string>
  delegationTexts?: Map<string, string>
  /** When the session's own commands wrote to git (a commit, a cherry-pick, a rebase…), the last few, each from its
   *  call to its result: the work a result card is about (server/foryou-live.ts). */
  gitWrites?: { from: number; to: number }[]
  /** Sous-agents, étapes de workflow et commandes d'arrière-plan (server/background.ts), récents et finis compris. */
  subagents: Subagent[]
  /** claude : ce que le fil dit du travail d'arrière-plan (lancements, fins annoncées, bilans de fin de tour). */
  bg?: BgState
  /** Interne : offset de lecture et ligne incomplète. */
  offset: number
  partial: string
  lastAssistantId?: string
  /** Modèle vu dans la dernière réponse (claude) ou le dernier turn_context (codex). */
  model?: string
  /** codex : approval_policy du dernier turn_context. */
  approval?: string
  /** claude : effort de la dernière requête (output_config.effort). */
  effort?: string
  /** Messages mis en file pendant que l'agent travaille, pas encore repris comme messages de l'utilisateur. */
  queued: { key: string; at: number }[]
  /** Claude Code's own queue, as its file tells it (« queue-operation » lines): what was put in it while the agent
   *  worked and has not been taken out yet, in order. `m`: the message as the thread will show it (none: a line that is
   *  not a message, e.g. a background task's notification; it is counted so that what leaves the queue stays in step). */
  inQueue?: { text: string; at: number; m?: Message }[]
  /** The words of the entry the last queue line took out, until the line that writes it in the thread is read. */
  lastOut?: string
  /** How many messages are kept (MAX_MESSAGES when absent). The weevbook's comparison reads a whole session. */
  maxMessages?: number
  /** A whole file read for the older part of its thread (TranscriptStore.older): its messages keep the ids the live
   *  store gives them (an assistant's id counts at most MAX_MESSAGES messages before it). */
  liveIds?: boolean
}

export interface StopError {
  at: number
  reason: 'quota' | 'auth' | 'api'
  text: string
}

/** Classe une erreur qui arrête un tour : limite d'usage, connexion, ou le reste. */
export function stopErrorOf(at: number, kind: unknown, text: string): StopError {
  const k = typeof kind === 'string' ? kind : ''
  const reason = /rate_limit|quota|usage|billing/i.test(k) || USAGE_LIMIT.test(text)
    ? 'quota'
    : /auth|permission/i.test(k) || /authenticat|\/login|oauth|logged out|login expired/i.test(text)
      ? 'auth'
      : 'api'
  return { at, reason, text: text.replace(/\s+/g, ' ').trim().slice(0, 200) }
}

const MAX_MESSAGES = 400
const pidAlive = (pid: number | undefined): boolean => {
  if (!pid) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'
  }
}
/** Un texte dicté ou collé arrive enveloppé dans <pasted_content id="…">…</pasted_content> : on garde le dedans. */
export const unwrapPasted = (text: string) => text.replace(/<pasted_content\b[^>]*>/g, '').replace(/<\/pasted_content>/g, '').trim()
/** A message put in a session's input, as its thread shows it: the person's, or the agent's that signed it. */
export const signedMessage = (id: string, raw: string, at: number): Message => userMsg(id, raw, at)
/** Claude Code hands an agent several messages that waited while it worked as ONE turn, one after the other: each
 *  signed « [from:…] » line starts a message of its own, so each shows as its own bubble under its own name. */
const NEXT_SIGNED = /\n+(?=\[(?:from:[a-z0-9_-]{1,32}(?:;thread:[a-z0-9_-]{1,100})?|weevils)\][ \t])/i
export function signedParts(raw: string): string[] {
  // Never inside a hidden ⟦weevils …⟧ block: what weevboss is given to read (its view of the thread quotes earlier
  // signed messages word for word) is not a message, and stays with the one it came with.
  const hidden: [number, number][] = []
  for (let i = raw.indexOf('⟦'); i >= 0; i = raw.indexOf('⟦', i + 1)) {
    const end = raw.indexOf('⟧', i)
    hidden.push([i, end < 0 ? raw.length : end])
    if (end < 0) break
    i = end
  }
  const cuts: number[] = []
  const re = new RegExp(NEXT_SIGNED.source, 'gi')
  for (let m = re.exec(raw); m; m = re.exec(raw)) if (!hidden.some(([a, b]) => m!.index > a && m!.index < b)) cuts.push(m.index)
  const parts: string[] = []
  let from = 0
  for (const at of cuts) {
    parts.push(raw.slice(from, at))
    from = at
  }
  parts.push(raw.slice(from))
  return parts.map((p) => p.replace(/^\n+/, '')).filter((p) => p.trim())
}
// A literal quotation may look like several legacy signed messages. Keep its
// provider boundary in memory only, never on a serialized public Message.
const inputParts = new WeakMap<Message, { id: string; raw: string; turn?: string }>()
export const originalInput = (message: Message) => inputParts.get(message)
function pushUser(t: Transcript, id: string, raw: string, at: number, turn?: string) {
  // Unwrapped first: a signed message pasted by weevils (send-keys → <pasted_content>) is one message, not an empty
  // bubble for the wrapper's opening tag and then the message.
  const input = { id, raw: unwrapPasted(raw), turn }
  const parts = signedParts(input.raw)
  parts.forEach((part, i) => {
    const m = userMsg(i ? `${id}-${i}` : id, part, at)
    if (turn || parts.length > 1 || m.role === 'orchestrator') inputParts.set(m, input)
    push(t, m)
  })
}
function userMsg(id: string, raw: string, at: number): Message {
  const text = unwrapPasted(raw)
  // Signé « [from:<id>] » (ou l'ancien « [weevils] ») : écrit par weevboss ou un agent externe, pas par l'utilisateur.
  // A connected agent's older notice reads as it would be written today (connector/plain.ts).
  const signed = parseSigned(text)
  return signed ? { id, role: 'orchestrator', author: signed.author, ...(signed.sourceThreadId ? {sourceThreadId:signed.sourceThreadId} : {}), text: plainAgentText(signed.text), at, ...(['codex','claude','agent'].includes(signed.author) ? {coordination:true} : {}) } : { id, role: 'user', text, at }
}
/** Only the bridge's deliberate human input, never arbitrary tool output or system context. */
export function delegationInput(raw: unknown): { source: string; text: string } | null {
  if (typeof raw !== 'string') return null
  const match = /^\s*<codex_delegation>\s*<source_thread_id>([a-zA-Z0-9_-]{1,100})<\/source_thread_id>\s*<input>([\s\S]*)<\/input>\s*<\/codex_delegation>\s*$/.exec(raw)
  if (!match) return null
  const text = match[2].replace(/&(?:lt|gt|amp|quot|apos);/g, (v) => ({ '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&apos;': "'" })[v]!).trim()
  return text ? { source: match[1], text } : null
}
function delegatedMessage(t: Transcript, item: any, at: number): boolean {
  const bridge = item?.namespace === 'codex_tui' && item?.name === 'send_message_to_thread'
    || ['codex_tui.send_message_to_thread', 'mcp__codex_tui__send_message_to_thread'].includes(item?.name)
  if (!bridge) return false
  const input = delegationInput(item.output)
  if (!input) return false
  const id = item.id ?? item.call_id ?? `delegation-${input.source}-${at}`
  // Codex persists both response_item and item_completed for the same incoming message.
  if (t.messages.some((m) => m.id === id)) return true
  const signed = parseSigned(unwrapPasted(input.text))
  touch(t, at)
  t.firstPrompt ??= input.text
  push(t, { ...(signed?.author==='weevboss'?{}:{coordination:true}), sourceThreadId:input.source, id, role: 'orchestrator', author: signed?.author ?? 'codex', text: signed?.text ?? unwrapPasted(input.text), at })
  ;(t.delegationSources ??= new Map()).set(id, input.source)
  ;(t.delegationTexts ??= new Map()).set(id, unwrapPasted(input.text))
  return true
}
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()
/** Bruit : balises système (command-name, local-command-stdout, system-reminder…), interruptions, caveats. Un bloc collé n'en est pas. */
/** Claude Code's own line when the person stopped the turn (Escape, the stop sign), with or without a tool under way. */
const STOPPED = /^\[Request interrupted by user/
/** The turn was stopped by the person: over now (Claude Code writes no end_turn and fires no Stop hook). */
function stopped(t: Transcript, at: number) {
  t.phase = 'idle'
  t.workStartedAt = null
  t.stoppedAt = at
  if (t.stops?.at(-1) !== at) t.stops = [...(t.stops ?? []), at].slice(-STOPS_KEPT)
}
const STOPS_KEPT = 20

/** A thread with a quiet « Stopped » line (role event, never sent to the agent) at each time the person stopped a turn. */
export function weaveStops(messages: Message[], stops: readonly number[] | undefined): Message[] {
  if (!stops?.length || !messages.length) return messages
  const out = [...messages]
  for (const at of stops) {
    // Before the thread's first message: a stop with nothing to stop in what is shown, left out.
    if (at < out[0].at) continue
    const m: Message = { id: `stop:${at}`, role: 'event', text: '', at, stopped: true }
    const i = out.findIndex((x) => x.at > at)
    if (i < 0) out.push(m)
    else out.splice(i, 0, m)
  }
  return out
}
const isNoise = (text: string) => {
  const t = unwrapPasted(text)
  return !t || /^</.test(t) || /^\[Request interrupted by user/.test(t) || t.startsWith('Caveat:') || /^#?\s*AGENTS\.md instructions/i.test(t) || t.includes('<INSTRUCTIONS>')
}

/** Ligne qui remet une <task-notification> à l'agent : mise en file, ou message « user » qui la porte. */
const notifies = (o: any): boolean => {
  if (o.type === 'queue-operation') return o.operation === 'enqueue' && typeof o.content === 'string' && o.content.includes('<task-notification>')
  if (o.type !== 'user') return false
  const c = o.message?.content
  if (typeof c === 'string') return c.includes('<task-notification>')
  return Array.isArray(c) && c.some((p: any) => p?.type === 'text' && typeof p.text === 'string' && p.text.includes('<task-notification>'))
}

const queueKey = (text: string) => unwrapPasted(text).replace(/\s+/g, ' ').slice(0, 200)
/** Le message repris par l'agent était en file : on le retire de la file (il est déjà dans le fil). */
function dequeue(t: Transcript, text: string): boolean {
  const k = queueKey(text)
  const i = t.queued.findIndex((q) => q.key === k)
  if (i < 0) return false
  t.queued.splice(i, 1)
  return true
}

/** The messages that wait in the agent's own queue, in the order it will read them (Message.queued). */
export const waitingOf = (t: Transcript): Message[] => (t.inQueue ?? []).flatMap((q) => (q.m ? [q.m] : []))

/** A « queue-operation » line of Claude Code: a message enters its queue (sent while it works), or leaves it (taken
 *  as the next turn: « dequeue », the oldest; taken inside the turn under way or withdrawn: « remove », told by its words). */
function queueOp(t: Transcript, o: any, at: number) {
  const q = (t.inQueue ??= [])
  if (o.operation === 'enqueue') {
    const text = typeof o.content === 'string' ? o.content : ''
    const shown = !!text.trim() && !isNoise(text) && !/^\/[a-z][\w:-]*(\s|$)/i.test(text.trim())
    q.push({ text, at, ...(shown ? { m: { ...userMsg(`${t.id}-q${at}-${q.length}`, text, at), queued: true as const } } : {}) })
    return
  }
  if (o.operation === 'dequeue') return void (t.lastOut = q.shift()?.text)
  if (o.operation === 'remove') {
    // Told by its words. Not found: the line that wrote it in the thread came first and already took it out
    // (Claude Code writes the two in either order); never another message in its place.
    const i = typeof o.content === 'string' ? q.findIndex((x) => x.text === o.content) : -1
    if (i >= 0) t.lastOut = q.splice(i, 1)[0].text
    return
  }
  // The whole queue put back in the box, or dropped (« popAll », whatever a later version names it): nothing waits.
  if (typeof o.operation === 'string' && /all|clear/i.test(o.operation)) q.length = 0
}
/** A message of the person is in the thread: whatever still waits with the same words has been read with it (several
 *  queued messages can be taken as one). */
function taken(t: Transcript, text: string) {
  const k = queueKey(text)
  // The one that just left the queue, now written in the thread: already counted (another with the same words stays).
  const out = t.lastOut
  t.lastOut = undefined
  if (!t.inQueue?.length || (out !== undefined && queueKey(out) === k)) return
  // Its own entry (the thread's line came before the queue's): that one, once.
  const own = t.inQueue.findIndex((q) => !!q.m && queueKey(q.text) === k)
  if (own >= 0) return void t.inQueue.splice(own, 1)
  // Several read as one: each of them is in these words.
  t.inQueue = t.inQueue.filter((q) => !q.m || !` ${k} `.includes(` ${queueKey(q.text)} `))
}

function push(t: Transcript, m: Message) {
  t.messages.push(m)
  const max = t.maxMessages ?? MAX_MESSAGES
  if (t.messages.length > max) t.messages.splice(0, t.messages.length - max)
}

/** Claude tools whose result is worth a look (a command's output, what a search found), not a file's whole content. */
/** A command that writes to git's history: a commit, or what makes one (cherry-pick, rebase, merge, revert, am, pull). */
const GIT_WRITE = /\bgit\b[^\n|;&]*?\s(?:commit|cherry-pick|rebase|merge|revert|am|pull)\b/
const WRITES_KEPT = 24
/** Notes when a command of the session wrote to git: from its call to its result. The commits made in the repository
 *  in that time are its work (server/foryou-live.ts), whatever folder it worked in and however quiet the command. */
export function noteGitWrite(t: Transcript, commands: string[] | undefined, from: number, to: number) {
  if (!from || !to || to < from || !commands?.some((c) => GIT_WRITE.test(c))) return
  t.gitWrites = [...(t.gitWrites ?? []), { from, to }].slice(-WRITES_KEPT)
}
const KEEPS_RESULT = /^(Bash|Grep|Glob|WebSearch)$/
const RESULT_MAX = 1500
/** A Claude tool call as the thread's action list reads it: its own description, the command (redacted) and the few
 *  arguments its title is made from. */
export function claudeToolDetails(name: string, input: Record<string, unknown> | undefined): NonNullable<Message['toolDetails']> {
  const i = input ?? {}
  const str = (k: string, max = 200) => (typeof i[k] === 'string' && i[k] ? redactToolText(oneLine(i[k] as string), max) : undefined)
  const num = (k: string) => (typeof i[k] === 'number' && Number.isFinite(i[k]) ? (i[k] as number) : undefined)
  const offset = num('offset'), limit = num('limit')
  const command = name === 'Bash' ? str('command', 8000) : undefined
  const args = Object.fromEntries(Object.entries({
    file: str('file_path') ?? str('notebook_path'),
    lines: limit !== undefined ? `${offset ?? 1}-${(offset ?? 1) + limit - 1}` : offset !== undefined ? `${offset}-` : undefined,
    pattern: str('pattern', 120),
    path: str('path'),
    url: str('url'),
    query: str('query', 120),
  }).filter(([, v]) => v !== undefined)) as NonNullable<NonNullable<Message['toolDetails']>['args']>
  return {
    calls: [{ name, ...(str('description', 300) ? { description: str('description', 300) } : {}) }],
    commands: command ? [command] : [],
    ...(Object.keys(args).length ? { args } : {}),
  }
}

export function toolSummary(name: string, input: Record<string, unknown> | undefined): string {
  const i = input ?? {}
  const pick = (k: string) => (typeof i[k] === 'string' ? (i[k] as string) : '')
  const detail = pick('description') || pick('file_path') || pick('command') || pick('pattern') || pick('url') || pick('query') || pick('prompt')
  // Redacted before it is cut: a value cut in the middle is no longer one the patterns see whole.
  return `${name}${detail ? ` · ${short(redactToolText(oneLine(detail), Infinity), 90)}` : ''}`
}

function touch(t: Transcript, at: number) {
  if (!at || Number.isNaN(at)) return
  if (!t.openedAt || at < t.openedAt) t.openedAt = at
  if (at > t.lastActivityAt) t.lastActivityAt = at
}

// ---------------------------------------------------------------------------
// Claude Code

function claudeLine(t: Transcript, o: any) {
  const at = o.timestamp ? Date.parse(o.timestamp) : 0
  bgLine((t.bg ??= emptyBg()), o, at)
  if (o.cwd) t.cwd = o.cwd
  if (typeof o.entrypoint === 'string') t.headless = o.entrypoint.startsWith('sdk')
  if (o.gitBranch && o.gitBranch !== 'HEAD') t.branch = o.gitBranch
  if (o.type === 'ai-title' && o.aiTitle) t.title = o.aiTitle
  if (o.type === 'custom-title' && o.customTitle) t.customTitle = o.customTitle
  if (o.isSidechain) return

  // Fin d'un travail d'arrière-plan annoncée (<task-notification>, ligne « bruit » ignorée plus bas) : Claude Code la
  // traite aussitôt dans un nouveau tour. Sans ça, la session repasserait « idle » quelques secondes (et pousserait un
  // « a fini » trop tôt) entre la fin du dernier sous-agent et la première réponse.
  if (t.phase === 'idle' && notifies(o)) {
    touch(t, at)
    t.phase = 'working'
    t.workStartedAt = at
  }

  if (o.type === 'queue-operation') return queueOp(t, o, at)

  // Message envoyé pendant que l'agent travaillait : Claude Code ne l'écrit pas comme « user » mais comme pièce jointe absorbée.
  if (o.type === 'attachment' && o.attachment?.type === 'queued_command' && typeof o.attachment.prompt === 'string') {
    const text = o.attachment.prompt
    if (isNoise(text)) return
    touch(t, at)
    t.firstPrompt ??= text
    t.queued.push({ key: queueKey(text), at })
    taken(t, text)
    pushUser(t, o.uuid ?? `${t.id}-${at}-q`, text, at)
    return
  }
  // La requête envoyée au modèle porte le modèle exact (params.model) dès l'envoi : un /model se voit tout de suite, sans
  // attendre la première réponse (une longue réflexion du nouveau modèle laissait l'ancien dans l'en-tête). Seulement le
  // fil principal : un sous-agent ou une tâche annexe (titre, compaction) tourne souvent sur un autre modèle.
  if (o.type === 'api-request') {
    const model = o.params?.model
    const main = o.querySource === undefined || o.querySource === 'repl_main_thread' || o.querySource === 'sdk'
    if (main && typeof model === 'string' && model) t.model = model
    return
  }
  if (o.type === 'api-request-blob') {
    const effort = o.message?.output_config?.effort
    if (typeof effort === 'string' && effort) t.effort = effort
    return
  }

  if (o.type === 'user') {
    if (typeof o.message?.content === 'string') t.searches = []
    // The summary Claude Code writes when it compacts a session (« This session is being continued from a previous
    // conversation… »): the agent's memory, not a message from the user, and not a sign of work (weevils compacts
    // sessions at rest). Never in the thread.
    if (o.isCompactSummary) return
    touch(t, at)
    // Un message mis en file est remis à l'agent avec le pas suivant de son tour (résultat d'outil ou nouveau message) :
    // tout ce qui a été mis en file avant ce pas est donc traité.
    if (t.queued.length) t.queued = t.queued.filter((q) => q.at >= at)
    const c = o.message?.content
    if (typeof c === 'string') {
      if (STOPPED.test(c.trim())) return stopped(t, at)
      if (o.isMeta || isNoise(c)) return
      t.firstPrompt ??= c
      t.phase = 'working'
      t.workStartedAt = at
      t.stopError = undefined
      taken(t, c)
      if (!dequeue(t, c)) pushUser(t, o.uuid ?? `${t.id}-${at}`, c, at)
      return
    }
    if (Array.isArray(c)) {
      for (const part of c) {
        if (part?.type === 'text' && STOPPED.test(String(part.text ?? '').trim())) stopped(t, at)
        else if (part?.type === 'text' && !o.isMeta && !isNoise(part.text ?? '')) {
          t.firstPrompt ??= part.text
          t.searches = []
          t.phase = 'working'
          t.workStartedAt = at
          t.stopError = undefined
          taken(t, String(part.text))
          if (dequeue(t, String(part.text))) continue
          pushUser(t, `${o.uuid}-t`, String(part.text), at)
        } else if (part?.type === 'tool_result') {
          t.searches = t.searches?.filter(s => s.callId !== part.tool_use_id)
          t.phase = 'working'
          // What a command or a search gave back, kept short and redacted: one tap away in the thread, never shown by default.
          const event = typeof part.tool_use_id === 'string' ? t.messages.findLast((m) => m.role === 'event' && m.id === part.tool_use_id) : undefined
          if (event?.toolDetails?.calls?.[0]?.name === 'Bash') noteGitWrite(t, event.toolDetails.commands, event.at, at)
          if (event?.toolDetails && KEEPS_RESULT.test(event.toolDetails.calls?.[0]?.name ?? '')) {
            const r = toolOutputDetails(part.content)
            if (r.output) Object.assign(event.toolDetails, { output: r.output.slice(0, RESULT_MAX), outputTruncated: r.outputTruncated || r.output.length > RESULT_MAX })
          }
        }
      }
    }
    return
  }

  if (o.type === 'assistant') {
    touch(t, at)
    const msg = o.message ?? {}
    // « <synthetic> » : un message écrit par Claude Code lui-même (interruption, erreur), pas par un modèle.
    if (typeof msg.model === 'string' && msg.model && msg.model !== '<synthetic>' && !o.isSidechain) t.model = msg.model
    // Claude Code's own line when the API refused the turn: kept, and marked (weevboss's thread never shows a login one).
    const refusal = o.isApiErrorMessage ? stopErrorOf(at, o.error, (msg.content ?? []).map((p: any) => (p?.type === 'text' ? p.text : '')).join(' ')) : undefined
    for (const part of msg.content ?? []) {
      if (part?.type === 'text' && part.text?.trim()) {
        const prev = t.messages[t.messages.length - 1]
        if (prev && prev.role === 'assistant' && t.lastAssistantId === msg.id) prev.text += `\n\n${part.text.trim()}`
        else push(t, { id: `${msg.id ?? o.uuid}-${t.liveIds ? Math.min(t.messages.length, MAX_MESSAGES) : t.messages.length}`, role: 'assistant', text: part.text.trim(), at, ...(refusal ? { apiError: refusal.reason } : {}) })
        t.lastAssistantId = msg.id
      } else if (part?.type === 'tool_use') {
        recordSearch(t, part.id ?? `${o.uuid}-tool`, part.name, part.input, at)
        push(t, { id: part.id ?? `${o.uuid}-tool`, role: 'event', text: redactToolText(toolSummary(part.name, part.input)), toolDetails: claudeToolDetails(part.name, part.input), at })
        t.lastAssistantId = undefined
      }
    }
    // Réponse synthétique de Claude Code quand l'API a refusé (limite d'usage, connexion expirée, surcharge…) : le tour
    // s'arrête là, sans end_turn. Ce n'est pas du travail en cours, c'est du travail interrompu.
    if (refusal) {
      t.stopError = refusal
      t.phase = 'idle'
      t.workStartedAt = null
      return
    }
    t.stopError = undefined
    t.phase = msg.stop_reason === 'end_turn' ? 'idle' : 'working'
    if (t.phase === 'idle') t.workStartedAt = null
  }
  // Compaction ratée (« Error during compaction… ») : le tour ne repart pas tout seul.
  if (o.type === 'system' && o.level === 'error' && /compact/i.test(String(o.content ?? ''))) {
    touch(t, at)
    t.stopError = stopErrorOf(at, o.subtype, String(o.content))
    t.phase = 'idle'
    t.workStartedAt = null
  }
}

function recordSearch(t: Transcript, callId: string, name: string, input: unknown, at: number) {
  const queries = searchQueries(name, input)
  if (!queries.length) return
  t.searches = [...(t.searches ?? []).filter(s => s.callId !== callId), {sourceThreadId: t.id, engine: t.tool, callId, queries, at}].slice(-16)
}

// ---------------------------------------------------------------------------
// Codex

function codexLine(t: Transcript, o: any) {
  const at = o.timestamp ? Date.parse(o.timestamp) : 0
  const p = o.payload ?? {}
  if (o.type === 'session_meta') {
    if (t.codexOwner && p.id !== t.codexOwner) return
    if (p.id) t.id = t.codexOwner = p.id
    if (p.cwd) t.cwd = p.cwd
    t.originator = p.originator
    if (p.git?.branch) t.branch = p.git.branch
    touch(t, at)
    return
  }
  if (o.type === 'turn_context') {
    if (p.cwd) t.cwd = p.cwd
    if (typeof p.model === 'string' && p.model) t.model = p.model
    // The reasoning effort of the turn: what « Model and reasoning » confirms a choice against (server/core.ts).
    if (typeof p.effort === 'string' && p.effort) t.effort = p.effort
    if (typeof p.approval_policy === 'string') t.approval = p.approval_policy
  }
  if (o.type === 'event_msg') {
    if (p.type === 'item_completed' && ['FunctionCallOutput', 'functionCallOutput', 'function_call_output'].includes(p.item?.type)) {
      t.searches = t.searches?.filter(s => s.callId !== (p.item.call_id ?? p.item.callId))
      delegatedMessage(t, p.item, at)
      return
    }
    if (p.type === 'task_started') {
      touch(t, at)
      t.phase = 'working'
      t.workStartedAt = at
      t.searches = []
      t.codexTurn = p.turn_id
      t.codexEndedAt = undefined
      t.stopError = undefined
    } else if (p.turn_id && t.codexTurn && p.turn_id !== t.codexTurn) {
      return // A late completion of the previous turn cannot end its successor.
    } else if (p.type === 'error') {
      t.codexEndedAt = at
      // Erreur qui arrête le tour (limite d'usage, connexion, API) : comme côté Claude, du travail interrompu.
      t.stopError = stopErrorOf(at, p.codex_error_info ?? p.kind, String(p.message ?? ''))
      t.phase = 'idle'
      t.workStartedAt = null
      touch(t, at)
    } else if (p.type === 'task_complete' || p.type === 'turn_aborted') {
      t.codexEndedAt = at
      if (p.type === 'turn_aborted') stopped(t, at)
      t.phase = 'idle'
      t.workStartedAt = null
      touch(t, at)
    }
    return
  }
  if (o.type !== 'response_item') return
  if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output') {
    t.searches = t.searches?.filter(s => s.callId !== p.call_id)
    delegatedMessage(t, p, at)
    const event=t.messages.find(m=>m.role==='event' && m.id===p.call_id)
    if(event?.toolDetails?.commands.length)noteGitWrite(t,event.toolDetails.commands,event.at,at)
    if(event?.toolDetails?.commands.length && !event.toolDetails.commands.includes('[redacted]')) {
      const result=toolOutputDetails(p.output)
      if(result.output)Object.assign(event.toolDetails,result)
    }
    return
  }
  if (p.type === 'web_search_call') {
    const id = p.id ?? p.call_id ?? 'web-search'
    t.searches = t.searches?.filter(s => s.callId !== id)
    if (p.status === 'in_progress' || p.status === 'searching') {
      t.phase = 'working'
      touch(t, at)
      recordSearch(t, id, p.type, p.action, at)
    }
    return
  }
  if (p.type === 'message') {
    const text = (p.content ?? [])
      .map((c: any) => c?.text ?? '')
      .join('\n')
      .trim()
    if (p.role === 'user') {
      t.searches = []
      if (isNoise(text)) return
      t.firstPrompt ??= text
      touch(t, at)
      const turn = p.internal_chat_message_metadata_passthrough?.turn_id
      pushUser(t, p.id ?? `${t.id}-${at}`, text, at, typeof turn === 'string' ? turn : undefined)
    } else if (p.role === 'assistant' && text) {
      if (p.phase === 'final_answer') {
        t.phase = 'idle'
        t.workStartedAt = null
        t.codexEndedAt = at
      }
      touch(t, at)
      push(t, { id: p.id ?? `${t.id}-${at}-a`, role: 'assistant', text, at })
    }
    return
  }
  if (p.type === 'function_call' || p.type === 'custom_tool_call' || p.type === 'local_shell_call') {
    t.phase = 'working'
    t.workStartedAt ??= at
    t.codexEndedAt = undefined
    touch(t, at)
    let input: unknown = p.arguments ?? p.input ?? p.action ?? {}
    if (typeof input === 'string') {
      try { input = JSON.parse(input) } catch { /* Free-form code stays opaque; never evaluated. */ }
    }
    recordSearch(t, p.call_id ?? `${t.id}-${at}-f`, p.name ?? 'local_shell_call', input, at)
    const commands=commandDetails(p.name ?? 'local_shell_call', input, Infinity)
    push(t, { id: p.call_id ?? `${t.id}-${at}-f`, role: 'event', text: [codexToolLabel(p.name ?? 'local_shell_call', input), ...commandSummaries(commands)].join(' · '), toolDetails: {calls:callDetails(p.name ?? 'local_shell_call',input), summaryCommands:commandSummaries(commands), commands:commands.map(c=>c.slice(0,8000)), commandsTruncated:commands.some(c=>c.length>8000), kinds:codexToolKinds(p.name ?? 'local_shell_call', input)}, at })
  }
}

// ---------------------------------------------------------------------------
// Lecture incrémentale

export function emptyTranscript(file: string, tool: Tool): Transcript {
  const base = path.basename(file, '.jsonl')
  const id = tool === 'claude' ? base : (base.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)?.[0] ?? base)
  return { id, tool, file, cwd: '', openedAt: 0, lastActivityAt: 0, workStartedAt: null, phase: 'idle', messages: [], delegationSources: new Map(), subagents: [], bg: tool === 'claude' ? emptyBg() : undefined, offset: 0, partial: '', queued: [], inQueue: [], lastOut: undefined }
}

/** One parsed line of a provider session into its transcript: what the live store does for each line. The weevbook's
 * adapters (server/weevbook/adapters) read sessions through it, so the journal says what the app shows. */
export function readLine(t: Transcript, o: unknown) {
  if (t.tool === 'claude') claudeLine(t, o)
  else codexLine(t, o)
}

/** A transcript read from text already in memory (a head and a tail sent by another machine, server/bring.ts):
 * the same parsers as the live store, without touching the disk. A line cut at either end is skipped.
 * maxMessages: how many messages to keep (the app's 400 by default). */
export function parseTranscriptText(file: string, tool: Tool, text: string, maxMessages?: number): Transcript {
  const t = emptyTranscript(file, tool)
  if (maxMessages !== undefined) t.maxMessages = maxMessages
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    let o: unknown
    try {
      o = JSON.parse(line)
    } catch {
      continue
    }
    readLine(t, o)
  }
  return t
}

/** Lit la suite du fichier ; renvoie true si quelque chose a changé. */
export function readMore(t: Transcript, size: number): boolean {
  if (size < t.offset) {
    // Fichier réécrit : on repart de zéro.
    delete t.codexOwner; delete t.codexTurn; delete t.codexEndedAt
    Object.assign(t, emptyTranscript(t.file, t.tool))
  }
  if (size === t.offset) return false
  const fd = fs.openSync(t.file, 'r')
  try {
    const len = size - t.offset
    const buf = Buffer.alloc(len)
    fs.readSync(fd, buf, 0, len, t.offset)
    t.offset = size
    const text = t.partial + buf.toString('utf8')
    const lines = text.split('\n')
    t.partial = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.trim()) continue
      let o: unknown
      try {
        o = JSON.parse(line)
      } catch {
        continue
      }
      if (t.tool === 'claude') claudeLine(t, o)
      else codexLine(t, o)
    }
  } finally {
    fs.closeSync(fd)
  }
  return true
}

/** A project folder's .jsonl files, as last listed: its mtime then, and when (this machine's clock) it was listed. */
type Listing = { mtimeMs: number; listedAt: number; files: string[] }

/**
 * The .jsonl files of every project folder. A folder is listed again only when its mtime changed (a file added, removed
 * or renamed changes it; a file that grows does not), or while its last change is too fresh to trust its mtime (two
 * changes within one tick of the clock look like one). Without `cache`, every folder is listed.
 */
function listClaudeFiles(root: string, cache?: Map<string, Listing>): string[] {
  const out: string[] = []
  let dirs: string[] = []
  try {
    dirs = fs.readdirSync(root)
  } catch {
    return out
  }
  const seen = new Set<string>()
  for (const d of dirs) {
    const dir = path.join(root, d)
    try {
      const mtimeMs = cache ? fs.statSync(dir).mtimeMs : 0
      let l = cache?.get(dir)
      if (!l || l.mtimeMs !== mtimeMs || l.listedAt - mtimeMs < 2000) {
        l = { mtimeMs, listedAt: Date.now(), files: fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(dir, f)) }
        cache?.set(dir, l)
      }
      seen.add(dir)
      out.push(...l.files)
    } catch {
      /* pas un dossier */
    }
  }
  if (cache) for (const dir of cache.keys()) if (!seen.has(dir)) cache.delete(dir)
  return out
}

/** Scans between two looks at the files too old to follow (scan runs every 1.5 s: about 30 s). */
const COLD_EVERY = 20

function listCodexFiles(root: string, now: number, recentMs: number): string[] {
  const out: string[] = []
  // Arborescence AAAA/MM/JJ : on ne descend que dans les jours récents.
  for (let d = 0; d <= Math.ceil(recentMs / 86400_000); d++) {
    const day = new Date(now - d * 86400_000)
    const dir = path.join(root, String(day.getFullYear()), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0'))
    try {
      for (const f of fs.readdirSync(dir)) if (f.endsWith('.jsonl')) out.push(path.join(dir, f))
    } catch {
      /* jour sans session */
    }
  }
  return out
}

export class TranscriptStore {
  readonly byFile = new Map<string, Transcript>()
  claudeDir: string
  codexDir: string
  recentMs: number
  /** Pid du processus claude d'une session (pane tmux, sinon hook), pour les preuves de vie de son arrière-plan. */
  pidOf?: (id: string) => number | undefined
  /** The owning app knows which source thread is weevboss, including its Codex relay. */
  authorOfThread?: (id: string) => string | undefined
  /** Explicit, verified history annotations only. The raw transcript remains unchanged. */
  originOfMessage?: (threadId:string,message:Message)=>{author:string;sourceThreadId:string}|undefined
  refreshOrigins?:()=>void
  /** A conversation brought from another machine (server/bring.ts): when it arrived here. The sessions list keeps it
   * with the recent ones from then (core.ts), ready to resume; its own activity stays as it was (not « live »). */
  broughtAt?: (id: string) => number | undefined
  /** Files followed whatever their age (a page's conversation, reopened from the pages band at any time). */
  keep?: (file: string) => boolean
  private originBases=new Map<Message,Pick<Message,'role'|'author'|'coordination'|'sourceThreadId'>>()
  /** The project folders as last listed (listClaudeFiles). */
  private listings = new Map<string, Listing>()
  /** Files left aside because they were last written before the recent window: looked at again only every
   * COLD_EVERY scans (about 30 s), or at the next scan when their session gives news (wake: an old one resumed). */
  private cold = new Set<string>()
  private woken = new Set<string>()
  private scans = 0

  constructor(claudeDir: string, codexDir: string, recentMs: number) {
    this.claudeDir = claudeDir
    this.codexDir = codexDir
    this.recentMs = recentMs
  }

  /** A session gave news (a hook event): its file is looked at in the next scan, even if it was too old to follow. */
  wake(id: string) {
    this.woken.add(`${id}.jsonl`)
  }

  /** One followed file read now, between scans (weevboss's running turn, every 200 ms); true if it grew. A file the
   *  scans have not found yet is left to them. */
  poll(file: string): boolean {
    const t = this.byFile.get(file)
    if (!t) return false
    try { return readMore(t, fs.statSync(file).size) } catch { return false }
  }

  /** Un passage de scan ; renvoie true si au moins un transcript a changé. */
  scan(now: number): boolean {
    let changed = false
    const coldTurn = this.scans++ % COLD_EVERY === 0
    // Every file is looked at again on a cold turn (one deleted since is forgotten).
    if (coldTurn) this.cold.clear()
    const files: [string, Tool][] = [
      ...listClaudeFiles(this.claudeDir, this.listings).map((f) => [f, 'claude'] as [string, Tool]),
      ...listCodexFiles(this.codexDir, now, this.recentMs).map((f) => [f, 'codex'] as [string, Tool]),
    ]
    for (const [file, tool] of files) {
      let t = this.byFile.get(file)
      if (!t && !coldTurn && this.cold.has(file) && !this.woken.has(path.basename(file))) continue
      let st: fs.Stats
      try {
        st = fs.statSync(file)
      } catch {
        continue
      }
      if (!t) {
        if (now - st.mtimeMs > this.recentMs && !this.keep?.(file)) {
          this.cold.add(file)
          continue
        }
        this.cold.delete(file)
        t = emptyTranscript(file, tool)
        this.byFile.set(file, t)
      }
      let grew = false
      try {
        grew = readMore(t, st.size)
        if (grew) changed = true
      } catch {
        /* lecture ratée : on réessaiera */
      }
      // Un arrière-plan qui tourne se relit même quand le fil principal se tait depuis longtemps (workflow de plusieurs heures) ;
      // un fil qui vient d'être lu (premier passage après un redémarrage, fin annoncée) aussi, et toute session dont le
      // processus claude vit : un élément coupé par la borne de sûreté qui se remet à écrire doit repasser « working ».
      if (tool === 'claude' && (grew || now - t.lastActivityAt < 3600_000 || t.subagents.some((s) => s.status === 'working') || (t.subagents.length > 0 && pidAlive(this.pidOf?.(t.id))))) {
        let proc: ProcInfo | null | undefined
        const subs = backgroundOf(t.file, (t.bg ??= emptyBg()), now, () => (proc === undefined ? (proc = procInfoOf(this.pidOf?.(t.id))) : proc))
        if (JSON.stringify(subs) !== JSON.stringify(t.subagents)) {
          t.subagents = subs
          changed = true
        }
      }
    }
    this.woken.clear()
    const authors = new Map<string, string>()
    for (const t of this.byFile.values()) {
      if (!t.delegationSources?.size) continue
      const byId = new Map(t.messages.map((m) => [m.id, m]))
      for (const [id, source] of t.delegationSources) {
        const message = byId.get(id)
        if (!message) { t.delegationSources.delete(id); t.delegationTexts?.delete(id); continue }
        if (!authors.has(source)) authors.set(source, this.authorOfThread?.(source) ?? 'codex')
        const author = authors.get(source)!
        if (message.author !== author) { message.author = author; changed = true }
        const original=t.delegationTexts?.get(id)
        if(original!==undefined){
          const signed=parseSigned(original), text=signed?.author===author ? signed.text : original
          if(message.text!==text){message.text=text;changed=true}
        }
        if(author==='weevboss' && message.coordination!==undefined){delete message.coordination;changed=true}
        else if(author!=='weevboss'&&!message.coordination){message.coordination=true;changed=true}
      }
    }
    this.refreshOrigins?.()
    const projected=new Set<Message>()
    for(const t of this.byFile.values())for(const message of t.messages){
      const base=this.originBases.get(message)
      let origin=base?undefined:this.originOfMessage?.(t.id,message)
      if(!base&&!origin)continue
      const before=JSON.stringify([message.role,message.author,message.coordination,message.sourceThreadId])
      if(base){
        message.role=base.role
        for(const field of ['author','coordination','sourceThreadId'] as const){
          if(base[field]===undefined)delete message[field]
          else (message as any)[field]=base[field]
        }
      }
      if(base)origin=this.originOfMessage?.(t.id,message)
      if(origin){
        if(!base)this.originBases.set(message,{role:message.role,author:message.author,coordination:message.coordination,sourceThreadId:message.sourceThreadId})
        message.role='orchestrator';message.author=origin.author;message.sourceThreadId=origin.sourceThreadId
        if(origin.author==='weevboss')delete message.coordination
        else message.coordination=true
        projected.add(message)
      }else this.originBases.delete(message)
      if(before!==JSON.stringify([message.role,message.author,message.coordination,message.sourceThreadId]))changed=true
    }
    for(const message of this.originBases.keys())if(!projected.has(message))this.originBases.delete(message)
    return changed
  }

  all(): Transcript[] {
    return [...this.byFile.values()].filter((t) => t.lastActivityAt > 0)
  }

  /** A conversation asked for by id that the scans have not read (an old one just resumed, a file too old to follow,
   *  a scan not passed yet): its file read now, and followed from then on. Its thread is never answered empty while
   *  its transcript is on disk (2026-12-02). Undefined when no such file holds a message. */
  adopt(id: string): Transcript | undefined {
    const have = this.get(id)
    if (have || !/^[\w-]+$/.test(id)) return have
    const name = `${id}.jsonl`
    const claude = listClaudeFiles(this.claudeDir, this.listings).find((f) => path.basename(f) === name)
    const file = claude ?? listCodexFiles(this.codexDir, Date.now(), this.recentMs).find((f) => path.basename(f).endsWith(`-${name}`) || path.basename(f) === name)
    if (!file) return undefined
    const t = this.byFile.get(file) ?? emptyTranscript(file, claude ? 'claude' : 'codex')
    try {
      readMore(t, fs.statSync(file).size)
    } catch {
      return undefined
    }
    this.byFile.set(file, t)
    this.cold.delete(file)
    return t.id === id && t.lastActivityAt > 0 ? t : undefined
  }

  get(id: string): Transcript | undefined {
    return this.all().find((t) => t.id === id)
  }

  /** Whole files read for the older part of their thread, the last few asked for (by file: the size read, its messages). */
  private history = new Map<string, { size: number; messages: Message[] }>()

  /** The page of a conversation's thread before `before`, older than the live window when it has to (its file read
   *  whole, kept for the next pages). Undefined: no such conversation here. */
  older(id: string, before: Before, said = OLDER_SAID): { messages: Message[]; more: boolean } | undefined {
    const t = this.get(id) ?? this.adopt(id)
    if (!t) return undefined
    // Never cut yet: the live window is the whole thread.
    if (t.messages.length < (t.maxMessages ?? MAX_MESSAGES)) return pageBefore(t.messages, before, said)
    let size: number
    try {
      size = fs.statSync(t.file).size
    } catch {
      return pageBefore(t.messages, before, said)
    }
    let h = this.history.get(t.file)
    // What is older than the page asked for never changes: a file that grew since is read again only when the page's
    // start is not in what was read.
    if (!h || (h.size !== size && !(before.id && h.messages.some((m) => m.id === before.id)))) {
      const whole = emptyTranscript(t.file, t.tool)
      whole.maxMessages = Number.POSITIVE_INFINITY
      whole.liveIds = true
      try {
        readMore(whole, size)
      } catch {
        return pageBefore(t.messages, before, said)
      }
      this.projectWhole(whole)
      h = { size, messages: whole.messages }
      this.history.delete(t.file)
      this.history.set(t.file, h)
      while (this.history.size > HISTORY_KEPT) this.history.delete(this.history.keys().next().value!)
    }
    return pageBefore(h.messages, before, said)
  }

  /** What the scans set on a followed transcript's messages (who wrote a delegated brief, weevboss's own words), set on
   *  a transcript read whole for its history. */
  private projectWhole(t: Transcript) {
    if (t.delegationSources?.size) {
      const byId = new Map(t.messages.map((m) => [m.id, m]))
      for (const [id, source] of t.delegationSources) {
        const message = byId.get(id)
        if (!message) continue
        const author = this.authorOfThread?.(source) ?? 'codex'
        message.author = author
        const original = t.delegationTexts?.get(id)
        if (original !== undefined) {
          const signed = parseSigned(original)
          message.text = signed?.author === author ? signed.text : original
        }
        if (author === 'weevboss') delete message.coordination
        else message.coordination = true
      }
    }
    for (const message of t.messages) {
      const origin = this.originOfMessage?.(t.id, message)
      if (!origin) continue
      message.role = 'orchestrator'
      message.author = origin.author
      message.sourceThreadId = origin.sourceThreadId
      if (origin.author === 'weevboss') delete message.coordination
      else message.coordination = true
    }
  }
}
/** How many whole files the store keeps read for their history. */
const HISTORY_KEPT = 3

/** weevils' hidden context block (« ⟦weevils — Explicit app locale… ⟧ »), wherever it sits: never material for a title. */
export const withoutWeevilsBlock = (s: string) => s.replace(/\s*⟦weevils\b[^⟧]*(?:⟧|$)/g, '')
/** A title written from that block instead of the session's subject (« Weevils app locale »): treated as no title. */
export const LOCALE_TITLE = /\bapp[- ]locale\b|\blangue (?:explicite )?de l['’]app\b/i
export const realTitle = (s: string | undefined) => (s && !LOCALE_TITLE.test(s) ? s : undefined)
/** A title that speaks of « locale » when what the session was asked (block removed) never does: written from the block
 *  (the agent's replies may well talk of it: they answer the block). */
export const borrowedTitle = (t: Transcript, title: string | undefined) =>
  !!title && (LOCALE_TITLE.test(title) || (/\blocale\b/i.test(title) && !t.messages.some((m) => (m.role === 'user' || m.role === 'orchestrator') && /\blocale\b/i.test(withoutWeevilsBlock(m.text)))))
const unsigned = (s: string | undefined) => (s ? withoutWeevilsBlock(parseSigned(s)?.text ?? s) : s)
/** The first real brief: a slash command (« /effort high », « /model … ») tells nothing of the subject. */
export const brief = (t: Transcript) => {
  const first = unsigned(t.firstPrompt)?.trim()
  if (first && !first.startsWith('/')) return first
  for (const m of t.messages) if (m.role === 'user' || m.role === 'orchestrator') {
    const said = unsigned(m.text)?.trim()
    if (said && !said.startsWith('/')) return said
  }
  return undefined
}
/** Has the session been told what it is about yet? A session opened with a slash command (« /model … ») and weevils'
 *  context block gets its brief a moment later: titled before that, the renamer can only name the place. */
export const hasBrief = (t: Transcript) => !!brief(t)
/** A title that names only the place, not the subject (« weevils project », « weevils », « shop-app session »): no title. */
export const placeTitle = (title: string | undefined, places: (string | undefined)[]) => {
  if (!title) return false
  const f = title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  return places.some((p) => {
    const n = (p ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    return !!n && new RegExp(`^(?:(?:the|projet|project|session|repo) )?${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: (?:project|projet|session|repo|work|app))?$`).test(f) // i18n-ignore: a pattern, never shown
  })
}
const titled = (s: string) => short(oneLine(s).replace(/^[#>*\s-]+/, ''), 60)
/** The session's title as the app shows it, without the translated « new session » of a session with none yet. */
export const untranslatedTitleOf = (t: Transcript): string | undefined => {
  const s = realTitle(t.customTitle) || (borrowedTitle(t, t.title) ? undefined : t.title) || brief(t)
  return s ? titled(s) : undefined
}
export const titleOf = (t: Transcript) => untranslatedTitleOf(t) ?? titled(tr(M).newSession)
/** Matière pour le renommeur : début de la session et ses derniers échanges, compacts. */
export const digestOf = (t: Transcript, lastN = 10) => {
  const s = tr(M)
  const recent = t.messages.slice(-lastN).map((m) => s.said(m.role === 'user' ? s.userLabel : m.role === 'orchestrator' ? authorName(m.author) : m.role === 'assistant' ? 'agent' : '→', short(oneLine(withoutWeevilsBlock(m.text)), m.role === 'event' ? 80 : 320)))
  return { debut: short(oneLine(brief(t) ?? ''), 200), recents: recent }
}
export const lastMessageOf = (t: Transcript) => {
  const m = [...t.messages].reverse().find((x) => x.role !== 'event')
  return m ? short(oneLine(m.text), 120) : undefined
}
