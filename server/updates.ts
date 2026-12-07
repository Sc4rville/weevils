// What the app shows about this weevils' version and its updates (docs/updates.md), and the taps it allows.
//
// Read: ~/.local/share/weevils/update.json, written by server/weevils-update only (a flat object, every value a
// string). Before that file exists (an install older than it, a dev checkout), the version is the checkout's commit.
// Taps: « Update now » and « Go back » leave a request file (update.request) and start weevils-update through its own
// service (systemd, launchd), so the run outlives weevilsd's restart during the install; with no service manager, a
// detached process. The mode (auto, ask, off) and the channel are settings in ~/.config/weevils/env.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR, HOME } from './config.ts'
import { writeConfig } from './setup.ts'
import { versionLabel, type UpdateBlocked, type UpdateChannel, type UpdateInfo, type UpdateMode, type VersionBrief, type VersionRef } from '../shared/updates.ts'

const APP_DIR = path.resolve(import.meta.dirname, '..')
const STATE = () => path.join(DATA_DIR, 'update.json')
const REQUEST = () => path.join(DATA_DIR, 'update.request')
/** A request older than this is taken as lost (the run never came): the app offers the tap again. */
const REQUEST_TTL_MS = 15 * 60_000

/** update.json as weevils-update writes it: flat, strings only. Anything else reads as nothing. */
export function readState(file = STATE()): Record<string, string> {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!j || typeof j !== 'object' || Array.isArray(j)) return {}
    return Object.fromEntries(Object.entries(j).filter((e): e is [string, string] => typeof e[1] === 'string'))
  } catch {
    return {}
  }
}

export function modeFrom(env: NodeJS.ProcessEnv = process.env): UpdateMode {
  const m = env.WEEVILS_UPDATE_MODE
  if (m === 'auto' || m === 'ask' || m === 'off') return m
  return env.WEEVILS_AUTO_UPDATE === '0' ? 'off' : 'auto'
}
export const channelFrom = (env: NodeJS.ProcessEnv = process.env): UpdateChannel => (env.WEEVILS_CHANNEL === 'edge' ? 'edge' : 'stable')

