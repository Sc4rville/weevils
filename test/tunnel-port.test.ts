// The main machine's side of a secondary machine's tunnel (server/weevils-service, run by that machine's key):
// « hold » before each connection waits while the machine is switched off in the app and answers within a second of
// « on »; a port another program took is changed for a free one, in the key and in WEEVILS_REMOTES, so the tunnel
// binds instead of being refused every few seconds with nothing said (a PC, 23/11: a preview server held 4193).
// Real sockets, a throwaway HOME; the service is never restarted for real (no unit in that HOME).
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterAll, expect, it } from 'vitest'

const service = path.join(import.meta.dirname, '..', 'server', 'weevils-service')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-tport-'))
const servers: net.Server[] = []
afterAll(() => {
  for (const s of servers) s.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

const listen = (port = 0) => new Promise<number>((resolve, reject) => {
  const s = net.createServer().listen(port, '0.0.0.0')
  s.once('error', reject)
  s.once('listening', () => (servers.push(s), resolve((s.address() as net.AddressInfo).port)))
})

function home(port: number) {
  const h = fs.mkdtempSync(path.join(dir, 'home-'))
  fs.mkdirSync(path.join(h, '.config', 'weevils', 'remotes'), { recursive: true })
  fs.mkdirSync(path.join(h, '.ssh'), { recursive: true })
  fs.writeFileSync(path.join(h, '.config', 'weevils', 'env'), `WEEVILS_REMOTES=laptop=http://127.0.0.1:4192,desk=http://127.0.0.1:${port}\n`)
  fs.writeFileSync(path.join(h, '.ssh', 'authorized_keys'),
    `ssh-ed25519 AAAAmine me@box\nrestrict,port-forwarding,permitlisten="127.0.0.1:${port}",permitopen="127.0.0.1:${port}",command="${service} remote-shell desk ${port}" ssh-ed25519 AAAAdesk weevils-join:desk\n`)
  return h
}
const until = async (ok: () => boolean, ms: number) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 100))) if (ok()) return true
  return ok()
}
const env = (h: string) => ({ PATH: process.env.PATH, HOME: h, SSH_ORIGINAL_COMMAND: 'weevils-service hold' })

it('a port another program holds: the machine gets a free one, in its key and in the remotes, and is told', async () => {
  const taken = await listen()
  const h = home(taken)
  const r = spawnSync('bash', [service, 'remote-shell', 'desk', String(taken)], { env: env(h), encoding: 'utf8', timeout: 20_000 })
  expect(r.status).toBe(0)
  const moved = Number(/^port (\d+)$/m.exec(r.stdout)?.[1])
  expect(moved).toBeGreaterThanOrEqual(4192)
  expect(moved).not.toBe(taken)
  expect(moved).not.toBe(4192)
  const keys = fs.readFileSync(path.join(h, '.ssh', 'authorized_keys'), 'utf8')
  expect(keys).toContain(`permitlisten="127.0.0.1:${moved}",permitopen="127.0.0.1:${moved}",command="${service} remote-shell desk ${moved}" ssh-ed25519 AAAAdesk weevils-join:desk`)
  expect(keys).toContain('ssh-ed25519 AAAAmine me@box')
  expect(fs.readFileSync(path.join(h, '.config', 'weevils', 'env'), 'utf8')).toContain(`WEEVILS_REMOTES=laptop=http://127.0.0.1:4192,desk=http://127.0.0.1:${moved}`)
  expect(r.stderr).toContain(`desk moved from port ${taken} (held by another program) to ${moved}`)
  // Nothing here listens on the new one.
  await expect(listen(moved)).resolves.toBe(moved)
}, 30_000)

it('a free port: the same one, nothing rewritten', async () => {
  const free = await listen()
  servers.pop()!.close()
  await new Promise((r) => setTimeout(r, 50))
  const h = home(free)
  const before = fs.readFileSync(path.join(h, '.ssh', 'authorized_keys'), 'utf8')
  const r = spawnSync('bash', [service, 'remote-shell', 'desk', String(free)], { env: env(h), encoding: 'utf8', timeout: 20_000 })
  expect(r.stdout.trim()).toBe(`port ${free}`)
  expect(fs.readFileSync(path.join(h, '.ssh', 'authorized_keys'), 'utf8')).toBe(before)
})

