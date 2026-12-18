// The connector's tools (docs/spec/05-connector.md): weevils itself, and the weevbook (server/weevbook/store.ts).
//
// A chat app (ChatGPT, Claude.ai) calls them through /mcp with a token the person approved (oauth.ts, http.ts). The
// token says which app it is, and what the person allowed it (its permissions): that app is the `app` of every key a
// call writes, whatever the call's own argument says.
//
// What a fresh chat app sees (tools/list), in this order:
//
//   send_to_weevboss       a message for weevboss, delivered at once into its thread, shown under the app's name
//   send_to_session        work for a coding session named in plain words (its title, project or repo); a project with
//                          no live session gets one, started with the message
//   list_sessions          the live sessions, to name one
//   check_request          whether something sent landed, and whether weevboss or the session answered
//   search_weevbook        saved conversations by words
//   read_thread            one of them
//   save_chat_to_weevbook  this whole chat, kept in the weevbook (sends nothing)
//
// Tool names are forever. A chat app keeps the tool list it read when it was connected (ChatGPT never asks again until
// the person presses Refresh), so the names of earlier lists still work, with every argument shape they ever had, and
// do what the person means today: ask_weevboss and continue_with_agent deliver to weevboss, start_session starts a
// session, thread_status reads, and send_to_weevboss called the 20 Nov way (a `messages` array, no `message`) saves the
// chat and hands weevboss a short message: the agent's note, else the person's last ask, with « The full chat ».
//
// A send delivers first and keeps its books after: never behind the weevbook's lock, the call queue, a scan or git.
// Its result says only what happened: Delivered (the delivery call returned), Queued (the target cannot take it this
// second; it is kept in a durable outbox and lands by itself), or Not delivered (isError). The same words to the same
// place within 10 minutes deliver once. What reaches weevboss or a session is signed by weevils with the agent's name
// (agents.ts): `[from:chatgpt-atlas]`, shown « Atlas (ChatGPT) ». weevboss takes it as a colleague's request, never
// as the person's: nothing that spends, publishes or deletes on its word alone.
//
// Every saved message has a key built from the call (`conn:<app>:<conversation>:<ordinal>:<hash>`), so a call repeated
// by a model, a network retry or the person asking twice writes nothing the second time. Writes go through the store
// under the weevbook's lock, like the shadow writer's, and never touch a thread an engine writes (a thread with a leg).
//
// The texts below are written for the chat app's model to read and repeat, in English like the journal: they are the
// protocol of docs/spec/05-connector.md, not the app's interface. What the person reads goes through the reader's
// language (server/i18n/connector.ts).

import crypto from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { signAs, type AuthorConfig } from '../authors.ts'
import { chatLink, hidden, said } from './plain.ts'
import { ruleMatch, type CatalogEntry } from '../classify.ts'
import { readerLang, tr, withLang } from '../i18n.ts'
import CM from '../i18n/connector.ts'
import CoreM from '../i18n/core.ts'
import { Outbox, OutboxDeferred, OutboxError, notConnected } from '../outbox.ts'
import { ulid } from '../weevbook/adapters/adapter.ts'
import { deriveMeta, parseJournal, slugify, type App, type EventDraft, type JournalEvent, type MessageEvent, type ThreadMeta } from '../weevbook/journal.ts'
import { redactText } from '../weevbook/redact.ts'
import { Weevbook, type IndexEntry } from '../weevbook/store.ts'
import { AgentNames, Window, type Action, type ConnectorHost, type HostSession } from './agents.ts'
import { shapeOf } from './log.ts'
import { INTENTS, briefOfChat, briefText, contextOf, fragmentWhy, intentOf, redo, type Brief } from './brief.ts'

export const APPS: readonly App[] = ['chatgpt', 'claude-ai']
export const APP_NAMES: Record<App, string> = { chatgpt: 'ChatGPT', 'claude-ai': 'Claude' }
/** Messages per part, and characters per message (docs/spec/README.md, constants). */
export const PART_MAX = 40
export const TEXT_MAX = 20_000
/** The longest result of each tool (CONN-5). */
export const LIMITS = { part: 200, final: 500, replay: 300, continue: 400, send: 700, list: 4000, check: 900, search: 10, read: 12_000, status: 600, error: 300, redo: 1000 } as const
/** How long the same words to the same place deliver only once. */
export const SAME_MS = 10 * 60_000

// ---------------------------------------------------------------- permissions

/** What the person may allow a connection, on the consent page (oauth.ts keeps it on the grant). A grant without
 *  any (every grant made before 17 Dec) has all four. The OAuth scope stays `weevbook`, the umbrella. */
export type Perm = 'boss' | 'sessions' | 'read' | 'save'
export const PERMS: readonly Perm[] = ['boss', 'sessions', 'read', 'save']
const PERM_SAID: Record<Perm, string> = { // i18n-ignore
  boss: 'send messages to weevboss', // i18n-ignore
  sessions: 'send work to coding sessions', // i18n-ignore
  read: 'search and read the weevbook or list sessions', // i18n-ignore
  save: 'save chats into the weevbook', // i18n-ignore
}
const has = (perms: readonly string[] | undefined, p: Perm) => !perms || perms.includes(p)

// ---------------------------------------------------------------- the tools as the chat app receives them

type Schema = Record<string, unknown>

export interface ToolDef {
  name: string
  title: string
  description: string
  inputSchema: Schema
  annotations: { title?: string; readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean }
}

const sends = (title: string) => ({ title, readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false })
const reads = (title: string) => ({ title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false })
const str = (description: string): Schema => ({ type: 'string', description })
const RESULT = 'The result says Delivered (it is there now), Queued (it lands by itself in a moment) or Not delivered (nothing was sent); tell the user only that.' // i18n-ignore

/** What a send carries besides its words (brief.ts): the brief, what it is, where it belongs, the person's own words
 *  and the turns that matter. */
const BRIEF_PROPS: Record<string, Schema> = {
  message: str('The complete brief, self-contained: goal; every concrete requirement from the conversation; constraints (money, publishing, what needs the user\'s click); the project or repo if known; what to report back. In the user\'s language. Not the user\'s raw words.'), // i18n-ignore
  intent: { type: 'string', enum: [...INTENTS], description: 'new_task (work to do), correction (changes earlier work) or question.' }, // i18n-ignore
  project: str('Optional: the project or repo this belongs to, in plain words, if known.'), // i18n-ignore
  user_words: str('Optional: the user\'s own words for this ask, short (under 200 characters), as a quote under the brief.'), // i18n-ignore
  context: { type: 'array', items: { type: 'string' }, description: 'Optional: up to 10 one-line facts from this chat the reader may need (decisions taken, options rejected, examples, links). One fact a line.' }, // i18n-ignore
}

export const TOOLS: readonly ToolDef[] = [
  {
    name: 'send_to_weevboss',
    title: 'Send to weevboss', // i18n-ignore
    description: `Use this when the user asks to send, tell, ask, forward or hand anything to weevboss (their assistant in weevils, which runs their coding agents): it delivers your brief into their weevboss thread within seconds, shown as from the app you are (for example ChatGPT). weevboss acts on it without reading this chat, so \`message\` must be a complete, self-contained brief written from the whole conversation — the goal; every concrete requirement the user gave (features, screens, numbers, names, links); constraints (money, publishing, what needs the user's own click); the project or repo if known; what to report back — in the user's language, plain words. Never send only the user's last words ("send this to weevboss"): a fragment is refused and you are told what to add. Do not search or read the weevbook first. ${RESULT}`, // i18n-ignore
    annotations: sends('Send to weevboss'), // i18n-ignore
    inputSchema: {
      type: 'object', required: ['message', 'intent'],
      properties: BRIEF_PROPS,
    },
  },
  {
    name: 'send_to_session',
    title: 'Send to a session', // i18n-ignore
    description: `Use this when the user wants work sent to one of their coding sessions or projects (e.g. 'tell the trip-planner session to…', 'send this to the weevils project'). Name the session in plain words — its title, project or repo; no id needed. weevils finds it; if that project has no live session it starts one with your brief. If several match, nothing is sent and you get the choices. The agent there has not seen this chat: \`message\` must be a complete, self-contained brief (goal, every concrete requirement, constraints, what to report back), never only the user's last words. ${RESULT}`, // i18n-ignore
    annotations: sends('Send to a session'), // i18n-ignore
    inputSchema: {
      type: 'object', required: ['session', 'message'],
      properties: {
        session: str('The session or project in plain words: its title, project or repo (an id works too).'), // i18n-ignore
        ...BRIEF_PROPS,
      },
    },
  },
  {
    name: 'list_sessions',
    title: 'List sessions', // i18n-ignore
    description: 'Lists the user\'s live coding sessions by project and title, to name one in send_to_session. Reads only, sends nothing.', // i18n-ignore
    annotations: reads('List sessions'), // i18n-ignore
    inputSchema: {
      type: 'object',
      properties: {
        project: str('Optional: only this project\'s sessions.'), // i18n-ignore
        limit: { type: 'integer', description: 'Optional: how many, 10 if left out (at most 20).' }, // i18n-ignore
      },
    },
  },
  {
    name: 'check_request',
    title: 'Check a request', // i18n-ignore
    description: 'Tells whether something you sent landed and whether weevboss or the session answered. Reads only, sends nothing.', // i18n-ignore
    annotations: reads('Check a request'), // i18n-ignore
    inputSchema: {
      type: 'object',
      properties: { request: str('Optional: the request name a send gave. Left out: your latest sends.') }, // i18n-ignore
    },
  },
  {
    name: 'search_weevbook',
    title: 'Search the weevbook', // i18n-ignore
    description: 'Searches the user\'s saved conversations (the weevbook) by words. Reads only: to send anything, use send_to_weevboss or send_to_session.', // i18n-ignore
    annotations: reads('Search the weevbook'), // i18n-ignore
    inputSchema: {
      type: 'object', required: ['query'],
      properties: {
        query: str('Words of the title, project or subject.'), // i18n-ignore
        project: str('Optional: only this project.'), // i18n-ignore
        limit: { type: 'integer', description: 'Optional: how many, 5 if left out (at most 10).' }, // i18n-ignore
      },
    },
  },
  {
    name: 'read_thread',
    title: 'Read a saved conversation', // i18n-ignore
    description: 'Reads one saved conversation of the weevbook, to continue it here. Reads only: to send anything, use send_to_weevboss or send_to_session. `summary` (the default) gives a summary; `recent` its last messages with their ids (before_message_id pages back); `message` one stored message word for word, in pages (message_id, offset), with its SHA-256.', // i18n-ignore
    annotations: reads('Read a saved conversation'), // i18n-ignore
    inputSchema: {
      type: 'object', required: ['thread'],
      properties: {
        thread: str('The thread id search_weevbook gave.'), // i18n-ignore
        mode: str('Optional: summary (default), recent or message.'), // i18n-ignore
        message_id: str('For message: the id recent or summary gave.'), // i18n-ignore
        before_message_id: str('For recent: the messages before this one.'), // i18n-ignore
        offset: { type: 'integer', description: 'For message: where to start, in characters (Unicode code points); the reply gives the next one.' }, // i18n-ignore
        count: { type: 'integer', description: 'For recent: how many, 6 if left out (at most 20).' }, // i18n-ignore
      },
    },
  },
  {
    name: 'save_chat_to_weevbook',
    title: 'Save this chat to the weevbook', // i18n-ignore
    description: 'Use this only when the user asks to keep/save this whole chat in their weevbook. It does not send anything to weevboss. More than 40 messages: send several parts, each with the offset of its first message, and final: true on the last.', // i18n-ignore
    annotations: { ...sends('Save this chat to the weevbook'), idempotentHint: true }, // i18n-ignore
    inputSchema: {
      type: 'object', required: ['messages'],
      properties: {
        messages: {
          type: 'array', description: 'The messages of this chat, in order.', // i18n-ignore
          items: { type: 'object', properties: { role: str('user or assistant'), text: str('The message, word for word.') } }, // i18n-ignore
        },
        title: str('Optional: a short title.'), // i18n-ignore
        offset: { type: 'integer', description: 'Optional: position in the chat of the first message of this part (0 if left out).' }, // i18n-ignore
        final: { type: 'boolean', description: 'Optional: true on the last part (left out: true for a whole chat under 40 messages).' }, // i18n-ignore
        conversation: str('Optional: a name you choose once for this chat and reuse in every call about it.'), // i18n-ignore
      },
    },
  },
]

/** Names of earlier tool lists, still called by chat apps that kept them: accepted, never listed again. */
export const OLD_NAMES: readonly string[] = ['ask_weevboss', 'continue_with_agent', 'start_session', 'thread_status']
/** Every name a call may use. */
export const TOOL_NAMES: readonly string[] = [...TOOLS.map((t) => t.name), ...OLD_NAMES]
/** The tools that only read: their replies say nothing was sent (a chat app told the person « sent » after reading). */
export const READS = new Set(['list_sessions', 'check_request', 'search_weevbook', 'read_thread', 'thread_status'])

/** The tools a connection may see: the ones its permissions allow (none recorded: all). */
export function toolsFor(perms?: readonly string[]): ToolDef[] {
  const allowed: Record<string, boolean> = {
    send_to_weevboss: has(perms, 'boss'),
    send_to_session: has(perms, 'sessions'),
    list_sessions: has(perms, 'read') || has(perms, 'sessions'),
    check_request: has(perms, 'boss') || has(perms, 'sessions') || has(perms, 'read'),
    search_weevbook: has(perms, 'read'),
    read_thread: has(perms, 'read'),
    save_chat_to_weevbook: has(perms, 'save'),
  }
  return TOOLS.filter((t) => allowed[t.name])
}

/** What the chat app's model reads first (MCP `instructions`): its first sentence stands alone. */
export const INSTRUCTIONS = 'weevils is the user\'s command center for their AI agents. To hand anything to weevboss, call send_to_weevboss with a complete brief written from this chat (goal, every requirement, constraints, project, what to report back), never just the user\'s last words. To send work to a coding session or project, call send_to_session with its name in plain words and the same kind of brief. Reads never send. A message counts as sent only when the call answers Delivered or Queued.' // i18n-ignore

// ---------------------------------------------------------------- arguments

/** The first thing wrong with `v` against `s` (the subset of JSON Schema the tools use), as one sentence. The
 *  connector's own tools no longer refuse a call for its shape (they read what they can, lenient below); the direct
 *  tools (direct.ts) still check theirs. */