const SHA = /^[0-9a-f]{7,40}$/
const VERSION = /^v\d{1,4}\.\d{1,4}\.\d{1,4}$/
const commitTimes = new Map<string, number | undefined>()
function git(args: string[], dir = APP_DIR): string {
  try {
    return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}
/** When a commit was made (ms), from the checkout; cached, a commit never changes. */
function commitTime(sha: string, dir: string): number | undefined {
  if (!commitTimes.has(sha)) {
    const s = Number(git(['log', '-1', '--format=%ct', sha], dir))
    commitTimes.set(sha, Number.isFinite(s) && s > 0 ? s * 1000 : undefined)
  }
  return commitTimes.get(sha)
}
function ref(sha: string | undefined, version: string | undefined, dir: string): VersionRef | null {
  if (!sha || !SHA.test(sha)) return null
  return { sha, ...(version && VERSION.test(version) ? { version } : {}), ...(commitTime(sha, dir) ? { at: commitTime(sha, dir) } : {}) }
}


export interface UpdatesDeps {
  state?: () => Record<string, string>
  env?: NodeJS.ProcessEnv
  dir?: string
  now?: () => number
}

/** Everything Settings → Version shows. */
export function updateInfo(d: UpdatesDeps = {}): UpdateInfo {
  const s = (d.state ?? readState)()
  const env = d.env ?? process.env
  const dir = d.dir ?? APP_DIR
  const now = (d.now ?? Date.now)()
  // Before weevils-update wrote anything: the checkout's own commit, and its release tag when it has one.
  const head = s.current_sha ? '' : git(['rev-parse', 'HEAD'], dir)
  const tag = head ? git(['tag', '--points-at', head, '--list', 'v*'], dir).split('\n').filter((t) => VERSION.test(t)).sort().at(-1) : undefined
  const current = ref(s.current_sha || head, s.current_sha ? s.current_version : tag, dir)
  const blocked = (['worktree', 'branch', 'nokey'] as const).find((b) => b === s.blocked) as UpdateBlocked | undefined
  let request: UpdateInfo['request']
  try {
    const st = fs.statSync(REQUEST())
    if (now - st.mtimeMs < REQUEST_TTL_MS) request = fs.readFileSync(REQUEST(), 'utf8').startsWith('previous') ? 'previous' : 'now'
  } catch {
    /* none */
  }
  const last = s.last_outcome && ['updated', 'set-aside', 'rolled-back', 'went-back', 'waiting'].includes(s.last_outcome)
    ? { outcome: s.last_outcome as NonNullable<UpdateInfo['last']>['outcome'], at: Number(s.last_at) * 1000 || 0, ...(ref(s.last_to, undefined, dir) ? { to: ref(s.last_to, undefined, dir)! } : {}) }
    : undefined
  return {
    channel: channelFrom(env),
    mode: modeFrom(env),
    current,
    previous: s.previous_head ? ref(s.previous_sha || s.previous_head, s.previous_version, dir) : null,
    ready: modeFrom(env) === 'ask' && s.ready_sha && s.ready_sha !== current?.sha ? ref(s.ready_sha, s.ready_version, dir) : null,
    ...(blocked ? { blocked } : {}),
    ...(s.kept_branch ? { kept: { branch: s.kept_branch, title: s.kept_title ?? '', at: Number(s.kept_at) * 1000 || 0 } } : {}),
    ...(last ? { last } : {}),
    ...(request ? { request } : {}),
    ...(Number(s.checked_at) ? { checkedAt: Number(s.checked_at) * 1000 } : {}),
  }
}

/** The short line of the settings band: « 0.4 », or an edge commit's short id; with « ready » when one waits. */
export function versionBrief(i: UpdateInfo): VersionBrief | undefined {
  if (!i.current) return undefined
  return { label: versionLabel(i.current.version) ?? i.current.sha.slice(0, 7), ...(i.ready ? { ready: true } : {}) }
}

/** The same for every snapshot: worked out again only when update.json or the settings changed, or after a minute. */
let briefCache: { key: string; at: number; brief: VersionBrief | undefined } | undefined
export function cachedBrief(now = Date.now()): VersionBrief | undefined {
  let mtime = 0
  try { mtime = fs.statSync(STATE()).mtimeMs } catch { /* none yet */ }
  const key = `${mtime}:${modeFrom()}:${channelFrom()}`
  if (!briefCache || briefCache.key !== key || now - briefCache.at > 60_000) briefCache = { key, at: now, brief: versionBrief(updateInfo()) }
  return briefCache.brief
}

/** Mode from Settings; the older on/off setting follows, for an updater older than this one. */
export function setMode(mode: UpdateMode) {
  writeConfig({ WEEVILS_UPDATE_MODE: mode, WEEVILS_AUTO_UPDATE: mode === 'off' ? '0' : '1' })
}

export interface Kick {
  /** Starts the updater's own service; false when there is none to start. */
  service: () => boolean
  /** Starts weevils-update itself, detached from weevilsd. */
  detached: () => void
}
function updaterPath() {
  const installed = path.join(HOME, '.local', 'bin', 'weevils-update')
  return fs.existsSync(installed) ? installed : path.join(APP_DIR, 'server', 'weevils-update')
}
export const systemKick: Kick = {
  service: () => {
    try {
      if (process.platform === 'darwin') {
        const uid = process.getuid?.() ?? 0
        execFileSync('launchctl', ['kickstart', `gui/${uid}/com.github.sc4rville.weevils-update`], { stdio: 'ignore', timeout: 10_000 })
      } else execFileSync('systemctl', ['--user', 'start', '--no-block', 'weevils-update.service'], { stdio: 'ignore', timeout: 10_000 })
      return true
    } catch {
      return false
    }
  },
  detached: () => {
    const p = spawn(updaterPath(), [], { detached: true, stdio: 'ignore' })
    p.on('error', () => undefined)
    p.unref()
  },
}

/** « Update now » or « Go back »: the request, then the updater. Refused when there is nothing to do. */
export function request(what: 'now' | 'previous', kick: Kick = systemKick, info: UpdateInfo = updateInfo()): { ok: boolean; error?: string } {
  if (what === 'previous' && !info.previous) return { ok: false, error: 'no_previous' }
  if (info.blocked === 'worktree' || info.blocked === 'branch') return { ok: false, error: 'working_copy' }
  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.writeFileSync(REQUEST(), `${what}\n`, { mode: 0o600 })
  if (!kick.service()) kick.detached()
  return { ok: true }
}

/** GET /api/health: this process and the build it serves, for the updater's health check (local callers only). */
const STARTED_AT = Date.now()
export function health(dist: string) {
  let commit: string | undefined
  try {
    commit = JSON.parse(fs.readFileSync(path.join(dist, 'build.json'), 'utf8')).commit
  } catch {
    /* a dev server */
  }
  return { ok: true, startedAt: STARTED_AT, pid: process.pid, ...(commit ? { commit } : {}) }
}
