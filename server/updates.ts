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
import { lang, tr } from './i18n.ts'
import M from './i18n/updates.ts'
import type { NewItem } from './foryou.ts'
import { STUCK_WHYS, UPDATE_OUTCOMES, versionLabel, type HistoryRow, type StuckWhy, type UpdateBlocked, type UpdateChannel, type UpdateInfo, type UpdateMode, type UpdateOutcome, type UpdateQuestion, type VersionBrief, type VersionRef } from '../shared/updates.ts'
import type { InstallReport } from './link-proto.ts'
import { SERVER_COMMIT } from './landed.ts'

const APP_DIR = path.resolve(import.meta.dirname, '..')
/** When this weevilsd started (the health check's fresh process, and how long it has been up). */
export const STARTED_AT = Date.now()
const STATE = () => path.join(DATA_DIR, 'update.json')
const REQUEST = () => path.join(DATA_DIR, 'update.request')
const HISTORY = () => path.join(DATA_DIR, 'update-history.tsv')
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
  /** A real install (server/install.sh wrote its service.conf): only there is a missing update check a problem. */
  installed?: boolean
  /** Since when this weevilsd runs (ms). */
  upSince?: number
  /** Where bringing back a set-aside change stands (server/reapply.ts reapplyOf), from update.json. */
  reapply?: (s: Record<string, string>) => UpdateInfo['reapply']
  /** The history file (update-history.tsv); false: no history (the snapshot's brief, the relay's report). */
  historyFile?: string
  history?: false
}

const HOUR = 3_600_000
const DAY = 24 * HOUR
/** How long each stop may last before it counts as stuck: a network hiccup or a busy afternoon is not news. */
const STUCK_AFTER: Record<StuckWhy, number> = { unreachable: DAY, signature: DAY, manifest: DAY, missing: DAY, sideways: DAY, download: DAY, 'own-changes': DAY, nodir: DAY, failed: 3 * DAY, busy: 2 * DAY, 'no-check': 6 * HOUR }
const SERVICE_CONF = () => path.join(HOME, '.config', 'weevils', 'service.conf')
export const isInstalled = () => fs.existsSync(SERVICE_CONF())

/** Stuck or not, from what the updater recorded (docs/updates.md « Never stuck in silence »). Off is a choice, a copy
 *  being worked on says so on its own (blocked): neither is « stuck ». */
export function stuckOf(s: Record<string, string>, mode: UpdateMode, now: number, o: { installed: boolean; upSince: number }): UpdateInfo['stuck'] {
  if (mode === 'off' || s.blocked) return undefined
  const ms = (k: string) => Number(s[k]) * 1000 || 0
  // The updater runs every 25 minutes: no look at all for 6 hours means it does not run (weevilsd kicks it meanwhile).
  const looked = ms('checked_at')
  if (o.installed && now - Math.max(looked, o.upSince) > STUCK_AFTER['no-check']) return { why: 'no-check', since: looked || o.upSince }
  const p = STUCK_WHYS.find((w) => w === s.problem)
  if (p && ms('problem_since') && now - ms('problem_since') > STUCK_AFTER[p]) return { why: p, since: ms('problem_since') }
  if (ms('busy_since') && now - ms('busy_since') > STUCK_AFTER.busy) return { why: 'busy', since: ms('busy_since') }
  return undefined
}

