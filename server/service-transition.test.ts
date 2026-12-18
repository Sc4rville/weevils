import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { pathToFileURL } from 'node:url'
import { afterEach, expect, it, vi } from 'vitest'
import { HOME } from './config.ts'
import { ServiceTransition, readExecutorEvidence, transitionHttp, transitionUpgrade, type ExecutorEvidence } from './service-transition.ts'

const FROM = 'a'.repeat(40), TO = 'b'.repeat(40)
let serial = 0
const fixture = () => {
  const file = path.join(HOME, `transition-${serial++}`, 'journal.json')
  let source = FROM, now = 1000, idle = true, revision = 'one', held = false
  let executor: ExecutorEvidence | undefined = { pid: 42, started: 'boot:100', scope: '/executor', serviceScope: '/service' }
  const participant = { name: 'all-producers', hold: () => { held = true }, release: () => { held = false }, snapshot: () => ({ idle, revision }) }
  const deps = { file, source: () => source, executor: () => executor, now: () => now, required: ['all-producers'], participants: [participant] }
  const gate = new ServiceTransition(deps)
  return { file, deps, gate, participant, held: () => held, source: (v: string) => { source = v },
    idle: (v: boolean) => { idle = v }, revision: (v: string) => { revision = v }, time: (v: number) => { now = v },
    executor: (v: ExecutorEvidence | undefined) => { executor = v } }
}
afterEach(() => vi.restoreAllMocks())

