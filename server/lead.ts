// The core on every machine, one leader at a time (docs/project/core-everywhere.md). This is the part that runs inside
// weevilsd once it started in its role (server/lead-role.ts):
//
// - the leader renews its lease at the witness every RENEW_MS, and stops leading (it restarts as a follower) the moment
//   it cannot be sure it still holds it; it beats every follower (term, leader, its health) and sends each one what
//   changed in its state (server/lead-mirror.ts); saturated for a while, it hands the lease to a healthy follower; not
//   the machine the person prefers, it hands it back once that one has been healthy for a while;
// - a follower sleeps: no AI, no loop, one timer that fires only if the beats stop; then it asks the witness, and takes
//   the lease once it is free (expired and past its grace), and becomes leader with the mirror it holds;
// - any core that is not leading passes every request of the app (anything that is not this machine's own tools or the
//   leader's calls) to the leader, so the phone and the browser reach it at the same address, whoever leads.
//
// A role change is a restart (process exit, the service brings it back in its new role): every part of weevilsd that
// acts for the person reads its role once, at start, from config.ts.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { cpuTimes, GRACE_MS, leaseFree, LEASE_MS, MARGIN_MS, preferenceOrder, RENEW_MS, saturated, stealBetween, Streak, witnessAt, type Health, type WitnessAnswer, type WitnessOp } from './lead-lease.ts'
import { delta, MirrorSink, pack, promote, walk, type Manifest } from './lead-mirror.ts'
import { leadDir, parseAnswer, readHubPeer, hubForwardPort, sshOptions, witnessFileIn, writeRole, peersFile, type Role } from './lead-role.ts'
import { LOCAL_TOKEN_HEADER, parseLocalToken } from './http.ts'

/** The exit code of a role change: the service starts weevilsd again at once. */
export const ROLE_EXIT = 75
const SAT_MS = Number(process.env.WEEVILS_LEAD_SAT_MS) || 120_000
const BACK_MS = Number(process.env.WEEVILS_LEAD_BACK_MS) || 10 * 60_000
const COOLDOWN_MS = Number(process.env.WEEVILS_LEAD_COOLDOWN_MS) || 10 * 60_000
const MIRROR_MS = Number(process.env.WEEVILS_LEAD_MIRROR_MS) || 30_000

export interface Peer {
  id: string
  url: string
  headers: () => Record<string, string>
}

export interface LeadDeps {
  fleet?: import('./lead-vault.ts').VaultFleet
  me: string
  role: Role
  term: number
  dataDir: string
  configDir: string
  /** The hub's SSH alias ('' on the hub). */
  hubAlias: string
  /** This machine's local token (what the hub gives a spoke so it can call it back). */
  localToken: string
  port: number
  /** Every other member this core can reach, whatever the role. */
  peers: () => Peer[]
  /** This core can serve the app (its interface is built). */
  canLead: () => boolean
  /** WEEVILS_LEAD_PREFER, ids in order. */
  prefer: string[]
  /** Leaves the process (a role change): the service restarts it. */
  exit?: (code: number) => void
  witness?: (op: WitnessOp) => Promise<WitnessAnswer | null>
  /** This machine's health now (tests); by default read from /proc and the event loop. */
  healthNow?: (role: Role) => Health
  now?: () => number
  log?: (line: string) => void
}

export interface PeerSeen {
  at: number
  term: number
  health: Health | null
  healthy: Streak
  /** What this leader knows the follower's mirror holds. */
  manifest: Manifest | null
  pushing: boolean
  error?: string
}

export interface LeadStatus {
  me: string
  role: Role
  term: number
  leader: string
  draining: boolean
  leaseUntil: number | null
  lastBeat: number | null
  health: Health
  mirror: { term: number; leader: string; files: number; at: number }
  peers: { id: string; seen: number | null; healthy: boolean | null; error?: string }[]
}

