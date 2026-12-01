import fs from 'node:fs'
import path from 'node:path'
import { CONFIG_DIR, DATA_DIR, MACHINE, ORCHESTRATOR, WEEVBOOK_DIR } from './config.ts'
import { askPermissions } from './agent-launch.ts'
import { KeptRows, offlineRow, weevbookRows } from './offline-machines.ts'
import { machinePart } from './weevbook/sync.ts'
import { LOCAL_TOKEN_HEADER, parseLocalToken } from './http.ts'
// Fédération : le weevilsd du VPS lit les weevilsd des autres machines (le PC) à travers un tunnel SSH inversé.
// Côté PC, la requête arrive de 127.0.0.1 sans en-tête de proxy ni Origin, Host 127.0.0.1:<port du tunnel>, avec le
// jeton local du PC : elle est de confiance, comme un outil local (server/http.ts isLocal). Ce jeton, le PC l'a donné à
// la machine principale en s'y inscrivant (server/install.sh, weevils-update → weevils-service add-remote), qui le
// garde dans ~/.config/weevils/remotes/<id>.token (0600).

/** Where the main machine keeps the local token of the secondary machine <id>. */
export const remoteTokenFile = (id: string, dir = CONFIG_DIR) => path.join(dir, 'remotes', `${id.replace(/[^A-Za-z0-9_.-]/g, '_')}.token`)

import type { MachineAway, Session, Snapshot } from '../shared/api.ts'
import { lang, tr } from './i18n.ts'
import M from './i18n/remotes.ts'

export class Remote {
  id: string
  url: string
  snap: Snapshot | null = null
  online = false
  private onChange: () => void
  private tokenFile: string
  /** Its rows the last time it answered (on disk), and the threads synced here still open on it (the weevbook). */
  private kept: KeptRows
  private keptRows: Session[]
  private bookRows: Session[] = []
  private bookAt = 0
  private bookBusy = false
  private gitDir: string
  /** The last time it answered, on disk (a restart here keeps « since 15:03 »), and why it does not now. */
  private seenFile: string
  private seenAt: number | null = null
  private seenSaved = 0
  private why: MachineAway['why'] = 'link'
  /** Plugged in from a line (server/join.ts): when, and why its install stopped if it did. On disk. */
  private joinFile: string
  private join: { at: number; failed?: { why: string; fix: string } } | null = null
  private timer: NodeJS.Timeout | null = null
  /** The main machine's permission choice (server/ask-follow.ts): what it wants the agents there to do (undefined: this
   *  machine is not the main one, it sends nothing), what that machine took, and when it was last sent. */
  private askChoice: () => boolean | undefined
  private askSent: boolean | undefined
  private askAt = 0
  /** The other machines registered here (Remote.ghost: the same computer under another name). */
  private peers: () => Remote[]

  constructor(id: string, url: string, onChange: () => void, o: { dataDir?: string; weevbookDir?: string; askChoice?: () => boolean | undefined; peers?: () => Remote[] } = {}) {
    this.id = id
    this.url = url.replace(/\/$/, '')
    this.onChange = onChange
    this.tokenFile = remoteTokenFile(id)
    this.askChoice = o.askChoice ?? (() => (ORCHESTRATOR ? askPermissions() : undefined))
    this.peers = o.peers ?? (() => [])
    this.kept = new KeptRows(path.join(o.dataDir ?? DATA_DIR, 'remotes', `${id.replace(/[^A-Za-z0-9_.-]/g, '_')}.rows.json`))
    this.keptRows = this.kept.load()
    this.gitDir = path.join(o.weevbookDir ?? WEEVBOOK_DIR, '.git')
    const dataDir = o.dataDir ?? DATA_DIR
    this.seenFile = path.join(dataDir, 'remotes', `${id.replace(/[^A-Za-z0-9_.-]/g, '_')}.seen`)
    this.seenAt = readSeen(this.seenFile, path.join(dataDir, 'remotes', `${id.replace(/[^A-Za-z0-9_.-]/g, '_')}.rows.json`))
    this.joinFile = path.join(dataDir, 'remotes', `${id.replace(/[^A-Za-z0-9_.-]/g, '_')}.join.json`)
    try {
      const j = JSON.parse(fs.readFileSync(this.joinFile, 'utf8')) as Remote['join']
      if (j && typeof j.at === 'number') this.join = j
    } catch {
      // never joined from a line
    }
  }

