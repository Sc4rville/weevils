// Who speaks through the connector, and what it can set going (docs/spec/05-connector.md, « Agents through the
// connector »).
//
// Every chat app that holds a token is an author of weevils, like an agent key's: its messages reach weevboss's thread
// and the sessions it starts signed `[from:<id>]` by weevils itself. The id comes from the token's app and, when the
// agent gives one, its own name (`agent_name`, e.g. « Atlas »): `chatgpt-atlas`, shown « Atlas (ChatGPT) ». The
// app part comes from the token, never from the call, and the shown name always carries it: no call can speak as
// weevboss, as the person, or as another app; a `[from:…]` inside a message stays quoted text (authors.ts signAs).
// The name a grant gave last is kept for its later calls, and every name seen is kept in a small file so that its
// messages keep their name and colour after a restart.

import fs from 'node:fs'
import path from 'node:path'
import type { AuthorConfig } from '../authors.ts'
import type { App } from '../weevbook/journal.ts'

/** The app as an author's name shows it (« Claude.ai », not Claude Code's « Claude »). */
export const AUTHOR_APP: Record<App, string> = { chatgpt: 'ChatGPT', 'claude-ai': 'Claude.ai' }
const ID_RE = /^[a-z0-9_-]{1,32}$/
export const NAME_MAX = 40

