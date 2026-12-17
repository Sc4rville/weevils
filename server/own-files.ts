// The person's own files, opened from their column (next/src/own.tsx « / », docs/next-interaction.md « The top of the
// side bar »): weevils' config folder of this install (~/.config/weevils, CONFIG_DIR) and their own layer (custom/,
// CUSTOM_DIR, wherever WEEVILS_CUSTOM_DIR puts it). The machine's explorer (/api/fs, server/infra.ts) never opens that
// folder at all: it holds keys. Here it opens, file by file, under three rules, decided on the server:
// - open: what is theirs to read and holds no key: their layer (themes, style.css, its README), weevboss's memory,
//   the public guard's list, their photo;
// - masked: a settings file (env, env.*, *.env, service.conf): every name, never a value (« NAME=•••••• », an empty one
//   stays « NAME= »), notes kept, anything in a note that looks like a key masked too;
// - secret: anything else (keys, tokens, the vault, the remotes, a file weevils does not know yet): its name only.
// Read-only: nothing here writes. Symlinks and .git folders are left out (a remote's address can carry a token).
// On anyone's install but weevils' author's, their weevils is theirs too: its code, the install's own checkout, is the
// folder « weevils/ » here (docs/updates.md « Your weevils, versioned »), what git holds there (tracked, and the files
// their agent added), open to read like any code, a settings or key file in it under the same rules as above.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { CONFIG_DIR } from './config.ts'
import { CUSTOM_DIR } from './custom-layer.ts'

export type OwnFileKind = 'open' | 'masked' | 'secret'

export interface OwnFile {
  path: string
  size: number
  binary: boolean
  content: string
  truncated: boolean
  /** Values hidden: a settings file shows its names only. */
  masked?: true
  /** A key or a file weevils does not know: its name only, never its content. */
  hidden?: true
}

export interface OwnDirs {
  config?: string
  custom?: string
  /** The install's checkout, shown as « weevils/ » (absent on the author's install: their weevils column has it). */
  code?: string
}
/** Where weevils' code shows among their files. */
export const CODE = 'weevils'
const MAX_CODE_FILES = 8000

/** The mark standing for every hidden value: always the same length, so it tells nothing of the value. */
export const MASK = '••••••'
const MAX_FILES = 2000
const MAX_DEPTH = 6
const MAX_READ = 400_000
/** A name no rule ever opens, wherever it sits (the same family as the machine explorer's, server/infra.ts). */
const SECRET_NAME = /^(id_(rsa|dsa|ecdsa|ed25519)\w*|.*\.(pem|key|p12|pfx|keystore|kdbx|pub|token|session)|credentials(\.json)?|secrets?(\.\w+)?|.*recovery.*)$/i
const OPEN_TOP = new Set(['memory.json', 'public-guard.txt', 'avatar.png', 'avatar.jpg', 'avatar.jpeg', 'avatar.webp'])
const SETTINGS = /^(env|env\.[\w.-]+|[\w.-]+\.env|service\.conf)$/

const roots = (d: OwnDirs) => {
  const config = path.resolve(d.config ?? CONFIG_DIR)
  const custom = path.resolve(d.custom ?? CUSTOM_DIR)
  return { config, custom }
}

/** How a file of theirs opens, by its place in the folder (« custom/… » is their layer, wherever it lives). */
export function ownFileKind(rel: string): OwnFileKind {
  const parts = rel.split('/')
  const name = parts.at(-1) ?? ''
  if (SECRET_NAME.test(name)) return 'secret'
  if ((parts[0] === 'custom' || parts[0] === CODE) && parts.length > 1) return SETTINGS.test(name) ? 'masked' : 'open'
  if (parts.length !== 1) return 'secret'
  if (OPEN_TOP.has(name)) return 'open'
  if (SETTINGS.test(name)) return 'masked'
  return 'secret'
}

