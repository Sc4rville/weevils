import fs from 'node:fs'
import { automationSourceRoot } from './automation-workspaces.ts'
// Où range-t-on une session ? Étage déterministe du classement : dossier → repo → famille de repos.

import os from 'node:os'
import path from 'node:path'
import { tr } from './i18n.ts'
import { macGuarded } from './platform.ts'
import M from './i18n/projects.ts'

export interface Placement {
  projectId: string
  projectName: string
  kind: 'repo' | 'invented'
  repo: string | null
}

/** Projet des sessions hors de tout repo : id stable, nom affiché selon la langue (projectLabel). */
export const MISC = 'divers' // i18n-ignore : identifiant, jamais affiché tel quel

/** Nom affiché d'un projet : les ids réservés (divers, general) ont un libellé dans la langue de l'utilisateur, les autres sont leur nom. */
export const projectLabel = (id: string) => (id === MISC ? tr(M).misc : id === 'general' ? tr(M).general : id)

/** shop-api, shop-web → shop ; blog → blog. */
export function familyOf(repo: string): string {
  return (repo.split(/[-_.]/)[0] || repo).toLowerCase()
}

/** Folders a session may run in that are never the person's project: a test run or a scratch copy in a temporary
 *  folder (Linux and macOS alike). A git repository found there is not filed as a project. */
export const THROWAWAY = /^(\/tmp|\/var\/tmp|\/private\/tmp|\/var\/folders|\/private\/var\/folders)(\/|$)/

export interface PlaceOptions {
  /** Look for the git repository the folder is in when it is outside every root (default: yes). */
  git?: boolean
  /** The person's home: never a project itself, even when it is a git repository (dotfiles). */
  home?: string
  /** Folders whose repositories are never projects (default THROWAWAY). */
  skip?: RegExp
  /** The system (default this one's): on a Mac, folders it guards are never looked into (macGuarded). */
  platform?: NodeJS.Platform
}

/** The project of a repository: its name on GitHub (origin), else its folder's; its parts fold into one product. A git
 *  worktree is never a project of its own (2026-12-02: two test checkouts of weevils, ~/projects/e2e-signin-new and
 *  -old, showed up as a project « e2e » in the side bar): it is its main repository's, by that one's origin or folder. */
export const productOf = (dir: string, folder = path.basename(dir)) => {
  const origin = cachedOrigin(dir)
  const main = origin ? null : worktreeOf(dir)
  return familyOf(origin ? origin.split('/').pop()! : main ? path.basename(main) : folder)
}

/** The main repository folder of a git worktree (its `.git` is a file pointing into <main>/.git/worktrees/<name>);
 *  null for anything else (a repository of its own, a submodule, no repository). */
export function worktreeOf(dir: string): string | null {
  // A folder macOS guards (~/Documents/X…) is never looked into on weevils' own (a prompt naming weevils): no worktree.
  if (macGuarded(dir)) return null
  try {
    const git = path.join(dir, '.git')
    if (!fs.statSync(git).isFile()) return null
    const to = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(git, 'utf8'))?.[1]?.trim()
    if (!to) return null
    const m = /^(.+?)[\\/]\.git[\\/]worktrees[\\/][^\\/]+[\\/]?$/.exec(path.resolve(dir, to))
    return m ? m[1] : null
  } catch {
    return null
  }
}

/**
 * Where a session goes, from its working folder (2026-11-30): its git repository and that repository's GitHub name.
 * Inside a root (~/projects…) the first folder is the repo, as before; outside every root (a Mac's Documents, Desktop,
 * Developer, a capitalised Projects) the folder's own git repository is looked up its parents. A folder in no repo
 * is never a project: MISC, the side bar's strip of loose conversations.
 */
export function place(cwd: string, roots: string[], o: PlaceOptions = {}): Placement {
  if (cwd) {
    for(const root of roots){
      const source=automationSourceRoot(root)
      if(!source)continue
      const rel=path.relative(source,cwd)
      if(rel.startsWith('..')||path.isAbsolute(rel))continue
      const repo=rel.split(path.sep)[0]
      if(!repo)continue
      try{
        const m=JSON.parse(fs.readFileSync(path.join(source,repo,'automation.json'),'utf8'))
        if(m.kind==='automation'&&repo===`auto-${m.id}`)return {projectId:repo,projectName:repo,kind:'repo',repo}
      }catch{}
    }
    for (const root of roots) {
      const rel = path.relative(root, cwd)
      if (rel.startsWith('..') || path.isAbsolute(rel)) continue
      // On saute les dossiers cachés (.archive/shop → shop).
      const segs = rel.split(path.sep)
      const at = segs.findIndex((seg) => seg && !seg.startsWith('.'))
      if (at >= 0) {
        const repo = segs[at]
        const fam = productOf(path.join(root, ...segs.slice(0, at + 1)), repo)
        return { projectId: fam, projectName: fam, kind: 'repo', repo }
      }
      return { projectId: MISC, projectName: projectLabel(MISC), kind: 'invented', repo: null }
    }
    const found = o.git === false ? null : repoAt(cwd, o)
    if (found) return { projectId: found.project, projectName: found.project, kind: 'repo', repo: found.repo }
  }
  return { projectId: MISC, projectName: projectLabel(MISC), kind: 'invented', repo: null }
}

/** A repository found outside every root: its top folder, the name weevils gives it (its folder's, made safe), and
 *  its product (its GitHub name's family). */
export interface FoundRepo { top: string; repo: string; project: string }

