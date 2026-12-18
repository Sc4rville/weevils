// weevils-update on a git clone of the repository: it moves only to the exact main commit named in a release
// manifest signed with weevils' release key (get/sign-main.sh), checked against get/release-key.pub of the version
// installed now. Real git, real ssh-keygen, the manifest served from a file:// "setup service", a stub installer.
import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from 'vitest'

const UPDATE = path.join(import.meta.dirname, 'weevils-update')
const SIGN_MAIN = path.join(import.meta.dirname, '..', 'get', 'sign-main.sh')
const haveTools = spawnSync('ssh-keygen', ['-?']).error === undefined && spawnSync('git', ['--version']).status === 0
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-update-'))
const gitEnv = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, env: { ...process.env, ...gitEnv }, encoding: 'utf8' }).trim()
// weevilsd stand-in, in its own process (spawnSync blocks this one): answers /api/me and /api/snapshot.
let server: ChildProcess | undefined
let port = 0
const commits: Record<string, string> = {}
const key = path.join(root, 'release')
const otherKey = path.join(root, 'other')
const stableKey = path.join(root, 'stable')

beforeAll(async () => {
  if (!haveTools) return
  server = spawn(process.execPath, ['-e', `const s=require('http').createServer((q,r)=>r.writeHead(200,{'content-type':'application/json'}).end('{"sessions":[]}'));s.listen(0,'127.0.0.1',()=>console.log(s.address().port))`], { stdio: ['ignore', 'pipe', 'inherit'] })
  port = await new Promise<number>((r) => server!.stdout!.once('data', (d) => r(Number(String(d).trim()))))
  for (const k of [key, otherKey, stableKey]) execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'weevils-release', '-f', k])
  // History: c0 (no release key yet), c1 (the key), c2, c3 — origin/main is at c3.
  const seed = path.join(root, 'seed')
  fs.mkdirSync(path.join(seed, 'server'), { recursive: true })
  git(root, 'init', '-q', '--bare', '-b', 'main', 'origin.git')
  git(root, 'init', '-q', '-b', 'main', 'seed')
  // The installer stand-in builds « the app » and says ok, or fails on purpose when the version carries broken-install.
  fs.writeFileSync(path.join(seed, 'install.sh'), `#!/bin/sh
mkdir -p dist && echo app > dist/index.html
if [ -f "$HOME/track-service" ]; then
  sha=$(git rev-parse HEAD)
  mkdir -p next/dist
  echo app > next/dist/index.html
  printf '{"commit":"%s"}' "$sha" > dist/build.json
  cp dist/build.json next/dist/build.json
  echo "$sha" >> "$HOME/installs"
fi
if [ -f broken-install ]; then echo status=failed; else echo status=ok; fi
`, { mode: 0o755 })
  fs.writeFileSync(path.join(seed, 'server', 'install.sh'), '#!/bin/sh\n', { mode: 0o755 })
  const commit = (name: string, change: () => void) => {
    change()
    git(seed, 'add', '-A')
    git(seed, 'commit', '-q', '-m', name)
    commits[name] = git(seed, 'rev-parse', 'HEAD')
  }
  commit('c0', () => fs.writeFileSync(path.join(seed, 'v'), '0'))
  commit('c1', () => { fs.mkdirSync(path.join(seed, 'get')); fs.copyFileSync(key + '.pub', path.join(seed, 'get', 'release-key.pub')) })
  commit('c2', () => {
    fs.writeFileSync(path.join(seed, 'v'), '2')
    fs.writeFileSync(path.join(seed, 'server', 'weevils-update'), '#!/bin/sh\necho 2 >> "$HOME/ran-updater"\n')
  })
  commit('c3', () => fs.writeFileSync(path.join(seed, 'v'), '3'))
  commit('c4', () => fs.copyFileSync(stableKey + '.pub', path.join(seed, 'get', 'stable-key.pub')))
  commit('c5', () => {
    fs.writeFileSync(path.join(seed, 'v'), '5')
    fs.writeFileSync(path.join(seed, 'server', 'weevils-update'), '#!/bin/sh\necho 5 >> "$HOME/ran-updater"\n')
  })
  commit('c6', () => fs.writeFileSync(path.join(seed, 'broken'), 'this version does not start'))
  // next starts where main is (docs/release-workflow.md); a test that needs it ahead pushes it on.
  git(seed, 'push', '-q', path.join(root, 'origin.git'), 'main', 'main:next')
  // A security fix on c1 (get/security-fixes gains a line), on a branch of its own: a version that never waits.
  git(seed, 'checkout', '-q', '-b', 'sec', commits.c1)
  commit('c2s', () => { fs.writeFileSync(path.join(seed, 'v'), '2s'); fs.writeFileSync(path.join(seed, 'get', 'security-fixes'), '# one line per fix\n2026-12-17 a fix\n') })
  git(seed, 'push', '-q', path.join(root, 'origin.git'), 'sec')
})
afterAll(() => {
  server?.kill()
  fs.rmSync(root, { recursive: true, force: true })
})

/** A fresh install: HOME with a clone at <at>, a "setup service" folder with a manifest naming <names>, signed by <by>
 *  (main.txt, and next.txt naming <onNext>, the same commit unless said). */
function install(at: string, names: string, by: string = key, folder = 'weevils', onNext = names) {
  const home = fs.mkdtempSync(path.join(root, 'home-'))
  const dir = path.join(home, folder)
  git(root, 'clone', '-q', path.join(root, 'origin.git'), dir)
  git(dir, 'reset', '-q', '--hard', commits[at])
  fs.mkdirSync(path.join(home, '.config', 'weevils'), { recursive: true })
  // server/install.sh records the clone it ran from.
  fs.writeFileSync(path.join(home, '.config', 'weevils', 'service.conf'), `WEEVILS_ROLE=main\nWEEVILS_DIR=${dir}\n`)
  fs.writeFileSync(path.join(home, '.config', 'weevils', 'env'), `WEEVILS_PORT=${port}\n`)
  const get = path.join(home, 'get')
  fs.mkdirSync(get)
  execFileSync('bash', [SIGN_MAIN, commits[names], path.join(get, 'main.txt')], { env: { ...process.env, WEEVILS_RELEASE_KEY: by, WEEVILS_RELEASE_SIGNER: '' } })
  execFileSync('bash', [SIGN_MAIN, commits[onNext], path.join(get, 'next.txt'), 'next'], { env: { ...process.env, WEEVILS_RELEASE_KEY: by, WEEVILS_RELEASE_SIGNER: '' } })
  return { home, dir, get }
}
/** The health check, short: weevilsd has 3 s to answer and is checked again at once. */
const health = { WEEVILS_HEALTH_WAIT: '3', WEEVILS_HEALTH_HOLD: '0' }
function update(i: { home: string; get: string }, PATH = process.env.PATH, arg = '--now') {
  spawnSync('bash', [UPDATE, ...(arg ? [arg] : [])], { env: { PATH, HOME: i.home, WEEVILS_UPDATE_URL: `file://${i.get}`, WEEVILS_RELEASES_URL: `file://${i.get}`, ...health, ...gitEnv }, encoding: 'utf8', timeout: 60_000 })
  try { return fs.readFileSync(path.join(i.home, '.local', 'share', 'weevils', 'update.log'), 'utf8') } catch { return '' }
}
/** Every command of this PATH but one (flock: the PATH of a Mac as far as locking goes; ssh-keygen: no OpenSSH). */
function pathWithout(cmd = 'flock') {
  const bin = path.join(root, `no-${cmd}`)
  if (fs.existsSync(bin)) return bin
  fs.mkdirSync(bin)
  for (const dir of (process.env.PATH ?? '').split(':')) {
    let names: string[] = []
    try { names = fs.readdirSync(dir) } catch { continue }
    for (const n of names) if (n !== cmd && !fs.existsSync(path.join(bin, n))) try { fs.symlinkSync(path.join(dir, n), path.join(bin, n)) } catch { /* a name taken twice */ }
  }
  return bin
}
const pathWithoutFlock = () => pathWithout('flock')

describe.skipIf(!haveTools)('weevils-update, a git clone: only the signed commit', { timeout: 30_000 }, () => {
  it('the manifest is one signed line naming the commit', () => {
    const i = install('c1', 'c2')
    expect(fs.readFileSync(path.join(i.get, 'main.txt'), 'utf8')).toBe(`weevils-release main ${commits.c2}\n`)
    expect(fs.readFileSync(path.join(i.get, 'main.txt.sig'), 'utf8')).toContain('BEGIN SSH SIGNATURE')
  })
  it('valid: fast-forwards to exactly the signed commit, not to the newer one on GitHub', () => {
    const i = install('c1', 'c2')
    const log = update(i)
    expect(git(i.dir, 'rev-parse', 'HEAD')).toBe(commits.c2)
    expect(log).toMatch(/updated to/)
  })
  it('a clone kept in another folder (~/projects/weevils): the one the install recorded is updated', () => {
    const i = install('c1', 'c2', key, path.join('projects', 'weevils'))
    expect(update(i)).toMatch(/updated to/)
    expect(git(i.dir, 'rev-parse', 'HEAD')).toBe(commits.c2)
  })
  it('an install older than that record (no service.conf): ~/weevils, as before', () => {
    const i = install('c1', 'c2')
    fs.rmSync(path.join(i.home, '.config', 'weevils', 'service.conf'))
    expect(update(i)).toMatch(/updated to/)
    expect(git(i.dir, 'rev-parse', 'HEAD')).toBe(commits.c2)
  })
  it('no ssh-keygen on the machine: nothing changes, and the log says what is missing (not a bad signature)', () => {
    const i = install('c1', 'c2')
    const log = update(i, pathWithout('ssh-keygen'))
    expect(git(i.dir, 'rev-parse', 'HEAD')).toBe(commits.c1)
    expect(log).toMatch(/no ssh-keygen \(OpenSSH\)/)
    expect(log).not.toMatch(/signature does not check/)
  })
  it('a signature by another key: nothing changes', () => {
    const i = install('c1', 'c3', otherKey)
    expect(update(i)).toMatch(/signature does not check/)
    expect(git(i.dir, 'rev-parse', 'HEAD')).toBe(commits.c1)
  })
  it('a manifest changed after it was signed: nothing changes', () => {
    const i = install('c1', 'c2')
    fs.writeFileSync(path.join(i.get, 'main.txt'), `weevils-release main ${commits.c3}\n`)
    expect(update(i)).toMatch(/signature does not check/)
    expect(git(i.dir, 'rev-parse', 'HEAD')).toBe(commits.c1)
  })
  it('no manifest at all: nothing changes (fails closed)', () => {
    const i = install('c1', 'c2')
    fs.rmSync(path.join(i.get, 'main.txt.sig'))
    expect(update(i)).toMatch(/no signed release manifest/)
    expect(git(i.dir, 'rev-parse', 'HEAD')).toBe(commits.c1)
  })
  it('no release key in the version installed now: nothing changes', () => {
    const i = install('c0', 'c2')
    expect(update(i)).toMatch(/no release key/)
    expect(git(i.dir, 'rev-parse', 'HEAD')).toBe(commits.c0)
  })
  it('a signed commit that is not a descendant (an older manifest served again): nothing changes', () => {
    const i = install('c2', 'c1')
    expect(update(i)).toMatch(/not a descendant/)
    expect(git(i.dir, 'rev-parse', 'HEAD')).toBe(commits.c2)
  })
  it('without flock (a Mac): a lock folder, kept while its run lives, taken over when it died', () => {
    const noFlock = pathWithoutFlock()
    const i = install('c1', 'c2')
    const lock = path.join(i.home, '.local', 'share', 'weevils', 'update.lock.d')
    fs.mkdirSync(lock, { recursive: true })
    fs.writeFileSync(path.join(lock, 'pid'), String(process.pid))
    update(i, noFlock)
    expect(git(i.dir, 'rev-parse', 'HEAD')).toBe(commits.c1)
    expect(fs.existsSync(lock)).toBe(true)
    fs.writeFileSync(path.join(lock, 'pid'), '999999999')
    expect(update(i, noFlock)).toMatch(/updated to/)
    expect(git(i.dir, 'rev-parse', 'HEAD')).toBe(commits.c2)
    expect(fs.existsSync(lock)).toBe(false)
  })
})

