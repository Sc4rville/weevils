// install.sh, Node.js: weevils brings its own (2026-12-04), an official build of nodejs.org whose version and SHA-256
// are pinned in install.sh, like Claude Code ships its own binary. A Mac always runs weevils on it (Homebrew's node
// changes under weevils at each upgrade; its node 26 even stopped starting from weevils' copy), a Linux computer when it
// has no node 22.18 or newer. node_user alone, under bash, against a mirror on disk (WEEVILS_NODE_DIST) holding a
// stand-in build, with the table of sums stood in for it: the real table is only read here.
import { spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const repo = path.join(import.meta.dirname, '..')
const src = fs.readFileSync(path.join(repo, 'install.sh'), 'utf8')
const fnOf = (name: string) => new RegExp(`^${name}\\(\\) \\{\\n[\\s\\S]*?\\n\\}\\n`, 'm').exec(src)?.[0] ?? ''
const lineOf = (name: string) => new RegExp(`^${name}\\(\\) \\{.*\\}$`, 'm').exec(src)?.[0] ?? ''
const pin = /^NODE_PIN=(v\d+\.\d+\.\d+)$/m.exec(src)?.[1] ?? ''
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-node-'))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

/** A stand-in for nodejs.org's tarball of the pinned version: node, npm, npx, as the real archive lays them out. */
function mirror(version = pin) {
  const d = fs.mkdtempSync(path.join(root, 'dist-'))
  const top = path.join(d, 'build', `node-${version}`)
  fs.mkdirSync(path.join(top, 'bin'), { recursive: true })
  fs.writeFileSync(path.join(top, 'bin', 'node'), `#!/bin/sh\ncase "$1" in -v) echo ${version} ;; -p) echo ${version.slice(1)} ;; esac\n`, { mode: 0o755 })
  // npm and npx find their node through the PATH (#!/usr/bin/env node), and there may be no other node on the machine.
  const env = `[ "$(command -v node)" = "\${0%/*}/node" ] || { echo "env: node: No such file or directory" >&2; exit 127; }`
  for (const b of ['npm', 'npx']) fs.writeFileSync(path.join(top, 'bin', b), `#!/bin/sh\n${env}\necho "$0 $*" >>"$HOME/${b}.calls"\n`, { mode: 0o755 })
  const plat = `${process.platform === 'darwin' ? 'darwin' : 'linux'}-${process.arch === 'arm64' ? 'arm64' : 'x64'}`
  const file = `node-${pin}-${plat}.tar.gz`
  fs.mkdirSync(path.join(d, pin))
  spawnSync('tar', ['-czf', path.join(d, pin, file), '-C', path.join(d, 'build'), `node-${version}`])
  const sum = crypto.createHash('sha256').update(fs.readFileSync(path.join(d, pin, file))).digest('hex')
  return { dist: `file://${d}`, sum, plat }
}

/** node_user [--private] in a home of its own; the sum table answers `sum` for this machine's platform. */
function nodeUser(o: { dist: string; sum: string; args?: string[]; home?: string; prepare?: (home: string) => void }) {
  const home = o.home ?? fs.mkdtempSync(path.join(root, 'home-'))
  o.prepare?.(home)
  const script = [
    `NODE_PIN=${pin}`,
    `node_sum() { echo ${o.sum}; }`,
    'warn() { echo "warn: $*" >&2; }',
    lineOf('sha256_of') || fnOf('sha256_of'),
    fnOf('node_ok'),
    fnOf('node_user'),
    `node_user ${(o.args ?? []).join(' ')}; rc=$?; echo "rc=$rc"; echo "path=$PATH"; command -v node || true`,
  ].join('\n')
  const r = spawnSync('/bin/bash', ['-c', script], { encoding: 'utf8', env: { HOME: home, PATH: '/usr/bin:/bin', WEEVILS_NODE_DIST: o.dist } })
  return { home, out: r.stdout, err: r.stderr, rc: Number(/rc=(\d+)/.exec(r.stdout)?.[1] ?? -1), dest: path.join(home, '.local', 'share', 'weevils', 'node') }
}

describe('Node.js of weevils’ own', () => {
  it('a version pinned in install.sh, with the SHA-256 of each of its four builds', () => {
    expect(pin).toMatch(/^v22\.\d+\.\d+$/)
    const table = /^node_sum\(\) \{\n([\s\S]*?)\n\}$/m.exec(src)?.[1] ?? ''
    for (const plat of ['darwin-arm64', 'darwin-x64', 'linux-arm64', 'linux-x64']) expect(table).toMatch(new RegExp(`^    ${plat}\\) echo [0-9a-f]{64} ;;$`, 'm'))
    // Where the sums come from, said next to them, for this very version.
    expect(src).toContain(`https://nodejs.org/dist/${pin}/`)
  })

  it('downloads that build, checks it, unpacks it in the home folder and puts node, npm and npx in ~/.local/bin', () => {
    const m = mirror()
    const r = nodeUser(m)
    expect(r.err).toBe('')
    expect(r.rc).toBe(0)
    expect(fs.readFileSync(path.join(r.dest, 'bin', 'node'), 'utf8')).toContain(pin)
    for (const b of ['node', 'npm', 'npx']) expect(fs.readlinkSync(path.join(r.home, '.local', 'bin', b))).toBe(path.join(r.dest, 'bin', b))
    expect(r.out).toContain(`path=${r.home}/.local/bin:`)
    // npm's global packages (Codex…) go there too.
    expect(fs.readFileSync(path.join(r.home, 'npm.calls'), 'utf8')).toContain(`config set prefix ${r.dest}`)
  })

  it('--private (a Mac with a node of its own): weevils runs it, the person’s shells never see it', () => {
    const m = mirror()
    const r = nodeUser({ ...m, args: ['--private'] })
    expect(r.rc).toBe(0)
    expect(fs.existsSync(path.join(r.home, '.local', 'bin'))).toBe(false)
    expect(fs.existsSync(path.join(r.home, 'npm.calls'))).toBe(false)
    expect(r.out).toContain(`path=${r.dest}/bin:`)
  })

  it('a file whose SHA-256 is not the pinned one: refused, nothing unpacked, nothing linked', () => {
    const m = mirror()
    const r = nodeUser({ ...m, sum: '0'.repeat(64) })
    expect(r.rc).toBe(1)
    expect(r.err).toContain('node: checksum mismatch')
    expect(fs.existsSync(r.dest)).toBe(false)
    expect(fs.existsSync(path.join(r.home, '.local', 'bin', 'node'))).toBe(false)
  })

  it('already there in that version: nothing fetched again (an update, every 20 to 30 minutes)', () => {
    const m = mirror()
    const first = nodeUser(m)
    expect(first.rc).toBe(0)
    const again = nodeUser({ dist: 'file:///nonexistent', sum: m.sum, home: first.home, args: ['--private'] })
    expect(again.rc).toBe(0)
    // Another version there (an older pin): the pinned one replaces it.
    const older = mirror('v22.1.0')
    const home = fs.mkdtempSync(path.join(root, 'home-'))
    const o = nodeUser({ ...older, home })
    expect(o.rc).toBe(1) // v22.1.0 is no node 22.18: node_ok says no
    const fresh = nodeUser({ ...m, home })
    expect(fresh.rc).toBe(0)
    expect(fs.readFileSync(path.join(fresh.dest, 'bin', 'node'), 'utf8')).toContain(pin)
  })

  it('a Mac: always weevils’ own Node.js, never Homebrew’s, and never a reason to install Homebrew', () => {
    const mac = /^  # A Mac: weevils' own Node\.js, always[\s\S]*?\n  fi\n/m.exec(src)?.[0] ?? ''
    expect(mac).toContain('command -v node >/dev/null 2>&1 && own=--private')
    expect(mac).toContain('node_user $own || die "$(t node_hint)"')
    // Before the check that would install a node another way.
    expect(src.indexOf(mac)).toBeLessThan(src.indexOf('  if ! node_ok; then'))
    expect(src).not.toMatch(/pkg_install node(?![a-z0-9])/)
    expect(src).not.toMatch(/miss="\$miss node"/)
    expect(src).not.toContain('ask_node_brew')
  })
})
