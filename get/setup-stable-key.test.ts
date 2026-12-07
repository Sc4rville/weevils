// get/setup-stable-key.sh: the private half goes to the repository's secret and nowhere else, the public half to
// get/stable-key.pub, and never twice. A stand-in gh keeps what it was given.
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const SCRIPT = path.join(import.meta.dirname, 'setup-stable-key.sh')
const haveTools = spawnSync('ssh-keygen', ['-?']).error === undefined
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-stable-key-'))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))
const gitEnv = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }

function checkout(signedIn = true) {
  const dir = fs.mkdtempSync(path.join(root, 'c-'))
  execFileSync('git', ['init', '-q', '-b', 'main', dir], { env: { ...process.env, ...gitEnv } })
  execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', 'https://github.com/owner/repo.git'], { env: { ...process.env, ...gitEnv } })
  fs.mkdirSync(path.join(dir, 'get'))
  fs.copyFileSync(SCRIPT, path.join(dir, 'get', 'setup-stable-key.sh'))
  const bin = path.join(dir, '.bin')
  fs.mkdirSync(bin)
  // gh auth status → signed in or not; gh secret set NAME -R REPO < key → kept in secret.txt, with its arguments.
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\ncase "$1" in auth) exit ${signedIn ? 0 : 1} ;; secret) echo "$*" > "${dir}/secret.args"; cat > "${dir}/secret.txt" ;; esac\n`, { mode: 0o755 })
  const run = (...args: string[]) => spawnSync('bash', [path.join(dir, 'get', 'setup-stable-key.sh'), ...args], { encoding: 'utf8', env: { ...process.env, ...gitEnv, PATH: `${bin}:${process.env.PATH}` } })
  return { dir, run }
}

describe.skipIf(!haveTools)('setup-stable-key.sh', { timeout: 30_000 }, () => {
  it('the secret is the private key of get/stable-key.pub; nothing private stays on disk', () => {
    const c = checkout()
    const r = c.run()
    expect(r.status, r.stderr).toBe(0)
    expect(fs.readFileSync(path.join(c.dir, 'secret.args'), 'utf8').trim()).toBe('secret set WEEVILS_STABLE_KEY -R owner/repo')
    const secret = path.join(c.dir, 'secret.txt')
    fs.chmodSync(secret, 0o600)
    const pubOfSecret = execFileSync('ssh-keygen', ['-y', '-f', secret], { encoding: 'utf8' }).trim().split(' ').slice(0, 2).join(' ')
    expect(fs.readFileSync(path.join(c.dir, 'get', 'stable-key.pub'), 'utf8').trim().split(' ').slice(0, 2).join(' ')).toBe(pubOfSecret)
    const leftovers = (fs.readdirSync(c.dir, { recursive: true }) as string[]).filter((f) => f !== 'secret.txt' && !f.startsWith('.git')).map((f) => path.join(c.dir, f)).filter((f) => fs.statSync(f).isFile() && fs.readFileSync(f, 'latin1').includes('PRIVATE KEY'))
    expect(leftovers).toEqual([])
  })
  it('never twice: an existing get/stable-key.pub is kept, no secret is set', () => {
    const c = checkout()
    fs.writeFileSync(path.join(c.dir, 'get', 'stable-key.pub'), 'ssh-ed25519 AAAA old\n')
    const r = c.run()
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/never replaced/)
    expect(fs.readFileSync(path.join(c.dir, 'get', 'stable-key.pub'), 'utf8')).toBe('ssh-ed25519 AAAA old\n')
    expect(fs.existsSync(path.join(c.dir, 'secret.txt'))).toBe(false)
  })
  it('gh signed out: nothing made', () => {
    const c = checkout(false)
    const r = c.run()
    expect(r.status).not.toBe(0)
    expect(fs.existsSync(path.join(c.dir, 'get', 'stable-key.pub'))).toBe(false)
  })
  it('--repo names another repository', () => {
    const c = checkout()
    expect(c.run('--repo', 'someone/weevils-fork').status).toBe(0)
    expect(fs.readFileSync(path.join(c.dir, 'secret.args'), 'utf8')).toContain('-R someone/weevils-fork')
  })
})
