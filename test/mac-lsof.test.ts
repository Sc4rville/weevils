// On a Mac, lsof walks every open file of every process it examines, and the kernel's answer for each one is reported
// by Endpoint Security as a stat by /usr/sbin/lsof: Photos' database, Messages, Safari… (Mac CI, 2026-12-09; the
// family of the 4–5 Dec permission pop-ups). weevils asks netstat and ps instead (server/mac-net.ts). This test
// refuses any lsof call in the code a Mac runs, except the one helper that reads the working folder of named, vetted
// processes; and it checks the netstat readers, TypeScript and shell, against netstat's own print formats.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { listensOn, LSOF, macCwdArgs, macCwdCandidate, macCwds, macListening, macPeerIsOwn, NETSTAT, NETSTAT_ARGS, parseNetstat, parsePsProcs } from '../server/mac-net.ts'

const root = path.join(import.meta.dirname, '..')

// ---------------------------------------------------------------- netstat output, built from its print formats

const l = (s: string, w: number) => s.slice(0, w).padEnd(w)
const r = (s: string | number, w: number) => String(s).padStart(w)
/** A header and rows as netstat.tproj (inet.c, main.c print_socket_stats_*) prints `netstat -anvl -p tcp` on recent
 *  macOS: « process:pid » with the name right-aligned on 16 and the pid left-aligned on 6. */
function netstatNew(rows: { proto: string; local: string; foreign: string; state: string; name: string; pid: number }[]) {
  const head = `${l('Proto', 5)} ${l('Recv-Q', 6)} ${l('Send-Q', 6)}  ${l('Local Address', 45)} ${l('Foreign Address', 45)} ${l('(state)', 11)} ${r('rxbytes', 12)} ${r('txbytes', 12)} ${r('rhiwat', 7)} ${r('shiwat', 7)} ${r('process', 16)}:${l('pid', 6)} ${r('state', 5)} ${r('options', 8)} ${r('gencnt', 16)} ${r('flags', 8)} ${r('flags1', 8)} ${r('usecnt', 6)} ${r('rtncnt', 6)} ${r('fltrs', 5)}`
  const row = (x: (typeof rows)[number]) =>
    `${l(x.proto, 5)} ${r(0, 6)} ${r(0, 6)}  ${l(x.local, 45)} ${l(x.foreign, 45)} ${l(x.state, 11)} ${r(0, 12)} ${r(0, 12)} ${r(131072, 7)} ${r(131072, 7)} ${r(x.name, 16)}:${String(x.pid).padEnd(6)} 00102 00000106 0000000000000a1b 00000000 00000000      1      0 000000`
  return ['Active Internet connections (including servers)', head, ...rows.map(row), ''].join('\n')
}
/** Older macOS: plain « pid » and « epid » columns, no process name. */
function netstatOld(rows: { proto: string; local: string; foreign: string; state: string; pid: number }[]) {
  const head = `${l('Proto', 5)} ${l('Recv-Q', 6)} ${l('Send-Q', 6)}  ${l('Local Address', 45)} ${l('Foreign Address', 45)} ${l('(state)', 11)} ${r('rhiwat', 7)} ${r('shiwat', 7)} ${r('pid', 6)} ${r('epid', 6)} ${r('state', 5)} ${r('options', 8)}`
  const row = (x: (typeof rows)[number]) => `${l(x.proto, 5)} ${r(0, 6)} ${r(0, 6)}  ${l(x.local, 45)} ${l(x.foreign, 45)} ${l(x.state, 11)} ${r(131072, 7)} ${r(131072, 7)} ${r(x.pid, 6)} ${r(0, 6)} 0x0080 0x00000006`
  return ['Active Internet connections (including servers)', head, ...rows.map(row), ''].join('\n')
}

