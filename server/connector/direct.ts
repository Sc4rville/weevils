// Explicitly authorized MCP messages use the same durable outbox and the real session/boss delivery paths.
// The grant, never a caller-provided identity, determines the sender and ownership of receipts.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { Outbox, OutboxError } from '../outbox.ts'
import { redactText } from '../weevbook/redact.ts'
import type { Grant } from './oauth.ts'
import { invalid, type ToolDef, type ToolResult } from './tools.ts'

const REQUEST = { type: 'string', pattern: '^[a-zA-Z0-9_-]{8,100}$' }
const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }
const read = { ...write, readOnlyHint: true }
export const DIRECT_TOOLS: ToolDef[] = [
  { name: 'find_sessions', title: 'Find live or resumable sessions', description: 'Find actual session IDs by title or project; never guess a session ID.', annotations: read, inputSchema: { type: 'object', additionalProperties: false, required: ['query'], properties: { query: { type: 'string', maxLength: 200 } } } }, // i18n-ignore
  { name: 'send_message', title: 'Send a real message', description: 'Send the exact prompt to weevboss (default) or an explicit session ID returned by find_sessions. Use a unique request ID; reuse it only to retry the same message. Receipt status accepted means queued, not delivered.', annotations: write, inputSchema: { type: 'object', additionalProperties: false, required: ['request', 'text'], properties: { request: REQUEST, text: { type: 'string', minLength: 1, maxLength: 20000 }, session: { type: 'string', minLength: 1, maxLength: 150 } } } }, // i18n-ignore
  { name: 'message_receipt', title: 'Recover a sent prompt and status', description: 'Omit request to list your recent sent messages with IDs; supply request to read the stored original (secrets redacted) and receipt. For long prompts use the returned next offset.', annotations: read, inputSchema: { type: 'object', additionalProperties: false, properties: { request: REQUEST, offset: { type: 'integer', minimum: 0 } } } }, // i18n-ignore
]
const ok = (text: string): ToolResult => ({ content: [{ type: 'text', text }] })
const fail = (text: string): ToolResult => ({ ...ok(text), isError: true })
const digest = (s: string) => crypto.createHash('sha256').update(s).digest('hex')
const receiptId = (grant: string, request: string) => digest(JSON.stringify([grant, request]))
interface SessionTarget { id: string; title: string; projectId: string; repo: string | null; status: string }
interface Mail { request: string; createdAt: number; grant: string; app: Grant['app']; target: string; text: string; hash: string }
export interface DirectOptions {
  dir: string
  allowed: (grant: string) => boolean
  sessions: () => SessionTarget[]
  deliver: (target: string, text: string, app: Grant['app']) => Promise<{ id: string }>
}
export class DirectConnector {
  private outbox: Outbox
  private o: DirectOptions
  constructor(o: DirectOptions) {
    this.o = o
    fs.mkdirSync(o.dir, { recursive: true, mode: 0o700 })
    this.outbox = new Outbox(path.join(o.dir, 'outbox'), async task => {
      const m = task.body as unknown as Mail
      if (!o.allowed(m.grant)) throw new OutboxError(403, 'Direct messaging authorization was revoked.') // i18n-ignore
      return o.deliver(m.target, m.text, m.app)
    })
    this.outbox.start()
  }
  enabled(grant: Grant): boolean { return this.o.allowed(grant.id) }
  async call(name: string, args: unknown, grant: Grant, base: string): Promise<ToolResult> {
    if (!this.enabled(grant)) return fail('Direct messaging is not authorized for this connection.') // i18n-ignore
    const tool = DIRECT_TOOLS.find(t => t.name === name)
    if (!tool) return fail('Unknown direct messaging tool.') // i18n-ignore
    const bad = invalid(tool.inputSchema, args)
    if (bad) return fail(bad)
    const a = args as { request: string; text: string; session?: string; query: string; offset?: number }
    if (name === 'find_sessions') {
      const q = a.query.toLowerCase().trim()
      const rows = this.o.sessions().filter(s => [s.id, s.title, s.projectId, s.repo ?? ''].some(v => v.toLowerCase().includes(q))).slice(0, 20)
      return ok(rows.map(s => [s.id, redactText(s.title).slice(0, 120), s.projectId, s.status].join(' · ')).join('\n') || 'No matching sessions.') // i18n-ignore
    }
    if (name === 'message_receipt' && !a.request) {
      // A new conversation can discover its own recent receipts without knowing the earlier request IDs.
      const rows = fs.readdirSync(this.o.dir).filter(f => /^[a-f0-9]{64}\.json$/.test(f)).flatMap(f => {
        try {
          const m = JSON.parse(fs.readFileSync(path.join(this.o.dir, f), 'utf8')) as Mail
          if (m.grant !== grant.id || !m.request) return []
          return [m]
        } catch { return [] }
      }).sort((a, b) => b.createdAt - a.createdAt).slice(0, 20)
      return ok(rows.map(m => {
        const r = this.outbox.get(receiptId(grant.id, m.request))
        return [m.request, r?.status ?? 'not queued', m.target === '__main' ? 'weevboss' : m.target, new Date(m.createdAt).toISOString(), m.text.replace(/\s+/g, ' ').slice(0, 120)].join(' · ')
      }).join('\n') || 'No recent direct messages for this connection.') // i18n-ignore
    }
    const id = receiptId(grant.id, a.request)
    const file = path.join(this.o.dir, id + '.json')
    try {
      if (name === 'send_message') {
        const target = a.session ?? '__main'
        if (!a.text.trim()) return fail('Message is empty.') // i18n-ignore
        if (/^\s*(?:\[test\]|TEST(?:\s|$))/i.test(a.text) && target === '__main') return fail('Test messages cannot reach the actual boss thread.') // i18n-ignore
        const hash = digest(JSON.stringify([target, a.text]))
        let m: Mail = { request: a.request, createdAt: Date.now(), grant: grant.id, app: grant.app, target, text: redactText(a.text), hash }
        if (fs.existsSync(file)) {
          const prior = JSON.parse(fs.readFileSync(file, 'utf8')) as Mail
          if (prior.hash !== hash) return fail('Request ID already belongs to a different prompt or destination.') // i18n-ignore
          m = prior
        } else {
          if (target !== '__main' && !this.o.sessions().some(s => s.id === target)) return fail('Unknown or unavailable session. Use find_sessions; nothing sent.') // i18n-ignore
          const fd = fs.openSync(file, 'wx', 0o600)
          try { fs.writeFileSync(fd, JSON.stringify(m)); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
        }
        const receipt = this.outbox.accept(id, { url: '/direct-message', lane: target, body: { ...m, text: a.text } }, target)
        return ok(`Request ${a.request} · ${receipt.status} · ${target === '__main' ? 'weevboss' : target} · ${target === '__main' ? base + '/' : base + '/#s=' + encodeURIComponent(target)}. Read message_receipt to verify delivery.`) // i18n-ignore
      }
      if (!fs.existsSync(file)) return fail('No such request for this connection.') // i18n-ignore
      const m = JSON.parse(fs.readFileSync(file, 'utf8')) as Mail
      const r = this.outbox.get(id)
      const chars = Array.from(m.text), offset = a.offset ?? 0
      if (offset > chars.length) return fail('Offset exceeds message length.') // i18n-ignore
      const end = Math.min(offset + 5000, chars.length)
      return ok(`Request ${a.request} · ${r?.status ?? 'not queued'} · destination ${m.target === '__main' ? 'weevboss' : m.target} · sender ${m.app} · ${m.target === '__main' ? base + '/' : base + '/#s=' + encodeURIComponent(r?.id ?? m.target)} · offset ${offset} · total ${chars.length} · next offset: ${end === chars.length ? 'none' : end}\n\n${chars.slice(offset, end).join('')}`) // i18n-ignore
    } catch (e) {
      // Only public, predictable refusals; never return local paths or prompt fragments on an exception.
      return fail(e instanceof OutboxError && e.status === 409 ? 'Request ID conflicts with an earlier message.' : 'The request could not be confirmed. Read its receipt before retrying.') // i18n-ignore
    }
  }
}