// Calmly: never while a session works. But a weevilsd that does not answer at all (stopped, or crashing at every
// launch: a Mac on 2026-12-04) has no turn to cut, and the new version may be what makes it start again: it was told
// « later » forever.
describe.skipIf(!haveTools)('weevils-update, by itself: never while a session works', { timeout: 30_000 }, () => {
  const byItself = (i: { home: string; get: string }) => {
    spawnSync('bash', [UPDATE], { env: { PATH: process.env.PATH, HOME: i.home, WEEVILS_UPDATE_URL: `file://${i.get}`, ...health, ...gitEnv }, encoding: 'utf8', timeout: 60_000 })
    try { return fs.readFileSync(path.join(i.home, '.local', 'share', 'weevils', 'update.log'), 'utf8') } catch { return '' }
  }
  const onPort = (i: { home: string }, p: number) => fs.writeFileSync(path.join(i.home, '.config', 'weevils', 'env'), `WEEVILS_PORT=${p}\n`)

  it('weevilsd answers, nothing working: updates', () => {
    const i = install('c1', 'c2')
    expect(byItself(i)).toMatch(/updated to/)
    expect(git(i.dir, 'rev-parse', 'HEAD')).toBe(commits.c2)
  })

  it('a session working: later', async () => {
    const busy = spawn(process.execPath, ['-e', `const s=require('http').createServer((q,r)=>r.end('{"sessions":[{"status":"working"}]}'));s.listen(0,'127.0.0.1',()=>console.log(s.address().port))`], { stdio: ['ignore', 'pipe', 'inherit'] })
    const p = await new Promise<number>((r) => busy.stdout!.once('data', (d) => r(Number(String(d).trim()))))
    const i = install('c1', 'c2')
    onPort(i, p)
    expect(byItself(i)).toMatch(/a session is working \(1\): later/)
    expect(git(i.dir, 'rev-parse', 'HEAD')).toBe(commits.c1)
    busy.kill()
  })

  it('weevilsd listening but too slow to answer (a busy machine): later, never « updating anyway »', async () => {
    // The watchdog probes /api/me first. Exercise the idle check's shorter
    // snapshot deadline independently of the watchdog's own timeout.
    const slow = spawn(process.execPath, ['-e', `
      const s = require('http').createServer((req, res) => {
        if (req.url === '/api/snapshot') setTimeout(() => res.end('{"sessions":[]}'), 5000)
        else res.end('{}')
      })
      s.listen(0, '127.0.0.1', () => console.log(s.address().port))
    `], { stdio: ['ignore', 'pipe', 'inherit'] })
    try {
      const p = await new Promise<number>((r) => slow.stdout!.once('data', (d) => r(Number(String(d).trim()))))
      const i = install('c1', 'c2')
      onPort(i, p)
      spawnSync('bash', [UPDATE], { env: { PATH: process.env.PATH, HOME: i.home, WEEVILS_UPDATE_URL: `file://${i.get}`, WEEVILS_UPDATE_WAIT: '1', ...health, ...gitEnv }, encoding: 'utf8', timeout: 60_000 })
      const log = fs.readFileSync(path.join(i.home, '.local', 'share', 'weevils', 'update.log'), 'utf8')
      expect(log).toMatch(/weevilsd is slow to answer \(a busy machine\): later/)
      expect(log).not.toMatch(/updating anyway/)
      expect(git(i.dir, 'rev-parse', 'HEAD')).toBe(commits.c1)
    } finally {
      slow.kill()
    }
  })

  it('weevilsd not answering at all (crashing at launch): updates anyway', async () => {
    // A port nothing listens on.
    const free = await new Promise<number>((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => r(p)) }) })
    const i = install('c1', 'c2')
    onPort(i, free)
    // Run on its own: once updated it waits for the restarted weevilsd (up to a minute), which never comes here.
    const run = spawn('bash', [UPDATE], { env: { PATH: process.env.PATH, HOME: i.home, WEEVILS_UPDATE_URL: `file://${i.get}`, ...health, ...gitEnv }, stdio: 'ignore', detached: true })
    const logFile = path.join(i.home, '.local', 'share', 'weevils', 'update.log')
    const read = () => (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '')
    for (let n = 0; n < 200 && !/updated to|failed|later/.test(read()); n++) await new Promise((r) => setTimeout(r, 100))
    try { process.kill(-run.pid!, 'SIGKILL') } catch { /* already gone */ }
    expect(read()).toMatch(/weevilsd does not answer: updating anyway[\s\S]*updated to/)
    expect(git(i.dir, 'rev-parse', 'HEAD')).toBe(commits.c2)
  })
})

// ---------------------------------------------------------------- docs/updates.md: channels, modes, health, going back
const stateOf = (i: { home: string }) => {
  try { return JSON.parse(fs.readFileSync(path.join(i.home, '.local', 'share', 'weevils', 'update.json'), 'utf8')) as Record<string, string> } catch { return {} }
}
const setConf = (i: { home: string }, line: string) => fs.appendFileSync(path.join(i.home, '.config', 'weevils', 'env'), `${line}\n`)
/** A stable release on « GitHub » (the same folder): stable.txt naming <name> as <version>, signed by <by>. */
function release(i: { get: string }, name: string, version: string, by = stableKey) {
  const f = path.join(i.get, 'stable.txt')
  fs.rmSync(f + '.sig', { force: true })
  fs.writeFileSync(f, `weevils-release stable ${commits[name]} ${version} 1765000000\n`)
  execFileSync('ssh-keygen', ['-q', '-Y', 'sign', '-n', 'weevils-release', '-f', by, f], { stdio: 'ignore' })
}
/** A weevilsd stand-in of its own: 'watch' answers 503 while <dir> holds « broken » (a version that does not start),
 *  'crash' gives a new start time at every call (a process restarting by itself), 'stale' an old one (never restarted). */
async function weevilsd(kind: 'watch' | 'crash' | 'stale', dir = '') {
  const code = `const fs=require('fs');const s=require('http').createServer((q,r)=>{
    if(${JSON.stringify(kind)}==='watch'&&fs.existsSync(${JSON.stringify(path.join(dir, 'broken'))}))return r.writeHead(503).end('{}');
    if(q.url.startsWith('/api/health'))return r.writeHead(200).end(JSON.stringify(${JSON.stringify(kind)}==='crash'?{ok:true,startedAt:Date.now()}:${JSON.stringify(kind)}==='stale'?{ok:true,startedAt:1}:{ok:true}));
    r.writeHead(200,{'content-type':'application/json'}).end('{"sessions":[]}')});s.listen(0,'127.0.0.1',()=>console.log(s.address().port))`
  const p = spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'pipe', 'inherit'] })
  const at = await new Promise<number>((r) => p.stdout!.once('data', (d) => r(Number(String(d).trim()))))
  return { port: at, stop: () => p.kill() }
}
const onPortOf = (i: { home: string }, p: number) => fs.writeFileSync(path.join(i.home, '.config', 'weevils', 'env'), `WEEVILS_PORT=${p}\n`)
const head = (i: { dir: string }) => git(i.dir, 'rev-parse', 'HEAD')

