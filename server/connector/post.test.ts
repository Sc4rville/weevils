// post_message and list_destinations end to end (docs/thread-posts.md): a fake Claude.ai signs in like the real one
// (registration, consent with the access code, PKCE, tokens), the person has named it « Nova », and it posts in two
// threads that already exist: weevboss's and one session. Each gets its own message signed Nova; a retry is the same
// bubble; a destination it cannot name exactly, or may not use, writes nothing; no thread is made, nobody is woken.
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
/* eslint-disable @typescript-eslint/no-explicit-any -- JSON from the fake chat app's point of view */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loginLimiter } from '../login-limit.ts'
import { BOSS_TARGET, Participants, ThreadPosts, destinationsAs, postAs, type PostDeps, type TargetSession } from '../thread-posts.ts'
import { connectorHttp } from './http.ts'
import { ConnectorAuth, codeFingerprint } from './oauth.ts'
import { Connector, TOOLS } from './tools.ts'

const CODE = 'Abc123xyz'
const CLAUDE_CB = 'https://claude.ai/api/mcp/auth_callback'
const GPT_CB = 'https://chatgpt.com/connector_platform_oauth_redirect'
const X: TargetSession = { id: '5d6e7f80-1234-4abc-9def-001122334455', title: 'Session X: tile cache', projectId: 'trip-planner', machineId: 'laptop' }
const Z: TargetSession = { id: '5d6e7f80-9999-4abc-9def-aabbccddeeff', title: 'Session Z: tile cache tests', projectId: 'trip-planner', machineId: 'laptop' }

let dir: string
let server: http.Server
let base: string
let auth: ConnectorAuth
let tools: Connector
let deps: PostDeps
let changed: ReturnType<typeof vi.fn>
const dispatch = vi.fn(async () => ({ taken: true as const }))
const accept = vi.fn(async () => undefined)

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'connector-post-'))
  dispatch.mockClear()
  accept.mockClear()
  changed = vi.fn()
  auth = new ConnectorAuth({ file: path.join(dir, 'connector.json'), fingerprint: codeFingerprint(CODE) })
  // weevilsd's side, as core.ts wires it: participants, posts, the sessions the app shows, weevboss runs here.
  deps = {
    participants: new Participants(path.join(dir, 'participants.json')),
    posts: new ThreadPosts(path.join(dir, 'thread-posts.json'), { changed }),
    scope: () => ({ sessions: [X, Z], boss: true }),
  }
  tools = new Connector({
    dir: path.join(dir, 'weevbook'), machine: 'laptop', log: () => {}, composeMs: 10, dispatch, accept,
    posts: { destinations: (via, q) => destinationsAs(deps, via, q), post: (via, to, text, request) => postAs(deps, via, to, text, request) },
  })
  const connector = connectorHttp({ auth, tools, hasDevice: () => false, checkCode: (c) => c === CODE, limiter: loginLimiter(), pauseMs: 0, log: () => {} })
  server = http.createServer(async (req, res) => {
    if (await connector.handle(req, res, new URL(req.url ?? '/', 'http://local'))) return
    res.writeHead(404).end()
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
})
afterEach(async () => {
  tools.stop()
  await new Promise((r) => server.close(r))
  fs.rmSync(dir, { recursive: true, force: true })
})