/** Everything Settings → Version shows. */
export function updateInfo(d: UpdatesDeps = {}): UpdateInfo {
  const s = (d.state ?? readState)()
  const env = d.env ?? process.env
  const dir = d.dir ?? APP_DIR
  const now = (d.now ?? Date.now)()
  const stuck = stuckOf(s, modeFrom(env), now, { installed: d.installed ?? isInstalled(), upSince: d.upSince ?? STARTED_AT })
  // Before weevils-update wrote anything: the checkout's own commit, and its release tag when it has one.
  const head = s.current_sha ? '' : git(['rev-parse', 'HEAD'], dir)
  const tag = head ? git(['tag', '--points-at', head, '--list', 'v*'], dir).split('\n').filter((t) => VERSION.test(t)).sort().at(-1) : undefined
  const current = ref(s.current_sha || head, s.current_sha ? s.current_version : tag, dir)
  const blocked = (['worktree', 'branch', 'nokey'] as const).find((b) => b === s.blocked) as UpdateBlocked | undefined
  let request: UpdateInfo['request']
  try {
    const st = fs.statSync(REQUEST())
    if (now - st.mtimeMs < REQUEST_TTL_MS) request = /^(previous|to )/.test(fs.readFileSync(REQUEST(), 'utf8')) ? 'previous' : 'now'
  } catch {
    /* none */
  }
  const last = s.last_outcome && UPDATE_OUTCOMES.includes(s.last_outcome as UpdateOutcome)
    ? { outcome: s.last_outcome as UpdateOutcome, at: Number(s.last_at) * 1000 || 0, ...(ref(s.last_to, undefined, dir) ? { to: ref(s.last_to, undefined, dir)! } : {}) }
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
    ...(Number(s.updated_at) ? { updatedAt: Number(s.updated_at) * 1000 } : {}),
    ...(stuck ? { stuck } : {}),
    ...(s.kept_branch && d.reapply?.(s) ? { reapply: d.reapply(s) } : {}),
    ...(questionOf(s, dir) ? { question: questionOf(s, dir)! } : {}),
    ...(d.history === false ? {} : historyOf(s, dir, d.historyFile ?? HISTORY())),
  }
}

/** The question update.json holds (written by weevils-update when a version meets the person's own changes). */
export function questionOf(s: Record<string, string>, dir = APP_DIR): UpdateQuestion | undefined {
  const kind = s.ask_kind === 'apply' || s.ask_kind === 'conflict' ? s.ask_kind : undefined
  const to = kind ? ref(s.ask_sha, s.ask_version, dir) : null
  if (!kind || !to) return undefined
  return { kind, to, ...(s.ask_title ? { title: s.ask_title } : {}), since: Number(s.ask_since) * 1000 || 0, until: Number(s.ask_until) * 1000 || 0 }
}

const SHA40 = /^[0-9a-f]{40}$/
const HISTORY_ROWS = 12
/** This install's history, newest first (docs/updates.md « Your weevils, versioned »): the person's own changes on the
 *  version installed (its commits on top of it), that version itself, then the versions it ran and what it left when it
 *  went back (update-history.tsv, written by weevils-update). Each row is a version « Go back to this version » installs
 *  (weevils-update --to checks it again). */
export function historyOf(s: Record<string, string>, dir = APP_DIR, file = HISTORY()): { history?: HistoryRow[]; loose?: boolean } {
  const head = git(['rev-parse', 'HEAD'], dir)
  if (!SHA40.test(head)) return {}
  const loose = git(['status', '--porcelain', '--untracked-files=no'], dir) !== ''
  const at = (sha: string) => commitTime(sha, dir) ?? 0
  const name = (version: string | undefined, sha: string) => versionLabel(version) ?? sha.slice(0, 7)
  // The weevils version under their own changes: the one recorded, else a snapshot's own commit, else where the
  // checkout meets its branch.
  const ancestor = (a: string) => { try { execFileSync('git', ['-C', dir, 'merge-base', '--is-ancestor', a, 'HEAD'], { stdio: 'ignore', timeout: 5000 }); return true } catch { return false } }
  let base = SHA40.test(s.current_sha ?? '') && ancestor(s.current_sha) ? s.current_sha : ''
  if (!base) base = git(['log', '--format=%H %P|%s', '-n', '300'], dir).split('\n').map((l) => /^([0-9a-f]{40}) \|weevils [0-9a-f]{7,40}$/.exec(l)?.[1]).find(Boolean) ?? ''
  if (!base) base = git(['merge-base', 'HEAD', `refs/remotes/origin/${channelFrom() === 'edge' ? 'next' : 'main'}`], dir)
  const rows: HistoryRow[] = []
  if (SHA40.test(base)) {
    for (const l of git(['log', '--no-merges', '--format=%H%x09%ct%x09%s', '-n', String(HISTORY_ROWS), `${base}..HEAD`], dir).split('\n')) {
      const [sha, t, subject] = l.split('\t')
      if (SHA40.test(sha ?? '')) rows.push({ kind: 'mine', head: sha, at: Number(t) * 1000 || 0, title: subject || sha.slice(0, 7) })
    }
    const came = (Number(s.updated_at) * 1000) || at(base)
    rows.push({ kind: 'base', head: base, at: came, title: name(s.current_version, s.current_sha || base) })
  }
  let lines: string[] = []
  try { lines = fs.readFileSync(file, 'utf8').split('\n') } catch { /* none yet */ }
  for (const l of lines.reverse()) {
    const [t, kind, title, sha] = l.split('\t')
    if ((kind !== 'update' && kind !== 'left') || !SHA40.test(sha ?? '') || rows.some((r) => r.head === sha)) continue
    rows.push({ kind, head: sha, at: Number(t) * 1000 || 0, title: title || sha.slice(0, 7) })
  }
  // An install older than the history: the version before as update.json recorded it, through « Go back ».
  if (SHA40.test(s.previous_head ?? '') && !rows.some((r) => r.head === s.previous_head)) {
    rows.push({ kind: 'update', head: s.previous_head, at: at(s.previous_head), title: name(s.previous_version, s.previous_sha || s.previous_head), previous: true })
  }
  const out = rows.slice(0, HISTORY_ROWS).map((r) => (r.head === head && !loose ? { ...r, current: true as const } : r))
  return { history: out, ...(loose ? { loose } : {}) }
}

