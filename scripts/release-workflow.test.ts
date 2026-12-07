// .github/workflows/release.yml's own shell, run here as GitHub would run it on a shipped tag (scripts/ship.mjs): which
// version and the one before, only a tag on main, and the signing step that publishes nothing unless what it signed
// checks against get/stable-key.pub. Real git, real ssh-keygen.
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const REPO = path.join(import.meta.dirname, '..')
const haveTools = spawnSync('ssh-keygen', ['-?']).error === undefined && spawnSync('python3', ['--version']).status === 0
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-release-wf-'))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))
const gitEnv = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, env: { ...process.env, ...gitEnv }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

/** The `run: |` block of the step with that name, unindented. */
function step(name: string): string {
  const lines = fs.readFileSync(path.join(REPO, '.github', 'workflows', 'release.yml'), 'utf8').split('\n')
  const at = lines.findIndex((l) => l.trim() === `- name: ${name}`)
  if (at < 0) throw new Error(`no step ${name}`)
  const r = lines.findIndex((l, i) => i > at && /^\s+run: \|$/.test(l))
  const indent = lines[r].indexOf('run:')
  const body: string[] = []
  for (const l of lines.slice(r + 1)) {
    if (l.trim() && l.search(/\S/) <= indent) break
    body.push(l)
  }
  const cut = Math.min(...body.filter((l) => l.trim()).map((l) => l.search(/\S/)))
  return body.map((l) => l.slice(cut)).join('\n')
}

/** A small repository standing for weevils: the bundle script, the release policy, the stable key's public half. */
function repo(withPub: string | null) {
  const dir = fs.mkdtempSync(path.join(root, 'repo-'))
  g(dir, 'init', '-q', '-b', 'main')
  fs.mkdirSync(path.join(dir, 'get'))
  fs.mkdirSync(path.join(dir, 'scripts'))
  fs.copyFileSync(path.join(REPO, 'get', 'make-bundle.sh'), path.join(dir, 'get', 'make-bundle.sh'))
  fs.copyFileSync(path.join(REPO, 'scripts', 'release-policy.json'), path.join(dir, 'scripts', 'release-policy.json'))
  fs.copyFileSync(path.join(REPO, 'scripts', 'ship.mjs'), path.join(dir, 'scripts', 'ship.mjs'))
  fs.writeFileSync(path.join(dir, 'package.json'), '{"version":"0.1.0"}\n')
  if (withPub) fs.copyFileSync(withPub, path.join(dir, 'get', 'stable-key.pub'))
  g(dir, 'add', '-A')
  g(dir, 'commit', '-q', '-m', 'c')
  return { dir, sha: g(dir, 'rev-parse', 'HEAD') }
}
const key = (name: string) => {
  const k = path.join(root, name)
  if (!fs.existsSync(k)) execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'weevils-stable', '-f', k])
  return k
}
function runStep(name: string, cwd: string, env: Record<string, string>) {
  const temp = fs.mkdtempSync(path.join(root, 'runner-'))
  fs.copyFileSync(path.join(REPO, 'scripts', 'ship.mjs'), path.join(temp, 'ship.mjs'))
  const out = path.join(temp, 'output')
  fs.writeFileSync(out, '')
  const r = spawnSync('bash', ['-e', '-c', step(name)], { cwd, encoding: 'utf8', env: { ...process.env, ...gitEnv, RUNNER_TEMP: temp, GITHUB_OUTPUT: out, ...env } })
  return { ...r, temp, outputs: fs.readFileSync(out, 'utf8') }
}

