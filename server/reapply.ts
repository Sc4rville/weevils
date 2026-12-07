// The person's own changes, brought back after an update set them aside (docs/updates.md « The person's own changes
// are kept »). An update whose new version their commits no longer fit installs it anyway and parks them on a branch
// weevils-kept/<date>: the update never waits for them. Then, once per set-aside, their own agent (the engine they
// connected, as for any session) rebuilds them on the version installed, in a copy of weevils' checkout under weevils'
// data (a clone, never the running checkout, and never a worktree of it: updates do not wait for a worktree they would
// take for a copy being worked on), checks them, pushes the branch weevils-reapply/<date> back to the checkout and hands
// it to `weevils-update --take`, which installs it with an update's health check and goes back without it if weevils
// does not start. By hand: Settings → Version, « Reapply my changes ». WEEVILS_REAPPLY=0 turns the automatic try off; never
// while updates are off, never on a copy being worked on (the updater does not move it either).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { tr } from './i18n.ts'
import M, { type ReapplyFacts } from './i18n/reapply.ts'
import { modeFrom } from './updates.ts'
import type { UpdateInfo } from '../shared/updates.ts'

/** The one try made for a set-aside: which one (its branch and when it was parked), when, the branch and session. */
export interface ReapplyMemo {
  key: string
  at: number
  branch?: string
  session?: string
  auto: boolean
}

/** Parked by an update (an automatic try is due), or by a try that did not start (a tap tries again). */
const KEPT = /^weevils-kept\/[\w.-]{1,80}$/
const PARKED = /^weevils-(kept|reapply)\/[\w.-]{1,80}$/
const SHA = /^[0-9a-f]{40}$/
/** The new version settles first: up this long (its health check over, nothing restarting) before an agent starts. */
export const SETTLE_MS = 10 * 60_000
/** An agent's copy is cleared this long after it was made (its branch, once pushed, lives in the checkout). */
export const COPY_KEEP_MS = 24 * 3_600_000

/** Clears the agents' copies older than a day (each in <data>/reapply/<stamp>). */
export function clearOldCopies(dataDir: string, now = Date.now()) {
  const dir = path.join(dataDir, 'reapply')
  let names: string[] = []
  try { names = fs.readdirSync(dir) } catch { return }
  for (const n of names) {
    const p = path.join(dir, n)
    try { if (now - fs.statSync(p).mtimeMs > COPY_KEEP_MS) fs.rmSync(p, { recursive: true, force: true }) } catch { /* gone meanwhile */ }
  }
}

export const memoFile = (dataDir: string) => path.join(dataDir, 'update-reapply.json')
export function readMemo(file: string): ReapplyMemo | null {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'))
    return j && typeof j.key === 'string' ? (j as ReapplyMemo) : null
  } catch {
    return null
  }
}
const writeMemo = (file: string, m: ReapplyMemo) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(m) + '\n', { mode: 0o600 })
}

/** Which set-aside update.json holds now: its branch and when it was parked. */
export const keptKey = (s: Record<string, string>): string | null => (s.kept_branch && s.kept_at ? `${s.kept_branch}@${s.kept_at}` : null)

/** An automatic try is due: an update just parked the person's changes (not a « Go back », not a try that failed: those
 *  wait for a tap), none was made for this set-aside, the new version has settled, and nothing forbids it. */
export function reapplyDue(s: Record<string, string>, o: { env: NodeJS.ProcessEnv; now: number; upSince: number; memo: ReapplyMemo | null }): boolean {
  if (o.env.WEEVILS_REAPPLY === '0' || modeFrom(o.env) === 'off' || s.blocked) return false
  if (!KEPT.test(s.kept_branch ?? '') || s.last_outcome !== 'set-aside') return false
  if (o.memo && o.memo.key === keptKey(s)) return false
  return o.now - o.upSince >= SETTLE_MS
}

export interface ReapplyDeps {
  /** weevils' own checkout (the running one). */
  dir: string
  /** git in another folder (the agent's copy); the checkout's own git otherwise. */
  gitIn?: (cwd: string, args: string[]) => string
  dataDir: string
  state: Record<string, string>
  /** The version installed now, as the app names it (« 0.4 », a short commit). */
  version: string
  /** weevils-update, to hand the branch over with --take. */
  updater: string
  /** Starts a session of the person's own agent in <cwd> with <text> (core.create). */
  start: (cwd: string, title: string, text: string) => Promise<{ id: string }>
  now?: number
  git?: (args: string[]) => string
}