const TTL = 60_000
const found = new Map<string, { at: number; v: FoundRepo | null }>()
const origins = new Map<string, { at: number; v: string | undefined }>()
/** Repositories met outside the roots, by the name weevils gives them: their folder (files, a new conversation). */
const outside = new Map<string, string>()

function cachedOrigin(dir: string): string | undefined {
  const c = origins.get(dir)
  if (c && Date.now() - c.at < TTL) return c.v
  if (origins.size > 4000) origins.clear()
  const v = originOf(dir)
  origins.set(dir, { at: Date.now(), v })
  return v
}

/** The git repository `cwd` is in, looked up its parents; null when there is none, when it is the home folder itself
 *  (a dotfiles repository is no project) or when it sits in a temporary folder. Read again after a minute. */
export function repoAt(cwd: string, o: Omit<PlaceOptions, 'git'> = {}): FoundRepo | null {
  const start = path.resolve(cwd)
  if ((o.skip ?? THROWAWAY).test(start)) return null
  const c = found.get(start)
  if (c && Date.now() - c.at < TTL) return c.v
  if (found.size > 4000) found.clear()
  const home = path.resolve(o.home ?? os.homedir())
  let v: FoundRepo | null = null
  // A folder macOS guards (Documents, Desktop, iCloud Drive…): never looked into on weevils' own (each look would put
  // up a « node would like to access… » prompt). Its first folder there is taken as the repository, by its name.
  if (macGuarded(start, o.platform ?? process.platform, home)) {
    // The first folder under Documents, Desktop… (or under a volume); none in ~/Library.
    const vol = /^\/Volumes\/[^/]+\/[^/]+/.exec(start)?.[0]
    const segs = path.relative(home, start).split(path.sep)
    const dir = vol ?? (segs[0] !== 'Library' && segs[1] ? path.join(home, segs[0], segs[1]) : '')
    if (dir) {
      const repo = path.basename(dir).replace(/[^\w.@+-]+/g, '-').replace(/^[.-]+/, '') || 'repo'
      v = { top: dir, repo, project: familyOf(repo) }
      outside.set(repo, dir)
    }
    found.set(start, { at: Date.now(), v })
    return v
  }
  for (let dir = start; ; ) {
    if (dir === home) break
    const parent = path.dirname(dir)
    if (parent === dir) break
    if (fs.existsSync(path.join(dir, '.git'))) {
      const folder = path.basename(dir)
      const repo = folder.replace(/[^\w.@+-]+/g, '-').replace(/^[.-]+/, '') || 'repo'
      v = { top: dir, repo, project: productOf(dir, repo) }
      outside.set(repo, dir)
      break
    }
    dir = parent
  }
  found.set(start, { at: Date.now(), v })
  return v
}

/** The folder of a repository met outside the roots, by the name place() gave it. */
export const outsideRepo = (repo: string) => outside.get(repo)
/** Every repository met outside the roots so far, by name. */
export const outsideRepos = () => [...outside.keys()]

/** A folder an automation works in (auto-<its id>): it belongs to autonomous, never to Projects. */
export const isAutomationFolder = (name: string) => /^auto-[0-9a-f]{10}$/.test(name)

/** The GitHub (or other) repo a git folder pushes to, « owner/name », from its origin; a worktree reads its main
 *  repo's config. undefined: not a git folder; '' a git folder with no origin. */
export function originOf(dir: string): string | undefined {
  // A folder macOS guards: counted as a repository named by its folder, its origin unknown, never read (no prompt).
  if (macGuarded(dir)) return ''
  let git = path.join(dir, '.git')
  try {
    if (fs.statSync(git).isFile()) {
      const to = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(git, 'utf8'))?.[1]?.trim()
      if (!to) return undefined
      git = path.resolve(dir, to)
      try { git = path.resolve(git, fs.readFileSync(path.join(git, 'commondir'), 'utf8').trim()) } catch { /* a plain gitdir link */ }
    }
    const config = fs.readFileSync(path.join(git, 'config'), 'utf8')
    const url = /\[remote "origin"\][^[]*?\burl\s*=\s*(\S+)/.exec(config)?.[1] ?? ''
    return url.replace(/\.git$/, '').replace(/\/+$/, '').split(/[/:]/).slice(-2).join('/').toLowerCase()
  } catch {
    return undefined
  }
}

export interface MotherRepo { id: string; name: string; repos: string[] }

/** Your factory's Projects (2026-11-23): one band per product, its mother repo, never one per folder. A folder counts
 *  only if it is a git repo; its worktrees and clones (the same origin) and its parts (« <product>-<part> », as the
 *  side bar already groups them, familyOf) fold into it; an automation's folders never count. A folder macOS guards counts by its name, never opened (originOf). */
export function motherRepos(folders: { name: string; dir: string }[]): MotherRepo[] {
  const byFamily = new Map<string, MotherRepo>()
  for (const f of folders) {
    if (isAutomationFolder(f.name)) continue
    const origin = originOf(f.dir)
    if (origin === undefined) continue
    const main = origin ? null : worktreeOf(f.dir)
    const id = familyOf(origin ? origin.split('/').pop()! : main ? path.basename(main) : f.name)
    const m = byFamily.get(id) ?? { id, name: id, repos: [] }
    m.repos.push(f.name)
    byFamily.set(id, m)
  }
  for (const m of byFamily.values()) m.repos.sort((a, b) => Number(b === m.id) - Number(a === m.id) || a.length - b.length || a.localeCompare(b))
  return [...byFamily.values()].sort((a, b) => a.name.localeCompare(b.name))
}
