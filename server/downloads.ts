// Shared downloads: a file downloaded on one connected machine is usable by the agents of the main one, nothing asked.
//
// Each weevilsd lists its own downloads folder (GET /api/downloads/local) and hands one file over by its name
// (GET /api/downloads/local/file?name=), binary, streamed. Only that folder: the top level of ~/Downloads (and the
// localised one the desktop names in ~/.config/user-dirs.dirs, ~/Téléchargements…; under WSL, the Windows user's
// Downloads too), plain files only (never a link, never a hidden file, never a sub-folder), never a download still
// in progress (.crdownload, .part…). Only the main machine calls it, through the tunnel, with that machine's token.
//
// The main machine (DownloadMirror) looks at every machine that answers once a minute and copies the files of the last
// day, up to 200 MB each, to ~/Downloads/<machine>/ here: an agent asked for « the file I just downloaded » finds it
// there. Older or bigger ones come on demand (`weevils fetch <machine>:<name>`, POST /api/downloads/fetch).
//
// Off: WEEVILS_SHARE_DOWNLOADS=0 (`weevils config set`). On a Mac it is off unless set to 1: Downloads is one of the
// folders macOS guards, and weevils never trips its permission prompt on its own (server/platform.ts macGuarded).

import fs from 'node:fs'
import type http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { tr } from './i18n.ts'
import M from './i18n/downloads.ts'
import { clock, dayKey, zoneName } from './user-time.ts'

export type DownloadItem = { name: string; size: number; at: number }
export type DownloadsList = { on: boolean; items: DownloadItem[]; old?: boolean }

/** Copied by the mirror at most this big; older than this, only on demand. */
export const MIRROR_MAX_BYTES = 200 * 1024 * 1024
export const MIRROR_WINDOW_MS = 24 * 3600_000
/** A file written in the last seconds may still be growing (a download that does not use a .part name). */
const SETTLE_MS = 15_000
const MAX_ITEMS = 300
/** What browsers name a download in progress (Chrome, Firefox, Edge, Safari, Opera) or a scratch file. */
const PARTIAL = /\.(crdownload|part|partial|download|opdownload|tmp|temp)$/i

/** Sharing on this machine: WEEVILS_SHARE_DOWNLOADS=0 off, =1 on; unset, on except on a Mac. */
export function sharingOn(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): boolean {
  const v = env.WEEVILS_SHARE_DOWNLOADS?.trim()
  if (v === '0') return false
  if (v === '1') return true
  return platform !== 'darwin'
}

/** The desktop's own name for the downloads folder (XDG_DOWNLOAD_DIR="$HOME/Téléchargements"), when it says one. */
function xdgDownloads(home: string): string | null {
  try {
    const m = /^\s*XDG_DOWNLOAD_DIR\s*=\s*"?([^"\n]+)"?\s*$/m.exec(fs.readFileSync(path.join(home, '.config', 'user-dirs.dirs'), 'utf8'))
    if (!m) return null
    const p = m[1].replace(/^\$HOME(?=\/|$)/, home)
    return path.isAbsolute(p) && path.resolve(p) !== path.resolve(home) ? p : null
  } catch {
    return null
  }
}

/** The downloads folders of this machine that exist. Under WSL, the Windows side's too (its browser saves there). */
export function downloadDirs(home = os.homedir(), o: { wslUsers?: string } = {}): string[] {
  const out: string[] = []
  const add = (d: string | null) => {
    if (!d) return
    try {
      if (fs.statSync(d).isDirectory() && !out.includes(path.resolve(d))) out.push(path.resolve(d))
    } catch {
      // not there
    }
  }
  add(xdgDownloads(home))
  add(path.join(home, 'Downloads'))
  add(path.join(home, 'Téléchargements')) // i18n-ignore: the folder's real name on a French desktop
  const users = o.wslUsers ?? (isWsl() ? '/mnt/c/Users' : '')
  if (users) {
    try {
      for (const u of fs.readdirSync(users)) {
        if (['Public', 'Default', 'Default User', 'All Users', 'desktop.ini'].includes(u)) continue
        add(path.join(users, u, 'Downloads'))
      }
    } catch {
      // no Windows side reachable
    }
  }
  return out
}