describe.skipIf(!haveTools)('weevils-update: another process advanced next to the signed commit', { timeout: 30_000 }, () => {
  // Recorded c1, serving c2, next signed and checked out at c5. origin/next has already advanced to c6.
  // The fake process changes revision only when the stub installer runs. Each test has a private HOME and port.
  async function advanced(options: { recorded?: string; live?: string; signer?: string; fault?: string } = {}) {
    const i = install('c1', 'c3', options.signer, 'weevils', 'c5')
    git(i.dir, 'checkout', '-q', '-b', 'next')
    git(i.dir, 'merge', '-q', '--ff-only', commits.c5)
    const state = path.join(i.home, '.local', 'share', 'weevils')
    fs.mkdirSync(state, { recursive: true })
    const recorded = commits[options.recorded ?? 'c1']
    fs.writeFileSync(path.join(state, 'update.json'), JSON.stringify({
      current_sha: recorded, current_head: recorded, problem: 'sideways', previous_head: commits.c0,
    }, null, 2))
    git(i.dir, 'update-ref', 'refs/weevils/previous', commits.c0)
    fs.writeFileSync(path.join(i.home, 'track-service'), '')
    fs.writeFileSync(path.join(state, 'local-token'), 'X-Fixture: local\n')
    const live = commits[options.live ?? 'c2']
    if (live === commits.c5) {
      for (const app of ['dist', 'next/dist']) {
        const d = path.join(i.dir, app)
        fs.mkdirSync(d, { recursive: true })
        fs.writeFileSync(path.join(d, 'index.html'), 'app')
        fs.writeFileSync(path.join(d, 'build.json'), JSON.stringify({ commit: live }))
      }
    }
    const code = `
      const fs=require('fs'), fault=process.argv[1], live=process.argv[2]
      const started = Date.now()
      let snapshot = false, checks = 0
      const s=require('http').createServer((q,r)=>{
        const installed = fs.existsSync('installs') ? fs.readFileSync('installs','utf8').trim().split('\\n') : []
        fs.appendFileSync('requests', q.url+'\\n')
        if(q.url==='/api/snapshot') {
          snapshot = true
          return r.end(JSON.stringify({sessions:fault==='busy'?[{status:'working'}]:[]}))
        }
        if(q.url!=='/api/health') return r.end('{}')
        if(q.headers['x-fixture']!=='local') return r.writeHead(403).end()
        const sha = installed.at(-1) || live
        const first = installed.length===1
        const pid = 10 + installed.length + (fault==='drift' && snapshot || fault==='changing' && ++checks>1 ? 1 : 0)
        if(first) checks++
        r.end(JSON.stringify({
          ok:true, pid:pid + (fault==='crash' && checks===2 ? 1 : 0),
          startedAt: installed.length ? Math.floor(fs.statSync('installs').mtimeMs) : started,
          serverCommit:fault==='unknown' ? undefined : first && fault==='wrong' ? live : sha,
          commit:fault==='old-app' ? process.argv[3] : sha
        }))
      })
      s.listen(0,'127.0.0.1',()=>console.log(s.address().port))`
    const child = spawn(process.execPath, ['-e', code, options.fault ?? '', live, commits.c1],
      { cwd: i.home, stdio: ['ignore', 'pipe', 'inherit'] })
    onTestFinished(() => { child.kill() })
    const at = await new Promise<number>((resolve) => child.stdout.once('data', d => resolve(Number(String(d).trim()))))
    onPortOf(i, at)
    setConf(i, 'WEEVILS_CHANNEL=edge')
    const lines = (name: string) => {
      const file = path.join(i.home, name)
      return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n') : []
    }
    const run = (expectedStatus = 0) => {
      const r = spawnSync('bash', [UPDATE], { env: { PATH: process.env.PATH, HOME: i.home, WEEVILS_UPDATE_URL: `file://${i.get}`,
        ...health, WEEVILS_HEALTH_WAIT: '0', ...gitEnv }, encoding: 'utf8', timeout: 15_000 })
      expect(r.status, r.stderr).toBe(expectedStatus)
    }
    return { ...i, run, installs: () => lines('installs'), requests: () => lines('requests') }
  }

  function appStamp(dir: string, app: string, commit?: string) {
    const d = path.join(dir, app)
    fs.mkdirSync(d, { recursive: true })
    fs.writeFileSync(path.join(d, 'index.html'), 'independent app')
    if (commit) fs.writeFileSync(path.join(d, 'build.json'), JSON.stringify({ commit }))
    return () => [
      fs.readFileSync(path.join(d, 'index.html'), 'utf8'),
      commit ? fs.readFileSync(path.join(d, 'build.json'), 'utf8') : fs.existsSync(path.join(d, 'build.json')),
    ]
  }
  it.each(['busy', 'daemon ahead', 'invalid signature', 'local edit', 'modified updater', 'request', 'changing', 'app ahead', 'wrong target', 'diverged'])(
    'bootstrap refreshes only the updater, respecting %s', async fault => {
      const i = await advanced({ fault, signer: fault === 'invalid signature' ? otherKey : key,
        recorded: fault === 'diverged' ? 'c2s' : fault === 'daemon ahead' ? 'c2' : 'c1',
        live: fault === 'daemon ahead' ? 'c5' : 'c2' })
      const state = path.join(i.home, '.local/share/weevils')
      const bin = path.join(i.home, '.local/bin/weevils-update')
      const bootstrap = path.join(import.meta.dirname, '../scripts/bootstrap-updater.py')
      const old = git(i.dir, 'show', commits.c2 + ':server/weevils-update') + '\n'
      const before = fault === 'modified updater' ? old + '# local' : old
      fs.mkdirSync(path.dirname(bin), { recursive: true })
      fs.writeFileSync(bin, before, { mode: 0o755 })
      fs.writeFileSync(path.join(state, 'update.lock'), '')
      const request = path.join(state, 'update.request')
      if (fault === 'request') fs.writeFileSync(request, 'previous')
      if (fault === 'local edit') fs.appendFileSync(path.join(i.dir, 'v'), ' local')
      fs.appendFileSync(path.join(i.dir, '.git/info/exclude'), '\n/dist/\n/next/dist/\n')
      const classic = appStamp(i.dir, 'dist', commits.c3)
      const next = appStamp(i.dir, 'next/dist', fault === 'app ahead' ? commits.c6 : commits.c4)
      const original = [classic(), next(), stateOf(i), head(i)]
      const run = (apply: boolean) => spawnSync('python3', [bootstrap, path.join(i.get, fault === 'wrong target' ? 'main.txt' : 'next.txt'), ...(apply ? ['--apply'] : [])],
        { env: { PATH: process.env.PATH, HOME: i.home, ...gitEnv }, cwd: i.dir, encoding: 'utf8' })
      if (fault === 'busy') {
        const check = run(false)
        expect(check.status, check.stderr).toBe(0)
        expect(fs.readFileSync(bin, 'utf8')).toBe(old)
      }
      const result = run(true)
      if (fault === 'busy' || fault === 'daemon ahead') {
        expect(result.status, result.stderr).toBe(0)
        expect(fs.readFileSync(bin)).toEqual(fs.readFileSync(path.join(i.dir, 'server/weevils-update')))
        expect(run(true).stdout).toContain('Already current')
        const backups = fs.readdirSync(state).filter(f => f.endsWith('.bak'))
        expect(backups).toHaveLength(1)
        const backup = path.join(state, backups[0])
        expect(fs.readFileSync(backup, 'utf8')).toBe(old)
        expect(fs.statSync(backup).mode & 0o077).toBe(0)
      } else {
        expect(result.status).toBe(1)
        expect(fs.readFileSync(bin, 'utf8')).toBe(before)
      }
      expect(i.installs()).toEqual([])
      expect(fs.existsSync(path.join(i.home, 'ran-updater'))).toBe(false)
      expect(i.requests().every(p => p === '/api/health')).toBe(true)
      expect(fs.existsSync(request)).toBe(fault === 'request')
      expect([classic(), next(), stateOf(i), head(i)]).toEqual(original)
      expect(git(i.dir, 'rev-parse', 'refs/weevils/previous')).toBe(commits.c0)
    })
  it.each([
    ['next/dist', 'c6'], // ahead of the signed server
    ['dist', 'c2s'], // divergent
    ['next/dist', 'c3'], // signed server contains it, but a rollback to c2 would lose it
    ['next/dist', 'missing'],
    ['dist', 'malformed'],
  ])('preserves %s at %s when a safe rebuild cannot be proved', async (app, version) => {
    const i = await advanced()
    const read = appStamp(i.dir, app, version === 'malformed' ? 'unknown' : commits[version])
    const original = read()
    i.run()
    expect(i.installs()).toEqual([])
    expect(read()).toEqual(original)
    expect(head(i)).toBe(commits.c5)
    expect(git(i.dir, 'rev-parse', 'refs/weevils/previous')).toBe(commits.c0)
    expect(stateOf(i)).toMatchObject({ current_sha: commits.c1, problem: '', last_outcome: '' })
    expect(Number(stateOf(i).busy_since)).toBeGreaterThan(0)
  })
  it('also protects an independent app during a regular signed Git update', () => {
    const i = install('c1', 'c3')
    const read = appStamp(i.dir, 'next/dist', commits.c6)
    const original = read()
    expect(update(i)).toContain('separately installed app')
    expect(read()).toEqual(original)
    expect(head(i)).toBe(commits.c1)
  })
  it('keeps new operation evidence and refuses to start the old dispatcher after an unverified migration', async () => {
    const i = await advanced({ fault: 'wrong' })
    fs.writeFileSync(path.join(i.dir, 'server', 'boss-operations.ts'), '// first journal reader')
    fs.appendFileSync(path.join(i.dir, 'install.sh'), `
state="$HOME/.local/share/weevils"
mkdir -p "$state/boss"
echo '{"v":2,"accounts":{"example":{"stopAt":123}}}' > "$state/provider-health.json"
echo '{"phase":"uncertain"}' > "$state/boss/operations.json"
`)
    git(i.dir, 'add', 'server/boss-operations.ts', 'install.sh')
    git(i.dir, 'commit', '-qm', 'Introduce the operation journal')
    const target = head(i)
    const file = path.join(i.get, 'next.txt')
    fs.unlinkSync(file + '.sig')
    execFileSync('bash', [SIGN_MAIN, target, file, 'next'], { env: { ...process.env, WEEVILS_RELEASE_KEY: key, WEEVILS_RELEASE_SIGNER: '' } })
    i.run(1)
    i.run() // skipped on the next timer tick
    expect(i.installs()).toEqual([target])
    expect(head(i)).toBe(target)
    expect(stateOf(i)).toMatchObject({ skip: target, current_sha: commits.c1, problem: 'failed', last_outcome: '' })
    const state = path.join(i.home, '.local', 'share', 'weevils')
    expect(fs.readFileSync(path.join(state, 'provider-health.json'), 'utf8')).toContain('"stopAt":123')
    expect(fs.readFileSync(path.join(state, 'boss', 'operations.json'), 'utf8')).toContain('uncertain')
  })
  it('installs the signed HEAD once after idle, keeping the actual prior server for Go back', async () => {
    const i = await advanced()
    appStamp(i.dir, 'dist', commits.c1)
    appStamp(i.dir, 'next/dist', commits.c2)
    i.run()
    expect(i.requests()).toContain('/api/snapshot')
    expect(i.installs()).toEqual([commits.c5])
    expect(head(i)).toBe(commits.c5)
    expect(git(i.dir, 'rev-parse', 'refs/weevils/previous')).toBe(commits.c2)
    expect(stateOf(i)).toMatchObject({ current_sha: commits.c5, current_head: commits.c5, previous_sha: commits.c2,
      previous_head: commits.c2, last_from: commits.c2, last_outcome: 'updated', problem: '', kept_branch: '' })
    i.run()
    expect(i.installs()).toEqual([commits.c5])
    expect(update(i, process.env.PATH, '--previous')).toMatch(/back on/)
    expect(head(i)).toBe(commits.c2)
  })
  it.each(['missing', 'c5'])('checks the running revision even if the record is %s and origin/next matches HEAD', async recorded => {
    const i = await advanced({ recorded })
    git(i.dir, 'update-ref', 'refs/remotes/origin/next', commits.c5)
    i.run()
    expect(i.installs()).toEqual([commits.c5])
    expect(stateOf(i)).toMatchObject({ current_sha: commits.c5, previous_head: commits.c2, last_outcome: 'updated' })
  })
  it.each(['busy', 'drift', 'unknown'])('defers on %s and leaves the prior state and rollback ref intact', async (fault) => {
    const i = await advanced({ fault })
    i.run()
    if (fault !== 'unknown') expect(i.requests()).toContain('/api/snapshot')
    expect(i.installs()).toEqual([])
    expect(stateOf(i)).toMatchObject({ current_sha: commits.c1, current_head: commits.c1, problem: '', last_outcome: '' })
    expect(Number(stateOf(i).busy_since)).toBeGreaterThan(0)
    expect(git(i.dir, 'rev-parse', 'refs/weevils/previous')).toBe(commits.c0)
  })
  it('keeps staged and unstaged edits and a private untracked file untouched', async () => {
    const i = await advanced()
    fs.writeFileSync(path.join(i.dir, 'v'), 'staged')
    git(i.dir, 'add', 'v')
    fs.writeFileSync(path.join(i.dir, 'v'), 'working')
    fs.writeFileSync(path.join(i.dir, 'private'), 'private')
    i.run()
    expect(i.installs()).toEqual([])
    expect(git(i.dir, 'show', ':v')).toBe('staged')
    expect(fs.readFileSync(path.join(i.dir, 'v'), 'utf8')).toBe('working')
    expect(fs.readFileSync(path.join(i.dir, 'private'), 'utf8')).toBe('private')
    expect(stateOf(i).current_sha).toBe(commits.c1)
  })
  it('leaves commits beyond the signed tip in place without calling a forward history divergent', async () => {
    const i = await advanced()
    git(i.dir, 'commit', '-q', '--allow-empty', '-m', 'local work')
    const mine = head(i)
    i.run()
    expect(i.installs()).toEqual([])
    expect(head(i)).toBe(mine)
    expect(stateOf(i)).toMatchObject({ current_sha: commits.c1, problem: '' })
  })
  it('keeps ask mode even for a clean external fast-forward', async () => {
    const i = await advanced()
    setConf(i, 'WEEVILS_UPDATE_MODE=ask')
    i.run()
    expect(i.installs()).toEqual([])
    expect(stateOf(i)).toMatchObject({ current_sha: commits.c1, ready_sha: commits.c5, last_outcome: 'waiting' })
  })
  it('rejects a bad signature even when the checkout matches', async () => {
    const i = await advanced({ signer: otherKey })
    i.run()
    expect(stateOf(i).problem).toBe('signature')
    expect(i.requests()).not.toContain('/api/health')
    expect(i.installs()).toEqual([])
  })
  it('rejects a manifest signed only by a replacement key in the advanced checkout', async () => {
    const i = await advanced({ signer: otherKey })
    fs.copyFileSync(otherKey + '.pub', path.join(i.dir, 'get', 'release-key.pub'))
    git(i.dir, 'commit', '-q', '-am', 'replace release key')
    const f = path.join(i.get, 'next.txt')
    fs.rmSync(f + '.sig')
    execFileSync('bash', [SIGN_MAIN, head(i), f, 'next'], { env: { ...process.env, WEEVILS_RELEASE_KEY: otherKey, WEEVILS_RELEASE_SIGNER: '' } })
    i.run()
    expect(stateOf(i).problem).toBe('signature')
    expect(i.installs()).toEqual([])
  })
  it.each(['live', 'recorded'])('refuses real divergence of the %s version despite origin/next', async (field) => {
    const i = await advanced({ [field]: 'c2s' })
    i.run()
    expect(i.installs()).toEqual([])
    expect(stateOf(i).problem).toBe('sideways')
    expect(i.requests()).not.toContain('/api/snapshot')
  })
  it.each(['wrong', 'crash'])('verifies rollback instead of stamping an unhealthy target (%s)', async (fault) => {
    const i = await advanced({ fault })
    i.run()
    expect(i.installs()).toEqual([commits.c5, commits.c2])
    expect(head(i)).toBe(commits.c2)
    expect(stateOf(i)).toMatchObject({ current_sha: commits.c2, current_head: commits.c2,
      skip: commits.c5, problem: 'failed', last_outcome: 'rolled-back' })
  })
  it('reconciles an already served target only after stable health and preserves rollback history', async () => {
    const i = await advanced({ live: 'c5' })
    i.run()
    expect(i.requests().filter(r => r === '/api/health').length).toBeGreaterThanOrEqual(2)
    expect(i.installs()).toEqual([])
    expect(stateOf(i)).toMatchObject({ current_sha: commits.c5, previous_head: commits.c0, problem: '' })
    expect(git(i.dir, 'rev-parse', 'refs/weevils/previous')).toBe(commits.c0)
  })
  it('never promotes stale state on a new daemon with an old app', async () => {
    const i = await advanced({ live: 'c5', fault: 'old-app' })
    i.run()
    expect(i.installs()).toEqual([])
    expect(stateOf(i).current_sha).toBe(commits.c1)
  })
  it('requires the second app build too before repairing the record', async () => {
    const i = await advanced({ live: 'c5' })
    fs.writeFileSync(path.join(i.dir, 'next/dist/build.json'), JSON.stringify({ commit: commits.c2 }))
    i.run()
    expect(i.installs()).toEqual([])
    expect(stateOf(i).current_sha).toBe(commits.c1)
  })
  it('keeps a mismatch visible even when the recorded version and daemon already match', async () => {
    const i = await advanced({ recorded: 'c5', live: 'c5', fault: 'old-app' })
    i.run()
    expect(i.installs()).toEqual([])
    expect(Number(stateOf(i).busy_since)).toBeGreaterThan(0)
  })
})

