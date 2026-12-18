// Installation status of a result, checked against the revisions of the affected components.
// A repository branch, passing tests or project uptime alone never establish installation.
// Keep revision identities on successful and uncertain checks too: upgrades and rollbacks
// revalidate the same card automatically, including old publications, without new posts.
// Background checks are bounded and run only while the feed is wanted after its first pass.

import { execFile } from 'node:child_process'
import type { Message } from '../shared/api.ts'
import type { ForYouItem } from '../shared/foryou.ts'
import { withoutDone } from '../shared/run-line.ts'
import { tr } from './i18n.ts'
import M from './i18n/foryou-live.ts'
import { commitsIn, landedState, type Install, type Part } from './landed.ts'
import { shippedRefs } from './ledger-evidence.ts'

type Git = (dir: string, args: string[]) => Promise<string | null>

/** What is left before the work is live: a merge into a branch that ships, or (this install's own code) a rebuild of
 *  the app, a restart of the server, or both. */
export type Left = 'merge' | 'build' | 'restart' | 'build+restart'

/** Kept on a result card: what was left at the last read (none: nothing to say), of which commits, in which folder. */
export interface Ship {
  left?: Left
  running?: boolean
  components?: { app?: boolean; server?: boolean; classic?: boolean; next?: boolean }
  shas?: string[]
  scoped?: boolean
  cwd?: string
  at: number
}

/** The commits read for one card, at most. */
export const MAX_COMMITS = 12
/** Legacy recent-result window, retained for consumers; status checks no longer expire. */
export const SHIP_DAYS = 3
/** A card with something left is read again at most this often, and only while For you is looked at. */
export const SHIP_EVERY = 5 * 60_000
const STARTED = Date.now()
/** Persisted positive results must be revalidated after restart and while viewed. */
export const currentShip = (s?: Ship): boolean => !!s && s.at >= STARTED && Date.now() - s.at <= SHIP_EVERY + 60_000

const quickGit: Git = (dir, args) =>
  new Promise((resolve) => execFile('git', ['-C', dir, ...args], { timeout: 5_000, maxBuffer: 1024 * 1024 }, (e, out) => resolve(e ? null : String(out))))

/** Each git question asked once per read: landedState asks the same refs and folders for every commit. */
const once = (git: Git): Git => {
  const kept = new Map<string, Promise<string | null>>()
  return (dir, args) => {
    const k = JSON.stringify([dir, args])
    const p = kept.get(k) ?? git(dir, args).catch(() => null)
    kept.set(k, p)
    return p
  }
}

/** Where a session worked: its folder, when it started, when its card was written, and whether it is alone there. */
export interface Span {
  since: number
  until: number
  alone: boolean
  /** When its own commands wrote to git, as its transcript tells it (each from the call to its result). */
  writes?: { from: number; to: number }[]
  messages?: Pick<Message, 'at' | 'toolDetails'>[]
}

/** The commits made in the repository while one of these commands ran (a second of slack), the newest first: read
 *  from every branch's and folder's own record (the reflog), in one call. */
async function madeDuring(cwd: string, writes: { from: number; to: number }[], git: Git): Promise<string[]> {
  if (!writes.length) return []
  const from = Math.floor(Math.min(...writes.map((w) => w.from)) / 1000) - 1
  const to = Math.ceil(Math.max(...writes.map((w) => w.to)) / 1000) + 1
  const log = (await git(cwd, ['log', '--reflog', '--no-merges', '-n', '300', `--since=${from}`, `--until=${to}`, '--format=%H %ct'])) ?? ''
  const out: string[] = []
  for (const l of log.split('\n')) {
    const [sha, ct] = l.trim().split(' ')
    const at = Number(ct) * 1000
    if (/^[0-9a-f]{40,64}$/.test(sha ?? '') && writes.some((w) => at >= w.from - 1500 && at <= w.to + 1500) && !out.includes(sha)) out.push(sha)
  }
  return out
}