function isWsl(): boolean {
  try {
    return /microsoft/i.test(fs.readFileSync('/proc/version', 'utf8'))
  } catch {
    return false
  }
}

/** A name that can only be a file of that folder: no separator, no « .. », not hidden. */
export const safeName = (n: unknown): n is string =>
  typeof n === 'string' && n.length > 0 && n.length <= 255 && !/[/\\\0]/.test(n) && !n.startsWith('.') && n.trim() === n

/** The finished downloads, newest first (one name once: the newest of the folders wins). */
export function listDownloads(dirs: string[], now = Date.now()): (DownloadItem & { file: string })[] {
  const byName = new Map<string, DownloadItem & { file: string }>()
  for (const d of dirs) {
    let names: string[]
    try {
      names = fs.readdirSync(d)
    } catch {
      continue
    }
    const all = new Set(names)
    for (const name of names) {
      if (!safeName(name) || PARTIAL.test(name)) continue
      // Firefox keeps an empty file of the final name next to its .part while it downloads.
      if (['.part', '.crdownload', '.download', '.opdownload', '.partial'].some((x) => all.has(name + x))) continue
      const file = path.join(d, name)
      let st: fs.Stats
      try {
        st = fs.lstatSync(file)
      } catch {
        continue
      }
      if (!st.isFile() || st.size === 0 || now - st.mtimeMs < SETTLE_MS) continue
      const old = byName.get(name)
      if (!old || old.at < st.mtimeMs) byName.set(name, { name, size: st.size, at: Math.round(st.mtimeMs), file })
    }
  }
  return [...byName.values()].sort((a, b) => b.at - a.at).slice(0, MAX_ITEMS)
}

/** GET /api/downloads/local. */
export function localList(o: { dirs?: string[]; on?: boolean; now?: number } = {}): DownloadsList {
  if (!(o.on ?? sharingOn())) return { on: false, items: [] }
  return { on: true, items: listDownloads(o.dirs ?? downloadDirs(), o.now).map(({ file: _f, ...i }) => i) }
}

/** GET /api/downloads/local/file?name=: one listed file, as it is. */
export async function sendLocal(name: string, res: http.ServerResponse, o: { dirs?: string[]; on?: boolean } = {}): Promise<void> {
  if (!(o.on ?? sharingOn())) {
    res.writeHead(403, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'downloads_off' }))
    return
  }
  const it = safeName(name) ? listDownloads(o.dirs ?? downloadDirs(), Date.now() + SETTLE_MS).find((i) => i.name === name) : undefined
  if (!it) {
    res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'not_found' }))
    return
  }
  res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': String(it.size), 'x-mtime': String(it.at) })
  await pipeline(fs.createReadStream(it.file), res)
}

/** What the mirror needs of a connected machine (server/remotes.ts Remote). */
export type RemoteLike = { id: string; url: string; online: boolean; headers(): Record<string, string>; machineId?(): string; away?(): { since: number | null }; ghost?(): boolean }

/** Where a machine's downloads land here: ~/Downloads/<machine>/. */
export const mirrorDir = (home: string, machine: string) => path.join(home, 'Downloads', machine.replace(/[^A-Za-z0-9_.-]/g, '_'))

type Ledger = Record<string, number>

export class DownloadMirror {
  private home: string
  private ledgerFile: string
  private ledger: Ledger
  private remotes: () => RemoteLike[]
  private on: () => boolean
  private busy = false
  private timer: NodeJS.Timeout | null = null
  private log: (l: string) => void

  constructor(o: { home: string; dataDir: string; remotes: () => RemoteLike[]; on?: () => boolean; log?: (l: string) => void }) {
    this.home = o.home
    this.remotes = o.remotes
    this.on = o.on ?? (() => sharingOn())
    this.log = o.log ?? (() => undefined)
    this.ledgerFile = path.join(o.dataDir, 'downloads-mirror.json')
    try {
      this.ledger = JSON.parse(fs.readFileSync(this.ledgerFile, 'utf8')) as Ledger
    } catch {
      this.ledger = {}
    }
  }