/** A declared name, cleaned: letters, digits, spaces and a little punctuation, at most 40 characters; '' when nothing is left. */
export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return raw.normalize('NFC').replace(/[^\p{L}\p{N} .'_-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim()
}


/** The author of a call: its id (always `<app>` or `<app>-<name>`) and the name weevils shows. */
/** 17 Dec 2026: the person reads only the app's name (« ChatGPT »), whatever name the assistant gives itself: its
 *  messages are signed `<app>`. Ids `<app>-<name>` of before stay in the transcripts, shown under the app's name too. */
export function agentIdentity(app: App, _declared?: string): { id: string; name: string } {
  return { id: app, name: AUTHOR_APP[app] }
}
/** The name shown for an author id a connected app signed with (`chatgpt`, or `chatgpt-ada` of before): the app's. */
export function appLabel(id: string): string | undefined {
  const app = (Object.keys(AUTHOR_APP) as App[]).find((a) => id === a || id.startsWith(`${a}-`))
  return app ? AUTHOR_APP[app] : undefined
}

interface Saved {
  /** grant id → the name it gave last */
  grants: Record<string, string>
  /** author id → shown name */
  authors: Record<string, string>
  /** grant id → the earlier tool list it showed it kept (tools.ts: its reads name only tools it has) */
  stale?: Record<string, 'nov' | 'dec'>
}

/** The names seen, kept in DATA_DIR/connector-agents.json (0600, written whole and renamed). */
export class AgentNames {
  private file: string | null
  private s: Saved = { grants: {}, authors: {} }
  private changed: () => void

  constructor(file: string | null, changed: () => void = () => {}) {
    this.file = file
    this.changed = changed
    if (file) {
      try {
        const v = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<Saved>
        this.s = { grants: { ...(v.grants ?? {}) }, authors: { ...(v.authors ?? {}) }, ...(v.stale ? { stale: { ...v.stale } } : {}) }
      } catch {
        /* none yet */
      }
    }
  }

  /** The author of a call from `grant` (undefined: a call without a grant, as in tests) with this declared name. A
   *  call's own name wins and is kept for the grant; else the name the grant gave last; else the one the person gave
   *  the assistant on the consent page (`given`, kept for the grant the first time). */
  resolve(app: App, grant: string | undefined, declared: unknown, given?: string): { id: string; name: string } {
    let name = cleanName(declared)
    if (grant) {
      if (!name && !this.s.grants[grant]) name = cleanName(given)
      if (name) {
        if (this.s.grants[grant] !== name) {
          this.s.grants[grant] = name
          this.save()
        }
      } else name = this.s.grants[grant] ?? ''
    }
    const who = agentIdentity(app, name)
    if (this.s.authors[who.id] !== who.name) {
      this.s.authors[who.id] = who.name
      this.save()
      this.changed()
    }
    return who
  }

  /** The earlier tool list a grant showed it kept, kept across restarts: after one, its first reads must not name a
   *  tool it does not have (16 Dec: 47 reads before any send). */
  staleOf(grant: string): 'nov' | 'dec' | undefined {
    return this.s.stale?.[grant]
  }
  setStale(grant: string, list: 'nov' | 'dec' | null) {
    if ((this.s.stale?.[grant] ?? null) === list) return
    const stale = { ...(this.s.stale ?? {}) }
    if (list) stale[grant] = list
    else delete stale[grant]
    this.s.stale = stale
    this.save()
  }

  /** Every author seen, for weevils' list of authors (authors.ts setExtraAuthors). */
  authors(): AuthorConfig[] {
    return Object.entries(this.s.authors).filter(([id]) => ID_RE.test(id)).map(([id, name]) => ({ id, name: appLabel(id) ?? name, color: '', emails: [], via: 'key' as const }))
  }

  private save() {
    if (!this.file) return
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      const tmp = `${this.file}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(this.s, null, 1), { mode: 0o600 })
      fs.renameSync(tmp, this.file)
    } catch {
      /* the names stay in memory */
    }
  }
}

// ---------------------------------------------------------------- what an agent sets going, and where it stands

/** What weevils does for the connector (server/index.ts gives the real one, on the machine that runs weevboss). */
export interface ConnectorHost {
  /** Into weevboss's thread, already signed (Weevils.sendMain, origin 'server'): the request ledger takes it.
   *  'setup': weevboss is not signed in (or offline); the message waits for it (Setup.offline). Throws OutboxDeferred
   *  when weevboss cannot take it this second, anything else when it failed. */
  toBoss(signed: string): Promise<void | 'setup'>
  /** weevboss's written reply to what was sent at `since` (Weevils.waitMainReply), or null after `ms`. */
  bossReply(since: number, ms: number): Promise<string | null>
  /** weevboss is working now. */
  bossBusy(): boolean
  projects(): { id: string; name: string }[]
  sessions(): HostSession[]
  /** A new session, its brief already signed (Weevils.create). */
  start(o: { projectId: string; tool?: 'claude' | 'codex'; text: string; from: string }): Promise<{ id: string; machine?: string }>
  /** Into a session, signed by `from` (Weevils.send). */
  send(id: string, text: string, from: string): Promise<void>
  /** A session's last written reply. */
  lastReply(id: string): Promise<string | null>
  /** One plain line from weevils in weevboss's thread (Setup.say): a connected agent's delivery failed. weevboss is
   *  not woken for it. */
  notice?(text: string): void
}
export interface HostSession {
  id: string
  title: string
  projectId: string
  status: 'working' | 'needs_user' | 'idle' | 'done' | 'interrupted'
  lastActivityAt: number
  attention?: string
  archived?: boolean
  repo?: string | null
  /** Its machine does not answer now. */
  offline?: boolean
  /** weevils can write into it (false: refused by Weevils.send). */
  controllable?: boolean
  /** weevboss's own session. */
  boss?: boolean
}

/** One thing an agent set going: a message to weevboss, a session it started, a message into a session. */
export interface Action {
  id: string
  author: string
  kind: 'boss' | 'start' | 'session'
  at: number
  session?: string
  /** weevboss's reply, once written. */
  reply?: string
  /** weevboss did not answer within the wait. */
  timeout?: true
  /** The grant (else the app) that sent it: check_request without a name lists its own. */
  grant?: string
  /** Of the words and where they went: the same again within 10 minutes delivers nothing. */
  hash?: string
  /** Waiting in the connector's outbox (the target could not take it at once): its message id there. */
  outbox?: string
  /** weevboss was not signed in: the message waits for the sign-in. */
  setup?: true
  /** The session's title, as the send named it. */
  title?: string
  /** The delivery broke off after it may have reached its target (a timeout, a lost connection): weevils cannot tell
   *  whether it arrived, so the same words are not sent again. */
  unsure?: true
}

/** Hits per author in a fixed window (an agent key's limits: 10 a minute, 100 an hour; server/agent-api.ts). */
export class Window {
  private hits = new Map<string, { start: number; n: number }>()
  private limit: number
  private ms: number
  constructor(limit: number, ms: number) {
    this.limit = limit
    this.ms = ms
  }
  /** true when allowed. */
  take(key: string, t: number): boolean {
    let w = this.hits.get(key)
    if (!w || t - w.start >= this.ms) {
      w = { start: t, n: 0 }
      this.hits.set(key, w)
    }
    if (w.n >= this.limit) return false
    w.n++
    return true
  }
}
