// What each session did with git, kept by the server from what it saw, never by a model: its commits, its last push
// (and why it failed), and where its newest work stands (on the branch that ships, live in this install or not).
// weevboss reads it in every turn's block (server/boss-work.ts), one short line per session.
//
// Why (17 Dec 2026, r1424): a fix sat on another machine for 15 hours because that machine could not push to GitHub,
// work landed on next and waited for a restart, and weevboss had to `weevils read` session after session to learn any of
// it. Two sources, both observed:
//   1. the session's own commands and what they printed (its thread, read here for every machine, an older one
//      included): a `git commit` and the ids it printed, a `git push`, where it went, or the error that stopped it;
//   2. git itself, on this machine: the newest commit (or the pushed tip) checked with server/landed.ts — on a branch
//      that ships, and for this install's own repository whether the running server and the built app have it. A
//      session of this machine is also checked for a commit no remote holds (made, never pushed).
// A thread is read again only when the session moved since (at most every 3 minutes while it works); git answers are
// kept until something changes, at most 2 minutes. Everything is local, no fetch.

import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { Message, Session, SessionDetail } from '../shared/api.ts'
import { landedState, thisInstall, type Install, type Landed, type Part } from './landed.ts'

/** One thing a session's command did with git, as its output tells it. */
export interface GitStep {
  kind: 'commit' | 'push'
  at: number
  /** false: it failed; undefined: nothing tells (a push sent to the background). */
  ok?: boolean
  /** commit: the ids it printed. */
  ids?: string[]
  /** push: the branch it went to, and the commit that is its tip there. */
  target?: string
  tip?: string
  /** push: the line that says why it failed. */
  error?: string
}

/** `git … commit` / `git … push` in a command, flags and -c/-C options in between allowed. */
const gitVerb = (verb: string) => new RegExp(`(?:^|[\\s;&|(\`])git(?:\\s+(?:-[cC]\\s+\\S+|-{1,2}[\\w-]+(?:=\\S+)?))*\\s+${verb}\\b(?![\\w-])`)
const COMMIT = gitVerb('commit')
const PUSH = gitVerb('push')
const DRY = /--dry-run\b/
const COMMIT_FAILED = /nothing to commit|nothing added to commit|Please tell me who you are|unable to auto-detect email|no changes added to commit|^error: (?!failed to push)|hook .*failed|pre-commit.*(?:failed|exit code)/im
const COMMIT_LINE = /^\[[^\]\s]+(?: \(root-commit\))? ([0-9a-f]{7,40})\]/gm
const BARE_ID = /^\s*([0-9a-f]{7,40})(?=\s|$)/gm
const PUSH_REF = /^\s*[+* ]?\s*(?:([0-9a-f]{7,40})\.\.\.?([0-9a-f]{7,40})|\[new branch\]|\[new tag\])\s+\S+\s+->\s+(\S+)/m
const PUSH_WHY = /could not read (?:Username|Password)[^\n]*|Authentication failed[^\n]*|Permission denied[^\n]*|! \[(?:remote )?rejected\][^\n]*|Could not resolve host[^\n]*|The requested URL returned error[^\n]*|error: failed to push[^\n]*|remote: [^\n]*(?:denied|refus|not allowed|protected)[^\n]*/i
const BACKGROUND = /running in (?:the )?background|run_in_background|will be notified when it completes/i
const EXIT = /(?:^|\n)Exit code [1-9]/

const isId = (t: string) => /\d/.test(t) && /[a-f]/.test(t)
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s)

/** The branch a push command names (`push origin next`, `push public HEAD:next`), when it names one. */
function pushTarget(command: string): string | undefined {
  const m = /\bpush\b((?:\s+-[^\s]+)*)\s+([\w./@:-]+)\s+(?:[+]?[\w./@-]*:)?(?:refs\/heads\/)?([\w./-]+)/.exec(command)
  return m?.[3] && !m[3].startsWith('-') ? m[3] : undefined
}

