// What listens, who holds a TCP connection and where a process works, on a Mac, without making macOS believe weevils
// reads the person's files.
//
// Why not lsof: on macOS lsof walks every descriptor of every process it examines and asks the kernel for each open
// file's vnode details (lsof's darwin dialect: process_fds() calls process_vnode(), i.e.
// proc_pidfdinfo(PROC_PIDFDVNODEPATHINFO), for every vnode descriptor, even when only network files are selected).
// The kernel answers with a stat of that file, which Endpoint Security reports as a stat by /usr/sbin/lsof: Photos'
// database, Messages' chat.db, Safari, the address book… everything the person's own apps hold open. Selecting only
// sockets (-i, -a, -u, -sTCP:…) does not skip that walk, and -b does not either: lsof(8) says -b « causes lsof to avoid
// kernel functions that might block - lstat(2), readlink(2), and stat(2) », lsof's own calls on names, not the vnode
// details the kernel gives per descriptor. Only naming the processes (-p) narrows it.
//
// So: netstat (one sysctl over the socket table; -v names each socket's last process with proc_name(), never a
// descriptor) says what listens and who is on a connection; ps says whose a process is and what it runs; lsof only
// for the working folder of a few named processes that cannot hold the person's private files (macCwdCandidate), and
// only through macCwdArgs. test/mac-lsof.test.ts refuses any other lsof call in the code a Mac runs.
import { execFile } from 'node:child_process'

/** A command's output, even when it ends in error; '' when it cannot start. */
export type Run = (file: string, args: string[]) => Promise<string>
const stdoutOf: Run = (file, args) => new Promise((resolve) => execFile(file, args, { timeout: 3000, maxBuffer: 8 << 20 }, (_e, out) => resolve(String(out ?? ''))))

/** Always there on a Mac, outside the reduced PATH of a launchd service. */
export const NETSTAT = '/usr/sbin/netstat'
export const PS = '/bin/ps'
export const LSOF = '/usr/sbin/lsof'
/** Every TCP socket (-a), numeric (-n), with its process (-v), full IPv6 addresses (-l: otherwise cut at 22
 *  characters, port included). */
export const NETSTAT_ARGS = ['-anvl', '-p', 'tcp']

export interface TcpRow {
  addr: string
  port: number
  faddr: string
  fport: number
  state: string
  /** The last process that used the socket (0: not given). */
  pid: number
}

/** « 127.0.0.1.4179 », « *.5173 », « ::1.5173 », « fe80::1%lo0.9000 », « *.* »: the address, then the port after the
 *  last dot (0 when it is *). */
function splitAddr(s: string): { addr: string; port: number } | null {
  const i = s.lastIndexOf('.')
  if (i <= 0) return null
  const port = s.slice(i + 1)
  if (port !== '*' && !/^\d+$/.test(port)) return null
  return { addr: s.slice(0, i).replace(/%.*$/, ''), port: port === '*' ? 0 : Number(port) }
}

/**
 * `netstat -anvl -p tcp` (macOS). A header names the columns after « (state) »; then one row per socket: proto,
 * Recv-Q, Send-Q, local address, foreign address, state, then the -v columns. Recent macOS writes the process as
 * « name:pid » (the name right-aligned, possibly with spaces: « Google Chrome He:812 »); older ones a « pid » column.
 */
export function parseNetstat(out: string): TcpRow[] {
  const rows: TcpRow[] = []
  let pidCol = -1
  for (const line of out.split('\n')) {
    const t = line.trim().split(/\s+/)
    if (line.includes('Local Address')) {
      const s = t.indexOf('(state)')
      pidCol = s >= 0 ? t.slice(s + 1).indexOf('pid') : -1
      continue
    }
    if (!/^tcp/.test(t[0] ?? '') || t.length < 6) continue
    const local = splitAddr(t[3])
    const foreign = splitAddr(t[4])
    if (!local || !foreign) continue
    const rest = t.slice(6)
    const named = rest.find((x) => /:\d+$/.test(x))
    const pid = named ? Number(named.slice(named.lastIndexOf(':') + 1)) : pidCol >= 0 && /^\d+$/.test(rest[pidCol] ?? '') ? Number(rest[pidCol]) : 0
    rows.push({ addr: local.addr, port: local.port, faddr: foreign.addr, fport: foreign.port, state: t[5], pid })
  }
  return rows
}

/** Every TCP socket on this Mac, every user's (the socket table is not private; nothing about files). */
export const macTcp = async (run: Run = stdoutOf) => parseNetstat(await run(NETSTAT, NETSTAT_ARGS))