  /** Why it does not answer, and since when (server/core.ts puts it on the machine, the app says it in one line). Its
   *  line just pasted and not seen since: installing (3 hours at most), or why that install stopped. */
  away(now = Date.now()): MachineAway {
    const j = this.join
    if (j && (this.seenAt == null || this.seenAt < j.at)) {
      if (j.failed) return { why: 'failed', since: j.at, detail: j.failed.why, ...(j.failed.fix ? { fix: j.failed.fix } : {}) }
      if (now - j.at < 3 * 3600_000) return { why: 'joining', since: j.at }
    }
    return { why: this.why, since: this.seenAt }
  }

  /** A leftover, not a machine to show (the machines list, weevboss's machines line, where a session may start):
   *  - it never answered here, was never plugged in from a line, and has no token to call it with (an old entry of
   *    WEEVILS_REMOTES whose machine was registered again under another name);
   *  - or the same computer answers under another entry (the same token, or the same machine id in its last answer)
   *    that answers now, or answered more recently: a machine registered again under a new name;
   *  - or it has been silent for SILENT_MS with no conversation kept from it, and is not being plugged in.
   *  Listing those « offline » made agents believe a computer was down (2026-11-30, 2026-12-01: « pc », the PC's first
   *  registration, while it answered as its own hostname). Nothing is deleted: it comes back the moment it answers. */
  ghost(now = Date.now()): boolean {
    if (this.online) return false
    if (this.seenAt == null && this.join == null && !fs.existsSync(this.tokenFile)) return true
    const sign = this.lastSign()
    if (this.peers().some((o) => o !== this && this.sameMachine(o) && (o.online || o.lastSign() > sign))) return true
    return sign > 0 && now - sign > SILENT_MS && this.offlineRows().length === 0
  }

  /** The last time it gave a sign of life here: it answered, was plugged in from a line, or registered its token. */
  private lastSign(): number {
    return Math.max(this.seenAt ?? 0, this.join?.at ?? 0, mtime(this.tokenFile))
  }

  /** The same weevils install as `o`: the same local token (it lives in that machine's data folder, whatever name it
   *  was registered under), or the same machine id in what each answered last. */
  private sameMachine(o: Remote): boolean {
    const mine = this.key()
    if (mine && mine === o.key()) return true
    const id = this.answeredAs()
    return !!id && id === o.answeredAs()
  }

  /** The token this machine gave when it registered, as kept here (never shown). */
  private key(): string {
    try {
      return parseLocalToken(fs.readFileSync(this.tokenFile, 'utf8'))
    } catch {
      return ''
    }
  }

  /** The machine id it answered with, now or in the rows it left (never the registration name alone). */
  private answeredAs(): string | undefined {
    return this.snap?.machines[0]?.id ?? this.keptRows[0]?.machineId
  }

  /** Its key just came in (server/join.ts): shown at once, as installing. */
  joined(now = Date.now()) {
    this.join = { at: now }
    this.saveJoin()
  }

  /** Its installer stopped (join.sh told): why, and the command that fixes it. */
  failed(why: string, fix: string) {
    this.join = { at: this.join?.at ?? Date.now(), failed: { why, fix } }
    this.saveJoin()
    this.onChange()
  }

  private saveJoin() {
    try {
      fs.mkdirSync(path.dirname(this.joinFile), { recursive: true })
      fs.writeFileSync(this.joinFile, JSON.stringify(this.join))
    } catch {
      // kept in memory
    }
  }

  /** It answered: written at most once a minute while it does, so the time it stopped is known within a minute. */
  private seen(now = Date.now()) {
    this.seenAt = now
    if (now - this.seenSaved < 60_000) return
    this.seenSaved = now
    try {
      fs.mkdirSync(path.dirname(this.seenFile), { recursive: true })
      fs.writeFileSync(this.seenFile, String(now))
    } catch {
      // A full disk: kept in memory.
    }
  }

  /** The machine's id as its rows carry it (its own snapshot's, else the one its kept rows had, else the name given). */
  machineId(): string {
    return this.snap?.machines[0]?.id ?? this.keptRows[0]?.machineId ?? this.id
  }

  /** While it does not answer: its conversations, readable, marked offline (server/offline-machines.ts). */
  offlineRows(): Session[] {
    if (this.online) return []
    const rows = new Map<string, Session>()
    for (const s of this.bookRows) rows.set(s.id, s)
    for (const s of this.keptRows) rows.set(s.id, offlineRow({ ...rows.get(s.id), ...s }))
    return [...rows.values()]
  }

