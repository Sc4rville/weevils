// server/weevilsd, the launcher launchd runs on a Mac: node runs as its copy named weevils (macOS's prompts then name
// weevils), and never as a copy that cannot start. 2026-12-04, a friend's new Mac: Homebrew's node 26 is not one file
// on its own (it loads @rpath/libnode.147.dylib from @loader_path/../lib), its copy found no library beside it, dyld
// stopped it at every launch and launchd started it again every 5 s: « weevilsd does not answer ».
// Run here on Linux with stand-ins: a node that, like dyld, looks for its library next to its real file, and BSD stat.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const SCRIPT = path.join(import.meta.dirname, 'weevilsd')
let root = ''
afterEach(() => root && fs.rmSync(root, { recursive: true, force: true }))

/** A Mac-like home: node installed the Homebrew way (a symlink in bin to the real file in its Cellar folder). */
function mac(node: string, opts: { lib?: boolean } = {}) {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-weevilsd-'))
  const home = path.join(root, 'home')
  const cellar = path.join(root, 'brew', 'Cellar', 'node', '26.13.1')
  const bin = path.join(root, 'brew', 'bin')
  const fake = path.join(root, 'fake')
  const repo = path.join(root, 'weevils')
  for (const d of [home, path.join(cellar, 'bin'), bin, fake, repo, path.join(home, '.config', 'weevils')]) fs.mkdirSync(d, { recursive: true })
  if (opts.lib !== false) {
    fs.mkdirSync(path.join(cellar, 'lib'))
    fs.writeFileSync(path.join(cellar, 'lib', 'libnode.147.dylib'), '')
  }
  fs.writeFileSync(path.join(cellar, 'bin', 'node'), node, { mode: 0o755 })
  fs.symlinkSync('../Cellar/node/26.13.1/bin/node', path.join(bin, 'node'))
  // macOS's stat: -L -f '%z %m' (size and change time).
  fs.writeFileSync(path.join(fake, 'stat'), '#!/bin/bash\nif [ "$1" = -L ] && [ "$2" = -f ]; then exec /usr/bin/stat -L -c "%s %Y" "$4"; fi\nexec /usr/bin/stat "$@"\n', { mode: 0o755 })
  fs.writeFileSync(
    path.join(home, '.config', 'weevils', 'service.conf'),
    `WEEVILS_DIR=${repo}\nWEEVILS_NODE=${path.join(bin, 'node')}\nWEEVILS_PATH=${fake}:/usr/bin:/bin\n`,
  )
  const run = () => {
    const r = spawnSync('bash', [SCRIPT], { env: { HOME: home, PATH: '/usr/bin:/bin' }, encoding: 'utf8' })
    return { ok: r.status === 0, err: r.stderr }
  }
  const started = () => (fs.existsSync(path.join(home, 'started')) ? fs.readFileSync(path.join(home, 'started'), 'utf8').trim() : '')
  return { home, cellar, run, started, data: path.join(home, '.local', 'share', 'weevils') }
}

/** dyld's rule for @loader_path/../lib: the library is looked for next to the real file that runs. */
const NEEDS_LIB = `#!/bin/bash
real=$(readlink -f "$0")
[ -e "\${real%/*}/../lib/libnode.147.dylib" ] || { echo "dyld[4321]: Library not loaded: @rpath/libnode.147.dylib" >&2; exit 134; }
case "$1" in -e) exit 0 ;; server/index.ts) basename "$0" >"$HOME/started" ;; esac
`

