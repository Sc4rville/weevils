// The core in the person's existing vault. Only named content roots and portable settings travel.
// The manifest (including paths and the repo list) and each pack are authenticated separately.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { DatabaseSync, backup } from 'node:sqlite'
import { git, githubRepo, mktree, open, seal, sha256, writeBlob } from './weevbook/vault.ts'
import { sharedSetting } from './lead-boot.ts'
import { mergeState } from './lead-mirror.ts'

export interface Location {
  data: string
  config: string
  projects: string
  staging: string
  key: Buffer
}
const folders = new Set(('boss auto automation-configs orchestrateur pages made-pages page-src reports foryou-posters media inbox shows shots voice-archive outbox notes titles side-talk-topics session-inputs session-starts').split(' '))
const files = /^(?:state|prefs|setup|threads-on|quota-continuity|brief-says|devil|theme|think|tokens|push|push-sent|foryou(?:[-.][\w.-]+)?|optimizers|automation-adoption-backup|talks|sleep|money-cap|spend-ledger|cost-ledger|cost|tempo|tempo-state|page-band|session-names|session-questions|session-side-talks|message-origins|weevbook-consent|thread-digests|repo-blurbs(?:\.en)?|tour|hints|relay|whats-new|quote-lines)\.jsonl?$/
const config = new Set(['memory.json', 'secret', 'vapid.json', 'env'])
const chunk = 8 << 20
type Part = { stamp?: string; name: string; offset: number; length: number; mode: number; time: number }
type Pack = { digest: string; blob: string; parts: Part[] }
type Index = { v: 1; data: string; projects: string; repos: Record<string, string>; packs: Pack[] }
const validName = (s: string) => /^[\w][\w.-]*$/.test(s)
const repoName = (s: string) => /^[\w-]+\/[\w.-]+$/.test(s) && validName(s.split('/')[1])
const serial = (x: unknown) => Buffer.from(JSON.stringify(x))
const validOid = (s: string) => /^[a-f0-9]{40}$/.test(s)

function allowed(name: string) {
  const [base, first, ...rest] = name.split('/')
  if (!first || name.split('/').some(s => !s || s === '.' || s === '..' || s.includes('\0') || s.includes('\\'))) return false
  if (base === 'config') return !rest.length && config.has(first)
  return base === 'data' && (rest.length ? folders.has(first) : files.test(first) || first === 'weevils.db')
}

function settings(file: string) {
  const lines = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n') : []
  const portable = (l: string) => sharedSetting.test(l.split('=')[0].trim())
  return { local: lines.filter(l => !portable(l)), common: lines.filter(portable) }
}

