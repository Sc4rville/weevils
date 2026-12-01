import { afterEach, expect, it, vi } from 'vitest'
import { Remote } from './remotes.ts'
import { MACHINE } from './config.ts'
import type { Snapshot } from '../shared/api.ts'
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
it('rejects a reverse tunnel returning this machine, including repeated polls', async () => {
  vi.useFakeTimers()
  const snapshot = { version: 1, machines: [{ id: MACHINE.id }], sessions: [], h24: [] }
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(snapshot)))
  const r = new Remote('pc', 'http://127.0.0.1:4192', vi.fn())
  r.start()
  await vi.advanceTimersByTimeAsync(10_000)
  expect(r.online).toBe(false)
  expect(r.snap).toBeNull()
  expect(r.has('anything')).toBe(false)
})
it('accepts only peer-owned records and removes duplicate identities from a federated peer', async () => {
  vi.useFakeTimers()
  const own = { id: 'pc-session', machineId: 'pc' }
  const echo = { id: 'vps-session', machineId: MACHINE.id }
  const snapshot = { version: 1, machines: [{ id: 'pc' }, { id: MACHINE.id }], sessions: [own, echo, own], h24: [{ id: 'job' }, { id: 'job' }], relay: { plans: [{ sessionId: own.id }, { sessionId: echo.id }] } } as unknown as Snapshot
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(snapshot)))
  const r = new Remote('pc', 'http://peer', vi.fn())
  r.start()
  await vi.advanceTimersByTimeAsync(1)
  expect(r.online).toBe(true)
  expect(r.snap?.sessions).toEqual([own])
  expect(r.snap?.machines).toHaveLength(1)
  expect(r.snap?.h24).toEqual([{ id: 'job' }])
  expect(r.snap?.relay?.plans).toEqual([{ sessionId: own.id }])
})

// The main machine calls a secondary one through the tunnel with that machine's local token (server/http.ts isLocal),
// handed over by weevils-service add-remote (WEEVILS_TOKEN_STDIN=1) and kept in ~/.config/weevils/remotes/<id>.token.
it('sends the remote machine\'s local token with every call, read from its file', async () => {
  const fs = await import('node:fs')
  const path = await import('node:path')
  const { remoteTokenFile } = await import('./remotes.ts')
  const token = 'c3'.repeat(32)
  const f = remoteTokenFile('laptop')
  fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.writeFileSync(f, `X-Weevils-Local: ${token}\n`, { mode: 0o600 })
  const seen: (string | null)[] = []
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn(async (_u: string, init?: RequestInit) => {
    seen.push(new Headers(init?.headers).get('x-weevils-local'))
    return Response.json({ version: 1, machines: [{ id: 'laptop' }], sessions: [], h24: [] })
  }))
  const r = new Remote('laptop', 'http://127.0.0.1:4192', vi.fn())
  r.start()
  await vi.advanceTimersByTimeAsync(1)
  await r.call('POST', '/api/prefs', { lang: 'en' })
  expect(seen.length).toBeGreaterThanOrEqual(2)
  expect(seen.every((t) => t === token)).toBe(true)
  // No token kept for a machine: no header (that machine then answers 401, local_token_missing).
  expect(new Remote('other', 'http://x', vi.fn()).headers()).toEqual({})
  fs.rmSync(f)
})