const NEW = netstatNew([
  { proto: 'tcp4', local: '127.0.0.1.4179', foreign: '*.*', state: 'LISTEN', name: 'node', pid: 501 },
  { proto: 'tcp46', local: '*.7000', foreign: '*.*', state: 'LISTEN', name: 'ControlCenter', pid: 412 },
  { proto: 'tcp6', local: '::1.5173', foreign: '*.*', state: 'LISTEN', name: 'node', pid: 61234 },
  { proto: 'tcp6', local: 'fe80::1%lo0.9000', foreign: '*.*', state: 'LISTEN', name: 'Google Chrome He', pid: 812 },
  { proto: 'tcp4', local: '127.0.0.1.52344', foreign: '127.0.0.1.4179', state: 'ESTABLISHED', name: 'curl', pid: 7001 },
  { proto: 'tcp4', local: '127.0.0.1.4179', foreign: '127.0.0.1.52344', state: 'ESTABLISHED', name: 'node', pid: 501 },
  { proto: 'tcp4', local: '127.0.0.1.8000', foreign: '*.*', state: 'LISTEN', name: '', pid: 61300 },
])
const OLD = netstatOld([
  { proto: 'tcp4', local: '127.0.0.1.4179', foreign: '*.*', state: 'LISTEN', pid: 501 },
  { proto: 'tcp4', local: '*.22', foreign: '*.*', state: 'LISTEN', pid: 1 },
])

describe('netstat, read without a descriptor walk', () => {
  it('reads every socket of recent macOS, « name:pid » with spaces in the name, every address form', () => {
    expect(parseNetstat(NEW)).toEqual([
      { addr: '127.0.0.1', port: 4179, faddr: '*', fport: 0, state: 'LISTEN', pid: 501 },
      { addr: '*', port: 7000, faddr: '*', fport: 0, state: 'LISTEN', pid: 412 },
      { addr: '::1', port: 5173, faddr: '*', fport: 0, state: 'LISTEN', pid: 61234 },
      { addr: 'fe80::1', port: 9000, faddr: '*', fport: 0, state: 'LISTEN', pid: 812 },
      { addr: '127.0.0.1', port: 52344, faddr: '127.0.0.1', fport: 4179, state: 'ESTABLISHED', pid: 7001 },
      { addr: '127.0.0.1', port: 4179, faddr: '127.0.0.1', fport: 52344, state: 'ESTABLISHED', pid: 501 },
      // The process went away: proc_name() gives nothing, the pid stays.
      { addr: '127.0.0.1', port: 8000, faddr: '*', fport: 0, state: 'LISTEN', pid: 61300 },
    ])
  })

  it('reads the pid column of older macOS, and survives junk', () => {
    expect(parseNetstat(OLD).map((x) => [x.port, x.pid])).toEqual([[4179, 501], [22, 1]])
    expect(parseNetstat('')).toEqual([])
    expect(parseNetstat('netstat: sysctl: net.inet.tcp.pcblist_n: Operation not permitted\ntcp4 0 0 nonsense\n')).toEqual([])
    // Without -v (no process columns): ports still read, pid unknown.
    expect(parseNetstat('tcp4       0      0  127.0.0.1.4179         *.*                    LISTEN     \n')).toEqual([{ addr: '127.0.0.1', port: 4179, faddr: '*', fport: 0, state: 'LISTEN', pid: 0 }])
    expect(listensOn(NEW, 5173)).toBe(true)
    expect(listensOn(NEW, 52344)).toBe(false)
    expect(listensOn('', 4179)).toBe(false)
  })

  it('listeners: one netstat and one ps, names and owners from ps, never lsof', async () => {
    const PS = '  501   501 /opt/homebrew/bin/node\n  412   501 /System/Library/CoreServices/ControlCenter.app/Contents/MacOS/ControlCenter\n61234   501 node\n  812   501 /Applications/Google Chrome.app/Contents/Frameworks/Google Chrome Framework.framework/Helpers/Google Chrome Helper\n'
    const run = vi.fn(async (file: string) => (file === NETSTAT ? NEW : PS))
    const { list } = await macListening(run)
    expect(list.map((x) => [x.port, x.name, x.uid])).toEqual([
      [4179, 'node', 501],
      [7000, 'ControlCenter', 501],
      [5173, 'node', 501],
      [9000, 'Google Chrome Helper', 501],
      [8000, '', undefined],
    ])
    expect(run.mock.calls).toEqual([
      [NETSTAT, NETSTAT_ARGS],
      ['/bin/ps', ['-o', 'pid=', '-o', 'uid=', '-o', 'comm=', '-p', '501,412,61234,812,61300']],
    ])
  })

  it('the peer of a loopback connection: its process from netstat, its owner from ps; weevilsd itself or another account is refused', async () => {
    const run = (uid: number) => async (file: string) => (file === NETSTAT ? NEW : `7001 ${uid} /usr/bin/curl\n`)
    expect(await macPeerIsOwn(52344, 4179, run(501), 501, 501)).toBe(true)
    expect(await macPeerIsOwn(52344, 4179, run(502), 501, 501)).toBe(false)
    // The other end of the pair is weevilsd's own socket: never the peer.
    expect(await macPeerIsOwn(4179, 52344, run(501), 501, 501)).toBe(false)
    expect(await macPeerIsOwn(52344, 4179, async () => '', 501, 501)).toBe(false)
  })
})