const realGitIn = (cwd: string, args: string[]) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', timeout: 120_000, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const stampOf = (t: number) => new Date(t).toISOString().slice(0, 19).replace('T', '-').replace(/:/g, '')

/** Prepares the agent's copy and its branch, then starts the agent with its brief. One try: what it did is remembered. */
export async function startReapply(d: ReapplyDeps, auto: boolean): Promise<{ ok: true; session: string; branch: string } | { ok: false; error: string }> {
  const s = d.state
  const key = keptKey(s)
  if (!key || !PARKED.test(s.kept_branch)) return { ok: false, error: 'nothing_kept' }
  if (s.blocked) return { ok: false, error: 'working_copy' }
  const gitIn = d.gitIn ?? realGitIn
  const git = d.git ?? ((args: string[]) => gitIn(d.dir, args))
  const now = d.now ?? Date.now()
  const file = memoFile(d.dataDir)
  // Remembered before anything starts: a try that throws is not made again by itself.
  writeMemo(file, { key, at: now, auto })
  const tryGit = (args: string[]) => { try { return git(args) } catch { return '' } }
  const holds = (args: string[]) => { try { git(args); return true } catch { return false } }
  if (!holds(['rev-parse', '--verify', '-q', `refs/heads/${s.kept_branch}`])) return { ok: false, error: 'branch_gone' }
  clearOldCopies(d.dataDir, now)
  const stamp = stampOf(now)
  const branch = `weevils-reapply/${stamp}`
  const wt = path.join(d.dataDir, 'reapply', stamp)
  fs.mkdirSync(path.dirname(wt), { recursive: true })
  // A clone at the version installed: its origin is the checkout, where the branch is pushed back once it holds them.
  const drop = () => fs.rmSync(wt, { recursive: true, force: true })
  try {
    gitIn(path.dirname(wt), ['clone', '-q', d.dir, wt])
    gitIn(wt, ['checkout', '-q', '-B', branch, git(['rev-parse', 'HEAD'])])
    gitIn(wt, ['branch', '-q', '-f', s.kept_branch, `origin/${s.kept_branch}`])
  } catch {
    drop()
    return { ok: false, error: 'copy_failed' }
  }
  const recorded = SHA.test(s.kept_base ?? '') && holds(['merge-base', '--is-ancestor', s.kept_base, s.kept_branch]) ? s.kept_base : ''
  const base = recorded || tryGit(['merge-base', 'HEAD', s.kept_branch])
  const commits = base ? tryGit(['log', '--reverse', '--format=%h %s', '-n', '30', `${base}..${s.kept_branch}`]).split('\n').filter(Boolean) : []
  const facts: ReapplyFacts = { kept: s.kept_branch, base, commits, branch, dir: d.dir, updater: d.updater, version: d.version }
  const t = tr(M)
  try {
    const { id } = await d.start(wt, t.title, t.brief(facts))
    writeMemo(file, { key, at: now, branch, session: id, auto })
    return { ok: true, session: id, branch }
  } catch (e) {
    drop()
    return { ok: false, error: (e as Error).message || 'start' }
  }
}

/** The automatic try, on weevilsd's timer: at most once per set-aside. */
export async function autoReapply(d: Omit<ReapplyDeps, 'now'> & { env?: NodeJS.ProcessEnv; now?: number; upSince: number }): Promise<boolean> {
  const now = d.now ?? Date.now()
  if (!reapplyDue(d.state, { env: d.env ?? process.env, now, upSince: d.upSince, memo: readMemo(memoFile(d.dataDir)) })) return false
  const r = await startReapply({ ...d, now }, true)
  console.log(r.ok ? `[updates] your own changes set aside on ${d.state.kept_branch}: an agent brings them back (${r.branch})` : `[updates] could not start bringing back ${d.state.kept_branch}: ${r.error}`) // i18n-ignore: server log
  return r.ok
}

/** What Settings → Version says of the set-aside: an agent at it now, or the tap that tries (none on a working copy). */
export function reapplyOf(s: Record<string, string>, memo: ReapplyMemo | null, working: (session: string) => boolean): UpdateInfo['reapply'] {
  if (!keptKey(s) || !PARKED.test(s.kept_branch)) return undefined
  if (s.blocked) return { state: 'blocked' }
  if (memo && memo.key === keptKey(s) && memo.session && working(memo.session)) return { state: 'working', session: memo.session }
  return { state: 'ready' }
}