describe.skipIf(!haveTools)('weevils-update: the stable channel', { timeout: 30_000 }, () => {
  it('a version carrying the stable key takes the signed release only, and records its number', () => {
    const i = install('c4', 'c6') // the setup service's edge manifest names c6: not for a stable install
    release(i, 'c5', 'v0.2.0')
    expect(update(i)).toMatch(/updated to 0\.2/)
    expect(head(i)).toBe(commits.c5)
    expect(stateOf(i)).toMatchObject({ channel: 'stable', current_sha: commits.c5, current_version: 'v0.2.0', previous_sha: commits.c4, last_outcome: 'updated' })
  })
  it('a release signed by the setup service key (not the stable key): nothing changes', () => {
    const i = install('c4', 'c5')
    release(i, 'c5', 'v0.2.0', key)
    expect(update(i)).toMatch(/stable release's signature does not check/)
    expect(head(i)).toBe(commits.c4)
  })
  it('no release published yet: waits, never falls back to the edge manifest', () => {
    const i = install('c4', 'c5')
    expect(update(i)).toMatch(/no stable release published yet/)
    expect(head(i)).toBe(commits.c4)
  })
  it('before the stable key exists, a stable install follows the edge manifest as before', () => {
    const i = install('c1', 'c2')
    expect(update(i)).toMatch(/updated to/)
    expect(head(i)).toBe(commits.c2)
  })
  it('WEEVILS_CHANNEL=edge: the setup service manifest even with the stable key', () => {
    const i = install('c4', 'c5')
    setConf(i, 'WEEVILS_CHANNEL=edge')
    expect(update(i)).toMatch(/updated to/)
    expect(head(i)).toBe(commits.c5)
    expect(stateOf(i).channel).toBe('edge')
  })
  it('edge follows next as the setup service signs it (next.txt), never main\'s manifest; the install moves to next', () => {
    const i = install('c2', 'c3', key, 'weevils', 'c5')
    setConf(i, 'WEEVILS_CHANNEL=edge')
    const log = update(i)
    expect(log).toMatch(/channel edge: now on next/)
    expect(head(i)).toBe(commits.c5)
    expect(git(i.dir, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('next')
    // A manifest of main's served as next's: refused (each names its branch, and is signed with it).
    const j = install('c2', 'c3', key, 'weevils', 'c3')
    fs.writeFileSync(path.join(j.get, 'next.txt'), fs.readFileSync(path.join(j.get, 'main.txt')))
    fs.copyFileSync(path.join(j.get, 'main.txt.sig'), path.join(j.get, 'next.txt.sig'))
    setConf(j, 'WEEVILS_CHANNEL=edge')
    expect(update(j)).toMatch(/does not name a commit/)
    expect(head(j)).toBe(commits.c2)
  })
  it('the author\'s install (WEEVILS_AUTHOR=1) is on edge unless it chose a channel', () => {
    const i = install('c2', 'c3', key, 'weevils', 'c5')
    setConf(i, 'WEEVILS_AUTHOR=1')
    update(i)
    expect(stateOf(i).channel).toBe('edge')
    expect(head(i)).toBe(commits.c5)
    const j = install('c2', 'c3', key, 'weevils', 'c5')
    setConf(j, 'WEEVILS_AUTHOR=1\nWEEVILS_CHANNEL=stable')
    update(j)
    expect(stateOf(j).channel).toBe('stable')
    expect(head(j)).toBe(commits.c3)
  })
})

describe.skipIf(!haveTools)('weevils-update: when (auto, ask, off)', { timeout: 30_000 }, () => {
  const byItself = (i: { home: string; get: string }) => update(i, process.env.PATH, '')
  it('ask: checked, then waits for « Update now » (--now) without moving', () => {
    const i = install('c1', 'c2')
    setConf(i, 'WEEVILS_UPDATE_MODE=ask')
    expect(byItself(i)).toMatch(/is ready: waiting for « Update now »/)
    expect(head(i)).toBe(commits.c1)
    expect(stateOf(i)).toMatchObject({ mode: 'ask', ready_sha: commits.c2, last_outcome: 'waiting' })
    expect(update(i)).toMatch(/updated to/)
    expect(head(i)).toBe(commits.c2)
    expect(stateOf(i).ready_sha).toBe('')
  })
  it('off, or the older WEEVILS_AUTO_UPDATE=0: never looks by itself', () => {
    for (const line of ['WEEVILS_UPDATE_MODE=off', 'WEEVILS_AUTO_UPDATE=0']) {
      const i = install('c1', 'c2')
      setConf(i, line)
      byItself(i)
      expect(head(i)).toBe(commits.c1)
      expect(stateOf(i).mode).toBe('off')
    }
  })
})

describe.skipIf(!haveTools)('weevils-update: the person\'s own changes are kept, never a reason to stop', { timeout: 30_000 }, () => {
  it('a commit of their own is carried onto the new version', () => {
    const i = install('c1', 'c2')
    fs.writeFileSync(path.join(i.dir, 'mine.css'), 'body{}')
    git(i.dir, 'add', 'mine.css')
    git(i.dir, 'commit', '-q', '-m', 'my colours')
    expect(update(i)).toMatch(/updated to/)
    expect(git(i.dir, 'rev-parse', 'HEAD~1')).toBe(commits.c2)
    expect(git(i.dir, 'log', '-1', '--format=%s')).toBe('my colours')
    expect(stateOf(i)).toMatchObject({ current_sha: commits.c2, last_outcome: 'updated' })
  })
  it('recognizes its temporary app build even after further local edits', () => {
    const i = install('c1', 'c2')
    fs.writeFileSync(path.join(i.home, 'track-service'), '')
    const file = path.join(i.dir, 'server', 'install.sh')
    fs.appendFileSync(file, '# first change\n')
    expect(update(i)).toMatch(/updated to/)
    const temporary = JSON.parse(fs.readFileSync(path.join(i.dir, 'next/dist/build.json'), 'utf8')).commit
    expect(git(i.dir, 'rev-parse', temporary + '^')).toBe(commits.c2)
    expect(head(i)).toBe(commits.c2)
    fs.appendFileSync(file, '# further change\n')
    const manifest = path.join(i.get, 'main.txt')
    fs.unlinkSync(manifest + '.sig')
    execFileSync('bash', [SIGN_MAIN, commits.c3, manifest], { env: { ...process.env, WEEVILS_RELEASE_KEY: key, WEEVILS_RELEASE_SIGNER: '' } })
    expect(update(i)).toMatch(/updated to/)
    expect(head(i)).toBe(commits.c3)
    expect(fs.readFileSync(file, 'utf8')).toContain('# first change\n# further change')
    expect(git(i.dir, 'status', '--porcelain', '--untracked-files=no')).toBe('M server/install.sh')
  })
  it('uncommitted changes come back uncommitted, on the new version', () => {
    const i = install('c1', 'c2')
    fs.writeFileSync(path.join(i.dir, 'server', 'install.sh'), '#!/bin/sh\n# my tweak\n')
    expect(update(i)).toMatch(/updated to/)
    expect(head(i)).toBe(commits.c2)
    expect(git(i.dir, 'status', '--porcelain', '--untracked-files=no')).toBe('M server/install.sh')
    expect(fs.readFileSync(path.join(i.dir, 'server', 'install.sh'), 'utf8')).toContain('my tweak')
  })
  it('a change that no longer fits, the person\'s choice « let weevboss rebuild it »: set aside on a branch, the new version goes in', () => {
    const i = install('c1', 'c2')
    fs.writeFileSync(path.join(i.dir, 'v'), 'mine')
    git(i.dir, 'commit', '-q', '-am', 'my v')
    const mine = head(i)
    expect(update(i, process.env.PATH, '--rebuild')).toMatch(/no longer fit/)
    expect(head(i)).toBe(commits.c2)
    const st = stateOf(i)
    expect(st).toMatchObject({ last_outcome: 'set-aside', kept_title: 'my v' })
    expect(git(i.dir, 'rev-parse', st.kept_branch)).toBe(mine)
  })
  it('a change that keeps the new version from starting: in without it, the change set aside', async () => {
    const i = install('c1', 'c2')
    const d = await weevilsd('watch', i.dir)
    onPortOf(i, d.port)
    fs.writeFileSync(path.join(i.dir, 'broken'), 'x')
    git(i.dir, 'add', 'broken')
    git(i.dir, 'commit', '-q', '-m', 'my broken tweak')
    expect(update(i)).toMatch(/does not start with your own changes: trying without them/)
    expect(head(i)).toBe(commits.c2)
    expect(stateOf(i)).toMatchObject({ last_outcome: 'set-aside', current_sha: commits.c2 })
    d.stop()
  })
  it('other worktrees (an agent\'s, an automation\'s copy) never hold an update back, and stay as they were', () => {
    const i = install('c1', 'c2')
    const wt = path.join(i.home, 'wt')
    git(i.dir, 'worktree', 'add', '-q', wt, '-b', 'work')
    fs.writeFileSync(path.join(wt, 'mine'), 'in progress')
    expect(update(i)).toMatch(/updated to/)
    expect(head(i)).toBe(commits.c2)
    expect(stateOf(i).blocked).toBe('')
    expect(git(wt, 'rev-parse', 'HEAD')).toBe(commits.c1)
    expect(fs.readFileSync(path.join(wt, 'mine'), 'utf8')).toBe('in progress')
  })
  it('a checkout on another branch is still left alone, and says why', () => {
    const i = install('c1', 'c2')
    git(i.dir, 'checkout', '-q', '-b', 'my-work')
    update(i)
    expect(git(i.dir, 'rev-parse', 'HEAD')).toBe(commits.c1)
    expect(stateOf(i).blocked).toBe('branch')
  })
})

describe.skipIf(!haveTools)('weevils-update: health check and going back', { timeout: 40_000 }, () => {
  it('a version that does not start: back to the one before by itself, and not tried again', async () => {
    const i = install('c5', 'c6')
    setConf(i, 'WEEVILS_CHANNEL=edge')
    const d = await weevilsd('watch', i.dir)
    onPortOf(i, d.port)
    setConf(i, 'WEEVILS_CHANNEL=edge')
    expect(update(i)).toMatch(/did not start here[\s\S]*back to/)
    expect(head(i)).toBe(commits.c5)
    expect(stateOf(i)).toMatchObject({ last_outcome: 'rolled-back', skip: commits.c6, last_to: commits.c6 })
    const before = fs.readFileSync(path.join(i.home, '.local', 'share', 'weevils', 'update.log'), 'utf8').split('updating').length
    const again = update(i)
    expect(again.split('updating').length).toBe(before)
    expect(head(i)).toBe(commits.c5)
    d.stop()
  })
  it('an installer that fails: back to the version before', () => {
    const i = install('c1', 'c2')
    // c2 as seen by this install's installer: it fails (broken-install, untracked, stays across the reset).
    fs.writeFileSync(path.join(i.dir, 'broken-install'), '')
    expect(update(i)).toMatch(/did not start here/)
    expect(head(i)).toBe(commits.c1)
    expect(stateOf(i).skip).toBe(commits.c2)
  })
  it('a weevilsd that restarts by itself after the update (a crash): back to the version before', async () => {
    const i = install('c1', 'c2')
    const d = await weevilsd('crash')
    onPortOf(i, d.port)
    spawnSync('bash', [UPDATE, '--now'], { env: { PATH: process.env.PATH, HOME: i.home, WEEVILS_UPDATE_URL: `file://${i.get}`, WEEVILS_HEALTH_WAIT: '3', WEEVILS_HEALTH_HOLD: '1', ...gitEnv }, encoding: 'utf8', timeout: 60_000 })
    expect(head(i)).toBe(commits.c1)
    expect(fs.readFileSync(path.join(i.home, '.local', 'share', 'weevils', 'update.log'), 'utf8')).toMatch(/restarted by itself/)
    d.stop()
  })
  it('a weevilsd never restarted (the old process still answering): not taken for the new version', async () => {
    const i = install('c1', 'c2')
    const d = await weevilsd('stale')
    onPortOf(i, d.port)
    expect(update(i)).toMatch(/did not answer within/)
    expect(head(i)).toBe(commits.c1)
    d.stop()
  })
  it('« Go back »: the version before, the one left skipped, the next newer one installs as usual', () => {
    const i = install('c1', 'c2')
    expect(update(i)).toMatch(/updated to/)
    expect(head(i)).toBe(commits.c2)
    expect(update(i, process.env.PATH, '--previous')).toMatch(/back on/)
    expect(head(i)).toBe(commits.c1)
    expect(stateOf(i)).toMatchObject({ last_outcome: 'went-back', skip: commits.c2, current_sha: commits.c1, previous_head: '' })
    update(i)
    expect(head(i)).toBe(commits.c1)
    execFileSync('bash', [SIGN_MAIN, commits.c3, path.join(i.get, 'main.txt')], { env: { ...process.env, WEEVILS_RELEASE_KEY: key, WEEVILS_RELEASE_SIGNER: '' } })
    expect(update(i)).toMatch(/updated to/)
    expect(head(i)).toBe(commits.c3)
  })
  it('« Go back » keeps what changed since the update on a branch', () => {
    const i = install('c1', 'c2')
    update(i)
    fs.writeFileSync(path.join(i.dir, 'late.txt'), 'x')
    git(i.dir, 'add', 'late.txt')
    git(i.dir, 'commit', '-q', '-m', 'made after the update')
    const late = head(i)
    update(i, process.env.PATH, '--previous')
    expect(head(i)).toBe(commits.c1)
    expect(git(i.dir, 'rev-parse', stateOf(i).kept_branch)).toBe(late)
  })
  it('nothing to go back to: says so, changes nothing', () => {
    const i = install('c1', 'c2')
    expect(update(i, process.env.PATH, '--previous')).toMatch(/no version before/)
    expect(head(i)).toBe(commits.c1)
  })
})

// A snapshot install (the setup page): one parentless commit « weevils <rev> », replaced by the next snapshot.
describe.skipIf(!haveTools)('weevils-update: a snapshot install', { timeout: 40_000 }, () => {
  /** A snapshot of <name>: its own repository with one commit, dated <at> (seconds), bundled into <out>. */
  function snapshot(name: string, at: number, out: string, keys: { release?: boolean; stable?: boolean } = { release: true }) {
    const d = fs.mkdtempSync(path.join(root, 'snap-'))
    git(d, 'init', '-q', '-b', 'main')
    fs.mkdirSync(path.join(d, 'server'))
    fs.mkdirSync(path.join(d, 'get'))
    fs.writeFileSync(path.join(d, 'install.sh'), '#!/bin/sh\nmkdir -p dist && echo app > dist/index.html\necho status=ok\n', { mode: 0o755 })
    fs.writeFileSync(path.join(d, 'server', 'install.sh'), '#!/bin/sh\n', { mode: 0o755 })
    fs.writeFileSync(path.join(d, 'v'), name)
    if (keys.release) fs.copyFileSync(key + '.pub', path.join(d, 'get', 'release-key.pub'))
    if (keys.stable) fs.copyFileSync(stableKey + '.pub', path.join(d, 'get', 'stable-key.pub'))
    git(d, 'add', '-A')
    const date = `${at} +0000`
    execFileSync('git', ['commit', '-q', '-m', `weevils ${commits[name].slice(0, 7)}`], { cwd: d, env: { ...process.env, ...gitEnv, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } })
    execFileSync('git', ['bundle', 'create', '-q', out, 'HEAD', 'main'], { cwd: d, env: { ...process.env, ...gitEnv } })
    return git(d, 'rev-parse', 'HEAD')
  }
  const sign = (f: string, by = key) => { fs.rmSync(f + '.sig', { force: true }); execFileSync('ssh-keygen', ['-q', '-Y', 'sign', '-n', 'weevils-release', '-f', by, f], { stdio: 'ignore' }) }
  function snapInstall(keys?: { release?: boolean; stable?: boolean }) {
    const home = fs.mkdtempSync(path.join(root, 'home-'))
    const get = path.join(home, 'get')
    fs.mkdirSync(get)
    const first = path.join(home, 'first.bundle')
    snapshot('c1', 1_765_000_000, first, keys)
    const dir = path.join(home, 'weevils')
    git(root, 'clone', '-q', first, dir)
    fs.mkdirSync(path.join(home, '.config', 'weevils'), { recursive: true })
    fs.writeFileSync(path.join(home, '.config', 'weevils', 'service.conf'), `WEEVILS_ROLE=main\nWEEVILS_DIR=${dir}\n`)
    fs.writeFileSync(path.join(home, '.config', 'weevils', 'env'), `WEEVILS_PORT=${port}\n`)
    return { home, dir, get }
  }

  it('edge: the setup service\'s newer snapshot, signed, replaces it; a commit of the person\'s own is carried onto it', () => {
    const i = snapInstall()
    fs.writeFileSync(path.join(i.dir, 'mine.css'), 'body{}')
    git(i.dir, 'add', 'mine.css')
    git(i.dir, 'commit', '-q', '-m', 'my colours')
    const s2 = snapshot('c2', 1_765_100_000, path.join(i.get, 'weevils.bundle'))
    sign(path.join(i.get, 'weevils.bundle'))
    fs.writeFileSync(path.join(i.get, 'version'), JSON.stringify({ rev: commits.c2, short: commits.c2.slice(0, 7) }))
    expect(update(i)).toMatch(/updated to/)
    expect(git(i.dir, 'rev-parse', 'HEAD~1')).toBe(s2)
    expect(fs.readFileSync(path.join(i.dir, 'v'), 'utf8')).toBe('c2')
    expect(fs.existsSync(path.join(i.dir, 'mine.css'))).toBe(true)
    expect(stateOf(i)).toMatchObject({ current_sha: commits.c2, last_outcome: 'updated' })
    // « Go back »: the snapshot before, with the person's commit as it was.
    expect(update(i, process.env.PATH, '--previous')).toMatch(/back on/)
    expect(fs.readFileSync(path.join(i.dir, 'v'), 'utf8')).toBe('c1')
    expect(fs.existsSync(path.join(i.dir, 'mine.css'))).toBe(true)
  })
  it('edge: a snapshot signed by another key is refused', () => {
    const i = snapInstall()
    snapshot('c2', 1_765_100_000, path.join(i.get, 'weevils.bundle'))
    sign(path.join(i.get, 'weevils.bundle'), otherKey)
    fs.writeFileSync(path.join(i.get, 'version'), JSON.stringify({ rev: commits.c2 }))
    expect(update(i)).toMatch(/signature does not check/)
    expect(fs.readFileSync(path.join(i.dir, 'v'), 'utf8')).toBe('c1')
  })
  it('stable: the release\'s snapshot from GitHub, signed by the stable key, never the setup service\'s', () => {
    const i = snapInstall({ release: true, stable: true })
    // The setup service offers c3; the release is c2.
    fs.writeFileSync(path.join(i.get, 'version'), JSON.stringify({ rev: commits.c3 }))
    const s2 = snapshot('c2', 1_765_100_000, path.join(i.get, 'weevils.bundle'), { release: true, stable: true })
    sign(path.join(i.get, 'weevils.bundle'), stableKey)
    release(i, 'c2', 'v0.2.0')
    expect(update(i)).toMatch(/updated to 0\.2/)
    expect(head(i)).toBe(s2)
    expect(stateOf(i)).toMatchObject({ current_sha: commits.c2, current_version: 'v0.2.0' })
  })
})

// ---------------------------------------------------------------- never a silent stop (2026-12-07, a Mac a week behind)
describe.skipIf(!haveTools)('weevils-update: every stop says why, and recovery leaves running services alone', { timeout: 40_000 }, () => {
  const byItself = (i: { home: string; get: string }, PATH = process.env.PATH) => {
    spawnSync('bash', [UPDATE], { env: { PATH, HOME: i.home, WEEVILS_UPDATE_URL: `file://${i.get}`, ...health, ...gitEnv }, encoding: 'utf8', timeout: 60_000 })
  }
  const freePort = () => new Promise<number>((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => r(p)) }) })

  it('no manifest: « unreachable » and since when, kept as it was at the next look, cleared once up to date', () => {
    const i = install('c1', 'c2')
    fs.renameSync(path.join(i.get, 'main.txt.sig'), path.join(i.get, 'kept.sig'))
    update(i)
    const first = stateOf(i)
    expect(first).toMatchObject({ problem: 'unreachable' })
    expect(Number(first.problem_since)).toBeGreaterThan(0)
    update(i)
    expect(stateOf(i).problem_since).toBe(first.problem_since)
    fs.renameSync(path.join(i.get, 'kept.sig'), path.join(i.get, 'main.txt.sig'))
    expect(update(i)).toMatch(/updated to/)
    expect(stateOf(i)).toMatchObject({ problem: '', problem_since: '', current_sha: commits.c2 })
    expect(Number(stateOf(i).updated_at)).toBeGreaterThan(0)
  })
  it('a signature that does not check, or a version going sideways: named, never silent', () => {
    const a = install('c1', 'c3', otherKey)
    update(a)
    expect(stateOf(a).problem).toBe('signature')
    const b = install('c2', 'c1')
    update(b)
    expect(stateOf(b).problem).toBe('sideways')
  })
  it('a session always working: « later », with the time it started waiting, kept until the update goes in', async () => {
    const busy = spawn(process.execPath, ['-e', `const s=require('http').createServer((q,r)=>r.end('{"sessions":[{"status":"working"}]}'));s.listen(0,'127.0.0.1',()=>console.log(s.address().port))`], { stdio: ['ignore', 'pipe', 'inherit'] })
    const p = await new Promise<number>((r) => busy.stdout!.once('data', (d) => r(Number(String(d).trim()))))
    const i = install('c1', 'c2')
    onPortOf(i, p)
    byItself(i)
    const since = stateOf(i).busy_since
    expect(Number(since)).toBeGreaterThan(0)
    byItself(i)
    expect(stateOf(i).busy_since).toBe(since)
    busy.kill()
    onPortOf(i, port)
    byItself(i)
    expect(head(i)).toBe(commits.c2)
    expect(stateOf(i).busy_since).toBe('')
  })
  it('a version that does not start: « failed » until a newer one goes in', async () => {
    const i = install('c5', 'c6')
    setConf(i, 'WEEVILS_CHANNEL=edge')
    const d = await weevilsd('watch', i.dir)
    onPortOf(i, d.port)
    setConf(i, 'WEEVILS_CHANNEL=edge')
    update(i)
    expect(stateOf(i)).toMatchObject({ last_outcome: 'rolled-back', problem: 'failed' })
    d.stop()
  })

  /** A systemd of its own: is-active answers <state>, every call is noted. */
  function fakeSystemd(i: { home: string }, state: string) {
    const bin = path.join(i.home, 'bin')
    fs.mkdirSync(bin, { recursive: true })
    fs.writeFileSync(path.join(bin, 'systemctl'), `#!/bin/sh\necho "$*" >> "${path.join(i.home, 'systemctl.calls')}"\ncase "$*" in *is-active*) echo ${state} ;; esac\nexit 0\n`, { mode: 0o755 })
    const unit = path.join(i.home, '.config', 'systemd', 'user')
    fs.mkdirSync(unit, { recursive: true })
    fs.writeFileSync(path.join(unit, 'weevilsd.service'), '[Service]\n')
    return { PATH: `${bin}:${process.env.PATH}`, calls: () => { try { return fs.readFileSync(path.join(i.home, 'systemctl.calls'), 'utf8') } catch { return '' } } }
  }
  it('retains the first recorded version and escaped titles while deferring recovery', async () => {
    const i = install('c2', 'c3')
    onPortOf(i, await freePort())
    const sd = fakeSystemd(i, 'active')
    const state = path.join(i.home, '.local/share/weevils')
    fs.mkdirSync(state, { recursive: true })
    const title = 'The “menu” "opens" \\ here $(false)'
    const data = JSON.stringify({ current_sha: commits.c2, kept_title: title }, null, 2)
    fs.writeFileSync(path.join(state, 'update.json'), data.slice(0, -2) + ',\n  "current_sha": "other"\n}\n')
    byItself(i, sd.PATH)
    expect(stateOf(i)).toMatchObject({ current_sha: commits.c2, kept_title: title, down_looks: '1' })
  })
  it.each(['active', 'activating', 'failed'])('two refusals when %s never interrupt an existing process', async state => {
    const i = install('c2', 'c3')
    onPortOf(i, await freePort())
    const sd = fakeSystemd(i, state)
    byItself(i, sd.PATH)
    expect(sd.calls()).not.toMatch(/--user (re)?start /)
    expect(stateOf(i).down_looks).toBe('1')
    byItself(i, sd.PATH)
    expect(sd.calls()).not.toMatch(/restart/)
    expect(sd.calls().includes('--user start weevilsd')).toBe(state === 'failed')
    expect(stateOf(i).down_looks).toBe(state === 'failed' ? '0' : '2')
    expect(head(i)).toBe(commits.c2)
  })
  it.each([28, 52])('a probe failure %s breaks a series of refusals without starting an update', async code => {
    const i = install('c2', 'c3')
    onPortOf(i, await freePort())
    const sd = fakeSystemd(i, 'active')
    byItself(i, sd.PATH)
    expect(stateOf(i).down_looks).toBe('1')
    fs.writeFileSync(path.join(i.home, 'bin/curl'), '#!/bin/sh\nexit ' + code + '\n', { mode: 0o755 })
    byItself(i, sd.PATH)
    byItself(i, sd.PATH)
    expect(sd.calls()).not.toMatch(/--user (re)?start /)
    expect(stateOf(i).down_looks).toBe('0')
    expect(head(i)).toBe(commits.c2)
  })
  it('a weevilsd the person stopped stays stopped; with no service of its own, nothing is restarted', async () => {
    const i = install('c2', 'c2')
    onPortOf(i, await freePort())
    const sd = fakeSystemd(i, 'inactive')
    byItself(i, sd.PATH)
    byItself(i, sd.PATH)
    expect(sd.calls()).not.toMatch(/restart/)
    const j = install('c2', 'c2')
    onPortOf(j, await freePort())
    const none = fakeSystemd(j, 'active')
    fs.rmSync(path.join(j.home, '.config', 'systemd'), { recursive: true })
    byItself(j, none.PATH)
    byItself(j, none.PATH)
    expect(none.calls()).toBe('')
  })
})