it('switched off in the app: the machine waits there, and goes within a second of « on »', async () => {
  const h = home(4999)
  const off = path.join(h, '.config', 'weevils', 'remotes', 'desk.off')
  fs.writeFileSync(off, '')
  const t0 = Date.now()
  const child = spawn('bash', [service, 'remote-shell', 'desk', '4999'], { env: env(h) })
  let out = ''
  child.stdout.on('data', (b: Buffer) => (out += b.toString()))
  const done = new Promise<number>((r) => child.once('exit', () => r(Date.now())))
  await new Promise((r) => setTimeout(r, 1500))
  expect(out).toBe('')
  const on = Date.now()
  fs.rmSync(off)
  const end = await done
  expect(out.trim()).toBe('port 4999')
  expect(end - on).toBeLessThan(1500)
  expect(on - t0).toBeGreaterThanOrEqual(1400)
})

it('the tunnel’s session stays while the machine is on, and ends within a second of « off »', async () => {
  const h = home(4998)
  const remotes = path.join(h, '.config', 'weevils', 'remotes')
  const child = spawn('bash', [service, 'remote-shell', 'desk', '4998'], { env: { ...env(h), SSH_ORIGINAL_COMMAND: 'weevils-service tunnel-session' } })
  const done = new Promise<number>((r) => child.once('exit', () => r(Date.now())))
  await new Promise((r) => setTimeout(r, 1500))
  expect(child.exitCode).toBeNull()
  // Which process serves that connection is noted, for hold and drop to end it (a few seconds on a loaded machine).
  expect(await until(() => fs.existsSync(path.join(remotes, 'desk.session')), 5000)).toBe(true)
  expect(fs.readFileSync(path.join(remotes, 'desk.session'), 'utf8').trim()).toMatch(/^\d+$/)
  const off = Date.now()
  fs.writeFileSync(path.join(remotes, 'desk.off'), '')
  expect((await done) - off).toBeLessThan(1500)
})

// A connection that drops: sshd goes (a session with no terminal gets no signal from it), and the tunnel's session
// must go too, by itself. It used to wait for « off » alone and loop twice a second for ever: 93 of them, after weeks
// of a laptop coming and going, choked a main machine (8 Dec 2026). A stand-in « sshd » (bash under that name) holds
// the session, straight or through a shell as sshd runs a forced command; it is killed outright, as a dropped link ends.
const gone = (pid: number) => {
  const r = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' })
  return !r.stdout.trim() || r.stdout.trim().startsWith('Z')
}
const waitGone = async (pid: number, ms: number) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    if (gone(pid)) return Date.now() - t0
    await new Promise((r) => setTimeout(r, 100))
  }
  return -1
}
function fakeSshd() {
  const bin = fs.mkdtempSync(path.join(dir, 'bin-'))
  fs.symlinkSync(spawnSync('bash', ['-c', 'command -v bash'], { encoding: 'utf8' }).stdout.trim(), path.join(bin, 'sshd'))
  return path.join(bin, 'sshd')
}
/** Starts « sshd » running the service, in the background; resolves with both pids once the service writes its own. */
function connection(h: string, script: string, args: string[], via: 'direct' | 'shell') {
  const run = `${script} ${args.join(' ')}`
  const inner = via === 'shell' ? `bash -c 'bash ${run}; true'` : `bash ${run}`
  const sshd = spawn(fakeSshd(), ['-c', `${inner} </dev/null >/dev/null 2>&1 & echo $!; wait`],
    { env: { ...env(h), SSH_ORIGINAL_COMMAND: 'weevils-service tunnel-session' }, stdio: ['ignore', 'pipe', 'ignore'] })
  return new Promise<{ sshd: number; child: number }>((resolve) => sshd.stdout.once('data', (b: Buffer) => resolve({ sshd: sshd.pid!, child: Number(b.toString().trim()) })))
}
const serviceOf = (pid: number) => {
  // The shell in between (via: shell) is not the service: the service is its child.
  const r = spawnSync('bash', ['-c', `ps -A -o pid= -o ppid= -o args= | awk '$2 == ${pid} && / remote-shell / { print $1 }'`], { encoding: 'utf8' })
  return Number(r.stdout.trim().split('\n')[0]) || pid
}

