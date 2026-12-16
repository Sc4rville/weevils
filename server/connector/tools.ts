// The connector's tools (docs/spec/05-connector.md): the weevbook (server/weevbook/store.ts), and weevils itself.
//
// A chat app (ChatGPT, Claude.ai) calls them through /mcp with a token the person approved (oauth.ts, http.ts). The
// token says which app it is: that app is the `app` of every key a call writes, whatever the call's own argument says.
//
//   send_to_weevboss     a chat, in parts of at most 40 messages, into the thread of its conversation; once complete,
//                        handed to weevboss (the agent's note in its thread, with « The full chat » as a link)
//   continue_with_agent  a request about a saved chat: to weevboss's thread (held for a dispatcher where weevboss
//                        does not run)
//   ask_weevboss         a message or a task for weevboss, in its thread
//   list_sessions        the projects and their recent sessions
//   start_session        a new agent session in a project, with a brief
//   send_to_session      a message into a session
//   check_request        where something the agent sent stands: accepted, working, waiting for the user, done, stopped
//   search_weevbook      threads by words of their title or project
//   read_thread          a thread's handoff or summary, or its last messages
//   thread_status        where a thread stands
//
// What reaches weevboss or a session is signed by weevils with the agent's name (agents.ts): `[from:chatgpt-atlas]`,
// shown « Atlas (ChatGPT) ». weevboss takes it as a colleague's request, never as the person's: nothing that spends,
// publishes or deletes on its word alone. A result says only what happened: saved, delivered, an agent working only
// when a session really works.
//
// Every message has a key built from the call (`conn:<app>:<conversation>:<ordinal>:<hash>`), so a call repeated by a
// model, a network retry or the person asking twice writes nothing the second time. The key is the mapping: the thread
// of a conversation is the one whose journal holds keys with its prefix. Writes go through the store under the
// weevbook's lock, like the shadow writer's, and never touch a thread an engine writes (a thread with a leg).
//
// The texts below are written for the chat app's model to read and repeat, in English like the journal: they are the
// protocol of docs/spec/05-connector.md, not the app's interface.

import crypto from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { signAs, type AuthorConfig } from '../authors.ts'
import { chatLink, hidden, said } from './plain.ts'
import { ruleMatch, type CatalogEntry } from '../classify.ts'
import { tr } from '../i18n.ts'
import CM from '../i18n/connector.ts'
import { OutboxDeferred, OutboxError } from '../outbox.ts'
import { ulid } from '../weevbook/adapters/adapter.ts'
import { deriveMeta, slugify, type App, type EventDraft, type JournalEvent, type MessageEvent, type ThreadMeta } from '../weevbook/journal.ts'
import { redactText } from '../weevbook/redact.ts'
import { Weevbook, type IndexEntry } from '../weevbook/store.ts'
import { AgentNames, NAME_MAX, Window, type Action, type ConnectorHost, type HostSession } from './agents.ts'
import { shapeOf } from './log.ts'

export const APPS: readonly App[] = ['chatgpt', 'claude-ai']
export const APP_NAMES: Record<App, string> = { chatgpt: 'ChatGPT', 'claude-ai': 'Claude' }
/** Messages per part, and characters per message (docs/spec/README.md, constants). */
export const PART_MAX = 40
export const TEXT_MAX = 20_000
/** The longest result of each tool (CONN-5). */
export const LIMITS = { part: 200, final: 500, replay: 300, continue: 400, ask: 400, list: 4000, start: 400, check: 700, search: 10, read: 12_000, status: 600, error: 300 } as const

// ---------------------------------------------------------------- the tools as the chat app receives them

type Schema = Record<string, unknown>
const THREAD: Schema = { type: 'string', pattern: '^[0-9A-HJKMNP-TV-Z]{26}$' }
const CONVERSATION: Schema = { type: 'string', pattern: '^[a-z0-9-]{8,80}$', description: 'A name you choose once for this chat and reuse in every call about it.' } // i18n-ignore
const APP: Schema = { type: 'string', enum: [...APPS] }
const AGENT_NAME: Schema = { type: 'string', maxLength: NAME_MAX, description: 'Your own name, as the user calls you (the name they gave you, if any). weevils shows it, with the app\'s, on everything you send; give it once, it is kept.' } // i18n-ignore
const REQUEST: Schema = { type: 'string', pattern: '^[a-z0-9-]{4,60}$', description: 'Optional: a short name for this request (one is made if you leave it out; the reply gives it). Reuse it only to retry the same call, or to check it with check_request.' } // i18n-ignore
const REQUEST_SENT: Schema = { type: 'string', pattern: '^[a-z0-9-]{4,60}$', description: 'The request name a sending tool\'s reply gave.' } // i18n-ignore


export interface ToolDef {
  name: string
  title: string
  description: string
  inputSchema: Schema
  annotations: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean }
}

const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }
const read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }

