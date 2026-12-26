// Explicit opt-in only. No live agent commands. Remote creation uses the paired
// machine. Only SSH with a pinned host key carries stdin (weevils run logs output).
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { parseEnv } from 'node:util'
import { subscriptions } from './accounts.mjs'

const file = name => readFileSync(new URL(name, import.meta.url), 'utf8')
const quote = value => "'" + value.replaceAll("'", "'\\''") + "'"
const config = homedir() + '/.config/weevils-journey/runner'
const settings = existsSync(config) ? parseEnv(readFileSync(config, 'utf8')) : {}
const { JOURNEY_MACHINE: machine, JOURNEY_SSH: host } = { ...settings, ...process.env }
const args = process.argv.slice(2)
const targets = args.filter(a => a !== '--post')
if (!targets.length) targets.push('release', 'next')
if (targets.some(t => !['release','next'].includes(t)) || !!machine !== !!host ||
    (host && !/^[a-zA-Z0-9][a-zA-Z0-9_.@-]*$/.test(host))) {
  console.error('Use release and/or next. Set both JOURNEY_MACHINE and JOURNEY_SSH for remote Docker.')
  process.exit(2)
}

function run(cmd, input, seconds = 90) {
  return spawnSync(cmd[0], cmd.slice(1), {
    input, encoding: 'utf8', timeout: seconds * 1000, stdio: ['pipe', 'pipe', 'pipe'],
  })
}
function docker(args, input, seconds) {
  const cmd = ['docker', ...args].map(quote).join(' ')
  const script = 'if docker info >/dev/null 2>&1; then exec ' + cmd + '; else exec sudo -n ' + cmd + '; fi'
  return run(host ? ['ssh', '-oBatchMode=yes', '-oStrictHostKeyChecking=yes', '-oConnectTimeout=10', host, script]
    : ['bash', '-c', script], input, seconds)
}
function test(channel) {
  const name = 'journey-' + randomBytes(8).toString('hex')
  const user = ['-u', 'ubuntu', '-w', '/home/ubuntu']
  const shell = 'export USER=ubuntu PATH=$HOME/.local/bin:$HOME/.local/share/weevils/sys/bin:$PATH; '
  const exec = (command, input, seconds) => docker(['exec', '-i', ...user, name, 'bash', '-c', shell + command], input, seconds)
  let step = 1, reason = 'Docker did not start', revision = '', passed = false
  let created
  const requireOK = result => {
    if (result.status !== 0) throw Error()
    return result.stdout.trim()
  }
  try {
    const start = ['bash', '-c', file('create.sh'), '--', name]
    created = requireOK(run(machine ? ['weevils', 'run', '--on', machine, '--wait', '100', '--',
      start.map(quote).join(' ')] : start, undefined, 120))
    if (!/^[0-9a-f]{64}$/.test(created) || requireOK(docker(['inspect', '-f', '{{.Id}}', name])) !== created) throw Error()
    reason = 'Ubuntu setup failed'
    requireOK(docker(['exec', '-i', name, 'bash', '-s'], file('base.sh'), 180))
    reason = 'public install failed'
    const installed = requireOK(exec('bash -s -- ' + channel, file('install.sh'), 900))
    reason = 'revision check failed'
    revision = /^weevils ([a-f0-9]{7,40})$/.exec(installed)?.[1] || ''
    const branch = channel === 'release' ? 'main' : 'next'
    const head = requireOK(run(['git', 'ls-remote', 'https://github.com/Sc4rville/weevils.git', 'refs/heads/' + branch])).split(/\s/)[0]
    if (!revision || !/^[0-9a-f]{40}$/.test(head)) throw Error()
    if (!head.startsWith(revision)) { reason = 'published version differs from GitHub'; throw Error() }

    step = 2
    reason = 'Codex installation failed'
    requireOK(exec('command -v codex || npm i --prefix "$HOME/.local" -g --no-audit --no-fund @openai/codex', undefined, 150))
    reason = 'subscription missing or expiring'
    const credentials = JSON.stringify(subscriptions())
    reason = 'credential transfer failed'
    requireOK(exec('node -e ' + quote(file('seed.mjs')), credentials))
    reason = 'phone check interrupted'
    const phone = exec('node --input-type=module -', file('phone.mjs'), 900)
    const last = phone.stdout?.trim().split('\n').at(-1)
    const failure = /^FAIL ([1-4]) ([A-Za-z0-9 ,]{1,100})$/.exec(last)
    if (failure) { step = Number(failure[1]); reason = failure[2] }
    passed = phone.status === 0 && last === '4 Codex result in For you'
  } catch {
    // All subprocess output is private. Report only fixed checkpoints.
  } finally {
    // Only delete the container ID returned by this invocation. Its own timer
    // remains the backstop if creation timed out or the host went offline.
    const removed = /^[0-9a-f]{64}$/.test(created) ? docker(['rm', '-f', created]) : null
    if (removed && removed.status !== 0 && !removed.stderr?.includes('No such container')) {
      if (passed) { step = 4; reason = 'cleanup unconfirmed' }
      else reason += ', cleanup unconfirmed'
      passed = false
    }
  }
  if (!passed) process.exitCode = 1
  const summary = passed ? '✓ Claude replied, Codex result in For you' : '✗ step ' + step + ' · ' + reason
  console.log(channel, revision, summary)
  return summary
}
const results = targets.map(test)
const report = new Set(results).size === 1
  ? targets.join(' and ') + ' ' + results[0]
  : targets.map((t, i) => t + ' ' + results[i]).join(' / ')
if (args.includes('--post') && run(['weevils', 'post', 'First journey · ' + report]).status !== 0) {
  console.error('Journey report delivery failed')
  process.exitCode = 1
}