  /** The weevbook's threads still open on it, read again at most once a minute while it does not answer. */
  async refreshBook(now = Date.now()) {
    if (this.online || this.bookBusy || now - this.bookAt < 60_000) return
    this.bookBusy = true
    try {
      const rows = await weevbookRows(this.gitDir, machinePart(this.machineId()), now)
      this.bookAt = now
      if (JSON.stringify(rows) !== JSON.stringify(this.bookRows)) {
        this.bookRows = rows
        this.onChange()
      }
    } finally {
      this.bookBusy = false
    }
  }

  /** The remote's local token, read on each call (a re-registration replaces the file without a restart). */
  headers(): Record<string, string> {
    try {
      const t = parseLocalToken(fs.readFileSync(this.tokenFile, 'utf8'))
      return t ? { [LOCAL_TOKEN_HEADER]: t } : {}
    } catch {
      return {}
    }
  }

  start() {
    this.look()
    this.timer = setInterval(() => this.look(), 2000)
    void this.followEvents()
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.events?.abort()
    this.events = null
  }

  private looking = false
  private lookAgain = false
  /** One look now, one at a time: asked during a look, one more right after it (never two answers crossing). */
  look() {
    if (this.looking) {
      this.lookAgain = true
      return
    }
    this.looking = true
    // The weevbook's rows of a machine that does not answer are read aside (git): never holding up the next look.
    void this.answer().then((up) => { if (!up) void this.refreshBook().catch(() => undefined) }).finally(() => {
      this.looking = false
      if (this.lookAgain && this.timer) {
        this.lookAgain = false
        this.look()
      }
    })
  }

  private events: AbortController | null = null
  /** That machine's own live stream (its /api/events, the one the app follows): each new version it announces is looked
   *  at at once. The 2-second look alone missed a short turn there (2026-11-30: a PC session answered in 2 s, the app
   *  never showed it working). Silent longer than its 25-second heartbeat: dropped and opened again; the 2-second look
   *  carries on meanwhile, and alone against an older weevils without the stream. */
  private async followEvents() {
    while (this.timer) {
      const ac = new AbortController()
      this.events = ac
      let quiet: NodeJS.Timeout | undefined
      const hush = () => {
        clearTimeout(quiet)
        quiet = setTimeout(() => ac.abort(), 60_000)
      }
      try {
        hush()
        const res = await fetch(`${this.url}/api/events`, { headers: this.headers(), signal: ac.signal })
        if (!res.ok || !res.body || !(res.headers.get('content-type') ?? '').includes('text/event-stream')) throw new Error(String(res.status))
        const reader = res.body.getReader()
        const dec = new TextDecoder()
        let buf = ''
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          hush()
          buf += dec.decode(value, { stream: true })
          let at: number
          let moved = false
          while ((at = buf.indexOf('\n\n')) >= 0) {
            if (/^event: version$/m.test(buf.slice(0, at))) moved = true
            buf = buf.slice(at + 2)
          }
          if (moved) this.look()
        }
      } catch {
        // offline, restarting, an older weevils: the 2-second look says which
      } finally {
        clearTimeout(quiet)
      }
      if (this.events !== ac || !this.timer) return
      await new Promise((r) => setTimeout(r, 5000))
    }
  }

  /** One look at the machine: its snapshot when it answers; offline (with its kept rows, and the threads synced here
   *  that are open there) when it does not. */
  async poll() {
    if (!(await this.answer())) await this.refreshBook().catch(() => undefined)
  }

  /** Its snapshot, taken in; false when it does not answer. */
  private async answer(): Promise<boolean> {
    try {
      const res = await fetch(`${this.url}/api/snapshot`, { headers: this.headers(), signal: AbortSignal.timeout(2500) })
      if (!res.ok) throw Object.assign(new Error(String(res.status)), { status: res.status })
      // Not weevils' JSON: another program answers on its port here (a preview server, say), not that machine.
      let s = (await res.json().catch(() => {
        throw Object.assign(new Error('not weevils'), { status: 404 }) // i18n-ignore: internal, classified by awayWhy
      })) as Snapshot
      const owner = s.machines?.[0]
      // A reverse tunnel can accidentally lead back to us. Never ingest our own aggregate.
      if (!owner || owner.id === MACHINE.id) {
        this.snap = null
        throw new Error('remote is this machine') // i18n-ignore: internal guard, caught locally and never displayed
      }
      // A peer may federate other machines too: only ingest the peer's own records, once.
      const sessions = [...new Map(s.sessions.filter((x) => x.machineId === owner.id).map((x) => [x.id, x])).values()]
      const ids = new Set(sessions.map((x) => x.id))
      s = { ...s, machines: [owner], sessions,
        h24: [...new Map(s.h24.map((x) => [x.id, x])).values()],
        ...(s.relay ? { relay: { ...s.relay, plans: s.relay.plans.filter((p) => ids.has(p.sessionId)) } } : {}),
      }
      const changed = !this.online || s.version !== this.snap?.version
      this.snap = s
      if (!this.online) this.seenSaved = 0
      this.seen()
      this.online = true
      void this.followAsk()
      if (changed) {
        this.keptRows = sessions
        this.kept.save(sessions)
        this.bookAt = 0
        this.onChange()
      }
      return true
    } catch (e) {
      const why = awayWhy(e)
      if (this.online || why !== this.why) {
        // The minute it stopped answering, kept: « since » is when it was last seen, not when this was written.
        if (this.online && this.seenAt) {
          this.seenSaved = 0
          this.seen(this.seenAt)
        }
        this.online = false
        this.askSent = undefined // back after a restart or an update: told again
        this.why = why
        this.onChange()
      }
      return false
    }
  }

  /** The main machine's permission choice, to that machine: when it changes or the machine comes back (a minute apart
   *  at most while it does not take it: an older weevils there, until its update), and every 10 minutes anyway. atOnce:
   *  at once, the person just switched it in the app. */
  async followAsk(now = Date.now(), atOnce = false) {
    const want = this.askChoice()
    if (want === undefined || !this.online) return
    if (!(atOnce && this.askSent !== want) && (this.askSent === want ? now - this.askAt < 10 * 60_000 : now - this.askAt < 60_000)) return
    this.askAt = now
    try {
      await this.call('POST', '/api/machine/ask', { ask: want })
      this.askSent = want
    } catch {
      this.askSent = undefined
    }
  }

  has(sessionId: string) {
    return !!this.online && !!this.snap?.sessions.some((s) => s.id === sessionId)
  }

  /** One call to that machine; timeout: longer for what waits on a person or an install there (Claude's sign-in). */
  async call<T>(method: string, path: string, body?: unknown, timeout = 15_000): Promise<T> {
    if (!this.online) throw new Error(tr(M).offline(this.id))
    const res = await fetch(`${this.url}${path}`, {
      method,
      headers: { ...this.headers(), 'X-Weevils-Locale': lang(), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeout),
    })
    const data = (await res.json().catch(() => ({}))) as T & { error?: string }
    if (!res.ok) throw Object.assign(new Error(data.error ?? tr(M).failed(this.id, res.status)), { status: res.status })
    return data
  }
}

