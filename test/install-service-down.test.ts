// install.sh, the end of an install: weevilsd started, the installer waits for it to answer. 2026-12-04, a friend's new
// Mac: weevilsd crashed at every launch (its node could not load its library) and launchd started it again every 5 s;
// the installer waited 30 s and ended on « weevilsd does not answer. Look at: weevils-service status, weevils-service
// logs », commands he did not have. Now a service that starts again and again, or stops, is caught within seconds and
// the install ends on why in one sentence (its own output's line), and whether pasting the same line again can help.
// wait_answer alone, under bash, with stand-ins for curl, sleep and weevils-service health; then the real health.
import { execFile, spawnSync } from 'node:child_process'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const repo = path.join(import.meta.dirname, '..')
const src = fs.readFileSync(path.join(repo, 'install.sh'), 'utf8')
const fnOf = (name: string) => new RegExp(`^${name}\\(\\) \\{\\n[\\s\\S]*?\\n\\}\\n`, 'm').exec(src)?.[0] ?? ''
const lineOf = (name: string) => new RegExp(`^${name}\\(\\) \\{.*\\}$`, 'm').exec(src)?.[0] ?? ''
const words = src.split('\n').filter((l) => /^(EN|FR)_down_[a-z]+=/.test(l)).join('\n')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-down-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

const DYLD = 'dyld[44640]: Library not loaded: @rpath/libnode.147.dylib'

/** Runs wait_answer with weevilsd as described: answering after n checks (or never), and what health says each look. */
function wait(o: { answersAt?: number; health: (look: number) => { runs: number; alive: boolean; cause?: string }; lang?: 'en' | 'fr' }) {
  const d = fs.mkdtempSync(path.join(dir, 'run-'))
  const looks = Array.from({ length: 80 }, (_, i) => o.health(i + 1))
  fs.writeFileSync(path.join(d, 'looks'), looks.map((h) => `runs=${h.runs}|alive=${h.alive ? 'yes' : 'no'}|cause=${h.cause ?? ''}`).join('\n') + '\n')
  // weevils-service health: the next look each time it is asked.
  fs.writeFileSync(
    path.join(d, 'svc'),
    `#!/bin/bash\nn=$(( $(cat "${d}/n" 2>/dev/null || echo 0) + 1 )); echo $n >"${d}/n"\nsed -n "\${n}p" "${d}/looks" | tr '|' '\\n'\n`,
    { mode: 0o755 },
  )
  const script = [
    words,
    lineOf('t'),
    lineOf('tn'),
    `L=${o.lang ?? 'en'}`,
    `die() { printf '%s' "$*" >"${d}/said"; exit 1; }`,
    'sleep() { :; }',
    // No process per call (a busy machine runs this 241 times): a counter kept by the shell itself.
    `c=0; curl() { c=$((c + 1)); echo $c >"${d}/curls"; [ ${o.answersAt ?? 0} -gt 0 ] && [ $c -ge ${o.answersAt ?? 0} ]; }`,
    fnOf('wait_answer'),
    `wait_answer "${d}/svc" 4179`,
  ].join('\n')
  const r = spawnSync('/bin/bash', ['-c', script], { encoding: 'utf8' })
  const read = (f: string) => (fs.existsSync(path.join(d, f)) ? fs.readFileSync(path.join(d, f), 'utf8').trim() : '')
  return { ok: r.status === 0, said: read('said'), curls: Number(read('curls') || 0) }
}

describe('waiting for weevilsd at the end of an install', () => {
  it('is in install.sh, and finish uses it', () => {
    expect(fnOf('wait_answer')).toContain('health')
    expect(fnOf('finish')).toContain('wait_answer "$svc" "$port"')
    expect(src).not.toContain('Look at: weevils-service status')
  })

  it('a crash at every launch (launchd starting it again): caught in seconds, said why, and that the same line won’t help', () => {
    const r = wait({ health: (n) => ({ runs: 1 + Math.floor(n / 2), alive: false, cause: DYLD }) })
    expect(r.ok).toBe(false)
    expect(r.said).toBe(`weevils' background program crashes as soon as it starts, so it never answers: ${DYLD}. Pasting the same line again won't change this: send this message to whoever gave you the link.`)
    // Seconds, not the whole wait: a look every 2 s, two more starts seen.
    expect(r.curls).toBeLessThanOrEqual(20)
  })

  it('in French, the install’s language', () => {
    const r = wait({ lang: 'fr', health: (n) => ({ runs: n, alive: false, cause: DYLD }) })
    expect(r.said).toBe(`le programme de fond de weevils plante dès son lancement, il ne répond donc jamais : ${DYLD}. Recoller la même ligne n'y changera rien : envoie ce message à la personne qui t'a donné le lien.`)
  })

  it('its port taken by another program: said so, with the line', () => {
    const cause = 'Error: listen EADDRINUSE: address already in use 127.0.0.1:4179'
    const r = wait({ health: () => ({ runs: 1, alive: false, cause }) })
    expect(r.said).toBe(`another program on this machine already uses weevils' port (4179), so weevils can't start: ${cause}. Pasting the same line again won't change this: send this message to whoever gave you the link.`)
  })

  it('running and slow to start (a first start on a big history): waited for, up to 2 minutes', { timeout: 60_000 }, () => {
    const r = wait({ answersAt: 150, health: () => ({ runs: 1, alive: true }) })
    expect(r).toMatchObject({ ok: true, said: '' })
  })

  it('running and never answering: after 2 minutes, try again in a minute', { timeout: 60_000 }, () => {
    const r = wait({ health: () => ({ runs: 1, alive: true }) })
    expect(r.said).toBe("weevils' background program did not answer within 2 minutes. Paste the same line again in a minute: it picks up where it stopped.")
    expect(r.curls).toBe(241)
  })
})