it('weevils-service add-remote keeps a secondary machine\'s token (0600), and refuses anything else', async () => {
  const fs = await import('node:fs')
  const os = await import('node:os')
  const path = await import('node:path')
  const { execFileSync } = await import('node:child_process')
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'svc-home-'))
  const script = path.join(import.meta.dirname, 'weevils-service')
  const env = { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, WEEVILS_CONFIG: path.join(home, 'env'), WEEVILS_TOKEN_STDIN: '1' }
  const line = `X-Weevils-Local: ${'d4'.repeat(32)}`
  const port = execFileSync('bash', [script, 'add-remote', 'laptop', 'http://127.0.0.1:4193'], { env, input: line + '\n', encoding: 'utf8' }).trim()
  expect(port).toBe('4193')
  const f = path.join(home, '.config', 'weevils', 'remotes', 'laptop.token')
  expect(fs.readFileSync(f, 'utf8')).toBe(line + '\n')
  expect(fs.statSync(f).mode & 0o777).toBe(0o600)
  expect(fs.readFileSync(path.join(home, 'env'), 'utf8')).toContain('WEEVILS_REMOTES=laptop=http://127.0.0.1:4193')
  expect(() => execFileSync('bash', [script, 'add-remote', 'laptop', 'http://127.0.0.1:4193'], { env, input: 'rm -rf /\n', stdio: 'pipe' })).toThrow()
  expect(fs.readFileSync(f, 'utf8')).toBe(line + '\n')
  // Without the variable (an older secondary machine): the token is left as it is, nothing read.
  execFileSync('bash', [script, 'add-remote', 'laptop', 'http://127.0.0.1:4193'], { env: { ...env, WEEVILS_TOKEN_STDIN: '' }, input: 'X-Weevils-Local: ' + 'ee'.repeat(32) + '\n' })
  expect(fs.readFileSync(f, 'utf8')).toBe(line + '\n')
  fs.rmSync(home, { recursive: true, force: true })
})

// A machine that does not answer is never a bare « offline » (src/ui/away.tsx): why, as seen from here, and since when,
// kept on disk so a restart here still says « since 15:03 ».
it('says why a machine does not answer, and since when, across a restart', async () => {
  const fs = await import('node:fs')
  const os = await import('node:os')
  const path = await import('node:path')
  const { awayWhy } = await import('./remotes.ts')
  // What fetch throws through the reverse tunnel (checked against node's own errors).
  expect(awayWhy(new TypeError('fetch failed', { cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) }))).toBe('link')
  expect(awayWhy(new DOMException('timeout', 'TimeoutError'))).toBe('link')
  expect(awayWhy(new TypeError('fetch failed', { cause: Object.assign(new Error('other side closed'), { code: 'UND_ERR_SOCKET' }) }))).toBe('stopped')
  expect(awayWhy(Object.assign(new Error('502'), { status: 502 }))).toBe('stopped')
  expect(awayWhy(Object.assign(new Error('401'), { status: 401 }))).toBe('key')

  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-away-'))
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-23T15:00:00Z'))
  let answer: 'ok' | 'refused' | 'closed' | 401 = 'ok'
  vi.stubGlobal('fetch', vi.fn(async () => {
    if (answer === 'ok') return Response.json({ version: 1, machines: [{ id: 'laptop' }], sessions: [], h24: [] })
    if (answer === 401) return new Response('{}', { status: 401 })
    throw new TypeError('fetch failed', { cause: { code: answer === 'refused' ? 'ECONNREFUSED' : 'UND_ERR_SOCKET' } })
  }))
  const changed = vi.fn()
  const r = new Remote('laptop', 'http://127.0.0.1:4196', changed, { dataDir, weevbookDir: dataDir })
  expect(r.away()).toEqual({ why: 'link', since: null })
  r.start()
  await vi.advanceTimersByTimeAsync(3 * 60_000)
  const last = Date.now() - (Date.now() % 2000)
  expect(r.online).toBe(true)
  answer = 'refused'
  await vi.advanceTimersByTimeAsync(10_000)
  expect(r.online).toBe(false)
  const since = r.away().since!
  expect(r.away().why).toBe('link')
  expect(Math.abs(since - last)).toBeLessThanOrEqual(2000)
  // Its link comes back but weevils there does not answer; then it no longer lets this machine in.
  answer = 'closed'
  await vi.advanceTimersByTimeAsync(2000)
  expect(r.away()).toEqual({ why: 'stopped', since })
  answer = 401
  await vi.advanceTimersByTimeAsync(2000)
  expect(r.away()).toEqual({ why: 'key', since })
  // weevilsd restarts here: the same « since », read back.
  const again = new Remote('laptop', 'http://127.0.0.1:4196', vi.fn(), { dataDir, weevbookDir: dataDir })
  expect(again.away().since).toBe(since)
  fs.rmSync(dataDir, { recursive: true, force: true })
})

