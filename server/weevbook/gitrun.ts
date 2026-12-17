// One git command, as the weevbook's sync and checkpoints run it (docs/spec/03-sync-and-lease.md, 04-resume.md): never
// a prompt, English messages, a time limit, and nothing of the caller's own git environment (a GIT_DIR or an index
// that would point the command at the user's repository by accident).

import { execFile } from 'node:child_process'
import fs from 'node:fs'
import type { GitResult, GitRunner } from './lease.ts'

/** Variables that would make a command act on another repository or index than the one it names. */
const INHERITED = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR', 'GIT_NAMESPACE', 'GIT_PREFIX']

export interface RunOptions {
  cwd?: string
  env?: Record<string, string>
  input?: string | Buffer
  /** Killed after this long (ms): the answer is then a failure, code 124. */
  timeoutMs?: number
  /** Bytes, not text (cat-file of a binary blob). */
  buffer?: boolean
}

export function runGit(args: readonly string[], o: RunOptions = {}): Promise<GitResult> {
  return new Promise((resolve) => {
    const env: Record<string, string | undefined> = { ...process.env }
    for (const k of INHERITED) delete env[k]
    Object.assign(env, { LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' }, o.env)
    const child = execFile('git', [...args], { cwd: o.cwd, env, maxBuffer: 1 << 30, timeout: o.timeoutMs ?? 120_000, killSignal: 'SIGKILL' }, (err, stdout, stderr) => {
      const e = err as (NodeJS.ErrnoException & { killed?: boolean; code?: unknown }) | null
      const code = !e ? 0 : e.killed ? 124 : typeof e.code === 'number' ? e.code : 1
      resolve({ code, stdout: String(stdout), stderr: e?.killed ? `timed out after ${o.timeoutMs ?? 120_000} ms` : String(stderr) }) // i18n-ignore: a log line
    })
    child.stdin?.on('error', () => undefined)
    child.stdin?.end(o.input)
  })
}

/** The same, throwing on a failure: for commands that must work (plumbing in a repository weevils owns). */
export async function gitOk(args: readonly string[], o: RunOptions = {}): Promise<string> {
  const r = await runGit(args, o)
  if (r.code !== 0) throw new Error(`git ${args.find((a) => !a.startsWith('-')) ?? args[0]}: ${(r.stderr || r.stdout).trim().split('\n').slice(-2).join(' ')}`) // i18n-ignore: git's own error, for the log
  return r.stdout
}

/** ssh as the hub uses it: never a question, a short wait to connect, one connection kept a moment for the next push. */
export function sshCommand(controlDir?: string): string {
  const base = 'ssh -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=15 -o ServerAliveCountMax=2'
  return controlDir ? `${base} -o ControlMaster=auto -o ControlPersist=120 -o ControlPath=${controlDir}/hub-ssh-%C` : base
}

/**
 * The runner LeaseClient takes (lease.ts), in the weevbook's repository: network commands (fetch, push, ls-remote)
 * get the hub's ssh and `netMs`, the others `localMs`.
 */
export function hubRunner(gitDir: string, o: { ssh?: string; netMs?: number; localMs?: number } = {}): GitRunner {
  return (args, opts = {}) => {
    const net = args[0] === 'push' || args[0] === 'fetch' || args[0] === 'ls-remote'
    return runGit(['--git-dir', gitDir, ...args], {
      env: { ...(o.ssh ? { GIT_SSH_COMMAND: o.ssh } : {}), ...opts.env },
      input: opts.input,
      timeoutMs: net ? (o.netMs ?? 60_000) : (o.localMs ?? 60_000),
    })
  }
}

/**
 * `git gc --auto` of one of weevils' own repositories (the weevbook, the hub), gently. With git's defaults a repack
 * uses every core at full priority: on a laptop with a weevbook of a few GB, that made the fans spin and the machine
 * lag (seen on a Mac, 2026-11-22). Here: one core (pack.threads=1), a small delta window, the lowest priority (macOS:
 * `taskpolicy -b`, its background class: efficiency cores, throttled disk; elsewhere `nice -n 19`), and at most once an
 * hour per repository. git still decides whether there is anything to do, and does it detached, in the background.
 */
export const GC_EVERY = 60 * 60_000
const lastGc = new Map<string, number>()

/** The command line of a gentle gc: [program, ...arguments]. */
export function gentleGcCommand(platform: NodeJS.Platform = process.platform, taskpolicy = fs.existsSync('/usr/sbin/taskpolicy')): string[] {
  const gc = ['git', '-c', 'pack.threads=1', '-c', 'pack.windowMemory=64m', '-c', 'gc.autoDetach=true', 'gc', '--auto', '--quiet']
  if (platform === 'darwin' && taskpolicy) return ['/usr/sbin/taskpolicy', '-b', ...gc]
  if (platform === 'win32') return gc
  return ['nice', '-n', '19', ...gc]
}

/** A gentle `git gc --auto` of `gitDir` (above); false when it was skipped (one ran less than GC_EVERY ago). */
export function gentleGc(gitDir: string, o: { now?: number; command?: string[] } = {}): Promise<boolean> {
  const now = o.now ?? Date.now()
  if (now - (lastGc.get(gitDir) ?? -Infinity) < GC_EVERY) return Promise.resolve(false)
  lastGc.set(gitDir, now)
  const [cmd, ...args] = o.command ?? gentleGcCommand()
  const env: Record<string, string | undefined> = { ...process.env }
  for (const k of INHERITED) delete env[k]
  Object.assign(env, { GIT_DIR: gitDir, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0' })
  return new Promise((resolve) => {
    execFile(cmd, args, { env, timeout: 10 * 60_000, killSignal: 'SIGKILL' }, () => resolve(true))
  })
}

/**
 * How long git keeps an unreachable loose object before `gc --auto` prunes it, in the repositories weevils owns (the
 * weevbook, the hub). git's default is two weeks; every thread commit leaves the previous journal, thread.md and raw
 * segment unreachable once main moves on, and on a busy machine that piled up to millions of loose files (17 Dec audit:
 * 6.3 GB in the hub). A day is still far longer than any write takes from its first object to its ref.
 */
export const PRUNE_EXPIRE = '1.day'

/** A setting of one of weevils' own repositories, written only when it differs; never throws (a repository busy with
 *  another writer of its config keeps its old value until the next time). False when it could not be set. */
export async function ensureConfig(gitDir: string, key: string, value: string): Promise<boolean> {
  const cur = await runGit(['--git-dir', gitDir, 'config', '--get', key], { timeoutMs: 10_000 })
  if (cur.code === 0 && cur.stdout.trim() === value) return true
  const set = await runGit(['--git-dir', gitDir, 'config', key, value], { timeoutMs: 10_000 })
  return set.code === 0
}