const ASSIGN = /^(\s*(?:#\s*)?(?:export\s+)?)([A-Za-z_][A-Za-z0-9_]*)(\s*=)(.*)$/
/** A word in a note that may be a key: long, with a digit in it. */
const KEYLIKE = /[^\s"'`()<>«»,;]{20,}/g
const unquoted = (v: string) => v.trim().replace(/^(['"])(.*)\1$/, '$2').trim()

/** A settings file with its names only: every value masked (an empty one stays empty), notes kept with anything that
 *  looks like a key in them masked, any other line masked whole. */
export function maskSettings(text: string): string {
  return text.split('\n').map((line) => {
    const a = ASSIGN.exec(line)
    if (a) return `${a[1]}${a[2]}${a[3]}${unquoted(a[4]) ? MASK : ''}`
    const t = line.trim()
    if (!t) return line
    if (t.startsWith('#')) return line.replace(KEYLIKE, (w) => (/\d/.test(w) ? MASK : w))
    return MASK
  }).join('\n')
}

/** Their files, as the repos' explorer lists a repo: a flat list of paths, folders first by name. */
export function ownFileList(d: OwnDirs = {}): string[] {
  const { config, custom } = roots(d)
  const out: string[] = []
  const walk = (dir: string, prefix: string, depth: number, skip?: string) => {
    if (depth > MAX_DEPTH || out.length >= MAX_FILES) return
    let entries: fs.Dirent[]
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (out.length >= MAX_FILES) return
      if (e.isSymbolicLink() || e.name === '.git' || e.name === skip) continue
      if (e.isDirectory()) walk(path.join(dir, e.name), `${prefix}${e.name}/`, depth + 1)
      else if (e.isFile()) out.push(`${prefix}${e.name}`)
    }
  }
  const customInside = custom === path.join(config, 'custom')
  // A folder of the config named like the code's is never shown: « weevils/ » means the code, nothing else.
  const skip = (n: string) => n === CODE && !!d.code
  walk(config, '', 0, customInside ? undefined : 'custom')
  if (!customInside) walk(custom, 'custom/', 1)
  const own = out.filter((p) => !skip(p.split('/')[0]) || !p.includes('/'))
  return d.code ? [...own, ...codeFiles(d.code).map((p) => `${CODE}/${p}`)] : own
}

/** The code's files as git knows them: tracked, and new ones not ignored (what their agent added). */
function codeFiles(dir: string): string[] {
  try {
    const out = execFileSync('git', ['-C', dir, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', timeout: 10_000, maxBuffer: 16 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
    return [...new Set(out.split('\0').filter((p) => p && !p.split('/').includes('.git')))].sort().slice(0, MAX_CODE_FILES)
  } catch {
    return []
  }
}

/** Where a path of the list lives on disk, or null when it is no file of theirs (escapes, links out, odd names). */
function locate(rel: string, d: OwnDirs): string | null {
  if (!rel || rel.length > 500 || rel.includes('\0') || rel.startsWith('/') || rel.split('/').some((p) => !p || p === '.' || p === '..' || p === '.git')) return null
  const { config, custom } = roots(d)
  const inCustom = rel.startsWith('custom/')
  const inCode = !!d.code && rel.startsWith(`${CODE}/`)
  if (!inCode && rel.split('/')[0] === CODE && d.code) return null
  const root = inCode ? path.resolve(d.code!) : inCustom ? custom : config
  const full = path.join(root, inCode ? rel.slice(CODE.length + 1) : inCustom ? rel.slice('custom/'.length) : rel)
  try {
    const realRoot = fs.realpathSync(root)
    const real = fs.realpathSync(full)
    if (real !== full && fs.lstatSync(full).isSymbolicLink()) return null
    if (!real.startsWith(realRoot + path.sep)) return null
    if (!fs.statSync(real).isFile()) return null
    return real
  } catch {
    return null
  }
}

/** One of their files, as its rule allows: open, masked, or its name only. Throws when it is none of theirs. */
export function readOwnFile(rel: string, d: OwnDirs = {}): OwnFile {
  const full = locate(rel, d)
  if (!full) throw new Error('not found') // i18n-ignore : the app says it cannot open it
  const kind = ownFileKind(rel)
  if (kind === 'secret') return { path: rel, size: 0, binary: false, content: '', truncated: false, hidden: true }
  const size = fs.statSync(full).size
  const fd = fs.openSync(full, 'r')
  const buf = Buffer.alloc(Math.min(size, MAX_READ))
  try { fs.readSync(fd, buf, 0, buf.length, 0) } finally { fs.closeSync(fd) }
  const binary = buf.subarray(0, 8000).includes(0)
  if (kind === 'masked') {
    // A settings file that is no text, or cut short, is not shown at all: a cut could fall inside a value.
    if (binary || size > MAX_READ) return { path: rel, size: 0, binary: false, content: '', truncated: false, hidden: true }
    return { path: rel, size, binary: false, content: maskSettings(buf.toString('utf8')), truncated: false, masked: true }
  }
  return { path: rel, size, binary, content: binary ? '' : buf.toString('utf8'), truncated: size > MAX_READ }
}

// ---------------------------------------------------------------- the page a person reads (« Your setup »)

/** What the person's « / » page says of their folder, in plain facts: never a file name, a backup or a value. */
export interface OwnOverview {
  /** Things weevboss keeps in mind for them (memory.json). */
  memory: number
  /** Names and words kept out of anything public (public-guard.txt, its lines that are no note). */
  guard: number
  /** The services they saved a key for, by their plain name (« OpenAI »), from their settings' names only. */
  keys: string[]
  /** The technical files under it all (the explorer behind « Technical files »), weevils' code aside. */
  files: number
  /** Their weevils' code shows among their files (anyone's install but the author's): « weevils/ ». */
  code: boolean
}

/** A setting's name that holds a key, and the service it is for: « OPENAI_API_KEY » → « OPENAI ». */
const KEY_NAME = /^([A-Z][A-Z0-9]*?)(?:_[A-Z0-9]+)*?_(?:API_KEY|API_SECRET|API_TOKEN|ROOT_TOKEN|ACCESS_TOKEN|KEY|TOKEN|SECRET|PASSWORD)$/
/** Services whose name is not just their first word capitalised. */
const SERVICE: Record<string, string> = {
  OPENAI: 'OpenAI', RUNPOD: 'RunPod', GITHUB: 'GitHub', GH: 'GitHub', ELEVENLABS: 'ElevenLabs', OPENROUTER: 'OpenRouter',
  DEVIL: 'obliterated', XAI: 'xAI', DEEPSEEK: 'DeepSeek', HUGGINGFACE: 'Hugging Face', HF: 'Hugging Face', NPM: 'npm', AWS: 'AWS', GCP: 'Google Cloud',
}

/** The service a setting's name is the key of, or null when it holds no key (« WEEVILS_PORT »). Exported for tests. */
export function serviceOfKey(name: string): string | null {
  // weevils' own settings (its relay, its mail) are its plumbing, not a service the person signed up for.
  if (name.startsWith('WEEVILS_')) return null
  const m = KEY_NAME.exec(name)
  if (!m) return null
  const w = m[1]
  return SERVICE[w] ?? w.charAt(0) + w.slice(1).toLowerCase()
}

const count = (file: string, read: (text: string) => number) => {
  try { return read(fs.readFileSync(file, 'utf8')) } catch { return 0 }
}

/** The plain facts of their folder: how much weevboss remembers, how many words stay private, which services have a
 *  key (by name, from the settings file's names, never a value), and how many technical files sit under it all. */
export function ownOverview(d: OwnDirs = {}): OwnOverview {
  const { config } = roots(d)
  const memory = count(path.join(config, 'memory.json'), (t) => {
    const j = JSON.parse(t) as { items?: unknown[] }
    return Array.isArray(j.items) ? j.items.length : 0
  })
  const guard = count(path.join(config, 'public-guard.txt'), (t) => t.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#')).length)
  const keys = new Set<string>()
  try {
    for (const line of fs.readFileSync(path.join(config, 'env'), 'utf8').split('\n')) {
      const a = ASSIGN.exec(line)
      if (!a || a[1].includes('#') || !unquoted(a[4])) continue
      const s = serviceOfKey(a[2])
      if (s) keys.add(s)
    }
  } catch { /* no settings yet */ }
  return { memory, guard, keys: [...keys].sort((x, y) => x.localeCompare(y)), files: ownFileList({ config: d.config, custom: d.custom }).length, code: !!d.code }
}
