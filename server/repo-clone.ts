// A project's repository brought to a machine of the pool that does not hold it yet (server/machine-pick.ts): the main
// machine is saturated, another is free but has no clone, so the free one clones it from its origin and the new
// session starts there instead of piling onto the busy one (2026-12-02). Nothing travels between the machines but the
// origin's address: the clone comes from GitHub (or wherever the origin is) with that machine's own git credentials.
//
// - originOf: the origin of a repository here, only when it is a real remote address (bring.ts cloneable).
// - cloneHere: on the machine that takes the session (POST /api/repos/clone): an existing clone of the same origin in
//   a project root is used as it is; otherwise a partial clone (blobs fetched as needed: seconds, not minutes) into
//   the projects folder under the repo's name. A folder of that name that is another repository is never touched.
//   A clone that fails or takes too long leaves nothing behind, and the caller places the session elsewhere.

import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { cloneable, findClone, safeUrl, sameRepo, type PlaceDeps } from './bring.ts'

/** A clone longer than this is given up (the session then starts on a machine that holds the repo). */
export const CLONE_TIMEOUT_MS = 150_000

const REPO_NAME = /^[\w.@+-]{1,100}$/

export type Git = (args: string[], o?: { cwd?: string; timeout?: number }) => Promise<{ ok: boolean; out: string }>

export const realGit: Git = (args, o = {}) =>
  new Promise((resolve) =>
    execFile('git', args, {
      cwd: o.cwd,
      timeout: o.timeout ?? 30_000,
      killSignal: 'SIGKILL',
      // Never a prompt: a private repository this machine cannot read fails at once, it does not wait.
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: 'https:ssh:git', GIT_SSH_COMMAND: 'ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new' },
    }, (e, out, err) => resolve({ ok: !e, out: String(out || err || (e as Error | null)?.message || '').trim() })),
  )

/** The origin of the repository in `dir`, when it is a real remote address; null otherwise (no origin, a local path). */
export async function originOf(dir: string, git: Git = realGit): Promise<string | null> {
  const r = await git(['-C', dir, 'remote', 'get-url', 'origin'], { timeout: 5000 })
  const url = r.ok ? r.out.split('\n')[0].trim() : ''
  return url && cloneable(url) ? url : null
}

export interface CloneDeps {
  projectsDir: string
  roots: string[]
  git?: Git
  timeoutMs?: number
}

export class CloneError extends Error {
  readonly status: number
  constructor(message: string, status = 409) {
    super(message)
    this.status = status
  }
}

/** Brings `origin` here as `name`; resolves to the repo's folder name here (the one a session is started with). */
export async function cloneHere(origin: string, name: string, d: CloneDeps): Promise<{ repo: string; cloned: boolean }> {
  if (!cloneable(origin)) throw new CloneError('not a remote address', 400) // i18n-ignore: machine-to-machine answer
  if (!REPO_NAME.test(name) || name.startsWith('.')) throw new CloneError('bad repo name', 400) // i18n-ignore: machine-to-machine answer
  const git = d.git ?? realGit
  // Already here under its own name, or under another one: used as it is, never cloned twice.
  const own = d.roots.map((r) => path.join(r, name)).find((p) => fs.existsSync(path.join(p, '.git')))
  if (own) {
    const o = await git(['-C', own, 'remote', 'get-url', 'origin'], { timeout: 5000 })
    if (o.ok && sameRepo(o.out, origin)) return { repo: name, cloned: false }
  }
  const placeGit: PlaceDeps['git'] = (args, cwd) => git(args, { cwd, timeout: 5000 })
  const found = await findClone(origin, { home: '', projectsDir: d.projectsDir, roots: d.roots, claudeDir: '', codexDir: '', git: placeGit })
  if (found) return { repo: path.basename(found), cloned: false }
  const to = path.join(d.projectsDir, name)
  if (fs.existsSync(to)) throw new CloneError(`${name} already exists here and is another folder`) // i18n-ignore: machine-to-machine answer
  fs.mkdirSync(d.projectsDir, { recursive: true })
  const r = await git(['clone', '--quiet', '--filter=blob:none', '--', origin, to], { timeout: d.timeoutMs ?? CLONE_TIMEOUT_MS })
  if (!r.ok) {
    fs.rmSync(to, { recursive: true, force: true })
    const last = (r.out.split('\n').pop() ?? '').replace(/\/\/[^@/\s]+@/g, '//').slice(0, 200)
    throw new CloneError(`clone of ${safeUrl(origin)} failed: ${last}`) // i18n-ignore: machine-to-machine answer
  }
  return { repo: name, cloned: true }
}