describe('weevilsd on a Mac', () => {
  it('a node that loads its library from beside it (Homebrew’s since node 26): the copy finds it and starts', () => {
    const m = mac(NEEDS_LIB)
    expect(m.run()).toEqual({ ok: true, err: '' })
    expect(m.started()).toBe('weevils')
    expect(fs.readlinkSync(path.join(m.data, 'lib'))).toBe(fs.realpathSync(path.join(m.cellar, 'lib')))
    // Started again (launchd at the next login): the same, the link left as it is.
    fs.rmSync(path.join(m.home, 'started'))
    expect(m.run().ok).toBe(true)
    expect(m.started()).toBe('weevils')
  })

  it('a link left by hand to another place (the fix made on that Mac) is put back on the node’s own lib folder', () => {
    const m = mac(NEEDS_LIB)
    fs.mkdirSync(m.data, { recursive: true })
    fs.symlinkSync('/nonexistent/opt/node/lib', path.join(m.data, 'lib'))
    expect(m.run().ok).toBe(true)
    expect(m.started()).toBe('weevils')
  })

  it('a copy that cannot start whatever it finds (a version manager’s shim, read by its own name): node itself runs', () => {
    const shim = `#!/bin/bash
[ "$(basename "$0")" = node ] || { echo "mise ERROR $(basename "$0") is not a shim" >&2; exit 1; }
case "$1" in -e) exit 0 ;; server/index.ts) basename "$0" >"$HOME/started" ;; esac
`
    const m = mac(shim, { lib: false })
    const r = m.run()
    expect(r.ok).toBe(true)
    expect(m.started()).toBe('node')
    expect(r.err).toContain('weevilsd: the copy of node named weevils does not start here (mise ERROR weevils is not a shim); node itself runs instead')
  })

  it('a node on its own (nodejs.org’s): its copy runs, as before', () => {
    const m = mac(`#!/bin/bash\ncase "$1" in -e) exit 0 ;; server/index.ts) basename "$0" >"$HOME/started" ;; esac\n`, { lib: false })
    expect(m.run().ok).toBe(true)
    expect(m.started()).toBe('weevils')
    expect(fs.existsSync(path.join(m.data, 'lib'))).toBe(false)
  })

  it.skipIf(!fs.existsSync('/usr/bin/cc'))('with Apple’s compiler: node runs under weevils’ launcher, built once, never a copy of node', () => {
    const m = mac(`#!/bin/bash\ncase "$1" in -e) exit 0 ;; server/index.ts) echo "$(basename "$0") $PPID $WEEVILS_LAUNCHER_PID" >"$HOME/started" ;; esac\n`)
    const root = path.dirname(m.home)
    const fake = path.join(root, 'fake')
    // A Mac: uname says so, Apple's tools are there (xcode-select -p), codesign signs (here: does nothing).
    fs.writeFileSync(path.join(fake, 'uname'), '#!/bin/sh\necho Darwin\n', { mode: 0o755 })
    fs.writeFileSync(path.join(fake, 'xcode-select'), '#!/bin/sh\necho /Library/Developer/CommandLineTools\n', { mode: 0o755 })
    fs.writeFileSync(path.join(fake, 'codesign'), '#!/bin/sh\necho "$@" >>"$HOME/codesign.log"\n', { mode: 0o755 })
    fs.mkdirSync(path.join(root, 'weevils', 'server'))
    fs.copyFileSync(path.join(import.meta.dirname, 'weevils-launcher.c'), path.join(root, 'weevils', 'server', 'weevils-launcher.c'))
    expect(m.run()).toEqual({ ok: true, err: '' })
    const launcher = path.join(m.data, 'launcher', 'weevils')
    const [name, ppid, given] = m.started().split(' ')
    expect(name).toBe('node') // node itself, as the launcher's child
    expect(ppid).toBe(given) // its parent is the launcher, which said so
    expect(fs.existsSync(path.join(m.data, 'bin', 'weevils'))).toBe(false) // no copy of node any more
    expect(fs.readFileSync(path.join(m.home, 'codesign.log'), 'utf8')).toContain('-i com.github.sc4rville.weevils')
    // Started again (a node upgrade, a login): the same launcher, not built again (macOS keeps its answers).
    const built = fs.statSync(launcher).mtimeMs
    fs.rmSync(path.join(m.home, 'started'))
    expect(m.run().ok).toBe(true)
    expect(fs.statSync(launcher).mtimeMs).toBe(built)
    expect(m.started().split(' ')[0]).toBe('node')
  })
})

