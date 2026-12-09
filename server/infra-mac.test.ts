// The machine page on macOS (server/infra.ts): no /proc, no ss. Memory comes from vm_stat and the listening servers
// from netstat and ps (server/mac-net.ts; never lsof's walk through every open file). Run on Linux: the platform and
// the command runner are injected, the outputs are canned (built from netstat's print formats, not captured on a Mac).
import { describe, expect, it, vi } from 'vitest'
import { HOME } from './config.ts'
import { macCwds, macListeners, memUsage, refreshMem, servers } from './infra.ts'
import { availableMem } from './platform.ts'

const row = (local: string, name: string, pid: number, state = 'LISTEN') =>
  `${(local.includes(':') ? 'tcp6' : 'tcp4').padEnd(5)}      0      0  ${local.padEnd(45)} ${'*.*'.padEnd(45)} ${state.padEnd(11)}            0            0  131072  131072 ${name.padStart(16)}:${String(pid).padEnd(6)} 00102 00000106 0000000000000a1b 00000000 00000000      1      0 000000`
// `netstat -anvl -p tcp`: every socket of every user, the process as « name:pid ».
const NETSTAT = [
  'Active Internet connections (including servers)',
  'Proto Recv-Q Send-Q  Local Address                                 Foreign Address                               (state)          rxbytes      txbytes  rhiwat  shiwat          process:pid    state  options           gencnt    flags   flags1 usecnt rtncnt fltrs',
  row('*.7000', 'ControlCenter', 412),
  row('*.5000', 'ControlCenter', 412),
  row('127.0.0.1.5173', 'node', 61234),
  row('::1.8000', 'Python', 61300),
  row('127.0.0.1.8000', 'Python', 61300),
  row('fe80::1%lo0.9000', 'node', 61377),
  row('*.22', 'launchd', 1),
  '',
].join('\n')
const me = process.getuid?.() ?? 501
// `ps -o pid= -o uid= -o comm= -p …`: launchd is root's; 61377 is gone.
const PS = `  412 ${me} /System/Library/CoreServices/ControlCenter.app/Contents/MacOS/ControlCenter\n61234 ${me} /opt/homebrew/bin/node\n61300 ${me} /Library/Developer/CommandLineTools/Library/Frameworks/Python3.framework/Versions/3.9/Resources/Python.app/Contents/MacOS/Python\n    1     0 /sbin/launchd\n`
// `lsof -b -w -a -p 61234,61300 -d cwd -Fn`: the pid, the descriptor (cwd), its folder.
const cwd = (home: string) => ['p61234', 'fcwd', `n${home}/projects/my game`, 'p61300', 'fcwd', `n${home}/projects/site`, ''].join('\n')

describe('macOS — listening servers (netstat, ps)', () => {
  it('servers(): this user’s ports, the process name and its folder under ~, sorted; never lsof on an Apple program', async () => {
    const run = vi.fn(async (file: string) => (file.endsWith('netstat') ? NETSTAT : file.endsWith('ps') ? PS : cwd(HOME)))
    expect(await servers('darwin', run)).toEqual([
      // ControlCenter is the person's, but an Apple program: listed, its folder never asked.
      { port: 5000, name: 'ControlCenter', dir: undefined, url: undefined },
      { port: 5173, name: 'node', dir: '~/projects/my game', url: undefined },
      { port: 7000, name: 'ControlCenter', dir: undefined, url: undefined },
      { port: 8000, name: 'Python', dir: '~/projects/site', url: undefined },
    ])
    // launchd's port 22 (root's) and the process that went away (no owner known) are left out, like ss on Linux.
    expect(run.mock.calls).toEqual([
      ['/usr/sbin/netstat', ['-anvl', '-p', 'tcp']],
      ['/bin/ps', ['-o', 'pid=', '-o', 'uid=', '-o', 'comm=', '-p', '412,61234,61300,61377,1']],
      ['/usr/sbin/lsof', ['-b', '-w', '-a', '-p', '61234,61300', '-d', 'cwd', '-Fn']],
    ])
  })

  it('macListeners(): every listener, whoever owns it (the app needs to know a port is taken)', async () => {
    const run = vi.fn(async (file: string) => (file.endsWith('netstat') ? NETSTAT : PS))
    expect((await macListeners(run)).map((l) => [l.port, l.addr, l.pid, l.name])).toEqual([
      [7000, '*', 412, 'ControlCenter'],
      [5000, '*', 412, 'ControlCenter'],
      [5173, '127.0.0.1', 61234, 'node'],
      [8000, '::1', 61300, 'Python'],
      [8000, '127.0.0.1', 61300, 'Python'],
      [9000, 'fe80::1', 61377, ''],
      [22, '*', 1, 'launchd'],
    ])
  })

  it('nothing listening, or netstat unable to run: an empty list, no ps, no lsof', async () => {
    const run = vi.fn(async (_file: string, _args: string[]) => '')
    expect(await servers('darwin', run)).toEqual([])
    expect(await macListeners(run)).toEqual([])
    expect((await macCwds([], run)).size).toBe(0)
    expect(run).toHaveBeenCalledTimes(2)
    expect(run.mock.calls.every(([f]) => f === '/usr/sbin/netstat')).toBe(true)
  })
})

describe('macOS — memory (vm_stat)', () => {
  const GB = 1024 ** 3
  const VM_STAT = [
    'Mach Virtual Memory Statistics: (page size of 16384 bytes)',
    'Pages free:                                3204.',
    'Pages active:                            262144.',
    'Pages inactive:                          196608.',
    'Pages speculative:                         2048.',
    'Pages wired down:                        131072.',
    'Pages purgeable:                           4096.',
    'Pages occupied by compressor:             65536.',
  ].join('\n')

  it('used = total minus what vm_stat says is available, not minus os.freemem()', async () => {
    const free = () => 3204 * 16384
    const avail = await refreshMem('darwin', (p) => availableMem(p, async () => VM_STAT, free))
    expect(avail).toBe((3204 + 196608 + 2048 + 4096) * 16384)
    const m = memUsage('', 16 * GB, avail!)
    expect(m).toEqual({ total: 16 * GB, used: 16 * GB - avail!, swapTotal: 0, swapUsed: 0 })
    // 80 % here; os.freemem() alone would read 100 % (and the machine would look saturated all day).
    expect(Math.round((m.used / m.total) * 100)).toBe(80)
    expect(Math.round((memUsage('', 16 * GB, free()).used / (16 * GB)) * 100)).toBe(100)
  })

  it('vm_stat failing keeps the last value; Linux never reads it', async () => {
    const before = await refreshMem('darwin', async () => 5 * GB)
    expect(before).toBe(5 * GB)
    expect(
      await refreshMem('darwin', async () => {
        throw new Error('no vm_stat')
      }),
    ).toBe(5 * GB)
    const read = vi.fn(async () => 1)
    expect(await refreshMem('linux', read)).toBeNull()
    expect(read).not.toHaveBeenCalled()
  })

  it('Linux: /proc/meminfo as before (MemAvailable, swap)', () => {
    const txt = ['MemTotal:       16000000 kB', 'MemFree:          200000 kB', 'MemAvailable:    6000000 kB', 'SwapTotal:       2000000 kB', 'SwapFree:        1500000 kB'].join('\n')
    expect(memUsage(txt, 1, 1)).toEqual({ total: 16000000 * 1024, used: 10000000 * 1024, swapTotal: 2000000 * 1024, swapUsed: 500000 * 1024 })
  })
})