/** The git steps of a session's commands after `after` (ms), in order: its thread's tool calls and their output. */
export function gitSteps(messages: readonly Message[], after = 0): GitStep[] {
  const out: GitStep[] = []
  for (const m of messages) {
    if (m.role !== 'event' || m.at <= after || !m.toolDetails?.commands?.length) continue
    const cmd = m.toolDetails.commands.join('\n')
    const output = m.toolDetails.output ?? ''
    if (COMMIT.test(cmd) && !DRY.test(cmd)) {
      const failed = COMMIT_FAILED.test(output) && !COMMIT_LINE.test(output)
      COMMIT_LINE.lastIndex = 0
      const ids = new Set<string>()
      for (const x of output.matchAll(COMMIT_LINE)) ids.add(x[1].slice(0, 8))
      // No commit line (`commit -q`): the first id the command printed after it (`git log --oneline -3` prints the new
      // commit first, then older ones that are not its own).
      if (!ids.size) for (const x of output.matchAll(BARE_ID)) if (isId(x[1])) { ids.add(x[1].slice(0, 8)); break }
      if (!failed) out.push({ kind: 'commit', at: m.at, ok: true, ids: [...ids].slice(0, 6) })
    }
    if (PUSH.test(cmd) && !DRY.test(cmd)) {
      const ref = PUSH_REF.exec(output)
      const why = PUSH_WHY.exec(output)?.[0]
      const target = ref?.[3]?.replace(/^refs\/heads\//, '') ?? pushTarget(cmd)
      const tip = ref?.[2]?.slice(0, 8)
      const step: GitStep = { kind: 'push', at: m.at, ...(target ? { target } : {}), ...(tip ? { tip } : {}) }
      // A refused ref wins over the others that went (« ! [rejected] » next to « -> »): the work did not get there.
      if (why) Object.assign(step, { ok: false, error: clip(why.replace(/^error: /, '').trim(), 90) })
      else if (ref || /Everything up-to-date/.test(output)) step.ok = true
      else if (BACKGROUND.test(output)) step.ok = undefined
      else if (EXIT.test(output) || /(?:^|\n)fatal: /.test(output)) Object.assign(step, { ok: false, error: clip((/(?:^|\n)fatal: ([^\n]*)/.exec(output)?.[1] ?? 'the push failed').trim(), 90) }) // i18n-ignore: model context
      else step.ok = true // `push -q` prints nothing when it works
      out.push(step)
    }
  }
  return out
}

/** Where a session's newest work stands, read from git on this machine. */
export interface WorkLanding {
  at: number
  /** The commit checked (short id). */
  id: string
  /** This machine's git knows it. */
  known: boolean
  /** The branch that ships and holds it. */
  on?: string
  /** It is this install's own code (whether it is live here is known). */
  install?: boolean
  /** This install's own code: the parts it changes that this install does not serve yet. */
  missing?: Part[]
  /** This install's own code, on a branch that ships, but not merged into the checkout this install runs from. */
  notHere?: boolean
  /** A session of this machine: some remote holds it (false: made here and pushed nowhere). */
  pushed?: boolean
}

/** What the server keeps for one session. */
export interface WorkRecord {
  /** Successful commit steps, oldest first (the last few). */
  commits: { at: number; ids: string[] }[]
  /** Its last push. */
  push?: Omit<GitStep, 'kind' | 'ids'>
  /** The newest message time read from its thread. */
  scanned: number
  /** The session's lastActivityAt when its thread was last read, and when. */
  activity: number
  readAt: number
  land?: WorkLanding
}

type Git = (dir: string, args: string[]) => Promise<string | null>
const gitOut: Git = (dir, args) =>
  new Promise((resolve) => execFile('git', ['-C', dir, ...args], { timeout: 10_000, maxBuffer: 1024 * 1024 }, (e, out) => resolve(e ? null : String(out))))

/** The commit a record's newest work is: the pushed tip when the last push came after the last commit and went. */
export function newestWork(r: WorkRecord): string | undefined {
  const c = r.commits.at(-1)
  if (r.push?.ok && r.push.tip && (!c || r.push.at >= c.at)) return r.push.tip
  return c?.ids.at(-1) ?? (r.push?.ok ? r.push.tip : undefined)
}

/** Where one commit stands: in the session's own folder when it is on this machine, else in this install's repository. */
export async function landing(s: Pick<Session, 'cwd'> & { local: boolean }, id: string, o: { git?: Git; install?: Install; now?: number } = {}): Promise<WorkLanding> {
  const git = o.git ?? gitOut
  const install = o.install ?? thisInstall()
  const at = o.now ?? Date.now()
  const dir = s.local && s.cwd ? s.cwd : install.root
  let l: Landed = await landedState(dir, id, { git, install }).catch(() => ({}))
  // A remote session's commit this machine's own copy of the repository already holds (pulled here since).
  if (!l.sha && dir !== install.root) l = await landedState(install.root, id, { git, install }).catch(() => ({}))
  if (!l.sha) return { at, id, known: false }
  const out: WorkLanding = { at, id, known: true, ...(l.on ? { on: l.on } : {}), ...(l.served ? { install: true } : {}) }
  if (l.served?.missing.length) {
    out.missing = l.served.missing
    if ((await git(install.root, ['merge-base', '--is-ancestor', l.sha, 'HEAD'])) === null) out.notHere = true
  }
  if (s.local && s.cwd) out.pushed = !!(await git(s.cwd, ['for-each-ref', '--contains', l.sha, '--count=1', '--format=%(refname)', 'refs/remotes']))?.trim()
  return out
}

/** Sessions read at once, and per pass. */
const PARALLEL = 3
const PER_PASS = 12
/** How long one thread is waited for. */
const DETAIL_WAIT = 25_000
/** A working session's thread is read at most this often; a still one once after it moved. */
const WORKING_EVERY = 3 * 60_000
/** A landing is read again after this while it is not final (live, or on a branch that ships outside this install). */
const LAND_EVERY = 2 * 60_000
/** Sessions still read: the ones that moved in the last two days. */
const KEEP_MS = 2 * 86400_000

export interface WorkHost {
  sessions(): Session[]
  detail(id: string): Promise<SessionDetail | undefined>
  /** This machine's id (a session here is checked in its own folder). */
  machine: string
  /** Sessions never read: weevboss's own turns, scratch folders, tests. */
  skip?(s: Session): boolean
}

/** A landing that will not change by itself any more. */
const final = (l: WorkLanding | undefined) => !!l?.known && !!l.on && !l.missing?.length

export class SessionWork {
  private recs: Record<string, WorkRecord> = {}
  private readonly file: string
  private running = false
  /** Threads that did not come (a slow or gone machine), and when: tried again 5 minutes later. */
  private missed = new Map<string, number>()
  private dirty = false

  private readonly host: WorkHost
  private readonly o: { git?: Git; install?: Install; now?: () => number; wait?: number }

  constructor(host: WorkHost, dir: string, o: { git?: Git; install?: Install; now?: () => number; wait?: number } = {}) {
    this.host = host
    this.o = o
    this.file = path.join(dir, 'work.json')
    try { this.recs = JSON.parse(fs.readFileSync(this.file, 'utf8')).sessions ?? {} } catch { /* first run */ }
  }

  private now() { return this.o.now?.() ?? Date.now() }

  get(id: string): WorkRecord | undefined { return this.recs[id] }
  all(): Readonly<Record<string, WorkRecord>> { return this.recs }

  private save() {
    if (!this.dirty) return
    this.dirty = false
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      fs.writeFileSync(`${this.file}.tmp`, JSON.stringify({ v: 1, sessions: this.recs }))
      fs.renameSync(`${this.file}.tmp`, this.file)
    } catch (e) {
      console.error(`[work] save: ${(e as Error).message}`)
    }
  }

  /** Sessions whose thread is due a read, the most recently moved first. */
  private due(now: number): Session[] {
    return this.host.sessions()
      // A machine that does not answer now: its sessions are read once it is back.
      .filter((s) => !s.archived && !s.offline && now - s.lastActivityAt < KEEP_MS && !this.host.skip?.(s))
      .filter((s) => {
        const missed = this.missed.get(s.id)
        if (missed !== undefined && now - missed < 5 * 60_000) return false
        const r = this.recs[s.id]
        if (!r) return true
        if (s.lastActivityAt <= r.activity) return false
        return s.status !== 'working' || now - r.readAt >= WORKING_EVERY
      })
      .sort((a, b) => b.lastActivityAt - a.lastActivityAt)
      .slice(0, PER_PASS)
  }

  /** One pass: the threads that moved, then the landings that may have changed. Never two at once. */
  async refresh(): Promise<void> {
    if (this.running) return
    this.running = true
    try {
      const now = this.now()
      const todo = this.due(now)
      for (let i = 0; i < todo.length; i += PARALLEL) {
        await Promise.all(todo.slice(i, i + PARALLEL).map((s) => this.read(s, now)))
        this.save()
      }
      const live = new Map(this.host.sessions().map((s) => [s.id, s]))
      for (const [id, r] of Object.entries(this.recs)) {
        const s = live.get(id)
        if (!s && now - r.readAt > KEEP_MS) { delete this.recs[id]; this.dirty = true; continue }
        const want = newestWork(r)
        if (!s || !want) continue
        if (r.land?.id === want && (final(r.land) || now - r.land.at < LAND_EVERY)) continue
        if (r.land?.id === want && now - r.readAt > KEEP_MS) continue
        r.land = await landing({ cwd: s.cwd, local: s.machineId === this.host.machine }, want, { git: this.o.git, install: this.o.install, now })
        this.dirty = true
      }
    } catch (e) {
      console.error(`[work] ${(e as Error).message}`)
    } finally {
      this.running = false
      this.save()
    }
  }

  private async read(s: Session, now: number) {
    // Another machine's thread comes over the network: a slow answer never holds the pass (read again next time).
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), this.o.wait ?? DETAIL_WAIT) })
    const d = await Promise.race([this.host.detail(s.id).catch(() => undefined), late])
    clearTimeout(timer)
    if (!d) { this.missed.set(s.id, now); return }
    this.missed.delete(s.id)
    const r: WorkRecord = this.recs[s.id] ?? { commits: [], scanned: 0, activity: 0, readAt: 0 }
    r.activity = s.lastActivityAt
    r.readAt = now
    this.recs[s.id] = r
    this.dirty = true
    for (const st of gitSteps(d.messages, r.scanned)) {
      if (st.kind === 'commit') r.commits = [...r.commits, { at: st.at, ids: st.ids ?? [] }].slice(-8)
      // A push sent to the background says nothing yet: the last known outcome stays (git tells the rest).
      else if (st.ok === undefined && r.push?.ok !== undefined) continue
      else r.push = { at: st.at, ...(st.ok !== undefined ? { ok: st.ok } : {}), ...(st.target ? { target: st.target } : {}), ...(st.tip ? { tip: st.tip } : {}), ...(st.error ? { error: st.error } : {}) }
    }
    r.scanned = Math.max(r.scanned, ...d.messages.map((m) => m.at))
  }
}
