// One encrypted lease and one complete state in the existing vault. An atomic push compares
// both tips when publishing. No member's wall clock decides when another member can lead.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { git, mktree, NEUTRAL, open, openStaging, readKey, restoreVault, seal, text, vaultSsh, writeBlob } from './weevbook/vault.ts'
import { cloneProjects, readIndex, restoreSnapshot, snapshot, type Location } from './lead-snapshot.ts'
import { GRACE_MS, LEASE_MS, MARGIN_MS } from './lead-lease.ts'

const LEASE = 'refs/core/lease', STATE = 'refs/core/state', UPLOAD = 'refs/core/upload'
// Ciphertext is already compressed. Delta search across encrypted media only burns CPU.
const push = ['-c', 'pack.window=0', '-c', 'pack.compression=0', 'push', '-q']
const worker = fileURLToPath(import.meta.url)
export type Ticket = { term: number; holder: string; state: string; tip: string; asked: number; lifetime?: number; repos?: Record<string, string> }
const oid = (s: string) => /^[a-f0-9]{40}$/.test(s)
export function location(home = os.homedir()) {
  const data = path.join(home, '.local/share/weevils'), config = path.join(home, '.config/weevils')
  const staging = path.join(data, 'lead/core.git')
  const projects = process.env.WEEVILS_PROJECTS?.split(':')[0] || path.join(home, 'projects')
  const key = readKey(path.join(config, 'vault.key'))
  if (!key) throw new Error('missing_vault_key')
  const v = process.env.WEEVILS_VAULT?.trim()
  const remote: string = v && v !== '1' ? v : JSON.parse(fs.readFileSync(path.join(config, 'vault.json'), 'utf8')).remote
  if (!remote || /^-|^0$/.test(remote)) throw new Error('missing_vault')
  return { data, config, staging, projects, key, remote, ssh: vaultSsh(path.join(config, 'vault-deploy')) }
}

export class VaultWitness {
  o: Location & { remote: string; ssh?: string }
  constructor(o: VaultWitness['o']) { this.o = o }
  private env(): Record<string, string> { return this.o.ssh ? { GIT_SSH_COMMAND: this.o.ssh } : {} }
  async read(withState = false): Promise<Ticket> {
    const { remote, staging, key } = this.o
    await openStaging(staging)
    await git(staging, ['fetch', '-q', '--no-tags', '--no-write-fetch-head', remote, '+' + LEASE + ':refs/read/lease',
      ...(withState ? ['+' + STATE + ':refs/read/state'] : [])], { env: this.env(), timeoutMs: withState ? 900_000 : 20_000 })
    const tip = await text(staging, ['rev-parse', 'refs/read/lease'])
    const record = JSON.parse(open(key, 'fleet', 'core-lease', (await git(staging, ['cat-file', 'blob', tip + ':l'])).out).toString())
    if (!oid(record.state) || !Number.isSafeInteger(record.term) || typeof record.holder !== 'string') throw new Error('invalid_lease')
    if (withState && await text(staging, ['rev-parse', 'refs/read/state']) !== record.state) throw new Error('state_mismatch')
    return { ...record, tip, asked: 0 }
  }
  // Upload large changes outside the lease queue. Never read this scratch ref as
  // state. Overlapping uploads can only make the final compare-and-swap fail.
  async prepare(previous?: string) {
    const state = await snapshot(this.o, previous)
    if (state === previous) return { state, uploaded: false }
    const before = new Set(previous ? (await readIndex(this.o, previous)).packs.map(p => p.blob) : [])
    const { packs } = await readIndex(this.o, state)
    const bytes = packs.reduce((n, p) => before.has(p.blob) ? n : n + p.parts.reduce((sum, x) => sum + x.length, 0), 0)
    const uploaded = bytes >= 1 << 20
    if (uploaded) {
      await git(this.o.staging, [...push, this.o.remote, '+' + state + ':' + UPLOAD], { env: this.env(), timeoutMs: 890_000 })
    }
    return { state, uploaded }
  }
  async publish(old: Ticket | null, holder: string, state: string, take = false, uploaded = false, initial = false): Promise<Ticket> {
    const { remote, staging, key } = this.o
    if (!oid(state) || (old && !oid(old.tip))) throw new Error('invalid_tip')
    // Carry the encrypted project list with the lease. Followers can discover new
    // repositories without fetching a complete core snapshot at every refresh.
    const repos = old?.state === state && old.repos ? old.repos : (await readIndex(this.o, state)).repos
    const record = { repos, lifetime: LEASE_MS + GRACE_MS, term: (old?.term ?? 0) + Number(take), holder, state }
    const id = await writeBlob(staging, seal(key, 'fleet', 'core-lease', Buffer.from(JSON.stringify(record))))
    const tree = await mktree(staging, ['100644 blob ' + id + '\tl'])
    const tip = await text(staging, ['commit-tree', tree, '-m', 'lease'], { env: NEUTRAL })
    const changed = old?.state !== state
    // Remember the exact first encrypted commit before sending it. If the reply is
    // lost, only this install can resume its own unfinished first publication.
    if (initial) await git(staging, ['update-ref', 'refs/local/initial/' + tip, tip])
    const asked = Date.now()
    await git(staging, [...push, '--atomic', '--force-with-lease=' + LEASE + ':' + (old?.tip ?? ''),
      ...(changed ? ['--force-with-lease=' + STATE + ':' + (old?.state ?? '')] : []),
      ...(uploaded ? ['--force-with-lease=' + UPLOAD + ':' + state] : []),
      remote, tip + ':' + LEASE, ...(changed ? [state + ':' + STATE] : []), ...(uploaded ? [':' + UPLOAD] : [])],
      { env: this.env(), timeoutMs: old ? LEASE_MS - MARGIN_MS : 900_000 })
    await git(staging, ['update-ref', 'refs/local/state', state])
    return { ...record, asked, tip }
  }
  async heads() {
    await openStaging(this.o.staging)
    return text(this.o.staging, ['ls-remote', this.o.remote, LEASE, STATE], { env: this.env(), timeoutMs: 30_000 })
  }
  async bootstrap(me: string) {
    // A standalone install must never adopt, empty or overwrite an existing fleet.
    // Upload large packs before starting the first lease clock.
    let first: Ticket
    if (await this.heads()) {
      first = await this.read(true)
      if (first.term !== 1 || first.holder !== me ||
          first.tip !== await text(this.o.staging, ['rev-parse', 'refs/local/initial/' + first.tip])) throw new Error('fleet_exists')
    } else {
      const { state, uploaded } = await this.prepare()
      first = await this.publish(null, me, state, true, uploaded, true)
      if ((await this.read(true)).tip !== first.tip) throw new Error('lease_changed')
    }
    return first
  }
  async seed() {
    await openStaging(this.o.staging)
    return this.publish(null, '', await snapshot(this.o))
  }
  async take(expected: string, me: string) {
    const cur = await this.read(true)
    if (cur.tip !== expected) throw new Error('lease_changed')
    await restoreSnapshot(this.o, cur.state)
    return this.publish(cur, me, cur.state, true)
  }
}

