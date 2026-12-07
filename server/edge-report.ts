// The edge report (docs/updates.md « From main to stable, without a button »): an edge install says on GitHub how the
// commit it runs does, and docs/ci/promote.yml releases to stable a commit that ran 48 hours cleanly. Opt-in
// (WEEVILS_EDGE_REPORT=1): the maintainer's own install, which needs `gh` signed in with write access to the repository.
// The repository is the checkout's own (its origin's fetch URL), or WEEVILS_EDGE_REPO=<owner>/<repo>.
//
// For the commit weevilsd runs (dist/build.json, else the checkout's HEAD), the GitHub commit status `weevils/edge`:
// - `pending` « running on edge since … » once, at its first start;
// - `success` « 48 h clean on edge » once it has run 48 hours (restarts allowed: the clock is kept per commit in
//   DATA_DIR/edge-report.json) with no crash and no rollback;
// - `failure` when it crashed (a process of that commit ended without a stop signal: its alive marker,
//   DATA_DIR/edge-alive.json, was still there at the next start), when weevils-update rolled it back
//   (update.json last_outcome « rolled-back », last_to = that commit), when the person went back from it by hand
//   (« went-back », last_from), or when the maintainer skipped it. A failure stays: that commit never goes out.
// A look every 10 minutes, never on a request's path, gh called only when there is something to say; nothing is said when gh is missing or signed out (logged once).
// The maintainer's controls (Settings): hold every release, resume, skip one commit, promote one now.
import { execFile, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export const CONTEXT = 'weevils/edge'
export const CLEAN_MS = 48 * 3600_000
/** A look every 10 minutes (no gh call unless something changed); a refused status is tried again an hour later. */
export const REPORT_EVERY_MS = 10 * 60_000
export const REFUSED_REST_MS = 3600_000
/** The workflow that releases (docs/ci/promote.yml, installed as .github/workflows/promote.yml). */
export const WORKFLOW = 'promote.yml'
const SHA = /^[0-9a-f]{40}$/

export type EdgeStatus = 'pending' | 'success' | 'failure'
/** One commit's time on this install: since its first start here, whether it crashed, what GitHub was last told. */
export type Clock = { commit: string; since: number; crashed?: boolean; reported?: EdgeStatus }
/** Left by a running weevilsd; still there at the next start, it means that process did not stop on a signal. */
export type Marker = { commit: string; pid: number; start: number }
/** clock: the commit running; past: the last commits that ran here (going back to one finds its clock again);
 *  against: commits told failure from outside the clock (rolled back, gone back from, crashed earlier, skipped). */
export type Saved = { clock?: Clock; past?: Clock[]; against?: string[] }
export type Run = (cmd: string, args: string[]) => Promise<{ ok: boolean; out: string }>

/** What GitHub should be told now about the commit running, or nothing (already told). A failure stays. */
export function decide(clock: Clock, now: number): { state: EdgeStatus; description: string } | null {
  if (clock.reported === 'failure') return null
  // i18n-ignore: a GitHub commit status (English, read on GitHub)
  if (clock.crashed) return { state: 'failure', description: 'crashed on edge' }
  // i18n-ignore: a GitHub commit status (English, read on GitHub)
  if (now - clock.since >= CLEAN_MS) return clock.reported === 'success' ? null : { state: 'success', description: '48 h clean on edge' }
  // i18n-ignore: a GitHub commit status (English, read on GitHub)
  return clock.reported ? null : { state: 'pending', description: `running on edge since ${new Date(clock.since).toISOString()}` }
}

/** The commit weevils-update says did not work here (update.json, flat strings), or null. */
export function againstFromUpdate(update: Record<string, unknown> | null): { sha: string; description: string } | null {
  if (!update || typeof update !== 'object') return null
  const s = (k: string) => (typeof update[k] === 'string' ? (update[k] as string) : '')
  // i18n-ignore: a GitHub commit status (English, read on GitHub)
  if (s('last_outcome') === 'rolled-back' && SHA.test(s('last_to'))) return { sha: s('last_to'), description: 'rolled back on edge' }
  // i18n-ignore: a GitHub commit status (English, read on GitHub)
  if (s('last_outcome') === 'went-back' && SHA.test(s('last_from'))) return { sha: s('last_from'), description: 'gone back from by hand on edge' }
  return null
}

/**
 * The clock at this start: the same commit keeps its clock (a restart, an update to the same commit); another commit
 * starts a new one. A marker left by another process of this commit that no longer lives: a crash of this commit; one
 * of another commit: a crash of that one (crashedOther).
 */
export function startClock(prev: Clock | undefined, marker: Marker | null, commit: string, now: number, pid: number, alive: (pid: number) => boolean): { clock: Clock; crashedOther?: string } {
  const died = !!marker && marker.pid !== pid && !alive(marker.pid)
  const clock: Clock = prev?.commit === commit ? { ...prev } : { commit, since: now }
  if (died && marker!.commit === commit) clock.crashed = true
  return { clock, ...(died && marker!.commit !== commit && SHA.test(marker!.commit) ? { crashedOther: marker!.commit } : {}) }
}

/** owner/repo from a GitHub remote URL (https or ssh), or null. */
export function repoOf(url: string): string | null {
  const m = /github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(url.trim())
  return m ? `${m[1]}/${m[2]}` : null
}

/** The first run of promote.yml (cron '17 *\/6 * * *', UTC) at or after t. */
export function nextSlot(t: number): number {
  const d = new Date(t)
  const base = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  for (let k = 0; k < 8; k++) {
    const slot = base + (k * 6 * 60 + 17) * 60_000
    if (slot >= t) return slot
  }
  return base + 24 * 3600_000 + 17 * 60_000
}

const run: Run = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { timeout: 30_000, maxBuffer: 4 << 20 }, (err, out) => resolve({ ok: !err, out: String(out ?? '') }))
})