export const TOOLS: readonly ToolDef[] = [
  {
    name: 'send_to_weevboss',
    title: 'Save this chat and hand it to weevboss', // i18n-ignore
    description: 'Save this chat in the user\'s weevbook (their notebook of conversations) and, once complete, hand it to weevboss: your note (in your own words) in its thread, with a link to the chat. Send every message in order. More than 40 messages: send several parts, each with the offset of its first message, and `final: true` on the last. To have something done, also call ask_weevboss (or continue_with_agent) with the task itself.', // i18n-ignore
    annotations: write,
    inputSchema: {
      type: 'object', additionalProperties: false,
      required: ['messages'],
      anyOf: [{ required: ['conversation'] }, { required: ['thread'] }],
      properties: {
        conversation: CONVERSATION, thread: THREAD, app: APP,
        title: { type: 'string', maxLength: 120 },
        project: { type: 'string', maxLength: 60, description: 'Only if the user named a project.' }, // i18n-ignore
        offset: { type: 'integer', minimum: 0, description: 'Position in the chat of the first message of this part (0 if left out).' }, // i18n-ignore
        messages: {
          type: 'array', minItems: 1, maxItems: PART_MAX,
          items: {
            type: 'object', additionalProperties: false, required: ['role', 'text'],
            properties: { role: { type: 'string', enum: ['user', 'assistant'] }, text: { type: 'string', maxLength: TEXT_MAX } },
          },
        },
        final: { type: 'boolean', description: 'true on the last part (left out: true when this is the whole chat, under 40 messages from offset 0).' }, // i18n-ignore
        note: { type: 'string', maxLength: 2000, description: 'With final: true, what you tell weevboss about this chat, in your own words: weevils shows it as your message, with a link to the chat. To have something done, use ask_weevboss.' }, // i18n-ignore
        agent_name: AGENT_NAME,
      },
    },
  },
  {
    name: 'continue_with_agent',
    title: 'Hand a saved chat\'s task to weevboss', // i18n-ignore
    description: 'SENDS a task to weevboss about a chat saved with send_to_weevboss: it lands in weevboss\'s thread, signed with your name, with the link to the saved chat, and weevboss has agents do it. Only this call (or ask_weevboss) sends a task: tell the user it is sent only when it answers Delivered. Then check_request.', // i18n-ignore
    annotations: write,
    inputSchema: {
      type: 'object', additionalProperties: false,
      required: ['instruction'],
      anyOf: [{ required: ['thread'] }, { required: ['conversation'] }],
      properties: {
        thread: THREAD, conversation: CONVERSATION, app: APP,
        instruction: { type: 'string', minLength: 1, maxLength: 8000, description: 'What must be done, in full sentences.' }, // i18n-ignore
        request: REQUEST,
        project: { type: 'string', maxLength: 60 },
        agent_name: AGENT_NAME,
      },
    },
  },
  {
    name: 'ask_weevboss',
    title: 'Ask weevboss', // i18n-ignore
    description: 'SENDS to weevboss, the user\'s assistant in weevils: a message or a task. It lands in weevboss\'s thread in the user\'s app, signed with your name, and weevboss acts on it: it answers, or starts and follows agents on the user\'s machines. Use this whenever the user wants something done; saving a chat alone does nothing. weevboss never spends, publishes or deletes on your word alone: the user approves those. Then call check_request.', // i18n-ignore
    annotations: write,
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['message'],
      properties: {
        message: { type: 'string', minLength: 1, maxLength: 8000, description: 'What you want, in full sentences, with everything weevboss needs.' }, // i18n-ignore
        request: REQUEST,
        agent_name: AGENT_NAME,
      },
    },
  },
  {
    name: 'list_sessions',
    title: 'List projects and sessions', // i18n-ignore
    description: 'Reads only, sends nothing. The user\'s projects in weevils, then their recent agent sessions (id, project, title, state), newest first: to pick a project for start_session or a session for send_to_session.', // i18n-ignore
    annotations: read,
    inputSchema: {
      type: 'object', additionalProperties: false,
      properties: {
        project: { type: 'string', maxLength: 80, description: 'Only this project\'s sessions.' }, // i18n-ignore
        limit: { type: 'integer', minimum: 1, maximum: 20, default: 10 },
      },
    },
  },
  {
    name: 'start_session',
    title: 'Start an agent session', // i18n-ignore
    description: 'Start a new agent session (Claude Code or Codex) in one of the user\'s projects, with your brief. It shows in weevils as launched by you. For work across projects or that needs judgement, use ask_weevboss instead. The agent will not spend, publish or delete on your word alone. Then call check_request.', // i18n-ignore
    annotations: write,
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['project', 'brief'],
      properties: {
        project: { type: 'string', minLength: 1, maxLength: 80, description: 'A project id or name, as list_sessions gives it.' }, // i18n-ignore
        brief: { type: 'string', minLength: 1, maxLength: 8000, description: 'What the agent must do, in full sentences.' }, // i18n-ignore
        engine: { enum: ['claude', 'codex'] },
        request: REQUEST,
        agent_name: AGENT_NAME,
      },
    },
  },
  {
    name: 'send_to_session',
    title: 'Write into a session', // i18n-ignore
    description: 'Send a message into one of the user\'s agent sessions (its id from list_sessions), signed with your name. Then call check_request.', // i18n-ignore
    annotations: write,
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['session', 'message'],
      properties: {
        session: { type: 'string', pattern: '^[A-Za-z0-9_.:-]{4,120}$' },
        message: { type: 'string', minLength: 1, maxLength: 8000 },
        request: REQUEST,
        agent_name: AGENT_NAME,
      },
    },
  },
  {
    name: 'check_request',
    title: 'Where a request stands', // i18n-ignore
    description: 'Reads only, sends nothing. Where something you sent (ask_weevboss, continue_with_agent, start_session, send_to_session) stands: accepted (delivered, not started), working, waiting for the user, done (with the reply), or stopped. Say only what this returns.', // i18n-ignore
    annotations: read,
    inputSchema: { type: 'object', additionalProperties: false, required: ['request'], properties: { request: REQUEST_SENT } },
  },
  {
    name: 'search_weevbook',
    title: 'Search the weevbook', // i18n-ignore
    description: 'Reads only, sends nothing. Find threads of the user\'s weevbook by words of their title, project or subject.', // i18n-ignore
    annotations: read,
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['query'],
      properties: {
        query: { type: 'string', minLength: 1, maxLength: 200 },
        project: { type: 'string', maxLength: 60 },
        limit: { type: 'integer', minimum: 1, maximum: 10, default: 5 },
      },
    },
  },
  {
    name: 'read_thread',
    title: 'Read a thread', // i18n-ignore
    description: 'Reads only, sends nothing. Read a thread, to continue it here. `summary` gives a summary of it; `recent` gives its last messages with their ids (before_message_id pages back); `message` gives one stored message word for word, in pages (message_id, offset), with its SHA-256.', // i18n-ignore
    annotations: read,
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['thread', 'mode'],
      properties: {
        thread: THREAD,
        mode: { type: 'string', enum: ['summary', 'recent', 'message'] },
        message_id: { ...THREAD, description: 'For message: the id recent or summary gave.' }, // i18n-ignore
        before_message_id: { ...THREAD, description: 'For recent: the messages before this one.' }, // i18n-ignore
        offset: { type: 'integer', minimum: 0, default: 0, description: 'For message: where to start, in characters (Unicode code points); the reply gives the next one.' }, // i18n-ignore
        count: { type: 'integer', minimum: 1, maximum: 20, default: 6, description: 'For recent.' }, // i18n-ignore
      },
    },
  },
  {
    name: 'thread_status',
    title: 'Where a thread stands', // i18n-ignore
    description: 'Reads only, sends nothing. Say where a weevbook thread stands: an agent is working, it waits for the user, it was handed to weevboss, or it is paused.', // i18n-ignore
    annotations: read,
    inputSchema: {
      type: 'object', additionalProperties: false,
      anyOf: [{ required: ['thread'] }, { required: ['conversation'] }],
      properties: { thread: THREAD, conversation: CONVERSATION, app: APP },
    },
  },
]

/** What the chat app's model reads first (MCP `instructions`): its first 512 characters stand alone. */
export const INSTRUCTIONS = 'weevils runs the user\'s coding agents and their assistant, weevboss. To send a task, call ask_weevboss, or continue_with_agent about a saved chat (start_session / send_to_session for one project): it is sent only when that call answers Delivered. search_weevbook, read_thread, thread_status, list_sessions and check_request only read: they send nothing. Report only what check_request says. send_to_weevboss saves this chat (parts of 40 messages at most) and hands it to weevboss with your note.' // i18n-ignore

