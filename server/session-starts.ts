import { createHash, randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import { trustedFrom, trustedSource } from './http.ts'
import type { Weevils } from './core.ts'
import M from './i18n/core.ts'
import { lang, tr, withLang } from './i18n.ts'
import { deliveryContext, Outbox, OutboxDeferred, OutboxError, type OutboxTask } from './outbox.ts'
import { isWord, asksLater } from './tempo-service.ts'

type Start = Omit<Parameters<Weevils['create']>[0], 'cwd'>

/** Only the validated session route can store a start. Replay its resolved author and brief,
 * never an arbitrary HTTP request. Each held request has its own independent deadline. */
export class SessionStarts {
  readonly box: Outbox
  private w: Pick<Weevils, 'create' | 'ledger' | 'tempo'>
  constructor(w: Pick<Weevils, 'create' | 'ledger' | 'tempo'>, dir: string) {
    this.w = w
    this.box = new Outbox(dir, task => withLang(task.locale, () => this.retry(task)))
  }

  start() {
    const sync = () => {
      for (const row of this.box.heldStarts()) {
        const a = row.ask && this.w.ledger?.ask(row.ask)
        if (!a || !row.retryAt) continue
        if (a.status === 'done' || a.status === 'dropped' || asksLater(a) || isWord(a)) this.box.startNow(row.messageId)
      }
    }
    this.w.ledger?.onChange(sync)
    sync()
    // Re-evaluate old deadlines against the current balance, including after an upgrade.
    this.box.recheckStarts()
  }

  has(ask: string) { return !!this.box.pending(ask) }

  request(req: IncomingMessage, body: Record<string, unknown>, sourceAuthor: (id: string) => string | undefined) {
    const from = trustedFrom(req, body, sourceAuthor)
    const tool = body.tool === 'codex' ? 'codex' : 'claude'
    return this.create({
      projectId: String(body.projectId ?? ''),
      repo: body.repo ? String(body.repo) : undefined,
      tool,
      text: String(body.text ?? ''),
      machineId: body.machineId ? String(body.machineId) : undefined,
      ...(typeof body.title === 'string' && body.title.trim() ? { title: body.title } : {}),
      from,
      sourceThreadId: trustedSource(req, body, sourceAuthor),
      // Tempo: a model and effort named (always honoured), the task's kind, the request it serves, the agent that
      // asked for it (only a local caller can say who its parent is).
      ...(typeof body.model === 'string' && /^[a-z0-9.-]{2,40}$/i.test(body.model) ? { model: body.model.toLowerCase() } : {}),
      ...(typeof body.effort === 'string' && /^[a-z]{2,10}$/.test(body.effort) ? { effort: body.effort } : {}),
      ...(typeof body.kind === 'string' && /^[a-z]{2,10}$/.test(body.kind) ? { kind: body.kind } : {}),
      ...(typeof body.ask === 'string' && /^r\d{1,7}$/.test(body.ask) ? { ask: body.ask } : {}),
      ...(from && typeof body.parentSession === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(body.parentSession) ? { parentSession: body.parentSession } : {}),
    }, from && typeof body.say === 'string' ? body.say.trim().slice(0, 120) : undefined)
  }

  async create(input: Start, summary?: string) {
    const a = input.ask ? this.w.ledger?.ask(input.ask) : undefined
    const lane = a?.id ?? createHash('sha256').update(JSON.stringify(input)).digest('hex')
    const held = this.box.pending(lane)
    if (held) {
      if (a && isWord(a)) this.box.startNow(held.messageId)
      throw new OutboxDeferred(held.retryAt ?? Date.now(), held.error ?? '')
    }
    try {
      return await this.w.create(input)
    } catch (error) {
      if (!(error instanceof OutboxDeferred)) throw error
      if (!this.box.pending(lane)) {
        const text = a?.title || a?.text || input.title || summary || input.projectId || input.tool
        const body = { input, text, ask: a?.id, dispatches: a?.dispatches.length }
        try {
          this.box.accept(randomUUID(), { url: '/api/sessions', locale: lang(), lane, body }, undefined, error)
        } catch {
          throw new OutboxError(503, tr(M).notKept(false))
        }
      }
      // Only a durable receipt earns a promise to retry.
      throw new OutboxDeferred(error.retryAt, error.whenSaved ?? error.message, error.stepDue)
    }
  }

  private async retry({ body }: OutboxTask) {
    // A restart can leave a deadline due before the first periodic meter and machine read.
    if (!deliveryContext.getStore()?.startNow) await this.w.tempo?.refreshForStart()
    const input = body.input as Start
    const a = input.ask ? this.w.ledger?.ask(input.ask) : undefined
    if (body.ask && (!a || a.status === 'done' || a.status === 'dropped' ||
        a.dispatches.length !== body.dispatches || asksLater(a))) return { ok: false }
    const made = await this.w.create(input)
    if (a) this.w.ledger?.link(a.id, made.id)
    return made
  }
}