const readJson = <T>(file: string): T | null => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) as T } catch { return null }
}

export type EdgeOptions = {
  dataDir: string
  /** weevils' checkout (dist/build.json and git). */
  appDir: string
  run?: Run
  now?: () => number
  pid?: number
  alive?: (pid: number) => boolean
  /** weevils-update's state (default DATA_DIR/update.json). */
  updateFile?: string
  /** WEEVILS_EDGE_REPO, when set. */
  repo?: string
  log?: (m: string) => void
}

export class EdgeReporter {
  readonly file: string
  readonly markerFile: string
  private o: Required<Omit<EdgeOptions, 'repo'>> & { repo?: string }
  private saved: Saved = {}
  private repoName: string | null | undefined
  private logged = new Set<string>()
  private ticking: Promise<void> | null = null
  private pendingAgainst: { sha: string; description: string }[] = []
  /** When each status was last tried and refused: tried again an hour later, not at every look. */
  private refused = new Map<string, number>()

  constructor(o: EdgeOptions) {
    // Each default where the option is absent or undefined (a spread would let an undefined one through).
    this.o = {
      dataDir: o.dataDir,
      appDir: o.appDir,
      repo: o.repo,
      run: o.run ?? run,
      now: o.now ?? Date.now,
      pid: o.pid ?? process.pid,
      log: o.log ?? ((m) => console.error(`[edge] ${m}`)),
      alive: o.alive ?? ((p) => { try { process.kill(p, 0); return true } catch { return false } }),
      updateFile: o.updateFile ?? path.join(o.dataDir, 'update.json'),
    }
    this.file = path.join(o.dataDir, 'edge-report.json')
    this.markerFile = path.join(o.dataDir, 'edge-alive.json')
  }

  /** The commit weevilsd runs: its built app's (dist/build.json, rebuilt by a deploy without a restart too), else the
   *  checkout's HEAD. */
  commit(): string {
    const b = readJson<{ commit?: string }>(path.join(this.o.appDir, 'dist', 'build.json'))
    if (b?.commit && SHA.test(b.commit)) return b.commit
    try {
      const head = execFileSync('git', ['-C', this.o.appDir, 'rev-parse', 'HEAD'], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).trim()
      return SHA.test(head) ? head : ''
    } catch { return '' }
  }

  get appDir(): string { return this.o.appDir }

  get clock(): Clock | undefined { return this.saved.clock }

