// The person's own column at the top of the side bar (next/src/own.tsx, docs/next-interaction.md « The top of the side
// bar »): their name and their photo. Everyone has it; weevils' author (WEEVILS_AUTHOR=1) has the « weevils » column
// above it too. Name: WEEVILS_OWN_NAME, else WEEVILS_USER_NAME, else the system's user name. Photo: their own file
// (~/.config/weevils/avatar.png, .jpg, .jpeg or .webp), else their GitHub picture, fetched here once a week (never from
// the browser) and kept in weevils' data folder, else none (the app draws the name's first letter).
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CONFIG_DIR, DATA_DIR } from './config.ts'

export interface OwnConfig {
  name: string
  /** The photo's version (its file's time), absent when there is none: the app asks /api/me/avatar?v=<it>. */
  avatar?: number
}
export interface Avatar {
  file: string
  type: string
}

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }
/** A picture bigger than this is no avatar. */
export const AVATAR_MAX = 1 << 20
const WEEK = 7 * 86_400_000
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/

export const isAuthor = (env: NodeJS.ProcessEnv = process.env) => env.WEEVILS_AUTHOR === '1'
export const ownName = (env: NodeJS.ProcessEnv = process.env): string => {
  const n = env.WEEVILS_OWN_NAME?.trim() || env.WEEVILS_USER_NAME?.trim()
  if (n) return n.slice(0, 40)
  try { return os.userInfo().username } catch { return '' }
}

/** The person's own photo file, if they put one. */
function ownFile(config: string): Avatar | null {
  for (const ext of Object.keys(TYPES)) {
    const file = path.join(config, `avatar.${ext}`)
    try { if (fs.statSync(file).isFile()) return { file, type: TYPES[ext] } } catch { /* next */ }
  }
  return null
}

/** The photo to show: the person's own file first, then the GitHub one kept here. */
export function avatarFile(dirs: { config?: string; data?: string } = {}): Avatar | null {
  const config = dirs.config ?? CONFIG_DIR
  const data = dirs.data ?? DATA_DIR
  const own = ownFile(config)
  if (own) return own
  try {
    const kept = JSON.parse(fs.readFileSync(path.join(data, 'avatar-github.json'), 'utf8')) as { type?: string; file?: string }
    const file = path.join(data, path.basename(kept.file ?? ''))
    if (kept.type && EXT[kept.type] && fs.statSync(file).isFile()) return { file, type: kept.type }
  } catch { /* none kept */ }
  return null
}

let cache: { at: number; value: OwnConfig } | null = null
/** What the snapshot carries (read every snapshot: kept 10 s). */
export function ownConfig(env: NodeJS.ProcessEnv = process.env, now = Date.now()): { author?: true; own: OwnConfig } {
  if (!cache || now - cache.at > 10_000) {
    const a = avatarFile()
    let avatar: number | undefined
    try { avatar = a ? Math.floor(fs.statSync(a.file).mtimeMs) : undefined } catch { avatar = undefined }
    cache = { at: now, value: { name: ownName(env), ...(avatar ? { avatar } : {}) } }
  }
  return { ...(isAuthor(env) ? { author: true as const } : {}), own: cache.value }
}

const ghLogin = () => new Promise<string>((resolve) => {
  execFile('gh', ['api', 'user', '--jq', '.login'], { timeout: 8000 }, (err, out) => resolve(err ? '' : String(out).trim()))
})

/** Fetches the person's GitHub picture once a week when they have no photo of their own. Their GitHub account:
 *  WEEVILS_GH_OWNER, else the one `gh` is logged in with. Quiet on any failure (the first letter stays). */
export async function refreshGithubAvatar(opts: { env?: NodeJS.ProcessEnv; config?: string; data?: string; now?: number; fetch?: typeof fetch; login?: () => Promise<string> } = {}): Promise<boolean> {
  const env = opts.env ?? process.env
  const config = opts.config ?? CONFIG_DIR
  const data = opts.data ?? DATA_DIR
  const now = opts.now ?? Date.now()
  if (ownFile(config)) return false
  const meta = path.join(data, 'avatar-github.json')
  let kept: { login?: string; at?: number; tried?: number; triedLogin?: string } = {}
  try { kept = JSON.parse(fs.readFileSync(meta, 'utf8')) } catch { /* first time */ }
  const login = env.WEEVILS_GH_OWNER?.trim() || (await (opts.login ?? ghLogin)())
  if (!login || !LOGIN.test(login)) return false
  if (kept.login === login && now - (kept.at ?? 0) < WEEK) return false
  if (kept.triedLogin === login && now - (kept.tried ?? 0) < WEEK) return false
  const save = (x: object) => { fs.mkdirSync(data, { recursive: true }); fs.writeFileSync(meta, JSON.stringify(x)) }
  // Tried: not again before a week, the picture kept so far (if any) stays.
  const missed = () => (save({ ...kept, triedLogin: login, tried: now }), false)
  try {
    const res = await (opts.fetch ?? fetch)(`https://github.com/${login}.png?size=160`, { signal: AbortSignal.timeout(15_000), redirect: 'follow' })
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
    const len = Number(res.headers.get('content-length') ?? 0)
    if (!res.ok || !EXT[type] || len > AVATAR_MAX) return missed()
    const buf = Buffer.from(await res.arrayBuffer())
    if (!buf.length || buf.length > AVATAR_MAX) return missed()
    const file = `avatar-github.${EXT[type]}`
    fs.mkdirSync(data, { recursive: true })
    fs.writeFileSync(path.join(data, `${file}.tmp`), buf)
    fs.renameSync(path.join(data, `${file}.tmp`), path.join(data, file))
    save({ login, at: now, type, file })
    cache = null
    return true
  } catch {
    return missed()
  }
}