const readHealthBase = () => {
  try {
    // WEEVILS_LEAD_PROC_STAT: another file in /proc/stat's format (the two-machine test plays a hypervisor's steal).
    return cpuTimes(fs.readFileSync(process.env.WEEVILS_LEAD_PROC_STAT || '/proc/stat', 'utf8'))
  } catch {
    return null
  }
}

export class Lead {
  readonly d: LeadDeps
  role: Role
  term: number
  /** The leader as this core knows it (itself when leading). */
  leader: string
  /** Leading, until this time by this machine's clock (renewal asked at t, answered: t + LEASE - MARGIN). */
  private deadline: number | null = null
  private draining = false
  private stopped = false
  private timers: NodeJS.Timeout[] = []
  private suspicion: NodeJS.Timeout | null = null
  private lastBeat: number | null = null
  private suspectDelay = 0
  private seen = new Map<string, PeerSeen>()
  private lag = monitorEventLoopDelay({ resolution: 20 })
  private cpu = readHealthBase()
  private sat = new Streak(SAT_MS)
  private handedAt = 0
  readonly sink: MirrorSink
  private log: (line: string) => void

  constructor(d: LeadDeps) {
    this.d = d
    this.role = d.role
    this.term = d.term
    this.leader = d.role === 'leader' ? d.me : ''
    this.sink = new MirrorSink(leadDir(d.dataDir))
    this.log = d.log ?? ((l) => console.log(`[lead] ${l}`))
  }

  private now = () => (this.d.now ?? Date.now)()

  start() {
    const f = this.d.fleet
    if (f) {
      this.every(300_000, () => void f.refresh(this.d.me))
      setTimeout(() => void f.refresh(this.d.me), 15_000).unref()
      if (this.role === 'leader') {
        this.deadline = f.deadline()
        this.lag.enable()
        const renew = () => void f.renew().then(() => {
          this.deadline = f.deadline()
          void this.beatAll()
        }).catch(() => this.log('vault renewal failed'))
        this.every(RENEW_MS, renew)
        this.every(500, () => { if (!f.valid()) this.stepDown('vault lease expired', this.term) })
        this.every(MIRROR_MS, () => void f.checkpoint().catch(() => this.log('vault checkpoint failed')))
        void this.beatAll()
      } else {
        const poll = () => void f.poll(this.d.me, this.d.canLead(), (t) => {
          this.leader = t.holder
          this.term = t.term
        }, () => this.restart('follower', this.term, 'restore before claiming'))
        this.every(RENEW_MS, poll)
        poll()
      }
      return
    }
    if (this.role === 'leader') {
      // Confirmed at start (lead-role.ts): leading for a lease from now.
      this.deadline = this.now() + LEASE_MS - MARGIN_MS
      this.lag.enable()
      this.every(RENEW_MS, () => void this.renew())
      this.every(1_000, () => this.fence())
      this.every(MIRROR_MS, () => void this.mirrorAll())
      void this.renew()
      setTimeout(() => void this.mirrorAll(), 3_000).unref()
    } else {
      this.armSuspicion(LEASE_MS + GRACE_MS)
    }
    this.log(`${this.d.me} starts as ${this.role} (term ${this.term})`)
  }

  stop() {
    this.d.fleet?.stop()
    this.stopped = true
    for (const t of this.timers) clearInterval(t)
    if (this.suspicion) clearTimeout(this.suspicion)
    this.lag.disable()
  }

  private every(ms: number, f: () => void) {
    const t = setInterval(f, ms)
    t.unref()
    this.timers.push(t)
  }

  /** Acting for the person is allowed now: leading, not handing over, lease still ours by our clock. */
  leading(): boolean {
    return this.role === 'leader' && !this.draining && (this.d.fleet ? this.d.fleet.valid() : this.deadline !== null && this.now() < this.deadline)
  }

  // ---------------------------------------------------------------- the witness

