// Proposal pages (shared/proposal.ts, docs/LINKS.md « Proposals »): the server's side. A page of the registry
// (server/pages.ts, kind « proposal ») whose data is one file, proposal.json, in its folder of weevils' data. The app
// draws it itself (src/ui/proposal.tsx); its address opens the app on it.
//
//   publish   `weevils page proposal <file.json|->`: the JSON checked (readProposal), the page saved under its title
//             (same title, same address: a republish keeps what was already chosen), pinned in the pages band, one
//             For you card and one line in weevboss's thread (core.ts blockingNow) pointing to it.
//   send      « Build the N I ticked », the person's tap only: one request per ticked item in weevboss's ledger, then
//             the choice goes back where it was asked: into the session that published the page, as their own
//             message, each request linked to it; that session gone (or an automation's run that ended), to weevboss,
//             with the requests already recorded. Not delivered: nothing recorded, the boxes stay ticked.
//   states    read, never written by hand: a ticked item is « chosen » until its request is handed to a session,
//             « building » while it is with one, « done » when the ledger closed it (verified when a landed commit
//             shows it), « declined » when it was left unticked at a send or its request dropped (shared/proposal.ts).
//   never a gate  (17 Dec 2026, « faut pas que ce soit bloquant ») every option set has a recommended one (marked by
//             the file, else the first); the session that published goes ahead with it at once, unless it spends
//             money, publishes outside or deletes for good. A tap later steers or adds; nothing waits on the page.
//   explain   a side talk on that item (server/side-talks.ts, `page`): a fork of the session that wrote the page when it
//             still runs, otherwise weevboss beside its thread. Its answer and the follow-ups show on the page only.
import fs from 'node:fs'
import path from 'node:path'
import type { Session } from '../shared/api.ts'
import type { Ask } from '../shared/ledger.ts'
import type { Ledger } from './boss-ledger.ts'
import { pagePath } from '../shared/pages.ts'
import { itemState, PROPOSAL_STATES, plainLine, ProposalInvalid, readProposal, stateCounts, type ItemMarks, type ProposalItemInput, type ProposalView } from '../shared/proposal.ts'
import { tr } from './i18n.ts'
import M from './i18n/proposals.ts'
import { PageRefused, type Pages } from './pages.ts'

export const PROPOSAL_FILE = 'proposal.json'

interface StoredItem extends ProposalItemInput, ItemMarks {
  id: string
  /** Its explanation: a side talk's id; when the person's own follow-up opened it, those words (the first message
   *  also carries the page around them, never shown). */
  talk?: string
  talkWords?: string
}

interface Stored {
  v: 1
  title: string
  why: string
  items: StoredItem[]
  /** Who published it: the session (when one did), and a name to show. */
  source: { session?: string; label: string }
  /** The ledger request this page answers. */
  ask?: string
  sent?: { at: number; count: number; to: 'session' | 'boss' }
  createdAt: number
  updatedAt: number
}

export interface ProposalsDeps {
  pages: Pages
  /** Every session the app knows, on every machine. */
  sessions(): Session[]
  /** A session's current id (a resumed one can come back under another). */
  resolve(id: string): string
  /** weevboss's ledger (the main machine only). */
  ledger(): { requestStates?: Ledger['requestStates']; add(text: string, o: { quote?: string; src?: string; from?: string; kind?: 'task' }): Ask; link(id: string, session: string, expect?: string): Ask; ask(id: string): Ask | undefined; setStatus(id: string, status: 'dropped', by: 'auto', note?: string): Ask } | null
  /** Into a session, as the person's own message. */
  toSession(id: string, text: string): Promise<unknown>
  /** To weevboss, as the person's message; `brief` is read by weevboss only; the requests are already in the ledger. */
  toBoss(text: string, brief: string): Promise<unknown>
  /** A side talk for an item: beside the session when it can be forked, else beside weevboss (session undefined). */
  talk(o: { session?: string; quote: string; where: string; page: string }): Promise<string>
  /** A message in a talk; false: that talk is gone. */
  say(talk: string, text: string): Promise<boolean>
  /** That talk is still open (a closed one is opened again). */
  alive(talk: string): boolean
  /** The page was published: its For you card (same slug, same card). */
  announce?(p: ProposalView): void
  /** A published page joins the pages band. */
  pin?(slug: string): void
  changed(): void
  now?(): number
}

/** A session that can take a message now (on this machine or another), from its id or the start of it. */
const live = (s: Session | undefined): s is Session => !!s && s.controllable && !s.archived && !s.offline

export class Proposals {
  private d: ProposalsDeps
  constructor(d: ProposalsDeps) {
    this.d = d
  }

  private now() {
    return this.d.now?.() ?? Date.now()
  }