describe.skipIf(!haveTools)('release.yml, signing', { timeout: 60_000 }, () => {
  it('signs the snapshot and the manifest, both checked against the commit’s stable key', () => {
    const k = key('stable')
    const r0 = repo(`${k}.pub`)
    const r = runStep('snapshot and manifest, signed with the stable key', r0.dir, { WEEVILS_STABLE_KEY: fs.readFileSync(k, 'utf8'), SHA: r0.sha, VERSION: 'v1.1.0', HOME: root })
    expect(r.status, r.stderr).toBe(0)
    const rel = path.join(r.temp, 'release')
    expect(fs.readFileSync(path.join(rel, 'stable.txt'), 'utf8')).toMatch(new RegExp(`^weevils-release stable ${r0.sha} v1\\.1\\.0 \\d+\\n$`))
    for (const f of ['stable.txt.sig', 'weevils.bundle', 'weevils.bundle.sig', 'weevils.bundle.sha256']) expect(fs.existsSync(path.join(rel, f)), f).toBe(true)
    // No private key left behind in the runner's temp folder.
    const left = (fs.readdirSync(r.temp, { recursive: true }) as string[]).map((f) => path.join(r.temp, f)).filter((f) => fs.statSync(f).isFile() && fs.readFileSync(f, 'latin1').includes('PRIVATE KEY'))
    expect(left).toEqual([])
  })
  it('a secret that is not the key of get/stable-key.pub: the step fails, nothing to publish', () => {
    const r0 = repo(`${key('stable')}.pub`)
    const r = runStep('snapshot and manifest, signed with the stable key', r0.dir, { WEEVILS_STABLE_KEY: fs.readFileSync(key('other'), 'utf8'), SHA: r0.sha, VERSION: 'v1.1.0', HOME: root })
    expect(r.status).not.toBe(0)
  })
  it('no get/stable-key.pub in the commit: fails closed', () => {
    const r0 = repo(null)
    const r = runStep('snapshot and manifest, signed with the stable key', r0.dir, { WEEVILS_STABLE_KEY: fs.readFileSync(key('stable'), 'utf8'), SHA: r0.sha, VERSION: 'v1.1.0', HOME: root })
    expect(r.status).not.toBe(0)
    expect(r.stdout).toMatch(/no get\/stable-key\.pub/)
  })
  it('no secret: fails closed', () => {
    const r0 = repo(`${key('stable')}.pub`)
    const r = runStep('snapshot and manifest, signed with the stable key', r0.dir, { WEEVILS_STABLE_KEY: '', SHA: r0.sha, VERSION: 'v1.1.0', HOME: root })
    expect(r.status).not.toBe(0)
    expect(r.stdout).toMatch(/WEEVILS_STABLE_KEY/)
  })
})

describe.skipIf(!haveTools)('release.yml, which version', { timeout: 60_000 }, () => {
  // origin/main with c0 (v1.0.0) and c1 (v1.1.0); c2 on a side branch, tagged v1.2.0 but never shipped onto main.
  function history() {
    const dir = fs.mkdtempSync(path.join(root, 'hist-'))
    g(dir, 'init', '-q', '--bare', '-b', 'main', 'origin.git')
    g(dir, 'init', '-q', '-b', 'main', 'w')
    const w = path.join(dir, 'w')
    fs.mkdirSync(path.join(w, 'scripts'))
    fs.copyFileSync(path.join(REPO, 'scripts', 'ship.mjs'), path.join(w, 'scripts', 'ship.mjs'))
    g(w, 'add', '-A')
    g(w, 'commit', '-q', '-m', 'c0')
    const c0 = g(w, 'rev-parse', 'HEAD')
    g(w, 'tag', '-a', 'v1.0.0', '-m', 'weevils 1.0')
    fs.writeFileSync(path.join(w, 'f'), '1')
    g(w, 'add', '-A')
    g(w, 'commit', '-q', '-m', 'c1')
    const c1 = g(w, 'rev-parse', 'HEAD')
    g(w, 'tag', '-a', 'v1.1.0', '-m', 'weevils 1.1')
    g(w, 'remote', 'add', 'origin', path.join(dir, 'origin.git'))
    g(w, 'push', '-q', 'origin', 'main', '--tags')
    g(w, 'checkout', '-q', '-b', 'side')
    g(w, 'commit', '-q', '--allow-empty', '-m', 'c2')
    g(w, 'tag', '-a', 'v1.2.0', '-m', 'weevils 1.2')
    g(w, 'push', '-q', 'origin', 'v1.2.0')
    return { w, c0, c1 }
  }
  it('a shipped tag: its commit, its number and the version before in the step outputs', () => {
    const h = history()
    const r = runStep('which version', h.w, { TAG: 'v1.1.0' })
    expect(r.status, r.stderr).toBe(0)
    expect(r.outputs).toBe(`sha=${h.c1}\nversion=v1.1.0\nprevious=${h.c0}\n`)
    const first = runStep('which version', h.w, { TAG: 'v1.0.0' })
    expect(first.outputs).toBe(`sha=${h.c0}\nversion=v1.0.0\nprevious=-\n`)
  })
  it('a tag that is not on main, or not a version: a red run, nothing released', () => {
    const h = history()
    const side = runStep('which version', h.w, { TAG: 'v1.2.0' })
    expect(side.status).not.toBe(0)
    expect(side.stdout).toMatch(/is not on main/)
    expect(runStep('which version', h.w, { TAG: 'nightly' }).status).not.toBe(0)
  })
})