  private async witness(op: WitnessOp): Promise<WitnessAnswer | null> {
    if (this.d.witness) return this.d.witness(op)
    if (!this.d.hubAlias) {
      try {
        return witnessAt(witnessFileIn(this.d.dataDir), op)
      } catch {
        return null
      }
    }
    const args = op.op === 'read' ? ['read'] : op.op === 'give' ? [op.op, String(op.term), op.to] : [op.op, String(op.term)]
    fs.mkdirSync(path.join(this.d.dataDir, 'run'), { recursive: true })
    return new Promise((resolve) => {
      execFile('ssh', [...sshOptions(this.d.dataDir), this.d.hubAlias, 'weevils-service', 'lease', this.d.me, ...args], { timeout: 15_000 }, (err, out) => resolve(err ? null : parseAnswer(String(out))))
    })
  }

  // ---------------------------------------------------------------- leader

  private async renew() {
    if (this.role !== 'leader' || this.stopped || this.draining) return
    const asked = this.now()
    const a = await this.witness({ op: 'renew', member: this.d.me, term: this.term })
    if (!a) {
      this.log(`renewal unanswered (leading until ${new Date(this.deadline ?? 0).toISOString()})`)
      this.fence()
      return
    }
    if (!a.ok) return this.stepDown(`the witness says ${a.lease.holder || 'nobody'} holds term ${a.lease.term}`, a.lease.term)
    this.deadline = asked + LEASE_MS - MARGIN_MS
    void this.beatAll()
  }

  /** The lease may have ended by our clock: stop leading now, whatever was going on. */
  private fence() {
    if (this.role === 'leader' && this.deadline !== null && this.now() >= this.deadline && !this.stopped) this.stepDown('lease not renewed in time', this.term)
  }

  health(): Health {
    if (this.d.healthNow) return this.d.healthNow(this.role)
    const cpu = readHealthBase()
    const steal = stealBetween(this.cpu, cpu)
    this.cpu = cpu
    let lag: number | null = null
    if (this.role === 'leader') {
      lag = this.lag.count ? Math.round(this.lag.percentile(99) / 1e6) : 0
      this.lag.reset()
    }
    return { steal, load: os.loadavg()[0] / Math.max(1, os.cpus().length), lag, canLead: this.d.canLead() }
  }

  private async beatAll() {
    const h = this.health()
    const now = this.now()
    this.sat.see(saturated(h), now)
    this.lastHealth = h
    await Promise.all(this.d.peers().map((p) => this.beat(p)))
    if (this.role === 'leader' && !this.d.fleet) void this.consider(now)
  }

  private lastHealth: Health | null = null

  private peerSeen(id: string): PeerSeen {
    let s = this.seen.get(id)
    if (!s) {
      s = { at: 0, term: 0, health: null, healthy: new Streak(BACK_MS), manifest: null, pushing: false }
      this.seen.set(id, s)
    }
    return s
  }

