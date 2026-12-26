// Explicit opt-in only. No live agent commands. Remote creation uses the paired
// machine. Only SSH with a pinned host key carries stdin (weevils run logs output).
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, mkdirSync, writeFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { parseEnv } from 'node:util'
import { findings } from './browser/findings.mjs'
import { subscriptions } from './accounts.mjs'
import { dispatch, collectMac } from './mac.mjs'
import { area, save, complete, knownMark } from './evidence.mjs'
import { fileURLToPath } from 'node:url'

process.umask(0o077)
const stamp = new Date().toISOString().replace(/[-:.]/g,'')
const folder = area + '/runs/' + stamp
const browser = fileURLToPath(new URL('browser',import.meta.url))
const file = name => readFileSync(new URL(name, import.meta.url), 'utf8')
const quote = value => "'" + value.replaceAll("'", "'\\''") + "'"
const config = homedir() + '/.config/weevils-journey/runner'
const settings = existsSync(config) ? parseEnv(readFileSync(config, 'utf8')) : {}
const { JOURNEY_MACHINE: machine, JOURNEY_SSH: host } = { ...settings, ...process.env }
const args = process.argv.slice(2)
if (!existsSync(browser + '/node_modules/pixelmatch')) {
  if (run(['npm','ci','--prefix',browser,'--ignore-scripts','--no-fund','--no-audit'], undefined, 180).status !== 0) {
    console.error('Browser comparison dependencies unavailable')
    process.exit(2)
  }
}
const { render, approve } = await import('./browser/report.mjs')
if (args.length === 2 && ['--approve','--report'].includes(args[0])) {
  if (!/^\d{8}T\d{9}Z$/.test(args[1])) process.exit(2)
  if (args[0] === '--approve') approve(args[1])
  else render(args[1])
  process.exit(0)
}
const targets = args.filter(a => a !== '--post')
if (!targets.length) targets.push('release', 'next')
if (new Set(targets).size !== targets.length || targets.some(t => !['release','next'].includes(t)) || !!machine !== !!host ||
    (host && !/^[a-zA-Z0-9][a-zA-Z0-9_.@-]*$/.test(host))) {
  console.error('Use release and/or next. Set both JOURNEY_MACHINE and JOURNEY_SSH for remote Docker.')
  process.exit(2)
}

