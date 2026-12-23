// Which role this core starts in (docs/project/core-everywhere.md), decided before anything else runs: config.ts calls
// leadStart() while it loads, and ORCHESTRATOR (weevboss, For you, automations: everything that acts for the person)
// follows it. A core that was leading when it stopped leads again only after the witness confirms, at that moment, that
// it still holds the lease: on the hub by reading the witness file under its lock, elsewhere through one SSH call to
// the hub. Anything else, or no answer, and it starts as a follower: a restart never makes a second leader.
//
// No import of config.ts (it is imported by it).
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { leaseFree, witnessAt, type Lease, type WitnessAnswer, type WitnessOp } from './lead-lease.ts'

export type Role = 'leader' | 'follower'

export interface LeadStart {
  on: boolean
  role: Role
  term: number
  /** The SSH alias of the hub (WEEVILS_MAIN_HOST of service.conf); '' on the hub itself. */
  hubAlias: string
  /** id=url of every other member this core can reach (WEEVILS_REMOTES, and the hub through its forward). */
  members: string
  /** Why it starts in this role, one line for the log. */
  why: string
}

export interface RoleFile {
  role: Role
  term: number
  at: number
  why?: string
}

export const leadDir = (dataDir: string) => path.join(dataDir, 'lead')
export const roleFile = (dataDir: string) => path.join(leadDir(dataDir), 'role.json')
export const witnessFileIn = (dataDir: string) => path.join(leadDir(dataDir), 'lease.json')
/** The hub, as a spoke reaches its core: its id, its port there, and the port of the SSH forward here. */
export const peersFile = (dataDir: string) => path.join(leadDir(dataDir), 'peers.json')

export function readRole(dataDir: string): RoleFile | null {
  try {
    const r = JSON.parse(fs.readFileSync(roleFile(dataDir), 'utf8')) as RoleFile
    return r && (r.role === 'leader' || r.role === 'follower') && Number.isInteger(r.term) ? r : null
  } catch {
    return null
  }
}

export function writeRole(dataDir: string, r: RoleFile) {
  fs.mkdirSync(leadDir(dataDir), { recursive: true, mode: 0o700 })
  const tmp = `${roleFile(dataDir)}.next`
  fs.writeFileSync(tmp, JSON.stringify(r), { mode: 0o600 })
  fs.renameSync(tmp, roleFile(dataDir))
}

export interface HubPeer {
  id: string
  /** The hub core's port on the hub. */
  port: number
}

export function readHubPeer(dataDir: string): HubPeer | null {
  try {
    const p = JSON.parse(fs.readFileSync(peersFile(dataDir), 'utf8')) as HubPeer
    return p && /^[a-z0-9][a-z0-9-]{0,39}$/.test(p.id) && Number.isInteger(p.port) ? p : null
  } catch {
    return null
  }
}