  start(everyMs = 60_000) {
    this.timer = setInterval(() => void this.tick(), everyMs)
    this.timer.unref?.()
    setTimeout(() => void this.tick(), 20_000).unref?.()
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  /** One look at every machine that answers: its new downloads of the last day come over, one at a time. */
  async tick(now = Date.now()): Promise<string[]> {
    if (this.busy || !this.on()) return []
    this.busy = true
    const got: string[] = []
    try {
      for (const r of this.remotes()) {
        if (!r.online) continue
        const list = await this.list(r).catch(() => null)
        if (!list?.on) continue
        for (const it of list.items) {
          if (!safeName(it.name) || it.size > MIRROR_MAX_BYTES || now - it.at > MIRROR_WINDOW_MS) continue
          const key = `${this.machine(r)}/${it.name}`
          if (this.ledger[key] === it.at) continue
          const p = await this.fetch(r, it.name).catch((e) => {
            this.log(`downloads: ${key} not copied (${(e as Error).message})`)
            return null
          })
          if (p) got.push(p)
        }
      }
      // A day and more after a file was copied, its line goes: nothing older is ever copied again by itself.
      for (const [k, at] of Object.entries(this.ledger)) if (now - at > 3 * MIRROR_WINDOW_MS) delete this.ledger[k]
      this.save()
    } finally {
      this.busy = false
    }
    return got
  }

  private machine(r: RemoteLike) {
    return r.machineId?.() || r.id
  }

  async list(r: RemoteLike): Promise<DownloadsList> {
    const res = await fetch(`${r.url}/api/downloads/local`, { headers: r.headers(), signal: AbortSignal.timeout(10_000) })
    // An older weevils there has no such route: nothing to share yet.
    if (res.status === 404) return { on: false, items: [], old: true }
    if (!res.ok) throw new Error(String(res.status))
    const d = (await res.json()) as DownloadsList
    return { on: !!d.on, items: Array.isArray(d.items) ? d.items.filter((i) => i && safeName(i.name) && Number.isFinite(i.size) && Number.isFinite(i.at)) : [] }
  }

  /** One file of that machine's downloads, to ~/Downloads/<machine>/<name> here (or into dest): its path. */
  async fetch(r: RemoteLike, name: string, dest?: string): Promise<string> {
    if (!safeName(name)) throw new Error('bad name') // i18n-ignore: internal, the caller says it in words
    const dir = dest ?? mirrorDir(this.home, this.machine(r))
    fs.mkdirSync(dir, { recursive: true })
    const res = await fetch(`${r.url}/api/downloads/local/file?name=${encodeURIComponent(name)}`, { headers: r.headers(), signal: AbortSignal.timeout(60 * 60_000) })
    if (res.status === 404) throw Object.assign(new Error('not_found'), { status: 404 })
    if (res.status === 403) throw Object.assign(new Error('downloads_off'), { status: 403 })
    if (!res.ok || !res.body) throw new Error(String(res.status))
    const target = path.join(dir, name)
    const tmp = path.join(dir, `.${name}.weevils-part`)
    try {
      await pipeline(Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]), fs.createWriteStream(tmp, { mode: 0o600 }))
      const want = Number(res.headers.get('content-length'))
      if (Number.isFinite(want) && want > 0 && fs.statSync(tmp).size !== want) throw new Error('cut short') // i18n-ignore: internal, logged
      const at = Number(res.headers.get('x-mtime'))
      if (Number.isFinite(at) && at > 0) fs.utimesSync(tmp, new Date(), new Date(at))
      fs.renameSync(tmp, target)
      if (Number.isFinite(at) && at > 0) this.ledger[`${this.machine(r)}/${name}`] = at
      this.save()
      return target
    } finally {
      fs.rmSync(tmp, { force: true })
    }
  }

  /** Already here: the copy of that machine's file, when there is one. */
  copied(machine: string, name: string): string | null {
    const p = path.join(mirrorDir(this.home, machine), name)
    return safeName(name) && fs.existsSync(p) ? p : null
  }

  private save() {
    try {
      fs.mkdirSync(path.dirname(this.ledgerFile), { recursive: true })
      fs.writeFileSync(this.ledgerFile, JSON.stringify(this.ledger))
    } catch {
      // kept in memory
    }
  }
}

