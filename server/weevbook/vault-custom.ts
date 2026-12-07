// The person's own layer in their vault (docs/updates.md, « The person's own layer »; server/custom-layer.ts): their
// themes and touches, kept on their GitHub with their conversations, so a new machine or a reinstall finds them again.
//
// One ref of the vault, refs/custom/layer → a commit whose tree holds one file, `u`: the layer's files (style.css,
// themes/my-<name>.css) as one JSON, sealed like every file of the vault (AES-256-GCM under the vault key, the kind and
// a fixed name as associated data, vault.ts seal). Commits have the vault's neutral author, date and message; each one
// has the previous as its parent, so the layer's past stays there. Nothing in clear: no file name, no theme name.
//
// weevilsd's vault pusher pushes it when the layer changed (a few stats, then a hash: nothing sent when nothing moved),
// and brings it back once on a machine whose layer is empty (a new machine, a reinstall): never over files that exist.
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { LAYER_MAX_BYTES as MAX_BYTES, OWN_THEME } from '../../shared/own-layer.ts'
import { NEUTRAL, git, lockStaging, mktree, open, openStaging, revParse, seal, sha256, text, writeBlob } from './vault.ts'

export const CUSTOM_REF = 'refs/custom/layer'
const REMOTE_REF = 'refs/vault-remote/custom/layer'
/** The associated data's name for the layer's file (vault.ts seal takes a thread id there). */
const NAME = 'custom-layer'

export interface CustomVaultOptions {
  staging: string
  remote: string
  key: Buffer
  /** ~/.config/weevils/custom */
  dir: string
  ssh?: string
  netMs?: number
}

/** The files the layer may hold, by their place in it. */
const allowed = (rel: string) => rel === 'style.css' || (rel.startsWith('themes/') && rel.endsWith('.css') && OWN_THEME.test(rel.slice(7, -4)))

/** The layer as one deterministic JSON (sorted names), or null when it holds nothing. */
export function packLayer(dir: string): Buffer | null {
  const files: Record<string, string> = {}
  const add = (rel: string) => {
    try {
      const p = path.join(dir, rel)
      const st = fs.lstatSync(p)
      if (st.isFile() && st.size <= MAX_BYTES) files[rel] = fs.readFileSync(p).toString('base64')
    } catch { /* absent */ }
  }
  add('style.css')
  try { for (const n of fs.readdirSync(path.join(dir, 'themes')).sort()) if (allowed(`themes/${n}`)) add(`themes/${n}`) } catch { /* no themes */ }
  const names = Object.keys(files).sort()
  if (!names.length) return null
  return Buffer.from(JSON.stringify({ v: 1, files: Object.fromEntries(names.map((n) => [n, files[n]])) }))
}

/** Writes a packed layer into `dir`, only the files it may hold, never over one that is there. */
export function unpackLayer(dir: string, plain: Buffer): string[] {
  const j = JSON.parse(plain.toString()) as { v?: number; files?: Record<string, string> }
  if (j.v !== 1 || !j.files || typeof j.files !== 'object') throw new Error('not a layer') // i18n-ignore: technical error, for the log
  const written: string[] = []
  for (const [rel, b64] of Object.entries(j.files)) {
    if (!allowed(rel) || typeof b64 !== 'string') continue
    const p = path.join(dir, rel)
    if (fs.existsSync(p)) continue
    fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 })
    fs.writeFileSync(p, Buffer.from(b64, 'base64'), { mode: 0o600, flag: 'wx' })
    written.push(rel)
  }
  return written
}

const hasCss = (dir: string) => {
  if (fs.existsSync(path.join(dir, 'style.css'))) return true
  try { return fs.readdirSync(path.join(dir, 'themes')).some((n) => n.endsWith('.css')) } catch { return false }
}

interface State { pushed?: string; restored?: boolean }
const stateFile = (staging: string) => path.join(staging, 'weevils-custom.json')
const readState = (staging: string): State => { try { return JSON.parse(fs.readFileSync(stateFile(staging), 'utf8')) as State } catch { return {} } }
async function writeState(staging: string, s: State) {
  const tmp = `${stateFile(staging)}.${process.pid}.tmp`
  await fsp.writeFile(tmp, JSON.stringify(s))
  await fsp.rename(tmp, stateFile(staging))
}

async function fetchLayer(o: CustomVaultOptions): Promise<string | null> {
  const r = await git(o.staging, ['fetch', '-q', '--no-tags', o.remote, `+${CUSTOM_REF}:${REMOTE_REF}`], {
    env: o.ssh ? { GIT_SSH_COMMAND: o.ssh } : {}, timeoutMs: o.netMs ?? 120_000, allowFail: true,
  })
  // No layer in the vault yet: the fetch names a ref the remote does not have.
  if (r.code !== 0) {
    if (/couldn't find remote ref|could not find remote ref/i.test(r.err)) return null
    throw new Error(`fetch: ${r.err.trim().split('\n').at(-1) ?? 'failed'}`) // i18n-ignore: log line
  }
  return revParse(o.staging, REMOTE_REF)
}

export interface CustomSync { pushed: boolean; restored: string[] }

/**
 * One round: brings the vault's layer back once when this machine's is empty, then pushes this machine's layer when it
 * changed since the last push. One vault command at a time (the journals' lock).
 */
export async function syncCustom(o: CustomVaultOptions): Promise<CustomSync> {
  const out: CustomSync = { pushed: false, restored: [] }
  const state = readState(o.staging)
  const local = packLayer(o.dir)
  const hash = local ? sha256(local) : ''
  if (state.restored && hash === (state.pushed ?? '')) return out
  await openStaging(o.staging)
  const unlock = await lockStaging(o.staging)
  try {
    if (!state.restored) {
      const tip = await fetchLayer(o)
      if (tip && !hasCss(o.dir)) {
        const sealed = (await git(o.staging, ['cat-file', 'blob', `${tip}:u`])).out
        out.restored = unpackLayer(o.dir, open(o.key, NAME, 'u', sealed))
      }
      state.restored = true
      // What came back is what the vault has: nothing to push for it.
      const now = packLayer(o.dir)
      if (out.restored.length && now) state.pushed = sha256(now)
      await writeState(o.staging, state)
      if (out.restored.length) return out
    }
    if (!local || hash === state.pushed) return out
    const parent = (await fetchLayer(o)) ?? (await revParse(o.staging, CUSTOM_REF))
    const blob = await writeBlob(o.staging, seal(o.key, NAME, 'u', local))
    // i18n-ignore: a git tree entry
    const tree = await mktree(o.staging, [`100644 blob ${blob}\tu`])
    const commit = await text(o.staging, ['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', 'vault'], { env: NEUTRAL })
    await git(o.staging, ['update-ref', CUSTOM_REF, commit])
    await git(o.staging, ['push', '-q', o.remote, `${CUSTOM_REF}:${CUSTOM_REF}`], { env: o.ssh ? { GIT_SSH_COMMAND: o.ssh } : {}, timeoutMs: o.netMs ?? 120_000 })
    state.pushed = hash
    await writeState(o.staging, state)
    out.pushed = true
    return out
  } finally {
    await unlock()
  }
}