/** What the link tells the relay's operator (server/link-proto.ts InstallReport): the version, how updates go, never
 *  anything of the person's. WEEVILS_LINK_REPORT=0 keeps it to this machine. */
export function installReport(i: UpdateInfo = updateInfo({ history: false }), env: NodeJS.ProcessEnv = process.env): InstallReport | null {
  if (env.WEEVILS_LINK_REPORT === '0' || !i.current) return null
  const state: InstallReport['state'] = i.mode === 'off' ? 'off' : i.blocked ? 'blocked' : i.stuck ? 'stuck' : i.ready ? 'waiting' : 'ok'
  const why = state === 'blocked' ? i.blocked : state === 'stuck' ? i.stuck!.why : undefined
  return {
    version: i.current.version ?? i.current.sha,
    channel: i.channel,
    mode: i.mode,
    state,
    ...(why ? { why } : {}),
    ...(state === 'stuck' ? { since: i.stuck!.since } : {}),
    ...(i.updatedAt ? { updatedAt: i.updatedAt } : {}),
    ...(i.checkedAt ? { checkedAt: i.checkedAt } : {}),
  }
}

/** The short line of the settings band: « 0.4 », or an edge commit's short id; with « ready » when one waits. */
export function versionBrief(i: UpdateInfo): VersionBrief | undefined {
  if (!i.current) return undefined
  return { label: versionLabel(i.current.version) ?? i.current.sha.slice(0, 7), ...(i.ready ? { ready: true } : {}), ...(i.question ? { question: true } : {}) }
}