  /** At weevilsd's start: the clock for this commit, a crash noticed, the alive marker written. */
  start(commit = this.commit()): void {
    this.saved = readJson<Saved>(this.file) ?? {}
    if (!SHA.test(commit)) return
    const marker = readJson<Marker>(this.markerFile)
    const { clock, crashedOther } = startClock(this.known(commit), marker, commit, this.o.now(), this.o.pid, this.o.alive)
    this.switchTo(clock)
    // i18n-ignore: a GitHub commit status (English, read on GitHub)
    if (crashedOther) this.pendingAgainst.push({ sha: crashedOther, description: 'crashed on edge' })
    this.save()
    this.writeMarker({ commit, pid: this.o.pid, start: this.o.now() })
  }

  /** The clock this install already has for a commit: the running one, or one that ran here before. */
  private known(commit: string): Clock | undefined {
    return this.saved.clock?.commit === commit ? this.saved.clock : this.saved.past?.find((c) => c.commit === commit)
  }

  /** That clock becomes the running one; the one it replaces joins the last ten that ran here. */
  private switchTo(clock: Clock) {
    const cur = this.saved.clock
    const past = (this.saved.past ?? []).filter((c) => c.commit !== clock.commit && c.commit !== cur?.commit)
    this.saved.past = (cur && cur.commit !== clock.commit ? [cur, ...past] : past).slice(0, 10)
    this.saved.clock = clock
  }