for (const via of ['direct', 'shell'] as const) {
  it(`a dropped connection (${via}): the tunnel’s session ends by itself within two seconds, and never loops on`, async () => {
    const h = home(4997)
    const c = await connection(h, service, ['remote-shell', 'desk', '4997'], via)
    const noted = path.join(h, '.config', 'weevils', 'remotes', 'desk.session')
    expect(await until(() => fs.existsSync(noted), 5000)).toBe(true)
    await new Promise((r) => setTimeout(r, 1200))
    const svc = via === 'shell' ? serviceOf(c.child) : c.child
    expect(gone(svc)).toBe(false)
    // It noted the « sshd » above it, for hold and drop to end.
    expect(fs.readFileSync(path.join(h, '.config', 'weevils', 'remotes', 'desk.session'), 'utf8').trim()).toBe(String(c.sshd))
    process.kill(c.sshd, 'SIGKILL')
    const took = await waitGone(svc, 5000)
    expect(took).toBeGreaterThanOrEqual(0)
    expect(took).toBeLessThan(2600)
    if (via === 'shell') try { process.kill(c.child) } catch { /* gone with it */ }
  }, 20_000)
}

it('reap: a tunnel process whose connection is gone ends; one on a live connection, and a command that merely names it, stay', async () => {
  const h = home(4996)
  const bin = fs.mkdtempSync(path.join(dir, 'svc-'))
  const script = path.join(bin, 'weevils-service')
  // What an older weevils-service left behind: a session loop that never looks at its connection, its sshd gone.
  fs.writeFileSync(script, '#!/usr/bin/env bash\nprintf \'%s\\n\' "$$" > "$0.ready"\nwhile :; do sleep 0.5; done\n', { mode: 0o755 })
  const spawnOrphan = (cmd: string) => Number(spawnSync('bash', ['-c', `${cmd} </dev/null >/dev/null 2>&1 & echo $!`], { env: env(h), encoding: 'utf8' }).stdout.trim())
  const orphan = spawnOrphan(`bash ${script} remote-shell desk 4996`)
  const decoy = spawnOrphan(`bash -c 'sleep 20; : ${script} remote-shell desk 4996'`)
  let held: Awaited<ReturnType<typeof connection>> | undefined
  const args = (pid: number) => spawnSync('ps', ['-ww', '-o', 'args=', '-p', String(pid)], { encoding: 'utf8' }).stdout
  try {
    // A pid alone does not prove bash opened the old file before the replacement under load.
    expect(await until(() => { try { return fs.readFileSync(`${script}.ready`,'utf8').trim()===String(orphan) } catch { return false } },5000)).toBe(true)
    fs.copyFileSync(service, `${script}.new`)
    fs.renameSync(`${script}.new`, script)
    held = await connection(h, script, ['remote-shell', 'desk', '4996'], 'direct')
    // Every one started for real (a loaded machine takes its time).
    expect(await until(() => args(orphan).includes('remote-shell') && args(decoy).includes('sleep 20')
      && fs.existsSync(path.join(h, '.config', 'weevils', 'remotes', 'desk.session')), 5000)).toBe(true)
    expect(gone(orphan)).toBe(false)
    const r = spawnSync('bash', [script, 'reap'], { env: env(h), encoding: 'utf8', timeout: 20_000 })
    expect(r.status).toBe(0)
    expect(r.stdout.trim()).toBe('reaped 1')
    expect(await waitGone(orphan, 3000)).toBeGreaterThanOrEqual(0)
    expect(gone(held.child)).toBe(false)
    expect(gone(decoy)).toBe(false)
    // Nothing left to end: it says nothing.
    expect(spawnSync('bash', [script, 'reap'], { env: env(h), encoding: 'utf8' }).stdout.trim()).toBe('')
  } finally {
    for (const p of [orphan, decoy, held?.sshd].filter((pid):pid is number=>!!pid)) try { process.kill(p, 'SIGKILL') } catch { /* gone */ }
  }
  expect(await waitGone(held!.child, 5000)).toBeGreaterThanOrEqual(0)
}, 30_000)