const size = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
/** « 2026-12-02 18:56 (Paris time) »: on the person's clock (server/user-time.ts), the zone named. */
const when = (at: number) => `${dayKey(at)} ${clock(at)} (${zoneName()})`

/** The machines weevils knows here, but the ones that never were (server/remotes.ts ghost). */
const known = (remotes: RemoteLike[]) => remotes.filter((r) => !r.ghost?.())

/** Find a machine by the name its rows carry or the one it was registered under. */
export function findRemote(remotes: RemoteLike[], m: string): RemoteLike | undefined {
  const k = known(remotes)
  return k.find((r) => r.machineId?.() === m) ?? k.find((r) => r.id === m)
}

/** `weevils downloads [machine]`: each connected machine's downloads, what is already here and how to get the rest.
 *  An offline machine says so in a sentence an agent can pass on as it is. */
export async function downloadsText(mirror: DownloadMirror, remotes: RemoteLike[], only?: string, max = 15): Promise<string> {
  const t = tr(M)
  if (!sharingOn()) return t.off
  const list = only ? [findRemote(remotes, only)].filter((r): r is RemoteLike => !!r) : known(remotes)
  if (only && !list.length) return t.unknown(only)
  if (!list.length) return t.none
  const out: string[] = []
  for (const r of list) {
    const m = r.machineId?.() || r.id
    if (!r.online) {
      const since = r.away?.().since
      out.push(t.offline(m, since ? when(since) : ''))
      continue
    }
    const d = await mirror.list(r).catch((e: Error) => ({ on: true, items: [], error: e.message }) as DownloadsList & { error?: string })
    if ('error' in d && d.error) out.push(t.failed(m, d.error))
    else if (d.old) out.push(t.old(m))
    else if (!d.on) out.push(t.offThere(m))
    else if (!d.items.length) out.push(t.empty(m))
    else {
      out.push(t.online(m))
      for (const it of d.items.slice(0, max)) {
        const here = mirror.copied(m, it.name)
        out.push(`  ${it.name}  ${size(it.size)}  ${when(it.at)}  ${here ? t.here(here) : t.fetchIt(m, it.name)}`)
      }
    }
  }
  return [...out, '', t.rule].join('\n')
}

/** `weevils fetch <machine>:<name> [folder]`: that file here, its path; or a sentence that says why not. */
export async function fetchText(mirror: DownloadMirror, remotes: RemoteLike[], spec: string, dest?: string): Promise<{ ok: boolean; text: string }> {
  const t = tr(M)
  if (!sharingOn()) return { ok: false, text: t.off }
  const i = spec.indexOf(':')
  const m = i > 0 ? spec.slice(0, i) : ''
  // « kusaila:Downloads/x.wav », « kusaila:~/Downloads/x.wav » or « kusaila:x.wav »: the same file.
  const name = spec.slice(i + 1).replace(/^~?\/?(Downloads|Téléchargements)\//i, '')
  const r = m ? findRemote(remotes, m) : undefined
  if (!r) return { ok: false, text: t.unknown(m || spec) }
  if (!r.online) {
    const since = r.away?.().since
    return { ok: false, text: t.offline(m, since ? when(since) : '') }
  }
  if (!safeName(name)) return { ok: false, text: t.notFound(m, name) }
  try {
    return { ok: true, text: await mirror.fetch(r, name, dest) }
  } catch (e) {
    const err = e as Error & { status?: number }
    if (err.status === 404) {
      const d = await mirror.list(r).catch(() => null)
      return { ok: false, text: d?.old ? t.old(m) : t.notFound(m, name) }
    }
    if (err.status === 403) return { ok: false, text: t.offThere(m) }
    return { ok: false, text: t.failed(m, err.message) }
  }
}
