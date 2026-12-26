// Run inside the throwaway machine only. Never print HTTP bodies, headers, links,
// prompts, provider output or exceptions. Emit just the checkpoints we observed.
import fs from 'node:fs'
import { homedir } from 'node:os'
import { randomInt, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

const home = homedir()
const origin = 'http://127.0.0.1:4179'
const device = { os: 'ios', mobile: true, standalone: true }
let cookie = ''
let step = 1
let state = 'app login'
const mark = (n, description) => {
  step = n
  state = description
  console.log(n + ' ' + state)
}
async function api(path, body) {
  const headers = { origin, cookie, 'X-Weevils-Locale': 'en', 'content-type': 'application/json' }
  if (path === '/main') headers['Idempotency-Key'] = randomUUID()
  const res = await fetch(origin + '/api' + path, {
    method: body ? 'POST' : 'GET', headers, body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000), redirect: 'error',
  })
  if (!res.ok) {
    state += ' HTTP ' + res.status
    throw Error()
  }
  if (path === '/login') cookie = res.headers.get('set-cookie').split(';')[0]
  const data = await res.json()
  if (data.status === 'failed' || data.status === 'uncertain') {
    state += ' delivery failed'
    throw Error()
  }
  return data
}
const snapshot = () => api('/snapshot')
const feed = async () => (await api('/foryou?lang=en')).items
async function until(seconds, test) {
  const end = Date.now() + seconds * 1000
  do {
    const value = await test()
    if (value) return value
    await sleep(2000)
  } while (Date.now() < end)
  state += ' after ' + seconds + 's'
  throw Error()
}
async function connect(tool, modern) {
  mark(2, 'connecting ' + tool)
  if (modern) {
    await api('/connections', { id: tool, action: 'connect' })
    await until(120, async () => {
      const row = (await api('/connections')).find(r => r.id === tool)
      if (row.status === 'broken' || ['device','oauth'].includes(row.step?.kind)) {
        state += row.reason === 'install' ? ' install failed' : ' sign-in required'
        throw Error()
      }
      return row.status === 'connected'
    })
  } else {
    await api('/setup/do', { action: tool, device })
  }
  await until(120, async () => (await snapshot()).setup?.[tool])
  mark(2, tool + ' connected')
}

async function journey() {
  const disposable = home === '/home/ubuntu' && fs.existsSync('/.dockerenv')
  const mac = process.platform === 'darwin' && process.env.RUNNER_ENVIRONMENT === 'github-hosted' &&
    process.env.GITHUB_EVENT_NAME === 'workflow_dispatch' && process.env.GITHUB_REF === 'refs/heads/next'
  if (!disposable && !mac) throw Error()
  // Sign in with the link the installer printed. No local authentication shortcut.
  const link = fs.readFileSync(home + '/.journey-install', 'utf8').match(/#k=([\w-]+)/)
  await api('/login', { secret: link[1] })
  if (!cookie || !(await api('/me')).device) throw Error()
  mark(1, 'device signed in')
  const modern = (await snapshot()).setup?.connections === true
  if (!modern) await api('/setup/welcome', { device })
  // Earlier onboarding makes the last connection preferred. Connections keeps the first.
  for (const tool of modern ? ['claude', 'codex'] : ['codex', 'claude']) await connect(tool, modern)
  if (modern) await api('/setup/welcome', { device, fromConnections: true })
  if ((await snapshot()).bossEngine !== 'claude') await api('/boss/engine', { engine: 'claude' })

  const number = randomInt(100000, 900000)
  const expected = String(number + 17)
  mark(3, 'sending to weevboss')
  await api('/main', { text: 'What is ' + number + ' plus 17? Answer directly with the digits only, without using any tools.' })
  mark(3, 'waiting for Claude reply')
  await until(150, async () => {
    const { main, mainQuestion } = await snapshot()
    const user = main.findIndex(m => m.role === 'user' && m.text.includes(String(number)))
    if (mainQuestion) { state = 'weevboss needs input'; throw Error() }
    if (user < 0) return false
    return main.slice(user + 1).some(m => m.role === 'assistant' && m.engine === 'claude' &&
      m.text.replace(/[, ]/g, '').match(/\d+/g)?.join(' ') === expected)
  })
  mark(3, 'Claude answered correctly')

  // Only the worker gets the input, by reading a local file in an otherwise empty project.
  // Neither the request nor any automatic acknowledgement contains the expected result.
  const name = 'orchard'
  const dir = home + '/projects/' + name
  const batch = 'Plum-b' + randomUUID().slice(0, 7)
  const order = String(randomInt(10000000, 100000000))
  const label = batch + ' (order ' + order + ') has a defaced label.'
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(dir + '/label.txt', label + '\n')
  const old = new Set((await snapshot()).sessions.map(s => s.id))
  const previous = new Set((await feed()).map(i => i.id))
  mark(4, 'requesting dispatch')
  await api('/main', { text: 'Start a new Codex session with weevils new in the existing local project ~/projects/orchard. Delegate this task to Codex without reading or solving it yourself. Read label.txt, copy its contents exactly to result.txt in that folder, then include the entire line verbatim as plain text in your final answer so I see it in For you. No GitHub, no commits, no external services.' })
  mark(4, 'waiting for Codex session')
  const worker = await until(180, async () => {
    const { sessions } = await snapshot()
    for (const s of sessions.filter(s => !old.has(s.id) && s.tool === 'codex')) {
      const { messages } = await api('/sessions/' + encodeURIComponent(s.id))
      if (messages.some(m => ['orchestrator', 'user'].includes(m.role) && m.text.includes('label.txt'))) return s.id
    }
  })
  mark(4, 'waiting for Codex result')
  await until(180, async () => {
    const { messages } = await api('/sessions/' + encodeURIComponent(worker))
    return messages.some(m => m.role === 'assistant' && m.text.includes(label)) &&
      fs.existsSync(dir + '/result.txt') && fs.readFileSync(dir + '/result.txt', 'utf8').trim() === label
  })
  mark(4, 'Codex finished, waiting for For you')
  await until(90, async () => {
    const result = (await feed()).find(i => !previous.has(i.id) && i.sessionId === worker &&
      !i.quiet && !i.outcome && i.tone === 'result' && i.kind === 'session')
    if (!result) return false
    // A generated summary may independently recover a field while the actual
    // expanded result has lost it. Never stitch a pass together across fields.
    const text = result.body || result.text
    const missing = []
    if (!text.includes(batch)) missing.push('batch')
    if (!text.includes(order)) missing.push('order')
    if (!text.includes('defaced')) missing.push('condition')
    if (missing.length) state = 'For you detail lost ' + missing.join(', ')
    return !missing.length
  })
  mark(4, 'Codex result in For you')
}
journey().catch(() => { console.log('FAIL ' + step + ' ' + state); process.exitCode = 1 })