const secs = (ms: number) => String(Math.floor(ms / 1000))

/** The commits a session's work is: those its closing words name, then the last ones made in its folder during its life,
 *  only where they can only be its own: a linked worktree no other session works in (a main checkout also holds what
 *  other sessions and the person merge into it), and never after its card (later work is not its). */
export async function workCommits(cwd: string, words: string, span: Span, git: Git = quickGit): Promise<string[]> {
  const dirs = span.alone ? (await git(cwd, ['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir']))?.trim().split('\n') : undefined
  const linked = dirs?.length === 2 && dirs[0] !== dirs[1]
  const own = linked ? ((await git(cwd, ['log', '--no-merges', '-n', String(MAX_COMMITS), `--since=${secs(span.since)}`, `--until=${secs(span.until + 60_000)}`, '--format=%H', 'HEAD'])) ?? '') : ''
  const writes = (span.writes ?? []).filter(w => w.from >= span.since && w.from <= span.until && w.to <= span.until + 60_000)
  const made = await madeDuring(cwd, writes, git)
  // Prefer Git's own commit confirmations in this session to coincident writes
  // in other worktrees. A quoted revision or the integration branch tip alone
  // does not identify which change the session produced.
  const receipts = new Set<string>()
  for (const message of span.messages ?? []) {
    if (!message.toolDetails?.output || !writes.some(w => w.from === message.at)) continue
    const match = /^\[[^\]\n]+ ([a-f0-9]{7,40})\] /m.exec(message.toolDetails.output)
    if (!match) continue
    const matches = made.filter(sha => sha.startsWith(match[1]))
    if (matches.length === 1) receipts.add(matches[0])
  }
  if (receipts.size && receipts.size <= MAX_COMMITS) return [...receipts]
  const full = own.split('\n').map((s) => s.trim()).filter((s) => /^[0-9a-f]{40,64}$/.test(s))
  // One commit named twice (a short id in the words or the transcript, its full id in the log) is read once.
  const all: string[] = []
  for (const c of [...commitsIn(words), ...made, ...full]) if (!all.some((x) => x.startsWith(c) || c.startsWith(x))) all.push(c)
  return all.slice(0, MAX_COMMITS)
}

/** A commit on no branch that ships still waits for a merge: held by a local branch (or the folder's own detached HEAD),
 *  pushed nowhere (a pull request merged on the host is out of this machine's sight), and its changes not already on a
 *  branch that ships by their content (a squash or a rebase merge never makes it an ancestor). Anything unsure: no. */
async function waitsForMerge(cwd: string, sha: string, git: Git, extra?: string[]): Promise<boolean> {
  const holder = async (refs: string) => (await git(cwd, ['for-each-ref', '--contains', sha, '--count=1', '--format=%(refname)', refs]))?.trim()
  const local = await holder('refs/heads')
  if (local === undefined || (!local && (await git(cwd, ['merge-base', '--is-ancestor', sha, 'HEAD'])) === null)) return false
  const pushed = await holder('refs/remotes')
  if (pushed !== '') return false
  const refs = await shippedRefs(cwd, extra, git)
  if (!refs.length) return false
  for (const [ref] of refs) {
    const tree = (await git(cwd, ['rev-parse', `${ref}^{tree}`]))?.trim()
    // Merging it into the branch that ships would leave that branch as it is: its changes are there already.
    const merged = (await git(cwd, ['merge-tree', '--write-tree', ref, sha]))?.split('\n')[0]?.trim()
    if (!tree || !merged || merged === tree) return false
  }
  return true
}

/** A commit no branch that ships holds, rewritten since (a rebase onto that branch gives it a new id): the commit there
 *  with the same author date and subject, or none. */