// A machine plugged in from its line is listed at once, as installing; why its install stopped, if it did; and a port
// another program holds here (it answers, but not as weevils).
it('a machine just plugged in says installing, then why its install stopped; a foreign program on its port says so', async () => {
  const fs = await import('node:fs')
  const os = await import('node:os')
  const path = await import('node:path')
  const { awayWhy } = await import('./remotes.ts')
  expect(awayWhy(Object.assign(new Error('404'), { status: 404 }))).toBe('port')
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-join-'))
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-23T18:40:00Z'))
  let answer: 'none' | 'foreign' | 'ok' = 'none'
  vi.stubGlobal('fetch', vi.fn(async () => {
    if (answer === 'ok') return Response.json({ version: 1, machines: [{ id: 'studio' }], sessions: [], h24: [] })
    if (answer === 'foreign') return new Response('<html>Directory listing</html>', { status: 200 })
    throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } })
  }))
  const r = new Remote('studio', 'http://127.0.0.1:4195', vi.fn(), { dataDir, weevbookDir: dataDir })
  r.joined()
  const at = Date.now()
  r.start()
  await vi.advanceTimersByTimeAsync(4000)
  expect(r.away()).toEqual({ why: 'joining', since: at })
  // Known across a restart here.
  expect(new Remote('studio', 'http://127.0.0.1:4195', vi.fn(), { dataDir, weevbookDir: dataDir }).away().why).toBe('joining')
  r.failed('weevils could not install a package it needs on this computer: tmux', 'sudo pacman -S --needed tmux')
  expect(r.away()).toEqual({ why: 'failed', since: at, detail: 'weevils could not install a package it needs on this computer: tmux', fix: 'sudo pacman -S --needed tmux' })
  // A fresh line pasted again: installing again.
  r.joined()
  expect(r.away().why).toBe('joining')
  answer = 'ok'
  await vi.advanceTimersByTimeAsync(2000)
  expect(r.online).toBe(true)
  answer = 'foreign'
  await vi.advanceTimersByTimeAsync(2000)
  expect(r.online).toBe(false)
  expect(r.away().why).toBe('port')
  r.stop()
  fs.rmSync(dataDir, { recursive: true, force: true })
})

// One permission choice for the whole weevils (server/ask-follow.ts): the main machine tells the others over the link.
it('tells a secondary machine the main one\'s permission choice: at once, again when it changes, again after it comes back', async () => {
  vi.useFakeTimers()
  const asks: unknown[] = []
  let up = true
  let oldWeevils = true
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    if (!up) throw Object.assign(new Error('refused'), { cause: { code: 'ECONNREFUSED' } })
    if (String(u).endsWith('/api/machine/ask')) {
      if (oldWeevils) return Response.json({ error: 'not found' }, { status: 404 })
      asks.push(JSON.parse(String(init?.body)).ask)
      return Response.json({ ok: true })
    }
    return Response.json({ version: 1, machines: [{ id: 'tux-laptop' }], sessions: [], h24: [] })
  }))
  let ask = false
  const r = new Remote('tux-laptop', 'http://127.0.0.1:4193', vi.fn(), { askChoice: () => ask })
  r.start()
  await vi.advanceTimersByTimeAsync(10)
  expect(asks).toEqual([]) // an older weevils there: no route yet…
  oldWeevils = false
  await vi.advanceTimersByTimeAsync(30_000)
  expect(asks).toEqual([]) // …tried again a minute later, not on every look
  await vi.advanceTimersByTimeAsync(31_000)
  expect(asks).toEqual([false]) // updated there: it takes it, without a line pasted again
  await vi.advanceTimersByTimeAsync(5 * 60_000)
  expect(asks).toEqual([false])
  ask = true
  await vi.advanceTimersByTimeAsync(61_000)
  expect(asks).toEqual([false, true])
  up = false
  await vi.advanceTimersByTimeAsync(4_000)
  up = true
  await vi.advanceTimersByTimeAsync(61_000)
  expect(asks).toEqual([false, true, true]) // back from a restart: told again
  r.stop()
})

