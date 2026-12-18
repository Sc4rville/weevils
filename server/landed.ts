// Is a commit really there? Landed on a branch that ships, and, for weevils' own code, in what this install serves.
//
// Why (2026-12-13, r1166): sessions said « live on next » for work that sat on a side branch (next-ui) and never
// reached next, and work that did reach next waited days for the install to rebuild and restart. A claim of « done »
// that names a commit is now checked against git, not taken on trust:
//   1. landed: the commit is an ancestor of a branch that ships (server/ledger-evidence.ts shippedRefs: the default
//      branch, next where the repository keeps one, the main checkout's own branch, WEEVILS_SHIPPED_BRANCHES);
//   2. served, only for the repository this install runs from: a change to the app (src/, next/, shared/, public/) is in
//      both built apps (dist/build.json, next/dist/build.json), a change to the server (server/, shared/) is in the
//      commit weevilsd started from. A docs-only commit needs nothing more.
// `weevils landed <commit>` prints it; `weevils ask done` with a commit in its note is refused while it is not true
// (server/boss-ledger-http.ts).

import { execFile, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { shippedRefs } from './ledger-evidence.ts'

type Git = (dir: string, args: string[]) => Promise<string | null>
const gitOut: Git = (dir, args) =>
  new Promise((resolve) => execFile('git', ['-C', dir, ...args], { timeout: 20_000, maxBuffer: 4 * 1024 * 1024 }, (e, out) => resolve(e ? null : String(out))))

const APP_DIR = path.resolve(import.meta.dirname, '..')

/** The commit this weevilsd started from (its server code), read once at start. */
export const SERVER_COMMIT = (() => {
  try {
    return execFileSync('git', ['-C', APP_DIR, 'rev-parse', 'HEAD'], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
})()

export type Part = 'app' | 'server'

export interface Install {
  /** The checkout this install runs from. */
  root: string
  /** The built apps it serves, each with its build.json (written by the build: vite.config.ts, next/vite.config.ts). */
  builds: string[]
  /** The commit weevilsd started from. */
  serverCommit: string
}

export interface Landed {
  /** The full hash, when the repository knows the commit. */
  sha?: string
  /** The branch that ships and holds it; none: it waits on a side branch. */
  on?: string
  /** Only for the install's own repository: the parts the commit changes, and those this install does not serve yet. */
  served?: { needs: Part[]; missing: Part[]; web?: { classic?: boolean; next?: boolean } }
}

export const thisInstall = (): Install => ({
  root: APP_DIR,
  builds: [path.join(APP_DIR, 'dist'), path.join(APP_DIR, 'next', 'dist')],
  serverCommit: SERVER_COMMIT,
})

/** The parts of the install a change to these files reaches. */
export const partsOf = (files: string[]): Part[] => {
  const parts = new Set<Part>()
  for (const f of files) {
    if (/^(src|next|shared|public)\//.test(f) || f === 'index.html' || f === 'vite.config.ts') parts.add('app')
    if (/^(server|shared)\//.test(f)) parts.add('server')
  }
  return (['app', 'server'] as Part[]).filter((p) => parts.has(p))
}

const buildCommit = (dir: string) => {
  try {
    const c = JSON.parse(fs.readFileSync(path.join(dir, 'build.json'), 'utf8')).commit
    return typeof c === 'string' && /^[0-9a-f]{7,64}$/.test(c) ? c : ''
  } catch {
    return ''
  }
}

// The two UIs import common code from src/. Narrow a mixed change to Next only
// when the only other web files are translations used exclusively by Next.
// Failure to establish ownership leaves both builds required.
async function nextOnly(files: string[], cwd: string, sha: string, git: Git): Promise<boolean> {
  if (!files.some(f => f.startsWith('next/'))) return false
  for (const f of files) {
    if (f.startsWith('next/') || !partsOf([f]).includes('app')) continue
    if (!/^src\/i18n\/[\w.-]+\.ts$/.test(f)) return false
    const name = path.basename(f, '.ts')
    const matches = await git(cwd, ['grep', '--threads=1', '-l', '-F', '-e', '/' + name, sha, '--', 'src', 'next/src'])
    const paths = matches?.split('\n').map(line => line.slice(sha.length + 1)).filter(Boolean)
    if (!paths?.some(p => p.startsWith('next/src/')) || paths.some(p => p.startsWith('src/') && p !== f)) return false
  }
  return true
}

/** Where a commit stands in the repository holding `cwd`. */
export async function landedState(cwd: string, commit: string, o: { git?: Git; extra?: string[]; install?: Install | null; scopeWeb?: boolean } = {}): Promise<Landed> {
  const git = o.git ?? gitOut
  if (!/^[0-9a-f]{7,64}$/i.test(commit)) return {}
  const sha = (await git(cwd, ['rev-parse', '-q', '--verify', `${commit.toLowerCase()}^{commit}`]))?.trim()
  if (!sha) return {}
  const has = async (tip: string) => !!tip && (await git(cwd, ['merge-base', '--is-ancestor', sha, tip])) !== null
  let on: string | undefined
  for (const [ref, branch] of await shippedRefs(cwd, o.extra, git)) {
    if (await has(ref)) { on = branch; break }
  }
  const out: Landed = { sha, ...(on ? { on } : {}) }
  const install = o.install === undefined ? thisInstall() : o.install
  if (!install) return out
  const common = async (d: string) => (await git(d, ['rev-parse', '--path-format=absolute', '--git-common-dir']))?.trim()
  const mine = await common(cwd)
  if (!mine || mine !== (await common(install.root))) return out
  const changed = await git(cwd, ['show', '--format=', '--name-only', '--no-renames', ...(o.scopeWeb ? ['--diff-merges=first-parent'] : []), sha])
  if (changed === null && o.scopeWeb) return out
  const files = (changed ?? '').split('\n').map(f => f.trim()).filter(f => f && (!o.scopeWeb || !/\.(test|spec)\.[cm]?[jt]sx?$/.test(f)))
  const needs = partsOf(files)
  const missing: Part[] = []
  let web: { classic?: boolean; next?: boolean } | undefined
  if (needs.includes('app')) {
    if (o.scopeWeb) {
      // Identify the directories by their installation paths, never array order,
      // the checked-out branch or the classic commit reported by /api/health.
      const built = async (relative: string) => {
        const dir = install.builds.find(d => path.resolve(d) === path.resolve(install.root, relative))
        return !!dir && await has(buildCommit(dir))
      }
      web = { next: await built('next/dist') }
      if (!await nextOnly(files, cwd, sha, git)) web.classic = await built('dist')
      if (Object.values(web).includes(false)) missing.push('app')
    } else {
      const tips = install.builds.map(buildCommit)
      let ok = tips.length > 0
      for (const t of tips) if (!(await has(t))) ok = false
      if (!ok) missing.push('app')
    }
  }
  if (needs.includes('server') && !(await has(install.serverCommit))) missing.push('server')
  out.served = { needs, missing, ...(web ? { web } : {}) }
  return out
}

/** Nothing is missing: on a branch that ships, and served where that is checked. */
export const isThere = (l: Landed) => !!l.sha && !!l.on && !(l.served?.missing.length)

/** One plain sentence on what is missing, for an agent (the CLI) or a refused « done ». */
export function landedSentence(commit: string, l: Landed): string {
  const id = (l.sha ?? commit).slice(0, 8)
  if (!l.sha) return `${id} is not a commit of this repository.` // i18n-ignore : read by agents through the CLI
  if (!l.on) return `${id} is on no branch that ships (next, the default branch): it sits on a side branch and waits for a merge into next.` // i18n-ignore : read by agents through the CLI
  const m = l.served?.missing ?? []
  if (m.length) {
    const what = m.map((p) => (p === 'app' ? 'the app this install serves (rebuild: npm run build)' : 'the server this install runs (weevilsd restart)')).join(' and ') // i18n-ignore : read by agents through the CLI
    return `${id} is on ${l.on}, but not yet in ${what}.` // i18n-ignore : read by agents through the CLI
  }
  return `${id} is on ${l.on}${l.served ? ' and served by this install' : ''}.` // i18n-ignore : read by agents through the CLI
}

/** The commit ids a note names (7 to 40 hex characters, with at least one digit: not a plain word). */
export const commitsIn = (note: string): string[] =>
  [...new Set((note.match(/\b[0-9a-f]{7,40}\b/gi) ?? []).filter((t) => /\d/.test(t) && /[a-f]/i.test(t)).map((t) => t.toLowerCase()))].slice(0, 5)