describe('the working folder: lsof only for named dev servers, never an Apple program or an app', () => {
  const me = 501
  it.each([
    ['/opt/homebrew/bin/node', true],
    ['node', true],
    ['/Users/sam/.local/bin/uvicorn', true],
    ['/Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework/Versions/3.9/Resources/Python.app/Contents/MacOS/Python', true],
    ['/System/Library/CoreServices/ControlCenter.app/Contents/MacOS/ControlCenter', false],
    ['/usr/libexec/rapportd', false],
    ['/usr/sbin/sshd', false],
    ['/Applications/Dropbox.app/Contents/MacOS/Dropbox', false],
    ['/Applications/Spotify.app/Contents/MacOS/Spotify', false],
    ['/Users/sam/Applications/Some.app/Contents/MacOS/Some', false],
  ])('%s → %s', (comm, ok) => {
    expect(macCwdCandidate({ uid: me, comm }, me)).toBe(ok)
  })

  it('another account’s process, or one ps no longer knows: no', () => {
    expect(macCwdCandidate({ uid: 0, comm: '/opt/homebrew/bin/node' }, me)).toBe(false)
    expect(macCwdCandidate(undefined, me)).toBe(false)
  })

  it('macCwds asks lsof only about the allowed pids, ANDed to the cwd descriptor', async () => {
    const uid = process.getuid?.() ?? 501
    const procs = parsePsProcs(`61234 ${uid} /opt/homebrew/bin/node\n  412 ${uid} /System/Library/CoreServices/ControlCenter.app/Contents/MacOS/ControlCenter\n  300     0 /usr/local/bin/postgres\n`)
    const run = vi.fn(async () => 'p61234\nfcwd\nn/Users/sam/projects/my game\n')
    expect(await macCwds([61234, 412, 300], run, procs)).toEqual(new Map([[61234, '/Users/sam/projects/my game']]))
    expect(run.mock.calls).toEqual([[LSOF, ['-b', '-w', '-a', '-p', '61234', '-d', 'cwd', '-Fn']]])
    // Nothing allowed: lsof is not started at all.
    run.mockClear()
    expect((await macCwds([412, 300], run, procs)).size).toBe(0)
    expect(run).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------- no other lsof call anywhere a Mac runs

/** Every file of the product a Mac may run: the server's code (not its tests), its scripts, the installers. */
function macCode(): string[] {
  const out: string[] = []
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (!['node_modules', 'dist', 'macos'].includes(e.name)) walk(rel)
      } else if (/\.(ts|mjs|js|sh)$/.test(e.name) ? !/\.test\.ts$/.test(e.name) : !e.name.includes('.')) out.push(rel)
    }
  }
  for (const d of ['server', 'scripts', 'bin', 'get', 'shared', 'test/lifecycle']) if (fs.existsSync(path.join(root, d))) walk(d)
  for (const f of ['install.sh']) if (fs.existsSync(path.join(root, f))) out.push(f)
  return out
}
/** A line without its comment (# in shell, // and leading * in TS/JS). Rough, enough to tell a call from a remark. */
const codeOf = (line: string, shell: boolean) => (shell ? line.replace(/(^|\s)#.*$/, '') : /^\s*(\*|\/\*|\/\/)/.test(line) ? '' : line.replace(/\s\/\/.*$/, ''))

describe('lsof is never called but by the working-folder helper', () => {
  const files = macCode()
  it('finds the code to check', () => {
    expect(files).toContain('server/mac-net.ts')
    expect(files).toContain('server/weevils-service')
    expect(files.length).toBeGreaterThan(50)
  })

  it('no file names lsof in code, except mac-net.ts (the helper) and the side talks’ list of read-only commands', () => {
    const bad: string[] = []
    for (const f of files) {
      if (f === 'server/mac-net.ts') continue
      const shell = !/\.(ts|mjs|js)$/.test(f)
      fs.readFileSync(path.join(root, f), 'utf8').split('\n').forEach((line, i) => {
        const code = codeOf(line, shell)
        if (!/\blsof\b|\bLSOF\b/.test(code)) return
        // side-guard.mjs: command names an agent may run in a side talk without asking, not a call by weevils.
        if (f === 'server/side-guard.mjs' && /READ_CMDS = new Set\(\[/.test(code)) return
        bad.push(`${f}:${i + 1}: ${line.trim()}`)
      })
    }
    expect(bad).toEqual([])
  })

  it('in the helper, lsof runs once, with macCwdArgs: named pids (-p) ANDed (-a) to cwd only, lsof\'s own stats off (-b -w)', () => {
    const src = fs.readFileSync(path.join(root, 'server/mac-net.ts'), 'utf8')
    const calls = src.split('\n').filter((line) => /\bLSOF\b/.test(codeOf(line, false)) && !/^export const LSOF =/.test(line))
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatch(/run\(LSOF, macCwdArgs\(ok\)\)/)
    const a = macCwdArgs([12, 34])
    expect(a).toEqual(['-b', '-w', '-a', '-p', '12,34', '-d', 'cwd', '-Fn'])
    for (const banned of ['-i', '-iTCP', '-u', '-t', '+D', '+d']) expect(a).not.toContain(banned)
  })
})

// ---------------------------------------------------------------- the shell side (server/weevils-service)

/** A function of weevils-service, run with a fake netstat and as if /proc/net/tcp were missing (a Mac). */
function runShell(fn: string, call: string, netstat: string): string {
  const src = fs.readFileSync(path.join(root, 'server/weevils-service'), 'utf8')
  const body = (name: string) => new RegExp(`^${name}\\(\\) \\{\\n[\\s\\S]*?\\n\\}`, 'm').exec(src)?.[0] ?? ''
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-netstat-'))
  try {
    const fake = path.join(dir, 'netstat')
    fs.writeFileSync(path.join(dir, 'out.txt'), netstat)
    fs.writeFileSync(fake, `#!/bin/sh\n[ "$*" = "-anvl -p tcp" ] || [ "$*" = "-anl -p tcp" ] || exit 9\ncat '${dir}/out.txt'\n`, { mode: 0o755 })
    const code = fn
      .split(' ')
      .map(body)
      .join('\n')
      .replaceAll('/usr/sbin/netstat', fake)
      .replaceAll('/proc/net/tcp', path.join(dir, 'none'))
    return execFileSync('bash', ['-c', `${code}\n${call}`], { encoding: 'utf8' })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

describe('weevils-service on a Mac: netstat, not lsof', () => {
  it('listening: any address, the exact port', () => {
    const ask = (p: number) => runShell('listening', `listening ${p} && echo yes || echo no`, NEW).trim()
    expect([ask(4179), ask(7000), ask(5173), ask(9000), ask(417), ask(52344)]).toEqual(['yes', 'yes', 'yes', 'yes', 'no', 'no'])
  })

  it('mac_listen_pids: the listener on 127.0.0.1:<port>, recent and older formats', () => {
    expect(runShell('mac_listen_pids', 'mac_listen_pids 127.0.0.1.4179', NEW).trim()).toBe('501')
    expect(runShell('mac_listen_pids', 'mac_listen_pids 127.0.0.1.8000', NEW).trim()).toBe('61300')
    expect(runShell('mac_listen_pids', 'mac_listen_pids 127.0.0.1.5173', NEW).trim()).toBe('')
    expect(runShell('mac_listen_pids', 'mac_listen_pids 127.0.0.1.4179', OLD).trim()).toBe('501')
  })
})