/** The same for every snapshot: worked out again only when update.json or the settings changed, or after a minute. */
let briefCache: { key: string; at: number; brief: VersionBrief | undefined } | undefined
export function cachedBrief(now = Date.now()): VersionBrief | undefined {
  let mtime = 0
  try { mtime = fs.statSync(STATE()).mtimeMs } catch { /* none yet */ }
  const key = `${mtime}:${modeFrom()}:${channelFrom()}`
  if (!briefCache || briefCache.key !== key || now - briefCache.at > 60_000) briefCache = { key, at: now, brief: versionBrief(updateInfo({ history: false })) }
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
/** weevils-update as the install placed it, else the checkout's own copy. */
export function updaterPath() {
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

/** What a tap asks the updater: « Update now », « Go back », or, when the person's own changes hold updates back,
 *  « Update and keep them » / « Update and drop them » (weevils-update --keep / --drop). */
export type UpdateAsk = 'now' | 'previous' | 'keep' | 'drop' | 'mine' | 'rebuild' | 'to'
export const UPDATE_ASKS: readonly UpdateAsk[] = ['now', 'previous', 'keep', 'drop', 'mine', 'rebuild', 'to']

/** « Update now », « Go back », keep or drop, the answer to a question (keep my version, rebuild), or « Go back to this
 *  version » (to, with the row's commit): the request, then the updater. Refused when there is nothing to do. */
export function request(what: UpdateAsk, kick: Kick = systemKick, info: UpdateInfo = updateInfo(), head?: string): { ok: boolean; error?: string } {
  if (what === 'previous' && !info.previous) return { ok: false, error: 'no_previous' }
  if (what === 'to' && !(head && info.history?.some((r) => r.head === head && !r.current && !r.previous))) return { ok: false, error: 'not_in_history' }
  if ((what === 'mine' || what === 'rebuild') && !info.question) return { ok: false, error: 'no_question' }
  if (info.blocked === 'worktree' || info.blocked === 'branch') return { ok: false, error: 'working_copy' }
  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.writeFileSync(REQUEST(), what === 'to' ? `to ${head}\n` : `${what}\n`, { mode: 0o600 })
  if (!kick.service()) kick.detached()
  return { ok: true }
}

/** GET /api/health: this process, the commit it started from (server/landed.ts) and the build it serves, for the updater's health check (local callers only). */
export function health(dist: string) {
  let commit: string | undefined
  try {
    commit = JSON.parse(fs.readFileSync(path.join(dist, 'build.json'), 'utf8')).commit
  } catch {
    /* a dev server */
  }
  return { ok: true, startedAt: STARTED_AT, pid: process.pid, ...(commit ? { commit } : {}), ...(SERVER_COMMIT ? { serverCommit: SERVER_COMMIT } : {}) }
}

/** weevilsd watching its updater (docs/updates.md « Never stuck in silence »): on a real install, an update check older
 *  than two hours (it runs every 25 minutes) starts one, through its service or on its own, at most once an hour. So a
 *  timer or a launchd agent that stopped running never strands this install: as long as weevils runs, it updates. */
const watch = { lastKick: 0 }
export function watchUpdater(o: { now?: number; kick?: Kick; installed?: boolean; env?: NodeJS.ProcessEnv; state?: () => Record<string, string>; upSince?: number; memo?: { lastKick: number } } = {}): boolean {
  const now = o.now ?? Date.now()
  const env = o.env ?? process.env
  const memo = o.memo ?? watch
  if (!(o.installed ?? isInstalled()) || modeFrom(env) === 'off' || env.WEEVILS_UPDATE_WATCH === '0') return false
  const looked = Number((o.state ?? readState)().checked_at) * 1000 || 0
  if (now - looked < 2 * HOUR || now - (o.upSince ?? STARTED_AT) < 10 * 60_000 || now - memo.lastKick < HOUR) return false
  memo.lastKick = now
  const k = o.kick ?? systemKick
  if (!k.service()) k.detached()
  console.log(`[updates] no update check since ${looked ? new Date(looked).toISOString() : 'this install'}: started one`) // i18n-ignore: server log
  return true
}

/** A For you tap on an update card (« update:keep », « update:drop » on the own-changes notice; « update:now »,
 *  « update:mine », « update:drop », « update:rebuild » on the question): the same request as Settings. */
const CARD_OPS = new Set(['update:now', 'update:keep', 'update:drop', 'update:mine', 'update:rebuild'])
export const isUpdateOp = (op: string) => CARD_OPS.has(op)
export function updateOp(op: string, kick: Kick = systemKick, info?: UpdateInfo): void {
  const r = isUpdateOp(op) ? request(op.slice(7) as UpdateAsk, kick, info) : { ok: false }
  if (!r.ok) throw new Error(tr(M).cantNow)
}

/** weevboss asks, in For you, when a new version meets the person's own changes (docs/updates.md « When an update meets
 *  your own changes »), and in ask mode when one is ready: one card per question, its taps the same as Settings →
 *  Version. A question answered (here, in Settings, or by itself when nobody answered) retires its card. */
export function questionNotice(o: { info?: UpdateInfo; file?: string } = {}): { card?: NewItem; retire?: string } {
  const i = o.info ?? updateInfo({ history: false })
  const file = o.file ?? path.join(DATA_DIR, 'update-ask.json')
  let said: string | undefined
  try { said = JSON.parse(fs.readFileSync(file, 'utf8'))?.id } catch { /* never asked */ }
  const t = tr(M)
  const q = i.question
  const ready = !q && i.ready && !i.request ? i.ready : null
  const id = q ? `update-ask:${q.kind}:${q.to.sha}` : ready ? `update-ask:ready:${ready.sha}` : undefined
  if (id === said) return {}
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify({ id: id ?? null }) + '\n', { mode: 0o600 })
  const retire = said ?? undefined
  if (!id) return retire ? { retire } : {}
  const v = (r: VersionRef) => versionLabel(r.version) ?? r.sha.slice(0, 7)
  const by = (ms: number) => new Date(ms).toLocaleDateString(lang() === 'fr' ? 'fr-FR' : 'en-GB', { weekday: 'long' })
  const card: NewItem = q?.kind === 'conflict'
    ? {
        id, kind: 'boss', tone: 'neutral', title: t.askTitle(v(q.to)), text: t.conflictText(q.title, by(q.until)), open: { page: 'version' },
        actions: [
          { label: t.mine, brief: t.mineBrief, op: 'update:mine' },
          { label: t.takeNew, brief: t.takeNewBrief, op: 'update:drop' },
          { label: t.rebuild, brief: t.rebuildBrief, op: 'update:rebuild' },
        ],
      }
    : q
      ? { id, kind: 'boss', tone: 'neutral', title: t.askTitle(v(q.to)), text: t.applyText(q.title, by(q.until)), open: { page: 'version' }, actions: [{ label: t.apply, brief: t.applyBrief, op: 'update:now' }] }
      : { id, kind: 'boss', tone: 'neutral', title: t.askTitle(v(ready!)), text: t.readyText, open: { page: 'version' }, actions: [{ label: t.applyPlain, brief: t.applyBrief, op: 'update:now' }] }
  return { card, ...(retire ? { retire } : {}) }
}

/** One calm line in « for you » when this install gets stuck: once per episode (why and since), never repeated, never
 *  red. The tap opens Settings → Version, where the fix is one button. Held back by the person's own changes (the
 *  owner's choice, 2026-12-07): after a day, it says so and offers the two ways on, one tap each, nothing lost. */
export function stuckNotice(o: { info?: UpdateInfo; file?: string } = {}): NewItem | null {
  const i = o.info ?? updateInfo()
  if (!i.stuck) return null
  const file = o.file ?? path.join(DATA_DIR, 'update-stuck.json')
  const key = `${i.stuck.why}:${i.stuck.since}`
  try {
    if (JSON.parse(fs.readFileSync(file, 'utf8'))?.key === key) return null
  } catch {
    /* never said */
  }
  fs.writeFileSync(file, JSON.stringify({ key }) + '\n', { mode: 0o600 })
  const t = tr(M)
  const w = i.stuck.why
  const why = w === 'unreachable' ? t.unreachable : w === 'own-changes' ? t.ownChanges : w === 'nodir' ? t.nodir : w === 'failed' ? t.failed : w === 'busy' ? t.busy : w === 'no-check' ? t.noCheck : t.checks
  const since = new Date(i.stuck.since).toLocaleDateString(lang() === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long' })
  if (w === 'own-changes') {
    return {
      id: `update-stuck:${key}`, kind: 'boss', who: 'weevils', tone: 'neutral', title: t.ownTitle, text: t.ownText(since), open: { page: 'version' },
      actions: [{ label: t.keep, brief: t.keepBrief, op: 'update:keep' }, { label: t.drop, brief: t.dropBrief, op: 'update:drop' }],
    }
  }
  return { id: `update-stuck:${key}`, kind: 'boss', who: 'weevils', tone: 'neutral', title: t.title, text: t.text(since, why), open: { page: 'version' } }
}
