// The live mirror of the core's state (docs/project/core-everywhere.md): the leader sends what changed in its state to
// every follower, at its own pace; a follower only writes what it receives, in a folder of its own (DATA_DIR/lead/
// mirror), and uses it the moment it becomes leader (promote).
//
// What is mirrored: the core's state, DATA_DIR, without what is big and kept elsewhere (the weevbook and its hub, the
// checkpoints, the vault's staging: each has its own sync) and without what belongs to one machine (its token, its
// id, its tunnels, its tmux, its logs, its update). Plus two files of the person's config: the access code (`secret`)
// and the settings every machine shares (`env`, minus this machine's own lines), which a new leader reads as fleet.env.
//
// The wire: one gzip stream of records, each a line of JSON then its bytes: {"p":path,"n":size,"t":mtime,"m":mode},
// or {"p":path,"d":1} for a file gone. Every push carries the leader's term: a follower takes nothing from a lower one.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

/** Top-level entries of DATA_DIR never mirrored: kept elsewhere, too big, or this machine's own. */
export const NOT_MIRRORED = new Set([
  // kept elsewhere or rebuilt
  'hub.git', 'weevbook', 'checkpoints', 'vault.git', 'voice-cache', 'seen-threads', 'weevbook-backfilled',
  // this machine's own
  'lead', 'run', 'local-token', 'machine-id', 'install-id', 'installed-at', 'install.json', 'remotes', 'pumps', 'shims',
  'tmux-live', 'tmux-token', 'tmux-guard.log', 'terminal-unknown', 'weevilsd.log', 'tunnel.log', 'update.json',
  'update.lock', 'update.log', 'heavy', 'sys', 'disk', 'infra', 'quota-cache.json', 'tips-state.json', 'weevbook.lock',
  'weevbook.stamp', 'weevbook-sessions.jsonl', 'weevbook-hub.json', 'vault-machines.json', 'threads-inbox.jsonl',
  'login-link', 'releases', 'weevils.db-shm',
])
/** Lines of the config file that belong to one machine: never sent, never taken. */
export const MACHINE_KEYS = /^(WEEVILS_(PORT|HOOK_PORT|HOST|MACHINE|MACHINE_NAME|REMOTES|ORCHESTRATOR|PROJECTS|LOGS_DIR|INBOX_DIR|EXPOSE_SITES_DIR|CODEX_SOCKET|GENTLE|DIR|LEAD|LEAD_[A-Z_]+|TUNNEL_PORT|MAIN_HOST|WEEVBOOK_HUB|SAFE|STRUCTURED)|PATH|HOME)$/
/** A single file larger than this is not mirrored (a stray archive): said in the log. */
export const MAX_FILE = 256 << 20
/** One push carries at most this much; the rest follows in the next. */
export const MAX_PUSH = Number(process.env.WEEVILS_LEAD_PUSH_BYTES) || 64 << 20

export interface Entry {
  size: number
  mtime: number
  mode: number
}
export type Manifest = Record<string, Entry>

const skipName = (name: string) => /\.(lock|tmp|pid|sock)$|\.\d+\.tmp$|^\.#/.test(name)

/** Every mirrored file under DATA_DIR (as `data/<path>`) and the two config files (as `config/env`, `config/secret`). */
export function walk(dataDir: string, configDir?: string): Manifest {
  const out: Manifest = {}
  const visit = (abs: string, rel: string, depth: number) => {
    let names: fs.Dirent[]
    try {
      names = fs.readdirSync(abs, { withFileTypes: true })
    } catch {
      return
    }
    for (const d of names) {
      if (depth === 0 && NOT_MIRRORED.has(d.name)) continue
      if (skipName(d.name)) continue
      const a = path.join(abs, d.name)
      const r = rel ? `${rel}/${d.name}` : d.name
      if (d.isDirectory()) {
        if (depth < 12) visit(a, r, depth + 1)
      } else if (d.isFile()) {
        try {
          const st = fs.statSync(a)
          if (st.size <= MAX_FILE) out[`data/${r}`] = { size: st.size, mtime: Math.floor(st.mtimeMs), mode: st.mode & 0o777 }
        } catch {
          /* gone meanwhile */
        }
      }
    }
  }
  visit(dataDir, '', 0)
  if (configDir) {
    for (const f of ['env', 'secret']) {
      try {
        const st = fs.statSync(path.join(configDir, f))
        if (st.isFile()) out[`config/${f}`] = { size: st.size, mtime: Math.floor(st.mtimeMs), mode: 0o600 }
      } catch {
        /* none */
      }
    }
  }
  return out
}