  private file(slug: string): string | undefined {
    const p = this.d.pages.get(slug)
    return p && p.kind === 'proposal' ? path.join(p.root, PROPOSAL_FILE) : undefined
  }

  private read(slug: string): Stored | undefined {
    const f = this.file(slug)
    if (!f) return undefined
    try {
      const s = JSON.parse(fs.readFileSync(f, 'utf8')) as Stored
      return s && Array.isArray(s.items) ? s : undefined
    } catch {
      return undefined
    }
  }

  private write(slug: string, s: Stored) {
    const f = this.file(slug)
    if (!f) throw new PageRefused(tr(M).notFound)
    s.updatedAt = this.now()
    const tmp = `${f}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(s, null, 1))
    fs.renameSync(tmp, f)
    this.d.changed()
  }

  /** A session named by its id or the start of it (8 characters at least), on any machine. */
  private session(id: string | undefined): Session | undefined {
    if (!id) return undefined
    const real = this.d.resolve(id)
    const all = this.d.sessions()
    const exact = all.find((s) => s.id === real || s.id === id)
    if (exact) return exact
    const hits = id.length >= 8 ? all.filter((s) => s.id.startsWith(id)) : []
    return hits.length === 1 ? hits[0] : undefined
  }

  /**
   * `weevils page proposal <file.json>`: published (or republished under the same title: what was chosen stays, the
   * wording is the new one). `caller`: the session that ran the command; `from`: its signed author.
   */
  publish(raw: unknown, o: { caller?: string; from?: string } = {}): ProposalView {
    const t = tr(M)
    let input
    try {
      input = readProposal(raw)
    } catch (e) {
      throw new PageRefused(t.invalid(e instanceof ProposalInvalid ? e.field : 'json'))
    }
    // The session the choice goes back to: named in the file (it must be one), else the one publishing.
    const named = input.session ? this.session(input.session) : undefined
    if (input.session && !named) throw new PageRefused(t.noSession(input.session))
    const src = named ?? this.session(o.caller)
    const label = plainLine(src?.title, 80) || plainLine(o.from, 60) || 'weevboss'
    const now = this.now()
    const page = this.d.pages.publishData({
      kind: 'proposal',
      title: input.title,
      from: o.from,
      file: PROPOSAL_FILE,
      write: (root) => {
        const f = path.join(root, PROPOSAL_FILE)
        let old: Stored | undefined
        try {
          old = JSON.parse(fs.readFileSync(f, 'utf8')) as Stored
        } catch { /* a new page */ }
        const before = new Map((old?.items ?? []).map((i) => [i.id, i]))
        const items: StoredItem[] = input.items.map((i) => {
          const was = before.get(i.id!)
          return { ...i, id: i.id!, ...(was?.chosen ? { chosen: was.chosen } : {}), ...(was?.declined ? { declined: was.declined } : {}), ...(was?.talk ? { talk: was.talk } : {}) }
        })
        // A chosen item the new wording left out is still work under way: it stays, at the end.
        for (const was of old?.items ?? []) if (was.chosen && !items.some((i) => i.id === was.id)) items.push(was)
        const s: Stored = {
          v: 1,
          title: input.title,
          why: input.why,
          items,
          source: src ? { session: src.id, label } : old?.source && !o.caller ? old.source : { label },
          ...(input.ask ? { ask: input.ask } : old?.ask ? { ask: old.ask } : {}),
          ...(old?.sent ? { sent: old.sent } : {}),
          createdAt: old?.createdAt ?? now,
          updatedAt: now,
        }
        fs.writeFileSync(f, JSON.stringify(s, null, 1))
      },
    })
    this.d.pin?.(page.slug)
    const view = this.view(page.slug)!
    this.d.announce?.(view)
    this.d.changed()
    return view
  }

  /** The page as the app and the CLI read it: each item with where it really stands now. */
  view(slug: string): ProposalView | undefined {
    const s = this.read(slug)
    const p = this.d.pages.get(slug)
    if (!s || !p) return undefined
    const ledger = this.d.ledger()
    const all = this.d.sessions()
    const scoped = ledger?.requestStates?.(all, this.d.resolve)
    const sessions = new Map(all.map((x) => [x.id, x]))
    const facts = (id: string) => {
      const x = sessions.get(this.d.resolve(id)) ?? sessions.get(id)
      return x ? { id: x.id, title: x.title, status: x.status, openQuestions: x.openQuestions } : undefined
    }
    const src = s.source.session ? this.session(s.source.session) : undefined
    const items = s.items.map((i, n) => {
      const ask = i.chosen?.ask ? ledger?.ask(i.chosen.ask) : undefined
      const st = itemState(i, ask, facts, scoped)
      // building: the session doing it, by name, before what came back from it.
      const doer = st.session ? facts(st.session) : undefined
      const note = st.state === 'building' && doer && !st.note ? plainLine(doer.title, 80) : st.note
      return {
        id: i.id, title: i.title, what: i.what, ...(i.cost ? { cost: i.cost } : {}), ...(i.details ? { details: i.details } : {}),
        // An older page, written before: its first option is the one the work goes ahead with.
        ...(i.recommended || (n === 0 && !s.items.some((x) => x.recommended)) ? { recommended: true } : {}),
        ...st, ...(note ? { note } : {}),
        ...(i.chosen?.ask ? { ask: i.chosen.ask } : {}),
        ...(i.talk ? { talk: i.talk } : {}),
        ...(i.talk && i.talkWords ? { talkWords: i.talkWords } : {}),
      }
    })
    return {
      slug, path: pagePath('proposal', slug), title: s.title, why: s.why, items,
      from: { label: s.source.label, ...(src ? { session: src.id } : {}), live: live(src) },
      ...(s.sent ? { sent: s.sent } : {}),
      createdAt: s.createdAt, updatedAt: s.updatedAt,
    }
  }

  /**
   * Where a proposal page stands, for the pages band (server/page-band.ts), read with the sessions the snapshot being
   * built lists (never the snapshot itself: the band is part of it). waiting: options nobody answered yet (the page
   * was never sent); building: options actively in progress; at: its last move (published, sent, an option moved).
   */
  status(meta: { slug: string; root: string; kind: string }, sessions: readonly Session[]): { waiting: number; building: number; at: number } | undefined {
    if (meta.kind !== 'proposal') return undefined
    let s: Stored
    try {
      s = JSON.parse(fs.readFileSync(path.join(meta.root, PROPOSAL_FILE), 'utf8')) as Stored
      if (!s || !Array.isArray(s.items)) return undefined
    } catch {
      return undefined
    }
    const ledger = this.d.ledger()
    const byId = new Map(sessions.map((x) => [x.id, x]))
    const facts = (id: string) => {
      const x = byId.get(this.d.resolve(id)) ?? byId.get(id)
      return x ? { id: x.id, title: x.title, status: x.status, openQuestions: x.openQuestions } : undefined
    }
    const scoped = s.items.some(i => i.chosen?.ask) ? ledger?.requestStates?.(sessions, this.d.resolve) : undefined
    const states = s.items.map((i) => itemState(i, i.chosen?.ask ? ledger?.ask(i.chosen.ask) : undefined, facts, scoped))
    const at = Math.max(s.updatedAt ?? 0, s.sent?.at ?? 0, ...states.map((x) => x.at ?? 0))
    const waiting = !s.sent && states.every((x) => x.state === 'proposed') ? states.length : 0
    return { waiting, building: states.filter((x) => x.live).length, at }
  }

  /** The proposal pages of this weevils, newest first (weevboss's view, the CLI's list). */
  list(): ProposalView[] {
    return this.d.pages.list().filter((p) => p.kind === 'proposal').map((p) => this.view(p.slug)).filter((v): v is ProposalView => !!v)
  }

  /** Pages nobody answered yet: one line each in weevboss's thread until a choice is sent (core.ts blockingNow). */
  unanswered(): ProposalView[] {
    return this.list().filter((v) => !v.sent && v.items.every((i) => i.state === 'proposed'))
  }

  private sending = new Set<string>()

  /**
   * « Build the N I ticked »: the person's tap, from the app. Ticked items that are not already under way are
   * chosen (one ledger request each), the ones still only proposed are set aside (not now: they stay tickable), and
   * the choice goes back to the page's session, or to weevboss when that session is gone.
   */
  async send(slug: string, picked: unknown): Promise<ProposalView> {
    const t = tr(M)
    const s = this.read(slug)
    if (!s) throw new PageRefused(t.notFound)
    if (this.sending.has(slug)) throw new PageRefused(t.nothing)
    const view = this.view(slug)!
    const ids = [...new Set((Array.isArray(picked) ? picked : []).filter((x): x is string => typeof x === 'string'))]
    if (ids.some((id) => !s.items.some((i) => i.id === id))) throw new PageRefused(t.noItem)
    // Already chosen and still on its way (or done): nothing to send again.
    const open = (id: string) => ['proposed', 'declined'].includes(view.items.find((i) => i.id === id)?.state ?? '')
    const chosen = s.items.filter((i) => ids.includes(i.id) && open(i.id))
    if (!chosen.length) throw new PageRefused(t.nothing)
    const notNow = s.items.filter((i) => !ids.includes(i.id) && view.items.find((v) => v.id === i.id)?.state === 'proposed')
    this.sending.add(slug)
    const ledger = this.d.ledger()
    const asks = new Map<string, string>()
    try {
      for (const i of chosen) {
        const a = ledger?.add(`${i.title}: ${i.what}`, { quote: i.title, src: `page:${slug}`, from: 'user', kind: 'task' })
        if (a) asks.set(i.id, a.id)
      }
      const src = s.source.session ? this.session(s.source.session) : undefined
      const to = live(src) ? 'session' : 'boss'
      const items = chosen.map((i) => ({ id: i.id, title: i.title, ...(asks.get(i.id) ? { ask: asks.get(i.id) } : {}) }))
      try {
        if (to === 'session') await this.d.toSession(src!.id, t.toSession({ title: s.title, path: view.path, picked: items, notNow: notNow.map((i) => i.title) }))
        else await this.d.toBoss(t.toBoss({ title: s.title, path: view.path, picked: items }), t.bossBrief({ from: s.source.label, session: s.source.session?.slice(0, 8), asks: [...asks.values()], slug }))
      } catch (e) {
        // Not delivered: its requests are not work to do.
        for (const id of asks.values()) try { ledger?.setStatus(id, 'dropped', 'auto', 'not delivered') } catch { /* gone */ } // i18n-ignore: the ledger's note, never shown as is
        throw e
      }
      if (to === 'session') for (const id of asks.values()) try { ledger?.link(id, src!.id) } catch { /* the ledger moved on */ }
      const now = this.now()
      const fresh = this.read(slug) ?? s
      for (const i of fresh.items) {
        if (chosen.some((c) => c.id === i.id)) {
          i.chosen = { at: now, ...(asks.get(i.id) ? { ask: asks.get(i.id) } : {}) }
          delete i.declined
        }
        else if (notNow.some((n) => n.id === i.id)) i.declined = { at: now }
      }
      fresh.sent = { at: now, count: chosen.length, to }
      this.write(slug, fresh)
    } finally {
      this.sending.delete(slug)
    }
    return this.view(slug)!
  }

  /**
   * « Explain » on an item, or a follow-up typed under it: its side talk (made the first time, again if it was closed),
   * then the words. No words: the standard question, with the page around it.
   */
  async explain(slug: string, item: unknown, text: unknown): Promise<{ talk: string }> {
    const key = `${slug}/${String(item)}`
    // One talk per item: a follow-up typed while the first one is being opened waits for it.
    const before = this.explaining.get(key)
    const run = (before ?? Promise.resolve()).catch(() => undefined).then(() => this.explainOne(slug, item, text))
    this.explaining.set(key, run)
    try {
      return await run
    } finally {
      if (this.explaining.get(key) === run) this.explaining.delete(key)
    }
  }

  private explaining = new Map<string, Promise<{ talk: string }>>()

  private async explainOne(slug: string, item: unknown, text: unknown): Promise<{ talk: string }> {
    const t = tr(M)
    const s = this.read(slug)
    if (!s) throw new PageRefused(t.notFound)
    const i = s.items.find((x) => x.id === item)
    if (!i) throw new PageRefused(t.noItem)
    const words = typeof text === 'string' ? text.trim().slice(0, 8000) : ''
    if (i.talk && words && (await this.d.say(i.talk, words))) return { talk: i.talk }
    if (i.talk && !words && this.d.alive(i.talk)) return { talk: i.talk }
    const src = s.source.session ? this.session(s.source.session) : undefined
    const others = s.items.filter((x) => x.id !== i.id).map((x) => x.title)
    // The page around it rides in the first message (never shown on the page: the person's own words are, talkWords).
    const question = t.explain({ title: s.title, why: s.why, item: i.title, what: i.what, cost: i.cost, details: i.details, others })
    const o = { quote: `${i.title}: ${i.what}`, where: t.where(s.title), page: `${slug}/${i.id}` }
    let talk: string
    try {
      // The session that wrote the page knows it best: a fork of it answers, when it can be forked.
      talk = await this.d.talk({ ...o, ...(src && (src.tool === 'claude' || src.tool === 'codex') && !src.offline ? { session: src.id } : {}) })
    } catch {
      talk = await this.d.talk(o)
    }
    await this.d.say(talk, words ? `${question}\n\n${t.followUp}\n${words}` : question)
    const fresh = this.read(slug) ?? s
    const it = fresh.items.find((x) => x.id === i.id)
    if (it) {
      it.talk = talk
      if (words) it.talkWords = words.slice(0, 2000)
      else delete it.talkWords
      this.write(slug, fresh)
    }
    return { talk }
  }
}

/** One line per page for weevboss's view and the CLI: where its items stand. */
export function proposalLine(v: ProposalView): string {
  const c = stateCounts(v.items)
  const parts = PROPOSAL_STATES.filter((k) => c[k]).map((k) => `${c[k]} ${k}`)
  return `« ${v.title} » ${v.path} · ${parts.join(', ')}${v.sent ? '' : ' · not answered yet'}` // i18n-ignore: read by weevboss and agents
}