function inventory(root: string) {
  const repos: Record<string, string> = {}
  if (!fs.existsSync(root)) return repos
  for (const dir of fs.readdirSync(root, { withFileTypes: true })) {
    if (!dir.isDirectory() || !validName(dir.name)) continue
    const folder = path.join(root, dir.name)
    if (!fs.existsSync(path.join(folder, '.git'))) continue
    try {
      const url = execFileSync('git', ['-C', folder, 'config', '--get', 'remote.origin.url'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
      const repo = githubRepo(url)
      if (repo && repoName(repo) && !/\/weevbook-(vault|raw-\d+)$/i.test(repo)) repos[dir.name] = repo
    } catch { /* local project */ }
  }
  return repos
}

// A developer may have dozens of branches checked out. A standby needs one clone per
// GitHub repository. Keep the usual folder name when it exists and honour local names.
export function projectCopies(repos: Record<string, string>, present: Record<string, string> = {}) {
  const have = new Set(Object.values(present).map(repo => repo.toLowerCase()))
  const unique = new Map<string, [string, string]>()
  for (const [dir, repo] of Object.entries(repos)) {
    if (!validName(dir) || !repoName(repo)) throw new Error('invalid_project')
    const key = repo.toLowerCase()
    if (have.has(key)) continue
    if (!unique.has(key) || dir.toLowerCase() === key.split('/')[1]) unique.set(key, [dir, repo])
  }
  return [...unique.values()]
}

export function cloneProjects(root: string, repos: Record<string, string>) {
  fs.mkdirSync(root, { recursive: true })
  const pending: string[] = []
  for (const [dir, repo] of projectCopies(repos, inventory(root))) {
    const dest = path.join(root, dir)
    if (fs.existsSync(dest)) {
      pending.push(dir)
      continue
    }
    try {
      execFileSync('git', ['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential', 'clone', '-q', '--filter=blob:none', '--', 'https://github.com/' + repo + '.git', dest],
        { env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' }, timeout: 300_000, stdio: 'ignore' })
    } catch { pending.push(dir) }
  }
  return pending
}

async function blob(o: Location, id: string) {
  return (await git(o.staging, ['cat-file', 'blob', id])).out
}
export async function readIndex(o: Location, state: string): Promise<Index> {
  if (!validOid(state)) throw new Error('invalid_state')
  const m = JSON.parse(open(o.key, 'fleet', 'core-index', await blob(o, state + ':m')).toString()) as Index
  if (m.v !== 1 || !Array.isArray(m.packs) || !m.packs.length || !path.isAbsolute(m.data)) throw new Error('invalid_index')
  return m
}

// Run outside the server. Reuse unchanged sealed packs. Group small files by root so a new message
// never rewrites the media archive. SQLite's backup API includes committed WAL data in one image.
export async function snapshot(o: Location, previous?: string) {
  const prior = previous ? await readIndex(o, previous) : null
  const reuse = new Map(prior?.packs.map(p => [p.digest, p.blob]))
  // Large immutable files can be reused without rereading the archive on each reply.
  const large = new Map<string, Pack[]>()
  if (prior?.data === o.data) for (const p of prior.packs) {
    if (p.parts.length !== 1) continue
    const part = p.parts[0]
    const list = large.get(part.name) ?? []
    list.push(p)
    large.set(part.name, list)
  }
  const packs: Pack[] = []
  const savedPages = new Set<string>()
  let parts: Part[] = [], buffers: Buffer[] = [], size = 0
  async function flush() {
    if (!parts.length) return
    const bytes = Buffer.concat(buffers)
    const digest = sha256(bytes)
    const id = reuse.get(digest) ?? await writeBlob(o.staging, seal(o.key, digest, 'core', bytes))
    packs.push({ digest, blob: id, parts })
    parts = []; buffers = []; size = 0
  }
  async function add(name: string, file: string) {
    if (!allowed(name)) throw new Error('invalid_source')
    const st = fs.lstatSync(file)
    if (!st.isFile() || st.nlink !== 1) throw new Error('unexpected_source')
    const env = name === 'config/env' ? Buffer.from(settings(file).common.join('\n')) : null
    const stamp = st.size >= 256 * 1024 && name.startsWith('data/') && name !== 'data/weevils.db'
      ? [st.dev, st.ino, st.ctimeMs, st.mtimeMs, st.size].join('/') : undefined
    const cached = large.get(name)
    if (stamp && cached?.every(p => p.parts[0].stamp === stamp) && cached.reduce((n, p) => n + p.parts[0].length, 0) === st.size) {
      await flush()
      packs.push(...cached)
      return
    }
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
    try {
      const total = env?.length ?? st.size
      if (total + size > chunk || parts.length >= 512 || total >= 256 * 1024) await flush()
      let offset = 0
      do {
        const length = Math.min(chunk, total - offset)
        const b = env ?? Buffer.alloc(length)
        if (!env && fs.readSync(fd, b, 0, length, offset) !== length) throw new Error('short_read')
        parts.push({ stamp, name, offset, length, mode: st.mode & 0o700, time: name === 'data/weevils.db' ? 0 : Math.floor(st.mtimeMs) })
        buffers.push(b); size += length; offset += length
        if (size >= chunk || total >= 256 * 1024) await flush()
      } while (offset < total)
      if (fs.fstatSync(fd).mtimeMs !== st.mtimeMs) throw new Error('source_changed')
    } finally { fs.closeSync(fd) }
  }
  async function visit(dir: string, prefix: string) {
    for (const d of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (/^(\.git|node_modules|\.env(?:\..*)?)$|\.(tmp|lock|pid|sock|pem|key)$/.test(d.name)) continue
      if (prefix === 'data/pages/.saved' && !savedPages.has(d.name)) continue
      if (prefix.startsWith('data/pages/.saved/') && (d.name.startsWith('.') ||
        (d.isFile() && !/\.(?:html?|css|m?js|svg|txt|md|markdown|woff2?|pdf|ico|png|jpe?g|gif|webp|avif|mp[34]|mov|webm|wav|ogg)$/i.test(d.name)))) continue
      const abs = path.join(dir, d.name), name = prefix + '/' + d.name
      if (d.isDirectory() && (prefix !== 'data' || folders.has(d.name))) {
        if (prefix === 'data') await flush()
        await visit(abs, name)
        if (prefix === 'data') await flush()
      } else if (d.isFile() && fs.lstatSync(abs).nlink === 1 && allowed(name) && name !== 'data/weevils.db') await add(name, abs)
    }
  }
  // A published static page may live in a scratch directory or an untracked build
  // under a project. Copy only its web files, never a project tree, Git or credentials.
  const registry = path.join(o.data, 'pages/index.json')
  if (fs.existsSync(registry) && fs.realpathSync(registry) === registry) {
    for (const page of JSON.parse(fs.readFileSync(registry, 'utf8'))) {
      if (!/^[a-z0-9-]{1,80}$/.test(page.slug ?? '') || !page.root || page.build || !fs.existsSync(page.root)) continue
      const rel = path.relative(o.data, page.root).split(path.sep)
      if (page.root === path.join(o.data, 'pages/.saved', page.slug)) {
        savedPages.add(page.slug)
        continue
      }
      const project = path.relative(o.projects, page.root).split(path.sep)
      if (!['work', 'verification', 'release-pages', 'relay-installs', 'cli-motion', 'adaptive-preview', 'artifacts', 'presentations', 'private-previews'].includes(rel[0])
        && !(project.length > 1 && validName(project[0]))) continue
      if (fs.realpathSync(page.root) !== page.root) continue
      await flush()
      await visit(page.root, 'data/pages/.saved/' + page.slug)
      await flush()
    }
  }
  await visit(o.data, 'data')
  const db = path.join(o.data, 'weevils.db')
  if (fs.existsSync(db)) {
    const tmp = path.join(o.staging, 'db-' + process.pid)
    const conn = new DatabaseSync(db, { readOnly: true })
    try {
      await backup(conn, tmp)
      await add('data/weevils.db', tmp)
    } finally { conn.close(); fs.rmSync(tmp, { force: true }) }
  }
  for (const file of config) {
    const abs = path.join(o.config, file)
    if (file === 'secret' || file === 'env' || fs.existsSync(abs)) await add('config/' + file, abs)
  }
  await flush()
  const repos = { ...prior?.repos, ...inventory(o.projects) }
  const m: Index = { v: 1, data: o.data, projects: o.projects, repos, packs }
  if (prior && serial(m).equals(serial(prior))) return previous!
  const id = await writeBlob(o.staging, seal(o.key, 'fleet', 'core-index', serial(m)))
  // A tree tip lets git exclude the old tree's unchanged blobs during push. Two
  // unrelated parentless commits would resend the entire media archive every time.
  return mktree(o.staging, ['100644 blob ' + id + '\tm', ...[...new Set(packs.map(p => p.blob))].map(b => '100644 blob ' + b + '\t' + b)])
}

// Fully decrypt and verify into a private directory before touching the installed state.
// Move whole managed roots (including deletions) aside, preserving the local hook table.
export async function restoreSnapshot(o: Location, state: string, verifyOnly = false) {
  const index = await readIndex(o, state)
  const tmp = fs.mkdtempSync(path.join(o.data, 'lead', 'incoming-'))
  try {
    return await unpack(o, index, tmp, verifyOnly)
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
}

async function unpack(o: Location, index: Index, tmp: string, verifyOnly: boolean) {
  const staged = (n: string) => path.join(tmp, n)
  for (const p of index.packs) {
    if (!validOid(p.blob)) throw new Error('invalid_pack')
    const bytes = open(o.key, p.digest, 'core', await blob(o, p.blob))
    if (sha256(bytes) !== p.digest) throw new Error('wrong_pack')
    let pos = 0
    for (const x of p.parts) {
      if (!allowed(x.name) || !Number.isSafeInteger(x.length) || x.length < 0 || pos + x.length > bytes.length) throw new Error('invalid_part')
      const file = staged(x.name)
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
      if (x.offset && fs.statSync(file).size !== x.offset) throw new Error('missing_part')
      fs.writeFileSync(file, bytes.subarray(pos, pos + x.length), { flag: x.offset ? 'a' : 'wx', mode: 0o600 | (x.mode & 0o100) })
      fs.utimesSync(file, new Date(x.time), new Date(x.time))
      pos += x.length
    }
    if (pos !== bytes.length) throw new Error('trailing_data')
  }
  const env = path.join(o.config, 'env')
  if (!fs.statSync(staged('config/secret')).size || !fs.existsSync(staged('config/env'))) throw new Error('missing_identity')
  if (verifyOnly) return index
  fs.writeFileSync(staged('config/env'), [...settings(env).local, ...settings(staged('config/env')).common, ''].join('\n'))
  const app = staged('data/state.json')
  if (fs.existsSync(app)) {
    const local = path.join(o.data, 'state.json')
    const mine = fs.existsSync(local) ? JSON.parse(fs.readFileSync(local, 'utf8')) : {}
    fs.writeFileSync(app, serial(mergeState({ hooks: mine.hooks ?? {} }, JSON.parse(fs.readFileSync(app, 'utf8')))))
  }
  for (const file of ['pages/index.json', 'optimizers.json', 'page-band.json', 'state.json']) {
    const abs = staged('data/' + file)
    if (fs.existsSync(abs)) fs.writeFileSync(abs, serial(JSON.parse(fs.readFileSync(abs, 'utf8'), (_, v) => {
      if (typeof v !== 'string') return v
      for (const k of ['data', 'projects'] as const) if (v === index[k] || v.startsWith(index[k] + '/')) return o[k] + v.slice(index[k].length)
      return v
    })))
  }
  const registry = staged('data/pages/index.json')
  if (fs.existsSync(registry)) {
    const pages = JSON.parse(fs.readFileSync(registry, 'utf8'))
    for (const page of pages) {
      // Library links are deliberately absent. Rebuild them on first view.
      if (page.build?.type === 'library') page.build.at = 0
      if (!/^[a-z0-9-]{1,80}$/.test(page.slug ?? '') || !page.entry || path.basename(page.entry) !== page.entry) continue
      const rel = path.join('pages/.saved', page.slug)
      if (fs.existsSync(staged(path.join('data', rel, page.entry)))) page.root = path.join(o.data, rel)
    }
    fs.writeFileSync(registry, serial(pages))
  }
  const aside = fs.mkdtempSync(path.join(o.data, 'lead', 'before-'))
  const moves: [string, string][] = []
  function move(a: string, b: string) {
    fs.renameSync(a, b)
    moves.push([a, b])
  }
  try {
    for (const root of ['data', 'config'] as const) {
      const dest = o[root]
      fs.mkdirSync(staged(root), { recursive: true })
      const entries = new Set([...fs.readdirSync(dest), ...fs.readdirSync(staged(root))])
      for (const name of entries) {
        if (root === 'data' ? !folders.has(name) && !files.test(name) && !/^weevils\.db(?:-wal|-shm)?$/.test(name) : !config.has(name)) continue
        const local = path.join(dest, name), incoming = staged(root + '/' + name)
        // Keep the mode switches readable even if power is lost between two renames.
        if (root === 'config' && name === 'env') continue
        if (fs.lstatSync(local, { throwIfNoEntry: false })) move(local, path.join(aside, root + '-' + name))
        if (fs.existsSync(incoming)) move(incoming, local)
      }
    }
    if (fs.existsSync(env)) fs.copyFileSync(env, path.join(aside, 'config-env'))
    fs.renameSync(staged('config/env'), env)
  } catch (e) {
    for (const [a, b] of moves.reverse()) fs.renameSync(b, a)
    throw e
  }
  return index
}