/** The config file without this machine's own lines (and without comments). */
export function fleetEnv(text: string): string {
  return text
    .split('\n')
    .filter((l) => {
      const m = /^\s*([A-Z][A-Z0-9_]*)\s*=/.exec(l)
      return !!m && !MACHINE_KEYS.test(m[1])
    })
    .join('\n')
}

/** What to send for a follower that has `theirs`: the files that differ (oldest change first, up to MAX_PUSH bytes),
 *  and the files it has that are gone here. `full`: everything that differs fits. */
export function delta(mine: Manifest, theirs: Manifest, max = MAX_PUSH): { send: string[]; gone: string[]; full: boolean } {
  const differ = Object.keys(mine).filter((p) => {
    const t = theirs[p]
    return !t || t.size !== mine[p].size || t.mtime !== mine[p].mtime
  })
  differ.sort((a, b) => mine[a].mtime - mine[b].mtime)
  const send: string[] = []
  let bytes = 0
  for (const p of differ) {
    if (send.length && bytes + mine[p].size > max) break
    send.push(p)
    bytes += mine[p].size
  }
  const gone = Object.keys(theirs).filter((p) => !mine[p])
  return { send, gone, full: send.length === differ.length }
}

const sourceOf = (p: string, dataDir: string, configDir?: string) =>
  p.startsWith('data/') ? path.join(dataDir, p.slice(5)) : configDir && p.startsWith('config/') ? path.join(configDir, p.slice(7)) : null

/** The push: a gzip of the records. Returns what it really sent (a file gone meanwhile is sent as gone). */
export function pack(send: string[], gone: string[], dataDir: string, configDir?: string): { body: Buffer; sent: Manifest; gone: string[] } {
  const parts: Buffer[] = []
  const sent: Manifest = {}
  const goneNow = [...gone]
  for (const p of send) {
    const abs = sourceOf(p, dataDir, configDir)
    let bytes: Buffer
    let st: fs.Stats
    try {
      if (!abs) throw new Error('outside')
      st = fs.statSync(abs)
      bytes = fs.readFileSync(abs)
      if (p === 'config/env') bytes = Buffer.from(fleetEnv(bytes.toString('utf8')))
    } catch {
      goneNow.push(p)
      continue
    }
    const e: Entry = { size: p === 'config/env' ? st.size : bytes.length, mtime: Math.floor(st.mtimeMs), mode: st.mode & 0o777 }
    sent[p] = e
    parts.push(Buffer.from(`${JSON.stringify({ p, n: bytes.length, t: e.mtime, m: e.mode, s: e.size })}\n`), bytes)
  }
  for (const p of goneNow) parts.push(Buffer.from(`${JSON.stringify({ p, d: 1 })}\n`))
  return { body: zlib.gzipSync(Buffer.concat(parts), { level: 3 }), sent, gone: goneNow }
}

const SAFE_REL = /^(data\/(?!\.\.?\/)[^\0]+|config\/(env|secret))$/
const safeRel = (p: string) => SAFE_REL.test(p) && !p.split('/').some((s) => s === '..' || s === '.' || s === '')

/** A follower's copy of the leader's state: DATA_DIR/lead/mirror, its manifest beside it. */
export class MirrorSink {
  readonly root: string
  private manifestFile: string
  private m: { term: number; leader: string; files: Manifest; at: number }
  constructor(dir: string) {
    this.root = path.join(dir, 'mirror')
    this.manifestFile = path.join(dir, 'mirror.json')
    try {
      this.m = JSON.parse(fs.readFileSync(this.manifestFile, 'utf8'))
      if (!this.m || typeof this.m.files !== 'object') throw new Error('bad')
    } catch {
      this.m = { term: 0, leader: '', files: {}, at: 0 }
    }
  }
  get term() {
    return this.m.term
  }
  get leader() {
    return this.m.leader
  }
  get at() {
    return this.m.at
  }
  manifest(): Manifest {
    return this.m.files
  }
  /** One push from the leader of `term`. A lower term than the one the mirror holds: refused (fencing). */
  apply(body: Buffer, term: number, leader: string, now = Date.now()): { ok: boolean; files: number; why?: string } {
    if (term < this.m.term) return { ok: false, files: 0, why: 'stale-term' }
    const raw = zlib.gunzipSync(body)
    let at = 0
    let files = 0
    this.m.term = term
    this.m.leader = leader
    while (at < raw.length) {
      const nl = raw.indexOf(10, at)
      if (nl < 0) break
      const rec = JSON.parse(raw.subarray(at, nl).toString('utf8')) as { p: string; n?: number; t?: number; m?: number; s?: number; d?: 1 }
      at = nl + 1
      if (!safeRel(rec.p)) throw new Error(`unsafe path in mirror: ${rec.p}`) // i18n-ignore: machine-to-machine
      const abs = path.join(this.root, rec.p)
      if (rec.d) {
        fs.rmSync(abs, { force: true })
        delete this.m.files[rec.p]
        continue
      }
      const n = rec.n ?? 0
      const bytes = raw.subarray(at, at + n)
      at += n
      fs.mkdirSync(path.dirname(abs), { recursive: true, mode: 0o700 })
      const tmp = `${abs}.mirror-tmp`
      fs.writeFileSync(tmp, bytes, { mode: rec.p.startsWith('config/') ? 0o600 : (rec.m ?? 0o600) & 0o777 })
      fs.renameSync(tmp, abs)
      const t = new Date(rec.t ?? now)
      fs.utimesSync(abs, t, t)
      this.m.files[rec.p] = { size: rec.s ?? n, mtime: rec.t ?? now, mode: rec.m ?? 0o600 }
      files++
    }
    this.m.at = now
    this.save()
    return { ok: true, files }
  }
  /** A new term (a new leader): the mirror is kept as a base, its term moves on. */
  seeTerm(term: number, leader: string) {
    if (term <= this.m.term) return
    this.m.term = term
    this.m.leader = leader
    this.save()
  }
  private save() {
    fs.mkdirSync(path.dirname(this.manifestFile), { recursive: true, mode: 0o700 })
    const tmp = `${this.manifestFile}.next`
    fs.writeFileSync(tmp, JSON.stringify(this.m), { mode: 0o600 })
    fs.renameSync(tmp, this.manifestFile)
  }
}