export function invalid(s: Schema, v: unknown, at = ''): string | null {
  const name = at || 'arguments'
  if (Array.isArray(s.enum)) return s.enum.includes(v) ? null : `"${name}" must be one of ${s.enum.map((x) => JSON.stringify(x)).join(', ')}.` // i18n-ignore
  switch (s.type) {
    case 'object': {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return `"${name}" must be an object.` // i18n-ignore
      const o = v as Record<string, unknown>
      const props = (s.properties ?? {}) as Record<string, Schema>
      for (const k of Object.keys(o)) if (!(k in props)) return `"${k}" is not an argument of this tool.` // i18n-ignore
      for (const k of (s.required ?? []) as string[]) if (o[k] === undefined) return `"${k}" is missing.` // i18n-ignore
      for (const [k, sub] of Object.entries(props)) {
        if (o[k] === undefined) continue
        const bad = invalid(sub, o[k], at ? `${at}.${k}` : k)
        if (bad) return bad
      }
      return null
    }
    case 'array': {
      if (!Array.isArray(v)) return `"${name}" must be a list.` // i18n-ignore
      if (s.maxItems !== undefined && v.length > (s.maxItems as number)) return `"${name}" has more than ${s.maxItems} items.` // i18n-ignore
      if (s.minItems !== undefined && v.length < (s.minItems as number)) return `"${name}" is empty.` // i18n-ignore
      for (let i = 0; i < v.length; i++) {
        const bad = invalid(s.items as Schema, v[i], `${name}[${i}]`)
        if (bad) return bad
      }
      return null
    }
    case 'string': {
      if (typeof v !== 'string') return `"${name}" must be a string.` // i18n-ignore
      if (s.maxLength !== undefined && v.length > (s.maxLength as number)) return `"${name}" is longer than ${s.maxLength} characters.` // i18n-ignore
      if (s.minLength !== undefined && v.length < (s.minLength as number)) return `"${name}" is empty.` // i18n-ignore
      if (s.pattern && !new RegExp(s.pattern as string).test(v)) return `"${name}" does not match ${s.pattern}.` // i18n-ignore
      return null
    }
    case 'integer':
      if (!Number.isInteger(v)) return `"${name}" must be a whole number.` // i18n-ignore
      if (s.minimum !== undefined && (v as number) < (s.minimum as number)) return `"${name}" must be at least ${s.minimum}.` // i18n-ignore
      if (s.maximum !== undefined && (v as number) > (s.maximum as number)) return `"${name}" must be at most ${s.maximum}.` // i18n-ignore
      return null
    case 'boolean':
      return typeof v === 'boolean' ? null : `"${name}" must be true or false.` // i18n-ignore
  }
  return null
}

// ---------------------------------------------------------------- lenient arguments

/** What chat apps' models call the text of a message or a task (16 Dec: ChatGPT tried task, prompt and message before
 *  instruction). The first one with words is the text. */
const TEXT_NAMES = ['message', 'text', 'instruction', 'instructions', 'prompt', 'task', 'content', 'brief', 'body', 'details', 'note']
const FROM_NAMES = ['from', 'agent_name', 'agentName', 'agent', 'sender', 'signed_as']
const SESSION_NAMES = ['session', 'to', 'target', 'session_name', 'sessionName', 'session_id', 'sessionId', 'title', 'name']
const PROJECT_NAMES = ['project', 'repo', 'project_name', 'projectName', 'project_id', 'repository']
const CONVERSATION_NAMES = ['conversation', 'conversation_name', 'conversation_id', 'conversationId', 'chat', 'chat_id', 'chat_name', 'name']
const REQUEST_RE = /^[a-z0-9-]{4,60}$/
const CONVERSATION_RE = /^[a-z0-9-]{8,80}$/
const THREAD_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/
const slug = (s: string, max: number) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '')
const digest = (s: string) => crypto.createHash('sha256').update(s).digest('hex')
const textOf = (v: unknown): string | undefined => {
  if (typeof v === 'string') return v
  if (Array.isArray(v)) { // [{ type: 'text', text }] parts
    const parts = v.map((p) => (typeof p === 'string' ? p : p && typeof p === 'object' && typeof (p as { text?: unknown }).text === 'string' ? (p as { text: string }).text : null))
    if (parts.length && parts.every((p) => p !== null)) return parts.join('\n')
  }
  return undefined
}
const ROLES: Record<string, 'user' | 'assistant'> = { user: 'user', human: 'user', person: 'user', assistant: 'assistant', ai: 'assistant', bot: 'assistant', model: 'assistant', chatgpt: 'assistant', claude: 'assistant' }
type Args = Record<string, unknown>
/** The first of `names` holding words, trimmed. */
const pick = (a: Args, names: readonly string[]): string | undefined => {
  for (const k of names) {
    const t = textOf(a[k])?.trim()
    if (t) return t
  }
  return undefined
}
/** The text of a send: its own name first, then the others; a sentence given as `request` is the text too. */
function textArg(a: Args, first: readonly string[] = [], skip: readonly string[] = []): string | undefined {
  const names = [...first, ...TEXT_NAMES.filter((k) => !first.includes(k) && !skip.includes(k))]
  const t = pick(a, names)
  if (t) return t
  const r = typeof a.request === 'string' ? a.request.trim() : ''
  return r && !REQUEST_RE.test(r) && /\s/.test(r) ? r : undefined
}
/** A request name the call gave, made a slug; none when it gave none, or gave a sentence and no other text (then the
 *  sentence is the text, textArg). */
function requestArg(a: Args): string | undefined {
  const r = typeof a.request === 'string' ? a.request.trim() : typeof a.request_id === 'string' ? a.request_id.trim() : ''
  if (!r || (/\s/.test(r) && !REQUEST_RE.test(r) && !pick(a, TEXT_NAMES))) return undefined
  const s = REQUEST_RE.test(r) ? r : slug(r, 60)
  return s.length >= 4 ? s : undefined
}
const madeRequest = (now: number) => `req-${now.toString(36)}-${crypto.randomBytes(2).toString('hex')}`
/** send_to_weevboss called the 20 Nov way: the whole chat in `messages`, and no message of its own. */
export const isOldSend = (a: Args) => Array.isArray(a.messages) && textArg(a, [], ['note']) === undefined

/** A chat to save, from what a model sent: messages with their text under any name, roles it calls otherwise, a name
 *  for the conversation (its own under another name, made a slug, else from the first message), offset 0 and final
 *  for a whole chat when left out. Nothing is refused for its shape here. */
export function chatArgs(a: Args): SendArgs {
  const messages = (Array.isArray(a.messages) ? a.messages : []).flatMap((m): SendArgs['messages'] => {
    if (typeof m === 'string') return m.trim() ? [{ role: 'user', text: m }] : []
    if (!m || typeof m !== 'object' || Array.isArray(m)) return []
    const o = m as Args
    const raw = textOf(o.text) ?? textOf(o.content) ?? textOf(o.message) ?? textOf(o.body)
    if (raw === undefined || !raw.trim()) return []
    const role = [o.role, o.author, o.from].find((x) => typeof x === 'string') as string | undefined
    return [{ role: ROLES[role?.trim().toLowerCase() ?? ''] ?? 'user', text: raw }]
  })
  const thread = typeof a.thread === 'string' && THREAD_RE.test(a.thread.trim().toUpperCase()) ? a.thread.trim().toUpperCase() : undefined
  let conversation = pick(a, CONVERSATION_NAMES)
  if (conversation !== undefined && !CONVERSATION_RE.test(conversation)) {
    const s = slug(conversation, 80)
    conversation = s.length >= 8 ? s : `${s || 'chat'}-${digest(conversation).slice(0, 8)}`
  }
  if (conversation === undefined && !thread && messages.length) conversation = `chat-${digest(messages[0].text).slice(0, 12)}`
  // A name redaction would hide (`my-api-token-chat`): its keys could never be found again, so another is made.
  if (conversation !== undefined && !keySafe(`conn:chatgpt:${conversation}:0:0000000000000000`)) conversation = `chat-${digest(conversation).slice(0, 12)}`
  const offset = Number.isInteger(a.offset) && (a.offset as number) > 0 ? (a.offset as number) : 0
  const final = typeof a.final === 'boolean' ? a.final : offset === 0 && messages.length < PART_MAX
  const title = pick(a, ['title'])?.slice(0, 120)
  const project = pick(a, ['project'])?.slice(0, 60)
  const note = pick(a, ['note'])?.slice(0, 2000)
  return { conversation, thread, title, project, offset, messages, final, note, from: pick(a, FROM_NAMES) }
}

export interface ToolResult {
  content: { type: 'text'; text: string }[]
  isError?: true
}
const ok = (text: string): ToolResult => ({ content: [{ type: 'text', text }] })
const fail = (text: string): ToolResult => ({ content: [{ type: 'text', text: cut(text, LIMITS.error) }], isError: true })
/** Why a delivery failed, for the person (weevboss's thread), kept beside a result the chat app never sees. `quiet`:
 *  nothing to tell (the person chose it, as a permission they did not tick). */
type Plain = 'form' | 'boss' | 'limit' | 'book' | 'here' | 'other' | 'unsure' | 'quiet' | { said: string }
const PLAIN = new WeakMap<ToolResult, Plain>()
const failWith = (text: string, plain: Plain): ToolResult => {
  const r = fail(text)
  PLAIN.set(r, plain)
  return r
}
/** Text cut to `n` characters, with an ellipsis. */
const cut = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, Math.max(0, n - 1))}…`)
/** A sentence and a link, within `limit`: the sentence gives way, never the link. */
const withLink = (text: string, link: string, limit: number) => `${cut(text, limit - link.length - 1)} ${link}`
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
/** What the person reads, in the language their app shows them (not the installation's, not the request's). */
const forReader = <T>(f: () => T): T => withLang(readerLang(), f)
const hhmm = (ms: number) => `${new Date(ms).toISOString().slice(11, 16)} UTC`

/** Thrown inside a tool: its sentence is the result. */
class Refusal extends Error {
  plain?: Plain
  constructor(message: string, plain?: Plain) {
    super(message)
    this.plain = plain
  }
}

const BUSY = 'The weevbook is busy. Try again in a minute; nothing was written.' // i18n-ignore
const FAILED = 'The weevbook could not be written. Try again in a minute; nothing was written.' // i18n-ignore
const IN_A_LEG = 'An agent session writes this thread: it cannot take chat messages before agents take turns from the weevbook. Send this chat as its own conversation.' // i18n-ignore
const LIMITED = 'Too many requests: at most 10 a minute and 100 an hour. Nothing was sent; try again later.' // i18n-ignore
const STATE: Record<HostSession['status'], string> = { working: 'working', needs_user: 'waiting for the user', idle: 'idle', done: 'done', interrupted: 'stopped' } // i18n-ignore
const STALE_NOTE = (app: string) => `Your ${app} has an old weevils tool list: Refresh weevils in ${app}'s apps settings to get the simpler send tools.` // i18n-ignore

// ---------------------------------------------------------------- the journal, as the connector reads it

/** `conn:<app>:<conversation>:` → the thread of that conversation; the key of a message, its ordinal and hash. */
export const prefixOf = (app: App, conversation: string) => `conn:${app}:${conversation}:`
export const messageHash = (role: string, text: string) => crypto.createHash('sha256').update(`${role}\n${text}`).digest('hex').slice(0, 16)
function keyParts(key: string): { prefix: string; rest: string } | null {
  const m = /^(conn:(?:chatgpt|claude-ai):[a-z0-9-]+:)(.+)$/.exec(key)
  return m ? { prefix: m[1], rest: m[2] } : null
}
/** The messages of a conversation already in a journal: ordinal → hash. */
function savedOf(events: readonly JournalEvent[], prefix: string): Map<number, string> {
  const out = new Map<number, string>()
  for (const e of events) {
    if (e.type !== 'message' || !e.key?.startsWith(prefix)) continue
    const m = /^(\d+):([0-9a-f]{16})$/.exec(e.key.slice(prefix.length))
    if (m) out.set(Number(m[1]), m[2])
  }
  return out
}
/** Redaction runs over every string of an event (docs/spec/02-weevbook.md#redaction), the key too: a name that reads
 *  like a secret (`my-api-token`, then `:0:…`) would come out as `[redacted]` and the call could no longer be
 *  recognised. Such a name is replaced before anything is written (chatArgs). */
const keySafe = (key: string) => redactText(key) === key
/** How many messages of a conversation are saved: the ordinals 0, 1, … with no gap. */
const countOf = (saved: Map<number, string>) => {
  let n = 0
  while (saved.has(n)) n++
  return n
}
function openLeg(events: readonly JournalEvent[]): string | null {
  let open: string | null = null
  for (const e of events) {
    if (e.type === 'leg.start') open = e.leg
    else if (e.type === 'leg.end' && e.leg === open) open = null
  }
  return open
}
/** The latest state of each turn. */
function turnsOf(events: readonly JournalEvent[]): Map<number, { state: string; reason?: string; message?: string | null }> {
  const out = new Map<number, { state: string; reason?: string; message?: string | null }>()
  for (const e of events) {
    if (e.type !== 'turn') continue
    const t = out.get(e.turn)
    out.set(e.turn, { state: e.state, reason: e.reason, message: t?.message ?? e.message })
  }
  return out
}
/** A title from the chat itself, when the call gives none: the first request, cut at a word near 60 characters. */
function titleFrom(text: string | undefined): string | undefined {
  const line = (text ?? '').replace(/\s+/g, ' ').trim()
  if (!line) return undefined
  if (line.length <= 60) return line
  const head = line.slice(0, 60)
  const space = head.lastIndexOf(' ')
  return `${space > 30 ? head.slice(0, space) : head}…`
}
const stamp = (at: string) => `${at.slice(0, 10)} ${at.slice(11, 16)} UTC`
const SPEAKER = (e: MessageEvent) => (e.role === 'user' ? 'User' : e.role === 'orchestrator' ? (e.author ?? 'weevboss') : e.app ? APP_NAMES[e.app] : 'Agent') // i18n-ignore: labels of thread.md
const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
/** Words a request names a session with that say nothing of which one (« the weevils session », « mon projet »). */
const FILLER = new Set('the a an my our this that for in on of to session sessions project projects repo le la les un une de du des mon ma mes notre ce cette projet projets dans sur'.split(' ')) // i18n-ignore
const wordsOf = (q: string) => [...new Set(norm(q).split(' ').filter((w) => w.length >= 2 && !FILLER.has(w)))]