export interface MacProc {
  uid: number
  /** What ps names the command: the executable's path for most, argv[0] for some (« node »). */
  comm: string
}
/** `ps -o pid= -o uid= -o comm= -p <pids>`: right-aligned pid and uid, then the command (spaces included). */
export function parsePsProcs(out: string): Map<number, MacProc> {
  const res = new Map<number, MacProc>()
  for (const line of out.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\S.*?)\s*$/.exec(line)
    if (m) res.set(Number(m[1]), { uid: Number(m[2]), comm: m[3] })
  }
  return res
}
/** Whose each process is and what it runs, in one ps call (ps reads the process table, never a descriptor). */
export const macProcs = async (pids: number[], run: Run = stdoutOf) => (pids.length ? parsePsProcs(await run(PS, ['-o', 'pid=', '-o', 'uid=', '-o', 'comm=', '-p', pids.join(',')])) : new Map<number, MacProc>())
/** The short name of a command (« /usr/local/bin/node » → « node »). */
export const procName = (comm: string | undefined) => (comm ? comm.slice(comm.lastIndexOf('/') + 1) : '')

/**
 * May lsof look at this process to read its working folder? lsof walks all of its open files, so never an Apple
 * program or an app (ControlCenter and rapportd listen as the person; Safari, Photos, Messages, Dropbox… hold their
 * private files): only a program of this user run from elsewhere, a dev server (node, python, ruby, a Homebrew
 * service). Python from the command-line tools lives in a Python.app under /Library/Developer: allowed.
 */
export function macCwdCandidate(p: MacProc | undefined, uid: number | undefined = process.getuid?.()): boolean {
  if (!p || p.uid !== uid) return false
  const c = p.comm
  if (c.includes('/Library/Developer/') || c.includes('/Contents/Developer/')) return !c.startsWith('/System/')
  return !/^\/(System|usr\/(libexec|sbin)|sbin|Library\/Apple|Applications)\//.test(c) && !c.includes('.app/')
}

/** The only lsof call weevils makes: the working folder (-d cwd) of these named processes (-p, ANDed with -a), and
 *  nothing else. Callers pass only pids macCwdCandidate allowed. -b keeps lsof's own stat/lstat/readlink off (the
 *  mount points it would stat at start), -w hides the warnings -b brings; neither stops the per-descriptor walk,
 *  hence -p. */
export const macCwdArgs = (pids: number[]) => ['-b', '-w', '-a', '-p', pids.join(','), '-d', 'cwd', '-Fn']

/** `lsof -b -w -a -p <pids> -d cwd -Fn`: p<pid>, then n<its working folder>. */
export function parseLsofCwd(out: string): Map<number, string> {
  const res = new Map<number, string>()
  let pid = 0
  for (const line of out.split('\n')) {
    if (line[0] === 'p') pid = Number(line.slice(1)) || 0
    else if (line[0] === 'n' && pid && line[1] === '/' && !res.has(pid)) res.set(pid, line.slice(1))
  }
  return res
}

/** The working folder of the processes among `pids` that lsof may look at (macCwdCandidate); the others have none. */
export async function macCwds(pids: number[], run: Run = stdoutOf, procs?: Map<number, MacProc>): Promise<Map<number, string>> {
  if (!pids.length) return new Map()
  procs ??= await macProcs(pids, run)
  const ok = pids.filter((p) => macCwdCandidate(procs.get(p)))
  return ok.length ? parseLsofCwd(await run(LSOF, macCwdArgs(ok))) : new Map()
}

export interface MacListener {
  port: number
  addr: string
  pid: number
  name: string
  uid?: number
}
/** Every listening TCP socket on this Mac, with its process's name and owner when ps still knows it. */
export async function macListening(run: Run = stdoutOf): Promise<{ list: MacListener[]; procs: Map<number, MacProc> }> {
  const rows = (await macTcp(run)).filter((r) => r.state === 'LISTEN')
  const procs = await macProcs([...new Set(rows.map((r) => r.pid).filter((p) => p > 0))], run)
  return { list: rows.map((r) => ({ port: r.port, addr: r.addr, pid: r.pid, name: procName(procs.get(r.pid)?.comm), uid: procs.get(r.pid)?.uid })), procs }
}

/** The peer of a loopback connection to `localPort` from `peerPort` is a process of this user other than this one. */
export async function macPeerIsOwn(peerPort: number, localPort: number, run: Run = stdoutOf, self = process.pid, uid = process.getuid?.()): Promise<boolean> {
  const pids = [...new Set((await macTcp(run)).filter((r) => r.port === peerPort && r.fport === localPort && r.state === 'ESTABLISHED' && r.pid > 0 && r.pid !== self).map((r) => r.pid))]
  if (!pids.length || uid == null) return false
  const procs = await macProcs(pids, run)
  return pids.some((p) => procs.get(p)?.uid === uid)
}

/** Something listens on `port` (any address), from netstat's output. */
export const listensOn = (out: string, port: number) => parseNetstat(out).some((r) => r.state === 'LISTEN' && r.port === port)