/** The local port of the forward to the hub's core, as the tunnel wrote it (DATA_DIR/run/hub-forward). */
export function hubForwardPort(dataDir: string): number | null {
  try {
    const n = Number(fs.readFileSync(path.join(dataDir, 'run', 'hub-forward'), 'utf8').trim())
    return Number.isInteger(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

/** WEEVILS_MAIN_HOST of service.conf: this machine is a spoke of that hub. */
export function hubAliasIn(configDir: string, env: NodeJS.ProcessEnv = process.env): string {
  if (env.WEEVILS_MAIN_HOST?.trim()) return env.WEEVILS_MAIN_HOST.trim()
  try {
    return /^WEEVILS_MAIN_HOST=['"]?([^'"\s]+)/m.exec(fs.readFileSync(path.join(configDir, 'service.conf'), 'utf8'))?.[1] ?? ''
  } catch {
    return ''
  }
}

/** The SSH options of every witness call: never a prompt, a connection kept a minute for the next renewal. */
export const sshOptions = (dataDir: string) => [
  '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'ServerAliveInterval=10', '-o', 'ServerAliveCountMax=2',
  '-o', 'ControlMaster=auto', '-o', `ControlPath=${path.join(dataDir, 'run', 'lead-%C')}`, '-o', 'ControlPersist=60',
]

const argv = (me: string, o: WitnessOp) => (o.op === 'read' ? [me, 'read'] : o.op === 'give' ? [me, o.op, String(o.term), o.to] : [me, o.op, String(o.term)])

/** The witness's answer as a line of JSON, or null. */
export function parseAnswer(out: string): WitnessAnswer | null {
  const line = out.trim().split('\n').filter(Boolean).at(-1) ?? ''
  try {
    const a = JSON.parse(line) as WitnessAnswer
    return a && typeof a.ok === 'boolean' && a.lease && typeof a.now === 'number' ? a : null
  } catch {
    return null
  }
}

/** One witness call, synchronous (only at start). */
export function witnessSync(dataDir: string, hubAlias: string, me: string, o: WitnessOp): WitnessAnswer | null {
  if (!hubAlias) return witnessAt(witnessFileIn(dataDir), o)
  fs.mkdirSync(path.join(dataDir, 'run'), { recursive: true })
  const r = spawnSync('ssh', [...sshOptions(dataDir), hubAlias, 'weevils-service', 'lease', ...argv(me, o)], { encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'ignore'] })
  return r.status === 0 ? parseAnswer(r.stdout) : null
}

/** The decision at start, given the role file, whether this machine was a main one, and the witness. Pure but for
 *  `witness`. */
export function decideStart(o: { me: string; was: RoleFile | null; main: boolean; witness: (op: WitnessOp) => WitnessAnswer | null }): { role: Role; term: number; why: string } {
  const wantLead = o.was ? o.was.role === 'leader' : o.main
  const read = o.witness({ op: 'read' })
  if (!read) return { role: 'follower', term: o.was?.term ?? 0, why: 'witness unreachable' }
  const l: Lease = read.lease
  if (l.holder === o.me) {
    const r = o.witness({ op: 'renew', member: o.me, term: l.term })
    return r?.ok ? { role: 'leader', term: l.term, why: 'holds the lease' } : { role: 'follower', term: l.term, why: 'renewal refused' }
  }
  if (wantLead && leaseFree(l, read.now)) {
    const r = o.witness({ op: 'take', member: o.me, term: l.term })
    return r?.ok ? { role: 'leader', term: r.lease.term, why: l.term === 0 ? 'first leader' : 'lease was free' } : { role: 'follower', term: l.term, why: 'take refused' }
  }
  return { role: 'follower', term: l.term, why: l.holder ? `${l.holder} leads` : 'not the main machine' }
}

/** What config.ts asks while it loads. WEEVILS_LEAD=1 turns this on; otherwise the role is the old fixed one. */
export function leadStart(o: { dataDir: string; configDir: string; me: string; vaultTerm?: number; env?: NodeJS.ProcessEnv }): LeadStart {
  const env = o.env ?? process.env
  const hubAlias = hubAliasIn(o.configDir, env)
  const remotes = (env.WEEVILS_REMOTES ?? '').trim()
  const hub = readHubPeer(o.dataDir)
  const fwd = hubAlias ? hubForwardPort(o.dataDir) : null
  const members = [remotes, hub && fwd && !new RegExp(`(^|,)\\s*${hub.id}=`).test(remotes) ? `${hub.id}=http://127.0.0.1:${fwd}` : ''].filter(Boolean).join(',')
  const main = (env.WEEVILS_ORCHESTRATOR || (env.WEEVILS_MACHINE ? '0' : '1')) === '1'
  if (env.WEEVILS_LEAD?.trim() !== '1') return { on: false, role: main ? 'leader' : 'follower', term: 0, hubAlias, members, why: 'off' }
  if (env.WEEVILS_LEAD_VAULT === '1') {
    return { on: true, role: o.vaultTerm ? 'leader' : 'follower', term: o.vaultTerm ?? 0, hubAlias, members, why: 'vault' }
  }
  const d = decideStart({ me: o.me, was: readRole(o.dataDir), main: main && !hubAlias, witness: (op) => witnessSync(o.dataDir, hubAlias, o.me, op) })
  try {
    writeRole(o.dataDir, { role: d.role, term: d.term, at: Date.now(), why: d.why })
  } catch {
    /* read-only: decided again at the next start */
  }
  return { on: true, ...d, hubAlias, members }
}