/** What a held turn's reason means, for the model to repeat (docs/spec/06-dispatch.md, when nothing matches). */
const HELD: Record<string, string> = { // i18n-ignore
  'no-machine': 'none of the user\'s machines takes work from the weevbook now', // i18n-ignore
  'no-room': 'every account is at its limit for now', // i18n-ignore
  'not-signed-in': 'an account must be signed in again on the machine', // i18n-ignore
  'only-there': 'it can only continue on the machine where it started, which is off', // i18n-ignore
  attempts: 'it stopped three times in a row', // i18n-ignore
  expired: 'it waited more than an hour for a machine and was dropped; ask again if it is still wanted', // i18n-ignore
  stopped: 'it stopped earlier and will not go on by itself; ask again to continue', // i18n-ignore
}

// ---------------------------------------------------------------- which session (send_to_session)

/** A session weevils can write into: not archived, not weevboss, its machine answering, controllable (the same filter
 *  as the direct tools, server/index.ts). */
export const reachable = (s: HostSession) => !s.archived && !s.boss && !s.offline && s.controllable !== false
type Resolved =
  | { session: HostSession; project: string }
  | { choices: { session: HostSession; project: string }[] }
  | { project: { id: string; name: string } }
  | { none: true }

/** The session `words` name: an exact id, then an exact title or project or repo (accents and case folded), then all
 *  the words contained, then most of them. One clear best is it; several equally good are choices, unless they only
 *  share the project that was named (then the working one, else the most recent). No session but a project that
 *  matches: that project (a session starts there). */
export function resolveSession(words: string, sessions: readonly HostSession[], projects: readonly { id: string; name: string }[], projectHint?: string): Resolved {
  const names = new Map(projects.map((p) => [p.id, p.name]))
  const q = norm(words)
  const qWords = wordsOf(words)
  const hint = projectHint ? projectMatch(projectHint, projects) : undefined
  const live = sessions.filter(reachable).filter((s) => !hint || s.projectId === hint.id)
  const scored = live.map((s) => {
    const project = names.get(s.projectId) ?? s.projectId
    const title = norm(s.title ?? '')
    const projectFields = [norm(project), norm(s.projectId), norm(s.repo ?? '')].filter(Boolean)
    let score = 0
    let byProject = false
    if (words.trim() && s.id === words.trim()) score = 600
    else if (q && title === q) score = 500
    else if (q && projectFields.includes(q)) { score = 400; byProject = true }
    else if (qWords.length) {
      const hay = ` ${[title, ...projectFields, norm(s.id)].join(' ')} `
      const inTitle = qWords.filter((w) => ` ${title} `.includes(` ${w}`)).length
      const found = qWords.filter((w) => hay.includes(` ${w}`)).length
      if (found === qWords.length) { score = 300 + inTitle; byProject = inTitle === 0 }
      else if (found) { score = 100 + Math.round((100 * found) / qWords.length) + inTitle; byProject = inTitle === 0 }
    } else if (hint) { score = 400; byProject = true }
    return { s, project, score, byProject }
  }).filter((x) => x.score > 0)
  const best = Math.max(0, ...scored.map((x) => x.score))
  const top = scored.filter((x) => x.score === best)
  const recent = (x: { s: HostSession }, y: { s: HostSession }) => Number(y.s.status === 'working') - Number(x.s.status === 'working') || y.s.lastActivityAt - x.s.lastActivityAt
  if (top.length === 1 && best >= 200) return { session: top[0].s, project: top[0].project }
  if (top.length > 1 && best >= 200) {
    if (top.every((x) => x.byProject) && new Set(top.map((x) => x.s.projectId)).size === 1) {
      const [first] = [...top].sort(recent)
      return { session: first.s, project: first.project }
    }
    return { choices: [...top].sort(recent).slice(0, 5).map((x) => ({ session: x.s, project: x.project })) }
  }
  // Only some words: a project named by them wins over a weak session match.
  const project = hint ?? (words.trim() ? projectMatch(words, projects) : undefined)
  if (project) {
    const inIt = live.filter((s) => s.projectId === project.id).sort((x, y) => recent({ s: x }, { s: y }))
    if (inIt.length) return { session: inIt[0], project: project.name }
    return { project }
  }
  if (top.length === 1) return { session: top[0].s, project: top[0].project }
  if (top.length > 1) return { choices: [...top].sort(recent).slice(0, 5).map((x) => ({ session: x.s, project: x.project })) }
  return { none: true }
}
/** A project named in plain words: its id, its name, their slugs, else every word of the query in one name. */
export function projectMatch(q: string, projects: readonly { id: string; name: string }[]): { id: string; name: string } | undefined {
  const t = q.trim()
  if (!t) return undefined
  const l = t.toLowerCase()
  const exact = projects.find((p) => p.id === t) ?? projects.find((p) => p.name.toLowerCase() === l) ?? projects.find((p) => slugify(p.name) === slugify(t) || slugify(p.id) === slugify(t))
  if (exact) return exact
  const words = wordsOf(t)
  if (!words.length) return undefined
  const all = projects.filter((p) => {
    const hay = ` ${norm(`${p.name} ${p.id}`)} `
    return words.every((w) => hay.includes(` ${w}`))
  })
  return all.length === 1 ? all[0] : undefined
}

// ---------------------------------------------------------------- the connector

/** What a dispatcher answers about a turn the connector accepted: held (rule and reason of docs/spec/06-dispatch.md,
 *  which the result turns into a sentence), or taken (it writes the turn's next events itself). */
export type Dispatch = (thread: string, turn: number) => Promise<{ held: { rule: string; reason: string } } | { taken: true }>
/** Until step 4 wires the dispatcher into weevilsd, no machine publishes an engine table: the dispatcher's answer to
 *  an empty table is to hold the turn (docs/spec/06-dispatch.md, rule `hold`). */
export const NO_DISPATCHER: Dispatch = async () => ({ held: { rule: 'hold', reason: 'no-machine' } })

/** The repositories directly under the project roots (folders with a .git), read again at most once a minute: a chat
 *  that names one is filed under it, like a session started in it (sync.ts projectOf). */
export function reposUnder(roots: readonly string[], now: () => number = Date.now): () => string[] {
  let cache: { at: number; repos: string[] } | null = null
  return () => {
    if (cache && now() - cache.at < 60_000) return cache.repos
    const repos: string[] = []
    for (const root of roots) {
      let names: string[] = []
      try {
        names = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name)
      } catch {
        continue
      }
      for (const name of names) if (fs.existsSync(path.join(root, name, '.git'))) repos.push(name)
    }
    cache = { at: now(), repos }
    return repos
  }
}

export interface ConnectorOptions {
  /** DATA_DIR/weevbook */
  dir: string
  machine: string
  /** The repositories under the project roots: a chat that names one is filed under it. */
  projects?: () => string[]
  dispatch?: Dispatch
  /** Threads (step 4, WEEVILS_THREADS): the request goes to the dispatcher's inbox, which files it with the lease when
   *  the thread is free and places it like any message. The thread may then have a leg: leases decide. */
  accept?: (thread: string, m: { text: string; key: string; app: 'chatgpt' | 'claude-ai'; project?: string | null }) => Promise<void>
  now?: () => number
  /** How long a call waits for the weevbook's lock (the shadow writer holds it a moment at a time). */
  lockMs?: number
  /** How long after a part without `final` main is composed anyway. */
  composeMs?: number
  log?: (line: string) => void
  /** weevils itself, where weevboss runs (server/index.ts): what reaches weevboss and the sessions. Without it a
   *  request about a saved chat is held for the dispatcher (or goes to its inbox with `accept`), and the tools that
   *  need weevils say it does not run here. With it, a request goes to weevboss, whatever `accept` says. */
  host?: ConnectorHost
  /** DATA_DIR/connector-agents.json: the names agents gave, kept across restarts. */
  agentsFile?: string
  /** DATA_DIR/connector-actions.json: what agents set going (check_request), kept across restarts. */
  actionsFile?: string
  /** DATA_DIR/connector-outbox: what weevboss or a session could not take at once, delivered by itself later. */
  outboxDir?: string
  /** DATA_DIR/connector-convs.json: which thread holds each conversation, so no call scans the weevbook for it. */
  convsFile?: string
  /** A new author appeared (authors.ts resetAuthors). */
  onAuthors?: () => void
  /** How long weevboss's reply is waited for (WEEVILS_MAIL_REPLY_MIN's default: 45 min). */
  replyMs?: number
  /** How long before a chat part the busy weevbook could not take is tried again (times the tries so far). */
  retryMs?: number
  /** A model writing the brief of a chat sent whole by a chat app with the 20 Nov list (server/fast.ts smart): the
   *  prompt, a JSON schema, the time it has. Without it, the brief is put together by hand (brief.ts). */
  writeBrief?: (prompt: string, schema: object, ms: number) => Promise<string>
  /** How long the brief writer has before weevils puts the brief together by hand (25 s). */
  briefMs?: number
}
export interface CallContext {
  /** The chat app the token was given to. */
  app: App
  /** This weevils' public address, for links: https://host */
  base: string
  /** The grant the token belongs to: the agent name it gave is kept for it. */
  grant?: string
  /** What the person allowed this connection on the consent page; none recorded: everything. */
  perms?: readonly string[]
  /** The name the person gave the assistant on the consent page. */
  name?: string
  /** When the grant was made (ms): one made before the December list kept the 20 Nov one. */
  created?: number
}

const NOT_HERE = 'weevboss does not run on this machine: nothing was sent. Use the weevils that runs weevboss.' // i18n-ignore
const KEEP_MS = 24 * 3600_000
/** Each read's longest result (LIMITS), the note included. */
const READ_ROOM: Record<string, number> = { list_sessions: LIMITS.list, check_request: LIMITS.check, read_thread: LIMITS.read, thread_status: LIMITS.status }
/** The end of every read's reply: a chat app told the person it had sent a task when it had only read (16 Dec). A
 *  chat app that showed it kept an earlier tool list is told a tool it has. */
const READ_ONLY = 'Nothing was sent: this only read. To send, use send_to_weevboss or send_to_session with a complete brief.' // i18n-ignore
const READ_ONLY_NOV = 'Nothing was sent: this only read. To send, call continue_with_agent with a complete brief as the instruction (no thread needed).' // i18n-ignore
const READ_ONLY_DEC = 'Nothing was sent: this only read. To send, call ask_weevboss with a complete brief as the message.' // i18n-ignore
/** The tools that hand something to weevboss or a session: a failure says so in weevboss's thread. */
const DELIVERS = new Set(['send_to_weevboss', 'send_to_session', 'continue_with_agent', 'ask_weevboss', 'start_session'])
/** Names the December list added to the 20 Nov one (and today's keeps). */
const DEC_NAMES = new Set(['send_to_session', 'list_sessions', 'check_request'])
/** When the December list shipped: a grant made before it holds the 20 Nov list. */
const DEC_LIST_AT = Date.parse('2026-12-13T00:00:00Z')
/** How long the same failure is not told again. */
const TELL_MS = 3 * 3600_000

/** Where a send goes: weevboss, a session, or a new session in a project. */
type Target = { kind: 'boss' } | { kind: 'session'; id: string; title: string; project: string } | { kind: 'start'; projectId: string; project: string; engine?: 'claude' | 'codex' }
/** How a send ended. */
type Outcome =
  | { status: 'delivered' | 'queued' | 'setup' | 'uncertain'; request: string; reason?: string; session?: string; machine?: string; renamed?: string }
  | { status: 'already'; request: string; prior: Action; before?: true }
  | { status: 'failed'; result: ToolResult }
/** core.ts's refusal of the same words to the same session within 10 minutes, in either language. */
const alreadySaid = (m: string | undefined) => m === CoreM.en.alreadySent || m === CoreM.fr.alreadySent
/** A request name the call gave that was already used for other words: this send got a name of its own. */
const renamedNote = (o: { renamed?: string; request: string }) => (o.renamed ? ` The request name "${o.renamed}" was already used for other words, so this one is request "${o.request}".` : '') // i18n-ignore
/** Words as a duplicate is told: case, spaces and punctuation aside (any script kept). */
const fold = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, ' ').trim() || s.trim()
interface Mail { kind: Target['kind']; target: string; text: string; from: string; engine?: 'claude' | 'codex' }

export class Connector {
  private o: ConnectorOptions
  private book: Promise<Weevbook> | null = null
  /** The weevbook, once open: a send reads its facts only if it is there already. */
  private opened: Weevbook | null = null
  private readBook: Promise<Weevbook> | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private readQueue: Promise<unknown> = Promise.resolve()
  /** Conversation prefix → thread (DATA_DIR/connector-convs.json), and the threads already looked at for keys. */
  private convs = new Map<string, string>()
  private scanned = new Set<string>()
  private composeTimer: NodeJS.Timeout | null = null
  /** The call under the lock appended to a thread or composed main. */
  private appended = false
  private names: AgentNames
  /** What agents set going: `<grant, else app>:<request>` → the action, a day. */
  private actions = new Map<string, Action>()
  private minute = new Window(10, 60_000)
  private hour = new Window(100, 3600_000)
  /** Failures told in weevboss's thread: app and reason → when. */
  private told = new Map<string, number>()
  /** Grants (or apps) that called a name of an earlier list: 'nov' (the 20 Nov list) or 'dec'; null: today's. */
  private stale = new Map<string, 'nov' | 'dec' | null>()
  private outbox: Outbox | null = null
  /** Parts of chats sent the 20 Nov way still to be written, by conversation; and the thread each new one goes to. */
  private held = new Map<string, { s: SendArgs; ctx: CallContext; id?: string }[]>()
  private planned = new Map<string, string>()
  /** Sends on their way, by what they send: the same one again waits for it instead of delivering twice. */
  private inflight = new Map<string, Promise<{ out: Outcome; action?: Action }>>()