describe('weevils-service health', () => {
  const svc = path.join(repo, 'server', 'weevils-service')

  it('the line of weevilsd’s output that says why it stopped, home folder as ~, routine lines left out', () => {
    const home = '/Users/alex'
    const log = [
      'weevilsd → http://127.0.0.1:4179',
      '(node:1) ExperimentalWarning: SQLite is an experimental feature',
      DYLD,
      `  Referenced from: <5D2A> ${home}/.local/share/weevils/bin/weevils`,
      `  Reason: tried: '${home}/.local/share/weevils/bin/../lib/libnode.147.dylib' (no such file)`,
      'Vapid subject points to a localhost web URI, which is unsupported by Apple',
    ].join('\n')
    const r = spawnSync('bash', [svc, 'log-cause'], { input: log, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: home } })
    expect(r.stdout.trim()).toBe(DYLD)
    const thrown = spawnSync('bash', [svc, 'log-cause'], { input: `[weevbook] started\nError: Cannot find module '${home}/weevils/server/x.ts'\n`, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: home } })
    expect(thrown.stdout.trim()).toBe("Error: Cannot find module '~/weevils/server/x.ts'")
  })

  it('on a Mac: launchd’s count of starts, no pid while it is down, and only what was written since the install started it', () => {
    const home = fs.mkdtempSync(path.join(dir, 'home-'))
    const stubs = fs.mkdtempSync(path.join(dir, 'bin-'))
    const stub = (name: string, body: string) => fs.writeFileSync(path.join(stubs, name), `#!/bin/bash\n${body}\n`, { mode: 0o755 })
    stub('uname', 'echo Darwin')
    stub('launchctl', `case "$2" in gui/*/*) printf 'state = spawn scheduled\\n\\truns = 7\\n\\tlast exit code = 134\\n' ;; gui/*) exit 0 ;; esac`)
    fs.mkdirSync(path.join(home, 'Library', 'LaunchAgents'), { recursive: true })
    fs.writeFileSync(path.join(home, 'Library', 'LaunchAgents', 'com.github.sc4rville.weevilsd.plist'), '')
    fs.mkdirSync(path.join(home, '.local', 'share', 'weevils'), { recursive: true })
    const old = 'Error: an older install’s crash\n'
    fs.writeFileSync(path.join(home, '.local', 'share', 'weevils', 'weevilsd.log'), `${old}${DYLD}\n`)
    const health = (offset: number) =>
      spawnSync('bash', [svc, 'health', '0', String(offset)], { encoding: 'utf8', env: { PATH: `${stubs}:/usr/bin:/bin`, HOME: home } }).stdout
    expect(health(Buffer.byteLength(old))).toBe(`runs=7\nalive=no\ncause=${DYLD}\n`)
    // Nothing new since: no reason from an older run.
    expect(health(Buffer.byteLength(old) + Buffer.byteLength(DYLD) + 1)).toBe('runs=7\nalive=no\ncause=\n')
  })
})

// A proxy set in the terminal (http_proxy, a VPN's, a company's): curl sends even 127.0.0.1 through it, and a running
// weevils looked like one that does not answer. install.sh and the weevils command skip it for this machine.
describe('a proxy in the terminal', () => {
  it('this machine’s weevilsd is asked directly, in install.sh and in the weevils command', async () => {
    const server = http.createServer((_q, res) => res.end('ok'))
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
    const port = (server.address() as { port: number }).port
    const cli = fs.readFileSync(path.join(repo, 'server', 'weevils-cli'), 'utf8')
    for (const text of [src, cli]) {
      const line = /^export no_proxy=.*$/m.exec(text)?.[0] ?? ''
      expect(line).toContain('127.0.0.1')
      const ask = (pre: string) =>
        new Promise<string>((resolve) => {
          execFile('/bin/bash', ['-c', `${pre}\ncurl -s -m 3 -o /dev/null -w '%{http_code}' http://127.0.0.1:${port}/`], { env: { PATH: process.env.PATH, http_proxy: 'http://127.0.0.1:9' }, encoding: 'utf8' }, (_e, out) => resolve(out))
        })
      expect(await ask('')).toBe('000')
      expect(await ask(line)).toBe('200')
    }
    server.close()
  })
})
