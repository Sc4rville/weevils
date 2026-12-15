// « Done » only when it is live where the person can use it (r1252).
//
// Why: a session's result card said « Done » for work that still waited on a side branch, or that the install had not
// rebuilt or restarted for yet; the person then looked for it in the app and did not find it. So a result card is
// checked against git, never against its words:
//   1. its commits: the ids its closing words name (landed.ts commitsIn), those made in the repository while one of
//      its own commands wrote to git (a commit, a cherry-pick, a rebase…: the times are in its transcript,
//      server/transcripts.ts noteGitWrite; the commits are read from git's own record, whatever folder it worked in)
//      and, where they can only be its own (a linked worktree no other session works in), the last ones made in its
//      folder between its start and the card (a handful, short git calls); one rebased since onto the branch that
//      ships is read as the commit it became;
//   2. one of them on no branch that ships, held by a local branch nobody pushed, and whose changes are not on the
//      branch that ships by their content (a squash, a rebase): what is left is a merge;
//   3. all on a branch that ships, in the repository this install runs from (landed.ts landedState): the app not rebuilt
//      or the server not restarted for one of them is what is left.
// Anything else (every commit there, no commit, not a git folder, git failing, a session of another machine) claims
// nothing: the card is as it was. Never a hidden card, never a failure card.
//
// It runs in the background (ForYou.checkShipped), never on the read path, and keeps its answer on the stored card. A
// card with something left is read again at most every five minutes while For you is looked at (at the first such
// pass after a restart of the server), so it turns into a plain result by itself once the merge, the build or the
// restart happened. Past the days it is read (SHIP_DAYS), it says nothing any more. While something is left the card's
// title says it (lead), and the « Done: » label of its words goes.

import { execFile } from 'node:child_process'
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
  shas?: string[]
  cwd?: string
  at: number
}

/** The commits read for one card, at most. */
export const MAX_COMMITS = 6
/** Results older than this are no longer read, and say nothing of what is left. */
export const SHIP_DAYS = 3
/** A card with something left is read again at most this often, and only while For you is looked at. */
export const SHIP_EVERY = 5 * 60_000
const STARTED = Date.now()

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
  const made = (await madeDuring(cwd, (span.writes ?? []).filter((w) => w.from >= span.since && w.to <= span.until + 60_000), git)).slice(0, MAX_COMMITS)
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
    if (hit) return hit.split('\t')[0]
  }
  return undefined
}

/** What is left for these commits; none when every one is there, none is known, or git fails. */
export async function whatIsLeft(cwd: string, commits: string[], o: { git?: Git; install?: Install | null; extra?: string[] } = {}): Promise<{ left?: Left; shas: string[] }> {
  const git = once(o.git ?? quickGit)
  const missing = new Set<Part>()
  const shas: string[] = []
  let merge = false
  for (const c of commits) {
    const state = (sha: string) => landedState(cwd, sha, { git, install: o.install, extra: o.extra }).catch(() => ({}) as Awaited<ReturnType<typeof landedState>>)
    let l = await state(c)
    if (!l.sha || shas.includes(l.sha)) continue
    if (!l.on) {
      if (await waitsForMerge(cwd, l.sha, git, o.extra)) {
        merge = true
        shas.push(l.sha)
        continue
      }
      // Rebased onto the branch that ships: read as the commit it became there. Otherwise (amended, dropped, pushed,
      // in by its content) nothing is said of it.
      const twin = await became(cwd, l.sha, git, o.extra)
      if (!twin) continue
      l = await state(twin)
      if (!l.sha || !l.on || shas.includes(l.sha)) continue
    }
    const m = l.served?.missing ?? []
    if (!m.length) continue
    shas.push(l.sha)
    for (const p of m) missing.add(p)
  }
  const left: Left | undefined = merge ? 'merge' : missing.size === 2 ? 'build+restart' : missing.has('app') ? 'build' : missing.has('server') ? 'restart' : undefined
  return left ? { left, shas } : { shas: [] }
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

const recent = (i: { at: number }, now: number) => now - i.at <= SHIP_DAYS * 86_400_000

/** What a card says is left: only while it is still read (an old answer could be stale: it says nothing). */
export const leftOf = (i: { at: number; ship?: Ship }, now: number): Left | undefined => (recent(i, now) ? i.ship?.left : undefined)

/** Read now: a session's result (its words, or the media it posted) of the last days never read; or one with something
 *  left, while For you is looked at, last read five minutes ago or before this server started. */
export function shipDue(i: Shippable, now: number, wanted: boolean, started = STARTED): boolean {
  if ((i.kind !== 'session' && i.kind !== 'media') || i.tone !== 'result' || !i.sessionId || i.gone || !recent(i, now)) return false
  if (!i.ship) return true
  return !!i.ship.left && wanted && (now - i.ship.at >= SHIP_EVERY || i.ship.at < started)
}

/** Where the session of a card worked: its folder, when it started, whether it is the only session there; null when it is
 *  not on this machine (nothing is said of it); undefined when it is not known yet (asked again later). */
export type WhereFrom = (sessionId: string) => { cwd: string; since: number; alone: boolean; writes?: { from: number; to: number }[] } | null | undefined

/** One read at a time, in the background; a call during a read asks for one more pass after it. */
export class ShipCheck {
  private running = false
  private again = false
  private readonly read: (cwd: string, words: string, span: Span) => Promise<{ left?: Left; shas: string[] }>
  private readonly reread: (cwd: string, shas: string[]) => Promise<{ left?: Left; shas: string[] }>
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
        for (const i of items().filter((x) => shipDue(x, o.now(), o.wanted))) {
          const before = i.ship?.left
          if (i.ship) {
            const r = await this.reread(i.ship.cwd ?? '', i.ship.shas ?? []).catch(() => ({ shas: [] }) as { left?: Left; shas: string[] })
            i.ship = r.left ? { left: r.left, shas: r.shas, cwd: i.ship.cwd, at: o.now() } : { at: o.now() }
          } else {
            const where = from(i.sessionId!)
            if (where === undefined) continue
            const r = where ? await this.read(where.cwd, i.body || i.text, { since: where.since, until: i.at, alone: where.alone, writes: where.writes }).catch(() => ({ shas: [] }) as { left?: Left; shas: string[] }) : { shas: [] }
            i.ship = r.left && where ? { left: r.left, shas: r.shas, cwd: where.cwd, at: o.now() } : { at: o.now() }
          }
          if (i.ship.left !== before) moved = true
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