// ---------------------------------------------------------------- the person's changes, brought back (merge protocol)
// An update that parks the person's changes never waits for them; their agent rebuilds them on a branch
// weevils-reapply/<date> (server/reapply.ts) and `--take` installs it like an update, or goes back without it.
describe.skipIf(!haveTools)('weevils-update: when an update meets the person\'s own changes, one question', { timeout: 40_000 }, () => {
  const byItself = (i: { home: string; get: string }) => update(i, process.env.PATH, '')
  const tap = (i: { home: string; get: string }, what: string) => {
    fs.writeFileSync(path.join(i.home, '.local', 'share', 'weevils', 'update.request'), `${what}\n`)
    return update(i, process.env.PATH, '')
  }
  /** c1 with a commit of their own that changes the same line as c2 (« v »). */
  const clashing = (at = 'c1', names = 'c2') => {
    const i = install(at, names)
    fs.writeFileSync(path.join(i.dir, 'v'), 'mine')
    git(i.dir, 'commit', '-q', '-am', 'my v')
    return { ...i, mine: head(i) }
  }
  const sign = (i: { get: string }, name: string) => execFileSync('bash', [SIGN_MAIN, commits[name], path.join(i.get, 'main.txt')], { env: { ...process.env, WEEVILS_RELEASE_KEY: key, WEEVILS_RELEASE_SIGNER: '' } })
  const setState = (i: { home: string }, change: Record<string, string>) => {
    const f = path.join(i.home, '.local', 'share', 'weevils', 'update.json')
    fs.writeFileSync(f, JSON.stringify({ ...stateOf(i), ...change }, null, 2) + '\n')
  }

  it('their change and the new version touch the same lines: nothing moves, one question waits, said once', () => {
    const i = clashing()
    const log = update(i)
    expect(log).toMatch(/meets your own changes \(conflict: v\): waiting for your answer/)
    expect(head(i)).toBe(i.mine)
    const st = stateOf(i)
    expect(st).toMatchObject({ ask_kind: 'conflict', ask_sha: commits.c2, ask_title: 'my v', current_sha: '' })
    expect(Number(st.ask_until) - Number(st.ask_since)).toBe(172800)
    expect(update(i).split('waiting for your answer').length).toBe(2)
    expect(head(i)).toBe(i.mine)
  })
  it('« Keep my version »: theirs stays, this version is skipped; the next one asks again', () => {
    const i = clashing()
    update(i)
    expect(tap(i, 'mine')).toMatch(/your version is kept: .* skipped/)
    expect(head(i)).toBe(i.mine)
    expect(stateOf(i)).toMatchObject({ skip: commits.c2, last_outcome: 'kept-mine', ask_kind: '' })
    byItself(i)
    expect(head(i)).toBe(i.mine)
    expect(stateOf(i).ask_kind).toBe('')
    sign(i, 'c3')
    byItself(i)
    expect(head(i)).toBe(i.mine)
    expect(stateOf(i)).toMatchObject({ ask_kind: 'conflict', ask_sha: commits.c3 })
  })
  it('« Take the new one »: the new version goes in clean, their change kept on a branch, never deleted', () => {
    const i = clashing()
    update(i)
    tap(i, 'drop')
    expect(head(i)).toBe(commits.c2)
    const b = git(i.dir, 'branch', '--list', '--format=%(refname:short)', 'weevils-kept/*')
    expect(git(i.dir, 'rev-parse', b)).toBe(i.mine)
    expect(stateOf(i)).toMatchObject({ last_outcome: 'updated', kept_branch: '', ask_kind: '' })
  })
  it('« Let weevboss rebuild it »: the new version goes in, the change set aside for their agent', () => {
    const i = clashing()
    update(i)
    tap(i, 'rebuild')
    expect(head(i)).toBe(commits.c2)
    const st = stateOf(i)
    expect(st).toMatchObject({ last_outcome: 'set-aside', kept_title: 'my v', ask_kind: '' })
    expect(git(i.dir, 'rev-parse', st.kept_branch)).toBe(i.mine)
  })
  it('no answer within two days: it goes on by itself, never stuck, the change set aside and rebuilt', () => {
    const i = clashing()
    update(i)
    setState(i, { ask_until: '1' })
    expect(byItself(i)).toMatch(/no answer since .*: .* goes in by itself/)
    expect(head(i)).toBe(commits.c2)
    expect(stateOf(i)).toMatchObject({ last_outcome: 'set-aside', ask_kind: '' })
  })
  it('a change elsewhere: stable asks first « apply it, keeping what you added? », the yes carries it', () => {
    const i = install('c1', 'c2')
    fs.writeFileSync(path.join(i.dir, 'mine.css'), 'body{}')
    git(i.dir, 'add', 'mine.css')
    git(i.dir, 'commit', '-q', '-m', 'my colours')
    const mine = head(i)
    byItself(i)
    expect(head(i)).toBe(mine)
    expect(stateOf(i)).toMatchObject({ ask_kind: 'apply', ask_sha: commits.c2, ask_title: 'my colours' })
    expect(tap(i, 'now')).toMatch(/updated to/)
    expect(git(i.dir, 'rev-parse', 'HEAD~1')).toBe(commits.c2)
    expect(git(i.dir, 'log', '-1', '--format=%s')).toBe('my colours')
    expect(stateOf(i)).toMatchObject({ ask_kind: '', last_outcome: 'updated' })
  })
  it('uncommitted changes are their own changes too: a clash in them asks the same question', () => {
    const i = install('c1', 'c2')
    fs.writeFileSync(path.join(i.dir, 'v'), 'loose')
    update(i)
    expect(head(i)).toBe(commits.c1)
    expect(fs.readFileSync(path.join(i.dir, 'v'), 'utf8')).toBe('loose')
    expect(stateOf(i)).toMatchObject({ ask_kind: 'conflict', ask_title: '' })
  })
  it('no change of their own: nothing to ask, the update goes in by itself as before', () => {
    const i = install('c1', 'c2')
    expect(byItself(i)).toMatch(/updated to/)
    expect(stateOf(i).ask_kind).toBe('')
  })
  it('edge: a change elsewhere is carried without asking (versions come every few minutes there)', () => {
    const i = install('c1', 'c1', key, 'weevils', 'c2')
    setConf(i, 'WEEVILS_CHANNEL=edge')
    fs.writeFileSync(path.join(i.dir, 'mine.css'), 'body{}')
    git(i.dir, 'add', 'mine.css')
    git(i.dir, 'commit', '-q', '-m', 'my colours')
    expect(byItself(i)).toMatch(/updated to/)
    expect(git(i.dir, 'rev-parse', 'HEAD~1')).toBe(commits.c2)
  })
  it('a security fix never waits: not for the question (the change set aside, rebuilt), not in ask mode', () => {
    const i = clashing('c1', 'c2s')
    const log = byItself(i)
    expect(log).toMatch(/carries a security fix: it goes in now/)
    expect(head(i)).toBe(commits.c2s)
    expect(stateOf(i)).toMatchObject({ last_outcome: 'set-aside', ask_kind: '' })
    const j = install('c1', 'c2s')
    setConf(j, 'WEEVILS_UPDATE_MODE=ask')
    expect(byItself(j)).toMatch(/updated to/)
    expect(head(j)).toBe(commits.c2s)
  })
})