  constructor(o: ConnectorOptions) {
    this.o = o
    this.names = new AgentNames(o.agentsFile ?? null, o.onAuthors)
    this.loadActions()
    this.loadConvs()
    if (o.outboxDir && o.host) {
      const host = o.host
      this.outbox = new Outbox(o.outboxDir, async (task) => {
        const m = task.body as unknown as Mail
        try {
          if (m.kind === 'boss') {
            await host.toBoss(m.text)
            return { id: 'weevboss' }
          }
          if (m.kind === 'start') {
            const r = await host.start({ projectId: m.target, ...(m.engine ? { tool: m.engine } : {}), text: m.text, from: m.from })
            return { id: r.id }
          }
          await host.send(m.target, m.text, m.from)
          return { id: m.target }
        } catch (e) {
          // The model was told it would land by itself: when it never does (or may not have), the person hears it.
          if (!(e instanceof OutboxDeferred) && !this.alreadyThere(e)) this.failed({ app: m.from.startsWith('claude-ai') ? 'claude-ai' : 'chatgpt', base: '' }, this.unreached(e) ? this.plainWhy(e) : 'unsure')
          throw e
        }
      })
      this.outbox.start()
    }
  }

  /** What agents set going, kept across restarts (DATA_DIR/connector-actions.json): on 15 Dec a restart at night made
   *  check_request answer « no request » for one sent the day before, and the chat app went looking in the weevbook. A
   *  message to weevboss still waiting for its reply is followed again for the time it has left. */
  private loadActions() {
    const file = this.o.actionsFile
    if (!file) return
    let saved: [string, Action][] = []
    try {
      saved = JSON.parse(fs.readFileSync(file, 'utf8')) as [string, Action][]
    } catch {
      return
    }
    const t = this.now()
    for (const [k, a] of Array.isArray(saved) ? saved : []) {
      if (!a || typeof a !== 'object' || typeof a.at !== 'number' || t - a.at > KEEP_MS) continue
      // Keyed by the connection that sent it (before 17 Dec: by its app).
      this.actions.set(a.grant && typeof a.id === 'string' ? `${a.grant}:${a.id}` : k, a)
      if (a.kind === 'boss' && !a.reply && !a.timeout && !a.setup && this.o.host) this.follow(a, a.at)
    }
  }
  private saveActions() {
    this.writeJson(this.o.actionsFile, [...this.actions], 'actions')
  }
  private loadConvs() {
    const file = this.o.convsFile
    if (!file) return
    try {
      const v = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>
      for (const [k, id] of Object.entries(v)) if (typeof id === 'string' && THREAD_RE.test(id)) this.convs.set(k, id)
    } catch {
      /* none yet */
    }
  }
  private writeJson(file: string | undefined, value: unknown, what: string) {
    if (!file) return
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      const tmp = `${file}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 })
      fs.renameSync(tmp, file)
    } catch (e) {
      this.log(`[connector] ${what}: ${(e as Error).message}`)
    }
  }
  /** The agents seen, as weevils' authors (their messages keep their name and colour). */
  authors(): AuthorConfig[] {
    return this.names.authors()
  }
  private now = () => (this.o.now ?? Date.now)()
  private log = (line: string) => (this.o.log ?? ((l: string) => console.error(l)))(line)

  /** Writes run one at a time: the store's lock is per process, not per call. Never on a send's way. */
  private serial<T>(f: () => Promise<T>): Promise<T> {
    const run = this.queue.then(f, f)
    this.queue = run.catch(() => undefined)
    return run
  }
  /** Bookkeeping after a delivery: in the background, its failure logged, never the delivery's. */
  private later(what: string, f: (book: Weevbook) => Promise<unknown>) {
    void this.serial(async () => {
      const r = await this.locked(f)
      if (r && typeof r === 'object' && 'isError' in r && (r as ToolResult).isError) this.log(`[connector] ${what}: ${(r as ToolResult).content[0]?.text}`)
    }).catch((e) => this.log(`[connector] ${what}: ${(e as Error).message}`))
  }
  /** Everything queued behind the calls so far is done (tests, and a clean stop). */
  idle(): Promise<void> {
    return Promise.all([this.queue, this.readQueue]).then(() => undefined)
  }
  private open(): Promise<Weevbook> {
    this.book ??= Weevbook.open(this.o.dir, this.o.machine).then((b) => (this.opened = b), (e) => {
      this.book = null
      throw e
    })
    return this.book
  }
  /** `f` under the weevbook's lock. */
  private async locked<T>(f: (book: Weevbook) => Promise<T>): Promise<T | ToolResult> {
    const book = await this.open()
    if (!(await book.lockWait(this.o.lockMs ?? 10_000))) return failWith(BUSY, 'book')
    this.appended = false
    try {
      return await f(book)
    } finally {
      // Something was appended (even by a call that failed after): the other processes read the weevbook again.
      await book.unlock(this.appended).catch((e) => this.log(`[connector] unlock: ${(e as Error).message}`))
    }
  }
  /** A read: its own instance of the store and its own queue, so it never waits behind the connector's writes (the
   *  store's lock still keeps it from reading a write half done: thread() tidies a folder as it reads it). */
  private reading<T>(f: (book: Weevbook) => Promise<T>): Promise<T | ToolResult> {
    const run = this.readQueue.then(async () => {
      this.readBook ??= Weevbook.open(this.o.dir, this.o.machine).catch((e) => {
        this.readBook = null
        throw e
      })
      const book = await this.readBook
      if (!(await book.lockWait(this.o.lockMs ?? 10_000))) return failWith(BUSY.replace('; nothing was written', ''), 'quiet')
      try {
        return await f(book)
      } finally {
        await book.unlock(false).catch((e) => this.log(`[connector] unlock: ${(e as Error).message}`))
      }
    })
    this.readQueue = run.catch(() => undefined)
    return run
  }

  /** At start, once: the conversations already in the weevbook, found in the background (a weevbook from before the
   *  map was kept), so that no call has to scan for them. */
  warm() {
    void this.open().catch((e) => this.log(`[connector] open: ${(e as Error).message}`))
    if (!this.o.convsFile || fs.existsSync(this.o.convsFile)) return
    this.later('scan', async (book) => {
      await this.find(book, 'conn:chatgpt:\u0000:')
      this.writeJson(this.o.convsFile, Object.fromEntries(this.convs), 'conversations')
    })
  }

  stop() {
    if (this.composeTimer) clearTimeout(this.composeTimer)
    this.composeTimer = null
  }

  /** The earlier tool list a connection showed it kept: in memory, else kept with the grant's name (connector-agents
   *  .json), else from when the grant was made (before 13 Dec: the 20 Nov list, which ChatGPT never fetches again). */
  private staleOf(ctx: CallContext): 'nov' | 'dec' | undefined {
    const who = ctx.grant ?? ctx.app
    if (this.stale.has(who)) return this.stale.get(who) ?? undefined
    const kept = ctx.grant ? this.names.staleOf(ctx.grant) : undefined
    if (kept) return kept
    return ctx.created !== undefined && ctx.created < DEC_LIST_AT ? 'nov' : undefined
  }
  private setStale(ctx: CallContext, list: 'nov' | 'dec' | undefined) {
    const who = ctx.grant ?? ctx.app
    this.stale.set(who, list ?? null)
    if (ctx.grant) this.names.setStale(ctx.grant, list ?? null)
  }

  /** One tool call. Never throws: a failure is a result with isError and one sentence. Every call is logged (the
   *  connector's log file, server/connector/log.ts): the tool, the shape of its arguments, the result. A delivery that
   *  fails also says so in weevboss's thread, in plain words (failed()). */
  async call(name: string, args: unknown, ctx: CallContext): Promise<ToolResult> {
    const t0 = this.now()
    const r = await this.run(name, args, ctx)
    const text = r.content[0]?.text ?? ''
    this.log(`[connector] ${APP_NAMES[ctx.app] ?? ctx.app}${ctx.grant ? ` ${ctx.grant}` : ''} ${name.replace(/[^\w.-]/g, '?').slice(0, 60)} ${shapeOf(args)} → ${r.isError ? 'refused' : 'ok'} in ${this.now() - t0} ms: ${cut(text.replace(/\s+/g, ' '), 300)}`) // i18n-ignore: log
    const plain = PLAIN.get(r) ?? 'other'
    if (r.isError && DELIVERS.has(name) && plain !== 'quiet') this.failed(ctx, plain)
    return r
  }

  /** The call, and the note a read ends with. */
  private async run(name: string, raw: unknown, ctx: CallContext): Promise<ToolResult> {
    const a: Args = raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...(raw as Args) } : {}
    const seen = this.staleOf(ctx)
    let list = seen
    if (name === 'continue_with_agent' || name === 'thread_status' || (name === 'send_to_weevboss' && isOldSend(a))) list = 'nov'
    else if ((name === 'ask_weevboss' || name === 'start_session') && seen !== 'nov') list = 'dec'
    // A name the 20 Nov list lacked: at least the December one; a name only today's list has: today's.
    else if (DEC_NAMES.has(name) && seen === 'nov') list = 'dec'
    else if (name === 'save_chat_to_weevbook') list = undefined
    if (list !== seen) this.setStale(ctx, list)
    let r: ToolResult
    try {
      r = await this.act(name, a, ctx)
    } catch (e) {
      if (e instanceof Refusal) return failWith(e.message, e.plain ?? 'other')
      this.log(`[connector] ${name}: ${(e as Error).stack ?? e}`)
      return failWith('weevils could not do it. Try again in a minute.', 'other') // i18n-ignore
    }
    if (r.isError || !READS.has(name)) return r
    const stale = this.staleOf(ctx)
    const tail = `\n\n${stale === 'nov' ? READ_ONLY_NOV : stale === 'dec' ? READ_ONLY_DEC : READ_ONLY}`
    const last = r.content.at(-1)
    if (!last) return r
    const room = READ_ROOM[name]
    const body = room ? cut(last.text, room - tail.length) : last.text
    return { ...r, content: [...r.content.slice(0, -1), { ...last, text: `${body}${tail}` }] }
  }

  /** A call outside what the person allowed: one sentence, nothing else. */
  private notAllowed(ctx: CallContext, p: Perm): ToolResult {
    return failWith(`This connection was not allowed to ${PERM_SAID[p]}. To allow it, reconnect weevils in ${APP_NAMES[ctx.app]} and tick it.`, 'quiet') // i18n-ignore
  }

  private async act(name: string, a: Args, ctx: CallContext): Promise<ToolResult> {
    const p = ctx.perms
    const need = (perm: Perm) => (has(p, perm) ? null : this.notAllowed(ctx, perm))
    switch (name) {
      case 'send_to_weevboss':
        if (isOldSend(a)) return this.oldSend(a, ctx)
        return need('boss') ?? this.toBossTool(a, ctx)
      case 'ask_weevboss':
        return need('boss') ?? this.toBossTool(a, ctx, 'ask_weevboss')
      case 'send_to_session':
        return need('sessions') ?? this.toSessionTool(a, ctx)
      case 'start_session':
        return need('sessions') ?? this.startTool(a, ctx)
      case 'continue_with_agent':
        return this.continueTool(a, ctx)
      case 'list_sessions':
        return has(p, 'read') || has(p, 'sessions') ? this.list(a) : this.notAllowed(ctx, 'read')
      case 'check_request':
        return has(p, 'read') || has(p, 'boss') || has(p, 'sessions') ? this.check(a, ctx) : this.notAllowed(ctx, 'read')
      case 'save_chat_to_weevbook':
        return need('save') ?? this.saveTool(a, ctx)
      case 'search_weevbook':
        return need('read') ?? this.asRead(() => this.reading((book) => this.search(book, a)))
      case 'read_thread':
        return need('read') ?? this.asRead(() => this.reading((book) => this.read(book, a)))
      case 'thread_status':
        return need('read') ?? this.asRead(() => this.reading((book) => this.status(book, a, ctx)))
    }
    return failWith(`There is no tool "${name}". The tools are ${TOOLS.map((t) => t.name).join(', ')}.`, 'quiet') // i18n-ignore
  }
  private async asRead(f: () => Promise<ToolResult>): Promise<ToolResult> {
    try {
      return await f()
    } catch (e) {
      if (e instanceof Refusal) return failWith(e.message, e.plain ?? 'other')
      this.log(`[connector] read: ${(e as Error).stack ?? e}`)
      return failWith('The weevbook could not be read. Try again in a minute.', 'quiet') // i18n-ignore
    }
  }

  /** One short line of weevils' own in weevboss's thread (a note, never inside an agent's words). */
  private note(text: string) {
    try { this.o.host?.notice?.(text) } catch (e) { this.log(`[connector] notice: ${(e as Error).message}`) }
  }

  /** A connected agent's delivery failed: one plain line from weevils in weevboss's thread (the person would never
   *  know otherwise: the chat app may say nothing, or something else). The exact refusal is in the log file. The same
   *  failure again within 3 hours adds nothing. In the language the person reads weevils in. */
  private failed(ctx: CallContext, plain: Plain) {
    const host = this.o.host
    if (!host?.notice || plain === 'quiet') return
    const line = forReader(() => {
      const t = tr(CM)
      const why = typeof plain === 'object' ? plain.said.replace(/[.\s]+$/, '') : { form: t.whyForm, boss: t.whyBoss, limit: t.whyLimit, book: t.whyBook, here: t.whyHere, other: t.whyOther, unsure: t.whyUnsure }[plain]
      return { why, text: t.failed(APP_NAMES[ctx.app] ?? ctx.app, why) }
    })
    const key = `${ctx.app}\n${line.why}`
    const now = this.now()
    for (const [k, at] of this.told) if (now - at > TELL_MS) this.told.delete(k)
    if (this.told.has(key)) return
    this.told.set(key, now)
    try {
      host.notice(line.text)
    } catch (e) {
      this.log(`[connector] notice: ${(e as Error).message}`)
    }
  }

  // -------------------------------------------------------------- delivering

  /** Over an agent key's limits: 10 a minute, 100 an hour, per author. */
  private limited(author: string): boolean {
    const t = this.now()
    return !(this.minute.take(author, t) && this.hour.take(author, t))
  }
  /** Why weevils could not deliver, in one clause, for the model. */
  private why(e: unknown): string {
    if (e instanceof OutboxDeferred) return 'its AI is busy or at its limit' // i18n-ignore
    if (e instanceof OutboxError) return cut(e.message.replace(/[.\s]+$/, ''), 160)
    this.log(`[connector] delivery: ${(e as Error).message}`)
    return 'weevils could not reach it' // i18n-ignore
  }
  /** The same, for the person: an OutboxError's own sentence is already in their language. */
  private plainWhy(e: unknown): Plain {
    if (e instanceof OutboxDeferred) return 'boss'
    if (e instanceof OutboxError) return { said: cut(e.message, 200) }
    return 'other'
  }
  /** Nothing reached the target: a refusal before anything was sent (an OutboxError under 500), or a connection that
   *  never opened. Anything else (a timeout, a connection lost on the way) broke off after it may have arrived: the
   *  line server/outbox.ts draws too. */
  private unreached(e: unknown): boolean {
    return notConnected(e) || (e instanceof OutboxError && e.status < 500)
  }
  /** core.ts refused the same words to the same session within 10 minutes: they are there already. */
  private alreadyThere(e: unknown): boolean {
    return e instanceof OutboxError && e.status === 409 && alreadySaid(e.message)
  }
  private keep(key: string, action: Action): Action {
    const t = this.now()
    for (const [k, x] of this.actions) if (t - x.at > KEEP_MS) this.actions.delete(k)
    while (this.actions.size >= 500) this.actions.delete(this.actions.keys().next().value!)
    this.actions.set(key, action)
    this.saveActions()
    return action
  }
  /** An earlier send still stands for the same words: anything but one the outbox gave up on before it reached its
   *  target (then the same words may go again). */
  private counts(a: Action): boolean {
    const r = a.outbox ? this.outbox?.get(a.outbox) : undefined
    return !(r?.status === 'failed' && !alreadySaid(r.error))
  }
  /** weevboss's reply to a message sent at `since`, awaited in the background (like an agent key's), for what is left
   *  of the wait. */
  private follow(action: Action, since = this.now()) {
    const left = Math.max(60_000, (this.o.replyMs ?? 45 * 60_000) - (this.now() - since))
    void this.o.host!.bossReply(since, left)
      .catch(() => null)
      .then((reply) => {
        if (reply) action.reply = reply
        else action.timeout = true
        this.saveActions()
      })
  }

  /**
   * One send, delivered first. Delivered once: the same send already on its way (a client that fired twice) waits for
   * it; a request name is this connection's own, and the same name for the same words (what they are about included)
   * is the same request for a day, while the same name for other words is a new request under a name of its own;
   * without a name, the same words to the same place within 10 minutes. An earlier send the outbox gave up on does not
   * count: the same words go again. Then the agent key's limits; then the delivery call itself, whose own answer alone
   * decides the result. weevboss or a session that cannot take it this second (OutboxDeferred) gets it from the
   * durable outbox, by itself. Nothing here waits on the weevbook.
   */
  private async deliver(ctx: CallContext, who: { id: string; name: string }, target: Target, text: string, words: string, request?: string, about = ''): Promise<Outcome> {
    const where = target.kind === 'boss' ? 'weevboss' : target.kind === 'session' ? target.id : `start:${target.projectId}`
    const owner = ctx.grant ?? ctx.app
    const hash = digest(JSON.stringify([owner, where, about, fold(words)])).slice(0, 40)
    const t = this.now()
    const going = this.inflight.get(hash)
    if (going) {
      const { out, action } = await going
      return out.status === 'failed' || !action ? out : { status: 'already', request: action.id, prior: action }
    }
    let renamed: string | undefined
    if (request) {
      const key = `${owner}:${request}`
      const prior = this.actions.get(key)
      if (prior && !this.counts(prior)) this.actions.delete(key)
      else if (prior && (!prior.hash || prior.hash === hash)) return { status: 'already', request, prior }
      else if (prior) {
        renamed = request
        request = undefined
      }
    } else {
      for (const [k, x] of this.actions) {
        if (x.hash !== hash || t - x.at >= SAME_MS) continue
        if (!this.counts(x)) {
          this.actions.delete(k)
          continue
        }
        return { status: 'already', request: x.id, prior: x }
      }
    }
    if (this.limited(who.id)) return { status: 'failed', result: failWith(LIMITED, 'limit') }
    const run = this.attempt(owner, who, target, text, hash, request ?? madeRequest(t), t)
    this.inflight.set(hash, run)
    try {
      const { out } = await run
      return renamed && (out.status === 'delivered' || out.status === 'queued' || out.status === 'setup' || out.status === 'uncertain') ? { ...out, renamed } : out
    } finally {
      this.inflight.delete(hash)
    }
  }

  /** The delivery call, and what is kept of it (check_request, the same words again). */
  private async attempt(owner: string, who: { id: string; name: string }, target: Target, text: string, hash: string, req: string, t: number): Promise<{ out: Outcome; action?: Action }> {
    const host = this.o.host!
    const where = target.kind === 'boss' ? 'weevboss' : target.kind === 'session' ? target.id : `start:${target.projectId}`
    const kind: Action['kind'] = target.kind === 'boss' ? 'boss' : target.kind === 'session' ? 'session' : 'start'
    const action: Action = { id: req, author: who.id, kind, at: t, hash, grant: owner, ...(target.kind === 'session' ? { session: target.id, title: target.title } : {}) }
    const kept = (out: Outcome) => {
      this.keep(`${owner}:${req}`, action)
      if (kind === 'boss' && !action.setup && !action.unsure) this.follow(action, t)
      return { out, action }
    }
    try {
      if (target.kind === 'boss') {
        const r = await host.toBoss(text)
        if (r === 'setup') action.setup = true
        return kept({ status: r === 'setup' ? 'setup' : 'delivered', request: req })
      }
      if (target.kind === 'session') {
        await host.send(target.id, text, who.id)
        return kept({ status: 'delivered', request: req, session: target.id })
      }
      const r = await host.start({ projectId: target.projectId, ...(target.engine ? { tool: target.engine } : {}), text, from: who.id })
      action.session = r.id
      return kept({ status: 'delivered', request: req, session: r.id, ...(r.machine ? { machine: r.machine } : {}) })
    } catch (e) {
      // The same words reached the session less than 10 minutes ago (another call, weevboss, a side talk): there already.
      if (this.alreadyThere(e)) return kept({ status: 'already', request: req, prior: action, before: true })
      if (e instanceof OutboxDeferred && this.outbox) {
        const mail: Mail = { kind: target.kind, target: target.kind === 'boss' ? 'weevboss' : target.kind === 'session' ? target.id : target.projectId, text, from: who.id, ...(target.kind === 'start' && target.engine ? { engine: target.engine } : {}) }
        // One outbox entry per send (the outbox delivers an id at most once: the same words again later are a new send).
        const id = `conn-${digest(`${hash}:${req}:${t}`).slice(0, 40)}`
        try {
          this.outbox.accept(id, { url: '/connector', lane: where, body: mail as unknown as Record<string, unknown> })
        } catch (err) {
          return { out: { status: 'failed', result: failWith(`Not delivered: ${this.why(err)}. Nothing was sent.`, this.plainWhy(err)) } } // i18n-ignore
        }
        action.outbox = id
        return kept({ status: 'queued', request: req, reason: this.why(e) })
      }
      if (e instanceof OutboxDeferred || this.unreached(e)) {
        return { out: { status: 'failed', result: failWith(`Not delivered: ${this.why(e)}. Nothing was sent.`, this.plainWhy(e)) } } // i18n-ignore
      }
      // It broke off after it may have arrived: kept under its words, so that a retry does not send it twice.
      action.unsure = true
      return kept({ status: 'uncertain', request: req, reason: this.why(e) })
    }
  }

  /** The result of a send, in one or two sentences the model can repeat. */
  private result(o: Outcome, dest: string, who: { name: string }, follow: string, extra = ''): ToolResult {
    if (o.status === 'failed') return o.result
    const r = o.request
    const tail = extra ? ` ${extra}` : ''
    if (o.status === 'already') return ok(cut(`${this.already(o)}${tail}`, LIMITS.send))
    if (o.status === 'uncertain') return this.unsure(o, dest)
    const renamed = renamedNote(o)
    switch (o.status) {
      case 'setup':
        return ok(cut(`Queued: weevboss is not signed in right now; it will see it after sign-in (request "${r}").${renamed}${tail}`, LIMITS.send)) // i18n-ignore
      case 'queued':
        return ok(cut(`Queued: ${dest} can't take it this second (${o.reason}); it will land by itself — check_request ${r} tells when.${renamed}${tail}`, LIMITS.send)) // i18n-ignore
      default:
        return ok(cut(`Delivered ${dest === 'weevboss' ? 'to weevboss' : dest}, signed ${who.name} (request "${r}"). ${follow}${renamed}${tail}`, LIMITS.send)) // i18n-ignore
    }
  }
  /** An earlier send of the same thing, said as it stands: never « delivered » when it was not. */
  private already(o: Extract<Outcome, { status: 'already' }>): string {
    const p = o.prior
    if (o.before) return `Already there: the same words reached it less than 10 minutes ago, so nothing was sent twice (request "${o.request}").` // i18n-ignore
    const entry = p.outbox ? this.outbox?.get(p.outbox)?.status : undefined
    const at = `at ${hhmm(p.at)} as request "${o.request}"` // i18n-ignore
    if (p.unsure || entry === 'uncertain') return `Maybe already delivered ${at}: weevils could not confirm it arrived, so it was not sent again. check_request says where it stands; the user sees it in weevils.` // i18n-ignore
    if (entry === 'accepted' || entry === 'delivering') return `Already queued ${at}: it lands by itself, nothing was sent twice. check_request says where it stands.` // i18n-ignore
    if (p.setup) return `Already queued ${at}: weevboss is not signed in right now and will see it after sign-in; nothing was sent twice.` // i18n-ignore
    return `Already delivered ${at}: nothing was sent twice. check_request says where it stands.` // i18n-ignore
  }
  /** A delivery that broke off after it may have arrived: not « delivered », not « nothing was sent ». */
  private unsure(o: { request: string; reason?: string }, dest: string): ToolResult {
    return failWith(`Not confirmed: ${o.reason}, and weevils cannot tell whether it reached ${dest}. Do not send it again: check_request ${o.request} says where it stands.`, 'unsure') // i18n-ignore
  }

  // -------------------------------------------------------------- send_to_weevboss, ask_weevboss

  private async toBossTool(a: Args, ctx: CallContext, tool = 'send_to_weevboss'): Promise<ToolResult> {
    if (!this.o.host) return failWith(NOT_HERE, 'here')
    const text = textArg(a)
    if (!text) return failWith('Nothing to send: the message is empty.', 'form') // i18n-ignore
    const b = this.briefArg(a, text)
    const why = fragmentWhy(text, b.intent, b.userWords)
    if (why) return this.redo(tool, 'message', why, text)
    const who = this.names.resolve(ctx.app, ctx.grant, pick(a, FROM_NAMES), ctx.name)
    const o = await this.deliver(ctx, who, { kind: 'boss' }, signAs(who.id, briefText(b, APP_NAMES[ctx.app] ?? who.name)), text, requestArg(a))
    return this.result(o, 'weevboss', who, this.toldBoss(b))
  }

  /** The brief a send carries besides its words (brief.ts): intent, project, the person's words, the turns. */
  private briefArg(a: Args, text: string, withProject = true): Brief {
    const userWords = pick(a, ['user_words', 'userWords', 'quote', 'user_quote', 'said'])
    const project = withProject ? pick(a, PROJECT_NAMES) : undefined
    const context = contextOf(a.context ?? a.turns ?? a.summary)
    return { message: text, intent: intentOf(a.intent ?? a.kind ?? a.type), ...(project ? { project: project.slice(0, 80) } : {}), ...(userWords ? { userWords } : {}), ...(context ? { context } : {}) }
  }
  /** A fragment sent as a brief: not sent, and the model is told exactly what to send instead. Nothing to tell the
   *  person: the chat app sends again. */
  private redo(tool: string, field: string, why: string, text: string): ToolResult {
    const r: ToolResult = { content: [{ type: 'text', text: cut(redo(tool, field, why, text), LIMITS.redo) }], isError: true }
    PLAIN.set(r, 'quiet')
    return r
  }
  /** What the model tells the person after a delivery: what weevboss got, as what. */
  private toldBoss(b: Brief): string {
    const what = b.intent === 'correction' ? 'a correction' : b.intent === 'question' ? 'a question' : b.intent === 'new_task' ? 'a new task' : 'a message' // i18n-ignore
    return `weevboss received it as ${what} in their weevboss thread and answers there; tell the user it is with weevboss. check_request tells when it answers.` // i18n-ignore
  }

  // -------------------------------------------------------------- send_to_session, start_session

  private sessionNote(who: { name: string }) {
    return forReader(() => hidden(tr(CM).sessionGuard(who.name)))
  }
  /** `link`: « The full chat » of the chat a 20 Nov continue_with_agent was about, under the message; `about`: that
   *  chat, for telling a duplicate. */
  private async toSessionTool(a: Args, ctx: CallContext, text = textArg(a, ['message']), link = '', about = '', via: { tool: string; field: string } = { tool: 'send_to_session', field: 'message' }): Promise<ToolResult> {
    const host = this.o.host
    if (!host) return failWith(NOT_HERE, 'here')
    if (!text) return failWith('Nothing to send: the message is empty.', 'form') // i18n-ignore
    // Where it lands names its project already; weevboss, if it gets it instead, is told the project hint.
    const b = this.briefArg(a, text, false)
    const bad = fragmentWhy(text, b.intent, b.userWords)
    if (bad) return this.redo(via.tool, via.field, bad, text)
    const from = APP_NAMES[ctx.app] ?? ctx.app
    const hint = pick(a, PROJECT_NAMES)
    const words = pick(a, SESSION_NAMES) ?? hint ?? ''
    const who = this.names.resolve(ctx.app, ctx.grant, pick(a, FROM_NAMES), ctx.name)
    const request = requestArg(a)
    const r = resolveSession(words, host.sessions(), host.projects(), words === hint ? undefined : hint)
    if ('choices' in r) {
      const lines = r.choices.map((c) => `- "${cut(c.session.title || 'Untitled', 80)}" (project ${c.project}, ${STATE[c.session.status]})`) // i18n-ignore
      return ok(cut(`Not sent yet: which one? Several sessions match "${cut(words, 80)}":\n${lines.join('\n')}\nCall send_to_session again with the title of the one you mean.`, LIMITS.send)) // i18n-ignore
    }
    if ('session' in r) {
      const s = r.session
      const title = cut(s.title || 'Untitled', 80)
      const o = await this.deliver(ctx, who, { kind: 'session', id: s.id, title, project: r.project }, signAs(who.id, `${briefText(b, from, link)}${this.sessionNote(who)}`), text, request, about)
      if (o.status === 'delivered') return ok(cut(`Delivered into "${title}" (project ${r.project}), signed ${who.name} (request "${o.request}"). Its agent received your brief and works on it now; tell the user it is there. check_request tells when it is done or waits for them.${renamedNote(o)}`, LIMITS.send)) // i18n-ignore
      return this.result(o, `"${title}"`, who, '')
    }
    if ('project' in r) return this.startIn(r.project, b, who, ctx, request, undefined, link, about)
    // Nothing of the user's matches: weevboss gets it, and routes it.
    if (!has(ctx.perms, 'boss')) return failWith(`No session matches "${cut(words, 80)}". Nothing was sent; list_sessions gives the names.`, 'quiet') // i18n-ignore
    // The words name nothing weevils knows: the agent's own, so never a ⟦weevils …⟧ block of theirs (said).
    // The agent's words stay its own: what weevils adds (the session it could not find) rides in the hidden block for
    // weevboss, and the person reads it as one short note of weevils', in their language, never inside the agent's words.
    const meant = words ? hidden(`meant for the session "${said(cut(words, 80)).replace(/⟧/g, ']')}", which weevils could not find: route it`) : '' // i18n-ignore: for weevboss
    const o = await this.deliver(ctx, who, { kind: 'boss' }, signAs(who.id, `${briefText({ ...b, ...(hint ? { project: hint.slice(0, 80) } : {}) }, from, link)}${meant}`), `${words}\n${text}`, request, about)
    if (words && (o.status === 'delivered' || o.status === 'queued' || o.status === 'setup')) this.note(forReader(() => tr(CM).forSession(APP_NAMES[ctx.app] ?? ctx.app, said(cut(words, 80)))))
    const lead = words ? `No session matches "${cut(words, 80)}"` : 'No session was named' // i18n-ignore
    if (o.status === 'delivered') return ok(cut(`${lead}: delivered to weevboss instead, who will route it (request "${o.request}", signed ${who.name}).${renamedNote(o)}`, LIMITS.send)) // i18n-ignore
    if (o.status === 'queued' || o.status === 'setup') return ok(cut(`${lead}: queued for weevboss instead, who will route it; it lands by itself — check_request ${o.request} tells when.${renamedNote(o)}`, LIMITS.send)) // i18n-ignore
    return this.result(o, 'weevboss', who, '')
  }

  /** A new session in a project, its brief the message, signed by the agent (start_session, and send_to_session to a
   *  project with no live session). */
  private async startIn(project: { id: string; name: string }, b: Brief, who: { id: string; name: string }, ctx: CallContext, request?: string, engine?: 'claude' | 'codex', link = '', about = ''): Promise<ToolResult> {
    const o = await this.deliver(ctx, who, { kind: 'start', projectId: project.id, project: project.name, ...(engine ? { engine } : {}) }, signAs(who.id, `${briefText(b, APP_NAMES[ctx.app] ?? ctx.app, link)}${this.sessionNote(who)}`), b.message, request, about)
    if (o.status === 'delivered') {
      return ok(cut(`Delivered: started a session in ${project.name} with your message (session ${o.session}${o.machine ? `, on ${o.machine}` : ''}), launched by ${who.name} (request "${o.request}"). check_request tells when it works, waits for the user or is done.${renamedNote(o)}`, LIMITS.send)) // i18n-ignore
    }
    return this.result(o, `a new session in ${project.name}`, who, '')
  }

  private async startTool(a: Args, ctx: CallContext): Promise<ToolResult> {
    const host = this.o.host
    if (!host) return failWith(NOT_HERE, 'here')
    const text = textArg(a, ['brief'])
    if (!text) return failWith('Nothing to send: the brief is empty.', 'form') // i18n-ignore
    const words = pick(a, PROJECT_NAMES) ?? pick(a, SESSION_NAMES) ?? ''
    const engine = a.engine === 'claude' || a.engine === 'codex' ? a.engine : undefined
    const who = this.names.resolve(ctx.app, ctx.grant, pick(a, FROM_NAMES), ctx.name)
    const project = projectMatch(words, host.projects())
    const b = this.briefArg(a, text, false)
    const bad = fragmentWhy(text, b.intent, b.userWords)
    if (bad) return this.redo('start_session', 'brief', bad, text)
    if (project) return this.startIn(project, b, who, ctx, requestArg(a), engine)
    // No such project: to the session it may name, else weevboss routes it.
    return this.toSessionTool({ ...a, session: words, project: undefined }, ctx, text, '', '', { tool: 'start_session', field: 'brief' })
  }

  // -------------------------------------------------------------- continue_with_agent (the 20 Nov name)

  /** The instruction, delivered at once: to weevboss (with « The full chat » when the chat is known), or to the
   *  session or project it names. No saved chat is needed. Where weevboss does not run, the request about a saved
   *  chat is held for the dispatcher as before. */
  private async continueTool(a: Args, ctx: CallContext): Promise<ToolResult> {
    const text = textArg(a, ['instruction'])
    if (!text) return failWith('Nothing to send: the instruction is empty.', 'form') // i18n-ignore
    const host = this.o.host
    if (!host) {
      // Where weevboss does not run, the request is filed in the saved chat and sets agents working: both allowed.
      if (!has(ctx.perms, 'save')) return this.notAllowed(ctx, 'save')
      if (!has(ctx.perms, 'sessions') && !has(ctx.perms, 'boss')) return this.notAllowed(ctx, 'sessions')
      return this.serial(async () => (await this.locked((book) => this.continueHeld(book, a, text, ctx))) as ToolResult).catch((e) => {
        if (e instanceof Refusal) return failWith(e.message, e.plain ?? 'other')
        this.log(`[connector] continue_with_agent: ${(e as Error).stack ?? e}`)
        return failWith(FAILED, 'book')
      })
    }
    const toSession = !!pick(a, ['session', 'session_id', 'sessionId', 'session_name', 'sessionName', ...PROJECT_NAMES])
    if (toSession ? !has(ctx.perms, 'sessions') : !has(ctx.perms, 'boss')) return this.notAllowed(ctx, toSession ? 'sessions' : 'boss')
    const b = this.briefArg(a, text)
    const bad = fragmentWhy(text, b.intent, b.userWords)
    if (bad) return this.redo('continue_with_agent', 'instruction', bad, text)
    const chat = chatArgs(a)
    const prefix = prefixOf(ctx.app, chat.conversation ?? chat.thread?.toLowerCase() ?? '')
    const id = chat.thread ?? (chat.conversation ? (this.convs.get(prefix) ?? this.planned.get(prefix)) : undefined)
    // What the call is about: two chats asking the same words are two requests.
    const about = id ?? chat.conversation ?? ''
    const facts = id ? await this.facts(id) : null
    const link = id ? forReader(() => chatLink(id, said(cut(facts?.title || 'Untitled', 120)), facts?.n ?? 0, `${ctx.base}/t/${id}`, facts?.file ?? this.o.dir)) : '' // i18n-ignore: the title's fallback
    // To the session or project it names, the chat it is about still under it (20 Nov: `project` filed the chat).
    if (toSession) return this.toSessionTool(a, ctx, text, link, about, { tool: 'continue_with_agent', field: 'instruction' })
    const who = this.names.resolve(ctx.app, ctx.grant, pick(a, FROM_NAMES), ctx.name)
    const request = requestArg(a)
    const o = await this.deliver(ctx, who, { kind: 'boss' }, signAs(who.id, briefText(b, APP_NAMES[ctx.app] ?? who.name, link)), text, request, about)
    // The request in the thread too, afterwards, when no engine writes it (a leg:null message would cross its leg).
    if (id && (o.status === 'delivered' || o.status === 'queued' || o.status === 'setup') && has(ctx.perms, 'save')) {
      const key = `${prefix}req:${o.request}`
      const project = chat.project
      this.later('request', async (book) => {
        const before = (await book.thread(id))?.journal.events
        if (!before || openLeg(before) || before.some((e) => e.type === 'message' && e.key === key)) return
        const now = this.now()
        const at = new Date(now).toISOString()
        const drafts: EventDraft[] = [{ id: ulid(now), at, leg: null, type: 'message', role: 'user', text, source: 'connector', app: ctx.app, key }]
        const p = project !== undefined ? slugify(project) || null : undefined
        if (p && p !== deriveMeta(before).project) drafts.push({ id: ulid(now), at, leg: null, type: 'meta', project: p })
        await this.append(book, id, drafts)
        await this.publish(book, id, `request · ${ctx.app} · ${this.o.machine}`, true) // i18n-ignore: commit subject
      })
    }
    const full = id ? `The full chat: ${ctx.base}/t/${id}` : '' // i18n-ignore
    return this.result(o, 'weevboss', who, this.toldBoss(b), full)
  }

  /** A thread's title, how many messages it holds and its readable file, read without the lock (its files are
   *  written whole), for « The full chat ». */
  private async facts(id: string): Promise<{ title: string; n: number; file: string } | null> {
    // Never behind opening the weevbook (a scan, git on a new install): opened already, or within a moment, else none.
    const book = this.opened ?? (await Promise.race([this.open().catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 300).unref?.())]))
    const rel = book?.pathOf(id)
    if (!book || !rel) return null
    const events = parseJournal(await fsp.readFile(path.join(book.abs(rel), 'events.jsonl'), 'utf8').catch(() => '')).events
    return { title: events.length ? deriveMeta(events).title : '', n: events.filter((e) => e.type === 'message').length, file: path.join(book.abs(rel), 'thread.md') }
  }

  // -------------------------------------------------------------- send_to_weevboss the 20 Nov way, save_chat_to_weevbook

  /** A chat app that kept the 20 Nov list « sends to weevboss » by sending the whole chat. It is saved as before; on
   *  its last part weevboss gets a short message at once, before any of the weevbook's work: the agent's note, else
   *  the person's last ask, with « The full chat ». Never « here is our chat ». */
  private async oldSend(a: Args, ctx: CallContext): Promise<ToolResult> {
    const s = chatArgs(a)
    const canSave = has(ctx.perms, 'save')
    const canBoss = has(ctx.perms, 'boss') && !!this.o.host
    if (!s.messages.length) return failWith('Nothing to send: the chat is empty.', 'form') // i18n-ignore
    if (!canSave && !canBoss) return this.notAllowed(ctx, has(ctx.perms, 'boss') ? 'save' : 'boss')
    const prefix = s.conversation ? prefixOf(ctx.app, s.conversation) : prefixOf(ctx.app, s.thread!.toLowerCase())
    if (!canBoss) {
      if (!canSave) return ok('Nothing sent yet: send the last part (final: true) to hand it to weevboss.') // i18n-ignore
      return this.saveAwaited(s, ctx)
    }
    // The thread the chat goes to, chosen now: every part, and the link weevboss gets, name the same one.
    const known = s.thread ?? this.convs.get(prefix) ?? this.planned.get(prefix)
    const id = canSave ? (known ?? ulid(this.now())) : known
    if (id && canSave && !s.thread && !this.convs.has(prefix)) this.planned.set(prefix, id)
    if (!s.final) {
      // A part before the last: taken at once and written in the background, in order; it sends nothing yet.
      if (!canSave) return ok('Nothing sent yet: send the last part (final: true) to hand it to weevboss.') // i18n-ignore
      this.queuePart(prefix, s, ctx, id)
      const last = s.offset + s.messages.length - 1
      return ok(cut(`Received messages ${s.offset} to ${last}. Send the next part with offset ${last + 1}; the last part (final: true) hands it to weevboss.`, LIMITS.part)) // i18n-ignore
    }
    const users = s.messages.filter((m) => m.role === 'user')
    const last = cut((users.at(-1) ?? s.messages.at(-1)!).text.trim(), 600)
    const ask = s.note ?? last
    const title = s.title || titleFrom(users[0]?.text) || 'Untitled' // i18n-ignore: the title's fallback, like thread.md
    const who = this.names.resolve(ctx.app, ctx.grant, s.from, ctx.name)
    const facts = id && known ? await this.facts(id) : null
    const link = id ? forReader(() => chatLink(id, said(cut(title, 120)), s.offset + s.messages.length, `${ctx.base}/t/${id}`, facts?.file ?? this.o.dir)) : ''
    // What the words are about: the person's last ask is often « send this to weevboss », in every chat.
    // weevboss acts on a brief, never on the chat's last words (« send this to weevboss », 18 Dec): the agent's note
    // when it is one, the last ask of a short chat when it is one, else a brief written from the whole chat.
    const app = APP_NAMES[ctx.app] ?? ctx.app
    const earlier = (this.held.get(prefix) ?? []).filter((x) => x.s.offset < s.offset).sort((x, y) => x.s.offset - y.s.offset).flatMap((x) => x.s.messages)
    const brief: Brief = s.note && !fragmentWhy(s.note) ? { message: s.note }
      : s.messages.length <= 4 && !fragmentWhy(last) ? { message: last }
      : await briefOfChat([...earlier, ...s.messages], last, app, this.o.writeBrief, this.o.briefMs ?? 25_000, this.log)
    const o = await this.deliver(ctx, who, { kind: 'boss' }, signAs(who.id, briefText(brief, app, link)), ask, requestArg(a), id ?? prefix)
    if (canSave) this.queuePart(prefix, s, ctx, id)
    const saving = id && canSave ? `The chat is being saved: ${ctx.base}/t/${id}` : '' // i18n-ignore
    if (o.status === 'failed') return failWith(`${o.result.content[0].text}${saving ? ` ${saving}` : ''}`, PLAIN.get(o.result) ?? 'other')
    const wrote = brief.writtenBy ? ' weevils wrote this brief from the whole chat, since the chat\'s last words alone were not one.' : '' // i18n-ignore
    return this.result(o, 'weevboss', who, `${this.toldBoss(brief)}${wrote}`, `${saving}${saving ? ' ' : ''}${STALE_NOTE(APP_NAMES[ctx.app])}`)
  }

  /** A part of a chat sent the 20 Nov way, to be written in the background: behind the parts of the same chat still
   *  waiting (a weevbook busy a moment keeps them, in order, for the next try), never on the call's way. */
  private queuePart(prefix: string, s: SendArgs, ctx: CallContext, id?: string) {
    const list = this.held.get(prefix) ?? []
    list.push({ s, ctx, ...(id ? { id } : {}) })
    this.held.set(prefix, list)
    this.flush(prefix, 0)
  }
  private flush(prefix: string, tries: number) {
    const again = (why: string) => {
      if (!this.held.get(prefix)?.length) return
      if (tries >= 5) {
        this.log(`[connector] save ${prefix}: given up after ${tries + 1} tries: ${why}`)
        this.held.delete(prefix)
        return
      }
      setTimeout(() => this.flush(prefix, tries + 1), (this.o.retryMs ?? 30_000) * (tries + 1)).unref?.()
    }
    void this.serial(async () => {
      const r = await this.locked(async (book) => {
        const list = this.held.get(prefix) ?? []
        while (list.length) {
          const p = list[0]
          try {
            await this.save(book, p.s, p.ctx, p.id)
          } catch (e) {
            if (!(e instanceof Refusal) || e.plain === 'book') throw e
            // A part the weevbook will never take (out of order, a thread an engine writes): dropped, said in the log.
            this.log(`[connector] save ${prefix}: ${e.message}`)
          }
          list.shift()
        }
        this.held.delete(prefix)
        if (this.convs.has(prefix)) this.planned.delete(prefix)
      })
      if (r && typeof r === 'object' && 'isError' in r && (r as ToolResult).isError) again((r as ToolResult).content[0]?.text ?? '')
    }).catch((e) => again((e as Error).message))
  }

  private async saveTool(a: Args, ctx: CallContext): Promise<ToolResult> {
    const s = chatArgs(a)
    if (!s.messages.length) return failWith('Nothing to save: the chat is empty.', 'form') // i18n-ignore
    return this.saveAwaited(s, ctx)
  }
  private saveAwaited(s: SendArgs, ctx: CallContext): Promise<ToolResult> {
    return this.serial(async () => (await this.locked((book) => this.save(book, s, ctx))) as ToolResult).catch((e) => {
      if (e instanceof Refusal) return failWith(e.message, e.plain ?? 'other')
      this.log(`[connector] save: ${(e as Error).stack ?? e}`)
      return failWith(FAILED, 'book')
    })
  }

  // -------------------------------------------------------------- which thread

  /** The thread holding keys of this conversation, if any: the map kept on disk, else (in the background, under the
   *  lock) every connector thread read once. The connector's own writes keep the map current. */
  private async find(book: Weevbook, prefix: string): Promise<string | undefined> {
    const known = this.convs.get(prefix)
    if (known && book.pathOf(known)) return known
    for (const { id, path: rel } of book.threads()) {
      if (this.scanned.has(id)) continue
      this.scanned.add(id)
      const meta = await fsp.readFile(path.join(book.abs(rel), 'meta.json'), 'utf8').then((t) => JSON.parse(t) as ThreadMeta, () => null)
      if (!meta?.sources?.includes('connector')) continue
      for (const e of (await book.thread(id))?.journal.events ?? []) this.remember(e, id, false)
    }
    return this.convs.get(prefix)
  }
  private remember(e: JournalEvent | EventDraft, thread: string, save = true) {
    if (e.type !== 'message' || !e.key) return
    const k = keyParts(e.key)
    if (!k || this.convs.get(k.prefix) === thread) return
    this.convs.set(k.prefix, thread)
    if (save) this.writeJson(this.o.convsFile, Object.fromEntries(this.convs), 'conversations')
  }
  /** The thread a call names (`thread`), or the one of its conversation. */
  private async threadOf(book: Weevbook, prefix: string, thread: string | undefined, conversation: string | undefined): Promise<string | undefined> {
    if (thread) {
      if (!(await book.thread(thread))) throw new Refusal(`There is no thread ${thread}. Use search_weevbook to find the right one.`) // i18n-ignore
      if (conversation) {
        const other = await this.find(book, prefix)
        if (other && other !== thread) throw new Refusal(`This conversation is saved in thread ${other}: name that one, or choose another conversation name.`) // i18n-ignore
      }
      return thread
    }
    return this.find(book, prefix)
  }

  /** The project a chat is filed under: the one the user named, else a repository or weevbook project its text names. */
  private async projectOf(book: Weevbook, named: string | undefined, text: string): Promise<string | null> {
    if (named !== undefined) return slugify(named) || null
    const catalog = new Map<string, CatalogEntry>()
    for (const repo of this.o.projects?.() ?? []) {
      const id = slugify(repo)
      if (id) catalog.set(id, { id, name: repo, repos: [repo] })
    }
    for (const t of (await this.index(book)).values()) if (t.project && !catalog.has(t.project)) catalog.set(t.project, { id: t.project, name: t.project, repos: [] })
    return ruleMatch(text, [...catalog.values()])?.id ?? null
  }

  /** Every thread's title, project, update and state: index.json of main, and meta.json of the folders it lacks. */
  private async index(book: Weevbook): Promise<Map<string, Pick<IndexEntry, 'thread' | 'title' | 'project' | 'updated' | 'state'>>> {
    const listed = new Map<string, IndexEntry>()
    const text = await fsp.readFile(path.join(book.dir, 'index.json'), 'utf8').catch(() => '')
    if (text) for (const t of (JSON.parse(text) as { threads: IndexEntry[] }).threads) listed.set(t.thread, t)
    const out = new Map<string, Pick<IndexEntry, 'thread' | 'title' | 'project' | 'updated' | 'state'>>()
    for (const { id, path: rel } of book.threads()) {
      const t = listed.get(id)
      if (t && t.path === rel) {
        out.set(id, t)
        continue
      }
      const meta = await fsp.readFile(path.join(book.abs(rel), 'meta.json'), 'utf8').then((x) => JSON.parse(x) as ThreadMeta, () => null)
      if (meta) out.set(id, { thread: id, title: meta.title, project: meta.project, updated: meta.updated, state: meta.state })
    }
    return out
  }

  /** Commits a thread's folder to its ref, and composes main now (final) or a little later. */
  private async publish(book: Weevbook, id: string, subject: string, now: boolean) {
    await book.commitThread(id, subject)
    if (now) {
      if (this.composeTimer) clearTimeout(this.composeTimer)
      this.composeTimer = null
      if (await book.compose()) this.appended = true
    } else this.composeSoon()
  }
  private composeSoon() {
    if (this.composeTimer) return
    this.composeTimer = setTimeout(() => {
      this.composeTimer = null
      void this.serial(() => this.locked(async (book) => {
        if (await book.compose()) this.appended = true
      })).catch((e) => this.log(`[connector] main: ${(e as Error).message}`))
    }, this.o.composeMs ?? 60_000)
    this.composeTimer.unref?.()
  }
  private async append(book: Weevbook, id: string, events: EventDraft[]) {
    const r = await book.append(id, { events })
    this.appended ||= r.written > 0
    if (r.refused) {
      this.log(`[connector] ${id}: ${r.refused} events refused by the journal (kept in a note)`)
      throw new Refusal(FAILED, 'book')
    }
    for (const e of events) this.remember(e, id)
  }

  // -------------------------------------------------------------- saving a chat

  /** A chat part into the thread of its conversation (a new thread, `fresh` its id when the call already gave weevboss
   *  a link to it). Parts come in order; a part sent again writes nothing. */
  private async save(book: Weevbook, a: SendArgs, ctx: CallContext, fresh?: string): Promise<ToolResult> {
    const app = ctx.app
    const conversation = a.conversation ?? a.thread!.toLowerCase()
    const prefix = prefixOf(app, conversation)
    let id = await this.threadOf(book, prefix, a.thread, a.conversation)
    if (fresh && id && id !== fresh) this.log(`[connector] ${conversation}: already saved in ${id}, not in ${fresh} as linked`)
    const before = id ? ((await book.thread(id))?.journal.events ?? []) : []
    if (openLeg(before)) throw new Refusal(IN_A_LEG)
    const saved = savedOf(before, prefix)
    const count = countOf(saved)
    // Parts come in order: a part may start at or before what is saved (a replay), never after it.
    if (a.offset > count) throw new Refusal(`Send messages starting at offset ${count} first.`) // i18n-ignore
    const now = this.now()
    const at = new Date(now).toISOString()
    const drafts: EventDraft[] = []
    let differ = 0
    a.messages.forEach((m, i) => {
      const ordinal = a.offset + i
      const hash = messageHash(m.role, m.text)
      if (ordinal < count) {
        // Already saved. The same ordinal with another text (the user edited the chat): the saved version stays.
        if (saved.get(ordinal) !== hash) differ++
        return
      }
      drafts.push({ id: ulid(now), at, leg: null, type: 'message', role: m.role, text: m.text, source: 'connector', app, key: `${prefix}${ordinal}:${hash}` })
    })
    const added = drafts.length
    const last = a.offset + a.messages.length - 1

    // The thread's facts: a new thread is born with its title (the one given, else the chat's first request).
    const created = !id
    const facts = before.length ? deriveMeta(before) : null
    const meta: { title?: string; project?: string | null } = {}
    if (created) {
      id = fresh ?? ulid(now)
      const first = a.messages.find((m) => m.role === 'user')?.text
      const title = a.title?.trim() || titleFrom(first)
      drafts.unshift({ id: ulid(now), at, leg: null, type: 'meta', thread: id, ...(title ? { title } : {}) })
    } else if (a.final) {
      const first = [...before, ...drafts].find((e): e is MessageEvent => e.type === 'message' && e.role === 'user')?.text
      const title = a.title?.trim() || (facts?.title ? undefined : titleFrom(first))
      if (title && title !== facts?.title) meta.title = title
    }
    if (a.final) {
      // Filed when the chat is complete: the project the user named, else one its text names, else none.
      const text = [...before, ...drafts].flatMap((e) => (e.type === 'message' ? [e.text] : [])).join('\n')
      const current = facts?.project ?? null
      const project = a.project !== undefined || !current ? await this.projectOf(book, a.project, text) : current
      if (project && project !== current) meta.project = project
    }
    if (meta.title !== undefined || meta.project !== undefined) drafts.push({ id: ulid(now), at, leg: null, type: 'meta', ...meta })

    const link = `${ctx.base}/t/${id}`
    const note = differ ? ` ${plural(differ, 'earlier message differs', 'earlier messages differ')} from what was saved; the saved version was kept.` : '' // i18n-ignore
    if (!drafts.length) {
      const hint = differ && last < count ? ` To add new messages, send them with offset ${count}.` : '' // i18n-ignore
      if (a.final) await this.publish(book, id!, `meta · ${this.o.machine}`, true)
      return ok(withLink(`Already saved: nothing new in messages ${a.offset} to ${last}.${note}${hint}`, link, LIMITS.replay)) // i18n-ignore
    }
    await this.append(book, id!, drafts)
    await this.publish(book, id!, added ? `chat · ${app} · ${plural(added, 'message', 'messages')}` : `meta · ${this.o.machine}`, a.final) // i18n-ignore: commit subject
    if (!a.final) return ok(cut(`Saved messages ${a.offset} to ${last}. Send the next part with offset ${last + 1}.${note}`, LIMITS.part)) // i18n-ignore
    const events = (await book.thread(id!))!.journal.events
    const after = deriveMeta(events)
    const total = countOf(savedOf(events, prefix))
    const where = after.project ? ` in ${after.project}` : ''
    return ok(withLink(`Saved ${plural(total, 'message', 'messages')} to "${cut(after.title || 'Untitled', 120)}"${where}.${note}`, link, LIMITS.final)) // i18n-ignore
  }

  // -------------------------------------------------------------- continue_with_agent where weevboss does not run

  private async continueHeld(book: Weevbook, raw: Args, instruction: string, ctx: CallContext): Promise<ToolResult> {
    const app = ctx.app
    const c = chatArgs(raw)
    const conversation = c.conversation ?? c.thread?.toLowerCase()
    if (!conversation) throw new Refusal('Name the saved chat (thread or conversation): weevboss does not run on this machine, so the request waits in that chat for a machine.') // i18n-ignore
    const prefix = prefixOf(app, conversation)
    const id = await this.threadOf(book, prefix, c.thread, c.conversation)
    if (!id) throw new Refusal('This chat is not saved yet: save it with save_chat_to_weevbook first, then ask again.') // i18n-ignore
    const before = (await book.thread(id))!.journal.events
    if (!this.o.accept && openLeg(before)) throw new Refusal('An agent session writes this thread: continue it from weevils.') // i18n-ignore
    const request = requestArg(raw) ?? madeRequest(this.now())
    const key = `${prefix}req:${request}`
    const link = `${ctx.base}/t/${id}`
    const answer = (events: readonly JournalEvent[], turn: number) => {
      const m = deriveMeta(events)
      const t = turnsOf(events).get(turn)
      const where = `"${cut(m.title || 'Untitled', 120)}"${m.project ? ` in ${m.project}` : ''}`
      if (t?.state === 'held' || t?.state === 'failed') return ok(withLink(`Saved. No machine can work on it now: ${t.state === 'failed' ? 'it stopped before the end' : (HELD[t.reason ?? ''] ?? t.reason ?? 'it waits')}. It starts as soon as one can.`, link, LIMITS.continue)) // i18n-ignore
      if (t?.state === 'done') return ok(withLink(`An agent already did this request on ${where}. Ask for thread_status to see its reply.`, link, LIMITS.continue)) // i18n-ignore
      if (t?.state === 'running') return ok(withLink(`An agent is working on ${where}. Ask for thread_status to follow it.`, link, LIMITS.continue)) // i18n-ignore
      return ok(withLink(`Accepted for ${where}; no agent has started it yet. Ask for thread_status to follow it.`, link, LIMITS.continue)) // i18n-ignore
    }
    // The same request name: the turn it opened, never a second one (CONN-4).
    const asked = before.find((e) => e.type === 'message' && e.key === key)
    if (asked) {
      const turn = [...turnsOf(before)].find(([, t]) => t.message === asked.id)?.[0]
      return answer(before, turn ?? 0)
    }
    if (this.o.accept) {
      await this.o.accept(id, { text: instruction, key, app, ...(c.project !== undefined ? { project: slugify(c.project) || null } : {}) })
      // In the dispatcher's inbox: nothing says yet that an agent took it.
      return ok(withLink(`Saved and handed to the user's machines: an agent starts on it as soon as one takes it. Ask for thread_status to follow it.`, link, LIMITS.continue)) // i18n-ignore
    }
    const now = this.now()
    const at = new Date(now).toISOString()
    const message: EventDraft = { id: ulid(now), at, leg: null, type: 'message', role: 'user', text: instruction, source: 'connector', app, key }
    const drafts: EventDraft[] = [message]
    const current = deriveMeta(before).project
    if (c.project !== undefined) {
      const project = slugify(c.project) || null
      if (project && project !== current) drafts.push({ id: ulid(now), at, leg: null, type: 'meta', project })
    }
    const turn = turnsOf(before).size + 1
    drafts.push({ id: ulid(now), at, leg: null, type: 'turn', turn, state: 'accepted', message: message.id })
    await this.append(book, id, drafts)
    const d = await (this.o.dispatch ?? NO_DISPATCHER)(id, turn)
    if ('held' in d) {
      await this.append(book, id, [{ id: ulid(this.now()), at: new Date(this.now()).toISOString(), leg: null, type: 'turn', turn, state: 'held', rule: d.held.rule, reason: d.held.reason }])
    }
    await this.publish(book, id, `turn ${turn} (${'held' in d ? 'held' : 'accepted'}) · ${app} · ${this.o.machine}`, true)
    return answer((await book.thread(id))!.journal.events, turn)
  }

  // -------------------------------------------------------------- where things stand

  /** Where an action stands, from weevils' real state: never « working » unless something works. */
  private async stand(act: Action): Promise<string> {
    const host = this.o.host
    const line = (t: string, n: number) => cut(t.replace(/\s+/g, ' ').trim(), n)
    if (act.outbox && this.outbox) {
      const r = this.outbox.get(act.outbox)
      if (r?.status === 'accepted' || r?.status === 'delivering') return `queued: not delivered yet (${act.kind === 'boss' ? 'weevboss' : 'the session'} could not take it this second); it lands by itself.` // i18n-ignore
      if (r?.status === 'failed' && alreadySaid(r.error)) return `accepted: the same words had already reached ${act.kind === 'boss' ? 'weevboss' : 'the session'} less than 10 minutes before; nothing was sent twice.` // i18n-ignore
      if (r?.status === 'failed') return `not delivered: ${line(r.error ?? 'refused', 200).replace(/[.\s]+$/, '')}. Nothing was sent.` // i18n-ignore
      if (r?.status === 'uncertain') return `uncertain: weevils cannot tell whether it arrived${r.error ? ` (${line(r.error, 200).replace(/[.\s]+$/, '')})` : ''}; the user sees it in weevils.` // i18n-ignore
      if (r?.status === 'delivered' && act.kind === 'start' && !act.session && r.result?.id) act.session = r.result.id
    }
    if (act.unsure) return 'uncertain: the delivery broke off, and weevils cannot tell whether it arrived; the user sees it in weevils.' // i18n-ignore
    if (act.kind === 'boss') {
      if (act.setup) return 'queued: weevboss is not signed in right now; it will see it after sign-in.' // i18n-ignore
      if (act.reply) return `done: weevboss answered: "${line(act.reply, 500)}"` // i18n-ignore
      if (act.timeout) return 'no answer from weevboss within 45 minutes; it may still be on it, the user sees it in weevils.' // i18n-ignore
      return host?.bossBusy() ? 'working: weevboss is working (on this or an earlier message).' : 'accepted: delivered to weevboss, no answer yet.' // i18n-ignore
    }
    const s = host?.sessions().find((x) => x.id === act.session)
    if (!s) return this.now() - act.at < 3 * 60_000 ? 'starting: the session is being set up.' : 'not found: the session is no longer in weevils.' // i18n-ignore
    const where = `"${cut(s.title, 80)}"`
    if (s.status === 'working') return `working: an agent is working in ${where}.` // i18n-ignore
    if (s.status === 'needs_user') return `waiting for the user: ${s.attention ? line(s.attention, 200) : 'the agent asks them something'}.` // i18n-ignore
    if (s.status === 'interrupted') return `stopped: the session ${where} stopped before the end.` // i18n-ignore
    if (s.lastActivityAt < act.at) return `accepted: delivered to ${where}; the agent has not started on it yet.` // i18n-ignore
    const reply = await host!.lastReply(s.id).catch(() => null)
    return `done: the agent in ${where} finished.${reply ? ` Its last reply: "${line(reply, 450)}"` : ''}` // i18n-ignore
  }
  private projectsLine(limit = 1500) {
    return cut(`Projects: ${this.o.host!.projects().map((p) => (p.name === p.id ? p.id : `${p.name} (${p.id})`)).join(' · ') || 'none'}`, limit) // i18n-ignore
  }

  private list(a: Args): ToolResult {
    const host = this.o.host
    if (!host) return failWith(NOT_HERE, 'here')
    const named = pick(a, PROJECT_NAMES)
    const project = named !== undefined ? projectMatch(named, host.projects()) : undefined
    if (named !== undefined && !project) return ok(cut(`No project matches "${named}". ${this.projectsLine(LIMITS.list - 200)}`, LIMITS.list)) // i18n-ignore
    const names = new Map(host.projects().map((p) => [p.id, p.name]))
    const limit = Number.isInteger(a.limit) ? Math.min(20, Math.max(1, a.limit as number)) : 10
    const rows = host.sessions()
      .filter((s) => reachable(s) && (!project || s.projectId === project.id))
      .sort((x, y) => y.lastActivityAt - x.lastActivityAt)
      .slice(0, limit)
      .map((s) => cut(`${s.id} · ${names.get(s.projectId) ?? s.projectId} · ${s.title || 'Untitled'} · ${STATE[s.status]} · ${stamp(new Date(s.lastActivityAt).toISOString())}`, 240)) // i18n-ignore
    const head = project ? `Project: ${project.name} (${project.id})` : this.projectsLine() // i18n-ignore
    return ok(cut(`${head}\n\n${rows.length ? `Sessions, newest first:\n${rows.join('\n')}` : 'No live sessions.'}`, LIMITS.list)) // i18n-ignore
  }

  private async check(a: Args, ctx: CallContext): Promise<ToolResult> {
    const request = requestArg(a)
    const owner = ctx.grant ?? ctx.app
    if (request) {
      // A connection's own requests only: another one's (and weevboss's reply to it) is not this one's to read.
      const act = this.actions.get(`${owner}:${request}`)
      if (!act) return fail(`No request "${request}" from you in the last day. Leave request out to see your latest sends.`) // i18n-ignore
      return ok(cut(`Request "${request}": ${await this.stand(act)}`, LIMITS.check)) // i18n-ignore
    }
    const mine = [...this.actions].filter(([k, x]) => (x.grant ?? k.slice(0, k.indexOf(':'))) === owner).sort(([, x], [, y]) => y.at - x.at).slice(0, 5)
    if (!mine.length) return ok('Nothing sent from this connection in the last day.') // i18n-ignore
    const lines: string[] = []
    for (const [, x] of mine) lines.push(cut(`"${x.id}" (to ${x.kind === 'boss' ? 'weevboss' : x.title ? `"${x.title}"` : 'a session'}, ${hhmm(x.at)}): ${await this.stand(x)}`, 300)) // i18n-ignore
    return ok(cut(`Your latest sends, newest first:\n${lines.join('\n')}`, LIMITS.check)) // i18n-ignore
  }

  // -------------------------------------------------------------- search_weevbook

  private async search(book: Weevbook, a: Args): Promise<ToolResult> {
    const query = pick(a, ['query', 'q', 'words', 'text', 'search']) ?? ''
    const words = [...new Set(norm(query).split(' ').filter((w) => w.length >= 2))]
    if (!words.length) return fail('Search with at least one word of two letters or more.') // i18n-ignore
    const named = pick(a, ['project'])
    const project = named !== undefined ? slugify(named) : undefined
    const hits: { t: Pick<IndexEntry, 'thread' | 'title' | 'project' | 'updated' | 'state'>; score: number }[] = []
    for (const t of (await this.index(book)).values()) {
      if (project !== undefined && t.project !== project) continue
      const hay = ` ${norm(`${t.title} ${t.project ?? ''}`)} ${t.thread.toLowerCase()} `
      const score = words.reduce((s, w) => s + (hay.includes(` ${w}`) ? 2 : hay.includes(w) ? 1 : 0), 0)
      if (score) hits.push({ t, score })
    }
    if (!hits.length) return ok(cut(`No thread matches "${query}". Try other words, or fewer.`, LIMITS.error)) // i18n-ignore
    hits.sort((x, y) => y.score - x.score || (x.t.updated < y.t.updated ? 1 : -1))
    const limit = Number.isInteger(a.limit) ? Math.max(1, a.limit as number) : 5
    const lines = hits.slice(0, Math.min(limit, LIMITS.search)).map(({ t }) => cut(`${t.thread} · ${t.title || 'Untitled'} · ${t.project ?? 'no project'} · ${stamp(t.updated)} · ${t.state}`, 240)) // i18n-ignore
    return ok(lines.join('\n'))
  }

  // -------------------------------------------------------------- read_thread

  private async read(book: Weevbook, a: Args): Promise<ToolResult> {
    const thread = (pick(a, ['thread', 'thread_id', 'id']) ?? '').toUpperCase()
    const th = THREAD_RE.test(thread) ? await book.thread(thread) : undefined
    if (!th) return fail(`There is no thread ${cut(thread, 40) || '(none given)'}. Use search_weevbook to find the right one.`) // i18n-ignore
    const mode = a.mode === 'recent' || a.mode === 'message' ? a.mode : 'summary'
    const messageId = pick(a, ['message_id'])
    const beforeId = pick(a, ['before_message_id'])
    const events = th.journal.events
    const m = deriveMeta(events)
    const messages = events.filter((e): e is MessageEvent => e.type === 'message')
    // One stored message word for word, in pages of 5,000 code points (at most 10,000 UTF-16 units, under the limit
    // with the header), with its SHA-256: what was sent can be checked against what is kept.
    if (mode === 'message') {
      if (!messageId) return fail('Give "message_id" in message mode: recent gives the ids.') // i18n-ignore
      const message = messages.find((e) => e.id === messageId)
      if (!message) return fail('No such message in this thread. Use recent mode to find message ids.') // i18n-ignore
      const chars = Array.from(message.text)
      const offset = Number.isInteger(a.offset) && (a.offset as number) > 0 ? (a.offset as number) : 0
      if (offset > chars.length) return fail('Offset exceeds the stored message length.') // i18n-ignore
      const end = Math.min(offset + 5000, chars.length)
      const hash = crypto.createHash('sha256').update(message.text).digest('hex')
      return ok(`Message ${message.id} · offset ${offset} · total ${chars.length} · SHA-256 ${hash} · next offset: ${end === chars.length ? 'none' : end}\n\n${chars.slice(offset, end).join('')}`) // i18n-ignore
    }
    const head = `# ${m.title || 'Untitled'}\n\nProject: ${m.project ?? 'none'} · Started ${stamp(m.created)} · ${m.state} · ${plural(messages.length, 'message', 'messages')} · Thread ${m.thread}` // i18n-ignore
    const render = (list: MessageEvent[], room: number) => {
      if (!list.length) return ''
      const each = Math.max(200, Math.floor(room / list.length) - 100)
      return list.map((e) => `**${SPEAKER(e)}** · ${stamp(e.at)} · Message ${e.id}\n\n${cut(e.text.trim(), each)}`).join('\n\n')
    }
    if (mode === 'recent') {
      const upTo = beforeId ? messages.findIndex((e) => e.id === beforeId) : messages.length
      if (upTo < 0) return fail('No such message in this thread. Use recent mode to find message ids.') // i18n-ignore
      const count = Number.isInteger(a.count) ? Math.min(20, Math.max(1, a.count as number)) : 6
      const list = messages.slice(Math.max(0, upTo - count), upTo)
      return ok(cut(`${head}\n\n---\n\n${render(list, LIMITS.read - head.length - 10) || '(no messages)'}`, LIMITS.read)) // i18n-ignore
    }
    // summary: the handoff when there is one (docs/spec/04-resume.md); else the first request and the last exchanges.
    const handoff = await fsp.readFile(path.join(book.abs(th.path), 'handoff.md'), 'utf8').catch(() => null)
    if (handoff) return ok(cut(handoff, LIMITS.read))
    const first = messages.find((e) => e.role === 'user')
    const rest = messages.slice(-6).filter((e) => e !== first)
    const opening = first ? `\n\n## First request\n\nMessage ${first.id}\n\n${cut(first.text.trim(), 3000)}` : '' // i18n-ignore
    const body = `${head}${opening}${rest.length ? `\n\n## Last messages\n\n${render(rest, LIMITS.read - head.length - opening.length - 40)}` : ''}` // i18n-ignore
    return ok(cut(body, LIMITS.read))
  }

  // -------------------------------------------------------------- thread_status (the 20 Nov name)

  private async status(book: Weevbook, a: Args, ctx: CallContext): Promise<ToolResult> {
    const c = chatArgs(a)
    const id = c.thread ?? (c.conversation ? await this.find(book, prefixOf(ctx.app, c.conversation)) : undefined)
    const th = id ? await book.thread(id) : undefined
    if (!th) return fail(c.thread ? `There is no thread ${c.thread}. Use search_weevbook to find the right one.` : 'No thread holds this conversation yet.') // i18n-ignore
    const events = th.journal.events
    const m = deriveMeta(events)
    let state = m.state === 'working' ? 'an agent is working on it' : 'waiting for you' // i18n-ignore
    // A request handed to weevboss (no turn in the thread: weevboss decides what runs).
    const asked = events.findLast((e): e is MessageEvent => e.type === 'message' && e.source === 'connector' && /:req:[a-z0-9-]+$/.test(e.key ?? ''))
    const turned = new Set([...turnsOf(events).values()].map((t) => t.message))
    if (m.state !== 'working' && asked && !turned.has(asked.id)) {
      const req = asked.key!.slice(asked.key!.lastIndexOf(':req:') + 5)
      state = `handed to weevboss as request "${req}" (check_request says where it stands)` // i18n-ignore
    } else if (m.state === 'paused') {
      const stuck = [...turnsOf(events).values()].findLast((t) => t.state === 'held' || t.state === 'failed')
      const why = stuck?.state === 'failed' ? 'it stopped before the end' : (HELD[stuck?.reason ?? ''] ?? stuck?.reason ?? 'it waits') // i18n-ignore
      state = `paused: ${why}; it starts again as soon as it can, or the user can continue it in weevils` // i18n-ignore
    }
    const reply = events.findLast((e): e is MessageEvent => e.type === 'message' && e.role === 'assistant')
    const last = reply ? ` Last reply: "${cut(reply.text.replace(/\s+/g, ' ').trim(), 300)}"` : '' // i18n-ignore
    const head = `"${cut(m.title || 'Untitled', 120)}" (${m.project ?? 'no project'}): ${state}.` // i18n-ignore
    return ok(cut(`${head}${last}`, LIMITS.status))
  }
}

export interface SendArgs {
  conversation?: string
  thread?: string
  title?: string
  project?: string
  offset: number
  messages: { role: 'user' | 'assistant'; text: string }[]
  final: boolean
  note?: string
  from?: string
}
