// « Done » only when it is live where the person can use it (r1252).
//
// Why: a session's result card said « Done » for work that still waited on a side branch, or that the install had not
// rebuilt or restarted for yet; the person then looked for it in the app and did not find it. So a result card is
// checked against git, never against its words:
//   1. its commits: the ids its closing words name (landed.ts commitsIn) and the last ones the session made in its folder
//      since it started (a handful, short git calls);
//   2. one of them on no branch that ships: what is left is a merge;
//   3. all on a branch that ships, in the repository this install runs from (landed.ts landedState): the app not rebuilt
//      or the server not restarted for one of them is what is left.
// Anything else (every commit there, no commit, not a git folder, git failing, a session of another machine) claims
// nothing: the card is as it was. Never a hidden card, never a failure card.
//
// It runs in the background (ForYou.checkShipped), never on the read path, and keeps its answer on the stored card. A
// card with something left is read again at most every five minutes while For you is looked at (and once after a
// restart of the server), so it turns into a plain result by itself once the merge, the build or the restart happened.
// While something is left the card's title says it (lead), and the « Done: » label of its words goes.

import { execFile } from 'node:child_process'
import type { ForYouItem } from '../shared/foryou.ts'
import { tr } from './i18n.ts'
import M from './i18n/foryou-live.ts'
import { commitsIn, landedState, type Install, type Part } from './landed.ts'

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
/** Results older than this are no longer read (their last answer stays). */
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

/** The commits a session's work is: those its closing words name, then the last ones it made in its folder. */
export async function workCommits(cwd: string, since: number, words: string, git: Git = quickGit): Promise<string[]> {
  const own = (await git(cwd, ['log', '--no-merges', '-n', String(MAX_COMMITS), `--since=${Math.floor(since / 1000)}`, '--format=%H', 'HEAD'])) ?? ''
  return [...new Set([...commitsIn(words), ...own.split('\n').map((s) => s.trim()).filter((s) => /^[0-9a-f]{40,64}$/.test(s))])].slice(0, MAX_COMMITS)
}

/** What is left for these commits; none when every one is there, none is known, or git fails. */
export async function whatIsLeft(cwd: string, commits: string[], o: { git?: Git; install?: Install | null; extra?: string[] } = {}): Promise<{ left?: Left; shas: string[] }> {
  const git = once(o.git ?? quickGit)
  const missing = new Set<Part>()
  const shas: string[] = []
  let merge = false
  for (const c of commits) {
    const l = await landedState(cwd, c, { git, install: o.install, extra: o.extra }).catch(() => ({}) as Awaited<ReturnType<typeof landedState>>)
    if (!l.sha || shas.includes(l.sha)) continue
    if (!l.on) {
      // On no branch at all (rebased, amended, dropped): what replaced it is what counts, nothing is said of it.
      const held = (await git(cwd, ['for-each-ref', '--contains', l.sha, '--count=1', '--format=%(refname)', 'refs/heads', 'refs/remotes']))?.trim()
      if (!held && (await git(cwd, ['merge-base', '--is-ancestor', l.sha, 'HEAD'])) === null) continue
      merge = true
      shas.push(l.sha)
      continue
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

/** Read now: a session's result (its words, or the media it posted) of the last days never read; or one with something
 *  left, while For you is looked at, last read five minutes ago or before this server started. */
export function shipDue(i: Shippable, now: number, wanted: boolean, started = STARTED): boolean {
  if ((i.kind !== 'session' && i.kind !== 'media') || i.tone !== 'result' || !i.sessionId || i.gone || now - i.at > SHIP_DAYS * 86_400_000) return false
  if (!i.ship) return true
  return !!i.ship.left && wanted && (now - i.ship.at >= SHIP_EVERY || i.ship.at < started)
}

/** Where the session of a card worked: its folder and when it started; null when it is not on this machine (nothing is
 *  said of it); undefined when it is not known yet (asked again later). */
export type WhereFrom = (sessionId: string) => { cwd: string; since: number } | null | undefined

/** One read at a time, in the background; a call during a read asks for one more pass after it. */
export class ShipCheck {
  private running = false
  private again = false
  private readonly read: (cwd: string, since: number, words: string) => Promise<{ left?: Left; shas: string[] }>
  private readonly reread: (cwd: string, shas: string[]) => Promise<{ left?: Left; shas: string[] }>
  constructor(o: { git?: Git; install?: Install | null } = {}) {
    this.reread = (cwd, shas) => whatIsLeft(cwd, shas, o)
    this.read = async (cwd, since, words) => this.reread(cwd, await workCommits(cwd, since, words, o.git))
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
            const r = where ? await this.read(where.cwd, where.since, i.body || i.text).catch(() => ({ shas: [] }) as { left?: Left; shas: string[] }) : { shas: [] }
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

/** « Done: », « **Fait :** », « Finished. » and the like, opening the words: a card that says what is left never says both. */
const DONE_LABEL = /^\s*(?:\*\*|__)?\s*(?:✅\s*)?(?:all done|done|finished|fait|c['’]est fait|terminé|fini)(?:\*\*|__)?\s*(?:[:.!]|\s[—–-])\s*(?:\*\*|__)?\s*/iu

export const withoutDone = (s: string): string => {
  const bare = s.replace(DONE_LABEL, '')
  return bare === s || !bare.trim() ? s : bare.charAt(0).toLocaleUpperCase() + bare.slice(1)
}

/** The card as read while something is left: its title says what (in the reader's language), its words lose « Done ». */
export function notLiveYet(out: ForYouItem, left: Left): void {
  out.lead = tr(M)[left]
  out.text = withoutDone(out.text)
  if (out.body) out.body = withoutDone(out.body)
  if (out.kind === 'media' && out.title) out.title = withoutDone(out.title)
}