// The first machine is already serving the app. Keep it running and start fencing
// its writes before admitting a second one. Concurrent installers share one attempt.
export function firstMember(me: string, persist: (changes: Record<string, string>) => void,
  start: (ticket: Ticket) => VaultFleet, ready: () => boolean) {
  let pending: Promise<void> | undefined
  let active: VaultFleet | undefined
  async function activate() {
    if (!active) {
      if (!ready()) throw new Error('fleet_unavailable')
      const { stdout } = await promisify(execFile)(process.execPath, [worker, 'bootstrap', me], { timeout: 1_800_000 })
      const first: Ticket = JSON.parse(stdout)
      if (!ready() || first.holder !== me || first.term !== 1) throw new Error('fleet_unavailable')
      // Refresh even after a slow upload or an interrupted first attempt. CAS
      // fences the original machine before we enable elections across restarts.
      const vault = new VaultWitness(location())
      const ticket = await vault.publish(first, me, first.state, false, false, true)
      if (Date.now() >= ticket.asked + LEASE_MS - MARGIN_MS) throw new Error('lease_ended')
      persist({ WEEVILS_LEAD_VAULT: '1', WEEVILS_LEAD: '1', WEEVILS_WEEVBOOK_HUB: '0' })
      active = start(ticket)
    }
    // Include edits acknowledged while the first snapshot was being packed.
    await active.checkpoint()
  }
  return () => pending ??= activate().finally(() => { pending = undefined })
}

// A candidate must observe the exact same immutable commit for the full quiet window.
// Observations never survive a process restart. A failed read cannot create an empty lease.
export class Observation {
  private tip = ''
  private since = 0
  ready(t: Ticket, now = performance.now()) {
    if (t.tip !== this.tip) { this.tip = t.tip; this.since = now }
    return !t.holder || now - this.since >= Math.max(t.lifetime ?? 0, LEASE_MS + GRACE_MS)
  }
}