function run(cmd, input, seconds = 90) {
  return spawnSync(cmd[0], cmd.slice(1), {
    input, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8', timeout: seconds * 1000, stdio: ['pipe', 'pipe', 'pipe'],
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
  const dir = folder + '/' + channel
  mkdirSync(dir, {recursive:true})
  let created, auth, version = channel
  let marks = []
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
    const install = exec('bash -s -- ' + channel, file('install.sh'), 900)
    if (install.status !== 0 && exec("grep -q 'curl: (22).*429' .journey-install").status === 0)
      reason = 'public installer rate limited (HTTP 429)'
    const installed = requireOK(install)
    reason = 'revision check failed'
    revision = /^weevils ([a-f0-9]{7,40})$/.exec(installed)?.[1] || ''
    const branch = channel === 'release' ? 'main' : 'next'
    const head = requireOK(run(['git', 'ls-remote', 'https://github.com/Sc4rville/weevils.git', 'refs/heads/' + branch])).split(/\s/)[0]
    if (!revision || !/^[0-9a-f]{40}$/.test(head)) throw Error()
    if (!head.startsWith(revision)) { reason = 'published version differs from GitHub'; throw Error() }

    if (channel === 'release') {
      const tags = run(['git','ls-remote','--tags','https://github.com/Sc4rville/weevils.git']).stdout || ''
      version = tags.split('\n').find(line => line.startsWith(head) && /refs\/tags\/v[0-9.]+(\^\{\})?$/.test(line))
        ?.split('/').pop().split('^')[0] || version
    }
    reason = 'Playwright setup failed'
    const files = ['package.json','package-lock.json','install.sh','enable.sh','live.mjs','eyes.mjs','opus.mjs','rubric.mjs','references.mjs','critics.mjs','testers.mjs','probes.mjs','judge.mjs','working.mjs','trust.mjs','first-use.mjs','site.mjs','impressions.mjs','pack.mjs']
    const sources = Object.fromEntries(files.map(f => [f,file('browser/' + f)]))
    sources['phone.mjs'] = file('phone.mjs')
    const copy = 'const fs=require("node:fs");fs.mkdirSync("journey");for(const [f,s] of Object.entries(JSON.parse(fs.readFileSync(0))))fs.writeFileSync("journey/"+f,s)'
    requireOK(exec('node -e ' + quote(copy), JSON.stringify(sources)))
    requireOK(exec('bash journey/install.sh >.journey-tools 2>&1', undefined, 600))
    exec('cd journey && node site.mjs ' + channel + ' >/dev/null 2>&1', undefined, 120)
    step = 2
    reason = 'subscription missing or expiring'
    const credentials = subscriptions()
    auth = credentials.token ? 'setup' : 'access'
    reason = 'credential transfer failed'
    requireOK(exec('node -e ' + quote(file('seed.mjs')), JSON.stringify(credentials)))
    reason = 'phone check interrupted'
    const phone = exec('bash journey/enable.sh && cd journey && node phone.mjs 2>/dev/null', undefined, 1000)
    marks = (phone.stdout || '').trim().split('\n').filter(knownMark)
    const last = marks.at(-1)
    const failure = /^FAIL ([1-4]) (.+)$/.exec(last)
    if (last) step = Number(last.replace('FAIL ', '')[0])
    if (failure) reason = failure[2]
    const passedAPI = phone.status === 0 && last === '4 Codex result in For you'
    if (marks.includes('1 device signed in'))
      exec('cd journey && node impressions.mjs 2>/dev/null', undefined, 450)
    if (marks.includes('4 Codex finished, waiting for For you'))
      exec('cd journey && node testers.mjs 2>/dev/null', undefined, 480)
    // A critique never changes the journey's result. Even partial journeys
    // are worth reviewing if the browser got as far as the welcome screen.
    if (marks.includes('1 device signed in'))
      exec('cd journey && test -f evidence/checks.json && node critics.mjs 2>/dev/null', undefined, 900)
    if (marks.includes('1 device signed in')) {
      exec('cd journey && node probes.mjs 2>/dev/null', undefined, 540)
      exec('cd journey && node judge.mjs 2>/dev/null', undefined, 450)
      if (marks.includes('2 codex connected'))
        exec('cd journey && node working.mjs 2>/dev/null', undefined, 420)
    }
    if (passedAPI) reason = 'evidence unavailable'
    save(dir, requireOK(exec('cd journey && node pack.mjs', undefined, 120)))
    if (passedAPI) {
      reason = complete(dir)
      passed = !reason
    }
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
  writeFileSync(dir+'/run.json',JSON.stringify({revision,version,step,passed,reason,auth,marks}))
  if (!passed) process.exitCode = 1
  let summary = passed ? '✓ Claude replied, Codex result in For you' : '✗ step ' + step + ' · ' + reason
  const named=findings(dir)
  const checks=Object.values(named)
  if(named.trust.audit.accepted===false)summary+=' · ✗ AI consent'
  const red=checks.filter(c=>c.ok===false).length
  const unknown=checks.filter(c=>c.ok===null).length
  if (red) summary += ' · '+red+'/'+checks.length+' issues'
  if (unknown) summary += ' · '+unknown+' unverified'
  console.log(channel, revision, summary)
  return summary
}
const withMac = (process.env.JOURNEY_MAC ?? settings.JOURNEY_MAC) === '1' && targets.length === 2
const identity = homedir()+'/.config/weevils-journey/age.key'
const macRun = withMac ? dispatch(run,identity) : ''
const results = targets.map(test)
const mac = withMac ? collectMac(run,macRun,folder,identity) : ''
if (mac) console.log(mac)
let link = [], review = ''
try {
  const visual = render(stamp, args.includes('--post'))
  if (visual) review = ' · ' + visual + ' screenshots changed'
  console.log('Private report', stamp, args.includes('--post') ? area+'/report' : folder+'/report', review)
  if (args.includes('--post')) {
    const page = run(['weevils','page',area+'/report','First journey in pictures','--kind','report'])
    const url = page.stdout?.match(/\]\((https:\/\/[^ )\n]+)\)/)?.[1]
    if (page.status !== 0 || !url) throw Error()
    link = ['--link', url, '--link-label', 'View screenshots']
  }
  for (const id of readdirSync(area+'/runs')) {
    const path = area+'/runs/'+id
    if (/^\d{8}T\d{9}Z$/.test(id) && Date.now()-statSync(path).mtimeMs > 14*86400000)
      rmSync(path,{recursive:true})
  }
} catch {
  console.error('Report unavailable')
  results[0] += ' · report unavailable'
  process.exitCode = 1
}
const report = new Set(results).size === 1
  ? targets.join(' and ') + ' ' + results[0]
  : targets.map((t, i) => t + ' ' + results[i]).join(' / ')
if (args.includes('--post') && run(['weevils', 'post', 'First journey · ' + report + (mac ? ' / '+mac : '') + review, ...link]).status !== 0) {
  console.error('Journey report delivery failed')
  process.exitCode = 1
}