async function became(cwd: string, sha: string, git: Git, extra?: string[]): Promise<string | undefined> {
  const meta = (await git(cwd, ['show', '-s', '--format=%at%x09%s', sha]))?.trim()
  const at = Number(meta?.split('\t')[0])
  if (!meta || !at) return undefined
  for (const [ref] of await shippedRefs(cwd, extra, git)) {
    const log = (await git(cwd, ['log', '-n', '400', `--since=${at - 1}`, '--format=%H%x09%at%x09%s', ref])) ?? ''
    const hit = log.split('\n').find((l) => l.slice(l.indexOf('\t') + 1) === meta)
    if (hit) {
      // Same date and subject are a lead only. Do not credit another patch.
      const changes = async (id: string) => git(cwd, ['diff-tree', '--root', '--no-commit-id', '-r', '--raw', '--no-renames', id])
      const candidate = hit.split('\t')[0]
      const original = await changes(sha)
      if (original && original === await changes(candidate)) return candidate
    }
  }
  return undefined
}

/** What is left for these commits; none when every one is there, none is known, or git fails. */
export async function whatIsLeft(cwd: string, commits: string[], o: { git?: Git; install?: Install | null; extra?: string[] } = {}): Promise<{ left?: Left; shas: string[]; running?: boolean; components?: Ship['components'] }> {
  const git = once(o.git ?? quickGit)
  const missing = new Set<Part>()
  const shas: string[] = []
  let merge = false
  let proven = commits.length > 0
  const needs = new Set<Part>()
  const web: Pick<NonNullable<Ship['components']>, 'classic' | 'next'> = {}
  for (const c of commits) {
    const state = (sha: string) => landedState(cwd, sha, { git, install: o.install, extra: o.extra, scopeWeb: true }).catch(() => ({}) as Awaited<ReturnType<typeof landedState>>)
    let l = await state(c)
    if (!l.sha) { proven = false; shas.push(c); continue }
    if (shas.includes(l.sha)) continue
    // A deployed build may come from an integration branch. Git integration
    // remains a separate condition for the ledger's isThere() and CLI.
    if (!l.on && (!l.served || l.served.missing.length)) {
      const twin = await became(cwd, l.sha, git, o.extra)
      if (twin) {
        l = await state(twin)
        if (!l.sha || !l.on) { proven = false; shas.push(c); continue }
        if (shas.includes(l.sha)) continue
      } else if (l.served || await waitsForMerge(cwd, l.sha, git, o.extra)) {
        // Keep independently verified web coverage when another component is still on a side branch.
        merge = true
      } else {
        proven = false
        shas.push(l.sha)
        continue
      }
    }
    for (const surface of ['classic', 'next'] as const) {
      const present = l.served?.web?.[surface]
      if (present !== undefined) web[surface] = web[surface] !== false && present
    }
    if (!l.served) proven = false
    for (const p of l.served?.needs ?? []) needs.add(p)
    const m = l.served?.missing ?? []
    shas.push(l.sha)
    for (const p of m) missing.add(p)
  }
  const left: Left | undefined = merge ? 'merge' : missing.size === 2 ? 'build+restart' : missing.has('app') ? 'build' : missing.has('server') ? 'restart' : undefined
  return { ...(left ? { left } : {}), shas, running: proven && needs.size > 0 && !left, ...(proven ? { components: { ...web, ...Object.fromEntries([...needs].map(p => [p, !missing.has(p)])) } } : {}) }
}

/** A result card as the check reads it (server/foryou.ts Stored). */
export interface Shippable {
  kind: string
  tone: string
  at: number
  gone?: boolean
  sessionId?: string
  text: string
  body?: string
  ship?: Ship
}


/** Keep pending status until revalidation resolves it; age alone is never success. */
export const leftOf = (i: { at: number; ship?: Ship }, _now: number): Left | undefined => i.ship?.left