describe.skipIf(!haveTools)('weevils-update --to: back (or forward) to a version of the history, nothing lost', { timeout: 40_000 }, () => {
  const to = (i: { home: string; get: string }, sha: string) => {
    fs.writeFileSync(path.join(i.home, '.local', 'share', 'weevils', 'update.request'), `to ${sha}\n`)
    return update(i, process.env.PATH, '')
  }
  const commitFile = (i: { dir: string }, file: string, text: string, msg: string) => {
    fs.writeFileSync(path.join(i.dir, file), text)
    git(i.dir, 'add', file)
    git(i.dir, 'commit', '-q', '-m', msg)
    return head(i)
  }
  const history = (i: { home: string }) => fs.readFileSync(path.join(i.home, '.local', 'share', 'weevils', 'update-history.tsv'), 'utf8').trim().split('\n').map((l) => l.split('\t'))

  it('every update is a row of the history, its commit kept by a ref', () => {
    const i = install('c1', 'c2')
    update(i)
    const rows = history(i)
    expect(rows).toHaveLength(1)
    expect(rows[0].slice(1, 5)).toEqual(['update', commits.c2.slice(0, 7), commits.c2, commits.c2])
    expect(git(i.dir, 'rev-parse', `refs/weevils/at/${rows[0][0]}`)).toBe(commits.c2)
  })
  it('back to before a change of their own: the later one kept on a branch and as a row; forward again the same way', () => {
    const i = install('c1', 'c2')
    update(i)
    const a = commitFile(i, 'a.css', 'a{}', 'Change the logo')
    const b = commitFile(i, 'b.css', 'b{}', 'Bigger buttons')
    const log = to(i, a)
    expect(log).toMatch(/back on .*: weevils restarted there/)
    expect(head(i)).toBe(a)
    const kept = git(i.dir, 'branch', '--list', '--format=%(refname:short)', 'weevils-kept/*')
    expect(git(i.dir, 'rev-parse', kept)).toBe(b)
    expect(history(i).at(-1)!.slice(1, 2)).toEqual(['left'])
    expect(history(i).at(-1)![3]).toBe(b)
    expect(stateOf(i)).toMatchObject({ last_outcome: 'went-back', current_sha: commits.c2, current_head: a, previous_head: b, skip: '' })
    to(i, b)
    expect(head(i)).toBe(b)
  })
  it('back to an older weevils of the history: the one left is not installed again by itself', () => {
    const i = install('c1', 'c2')
    update(i)
    execFileSync('bash', [SIGN_MAIN, commits.c3, path.join(i.get, 'main.txt')], { env: { ...process.env, WEEVILS_RELEASE_KEY: key, WEEVILS_RELEASE_SIGNER: '' } })
    update(i)
    expect(head(i)).toBe(commits.c3)
    to(i, commits.c2)
    expect(head(i)).toBe(commits.c2)
    expect(stateOf(i)).toMatchObject({ current_sha: commits.c2, skip: commits.c3, last_outcome: 'went-back' })
    update(i, process.env.PATH, '')
    expect(head(i)).toBe(commits.c2)
  })
  it('refused, nothing changed: a commit that is no version of this install', () => {
    const i = install('c1', 'c2')
    update(i)
    fs.writeFileSync(path.join(i.home, '.local', 'share', 'weevils', 'update.request'), `to ${commits.c0}\n`)
    expect(update(i, process.env.PATH, '')).toMatch(/is not a version of this install's history/)
    expect(head(i)).toBe(commits.c2)
  })
  it('a version that does not start: back where it was, nothing kept aside', async () => {
    const i = install('c1', 'c2')
    update(i)
    const d = await weevilsd('watch', i.dir)
    onPortOf(i, d.port)
    const broken = commitFile(i, 'broken', 'x', 'A tweak that breaks it')
    git(i.dir, 'rm', '-q', 'broken')
    git(i.dir, 'commit', '-q', '-m', 'Fixed it')
    const fixed = head(i)
    expect(to(i, broken)).toMatch(/did not start here: staying where it was/)
    expect(head(i)).toBe(fixed)
    expect(git(i.dir, 'branch', '--list', 'weevils-kept/*')).toBe('')
    d.stop()
  })
})

describe.skipIf(!haveTools)('weevils-update --take: the person\'s changes brought back, never in the way of an update', { timeout: 40_000 }, () => {
  const take = (i: { home: string; get: string }, branch: string) => {
    const r = spawnSync('bash', [UPDATE, '--take', branch], { env: { PATH: process.env.PATH, HOME: i.home, WEEVILS_UPDATE_URL: `file://${i.get}`, ...health, ...gitEnv }, encoding: 'utf8', timeout: 60_000 })
    return { status: r.status, out: r.stdout }
  }
  /** c1 with a change of their own that c2 does not take (both change « v »), updated: the change set aside. */
  const parked = () => {
    const i = install('c1', 'c2')
    fs.writeFileSync(path.join(i.dir, 'v'), 'mine')
    git(i.dir, 'commit', '-q', '-am', 'my v')
    update(i, process.env.PATH, '--rebuild')
    return i
  }
  /** What the agent pushes back: a branch built on the version installed, holding <file> = <text>. */
  const rebuilt = (i: { dir: string; home: string }, name: string, file: string, text: string, from = 'HEAD') => {
    const copy = fs.mkdtempSync(path.join(i.home, 'copy-'))
    git(copy, 'clone', '-q', i.dir, '.')
    git(copy, 'checkout', '-q', '-B', name, git(i.dir, 'rev-parse', from))
    fs.writeFileSync(path.join(copy, file), text)
    git(copy, 'add', file)
    git(copy, 'commit', '-q', '-m', `my ${file}, again`)
    git(copy, 'push', '-q', 'origin', name)
    return git(copy, 'rev-parse', 'HEAD')
  }

  it('a set-aside records the version the changes sat on, so their commits can be found again', () => {
    const i = parked()
    const st = stateOf(i)
    expect(st).toMatchObject({ last_outcome: 'set-aside', kept_base: commits.c1 })
    expect(git(i.dir, 'log', '--format=%s', `${st.kept_base}..${st.kept_branch}`)).toBe('my v')
  })
  it('a branch rebuilt on the version installed: installed with the health check, the set-aside cleared', () => {
    const i = parked()
    // Rebuilt the way the agent is told: the look in a file of its own, out of the way of weevils' changes.
    const tip = rebuilt(i, 'weevils-reapply/t1', 'mine.css', 'body{}')
    const r = take(i, 'weevils-reapply/t1')
    expect(r.status).toBe(0)
    expect(r.out).toMatch(/your own changes are back/)
    expect(head(i)).toBe(tip)
    expect(git(i.dir, 'rev-parse', 'HEAD~1')).toBe(commits.c2)
    expect(stateOf(i)).toMatchObject({ last_outcome: 'reapplied', kept_branch: '', current_sha: commits.c2, current_head: tip })
    expect(git(i.dir, 'branch', '--list', 'weevils-reapply/*')).toBe('')
    // The next version carries them as the person's own commit, like any other.
    execFileSync('bash', [SIGN_MAIN, commits.c3, path.join(i.get, 'main.txt')], { env: { ...process.env, WEEVILS_RELEASE_KEY: key, WEEVILS_RELEASE_SIGNER: '' } })
    update(i)
    expect(head(i)).not.toBe(commits.c3)
    expect(git(i.dir, 'log', '-1', '--format=%s')).toBe('my mine.css, again')
    expect(git(i.dir, 'rev-parse', 'HEAD~1')).toBe(commits.c3)
  })
  it('a branch weevils does not start with: back to the version without it, the branch parked for another try', async () => {
    const i = parked()
    const d = await weevilsd('watch', i.dir)
    onPortOf(i, d.port)
    rebuilt(i, 'weevils-reapply/t2', 'broken', 'x')
    const r = take(i, 'weevils-reapply/t2')
    expect(r.status).toBe(1)
    expect(r.out).toMatch(/does not start with your own changes/)
    expect(head(i)).toBe(commits.c2)
    expect(stateOf(i)).toMatchObject({ last_outcome: 'reapply-failed', kept_branch: 'weevils-reapply/t2', kept_base: commits.c2, kept_title: 'my broken, again' })
    d.stop()
  })
  it('refused, nothing changed: a branch of another name, one not built on the version installed, a checkout with loose changes', () => {
    const i = parked()
    git(i.dir, 'branch', 'mine', commits.c1)
    expect(take(i, 'mine').out).toMatch(/only a weevils-reapply\/<name> branch/)
    expect(take(i, 'weevils-kept/x').out).toMatch(/only a weevils-reapply\/<name> branch/)
    expect(take(i, 'weevils-reapply/none').out).toMatch(/no branch weevils-reapply\/none/)
    rebuilt(i, 'weevils-reapply/old', 'v', 'mine on 1', commits.c1)
    expect(take(i, 'weevils-reapply/old').out).toMatch(/is not built on the version installed/)
    rebuilt(i, 'weevils-reapply/t3', 'v', '2 and mine')
    fs.writeFileSync(path.join(i.dir, 'v'), 'loose')
    expect(take(i, 'weevils-reapply/t3').out).toMatch(/changes not committed/)
    git(i.dir, 'checkout', '-q', '--', 'v')
    expect(head(i)).toBe(commits.c2)
    expect(stateOf(i).last_outcome).toBe('set-aside')
  })
  it('parked changes never hold an update back: the next signed version (a security fix, say) goes in', () => {
    const i = parked()
    rebuilt(i, 'weevils-reapply/t4', 'v', '2 and mine')
    // An agent still at it, its copy under weevils' data: not a worktree of the checkout, so not a copy being worked on.
    fs.mkdirSync(path.join(i.home, '.local', 'share', 'weevils', 'reapply', 't5'), { recursive: true })
    execFileSync('bash', [SIGN_MAIN, commits.c3, path.join(i.get, 'main.txt')], { env: { ...process.env, WEEVILS_RELEASE_KEY: key, WEEVILS_RELEASE_SIGNER: '' } })
    expect(update(i)).toMatch(/updated to/)
    expect(head(i)).toBe(commits.c3)
    expect(stateOf(i)).toMatchObject({ current_sha: commits.c3, blocked: '' })
    // The parked branch is still there, and the set-aside still shown until it comes back.
    expect(git(i.dir, 'branch', '--list', 'weevils-reapply/t4')).toContain('weevils-reapply/t4')
    expect(stateOf(i).kept_branch).toMatch(/^weevils-kept\//)
  })
})

// ---------------------------------------------------------------- the owner's choice (2026-12-07): paused by the person's own
// changes, a day later For you offers « update and keep them » or « update and drop them » (server/updates.ts stuckNotice).
describe.skipIf(!haveTools)('weevils-update: paused by the person\'s own changes, then their choice (--keep, --drop)', { timeout: 40_000 }, () => {
  const choose = (i: { home: string; get: string }, arg: '--keep' | '--drop') => {
    const r = spawnSync('bash', [UPDATE, arg], { env: { PATH: process.env.PATH, HOME: i.home, WEEVILS_UPDATE_URL: `file://${i.get}`, ...health, ...gitEnv }, encoding: 'utf8', timeout: 60_000 })
    return { status: r.status, out: r.stdout }
  }
  /** c1 with a change of the person's own, not committed, and a git left half-way (a stale lock, an hour old): the
   *  update cannot commit their change, so it waits (problem own-changes). */
  const paused = (file = path.join('server', 'install.sh'), text = '#!/bin/sh\n# my tweak\n') => {
    const i = install('c1', 'c2')
    fs.writeFileSync(path.join(i.dir, file), text)
    const lock = path.join(i.dir, '.git', 'index.lock')
    fs.writeFileSync(lock, '')
    const old = new Date(Date.now() - 3_600_000)
    fs.utimesSync(lock, old, old)
    update(i)
    return { ...i, lock }
  }
  const kept = (i: { dir: string }) => git(i.dir, 'branch', '--list', '--format=%(refname:short)', 'weevils-kept/*')

  it('a change that cannot be committed: nothing moves, the change stays, and the stop is named own-changes', () => {
    const i = paused()
    expect(head(i)).toBe(commits.c1)
    expect(fs.readFileSync(path.join(i.dir, 'server', 'install.sh'), 'utf8')).toContain('my tweak')
    expect(stateOf(i)).toMatchObject({ problem: 'own-changes' })
    expect(Number(stateOf(i).problem_since)).toBeGreaterThan(0)
  })
  it('« Update and keep them »: the new version goes in, the change given back as it was', () => {
    const i = paused()
    const r = choose(i, '--keep')
    expect(r.status).toBe(0)
    expect(head(i)).toBe(commits.c2)
    expect(git(i.dir, 'status', '--porcelain', '--untracked-files=no')).toBe('M server/install.sh')
    expect(fs.readFileSync(path.join(i.dir, 'server', 'install.sh'), 'utf8')).toContain('my tweak')
    expect(stateOf(i)).toMatchObject({ problem: '', last_outcome: 'updated', current_sha: commits.c2, kept_branch: '' })
    expect(fs.existsSync(i.lock)).toBe(false)
  })
  it('« Update and keep them » with a change that no longer fits: set aside like any other (their agent brings it back)', () => {
    const i = paused('v', 'mine')
    expect(choose(i, '--keep').status).toBe(0)
    expect(head(i)).toBe(commits.c2)
    const st = stateOf(i)
    expect(st).toMatchObject({ problem: '', last_outcome: 'set-aside' })
    expect(git(i.dir, 'show', `${st.kept_branch}:v`)).toBe('mine')
  })
  it('« Update and drop them »: the new version goes in clean, the changes kept on a weevils-kept branch, never brought back by themselves', () => {
    const i = paused()
    // A commit of their own too: dropped with the rest, kept with the rest.
    fs.rmSync(i.lock)
    fs.writeFileSync(path.join(i.dir, 'mine.css'), 'body{}')
    git(i.dir, 'add', 'mine.css')
    git(i.dir, 'commit', '-q', '-m', 'my colours')
    fs.writeFileSync(i.lock, '')
    const old = new Date(Date.now() - 3_600_000)
    fs.utimesSync(i.lock, old, old)
    const r = choose(i, '--drop')
    expect(r.status).toBe(0)
    expect(head(i)).toBe(commits.c2)
    expect(git(i.dir, 'status', '--porcelain', '--untracked-files=no')).toBe('')
    const b = kept(i)
    expect(b).toMatch(/^weevils-kept\/\d{4}-\d\d-\d\d-\d{6}$/)
    expect(git(i.dir, 'show', `${b}:server/install.sh`)).toContain('my tweak')
    expect(git(i.dir, 'show', `${b}:mine.css`)).toBe('body{}')
    // Not a set-aside: the person chose to go without them, so their agent does not bring them back.
    expect(stateOf(i)).toMatchObject({ problem: '', last_outcome: 'updated', current_sha: commits.c2, kept_branch: '' })
  })
  it('the tap from the app (a request file) takes the same way', () => {
    const i = paused()
    fs.writeFileSync(path.join(i.home, '.local', 'share', 'weevils', 'update.request'), 'drop\n')
    update(i, process.env.PATH, '')
    expect(head(i)).toBe(commits.c2)
    expect(kept(i)).toMatch(/^weevils-kept\//)
    expect(fs.existsSync(path.join(i.home, '.local', 'share', 'weevils', 'update.request'))).toBe(false)
  })
  it('git busy right now (a fresh lock): nothing touched, the choice can be made again', () => {
    const i = paused()
    fs.utimesSync(i.lock, new Date(), new Date())
    const r = choose(i, '--keep')
    expect(r.status).toBe(1)
    expect(head(i)).toBe(commits.c1)
    expect(fs.existsSync(i.lock)).toBe(true)
    expect(fs.readFileSync(path.join(i.dir, 'server', 'install.sh'), 'utf8')).toContain('my tweak')
    expect(stateOf(i).problem).toBe('own-changes')
  })
  it('« drop » and a version that does not start: back as before, the changes in place, the branch still there', () => {
    const i = paused()
    fs.writeFileSync(path.join(i.dir, 'broken-install'), '')
    choose(i, '--drop')
    expect(head(i)).toBe(commits.c1)
    expect(git(i.dir, 'status', '--porcelain', '--untracked-files=no')).toBe('M server/install.sh')
    expect(fs.readFileSync(path.join(i.dir, 'server', 'install.sh'), 'utf8')).toContain('my tweak')
    expect(kept(i)).toMatch(/^weevils-kept\//)
    expect(stateOf(i)).toMatchObject({ last_outcome: 'rolled-back' })
  })
})
