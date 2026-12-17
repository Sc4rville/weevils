import fs from 'node:fs'
import type { IncomingMessage } from 'node:http'
import { trustedFrom, trustedSource } from './http.ts'
import type { Weevils } from './core.ts'
import { withLang } from './i18n.ts'
import { Outbox, type OutboxTask } from './outbox.ts'

type Start = Omit<Parameters<Weevils['create']>[0], 'cwd'>

/** The validated session route: a new session starts at once, on the least busy machine (core.ts create), and is
 *  linked to the request it serves (--ask rN). Nothing is held back: the person's own limits (« 4 sessions at once »)
 *  are rules weevboss follows (kept with weevils mem add rule), not a gate here. */
export class SessionStarts {
  private w: Pick<Weevils, 'create' | 'ledger'>
  private dir: string
  constructor(w: Pick<Weevils, 'create' | 'ledger'>, dir: string) {
    this.w = w
    this.dir = dir
  }

  /** Starts an older weevils held back (kept in this folder): each starts now, once. */
  start() {
    if (!fs.existsSync(this.dir)) return
    const box = new Outbox(this.dir, task => withLang(task.locale, () => this.replay(task)))
    for (const { messageId } of box.heldStarts()) box.startNow(messageId)
  }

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
      // A model and effort named (always honoured), the request it serves, the agent that asked for it (only a local
      // caller can say who its parent is).
      ...(typeof body.model === 'string' && /^[a-z0-9.-]{2,40}$/i.test(body.model) ? { model: body.model.toLowerCase() } : {}),
      ...(typeof body.effort === 'string' && /^[a-z]{2,10}$/.test(body.effort) ? { effort: body.effort } : {}),
      ...(typeof body.ask === 'string' && /^r\d{1,7}$/.test(body.ask) ? { ask: body.ask } : {}),
      ...(from && typeof body.parentSession === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(body.parentSession) ? { parentSession: body.parentSession } : {}),
    })
  }

  async create(input: Start) {
    const made = await this.w.create(input)
    const a = input.ask ? this.w.ledger?.ask(input.ask) : undefined
    if (a) this.w.ledger?.link(a.id, made.id)
    return made
  }

  private async replay({ body }: OutboxTask) {
    const input = body.input as Start
    const a = input.ask ? this.w.ledger?.ask(input.ask) : undefined
    if (body.ask && (!a || a.status === 'done' || a.status === 'dropped' || a.dispatches.length !== body.dispatches)) return { ok: false }
    return this.create(input)
  }
}