export class VaultFleet {
  private vault: VaultWitness
  private ticket: Ticket | null
  private seen = new Observation()
  private pending = Promise.resolve()
  private writes = Promise.resolve()
  private queued?: Promise<void>
  private polling = false
  private syncing = false
  private stopped = false
  private until = 0
  private monotonic = 0
  constructor(ticket: Ticket | null) {
    this.vault = new VaultWitness(location())
    this.ticket = ticket
    if (ticket) this.accept(ticket)
  }
  private accept(t: Ticket) {
    this.ticket = t
    this.until = t.asked + LEASE_MS - MARGIN_MS
    this.monotonic = performance.now() + this.until - Date.now()
  }
  valid() { return !this.stopped && Date.now() < this.until && performance.now() < this.monotonic }
  deadline() { return this.until }
  stop() { this.stopped = true }
  async poll(me: string, ready: boolean, update: (t: Ticket) => void, restart: () => void) {
    if (this.polling || this.stopped) return
    this.polling = true
    try {
      const t = await this.vault.read()
      update(t)
      if (!this.stopped && ready && this.seen.ready(t)) {
        const file = path.join(this.vault.o.data, 'lead/candidate')
        fs.writeFileSync(file, JSON.stringify({ tip: t.tip, me }), { mode: 0o600 })
        restart()
      }
    } catch { console.warn('[fleet] witness unavailable') }
    finally { this.polling = false }
  }
  // Refresh journals in the background. The independent journal lock prevents competing with
  // a local push. A busy staging area or an incomplete GitHub login is retried on the next pass.
  async refresh(me: string) {
    if (this.syncing || this.stopped) return
    this.syncing = true
    try {
      await promisify(execFile)(process.execPath, [worker, 'refresh', me], { timeout: 1_800_000 })
    } catch { console.warn('[fleet] project or journal sync pending') }
    finally { this.syncing = false }
  }
  // Serialize only the short CAS. Packing is outside this queue so renewals continue.
  renew(state?: string, uploaded = false) {
    const next = this.pending.then(async () => {
      const t = this.ticket
      if (!t || !this.valid()) throw new Error('lease_ended')
      const r = await this.vault.publish(t, t.holder, state ?? t.state, false, uploaded)
      if (!this.valid()) throw new Error('lease_ended')
      this.accept(r)
    })
    this.pending = next.catch(() => {})
    return next
  }
  checkpoint() {
    if (this.queued) return this.queued
    const next = this.writes.then(async () => {
      this.queued = undefined
      if (!this.ticket || !this.valid()) throw new Error('lease_ended')
      const prev = this.ticket.state
      const { stdout } = await promisify(execFile)(process.execPath, [worker, 'pack', prev], { timeout: 900_000 })
      const { state, uploaded } = JSON.parse(stdout)
      if (state !== prev) await this.renew(state, uploaded)
      if (!this.valid()) throw new Error('lease_ended')
    })
    this.queued = next
    this.writes = next.catch(() => {})
    return next
  }
}

async function waitForLeader(vault: VaultWitness, machine: string, request: string) {
  // Check this machine's own deploy key before enrolling the first machine.
  await vault.heads()
  const url = fs.readFileSync(request, 'utf8').trim()
  const until = Date.now() + 2_400_000
  for (;;) {
    const response = await fetch(url, { method: 'POST', body: new URLSearchParams({ id: machine }),
      redirect: 'error', signal: AbortSignal.timeout(15_000) }).catch(() => null)
    const answer = await response?.text().catch(() => '')
    if (response?.status === 200 && answer?.trim() === 'ready') break
    if ((response && response.status !== 202 && response.status !== 502 && response.status !== 504) || Date.now() > until)
      throw new Error('activation_failed')
    await new Promise(resolve => setTimeout(resolve, 2000))
  }
}

async function main() {
  const [cmd, arg, extra] = process.argv.slice(2)
  const o = location(), vault = new VaultWitness(o)
  if (cmd === 'bootstrap') { console.log(JSON.stringify(await vault.bootstrap(arg))); return }
  if (cmd === 'seed') { await vault.seed(); return }
  if (cmd === 'pack') { console.log(JSON.stringify(await vault.prepare(arg))); return }
  if (cmd === 'take') { console.log(JSON.stringify(await vault.take(arg, extra))); return }
  const syncProjects = (repos: Record<string, string>) => {
    const pending = cloneProjects(o.projects, repos)
    fs.writeFileSync(path.join(o.data, 'lead/pending.json'), JSON.stringify(pending), { mode: 0o600 })
    if (pending.length) process.exitCode = 3
  }
  if (cmd === 'refresh') {
    // Use independent refs and locks. A busy journal must not prevent a project sync.
    const refresh = new VaultWitness({ ...o, staging: path.join(o.data, 'lead/refresh.git') })
    const work = await Promise.allSettled([
      refresh.read().then(t => syncProjects(t.repos ?? {})),
      restoreVault({ dir: path.join(o.data, 'weevbook'), staging: path.join(o.data, 'vault.git'), remote: o.remote, key: o.key, ssh: o.ssh, machine: arg }),
    ])
    if (work.some(r => r.status === 'rejected')) throw new Error('refresh_pending')
    return
  }
  if (['join', 'verify', 'projects'].includes(cmd)) {
    if (cmd === 'join' && extra) await waitForLeader(vault, arg, extra)
    const t = await vault.read(true)
    // Authenticate every pack before the new service can enter an election.
    const m = cmd === 'projects' ? await readIndex(vault.o, t.state) : await restoreSnapshot(vault.o, t.state, true)
    if (cmd === 'verify') return
    if (cmd === 'join') {
      const r = await restoreVault({ dir: path.join(o.data, 'weevbook'), staging: path.join(o.data, 'vault.git'), remote: o.remote, key: o.key, ssh: o.ssh, machine: arg })
      if (r.differ.length) throw new Error('divergent_journals')
    }
    syncProjects(m.repos)
    return
  }
  throw new Error('unknown_action')
}
if (process.argv[1] === worker) void main().catch(e => {
  console.error('[fleet]', e instanceof Error ? e.message : 'unavailable')
  process.exitCode = 1
})