/** Revalidate all result states while viewed, including old and unknown records, after five minutes or restart. */
export function shipDue(i: Shippable, now: number, wanted: boolean, started = STARTED): boolean {
  if (!['session', 'media', 'boss'].includes(i.kind) || (i.tone !== 'result' && i.kind !== 'boss') || !i.sessionId || i.gone) return false
  if (!i.ship) return true
  return wanted && (now - i.ship.at >= SHIP_EVERY || i.ship.at < started)
}

/** Where the session of a card worked: its folder, when it started, whether it is the only session there; null when it is
 *  not on this machine (nothing is said of it); undefined when it is not known yet (asked again later). */
export type WhereFrom = (sessionId: string) => Omit<Span, 'until'> & { cwd: string } | null | undefined

/** One read at a time, in the background; a call during a read asks for one more pass after it. */
export class ShipCheck {
  private running = false
  private again = false
  private readonly read: (cwd: string, words: string, span: Span) => Promise<{ left?: Left; shas: string[]; running?: boolean; components?: Ship['components'] }>
  private readonly reread: (cwd: string, shas: string[]) => Promise<{ left?: Left; shas: string[]; running?: boolean; components?: Ship['components'] }>
  constructor(o: { git?: Git; install?: Install | null } = {}) {
    this.reread = (cwd, shas) => whatIsLeft(cwd, shas, o)
    this.read = async (cwd, words, span) => this.reread(cwd, await workCommits(cwd, words, span, o.git))
  }

  /** Reads what is due among `items` and writes the answer on each; `changed` when what a card says moved. */
  run(items: () => Shippable[], from: WhereFrom, o: { now: () => number; wanted: boolean; changed: () => void }): Promise<void> {
    if (this.running) {
      this.again = true
      return Promise.resolve()
    }
    this.running = true
    return (async () => {
      do {
        this.again = false
        let moved = false
        for (const i of items().filter((x) => shipDue(x, o.now(), o.wanted)).filter(x => x.ship?.shas?.length || from(x.sessionId!) !== undefined).sort((a,b) => (a.ship?.at ?? 0) - (b.ship?.at ?? 0) || b.at - a.at).slice(0,12)) {
          const before = JSON.stringify([i.ship?.left, i.ship?.running, i.ship?.components])
          // Older checks may have kept only the most recent test or packaging revisions.
          const source = i.ship?.scoped ? undefined : from(i.sessionId!)
          if (i.ship?.shas?.length && !source?.messages?.length) {
            const r = await this.reread(i.ship.cwd ?? '', i.ship.shas ?? []).catch(() => ({ shas: [] }) as { left?: Left; shas: string[] })
            i.ship = { ...r, scoped: i.ship.scoped, cwd: i.ship.cwd, at: o.now() }
          } else {
            const where = source ?? from(i.sessionId!)
            if (where === undefined) continue
            const r = where ? await this.read(where.cwd, i.body || i.text, { since: where.since, until: i.at, alone: where.alone, writes: where.writes, messages: where.messages }).catch(() => ({ shas: [] }) as { left?: Left; shas: string[] }) : { shas: [] }
            i.ship = { ...r, scoped: !!where?.messages?.length, ...(where ? { cwd: where.cwd } : {}), at: o.now() }
          }
          if (JSON.stringify([i.ship.left, i.ship.running, i.ship.components]) !== before) moved = true
        }
        if (moved) o.changed()
      } while (this.again)
    })().catch((e) => console.error(`[foryou] live check: ${(e as Error).message}`)).finally(() => {
      this.running = false
    })
  }
}

/** The card as read while something is left: its title says what (in the reader's language), its words lose their
 *  « Done » label (shared/run-line.ts), all of them when they were only that: a card that says what is left never says
 *  both. */
export function notLiveYet(out: ForYouItem, left: Left): void {
  out.lead = tr(M)[left]
  out.text = withoutDone(out.text)
  for (const k of out.kind === 'media' ? (['body', 'title'] as const) : (['body'] as const)) {
    const v = out[k] && withoutDone(out[k])
    if (v?.trim()) out[k] = v
    else delete out[k]
  }
}
