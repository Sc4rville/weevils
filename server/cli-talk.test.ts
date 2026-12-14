// `weevils talk` (server/weevils-cli): what the command posts for news and for a test talk, against a small fake of
// the route (server/talks.ts talksRoutes, POST /api/talks/post).
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { TEST_LOCAL_TOKEN } from '../test/local-token.ts'

let port = 0
const seen: { url: string; body: any }[] = []
const server = http.createServer((req, res) => {
  let data = ''
  req.on('data', (chunk) => (data += chunk)).on('end', () => {
    const body = data ? JSON.parse(data) : {}
    seen.push({ url: req.url ?? '', body })
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ talk: { id: 't1ab12', headline: body.headline } }))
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
const cli = (args: string[]) => new Promise<string>((resolve, reject) => execFile('bash', [path.join(import.meta.dirname, 'weevils-cli'), ...args], { env: { PATH: process.env.PATH, HOME: process.env.HOME, WEEVILS_LANG: 'en', WEEVILS_PORT: String(port) } }, (err, stdout, stderr) => (err ? reject(new Error(String(stderr) || err.message)) : resolve(String(stdout)))))

it('brings news with its facts, and a test talk says so', async () => {
  const out = await cli(['talk', 'The tests pass again', '--kind', 'news', '--project', 'shop-app', '--dek', 'The cart fix is in.', '--fact', '412 passed, 0 failed', '--fact', 'after commit 3a9b5f2'])
  expect(out).toContain('The tests pass again (t1ab12)')
  expect(out).toMatch(/answers it right in the card/)
  expect(seen.at(-1)!.url).toMatch(/^\/api\/talks\/post/)
  expect(seen.at(-1)!.body).toMatchObject({ headline: 'The tests pass again', kind: 'news', project: 'shop-app', dek: 'The cart fix is in.', facts: ['412 passed, 0 failed', 'after commit 3a9b5f2'] })
  expect(seen.at(-1)!.body.test).toBeUndefined()
  await cli(['talk', '--test', 'Try writing in this card', '--kind', 'fork', '--option', 'A', '--option', 'B'])
  expect(seen.at(-1)!.body).toMatchObject({ headline: 'Try writing in this card', kind: 'fork', test: true, options: ['A', 'B'] })
  await expect(cli(['talk', '--kind', 'news'])).rejects.toThrow(/weevils talk "headline" \[--kind news\|fork/)
}, 60_000)