it('a machine that is not the main one sends no permission choice', async () => {
  vi.useFakeTimers()
  const urls: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (u: string) => { urls.push(String(u)); return Response.json({ version: 1, machines: [{ id: 'pc' }], sessions: [], h24: [] }) }))
  const r = new Remote('pc', 'http://127.0.0.1:4192', vi.fn(), { askChoice: () => undefined })
  r.start()
  await vi.advanceTimersByTimeAsync(20_000)
  expect(urls.some((u) => u.endsWith('/api/machine/ask'))).toBe(false)
  r.stop()
})

it('a choice just switched in the app is sent at once, even right after the last one', async () => {
  vi.useFakeTimers()
  const asks: unknown[] = []
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    if (String(u).endsWith('/api/machine/ask')) {
      asks.push(JSON.parse(String(init?.body)).ask)
      return Response.json({ ok: true })
    }
    return Response.json({ version: 1, machines: [{ id: 'tux-laptop' }], sessions: [], h24: [] })
  }))
  let ask = false
  const r = new Remote('tux-laptop', 'http://127.0.0.1:4193', vi.fn(), { askChoice: () => ask })
  r.start()
  await vi.advanceTimersByTimeAsync(10)
  expect(asks).toEqual([false])
  ask = true
  await r.followAsk(Date.now())
  expect(asks).toEqual([false]) // a look a few seconds later waits its minute…
  await r.followAsk(Date.now(), true)
  expect(asks).toEqual([false, true]) // …the app's switch does not
  await r.followAsk(Date.now(), true)
  expect(asks).toEqual([false, true]) // already there: not sent again
  r.stop()
})

// 2026-11-30: « pc », a PC's first registration, stayed listed as an offline machine while that same PC answered as
// « tux-laptop »; weevboss read it and told the person twice their PC was off. An entry that never answered, kept no row,
// was never plugged in from a line and has no key to answer with is a leftover: the machines list leaves it out.
it('an entry that can never answer is a leftover, not an offline machine', async () => {
  const fs = await import('node:fs')
  const os = await import('node:os')
  const path = await import('node:path')
  const { remoteTokenFile } = await import('./remotes.ts')
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-leftover-'))
  const ghost = new Remote('ghost-pc', 'http://127.0.0.1:4192', vi.fn(), { dataDir, weevbookDir: dataDir })
  expect(ghost.ghost()).toBe(true)
  // Plugged in from its line: installing, shown.
  ghost.joined()
  expect(ghost.ghost()).toBe(false)
  // Registered with its key: a real machine, shown as offline while it does not answer.
  const keyed = new Remote('keyed-pc', 'http://127.0.0.1:4193', vi.fn(), { dataDir, weevbookDir: dataDir })
  fs.mkdirSync(path.dirname(remoteTokenFile('keyed-pc')), { recursive: true })
  fs.writeFileSync(remoteTokenFile('keyed-pc'), `x-weevils-local: ${'ab'.repeat(32)}\n`)
  expect(keyed.ghost()).toBe(false)
  fs.rmSync(remoteTokenFile('keyed-pc'), { force: true })
  // Seen once here, ever: shown as offline with since when.
  fs.mkdirSync(path.join(dataDir, 'remotes'), { recursive: true })
  fs.writeFileSync(path.join(dataDir, 'remotes', 'seen-pc.seen'), String(Date.now() - 3600_000))
  expect(new Remote('seen-pc', 'http://127.0.0.1:4194', vi.fn(), { dataDir, weevbookDir: dataDir }).ghost()).toBe(false)
  fs.rmSync(dataDir, { recursive: true, force: true })
})

