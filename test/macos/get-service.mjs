#!/usr/bin/env node
// The public install line, served from this checkout: a local copy of the setup service (get/server.mjs) that hands
// out the code of HEAD, so `curl -fsSL <this service> | sh` runs the very script a new user pastes
// (`curl -fsSL https://tryweevils.scarville.tech | sh`), on code that is not released yet (the next branch).
//
//   node test/macos/get-service.mjs <work dir>       prints the base address on its first line, then serves until killed
//
// HEAD is bundled by get/make-bundle.sh (one commit, uncommitted changes are NOT in it) and signed with a throwaway
// key made here, which this service pins in the script in place of the release key (that one never leaves its
// machine). Everything else is the production path: the script checks the bundle against the pinned key, unpacks it
// into ~/weevils and runs its installer.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { config, createServer } from '../../get/server.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const work = path.resolve(process.argv[2] || fs.mkdtempSync('/tmp/wv-get-'))
fs.mkdirSync(work, { recursive: true })

const key = path.join(work, 'release')
if (!fs.existsSync(key)) execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'weevils-ci', '-f', key])
const bundle = path.join(work, 'weevils.bundle')
// The runner's own git settings (fsmonitor and the like) stay out of it. Its cleanup can trip on a folder macOS is still
// writing into: once the signed bundle is there, that is not a failure of the bundle.
try {
  execFileSync('bash', [path.join(root, 'get/make-bundle.sh'), 'HEAD', bundle, root], { env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', WEEVILS_RELEASE_KEY: key, WEEVILS_RELEASE_SIGNER: '' }, stdio: ['ignore', 'ignore', 'inherit'] })
} catch (e) {
  // Signed but stopped before its last moves (an older macOS without sha256sum): the same bundle, moved here.
  if (!fs.existsSync(bundle) && fs.existsSync(`${bundle}.tmp`) && fs.existsSync(`${bundle}.tmp.sig`)) {
    fs.renameSync(`${bundle}.tmp.sig`, `${bundle}.sig`)
    fs.renameSync(`${bundle}.tmp`, bundle)
  }
  if (!fs.existsSync(bundle) || !fs.existsSync(`${bundle}.sig`)) throw e
}
if (!fs.existsSync(`${bundle}.sig`)) execFileSync('ssh-keygen', ['-q', '-Y', 'sign', '-n', 'weevils-release', '-f', key, bundle])
fs.writeFileSync(`${bundle}.sha256`, `${createHash('sha256').update(fs.readFileSync(bundle)).digest('hex')}  weevils.bundle\n`)
// The service reads the installer's step titles from the code it hands out, like in production.
const src = path.join(work, 'src')
fs.rmSync(src, { recursive: true, force: true })
execFileSync('git', ['clone', '-q', '-b', 'main', bundle, src])

const port = await new Promise((r) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const p = s.address().port
    s.close(() => r(p))
  })
})
const base = `http://127.0.0.1:${port}`
const { server } = createServer(config({ GET_BASE: base, GET_LINE_BASE: base, GET_BUNDLE: bundle, GET_INSTALLER: path.join(src, 'install.sh'), GET_TRUST_PROXY: '0', GET_RELEASE_KEY: `${key}.pub`, GET_DATA: path.join(work, 'data'), GET_HANDOFF: '' }))
await new Promise((r) => server.listen(port, '127.0.0.1', r))
console.log(base)