  /** The marker goes when weevilsd is stopped by a signal (a restart, an update) or exits with 0: that is no crash. */
  watchSignals(): void {
    const clear = () => this.clearMarker()
    for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) {
      // Once, then the same signal again: the process ends exactly as it would have without this listener.
      process.once(sig, () => { clear(); process.kill(process.pid, sig) })
    }
    process.on('exit', (code) => { if (code === 0) clear() })
  }

  clearMarker(): void {
    const m = readJson<Marker>(this.markerFile)
    if (!m || m.pid === this.o.pid) fs.rmSync(this.markerFile, { force: true })
  }

  private writeMarker(m: Marker) {
    try {
      fs.mkdirSync(path.dirname(this.markerFile), { recursive: true })
      fs.writeFileSync(this.markerFile + '.tmp', JSON.stringify(m))
      fs.renameSync(this.markerFile + '.tmp', this.markerFile)
    } catch (e) { this.once('marker', `alive marker not written: ${(e as Error).message}`) }
  }

  private save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.saved))
      fs.renameSync(this.file + '.tmp', this.file)
    } catch (e) { this.once('save', `state not saved: ${(e as Error).message}`) }
  }

  private once(key: string, m: string) {
    if (this.logged.has(key)) return
    this.logged.add(key)
    this.o.log(m)
  }

  /** owner/repo, from WEEVILS_EDGE_REPO or the checkout's origin; null when it is not a GitHub repository. */
  async repo(): Promise<string | null> {
    if (this.repoName !== undefined) return this.repoName
    if (this.o.repo) return (this.repoName = /^[\w.-]+\/[\w.-]+$/.test(this.o.repo) ? this.o.repo : null)
    const r = await this.o.run('git', ['-C', this.o.appDir, 'remote', 'get-url', 'origin'])
    return (this.repoName = r.ok ? repoOf(r.out) : null)
  }

  /** gh, signed in, and the repository: what reporting needs. */
  private async ready(): Promise<string | null> {
    const repo = await this.repo()
    if (!repo) { this.once('repo', 'no GitHub repository for this checkout (WEEVILS_EDGE_REPO=<owner>/<repo>): nothing reported'); return null }
    const auth = await this.o.run('gh', ['auth', 'status'])
    if (!auth.ok) { this.once('gh', 'gh is missing or signed out: nothing reported'); return null }
    return repo
  }

  async setStatus(repo: string, sha: string, state: EdgeStatus, description: string): Promise<boolean> {
    const r = await this.o.run('gh', ['api', '-X', 'POST', `repos/${repo}/statuses/${sha}`, '-f', `state=${state}`, '-f', `context=${CONTEXT}`, '-f', `description=${description}`])
    if (!r.ok) {
      this.refused.set(`${sha}:${state}`, this.o.now())
      this.once(`status:${sha}:${state}`, `status ${state} on ${sha.slice(0, 7)} refused (not on GitHub, or no write access)`)
    }
    return r.ok
  }

  /** Refused less than an hour ago: not asked again yet. */
  private resting(sha: string, state: EdgeStatus) {
    const at = this.refused.get(`${sha}:${state}`)
    return at !== undefined && this.o.now() - at < REFUSED_REST_MS
  }

  /**
   * One pass: a new commit picked up (a deploy rebuilds the app without restarting weevilsd), then the running
   * commit's status when it changed and the commits weevils-update says did not work here. gh is called only when
   * there is something to say.
   */
  tick(): Promise<void> {
    if (this.ticking) return this.ticking
    // Cleared after the pass, never inside it: a pass that ends before its first await would clear it too early.
    const p: Promise<void> = this.pass().finally(() => { if (this.ticking === p) this.ticking = null })
    this.ticking = p
    return p
  }

  private async pass(): Promise<void> {
    try {
      const running = this.commit()
      if (SHA.test(running) && running !== this.saved.clock?.commit) {
        this.switchTo(this.known(running) ?? { commit: running, since: this.o.now() })
        this.save()
        this.writeMarker({ commit: running, pid: this.o.pid, start: this.o.now() })
      }
      const clock = this.saved.clock
      const against = [...this.pendingAgainst]
      const u = againstFromUpdate(readJson<Record<string, unknown>>(this.o.updateFile))
      if (u && !against.some((a) => a.sha === u.sha)) against.push(u)
      const todo = against.filter((a) => !(this.saved.against ?? []).includes(a.sha) && !this.resting(a.sha, 'failure'))
      const told = (sha: string) => (this.saved.against ?? []).includes(sha)
      const first = clock && !told(clock.commit) ? decide(clock, this.o.now()) : null
      const say = first && clock && !this.resting(clock.commit, first.state) ? first : null
      if (!say && !todo.length) return
      const repo = await this.ready()
      if (!repo) return
      for (const a of todo) {
        // i18n-ignore: a GitHub commit status (English, read on GitHub)
        if (!(await this.setStatus(repo, a.sha, 'failure', a.description))) continue
        this.saved.against = [...(this.saved.against ?? []), a.sha].slice(-50)
        this.pendingAgainst = this.pendingAgainst.filter((p) => p.sha !== a.sha)
        if (clock?.commit === a.sha) clock.reported = 'failure'
      }
      const now = clock && !told(clock.commit) ? decide(clock, this.o.now()) : null
      if (clock && now && !this.resting(clock.commit, now.state) && (await this.setStatus(repo, clock.commit, now.state, now.description))) clock.reported = now.state
      this.save()
    } catch (e) {
      this.once('tick', `report failed: ${(e as Error).message}`)
    }
  }

  /** The maintainer skipped this commit: it never goes out, and this install says nothing else about it. */
  noteSkipped(sha: string): void {
    if (this.saved.clock?.commit === sha) this.saved.clock.reported = 'failure'
    this.saved.against = [...(this.saved.against ?? []).filter((s) => s !== sha), sha].slice(-50)
    this.save()
  }
}

export type NextRelease = {
  /** The commit this install runs, and since when. */
  sha: string
  since: number
  /** Its standing on edge here; 'released' once a stable release holds it. */
  state: EdgeStatus | 'released' | null
  /** When promote.yml should release it (its first run after the 48 hours); null when it will not (failed, released, held). */
  promotesAt: number | null
  /** Every release held (the workflow disabled); null when the workflow is not installed on GitHub. */
  held: boolean | null
  lastRelease: { version: string; sha: string } | null
}
export type ReleaseOp = 'hold' | 'resume' | 'skip' | 'promote'