// 2026-12-01: « pc » still showed offline beside « tux-laptop », the same PC registered again under its own name. The
// same computer under another entry, or an entry silent for weeks with no conversation kept, is a leftover too.
it('the same computer registered again under a new name leaves its old entry out, and so does one silent for weeks', async () => {
  const fs = await import('node:fs')
  const os = await import('node:os')
  const path = await import('node:path')
  const { remoteTokenFile, SILENT_MS } = await import('./remotes.ts')
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-renamed-'))
  const seenAgo = (id: string, ms: number) => {
    fs.mkdirSync(path.join(dataDir, 'remotes'), { recursive: true })
    fs.writeFileSync(path.join(dataDir, 'remotes', `${id}.seen`), String(Date.now() - ms))
  }
  // Registered `ago` ms back (its token file's time is a sign of life too).
  const token = (id: string, t: string, ago = 0) => {
    fs.mkdirSync(path.dirname(remoteTokenFile(id)), { recursive: true })
    fs.writeFileSync(remoteTokenFile(id), `x-weevils-local: ${t}\n`)
    const at = new Date(Date.now() - ago)
    fs.utimesSync(remoteTokenFile(id), at, at)
  }
  const all: Remote[] = []
  const remote = (id: string) => {
    const r = new Remote(id, `http://127.0.0.1:${4300 + all.length}`, vi.fn(), { dataDir, weevbookDir: dataDir, peers: () => all })
    all.push(r)
    return r
  }
  try {
    // The same token (the PC's data folder, whatever name it registered under): the newer registration is the one listed.
    seenAgo('old-pc', 2 * 86_400_000)
    token('old-pc', 'ab'.repeat(32), 30 * 86_400_000)
    const old = remote('old-pc')
    expect(old.ghost()).toBe(false) // alone: the machine, offline
    token('new-pc', 'ab'.repeat(32))
    const renamed = remote('new-pc')
    expect(old.ghost()).toBe(true)
    expect(renamed.ghost()).toBe(false)
    renamed.online = true
    expect(old.ghost()).toBe(true)
    // Neither answers: the entry heard from last is the one listed.
    renamed.online = false
    seenAgo('new-pc', 3600_000)
    const old2 = new Remote('old-pc', old.url, vi.fn(), { dataDir, weevbookDir: dataDir, peers: () => all })
    const renamed2 = new Remote('new-pc', renamed.url, vi.fn(), { dataDir, weevbookDir: dataDir, peers: () => all })
    all.splice(0, all.length, old2, renamed2)
    expect(old2.ghost()).toBe(true)
    expect(renamed2.ghost()).toBe(false)
    // Another computer with its own token is never taken for it.
    token('laptop', 'cd'.repeat(32), 30 * 86_400_000)
    seenAgo('laptop', 2 * 86_400_000)
    const laptop = remote('laptop')
    renamed2.online = true
    expect(laptop.ghost()).toBe(false)
    // The same machine id in what each answered last (no token kept for the old one): the same computer.
    all.splice(0)
    seenAgo('first-name', 2 * 86_400_000)
    fs.writeFileSync(path.join(dataDir, 'remotes', 'first-name.rows.json'), JSON.stringify([{ id: 's-1', machineId: 'tux-laptop', title: 't', status: 'idle', lastActivityAt: Date.now() - 2 * 86_400_000 }]))
    const first = remote('first-name')
    const again = remote('tux-laptop')
    again.snap = { machines: [{ id: 'tux-laptop', name: 'tux-laptop' }], sessions: [], h24: [] } as never
    again.online = true
    expect(first.machineId()).toBe('tux-laptop')
    expect(first.ghost()).toBe(true)
    // A machine being plugged in under a new name is shown, even while its old entry is the one heard from.
    all.splice(0)
    seenAgo('was-here', 3600_000)
    token('was-here', 'ef'.repeat(32), 30 * 86_400_000)
    const was = remote('was-here')
    const joining = remote('joining-pc')
    joining.joined()
    expect(joining.ghost()).toBe(false)
    token('joining-pc', 'ef'.repeat(32))
    expect(joining.ghost()).toBe(false)
    expect(was.ghost()).toBe(true) // the newer registration of the same computer wins

    // Silent for weeks with nothing kept from it: left out. With its conversations kept: still listed, offline.
    all.splice(0)
    seenAgo('gone-pc', SILENT_MS + 86_400_000)
    expect(remote('gone-pc').ghost()).toBe(true)
    seenAgo('away-pc', SILENT_MS + 86_400_000)
    fs.writeFileSync(path.join(dataDir, 'remotes', 'away-pc.rows.json'), JSON.stringify([{ id: 's-2', machineId: 'away-pc', title: 't', status: 'idle', lastActivityAt: Date.now() - SILENT_MS }]))
    expect(remote('away-pc').ghost()).toBe(false)
    seenAgo('recent-pc', SILENT_MS - 86_400_000)
    expect(remote('recent-pc').ghost()).toBe(false)
    // It answers again: listed at once.
    const back = all.find((r) => r.id === 'gone-pc')!
    back.online = true
    expect(back.ghost()).toBe(false)
  } finally {
    for (const id of ['old-pc', 'new-pc', 'laptop', 'was-here', 'joining-pc']) fs.rmSync(remoteTokenFile(id), { force: true })
    fs.rmSync(dataDir, { recursive: true, force: true })
  }
})