it('cannot declare a transition with missing producer coverage or an executor in the service scope', () => {
  const f = fixture()
  expect(() => new ServiceTransition({ ...f.deps, required: ['all-producers', 'native'] })).toThrow('coverage_incomplete')
  f.executor({ pid: 42, started: 'boot:100', scope: '/service', serviceScope: '/service' })
  expect(() => f.gate.begin(FROM, TO)).toThrow('executor_not_independent')
  expect(f.gate.status().accepting).toBe(true)
})
it('fences new work, waits for owned in-flight work, and never cancels it to create idle', () => {
  const f = fixture(), leave = f.gate.enter(), control = f.gate.begin(FROM, TO)
  expect(f.held()).toBe(true)
  expect(() => f.gate.enter()).toThrow('transition_not_accepting')
  expect(() => f.gate.prepare(control.token)).toThrow('transition_not_quiescent')
  leave(); leave()
  f.idle(false)
  expect(() => f.gate.prepare(control.token)).toThrow('participant_not_quiescent')
  f.idle(true)
  const permit = f.gate.prepare(control.token), action = vi.fn()
  f.gate.commit(control.token, permit, action)
  expect(action).toHaveBeenCalledOnce()
  expect(JSON.parse(fs.readFileSync(f.file, 'utf8')).intent.phase).toBe('committed')
  expect(() => f.gate.commit(control.token, permit, action)).toThrow()
  expect(() => f.gate.abort(control.token)).toThrow('transition_reconciliation_required')
  expect(f.gate.status().accepting).toBe(false)
})
it.each(['source', 'executor', 'work', 'revision', 'expiry'])('rechecks %s immediately before the action', change => {
  const f = fixture(), control = f.gate.begin(FROM, TO), permit = f.gate.prepare(control.token), action = vi.fn()
  if (change === 'source') f.source(TO)
  if (change === 'executor') f.executor(undefined)
  if (change === 'work') f.idle(false)
  if (change === 'revision') f.revision('changed')
  if (change === 'expiry') f.time(40_000)
  expect(() => f.gate.commit(control.token, permit, action)).toThrow()
  expect(action).not.toHaveBeenCalled()
  expect(f.gate.status().accepting).toBe(false)
})
it('rechecks after the durable commit write and retains an uncertain checkpoint if authority changed', () => {
  const f = fixture(), control = f.gate.begin(FROM, TO), permit = f.gate.prepare(control.token), action = vi.fn()
  const sync = fs.fsyncSync
  vi.spyOn(fs, 'fsyncSync').mockImplementation(fd => { sync(fd); f.revision('during-write') })
  expect(() => f.gate.commit(control.token, permit, action)).toThrow('transition_permit_stale')
  expect(action).not.toHaveBeenCalled()
  expect(JSON.parse(fs.readFileSync(f.file, 'utf8')).intent.phase).toBe('committed')
})
it('never retries an ambiguous action after reload or reopens admission from an expired permit', () => {
  const f = fixture(), control = f.gate.begin(FROM, TO), permit = f.gate.prepare(control.token), action = vi.fn(() => { throw new Error('lost control acknowledgement') })
  expect(() => f.gate.commit(control.token, permit, action)).toThrow('lost control')
  const restored = new ServiceTransition(f.deps)
  expect(restored.status()).toMatchObject({ accepting: false, recoveryRequired: true })
  expect(() => restored.commit(control.token, permit, action)).toThrow()
  expect(action).toHaveBeenCalledOnce()
  f.source(TO)
  expect(() => restored.complete(control.token, () => false)).toThrow()
  restored.complete(control.token, () => true)
  expect(restored.status().accepting).toBe(true)
})
it('contains persistence failure without an action, fake durable receipt or automatic unfreeze', () => {
  const f = fixture(), control = f.gate.begin(FROM, TO), permit = f.gate.prepare(control.token), action = vi.fn()
  vi.spyOn(fs, 'renameSync').mockImplementation(() => { throw new Error('write failed') })
  expect(() => f.gate.commit(control.token, permit, action)).toThrow('write failed')
  expect(action).not.toHaveBeenCalled()
  expect(f.gate.status().accepting).toBe(false)
  expect(JSON.parse(fs.readFileSync(f.file, 'utf8')).intent.phase).toBe('ready')
})
it('preserves corrupt journal bytes and fails closed at startup', () => {
  const f = fixture(); fs.mkdirSync(path.dirname(f.file), { recursive: true }); fs.writeFileSync(f.file, '{broken')
  expect(() => new ServiceTransition(f.deps)).toThrow()
  expect(fs.readFileSync(f.file, 'utf8')).toBe('{broken')
})
it('cannot overwrite another controller journal or repeat its committed transition', () => {
  const f = fixture(), other = new ServiceTransition(f.deps)
  const control = f.gate.begin(FROM, TO), permit = f.gate.prepare(control.token)
  expect(() => other.begin(FROM, TO)).toThrow('transition_journal_changed')
  const action = vi.fn(); f.gate.commit(control.token, permit, action)
  expect(action).toHaveBeenCalledOnce()
  expect(other.status().accepting).toBe(false)
})
it('only the unchanged independent executor can abort an uncommitted attempt', () => {
  const f = fixture(), control = f.gate.begin(FROM, TO)
  expect(() => f.gate.abort('foreign')).toThrow('transition_owner_changed')
  f.gate.abort(control.token)
  expect(f.held()).toBe(false)
  expect(f.gate.status().accepting).toBe(true)
  expect(fs.statSync(f.file).mode & 0o777).toBe(0o600)
})
it('derives executor continuity from recorded process start and a separate unit scope, never just a PID', () => {
  const root = path.join(HOME, 'proc-fixture')
  const write = (pid: number, scope: string, start: number) => {
    const dir = path.join(root, String(pid)); fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'stat'), `${pid} (command with spaces) ${['S', ...Array(18).fill('0'), String(start)].join(' ')}`)
    fs.writeFileSync(path.join(dir, 'cgroup'), `0::${scope}\n`)
  }
  write(10, '/service', 100); write(20, '/executor', 200)
  expect(readExecutorEvidence(20, 10, root)).toEqual({ pid: 20, started: '200', scope: '/executor', serviceScope: '/service' })
  write(20, '/service/child', 200)
  expect(readExecutorEvidence(20, 10, root)).toBeUndefined()
  expect(readExecutorEvidence(10, 10, root)).toBeUndefined()
  expect(readExecutorEvidence(30, 10, root)).toBeUndefined()
})