/** state.json holds this machine's hook table too: a new leader keeps its own, and every title either side knew. */
export function mergeState(mine: Record<string, unknown>, theirs: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...theirs }
  if (mine.hooks !== undefined) out.hooks = mine.hooks
  const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
  const a = obj(mine.titles)
  const b = obj(theirs.titles)
  if (a || b) out.titles = { ...(a ?? {}), ...(b ?? {}) }
  return out
}

/** The follower becomes leader: the mirror goes into place. Its own state files of before that the leader did not have
 *  are moved aside (DATA_DIR/lead/displaced/<time>), never deleted. Returns how many files were placed. */
export function promote(sink: MirrorSink, dataDir: string, configDir: string, now = Date.now()): { placed: number; displaced: number } {
  const mirror = sink.manifest()
  let placed = 0
  let displaced = 0
  const aside = path.join(dataDir, 'lead', 'displaced', String(now))
  const here = walk(dataDir)
  for (const p of Object.keys(here)) {
    if (mirror[p] || p === 'data/state.json') continue
    const rel = p.slice(5)
    fs.mkdirSync(path.dirname(path.join(aside, rel)), { recursive: true })
    try {
      fs.renameSync(path.join(dataDir, rel), path.join(aside, rel))
      displaced++
    } catch {
      /* gone meanwhile */
    }
  }
  for (const [p, e] of Object.entries(mirror)) {
    const from = path.join(sink.root, p)
    if (p === 'config/env') {
      fs.mkdirSync(configDir, { recursive: true, mode: 0o700 })
      fs.copyFileSync(from, path.join(configDir, 'fleet.env'))
      fs.chmodSync(path.join(configDir, 'fleet.env'), 0o600)
      placed++
      continue
    }
    if (p === 'config/secret') {
      const to = path.join(configDir, 'secret')
      try {
        if (fs.readFileSync(to, 'utf8') !== fs.readFileSync(from, 'utf8')) fs.copyFileSync(to, `${to}.before-lead-${now}`)
      } catch {
        /* none before */
      }
      fs.copyFileSync(from, to)
      fs.chmodSync(to, 0o600)
      placed++
      continue
    }
    const to = path.join(dataDir, p.slice(5))
    const h = here[p]
    if (p === 'data/state.json') {
      let mine: Record<string, unknown> = {}
      try {
        mine = JSON.parse(fs.readFileSync(to, 'utf8'))
      } catch {
        /* none */
      }
      try {
        const merged = mergeState(mine, JSON.parse(fs.readFileSync(from, 'utf8')))
        fs.writeFileSync(`${to}.lead-tmp`, JSON.stringify(merged))
        fs.renameSync(`${to}.lead-tmp`, to)
        placed++
      } catch {
        /* an unreadable mirror copy: keep ours */
      }
      continue
    }
    if (h && h.size === e.size && h.mtime === e.mtime) continue
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.copyFileSync(from, `${to}.lead-tmp`)
    fs.chmodSync(`${to}.lead-tmp`, e.mode || 0o600)
    fs.renameSync(`${to}.lead-tmp`, to)
    const t = new Date(e.mtime)
    fs.utimesSync(to, t, t)
    placed++
  }
  return { placed, displaced }
}