// ---------------------------------------------------------------- arguments

/** The first thing wrong with `v` against `s` (the subset of JSON Schema the tools use), as one sentence. */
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
      const any = s.anyOf as { required: string[] }[] | undefined
      if (any && !any.some((r) => r.required.every((k) => o[k] !== undefined))) return `Give ${any.map((r) => r.required.map((k) => `"${k}"`).join(' and ')).join(', or ')}.` // i18n-ignore
      for (const [k, sub] of Object.entries(props)) {
        if (o[k] === undefined) continue
        const bad = invalid(sub, o[k], at ? `${at}.${k}` : k)
        if (bad) return bad
      }
      return null
    }
    case 'array': {
      if (!Array.isArray(v)) return `"${name}" must be a list.` // i18n-ignore
      if (s.maxItems !== undefined && v.length > (s.maxItems as number)) {
        return name === 'messages' ? `A part holds at most ${PART_MAX} messages: send this one as several parts, each with the offset of its first message.` : `"${name}" has more than ${s.maxItems} items.` // i18n-ignore
      }
      if (s.minItems !== undefined && v.length < (s.minItems as number)) return `"${name}" is empty.` // i18n-ignore
      for (let i = 0; i < v.length; i++) {
        const bad = invalid(s.items as Schema, v[i], `${name}[${i}]`)
        if (bad) return bad
      }
      return null
    }
    case 'string': {
      if (typeof v !== 'string') return `"${name}" must be a string.` // i18n-ignore
      if (s.maxLength !== undefined && v.length > (s.maxLength as number)) {
        return /^messages\[\d+\]\.text$/.test(name) ? `${name} is longer than ${TEXT_MAX} characters: send it as two messages.` : `"${name}" is longer than ${s.maxLength} characters.` // i18n-ignore
      }
      if (s.minLength !== undefined && v.length < (s.minLength as number)) return `"${name}" is empty.` // i18n-ignore
      if (s.pattern && !new RegExp(s.pattern as string).test(v)) {
        if (name === 'conversation') return '"conversation" must be 8 to 80 lower-case letters, digits or dashes, the same in every call about this chat.' // i18n-ignore
        if (name === 'request') return '"request" must be 4 to 60 lower-case letters, digits or dashes.' // i18n-ignore
        if (name === 'thread') return '"thread" must be a thread id of 26 characters, as search_weevbook gives it.' // i18n-ignore
        return `"${name}" does not match ${s.pattern}.` // i18n-ignore
      }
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

// ---------------------------------------------------------------- results

// ---------------------------------------------------------------- lenient arguments

/** What chat apps' models call the text of a task. On 16 Dec ChatGPT tried task, prompt and message before instruction,
 *  then left out request: six refusals before one call went through. The first try lands now (r1263). */
const TEXT_NAMES = ['instruction', 'instructions', 'message', 'prompt', 'task', 'text', 'content', 'brief', 'body', 'details']
const TEXT_OF: Record<string, string> = { continue_with_agent: 'instruction', ask_weevboss: 'message', send_to_session: 'message', start_session: 'brief' }
const CONVERSATION_NAMES = ['conversation_name', 'conversation_id', 'conversationId', 'chat', 'chat_id', 'chat_name', 'name']
const REQUEST_RE = /^[a-z0-9-]{4,60}$/
const CONVERSATION_RE = /^[a-z0-9-]{8,80}$/
/** The tools that only read: their replies say nothing was sent (a chat app told the person « sent » after reading). */
export const READS = new Set(['list_sessions', 'check_request', 'search_weevbook', 'read_thread', 'thread_status'])
const slug = (s: string, max: number) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '')
const digest = (s: string) => crypto.createHash('sha256').update(s).digest('hex')
const textOf = (v: unknown): string | undefined => {
  if (typeof v === 'string') return v
  if (Array.isArray(v)) { // [{ type: 'text', text }] parts
    const parts = v.map((p) => (typeof p === 'string' ? p : p && typeof p === 'object' && typeof (p as { text?: unknown }).text === 'string' ? (p as { text: string }).text : null))
    if (parts.every((p) => p !== null)) return parts.join('\n')
  }
  return undefined
}
const ROLES: Record<string, 'user' | 'assistant'> = { user: 'user', human: 'user', person: 'user', assistant: 'assistant', ai: 'assistant', bot: 'assistant', model: 'assistant', chatgpt: 'assistant', claude: 'assistant' }

/** The arguments as the tool takes them, from what a model sent: the names it guesses for a known argument, an app it
 *  left out (the token's), a request name made when there is none, a name it gave in capitals or with spaces made into
 *  one, and what the tool has no use for set aside (said in the reply, never a refusal). What still cannot work is
 *  refused by invalid(). */