/** The last time a machine answered: its own file, else when its kept rows were last written (a machine that stopped
 *  before this file existed), else null. */
/** A machine registered here that has not answered for this long, and left no conversation, is no longer listed. */
export const SILENT_MS = 14 * 86_400_000

const mtime = (file: string) => {
  try {
    return Math.round(fs.statSync(file).mtimeMs)
  } catch {
    return 0
  }
}

function readSeen(file: string, rows: string): number | null {
  try {
    const n = Number(fs.readFileSync(file, 'utf8').trim())
    if (Number.isFinite(n) && n > 0) return n
  } catch {
    // none yet
  }
  try {
    return Math.round(fs.statSync(rows).mtimeMs)
  } catch {
    return null
  }
}

/** What a failed look at a machine says about it. Through the reverse SSH tunnel:
 *  - nothing listens on its port here (refused), or the call hangs (a tunnel whose far end is asleep): no link;
 *  - the tunnel takes the call then closes it, or answers an error: weevils on that machine does not answer;
 *  - 404 or not JSON: another program holds its port here;
 *  - 401 / 403: it answers, but no longer trusts this machine's token. */
export function awayWhy(e: unknown): MachineAway['why'] {
  const err = e as { status?: number; name?: string; code?: string; cause?: { code?: string; name?: string } }
  if (err?.status === 401 || err?.status === 403) return 'key'
  // weevilsd always has /api/snapshot: a 404 (or no JSON) comes from another program on that port here.
  if (err?.status === 404) return 'port'
  if (typeof err?.status === 'number') return 'stopped'
  const code = err?.cause?.code ?? err?.code ?? ''
  if (code === 'ECONNRESET' || code === 'UND_ERR_SOCKET' || code === 'EPIPE') return 'stopped'
  return 'link'
}

/** WEEVILS_REMOTES="pc=http://127.0.0.1:4192,autre=http://…" */
export function parseRemotes(spec: string | undefined): [string, string][] {
  return (spec ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const i = x.indexOf('=')
      return [x.slice(0, i), x.slice(i + 1)] as [string, string]
    })
    .filter(([id, url]) => id && url)
}