async function rpc(token: string | null, body: unknown) {
  const res = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })
  return { status: res.status, body: (await res.text()) }
}
/** A chat app signing in like the real ones: registration, the consent page with the access code, PKCE, tokens. */
async function connect(callback = CLAUDE_CB): Promise<{ token: string; grant: string }> {
  const reg = await (await fetch(`${base}/mcp/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude', redirect_uris: [callback], token_endpoint_auth_method: 'none' }) })).json() as any
  const verifier = crypto.randomBytes(32).toString('base64url')
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url')
  const q = new URLSearchParams({ response_type: 'code', client_id: reg.client_id, redirect_uri: callback, code_challenge: challenge, code_challenge_method: 'S256', state: 's1', resource: `${base}/mcp` })
  const html = await (await fetch(`${base}/mcp/authorize?${q}`)).text()
  expect(html).toMatch(/post a message signed with its name|poster un message signé de son nom/)
  const request = /name="request" value="([^"]+)"/.exec(html)![1]
  const answer = await fetch(`${base}/mcp/authorize`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: base }, body: new URLSearchParams({ request, action: 'allow', code: CODE }).toString() })
  const code = new URL(answer.headers.get('location')!).searchParams.get('code')!
  const tok = await (await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: callback, client_id: reg.client_id, code_verifier: verifier }).toString() })).json() as any
  const grant = auth.list().at(-1)!.id
  return { token: tok.access_token, grant }
}
let n = 0
const call = async (token: string | null, name: string, args: Record<string, unknown>) => {
  const r = await rpc(token, { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } })
  if (r.status !== 200) return { status: r.status, text: r.body, isError: true }
  const j = JSON.parse(r.body)
  return { status: r.status, text: j.result.content[0].text as string, isError: !!j.result.isError }
}
const postsFile = () => (fs.existsSync(path.join(dir, 'thread-posts.json')) ? fs.readFileSync(path.join(dir, 'thread-posts.json'), 'utf8') : '')
/** The person, in weevils: Claude.ai is « Nova », may post in weevboss's thread (its default) and in session X. */
function nameNova() {
  const p = deps.participants
  p.set('connector:claude-ai', { name: 'Nova', color: '#7c5cff', avatar: '🕷' }, p.of({ kind: 'connector', app: 'claude-ai', grant: '-' }))
  p.allow('connector:claude-ai', X.id, true, p.of({ kind: 'connector', app: 'claude-ai', grant: '-' }))
}

describe('the tools a chat app sees', () => {
  it('the posting action is its own, apart from the export of a chat', () => {
    expect(TOOLS.map((t) => t.name)).toEqual(['send_to_weevboss', 'continue_with_agent', 'search_weevbook', 'read_thread', 'thread_status', 'post_message', 'list_destinations'])
    const post = TOOLS.find((t) => t.name === 'post_message')!
    expect((post.inputSchema as any).required).toEqual(['to', 'text', 'request'])
    expect(post.description).toMatch(/does not save this chat/)
  })
})

describe('Nova posts in two threads that exist', () => {
  it('weevboss’s thread and session X each get only their own message, signed Nova, with the ids in the answer', async () => {
    nameNova()
    const { token } = await connect()
    const a = await call(token, 'post_message', { to: 'weevboss', text: 'Envoie à weevboss : le plan est prêt.', request: 'plan-ready' })
    const b = await call(token, 'post_message', { to: X.id, text: 'Le cap de 40 Mo me va.', request: 'cap-ok' })
    expect(a.isError).toBe(false)
    expect(a.text).toMatch(/^Published in weevboss's thread as Nova \(thread weevboss, message post-[\w-]+\)\. Nobody was woken and no work was started\. http/)
    expect(b.text).toMatch(new RegExp(`^Published in the session "Session X: tile cache" as Nova \\(thread ${X.id}, message post-`))
    expect(b.text).toContain(`#s=${X.id}`)
    expect(deps.posts.messages(BOSS_TARGET)).toEqual([expect.objectContaining({ role: 'orchestrator', author: 'nova', post: true, text: 'Envoie à weevboss : le plan est prêt.' })])
    expect(deps.posts.messages(X.id)).toEqual([expect.objectContaining({ role: 'orchestrator', author: 'nova', post: true, text: 'Le cap de 40 Mo me va.' })])
    expect(deps.posts.messages(Z.id)).toEqual([])
    // The open thread hears of it at once: weevilsd's change signal (core.ts bump → the app's event stream).
    expect(changed).toHaveBeenCalledTimes(2)
    // The message id in the answer is the bubble's.
    const id = /message (post-[\w-]+)/.exec(a.text)![1]
    expect(deps.posts.messages(BOSS_TARGET)[0].id).toBe(id)
  })

  it('a retry is the same bubble', async () => {
    nameNova()
    const { token } = await connect()
    const first = await call(token, 'post_message', { to: X.id, text: 'Go.', request: 'go-now' })
    const before = postsFile()
    const again = await call(token, 'post_message', { to: X.id, text: 'Go.', request: 'go-now' })
    expect(again.text).toMatch(/^Already published in the session "Session X: tile cache" \(thread .+, message post-[\w-]+\): nothing new was posted\./)
    expect(/message (post-[\w-]+)/.exec(again.text)![1]).toBe(/message (post-[\w-]+)/.exec(first.text)![1])
    expect(postsFile()).toBe(before)
    expect(deps.posts.messages(X.id)).toHaveLength(1)
    expect(changed).toHaveBeenCalledTimes(1)
  })

  it('an ambiguous or unknown destination is refused, nothing written, no thread made', async () => {
    nameNova()
    deps.participants.allow('connector:claude-ai', Z.id, true, deps.participants.of({ kind: 'connector', app: 'claude-ai', grant: '-' }))
    const { token } = await connect()
    const amb = await call(token, 'post_message', { to: 'tile cache', text: 'hello', request: 'hello-amb' })
    expect(amb.isError).toBe(true)
    expect(amb.text).toMatch(/is not a thread id\. Nothing was posted\./)
    expect(amb.text).toContain(X.id)
    expect(amb.text).toContain(Z.id)
    const unknown = await call(token, 'post_message', { to: 'kitchen renovation', text: 'hello', request: 'hello-unk' })
    expect(unknown).toMatchObject({ isError: true })
    expect(unknown.text).toMatch(/Nothing was posted/)
    const gone = await call(token, 'post_message', { to: 'aaaaaaaa-0000-4000-8000-000000000000', text: 'hello', request: 'hello-gone' })
    expect(gone).toMatchObject({ isError: true })
    expect(postsFile()).toBe('')
    expect(changed).not.toHaveBeenCalled()
    // No weevbook thread either: posting never exports or makes a thread.
    expect(fs.existsSync(path.join(dir, 'weevbook'))).toBe(false)
  })

  it('a chat app without access cannot post there; without a token, nothing at all', async () => {
    nameNova()
    const gpt = await connect(GPT_CB)
    const r = await call(gpt.token, 'post_message', { to: X.id, text: 'hi', request: 'gpt-hi' })
    expect(r).toMatchObject({ isError: true })
    expect(r.text).toMatch(/^ChatGPT may not post in this thread/)
    const none = await call(null, 'post_message', { to: 'weevboss', text: 'hi', request: 'anon-hi' })
    expect(none.status).toBe(401)
    // Its list says where it may post: weevboss's only.
    const list = await call(gpt.token, 'list_destinations', {})
    expect(list.text).toBe("ChatGPT may post in:\nweevboss · weevboss's thread")
    expect(postsFile()).toBe('')
  })

  it('a simple message starts no job and wakes no agent', async () => {
    nameNova()
    const { token } = await connect()
    await call(token, 'post_message', { to: 'weevboss', text: 'Juste pour info.', request: 'fyi-boss' })
    await call(token, 'post_message', { to: X.id, text: 'Juste pour info.', request: 'fyi-x' })
    expect(dispatch).not.toHaveBeenCalled()
    expect(accept).not.toHaveBeenCalled()
    expect(fs.existsSync(path.join(dir, 'weevbook'))).toBe(false)
  })

  it('lists what Nova may post in, with ids, and finds by words', async () => {
    nameNova()
    const { token } = await connect()
    expect((await call(token, 'list_destinations', {})).text).toBe(`Nova may post in:\nweevboss · weevboss's thread\n${X.id} · Session X: tile cache · trip-planner`)
    expect((await call(token, 'list_destinations', { query: 'tests' })).text).toBe('No thread Nova may post in matches "tests".')
  })
})