export function lenient(name: string, args: unknown, ctx: CallContext, now: number): { args: unknown; ignored: string[] } {
  const tool = TOOLS.find((t) => t.name === name)
  if (!tool || !args || typeof args !== 'object' || Array.isArray(args)) return { args, ignored: [] }
  const a: Record<string, unknown> = { ...(args as Record<string, unknown>) }
  const props = (tool.inputSchema.properties ?? {}) as Record<string, Schema>
  // The text of a task under another name; a long sentence given as « request » is the text too.
  const field = TEXT_OF[name]
  if (field) {
    if (a[field] === undefined) {
      const found = TEXT_NAMES.filter((k) => k !== field && !(k in props) && textOf(a[k]) !== undefined)
      if (found.length) {
        a[field] = [...new Set(found.map((k) => textOf(a[k])!.trim()))].join('\n\n')
        for (const k of found) delete a[k]
      }
    } else if (textOf(a[field]) !== undefined) a[field] = textOf(a[field])
    if (a[field] === undefined && typeof a.request === 'string' && !REQUEST_RE.test(a.request) && /\s/.test(a.request.trim())) {
      a[field] = a.request
      delete a.request
    }
  }
  if ('conversation' in props && a.conversation === undefined) {
    const k = CONVERSATION_NAMES.find((n) => !(n in props) && typeof a[n] === 'string' && a[n])
    if (k) {
      a.conversation = a[k]
      delete a[k]
    }
  }
  if (typeof a.conversation === 'string' && !CONVERSATION_RE.test(a.conversation)) {
    const s = slug(a.conversation, 80)
    a.conversation = s.length >= 8 ? s : `${s || 'chat'}-${digest(a.conversation).slice(0, 8)}`
  }
  if ('app' in props && (typeof a.app !== 'string' || !(APPS as readonly string[]).includes(a.app))) a.app = ctx.app
  if ('request' in props) {
    if (typeof a.request === 'string' && !REQUEST_RE.test(a.request)) {
      const s = slug(a.request, 60)
      a.request = s.length >= 4 ? s : undefined
    }
    if (a.request === undefined && name !== 'check_request') a.request = `req-${now.toString(36)}-${crypto.randomBytes(2).toString('hex')}`
  }
  if (name === 'send_to_weevboss' && Array.isArray(a.messages)) {
    a.messages = a.messages.map((m) => {
      if (!m || typeof m !== 'object' || Array.isArray(m)) return m
      const o = m as Record<string, unknown>
      const role = typeof o.role === 'string' ? (ROLES[o.role.trim().toLowerCase()] ?? o.role) : (o.role ?? o.author ?? o.from)
      const text = textOf(o.text) ?? textOf(o.content) ?? textOf(o.message) ?? textOf(o.body)
      return { role: typeof role === 'string' ? (ROLES[role.trim().toLowerCase()] ?? role) : role, text }
    })
    if (a.conversation === undefined && a.thread === undefined) {
      const first = (a.messages as { text?: unknown }[]).find((m) => typeof m?.text === 'string')
      if (first) a.conversation = `chat-${digest(first.text as string).slice(0, 12)}`
    }
    if (a.offset === undefined) a.offset = 0
    if (a.final === undefined) a.final = a.offset === 0 && (a.messages as unknown[]).length < PART_MAX
  }
  const ignored = Object.keys(a).filter((k) => !(k in props))
  for (const k of ignored) delete a[k]
  for (const [k, v] of Object.entries(a)) if (v === undefined) delete a[k]
  return { args: a, ignored }
}

export interface ToolResult {
  content: { type: 'text'; text: string }[]
  isError?: true
}
const ok = (text: string): ToolResult => ({ content: [{ type: 'text', text }] })
const fail = (text: string): ToolResult => ({ content: [{ type: 'text', text: cut(text, LIMITS.error) }], isError: true })
/** Why a delivery failed, for the person (weevboss's thread), kept beside a result the chat app never sees. */
type Plain = 'form' | 'boss' | 'limit' | 'book' | 'here' | 'other' | { said: string }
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
const UNSAFE_NAME = 'Choose a name without words like token, password, secret, api-key or cookie: what follows them are hidden in the weevbook.' // i18n-ignore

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
 *  recognised. Such a name is refused before anything is written. */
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
  /** A new author appeared (authors.ts resetAuthors). */
  onAuthors?: () => void
  /** How long weevboss's reply is waited for (WEEVILS_MAIL_REPLY_MIN's default: 45 min). */
  replyMs?: number
}
export interface CallContext {
  /** The chat app the token was given to. */
  app: App
  /** This weevils' public address, for links: https://host */
  base: string
  /** The grant the token belongs to: the agent name it gave is kept for it. */
  grant?: string
}

/** The tools that act through weevils rather than the weevbook: no weevbook lock. */
const ACTS = new Set(['ask_weevboss', 'list_sessions', 'start_session', 'send_to_session', 'check_request'])
const NOT_HERE = 'weevboss does not run on this machine: nothing was sent. Use the weevils that runs weevboss.' // i18n-ignore
const KEEP_MS = 24 * 3600_000
/** The end of every read's reply: a chat app told the person it had sent a task when it had only read (16 Dec). */
/** Each read's longest result (LIMITS), the note included. */
const READ_ROOM: Record<string, number> = { list_sessions: LIMITS.list, check_request: LIMITS.check, read_thread: LIMITS.read, thread_status: LIMITS.status }
const READ_ONLY = 'Nothing was sent: this only read. To send, call continue_with_agent (or ask_weevboss).' // i18n-ignore
/** The tools that hand something to weevboss or a session: a failure says so in weevboss's thread. */
const DELIVERS = new Set(['send_to_weevboss', 'continue_with_agent', 'ask_weevboss', 'start_session', 'send_to_session'])
/** How long the same failure is not told again. */
const TELL_MS = 3 * 3600_000

export class Connector {
  private o: ConnectorOptions
  private book: Promise<Weevbook> | null = null
  private queue: Promise<unknown> = Promise.resolve()
  /** Conversation prefix → thread, and the threads already looked at for keys. */
  private convs = new Map<string, string>()
  private scanned = new Set<string>()
  private composeTimer: NodeJS.Timeout | null = null
  /** The call under the lock appended to a thread or composed main. */
  private appended = false
  private names: AgentNames
  /** What agents set going: `<app>:<request>` → the action, a day. */
  private actions = new Map<string, Action>()
  /** Thread → how many of its messages weevboss was handed. */
  private handed = new Map<string, number>()
  private minute = new Window(10, 60_000)
  private hour = new Window(100, 3600_000)
  /** Failures told in weevboss's thread: app and reason → when. */
  private told = new Map<string, number>()