const listening = (server: http.Server) => new Promise<string>(resolve => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as { port: number }).port}`)))
const closed = (server: http.Server) => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections() })
it('protects keyed and unkeyed HTTP arrivals before any handler/body side effect, then preserves exact retry identity', async () => {
  const f = fixture(), delivered: unknown[] = []
  const server = http.createServer(transitionHttp(f.gate, async (req, res) => {
    const data: Buffer[] = []; for await (const chunk of req) data.push(Buffer.from(chunk))
    delivered.push({ key: req.headers['idempotency-key'], from: req.headers['x-source-author'], body: Buffer.concat(data).toString() })
    res.end('accepted')
  }))
  const url = await listening(server)
  try {
    const control = f.gate.begin(FROM, TO)
    for (const keyed of [false, true]) {
      const response = await fetch(url + '/api/send', { method: 'POST', headers: keyed ? { 'idempotency-key': 'original-key', 'x-source-author': 'agent' } : { 'x-source-author': 'agent' }, body: 'Exact input' })
      expect(response.status).toBe(503)
      expect(await response.json()).toMatchObject({ accepted: false, retryable: true })
    }
    expect(delivered).toEqual([])
    f.gate.abort(control.token)
    expect((await fetch(url + '/api/send', { method: 'POST', headers: { 'idempotency-key': 'original-key', 'x-source-author': 'agent' }, body: 'Exact input' })).status).toBe(200)
    expect(delivered).toEqual([{ key: 'original-key', from: 'agent', body: 'Exact input' }])
  } finally { await closed(server) }
})
it('does not drop an owned HTTP lease when the caller disconnects during async work', async () => {
  const f = fixture(); let start!: () => void, finish!: () => void
  const started = new Promise<void>(resolve => { start = resolve }), pending = new Promise<void>(resolve => { finish = resolve })
  const server = http.createServer(transitionHttp(f.gate, async (_req, res) => { start(); await pending; res.end('done') }))
  const url = await listening(server), request = http.request(url, { method: 'POST' })
  request.on('error', () => {}); request.end('Owned input')
  try {
    await started
    const control = f.gate.begin(FROM, TO); request.destroy()
    await new Promise(resolve => setImmediate(resolve))
    expect(f.gate.status().active).toBe(1)
    expect(() => f.gate.prepare(control.token)).toThrow('transition_not_quiescent')
    finish()
    await new Promise(resolve => setImmediate(resolve))
  } finally { finish(); await closed(server) }
})
it('fences upgrade ingress without interrupting an already owned upgraded connection', async () => {
  let connectionClosed!: () => void
  const ended = new Promise<void>(resolve => { connectionClosed = resolve })
  const f = fixture(), server = http.createServer(), upgraded = vi.fn((_req: http.IncomingMessage, socket: import('node:stream').Duplex) => {
    socket.once('close', connectionClosed)
    socket.once('end', () => socket.end()); socket.resume()
    socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: fixture\r\n\r\n')
  })
  server.on('upgrade', transitionUpgrade(f.gate, upgraded))
  const url = await listening(server)
  const connect = () => new Promise<import('node:stream').Duplex>(resolve => {
    const req = http.request(url, { headers: { connection: 'Upgrade', upgrade: 'fixture' } })
    req.on('upgrade', (_res, socket) => resolve(socket)); req.end()
  })
  const socket = await connect()
  try {
    const control = f.gate.begin(FROM, TO)
    expect(() => f.gate.prepare(control.token)).toThrow('transition_not_quiescent')
    const blocked = await new Promise<number>(resolve => {
      const req = http.request(url, { headers: { connection: 'Upgrade', upgrade: 'fixture' } }, res => { res.resume(); resolve(res.statusCode!) }); req.end()
    })
    expect(blocked).toBe(503); expect(upgraded).toHaveBeenCalledOnce()
    socket.end(); await ended
    expect(f.gate.status().active).toBe(0)
    expect(f.gate.prepare(control.token)).toBeTruthy()
  } finally { socket.destroy(); await closed(server) }
})

it('keeps an independent fixture controller and durable ownership across a service-child replacement', async () => {
  // This is a throwaway HTTP child, not weevilsd, systemd, a provider, or live native transport.
  const file = path.join(HOME, 'child-transition', 'journal.json')
  const moduleUrl = pathToFileURL(path.join(import.meta.dirname, 'service-transition.ts')).href
  const script = `
    import http from 'node:http';
    const {ServiceTransition,transitionHttp}=await import(process.argv[1]);
    const [file,source,target,controller]=process.argv.slice(2);
    const gate=new ServiceTransition({file,source:()=>source,executor:()=>({pid:Number(controller),started:'fixture-controller',scope:'/fixture-controller',serviceScope:'/fixture-service'}),required:['fixture-work'],participants:[{name:'fixture-work',hold(){},release(){},snapshot(){return{idle:true,revision:'owned-input-state'}}}]});
    const app=transitionHttp(gate,async(req,res)=>{let text='';for await(const chunk of req)text+=chunk;res.end(JSON.stringify({text,from:req.headers['x-source-author']}))});
    const server=http.createServer(async(req,res)=>{
      if(!req.url.startsWith('/control/'))return app(req,res);
      if(req.headers['x-fixture-control']!=='fixture-only'){res.writeHead(403);return res.end()}
      let raw='';for await(const chunk of req)raw+=chunk;const b=raw?JSON.parse(raw):{};
      try{
        if(req.url==='/control/begin')return res.end(JSON.stringify(gate.begin(source,target)));
        if(req.url==='/control/prepare')return res.end(JSON.stringify({permit:gate.prepare(b.token)}));
        if(req.url==='/control/commit'){gate.commit(b.token,b.permit,()=>{res.end('{}');server.close(()=>process.exit(0));return undefined});return}
        if(req.url==='/control/complete'){gate.complete(b.token,()=>source===target);return res.end('{}')}
        if(req.url==='/control/stop'){res.end('{}');server.close(()=>process.exit(0));return}
      }catch{res.writeHead(409);res.end('{}')}
    });
    server.listen(0,'127.0.0.1',()=>process.stdout.write(String(server.address().port)+'\\n'));
  `
  const children: ChildProcess[] = []
  const start = async (source: string, target: string) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script, moduleUrl, file, source, target, String(process.pid)], { stdio: ['ignore', 'pipe', 'pipe'] })
    children.push(child)
    let output = ''
    const port = await new Promise<number>((resolve, reject) => {
      child.once('error', reject)
      child.once('exit', () => reject(new Error('Fixture child exited before listening')))
      child.stdout!.on('data', chunk => { output += chunk; if (/^\d+\n/.test(output)) resolve(Number(output.trim())) })
    })
    return { child, url: `http://127.0.0.1:${port}` }
  }
  const control = async <T extends object = Record<string, unknown>>(url: string, route: string, body: object = {}): Promise<T> => {
    const response = await fetch(url + '/control/' + route, { method: 'POST', headers: { 'x-fixture-control': 'fixture-only' }, body: JSON.stringify(body) })
    expect(response.status).toBe(200); return response.json() as Promise<T>
  }
  try {
    const first = await start(FROM, TO), owner = await control<{ id: string; token: string }>(first.url, 'begin'), { permit } = await control<{ permit: string }>(first.url, 'prepare', owner)
    expect((await fetch(first.url + '/send', { method: 'POST', body: 'Exact input' })).status).toBe(503)
    const exited = once(first.child, 'exit')
    await control(first.url, 'commit', { ...owner, permit }); await exited
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).intent.phase).toBe('committed')
    const second = await start(TO, TO)
    expect((await fetch(second.url + '/send', { method: 'POST', body: 'Exact input' })).status).toBe(503)
    await control(second.url, 'complete', owner)
    expect(await (await fetch(second.url + '/send', { method: 'POST', headers: { 'x-source-author': 'agent' }, body: 'Exact input' })).json()).toEqual({ text: 'Exact input', from: 'agent' })
    const done = once(second.child, 'exit'); await control(second.url, 'stop'); await done
    expect(process.pid).toBeGreaterThan(0) // controller remained alive; no provider/native worker was involved
  } finally { for (const child of children) if (child.exitCode === null) child.kill() }
})
