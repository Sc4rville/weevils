// Another assistant with an agent key posts through the same abstraction as a chat app (server/thread-posts.ts):
// POST /agent/v1/posts publishes one message in a thread that exists, as the key's participant, and wakes nobody.
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { agentHttp } from './agent-api.ts'
import { AgentKeyStore } from './agent-keys.ts'
import { BOSS_TARGET, Participants, ThreadPosts, postAs, type PostDeps } from './thread-posts.ts'

const X = { id: '1a2b3c4d-0000-4000-8000-000000000001', title: 'Session X', projectId: 'demo', machineId: 'laptop' }
let dir: string
let server: http.Server
let base: string
let store: AgentKeyStore
let deps: PostDeps
const send = vi.fn(async () => ({ id: 'boss' }))

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-posts-'))
  send.mockClear()
  store = new AgentKeyStore({ file: path.join(dir, 'agent-keys.json'), declared: () => [] })
  deps = { participants: new Participants(path.join(dir, 'participants.json')), posts: new ThreadPosts(path.join(dir, 'thread-posts.json')), scope: () => ({ sessions: [X], boss: true }) }
  const api = agentHttp({
    store, enabled: () => true, log: () => {}, send, waitReply: async () => null,
    post: (key, to, text, request) => postAs(deps, { kind: 'key', id: key.id, name: key.name, color: key.color }, to, text, request),
  })
  server = http.createServer(async (req, res) => {
    if (await api.handle(req, res, new URL(req.url ?? '/', 'http://local'))) return
    res.writeHead(404).end()
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
})
afterEach(async () => {
  await new Promise((r) => server.close(r))
  fs.rmSync(dir, { recursive: true, force: true })
})

const post = (key: string | null, body: unknown) =>
  fetch(`${base}/agent/v1/posts`, { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) })

it('publishes in weevboss’s thread as the key’s author, once per request, and wakes nobody', async () => {
  const k = store.create('Helper')
  const r = await post(k.key, { to: 'weevboss', text: 'Build is green.', request: 'build-green' })
  expect(r.status).toBe(201)
  const j = await r.json() as { status: string; thread: string; message: string; replay: boolean }
  expect(j).toMatchObject({ status: 'published', thread: BOSS_TARGET, replay: false })
  const again = await (await post(k.key, { to: 'weevboss', text: 'Build is green.', request: 'build-green' })).json() as typeof j
  expect(again).toMatchObject({ message: j.message, replay: true })
  expect(deps.posts.messages(BOSS_TARGET)).toEqual([expect.objectContaining({ id: j.message, author: 'helper', post: true, text: 'Build is green.' })])
  expect(send).not.toHaveBeenCalled()
})

it('a session the person did not allow is refused; no key, nothing', async () => {
  const k = store.create('Helper')
  const r = await post(k.key, { to: X.id, text: 'hi', request: 'hi-x' })
  expect(r.status).toBe(403)
  expect(((await r.json()) as { code: string }).code).toBe('forbidden')
  expect((await post(null, { to: 'weevboss', text: 'hi', request: 'hi-boss' })).status).toBe(401)
  deps.participants.allow('key:helper', X.id, true, deps.participants.of({ kind: 'key', id: 'helper', name: 'Helper' }))
  expect((await post(k.key, { to: X.id, text: 'hi', request: 'hi-x' })).status).toBe(201)
  expect(deps.posts.messages(X.id)).toHaveLength(1)
  expect(send).not.toHaveBeenCalled()
})
