// `weevils landed <commit> [--server-commit <sha>]`: is this commit really there? (server/landed.ts). Run in the
// repository it belongs to. Exit 0 only when it is on a branch that ships and, for weevils' own code, served by this
// install; otherwise one sentence says what is missing, exit 1. Say « landed » or « live » only after it passes.
import { landedSentence, landedState, isThere, thisInstall } from './landed.ts'

const args = process.argv.slice(2)
let commit = ''
let serverCommit = ''
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--server-commit') serverCommit = args[++i] ?? ''
  else if (!commit) commit = args[i]
}
const usage = 'usage: weevils landed <commit>' // i18n-ignore : read by agents through the CLI
if (!commit) { console.error(usage); process.exit(2) }
const cwd = process.cwd()
const ref = (await import('node:child_process')).execFileSync
let sha = commit
try { sha = ref('git', ['-C', cwd, 'rev-parse', '-q', '--verify', `${commit}^{commit}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { /* not a commit here */ }
// The running weevilsd's own commit comes from its /api/health (the CLI passes it); without it, the server part is not judged.
const install = { ...thisInstall(), serverCommit: serverCommit || sha }
const l = await landedState(cwd, sha, { install })
console.log(landedSentence(sha, l))
process.exit(isThere(l) ? 0 : 1)