  private async call(p: Peer, method: string, route: string, body?: Buffer | object, timeout = 8_000): Promise<{ status: number; json: Record<string, unknown> }> {
    const raw = body === undefined ? undefined : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body))
    const res = await fetch(`${p.url}${route}`, {
      method,
      headers: { ...p.headers(), ...(raw ? { 'content-type': Buffer.isBuffer(body) ? 'application/gzip' : 'application/json' } : {}) },
      body: raw,
      signal: AbortSignal.timeout(timeout),
    })
    return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, unknown> }
  }

  private async beat(p: Peer) {
    const s = this.peerSeen(p.id)
    try {
      const r = await this.call(p, 'POST', '/api/lead/beat', { term: this.term, leader: this.d.me, hub: this.d.hubAlias ? undefined : { id: this.d.me, port: this.d.port, token: this.d.localToken } })
      const term = Number(r.json.term ?? 0)
      if (term > this.term) return this.stepDown(`${p.id} has seen term ${term}`, term)
      if (r.status !== 200) throw new Error(`beat ${r.status}`) // i18n-ignore: between members, logged only
      s.at = this.now()
      s.term = term
      s.health = (r.json.health as Health) ?? null
      s.healthy.see(!s.health || saturated(s.health) || !s.health.canLead, s.at)
      // Fewer files there than we think: it lost its mirror (a reinstall): sent again from its own list.
      if (s.manifest && Number(r.json.files ?? 0) < Object.keys(s.manifest).length) s.manifest = null
      s.error = undefined
    } catch (e) {
      s.error = (e as Error).message
      s.healthy.reset()
    }
  }

  /** Saturated for SAT_MS: hand over to the healthiest follower. Not the preferred machine: hand back once it has been
   *  healthy for BACK_MS. Never twice within COOLDOWN_MS but when saturated. */
  private async consider(now: number) {
    if (!this.leading()) return
    const ids = [...this.seen.keys()]
    const fresh = (id: string) => now - (this.seen.get(id)?.at ?? 0) < 3 * RENEW_MS
    const ready = (id: string) => fresh(id) && !!this.seen.get(id)?.health && !saturated(this.seen.get(id)!.health!) && !!this.seen.get(id)!.health!.canLead
    const order = preferenceOrder([this.d.me, ...ids], this.d.prefer, this.hubId())
    if (this.sat.long(now)) {
      const to = order.find((id) => id !== this.d.me && ready(id))
      if (to) return this.handTo(to, 'saturated')
      return
    }
    if (now - this.handedAt < COOLDOWN_MS) return
    const best = order[0]
    if (best !== this.d.me && ready(best) && this.seen.get(best)!.healthy.healthyFor(BACK_MS, now)) return this.handTo(best, 'hand back')
  }

  private hubId(): string {
    return this.d.hubAlias ? readHubPeer(this.d.dataDir)?.id ?? '' : this.d.me
  }

  /** A planned handover: stop acting, send the last state, give the lease, tell the new leader, restart as follower. */
  async handTo(to: string, why: string): Promise<{ ok: boolean; why?: string }> {
    if (this.d.fleet) return { ok: false, why: 'vault election' }
    if (!this.leading()) return { ok: false, why: 'not leading' }
    const p = this.d.peers().find((x) => x.id === to)
    if (!p) return { ok: false, why: 'unknown member' }
    this.log(`handing over to ${to} (${why})`)
    this.draining = true
    try {
      for (let i = 0; i < 300 && this.peerSeen(to).pushing; i++) await new Promise((r) => setTimeout(r, 200))
      const sent = await this.mirrorTo(p, 60_000)
      if (!sent) throw new Error('mirror not sent') // i18n-ignore: between members, logged only
      const a = await this.witness({ op: 'give', member: this.d.me, term: this.term, to })
      if (!a?.ok) throw new Error(`witness refused (${a?.why ?? 'no answer'})`) // i18n-ignore: between members, logged only
      this.handedAt = this.now()
      await this.call(p, 'POST', '/api/lead/promote', { term: a.lease.term, from: this.d.me }).catch(() => undefined)
      this.stepDown(`handed over to ${to} (${why})`, a.lease.term, to)
      return { ok: true }
    } catch (e) {
      this.draining = false
      this.log(`handover to ${to} failed: ${(e as Error).message}`)
      return { ok: false, why: (e as Error).message }
    }
  }

  private async mirrorAll() {
    if (this.role !== 'leader' || this.stopped) return
    for (const p of this.d.peers()) void this.mirrorTo(p, 0)
  }

  /** Send what changed to one follower; with `until` ms, keep going until everything is there. */
  private async mirrorTo(p: Peer, until: number): Promise<boolean> {
    const s = this.peerSeen(p.id)
    if (s.pushing && !until) return false
    const stopAt = this.now() + until
    s.pushing = true
    try {
      if (!s.manifest) {
        const r = await this.call(p, 'GET', '/api/lead/manifest')
        if (r.status !== 200) throw new Error(`manifest ${r.status}`) // i18n-ignore: between members, logged only
        s.manifest = (r.json.files as Manifest) ?? {}
      }
      for (;;) {
        const mine = walk(this.d.dataDir, this.d.configDir)
        const dlt = delta(mine, s.manifest)
        if (!dlt.send.length && !dlt.gone.length) return true
        const pk = pack(dlt.send, dlt.gone, this.d.dataDir, this.d.configDir)
        const r = await this.call(p, 'POST', `/api/lead/mirror?term=${this.term}&leader=${encodeURIComponent(this.d.me)}`, pk.body, 120_000)
        if (Number(r.json.term ?? 0) > this.term) {
          this.stepDown(`${p.id} has seen term ${r.json.term}`, Number(r.json.term))
          return false
        }
        if (r.status !== 200) throw new Error(`mirror ${r.status}`) // i18n-ignore: between members, logged only
        for (const [k, e] of Object.entries(pk.sent)) s.manifest[k] = e
        for (const k of pk.gone) delete s.manifest[k]
        // Everything that differed at this look is there now.
        if (dlt.full) return true
        if (until && this.now() > stopAt) return false
        if (!until) await new Promise((r) => setTimeout(r, 1_000))
      }
    } catch (e) {
      s.error = (e as Error).message
      s.manifest = null
      return false
    } finally {
      s.pushing = false
    }
  }

  /** Stop leading: the role file says follower, the process ends, the service starts it again as a follower. */
  stepDown(why: string, term: number, leader = '') {
    if (this.stopped) return
    this.log(`steps down: ${why}`)
    this.role = 'follower'
    this.deadline = null
    this.restart('follower', Math.max(term, this.term), why, leader)
  }

  private restart(role: Role, term: number, why: string, leader = '') {
    this.stopped = true
    try {
      writeRole(this.d.dataDir, { role, term, at: this.now(), why })
    } catch (e) {
      this.log(`role not written: ${(e as Error).message}`)
    }
    if (leader) this.sink.seeTerm(term, leader)
    this.stop()
    ;(this.d.exit ?? ((c) => process.exit(c)))(ROLE_EXIT)
  }

  // ---------------------------------------------------------------- follower

  private armSuspicion(ms: number) {
    if (this.suspicion) clearTimeout(this.suspicion)
    this.suspicion = setTimeout(() => void this.suspect(), ms)
    this.suspicion.unref()
  }

  /** The beats stopped: ask the witness. Taken by someone else and alive: wait for it to end. Free: take it, after a
   *  pause that grows with this machine's rank (the preferred one first). */
  private async suspect() {
    if (this.role !== 'follower' || this.stopped) return
    const a = await this.witness({ op: 'read' })
    if (!a) {
      // The hub out of reach: nothing to decide from here; ask again later, less and less often.
      this.suspectDelay = Math.min(10 * 60_000, Math.max(30_000, this.suspectDelay * 2))
      this.log(`no leader beat, witness unreachable: next look in ${Math.round(this.suspectDelay / 1000)} s`)
      return this.armSuspicion(this.suspectDelay)
    }
    this.suspectDelay = 0
    const l = a.lease
    if (l.holder === this.d.me) return this.becomeLeader(l.term, 'the witness names this machine')
    if (l.term > this.term) {
      this.term = l.term
      this.leader = l.holder
    }
    const free = leaseFree(l, a.now)
    if (!free) return this.armSuspicion(Math.max(RENEW_MS, l.expires + GRACE_MS - a.now + RENEW_MS))
    if (!this.d.canLead()) {
      this.log('the lease is free but this machine cannot serve the app: left to another')
      return this.armSuspicion(LEASE_MS)
    }
    const order = preferenceOrder([this.d.me, ...this.d.peers().map((p) => p.id)], this.d.prefer, this.hubId())
    const rank = Math.max(0, order.indexOf(this.d.me))
    if (rank) await new Promise((r) => setTimeout(r, rank * RENEW_MS))
    const t = await this.witness({ op: 'take', member: this.d.me, term: l.term })
    if (t?.ok) return this.becomeLeader(t.lease.term, `took a free lease (${l.holder || 'nobody'} held term ${l.term})`)
    this.armSuspicion(LEASE_MS)
  }

  private becomeLeader(term: number, why: string) {
    this.log(`becomes leader, term ${term}: ${why}`)
    try {
      const r = promote(this.sink, this.d.dataDir, this.d.configDir, this.now())
      this.log(`mirror in place: ${r.placed} files, ${r.displaced} set aside`)
    } catch (e) {
      this.log(`mirror not placed: ${(e as Error).message}`)
    }
    this.restart('leader', term, why)
  }

  /** A beat from the leader. */
  onBeat(b: { term?: number; leader?: string; hub?: { id: string; port: number; token: string } }): { status: number; body: Record<string, unknown> } {
    const term = Number(b.term ?? 0)
    const leader = String(b.leader ?? '')
    if (term < this.term) return { status: 409, body: { term: this.term, leader: this.leader } }
    if (this.role === 'leader') {
      if (term === this.term && leader === this.d.me) return { status: 409, body: { term: this.term } }
      // A higher term leads elsewhere: we lost it.
      this.stepDown(`${leader} leads term ${term}`, term, leader)
      return { status: 200, body: { term } }
    }
    this.term = term
    this.leader = leader
    this.lastBeat = this.now()
    this.sink.seeTerm(term, leader)
    if (b.hub) this.learnHub(b.hub)
    if (!this.d.fleet) this.armSuspicion(LEASE_MS + GRACE_MS)
    return { status: 200, body: { term: this.term, me: this.d.me, health: this.health(), files: Object.keys(this.sink.manifest()).length } }
  }

  /** The hub's core, as this spoke will reach it through its forward: its id, its port there, its token. */
  private learnHub(h: { id: string; port: number; token: string }) {
    if (!this.d.hubAlias || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(h.id) || !Number.isInteger(h.port)) return
    const token = parseLocalToken(String(h.token ?? ''))
    if (!token) return
    const cur = readHubPeer(this.d.dataDir)
    if (cur?.id !== h.id || cur.port !== h.port) {
      fs.mkdirSync(leadDir(this.d.dataDir), { recursive: true, mode: 0o700 })
      fs.writeFileSync(peersFile(this.d.dataDir), JSON.stringify({ id: h.id, port: h.port }), { mode: 0o600 })
    }
    const dir = path.join(this.d.configDir, 'remotes')
    const f = path.join(dir, `${h.id}.token`)
    const line = `X-Weevils-Local: ${token}\n`
    let had = ''
    try {
      had = fs.readFileSync(f, 'utf8')
    } catch {
      /* first time */
    }
    if (had !== line) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
      fs.writeFileSync(`${f}.tmp`, line, { mode: 0o600 })
      fs.renameSync(`${f}.tmp`, f)
    }
  }

  onMirror(body: Buffer, term: number, leader: string): { status: number; body: Record<string, unknown> } {
    if (this.d.fleet || this.role === 'leader' || term < this.term) return { status: 409, body: { term: this.term } }
    const r = this.sink.apply(body, term, leader, this.now())
    return { status: r.ok ? 200 : 409, body: { term: this.sink.term, files: r.files } }
  }

  /** The old leader gave us the lease: checked at the witness, then promoted. */
  async onPromote(b: { term?: number }): Promise<{ status: number; body: Record<string, unknown> }> {
    if (this.d.fleet || this.role === 'leader') return { status: 409, body: { term: this.term } }
    const a = await this.witness({ op: 'read' })
    if (!a || a.lease.holder !== this.d.me || a.lease.term !== Number(b.term)) return { status: 409, body: { why: 'the witness does not name this machine' } }
    setTimeout(() => this.becomeLeader(a.lease.term, `handed over by ${a.lease.from ?? 'the leader'}`), 50)
    return { status: 200, body: { term: a.lease.term } }
  }

  status(): LeadStatus {
    const now = this.now()
    return {
      me: this.d.me, role: this.role, term: this.term, leader: this.role === 'leader' ? this.d.me : this.leader, draining: this.draining,
      leaseUntil: this.deadline, lastBeat: this.lastBeat, health: this.lastHealth ?? this.health(),
      mirror: { term: this.sink.term, leader: this.sink.leader, files: Object.keys(this.sink.manifest()).length, at: this.sink.at },
      peers: this.d.peers().map((p) => {
        const s = this.seen.get(p.id)
        return { id: p.id, seen: s?.at || null, healthy: s?.health ? !saturated(s.health) && now - s.at < 3 * RENEW_MS : null, ...(s?.error ? { error: s.error } : {}) }
      }),
    }
  }

  // ---------------------------------------------------------------- the app's requests, on a core that does not lead

  /** The leader's address from here, when this core does not lead. */
  leaderPeer(): Peer | null {
    if (this.role === 'leader' || !this.leader) return null
    return this.d.peers().find((p) => p.id === this.leader) ?? null
  }

  /** Pass one request of the app to the leader, as it came (its cookie, its Host), never with a token of ours. */
  proxy(req: http.IncomingMessage, res: http.ServerResponse, clientIp: string, asMember = false): void {
    const p = this.leaderPeer()
    if (!p) {
      res.writeHead(503, { 'content-type': 'application/json', 'retry-after': '5', 'cache-control': 'no-store' })
      return void res.end(JSON.stringify({ error: 'weevils is changing machines, one moment', lead: { leader: this.leader || null } })) // i18n-ignore: short-lived, the app retries
    }
    const u = new URL(p.url)
    const headers: http.OutgoingHttpHeaders = { ...req.headers }
    delete headers[LOCAL_TOKEN_HEADER]
    if (asMember) {
      // This machine's own tool (weevils post, an agent's call) asking for what only the leader does: the leader's token,
      // as the leader's own tools would. Never for the app's requests, never for an automation's jail.
      Object.assign(headers, p.headers())
      headers.host = `127.0.0.1:${new URL(p.url).port}`
      delete headers.origin
    } else headers['x-forwarded-for'] = [headers['x-forwarded-for'], clientIp].filter(Boolean).join(', ')
    headers['x-weevils-via'] = this.d.me
    const up = http.request({ host: u.hostname, port: u.port, method: req.method, path: req.url, headers }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers)
      r.pipe(res)
    })
    up.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(502, { 'content-type': 'application/json', 'retry-after': '5' })
        res.end(JSON.stringify({ error: 'the leading machine does not answer' })) // i18n-ignore: short-lived, the app retries
      } else res.destroy()
    })
    res.on('close', () => up.destroy())
    req.pipe(up)
  }

  /** The same for a websocket (live voice). */
  proxyUpgrade(req: http.IncomingMessage, socket: import('node:stream').Duplex, head: Buffer, clientIp: string) {
    const p = this.leaderPeer()
    if (!p) return void socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n')
    const u = new URL(p.url)
    const up = net.connect(Number(u.port), u.hostname, () => {
      const lines = [`${req.method} ${req.url} HTTP/1.1`]
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        const k = req.rawHeaders[i].toLowerCase()
        if (k === LOCAL_TOKEN_HEADER || k === 'x-forwarded-for') continue
        lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`)
      }
      lines.push(`X-Forwarded-For: ${[req.headers['x-forwarded-for'], clientIp].filter(Boolean).join(', ')}`, `X-Weevils-Via: ${this.d.me}`)
      up.write(`${lines.join('\r\n')}\r\n\r\n`)
      if (head.length) up.write(head)
      up.pipe(socket)
      socket.pipe(up)
    })
    up.on('error', () => socket.destroy())
    socket.on('error', () => up.destroy())
  }
}

/** Every other member, from this machine: WEEVILS_REMOTES (with the tokens they registered), and on a spoke the hub
 *  through the SSH forward (with the token the hub gave). Read at each call: the hub's port can change. */
export function membersFrom(o: { remotes: string; dataDir: string; hubAlias: string; tokenFile: (id: string) => string }): Peer[] {
  const out = new Map<string, Peer>()
  const headers = (id: string) => (): Record<string, string> => {
    try {
      const t = parseLocalToken(fs.readFileSync(o.tokenFile(id), 'utf8'))
      return t ? { [LOCAL_TOKEN_HEADER]: t } : {}
    } catch {
      return {}
    }
  }
  for (const part of o.remotes.split(',')) {
    const i = part.indexOf('=')
    const id = part.slice(0, i).trim()
    const url = part.slice(i + 1).trim().replace(/\/$/, '')
    if (i > 0 && id && url) out.set(id, { id, url, headers: headers(id) })
  }
  if (o.hubAlias) {
    const hub = readHubPeer(o.dataDir)
    const fwd = hubForwardPort(o.dataDir)
    if (hub && fwd) out.set(hub.id, { id: hub.id, url: `http://127.0.0.1:${fwd}`, headers: headers(hub.id) })
  }
  return [...out.values()]
}

async function readRaw(req: http.IncomingMessage, max: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const c of req as AsyncIterable<Buffer>) {
    size += c.length
    if (size > max) throw new Error('too big') // i18n-ignore: machine-to-machine
    chunks.push(c)
  }
  return Buffer.concat(chunks)
}

