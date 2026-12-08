// The `weevils` command on a busy machine: weevilsd may take many seconds to answer anything (seen: /api/snapshot in
// 6 to 13 s under a load of 10 to 17 on 4 cores). The command waits for it, says plainly when it really gives up
// (never a Python traceback, never silence), and a full session id needs no snapshot at all.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { TEST_LOCAL_TOKEN } from '../test/local-token.ts'

const FULL = '8a54ee22-85a5-4713-8ee7-2b06c7e12549'
let delay = 0
let port = 0
const hits: string[] = []
const sent: { url: string; body: any }[] = []
const server = http.createServer((req, res) => {
  hits.push(`${req.method} ${req.url}`)
  let data = ''
  req.on('data', (c) => (data += c)).on('end', () => {
    // Every route is slow: on a loaded machine the whole server is (the event loop waits its turn).
    setTimeout(() => {
      if (res.destroyed) return
      if (req.method === 'GET' && req.url === '/api/snapshot') {
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
          projects: [{ id: 'weevils', name: 'weevils', where: {} }],
          sessions: [{ id: FULL, projectId: 'weevils', tool: 'claude', machineId: 'vps', status: 'working', title: 'A busy session' }],
        }))
        return
      }
      if (req.method === 'POST' && /^\/api\/sessions\/[^/]+\/send$/.test(req.url ?? '')) {
        sent.push({ url: req.url!, body: JSON.parse(data) })
        res.writeHead(200, { 'content-type': 'application/json' }).end('{}')
        return
      }
      res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"no route"}')
    }, delay)
  })
})
beforeAll(async () => {
  const dir = path.join(process.env.HOME!, '.local', 'share', 'weevils')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'local-token'), `X-Weevils-Local: ${TEST_LOCAL_TOKEN}\n`, { mode: 0o600 })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  port = (server.address() as { port: number }).port
})
afterAll(() => server.close())

const cli = (args: string[], env: Record<string, string> = {}) =>
  new Promise<{ code: number; stdout: string; stderr: string }>((resolve) =>
    execFile('bash', [path.join(import.meta.dirname, 'weevils-cli'), ...args], { env: { PATH: process.env.PATH, HOME: process.env.HOME, WEEVILS_LANG: 'en', WEEVILS_PORT: String(port), ...env } }, (e, stdout, stderr) =>
      resolve({ code: e ? ((e as { code?: number }).code ?? 1) : 0, stdout, stderr })))

it('waits for a weevilsd that takes 10 s to answer: sessions are listed, a short id resolves and the message goes', async () => {
  delay = 10_000
  sent.length = 0
  const [list, send] = await Promise.all([cli(['sessions']), cli(['send', FULL.slice(0, 8), 'Evidence for you'])])
  expect(list.code).toBe(0)
  expect(list.stdout).toContain('8a54ee22')
  expect(list.stdout).toContain('A busy session')
  expect(send.code).toBe(0)
  expect(send.stderr).not.toMatch(/Traceback|JSONDecodeError/)
  expect(sent.map((s) => s.url)).toEqual([`/api/sessions/${FULL}/send`])
  expect(sent[0].body.text).toBe('Evidence for you')
}, 40_000)

it('a full session id is sent as it is: no snapshot read at all', async () => {
  delay = 0
  hits.length = 0
  sent.length = 0
  const r = await cli(['send', FULL, 'Straight to it'])
  expect(r.code).toBe(0)
  expect(hits).toEqual([`POST /api/sessions/${FULL}/send`])
})

it('says plainly that weevilsd is slow when it really gives up: never a traceback, never silence', async () => {
  delay = 4_000
  sent.length = 0
  const env = { WEEVILS_CLI_WAIT: '1' }
  const [list, send, read] = await Promise.all([cli(['sessions'], env), cli(['send', FULL.slice(0, 8), 'Lost?'], env), cli(['read', FULL], env)])
  for (const r of [list, send, read]) {
    expect(r.code).toBe(1)
    expect(r.stderr).toContain('weevilsd is slow to answer')
    expect(r.stderr).not.toMatch(/Traceback|JSONDecodeError/)
  }
  expect(sent).toEqual([])
}, 20_000)

it('says weevilsd does not answer when nothing listens on its port', async () => {
  const r = await cli(['sessions'], { WEEVILS_PORT: '1' })
  expect(r.code).toBe(1)
  expect(r.stderr).toContain('weevilsd does not answer')
})