/** The maintainer's controls, through gh on the reporting install. */
export function releaseControls(reporter: EdgeReporter, o: { run?: Run; now?: () => number; cacheMs?: number } = {}) {
  const exec = o.run ?? run
  const now = o.now ?? Date.now
  let cache: { at: number; value: NextRelease } | null = null
  const ghJson = async (args: string[]) => {
    const r = await exec('gh', ['api', ...args])
    if (!r.ok) return null
    try { return JSON.parse(r.out) as Record<string, unknown> } catch { return null }
  }
  const resolve = async (sha: string | undefined) => {
    const want = sha || reporter.clock?.commit || ''
    if (SHA.test(want)) return want
    if (!/^[0-9a-f]{7,39}$/.test(want)) return ''
    const r = await exec('git', ['-C', reporter.appDir, 'rev-parse', '--verify', `${want}^{commit}`])
    return r.ok && SHA.test(r.out.trim()) ? r.out.trim() : ''
  }

  async function nextRelease(): Promise<NextRelease> {
    if (cache && now() - cache.at < (o.cacheMs ?? 5 * 60_000)) return cache.value
    const clock = reporter.clock
    const repo = await reporter.repo()
    const wf = repo ? await ghJson([`repos/${repo}/actions/workflows/${WORKFLOW}`]) : null
    const held = wf ? wf.state !== 'active' : null
    const latest = repo ? await ghJson([`repos/${repo}/releases/latest`]) : null
    let lastRelease: NextRelease['lastRelease'] = null
    if (latest && typeof latest.tag_name === 'string') {
      const c = await ghJson([`repos/${repo}/commits/${encodeURIComponent(latest.tag_name)}`])
      if (c && typeof c.sha === 'string') lastRelease = { version: latest.tag_name, sha: c.sha }
    }
    let state: NextRelease['state'] = clock ? (clock.reported === 'failure' || clock.crashed ? 'failure' : clock.reported ?? null) : null
    if (clock && lastRelease && (lastRelease.sha === clock.commit || (await exec('git', ['-C', reporter.appDir, 'merge-base', '--is-ancestor', clock.commit, lastRelease.sha])).ok)) state = 'released'
    const promotesAt = clock && state !== 'failure' && state !== 'released' && held !== true ? nextSlot(Math.max(clock.since + CLEAN_MS, now())) : null
    const value: NextRelease = { sha: clock?.commit ?? '', since: clock?.since ?? 0, state, promotesAt, held, lastRelease }
    cache = { at: now(), value }
    return value
  }

  async function act(op: unknown, sha?: unknown): Promise<{ ok: boolean; error?: string }> {
    const repo = await reporter.repo()
    if (!repo) return { ok: false, error: 'no_repository' }
    cache = null
    if (op === 'hold' || op === 'resume') {
      const r = await exec('gh', ['workflow', op === 'hold' ? 'disable' : 'enable', WORKFLOW, '-R', repo])
      return r.ok ? { ok: true } : { ok: false, error: 'gh_refused' }
    }
    if (op === 'skip' || op === 'promote') {
      const full = await resolve(typeof sha === 'string' ? sha : undefined)
      if (!full) return { ok: false, error: 'no_commit' }
      if (op === 'skip') {
        // i18n-ignore: a GitHub commit status (English, read on GitHub)
        if (!(await reporter.setStatus(repo, full, 'failure', 'skipped by the maintainer'))) return { ok: false, error: 'gh_refused' }
        reporter.noteSkipped(full)
        return { ok: true }
      }
      const r = await exec('gh', ['workflow', 'run', WORKFLOW, '-R', repo, '-f', `sha=${full}`])
      return r.ok ? { ok: true } : { ok: false, error: 'gh_refused' }
    }
    return { ok: false, error: 'unknown_op' }
  }

  return {
    nextRelease,
    act,
    hold: () => act('hold'),
    resume: () => act('resume'),
    skip: (sha: string) => act('skip', sha),
    promoteNow: (sha?: string) => act('promote', sha),
  }
}

/** weevilsd's start (WEEVILS_EDGE_REPORT=1): the clock, the marker, the signals, a first look in 2 minutes, then hourly. */
export function startEdgeReport(o: EdgeOptions) {
  const reporter = new EdgeReporter(o)
  reporter.start()
  reporter.watchSignals()
  setTimeout(() => void reporter.tick(), 2 * 60_000).unref()
  setInterval(() => void reporter.tick(), REPORT_EVERY_MS).unref()
  return { reporter, controls: releaseControls(reporter, { run: o.run }) }
}