/** The routes every core answers to the other members (and to the person's tools), under /api/lead/. The caller is
 *  trusted only with this machine's local token (`local`): the leader calls with it, the hub gave it. */
export async function leadRoute(lead: Lead, req: http.IncomingMessage, res: http.ServerResponse, url: URL, local: boolean): Promise<boolean> {
  if (!url.pathname.startsWith('/api/lead/')) return false
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    res.end(JSON.stringify(body))
  }
  const route = `${req.method} ${url.pathname}`
  // A health check from outside (a reverse proxy picking the leader): no secret in it.
  if (route === 'GET /api/lead/door') return send(lead.leading() ? 200 : 503, { leading: lead.leading() }), true
  if (!local) return send(403, { error: 'members only' }), true // i18n-ignore: machine-to-machine
  if (route === 'GET /api/lead/status') return send(200, lead.status()), true
  if (route === 'POST /api/lead/beat') {
    const b = JSON.parse((await readRaw(req, 64 << 10)).toString('utf8') || '{}')
    const r = lead.onBeat(b)
    return send(r.status, r.body), true
  }
  if (route === 'GET /api/lead/manifest') return send(200, { term: lead.sink.term, files: lead.sink.manifest() }), true
  if (route === 'POST /api/lead/mirror') {
    const r = lead.onMirror(await readRaw(req, 512 << 20), Number(url.searchParams.get('term')), url.searchParams.get('leader') ?? '')
    return send(r.status, r.body), true
  }
  if (route === 'POST /api/lead/promote') {
    const r = await lead.onPromote(JSON.parse((await readRaw(req, 64 << 10)).toString('utf8') || '{}'))
    return send(r.status, r.body), true
  }
  if (route === 'POST /api/lead/move') {
    const b = JSON.parse((await readRaw(req, 64 << 10)).toString('utf8') || '{}') as { to?: string }
    if (!lead.leading()) return send(409, { error: 'this machine does not lead', leader: lead.status().leader }), true // i18n-ignore: tool answer
    const r = await lead.handTo(String(b.to ?? ''), 'asked')
    return send(r.ok ? 200 : 409, r), true
  }
  return send(404, { error: 'unknown' }), true // i18n-ignore: between members, logged only
}