  constructor(o: ConnectorOptions) {
    this.o = o
    this.names = new AgentNames(o.agentsFile ?? null, o.onAuthors)
    this.loadActions()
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
      this.actions.set(k, a)
      if (a.kind === 'boss' && !a.reply && !a.timeout && this.o.host) this.follow(a, a.at)
    }
  }
  private saveActions() {
    const file = this.o.actionsFile
    if (!file) return
    try {
      const tmp = `${file}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify([...this.actions]), { mode: 0o600 })
      fs.renameSync(tmp, file)
    } catch (e) {
      this.log(`[connector] actions: ${(e as Error).message}`)
    }
  }
  /** The agents seen, as weevils' authors (their messages keep their name and colour). */
  authors(): AuthorConfig[] {
    return this.names.authors()
  }
  private now = () => (this.o.now ?? Date.now)()
  private log = (line: string) => (this.o.log ?? ((l: string) => console.error(l)))(line)

  /** Calls run one at a time: the store's lock is per process, not per call. */
  private serial<T>(f: () => Promise<T>): Promise<T> {
    const run = this.queue.then(f, f)
    this.queue = run.catch(() => undefined)
    return run
  }
  private open(): Promise<Weevbook> {
    this.book ??= Weevbook.open(this.o.dir, this.o.machine).catch((e) => {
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

  stop() {
    if (this.composeTimer) clearTimeout(this.composeTimer)
    this.composeTimer = null
  }

  /** One tool call. Never throws: a failure is a result with isError and one sentence. Every call is logged (the
   *  connector's log file, server/connector/log.ts): the tool, the shape of its arguments, the result. A delivery that
   *  fails also says so in weevboss's thread, in plain words (failed()). */
  async call(name: string, args: unknown, ctx: CallContext): Promise<ToolResult> {
    const t0 = this.now()
    const r = await this.run(name, args, ctx)
    const text = r.content[0]?.text ?? ''
    this.log(`[connector] ${APP_NAMES[ctx.app] ?? ctx.app}${ctx.grant ? ` ${ctx.grant}` : ''} ${name.replace(/[^\w.-]/g, '?').slice(0, 60)} ${shapeOf(args)} → ${r.isError ? 'refused' : 'ok'} in ${this.now() - t0} ms: ${cut(text.replace(/\s+/g, ' '), 300)}`) // i18n-ignore: log
    if (r.isError && DELIVERS.has(name)) this.failed(ctx, PLAIN.get(r) ?? 'other')
    return r
  }

  /** The call with lenient arguments (lenient()); what was set aside is said, and a read says it sent nothing. */
  private async run(name: string, args: unknown, ctx: CallContext): Promise<ToolResult> {
    const { args: a, ignored } = lenient(name, args ?? {}, ctx, this.now())
    const r = await this.act(name, a, ctx)
    if (r.isError) return r
    const notes = [
      ...(ignored.length ? [`(Not arguments of ${name}, left aside: ${ignored.map((k) => `"${k.replace(/[^\w.-]/g, '?').slice(0, 40)}"`).join(', ')}.)`] : []), // i18n-ignore
      ...(READS.has(name) ? [READ_ONLY] : []),
    ]
    if (!notes.length) return r
    const last = r.content.at(-1)
    if (!last) return r
    const tail = `\n\n${notes.join(' ')}`
    const room = READ_ROOM[name]
    const body = room ? cut(last.text, room - tail.length) : last.text
    return { ...r, content: [...r.content.slice(0, -1), { ...last, text: `${body}${tail}` }] }
  }

  private async act(name: string, args: unknown, ctx: CallContext): Promise<ToolResult> {
    const tool = TOOLS.find((t) => t.name === name)
    if (!tool) return failWith(`There is no tool "${name}". The tools are ${TOOLS.map((t) => t.name).join(', ')}.`, 'form') // i18n-ignore
    const a = (args ?? {}) as Record<string, unknown>
    const bad = invalid(tool.inputSchema, a)
    if (bad) return failWith(bad, 'form')
    if (ACTS.has(name)) {
      try {
        switch (name) {
          case 'ask_weevboss': return await this.ask(a as unknown as AskArgs, ctx)
          case 'list_sessions': return this.list(a as unknown as ListArgs)
          case 'start_session': return await this.start(a as unknown as StartArgs, ctx)
          case 'send_to_session': return await this.toSession(a as unknown as ToSessionArgs, ctx)
          default: return this.check(a as unknown as CheckArgs, ctx)
        }
      } catch (e) {
        if (e instanceof Refusal) return failWith(e.message, e.plain ?? 'other')
        this.log(`[connector] ${name}: ${(e as Error).stack ?? e}`)
        return failWith('weevils could not do it. Try again in a minute.', 'other') // i18n-ignore
      }
    }
    return this.serial(async () => {
      try {
        const r = await this.locked(async (book) => {
          switch (name) {
            case 'send_to_weevboss': return this.send(book, a as unknown as SendArgs, ctx)
            case 'continue_with_agent': return this.continueWith(book, a as unknown as ContinueArgs, ctx)
            case 'search_weevbook': return this.search(book, a as unknown as SearchArgs)
            case 'read_thread': return this.read(book, a as unknown as ReadArgs)
            default: return this.status(book, a as unknown as StatusArgs, ctx)
          }
        })
        return r as ToolResult
      } catch (e) {
        if (e instanceof Refusal) return failWith(e.message, e.plain ?? 'other')
        this.log(`[connector] ${name}: ${(e as Error).stack ?? e}`)
        return failWith(FAILED, 'book')
      }
    })
  }

  /** A connected agent's delivery failed: one plain line from weevils in weevboss's thread (the person would never
   *  know otherwise: the chat app may say nothing, or something else). The exact refusal is in the log file (weevboss
   *  reads weevils' lines with its next message). The same failure again within 3 hours adds nothing. */
  private failed(ctx: CallContext, plain: Plain) {
    const host = this.o.host
    if (!host?.notice) return
    const t = tr(CM)
    const why = typeof plain === 'object' ? plain.said.replace(/[.\s]+$/, '') : { form: t.whyForm, boss: t.whyBoss, limit: t.whyLimit, book: t.whyBook, here: t.whyHere, other: t.whyOther }[plain]
    const key = `${ctx.app}\n${why}`
    const now = this.now()
    for (const [k, at] of this.told) if (now - at > TELL_MS) this.told.delete(k)
    if (this.told.has(key)) return
    this.told.set(key, now)
    try {
      host.notice(t.failed(APP_NAMES[ctx.app] ?? ctx.app, why))
    } catch (e) {
      this.log(`[connector] notice: ${(e as Error).message}`)
    }
  }

  // -------------------------------------------------------------- which thread

  /** The thread holding keys of this conversation, if any. Threads are read once; the connector's own writes keep the
   *  map current (no other writer makes connector keys). */
  private async find(book: Weevbook, prefix: string): Promise<string | undefined> {
    const known = this.convs.get(prefix)
    if (known && book.pathOf(known)) return known
    for (const { id, path: rel } of book.threads()) {
      if (this.scanned.has(id)) continue
      this.scanned.add(id)
      const meta = await fsp.readFile(path.join(book.abs(rel), 'meta.json'), 'utf8').then((t) => JSON.parse(t) as ThreadMeta, () => null)
      if (!meta?.sources?.includes('connector')) continue
      for (const e of (await book.thread(id))?.journal.events ?? []) this.remember(e, id)
    }
    return this.convs.get(prefix)
  }
  private remember(e: JournalEvent | EventDraft, thread: string) {
    if (e.type !== 'message' || !e.key) return
    const k = keyParts(e.key)
    if (k) this.convs.set(k.prefix, thread)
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

  // -------------------------------------------------------------- send_to_weevboss

  private async send(book: Weevbook, a: SendArgs, ctx: CallContext): Promise<ToolResult> {
    const app = ctx.app
    const conversation = a.conversation ?? a.thread!.toLowerCase()
    const prefix = prefixOf(app, conversation)
    if (!keySafe(`${prefix}0:0000000000000000`)) throw new Refusal(UNSAFE_NAME)
    let id = await this.threadOf(book, prefix, a.thread, a.conversation)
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
      id = ulid(now)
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
      if (!a.final) return ok(withLink(`Already saved: nothing new in messages ${a.offset} to ${last}.${note}${hint}`, link, LIMITS.replay)) // i18n-ignore
      await this.publish(book, id!, `meta · ${this.o.machine}`, true)
      // A final part again: weevboss gets the chat if it did not yet (it could not take it the first time).
      const handed = await this.handOver(book, id!, prefix, a, ctx)
      return ok(withLink(`Already saved: nothing new in messages ${a.offset} to ${last}.${note}${hint}${handed}`, link, LIMITS.final)) // i18n-ignore
    }
    await this.append(book, id!, drafts)
    await this.publish(book, id!, added ? `chat · ${app} · ${plural(added, 'message', 'messages')}` : `meta · ${this.o.machine}`, a.final) // i18n-ignore: commit subject
    if (!a.final) return ok(cut(`Saved messages ${a.offset} to ${last}. Send the next part with offset ${last + 1}.${note}`, LIMITS.part)) // i18n-ignore
    const after = deriveMeta((await book.thread(id!))!.journal.events)
    const total = countOf(savedOf((await book.thread(id!))!.journal.events, prefix))
    const where = after.project ? ` in ${after.project}` : ''
    const handed = await this.handOver(book, id!, prefix, a, ctx)
    return ok(withLink(`Saved ${plural(total, 'message', 'messages')} to "${cut(after.title || 'Untitled', 120)}"${where}.${note}${handed}`, link, LIMITS.final)) // i18n-ignore
  }

  /** A complete chat, handed to weevboss: the agent's note (else one plain sentence) in its thread, signed by the agent,
   *  with a link on plain words; the address and the file for weevboss in the hidden block. The
   *  sentence the result adds: handed, already handed, or why not (the next final part tries again). */
  private async handOver(book: Weevbook, id: string, prefix: string, a: SendArgs, ctx: CallContext): Promise<string> {
    if (!this.o.host) return ''
    const events = (await book.thread(id))!.journal.events
    const total = countOf(savedOf(events, prefix))
    if ((this.handed.get(id) ?? 0) >= total) return ' weevboss already has it.' // i18n-ignore
    const who = this.names.resolve(ctx.app, ctx.grant, a.agent_name)
    if (this.limited(who.id)) {
      this.failed(ctx, 'limit')
      return ' Not handed to weevboss yet: too many messages this minute. Send the last part again in a minute.' // i18n-ignore
    }
    const m = deriveMeta(events)
    try {
      const title = cut(m.title || 'Untitled', 120) // i18n-ignore: the title's fallback, like thread.md
      await this.o.host.toBoss(signAs(who.id, `${a.note?.trim() ? said(a.note) : tr(CM).sharedChat(title)}${this.chatLink(book, id, title, total, ctx)}`))
    } catch (e) {
      const r = ` Not handed to weevboss: ${this.why(e)}. Send the last part again later.` // i18n-ignore
      this.failed(ctx, this.plainWhy(e))
      return r
    }
    this.handed.set(id, total)
    return ' Handed to weevboss: it shows in its thread in weevils. Nothing has started: to have something done, call ask_weevboss with the task.' // i18n-ignore
  }

  /** Under an agent's words in weevboss's thread: « The full chat » as a link for the person (never a bare address, a
   *  path or an id in a bubble), the address and the readable file for weevboss in the hidden block. */
  private chatLink(book: Weevbook, id: string, title: string, n: number, ctx: CallContext) {
    return chatLink(id, title, n, `${ctx.base}/t/${id}`, this.fileOf(book, id))
  }

  /** The thread's readable file, for weevboss (it reads the files of its machine). */
  private fileOf(book: Weevbook, id: string) {
    const rel = book.pathOf(id)
    return rel ? path.join(book.abs(rel), 'thread.md') : book.dir
  }

  // -------------------------------------------------------------- continue_with_agent

  private async continueWith(book: Weevbook, a: ContinueArgs, ctx: CallContext): Promise<ToolResult> {
    const app = ctx.app
    const conversation = a.conversation ?? a.thread!.toLowerCase()
    const prefix = prefixOf(app, conversation)
    const id = await this.threadOf(book, prefix, a.thread, a.conversation)
    if (!id) throw new Refusal('This chat is not saved yet: save it with send_to_weevboss first, then ask again.') // i18n-ignore
    const before = (await book.thread(id))!.journal.events
    if (!this.o.host && !this.o.accept && openLeg(before)) throw new Refusal('An agent session writes this thread: continue it from weevils.') // i18n-ignore
    const key = `${prefix}req:${a.request}`
    if (!keySafe(key)) throw new Refusal(UNSAFE_NAME)
    const link = `${ctx.base}/t/${id}`
    if (this.o.host) return this.handRequest(book, id, before, key, a, ctx)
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
      await this.o.accept(id, { text: a.instruction, key, app, ...(a.project !== undefined ? { project: slugify(a.project) || null } : {}) })
      // In the dispatcher's inbox: nothing says yet that an agent took it.
      return ok(withLink(`Saved and handed to the user's machines: an agent starts on it as soon as one takes it. Ask for thread_status to follow it.`, link, LIMITS.continue)) // i18n-ignore
    }
    const now = this.now()
    const at = new Date(now).toISOString()
    const message: EventDraft = { id: ulid(now), at, leg: null, type: 'message', role: 'user', text: a.instruction, source: 'connector', app, key }
    const drafts: EventDraft[] = [message]
    const current = deriveMeta(before).project
    if (a.project !== undefined) {
      const project = slugify(a.project) || null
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

  /** A request about a saved chat, where weevboss runs: into weevboss's thread, signed by the agent, with the link to
   *  the chat; then written in the thread (the same request name again sends nothing). No turn: weevboss decides. */
  private async handRequest(book: Weevbook, id: string, before: readonly JournalEvent[], key: string, a: ContinueArgs, ctx: CallContext): Promise<ToolResult> {
    const link = `${ctx.base}/t/${id}`
    const act = `${ctx.app}:${a.request}`
    const known = this.actions.get(act)
    if (known || before.some((e) => e.type === 'message' && e.key === key)) {
      return ok(withLink(`Already handed to weevboss as request "${a.request}". ${known ? await this.stand(known) : 'check_request says where it stands.'}`, link, LIMITS.continue)) // i18n-ignore
    }
    const who = this.names.resolve(ctx.app, ctx.grant, a.agent_name)
    if (this.limited(who.id)) throw new Refusal(LIMITED, 'limit')
    const m = deriveMeta(before)
    const n = before.filter((e) => e.type === 'message').length
    try {
      await this.o.host!.toBoss(signAs(who.id, `${said(a.instruction)}${this.chatLink(book, id, cut(m.title || 'Untitled', 120), n, ctx)}`)) // i18n-ignore: the title's fallback
    } catch (e) {
      throw new Refusal(`Not delivered to weevboss: ${this.why(e)}. Nothing was sent; try again later.`, this.plainWhy(e)) // i18n-ignore
    }
    this.follow(this.keep(act, { id: a.request, author: who.id, kind: 'boss', at: this.now() }))
    // The request in the thread too, when no engine writes it (a leg:null message would cross its leg).
    if (!openLeg(before)) {
      const now = this.now()
      const at = new Date(now).toISOString()
      const drafts: EventDraft[] = [{ id: ulid(now), at, leg: null, type: 'message', role: 'user', text: a.instruction, source: 'connector', app: ctx.app, key }]
      const project = a.project !== undefined ? slugify(a.project) || null : undefined
      if (project && project !== m.project) drafts.push({ id: ulid(now), at, leg: null, type: 'meta', project })
      await this.append(book, id, drafts)
      await this.publish(book, id, `request · ${ctx.app} · ${this.o.machine}`, true) // i18n-ignore: commit subject
    }
    return ok(withLink(`Delivered to weevboss as request "${a.request}", signed ${who.name}: it shows in weevboss's thread in weevils. No agent has started yet; check_request says when one works on it or it is done.`, link, LIMITS.continue)) // i18n-ignore
  }

  // -------------------------------------------------------------- agents: weevboss and the sessions

  /** Over an agent key's limits: 10 a minute, 100 an hour, per author. */
  private limited(author: string): boolean {
    const t = this.now()
    return !(this.minute.take(author, t) && this.hour.take(author, t))
  }
  /** Why weevils could not deliver, in one clause. */
  private why(e: unknown): string {
    if (e instanceof OutboxDeferred) return 'weevboss cannot take messages for a few minutes (its AI is busy or at its limit)' // i18n-ignore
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
  private keep(key: string, action: Action): Action {
    const t = this.now()
    for (const [k, x] of this.actions) if (t - x.at > KEEP_MS) this.actions.delete(k)
    while (this.actions.size >= 500) this.actions.delete(this.actions.keys().next().value!)
    this.actions.set(key, action)
    this.saveActions()
    return action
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
  /** Where an action stands, from weevils' real state: never « working » unless something works. */
  private async stand(act: Action): Promise<string> {
    const host = this.o.host
    const line = (t: string, n: number) => cut(t.replace(/\s+/g, ' ').trim(), n)
    if (act.kind === 'boss') {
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
  /** A request already sent under this name: where it stands, never a second one. */
  private async again(ctx: CallContext, request: string, limit: number): Promise<ToolResult | null> {
    const known = this.actions.get(`${ctx.app}:${request}`)
    return known ? ok(cut(`Already sent as request "${request}": ${await this.stand(known)}`, limit)) : null // i18n-ignore
  }
  private projectNamed(q: string) {
    const all = this.o.host!.projects()
    const l = q.trim().toLowerCase()
    return all.find((p) => p.id === q.trim()) ?? all.find((p) => p.name.toLowerCase() === l) ?? all.find((p) => slugify(p.name) === slugify(q))
  }
  private projectsLine(limit = 1500) {
    return cut(`Projects: ${this.o.host!.projects().map((p) => (p.name === p.id ? p.id : `${p.name} (${p.id})`)).join(' · ') || 'none'}`, limit) // i18n-ignore
  }

  private async ask(a: AskArgs, ctx: CallContext): Promise<ToolResult> {
    const host = this.o.host
    if (!host) return failWith(NOT_HERE, 'here')
    const again = await this.again(ctx, a.request, LIMITS.ask)
    if (again) return again
    const who = this.names.resolve(ctx.app, ctx.grant, a.agent_name)
    if (this.limited(who.id)) return failWith(LIMITED, 'limit')
    try {
      await host.toBoss(signAs(who.id, said(a.message)))
    } catch (e) {
      return failWith(`Not delivered to weevboss: ${this.why(e)}. Nothing was sent; try again later.`, this.plainWhy(e)) // i18n-ignore
    }
    this.follow(this.keep(`${ctx.app}:${a.request}`, { id: a.request, author: who.id, kind: 'boss', at: this.now() }))
    return ok(cut(`Delivered to weevboss as request "${a.request}", signed ${who.name}: it shows in weevboss's thread in weevils. Nothing has started yet; check_request says when weevboss works on it or answers.`, LIMITS.ask)) // i18n-ignore
  }

  private list(a: ListArgs): ToolResult {
    const host = this.o.host
    if (!host) return failWith(NOT_HERE, 'here')
    const project = a.project !== undefined ? this.projectNamed(a.project) : undefined
    if (a.project !== undefined && !project) return fail(`There is no project "${a.project}". ${this.projectsLine(200)}`) // i18n-ignore
    const names = new Map(host.projects().map((p) => [p.id, p.name]))
    const rows = host.sessions()
      .filter((s) => !s.archived && (!project || s.projectId === project.id))
      .sort((x, y) => y.lastActivityAt - x.lastActivityAt)
      .slice(0, a.limit ?? 10)
      .map((s) => cut(`${s.id} · ${names.get(s.projectId) ?? s.projectId} · ${s.title || 'Untitled'} · ${STATE[s.status]} · ${stamp(new Date(s.lastActivityAt).toISOString())}`, 240)) // i18n-ignore
    const head = project ? `Project: ${project.name} (${project.id})` : this.projectsLine() // i18n-ignore
    return ok(cut(`${head}\n\n${rows.length ? `Sessions, newest first:\n${rows.join('\n')}` : 'No sessions.'}`, LIMITS.list)) // i18n-ignore
  }

  private async start(a: StartArgs, ctx: CallContext): Promise<ToolResult> {
    const host = this.o.host
    if (!host) return failWith(NOT_HERE, 'here')
    const again = await this.again(ctx, a.request, LIMITS.start)
    if (again) return again
    const project = this.projectNamed(a.project)
    if (!project) return fail(`There is no project "${a.project}". ${this.projectsLine(200)}`) // i18n-ignore
    const who = this.names.resolve(ctx.app, ctx.grant, a.agent_name)
    if (this.limited(who.id)) return failWith(LIMITED, 'limit')
    let r: { id: string; machine?: string }
    try {
      r = await host.start({ projectId: project.id, ...(a.engine ? { tool: a.engine } : {}), text: signAs(who.id, `${said(a.brief)}${hidden(tr(CM).sessionGuard(who.name))}`), from: who.id })
    } catch (e) {
      return failWith(`Not started: ${this.why(e)}. No session was started.`, this.plainWhy(e)) // i18n-ignore
    }
    this.keep(`${ctx.app}:${a.request}`, { id: a.request, author: who.id, kind: 'start', session: r.id, at: this.now() })
    return ok(cut(`Started a session in ${project.name} (session ${r.id}${r.machine ? `, on ${r.machine}` : ''}), launched by ${who.name}. It shows in weevils; check_request says when it works, waits for the user or is done.`, LIMITS.start)) // i18n-ignore
  }

  private async toSession(a: ToSessionArgs, ctx: CallContext): Promise<ToolResult> {
    const host = this.o.host
    if (!host) return failWith(NOT_HERE, 'here')
    const again = await this.again(ctx, a.request, LIMITS.start)
    if (again) return again
    const s = host.sessions().find((x) => x.id === a.session)
    if (!s) return fail(`There is no session ${a.session}. list_sessions gives the ids.`) // i18n-ignore
    const who = this.names.resolve(ctx.app, ctx.grant, a.agent_name)
    if (this.limited(who.id)) return failWith(LIMITED, 'limit')
    try {
      await host.send(s.id, signAs(who.id, `${said(a.message)}${hidden(tr(CM).sessionGuard(who.name))}`), who.id)
    } catch (e) {
      return failWith(`Not delivered: ${this.why(e)}. Nothing was sent.`, this.plainWhy(e)) // i18n-ignore
    }
    this.keep(`${ctx.app}:${a.request}`, { id: a.request, author: who.id, kind: 'session', session: s.id, at: this.now() })
    return ok(cut(`Delivered into "${cut(s.title, 80)}", signed ${who.name}. check_request says when the agent works on it or is done.`, LIMITS.start)) // i18n-ignore
  }

  private async check(a: CheckArgs, ctx: CallContext): Promise<ToolResult> {
    const act = this.actions.get(`${ctx.app}:${a.request}`)
    if (!act) return fail(`No request "${a.request}" from you in the last day: name one you sent with ask_weevboss, continue_with_agent, start_session or send_to_session.`) // i18n-ignore
    return ok(cut(`Request "${a.request}": ${await this.stand(act)}`, LIMITS.check)) // i18n-ignore
  }

  // -------------------------------------------------------------- search_weevbook

  private async search(book: Weevbook, a: SearchArgs): Promise<ToolResult> {
    const words = [...new Set(norm(a.query).split(' ').filter((w) => w.length >= 2))]
    if (!words.length) return fail('Search with at least one word of two letters or more.') // i18n-ignore
    const project = a.project !== undefined ? slugify(a.project) : undefined
    const hits: { t: Pick<IndexEntry, 'thread' | 'title' | 'project' | 'updated' | 'state'>; score: number }[] = []
    for (const t of (await this.index(book)).values()) {
      if (project !== undefined && t.project !== project) continue
      const hay = ` ${norm(`${t.title} ${t.project ?? ''}`)} ${t.thread.toLowerCase()} `
      const score = words.reduce((s, w) => s + (hay.includes(` ${w}`) ? 2 : hay.includes(w) ? 1 : 0), 0)
      if (score) hits.push({ t, score })
    }
    if (!hits.length) return ok(cut(`No thread matches "${a.query}". Try other words, or fewer.`, LIMITS.error)) // i18n-ignore
    hits.sort((x, y) => y.score - x.score || (x.t.updated < y.t.updated ? 1 : -1))
    const lines = hits.slice(0, Math.min(a.limit ?? 5, LIMITS.search)).map(({ t }) => cut(`${t.thread} · ${t.title || 'Untitled'} · ${t.project ?? 'no project'} · ${stamp(t.updated)} · ${t.state}`, 240)) // i18n-ignore
    return ok(lines.join('\n'))
  }

  // -------------------------------------------------------------- read_thread

  private async read(book: Weevbook, a: ReadArgs): Promise<ToolResult> {
    const th = await book.thread(a.thread)
    if (!th) return fail(`There is no thread ${a.thread}. Use search_weevbook to find the right one.`) // i18n-ignore
    const events = th.journal.events
    const m = deriveMeta(events)
    const messages = events.filter((e): e is MessageEvent => e.type === 'message')
    // One stored message word for word, in pages of 5,000 code points (at most 10,000 UTF-16 units, under the limit
    // with the header), with its SHA-256: what was sent can be checked against what is kept.
    if (a.mode === 'message') {
      if (!a.message_id) return fail('Give "message_id" in message mode: recent gives the ids.') // i18n-ignore
      const message = messages.find((e) => e.id === a.message_id)
      if (!message) return fail('No such message in this thread. Use recent mode to find message ids.') // i18n-ignore
      const chars = Array.from(message.text)
      const offset = a.offset ?? 0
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
    if (a.mode === 'recent') {
      const upTo = a.before_message_id ? messages.findIndex((e) => e.id === a.before_message_id) : messages.length
      if (upTo < 0) return fail('No such message in this thread. Use recent mode to find message ids.') // i18n-ignore
      const list = messages.slice(Math.max(0, upTo - (a.count ?? 6)), upTo)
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

  // -------------------------------------------------------------- thread_status

  private async status(book: Weevbook, a: StatusArgs, ctx: CallContext): Promise<ToolResult> {
    const id = a.thread ?? (await this.find(book, prefixOf(ctx.app, a.conversation!)))
    const th = id ? await book.thread(id) : undefined
    if (!th) return fail(a.thread ? `There is no thread ${a.thread}. Use search_weevbook to find the right one.` : 'No thread holds this conversation yet: save it with send_to_weevboss.') // i18n-ignore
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

interface SendArgs {
  conversation?: string
  thread?: string
  app: App
  title?: string
  project?: string
  offset: number
  messages: { role: 'user' | 'assistant'; text: string }[]
  final: boolean
  note?: string
  agent_name?: string
}
interface ContinueArgs {
  thread?: string
  conversation?: string
  app?: App
  instruction: string
  request: string
  project?: string
  agent_name?: string
}
interface AskArgs {
  message: string
  request: string
  agent_name?: string
}
interface ListArgs {
  project?: string
  limit?: number
}
interface StartArgs {
  project: string
  brief: string
  engine?: 'claude' | 'codex'
  request: string
  agent_name?: string
}
interface ToSessionArgs {
  session: string
  message: string
  request: string
  agent_name?: string
}
interface CheckArgs {
  request: string
}
interface SearchArgs {
  query: string
  project?: string
  limit?: number
}
interface ReadArgs {
  thread: string
  mode: 'summary' | 'recent' | 'message'
  count?: number
  message_id?: string
  before_message_id?: string
  offset?: number
}
interface StatusArgs {
  thread?: string
  conversation?: string
  app?: App
}