// 2026-11-30: a PC session answered in 2 s and the app never showed it working: the main machine only looked every 2
// seconds. It now follows that machine's own live stream and looks the moment a new version is announced.
it('looks at once when the machine announces a new version on its live stream, not at the next 2-second look', async () => {
  vi.useFakeTimers()
  const enc = new TextEncoder()
  let push: (s: string) => void = () => {}
  let status = 'idle'
  let version = 1
  const urls: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    urls.push(String(u))
    if (String(u).endsWith('/api/events')) {
      const body = new ReadableStream<Uint8Array>({ start(c) { push = (s) => c.enqueue(enc.encode(s)) } })
      return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
    }
    return Response.json({ version, machines: [{ id: 'tux-laptop' }], sessions: [{ id: 's1', machineId: 'tux-laptop', status }], h24: [] })
  }))
  const changed = vi.fn()
  const r = new Remote('tux-laptop', 'http://127.0.0.1:4193', changed, { askChoice: () => undefined })
  r.start()
  await vi.advanceTimersByTimeAsync(10)
  expect(r.snap?.sessions[0].status).toBe('idle')
  push('event: version\ndata: 1\n\n')
  await vi.advanceTimersByTimeAsync(10)
  const looks = urls.filter((u) => u.endsWith('/api/snapshot')).length
  // A turn starts and ends there between two 2-second looks: both states arrive, each within milliseconds.
  status = 'working'; version = 2
  push('event: version\ndata: 2\n\n')
  await vi.advanceTimersByTimeAsync(20)
  expect(r.snap?.sessions[0].status).toBe('working')
  status = 'idle'; version = 3
  push('event: ver')
  push('sion\ndata: 3\n\n') // split across two chunks
  await vi.advanceTimersByTimeAsync(20)
  expect(r.snap?.sessions[0].status).toBe('idle')
  expect(urls.filter((u) => u.endsWith('/api/snapshot')).length).toBe(looks + 2)
  expect(changed).toHaveBeenCalledTimes(3)
  r.stop()
})

it('an older weevils without the live stream is still looked at every 2 seconds', async () => {
  vi.useFakeTimers()
  const urls: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    urls.push(String(u))
    if (String(u).endsWith('/api/events')) return Response.json({ error: 'unknown route' }, { status: 404 })
    return Response.json({ version: 1, machines: [{ id: 'pc' }], sessions: [], h24: [] })
  }))
  const r = new Remote('pc', 'http://127.0.0.1:4192', vi.fn(), { askChoice: () => undefined })
  r.start()
  await vi.advanceTimersByTimeAsync(10_000)
  expect(urls.filter((u) => u.endsWith('/api/snapshot')).length).toBeGreaterThanOrEqual(5)
  expect(r.online).toBe(true)
  r.stop()
})
