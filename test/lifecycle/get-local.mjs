#!/usr/bin/env node
// A local copy of the setup service (get/server.mjs) for lifecycle tests: it serves the code of a checkout through the
// public line (`curl -fsSL <base> | sh`), and the updates of the installs it made, so an install can be updated to a
// newer version for real. Run in a helper container next to blank test machines (test/lifecycle/linux-public-line.sh).
//
//   node test/lifecycle/get-local.mjs serve <work> <checkout> <host> <port> <base>   build, then serve until killed
//   node test/lifecycle/get-local.mjs publish <work> <checkout>                       a newer version (empty commit), served at once
//
// It serves the same snapshot on both channels' paths (/version for main, /next/version for edge): an install set to
// WEEVILS_CHANNEL=edge and WEEVILS_UPDATE_URL=<base> takes each version published here.
// Like test/macos/get-service.mjs (the Mac harness), the code is a snapshot of the checkout's HEAD (get/make-bundle.sh)
// signed with a throwaway key made here, pinned in the script served in place of the release key. One difference:
// the checkout gets one more commit that puts that throwaway key in get/release-key.pub, so the installed code checks
// its later updates against it, as a real install checks them against the release key (server/weevils-update). The
// checkout is a scratch clone: commits land there, never in the repository the test runs from.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const [cmd, workArg, srcArg, host, port, base] = process.argv.slice(2)
if (!['serve', 'publish'].includes(cmd) || !workArg || !srcArg) {
  console.error('usage: get-local.mjs serve <work> <checkout> <host> <port> <base> | publish <work> <checkout>')
  process.exit(2)
}
const work = path.resolve(workArg)
const src = path.resolve(srcArg)
fs.mkdirSync(work, { recursive: true })
const key = path.join(work, 'release')
const bundle = path.join(work, 'weevils.bundle')
const nextDir = path.join(work, 'next')
// Commits in the scratch clone: a neutral identity, none of the machine's git settings. The clone may belong to another
// uid than the one this runs as (copied into a container): git is told it is safe.
const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'safe.directory', GIT_CONFIG_VALUE_0: '*', GIT_AUTHOR_NAME: 'weevils-test', GIT_AUTHOR_EMAIL: 'weevils-test@users.noreply.github.com', GIT_COMMITTER_NAME: 'weevils-test', GIT_COMMITTER_EMAIL: 'weevils-test@users.noreply.github.com' }
const git = (...a) => execFileSync('git', ['-C', src, ...a], { env: gitEnv, encoding: 'utf8' }).trim()

if (!fs.existsSync(key)) execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'weevils-test', '-f', key])
const pub = fs.readFileSync(`${key}.pub`, 'utf8').trim().split(/\s+/).slice(0, 2).join(' ')

/** The checkout's get/release-key.pub becomes the throwaway key (one commit), once. */
function pinKey() {
  const f = path.join(src, 'get', 'release-key.pub')
  if (fs.existsSync(f) && fs.readFileSync(f, 'utf8').trim() === pub) return
  fs.writeFileSync(f, pub + '\n')
  git('add', 'get/release-key.pub')
  git('commit', '-q', '-m', 'test: a throwaway release key, so this test service can sign updates')
}

/** HEAD of the checkout as the snapshot served (bundle, signature, checksum, and its revision for /version). */
function build() {
  // make-bundle refuses files that hold the builder's home folder: a home that appears nowhere, inside a container.
  execFileSync('bash', [path.join(src, 'get/make-bundle.sh'), 'HEAD', bundle, src], {
    env: { ...gitEnv, HOME: '/nonexistent-wvlc-home', WEEVILS_RELEASE_KEY: key, WEEVILS_RELEASE_SIGNER: '' },
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  // The revision last: an update that reads it finds the bundle it names already there.
  const rev = git('rev-parse', 'HEAD')
  fs.writeFileSync(`${bundle}.rev.tmp`, rev + '\n')
  fs.renameSync(`${bundle}.rev.tmp`, `${bundle}.rev`)
  // The same snapshot for the edge channel (installs that follow next read /next/version and /next/weevils.bundle).
  fs.mkdirSync(nextDir, { recursive: true })
  for (const ext of ['', '.sig', '.sha256', '.rev']) fs.copyFileSync(`${bundle}${ext}`, path.join(nextDir, `weevils.bundle${ext}.tmp`))
  for (const ext of ['.sig', '.sha256', '', '.rev']) fs.renameSync(path.join(nextDir, `weevils.bundle${ext}.tmp`), path.join(nextDir, `weevils.bundle${ext}`))
  return rev
}

if (cmd === 'publish') {
  git('commit', '-q', '--allow-empty', '-m', 'test: a newer version')
  console.log(build())
  process.exit(0)
}

pinKey()
const rev = build()
// The service reads the installer's step titles from the code it hands out, like in production.
const out = path.join(work, 'src')
fs.rmSync(out, { recursive: true, force: true })
execFileSync('git', ['clone', '-q', '-b', 'main', bundle, out], { env: gitEnv })
const here = path.dirname(fileURLToPath(import.meta.url))
const { config, createServer } = await import(path.join(here, '..', '..', 'get', 'server.mjs'))
const cfg = config({ GET_BASE: base, GET_LINE_BASE: base, GET_BUNDLE: bundle, GET_INSTALLER: path.join(out, 'install.sh'), GET_TRUST_PROXY: '0', GET_RELEASE_KEY: `${key}.pub`, GET_DATA: path.join(work, 'data'), GET_NEXT_DIR: nextDir, GET_HANDOFF: '', GET_STATS_LOCAL: '0' })
const { server } = createServer(cfg)
await new Promise((r) => server.listen(Number(port), host, r))
console.log(`${base} ${rev}`)
