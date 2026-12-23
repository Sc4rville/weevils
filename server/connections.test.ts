import { afterEach, expect, it, vi } from 'vitest'
import { Connections, type ConnectionDrivers } from './connections.ts'
import { challenge } from './device-login.ts'
import { LOGIN_TTL } from './claude-login.ts'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

const url = 'https://auth.openai.com/codex/device'
const oauth = 'https://claude.ai/oauth/authorize?example'
const key = 'OPENAI_API_KEY'
function setup(over: Partial<ConnectionDrivers> = {}) {
  const d: ConnectionDrivers = {
    installed: () => true, allowed: () => false, install: vi.fn(async () => true),
    check: vi.fn(async () => false), accept: vi.fn(),
    claude: { start: async () => oauth, submit: async () => false, cancel: vi.fn() },
    device: async () => false, pair: async () => 'ssh', key: () => '', find: () => '',
    probe: async () => 'refused', save: vi.fn(), ...over,
  }
  const registry = new Connections(d)
  const read = async (id: string, who = 'phone') => (await registry.list(who, true)).find(x => x.id === id)
  const start = (id: string) => registry.act('phone', { id, action: 'connect' })
  const cancel = (id: string) => registry.act('phone', { id, action: 'cancel' })
  const submit = (id: string, value: string) => registry.act('phone', { id, action: 'submit', value })
  return { d, read, start, cancel, submit, registry }
}
afterEach(() => vi.useRealTimers())

it('never adopts a subscription on discovery, and accepts a verified local sign-in on an explicit tap', async () => {
  const { read, d, start } = setup({ check: vi.fn(async () => true) })
  expect(await read('claude')).toMatchObject({ status: 'disconnected' })
  expect(d.check).not.toHaveBeenCalledWith('claude')
  expect(d.accept).not.toHaveBeenCalled()
  await start('claude')
  await vi.waitFor(async () => expect(await read('claude')).toMatchObject({ status: 'connected' }))
  expect(d.accept).toHaveBeenCalledWith('claude')
})

it('leaves pairing and other accounts available during a slow provider check', async () => {
  vi.useFakeTimers()
  const done = deferred<boolean>()
  const { read, registry } = setup({ check: () => done.promise })
  const all = registry.list('phone')
  await vi.advanceTimersByTimeAsync(201)
  expect(await all).toContainEqual({ id: 'github', status: 'connecting', step: { kind: 'checking' }, action: 'check' })
  expect(await all).toContainEqual({ id: 'machine', status: 'disconnected', action: 'connect' })
  done.resolve(true)
  expect(await read('github')).toMatchObject({ status: 'connected' })
})

it('installs once, shares a challenge across reloads, isolates devices, and checks after approval', async () => {
  const done = deferred<boolean>()
  let logged = false
  const { d, read, start, registry } = setup({
    installed: () => false, check: async () => logged,
    device: vi.fn(async (_, _signal, show) => {
      show({ kind: 'device', code: 'TEST-CODE', url })
      return done.promise
    }),
  })
  await Promise.all([start('codex'), start('codex')])
  expect(d.install).toHaveBeenCalledTimes(1)
  expect(await read('codex')).toMatchObject({ status: 'connecting', step: { kind: 'device', code: 'TEST-CODE' } })
  expect(await registry.act('other', { id: 'codex', action: 'cancel' })).toEqual({ id: 'codex', status: 'broken', reason: 'busy', action: 'check' })
  expect(d.accept).not.toHaveBeenCalled()
  logged = true
  done.resolve(true)
  await vi.waitFor(async () => expect(await read('codex')).toMatchObject({ status: 'connected' }))
  expect(d.accept).toHaveBeenCalledExactlyOnceWith('codex')
})

it('a successful process exit by itself cannot connect GitHub', async () => {
  const { d, start, read } = setup({ device: async () => true })
  await start('github')
  await vi.waitFor(async () => expect(await read('github')).toMatchObject({ status: 'broken', action: 'retry' }))
  expect(d.accept).not.toHaveBeenCalled()
})

it('cancels expired sign-ins and refuses late codes', async () => {
  vi.useFakeTimers()
  const { d, read, start, submit } = setup()
  await start('claude')
  await vi.advanceTimersByTimeAsync(1)
  expect(await read('claude')).toMatchObject({ step: { kind: 'oauth', url: oauth } })
  await vi.advanceTimersByTimeAsync(LOGIN_TTL)
  expect(await read('claude')).toMatchObject({ status: 'broken', reason: 'expired', action: 'retry' })
  expect(d.claude.cancel).toHaveBeenCalledOnce()
  expect(await submit('claude', 'late')).toBeNull()
})

it('passes the Claude code only to its login driver and checks the resulting session', async () => {
  let logged = false
  const { read, start, submit, d } = setup({
    check: async () => logged, claude: { start: async () => oauth, submit: async value => logged = value === 'test#state', cancel: vi.fn() },
  })
  await start('claude')
  await vi.waitFor(async () => expect(await read('claude')).toMatchObject({ step: { kind: 'oauth' } }))
  expect(JSON.stringify(await submit('claude', 'test#state'))).not.toContain('test#state')
  await vi.waitFor(async () => expect(await read('claude')).toMatchObject({ status: 'connected' }))
  expect(d.accept).toHaveBeenCalledWith('claude')
})

it('revokes an unused line on cancellation, hides a spent one and never reuses it', async () => {
  let open = true
  const revoke = vi.fn()
  const { read, start, cancel } = setup({ pair: async () => ({ line: 'example', open: () => open, revoke }) })
  await start('machine')
  await vi.waitFor(async () => expect(await read('machine')).toMatchObject({ step: { kind: 'pair' } }))
  await cancel('machine')
  expect(revoke).toHaveBeenCalledOnce()
  await start('machine')
  await vi.waitFor(async () => expect(await read('machine')).toMatchObject({ step: { kind: 'pair' } }))
  open = false
  expect(await read('machine')).toEqual({ id: 'machine', status: 'disconnected', action: 'connect' })
})

it('only checks saved API keys when the person opens that section', async () => {
  const probe = vi.fn(async () => 'ok' as const)
  const { registry } = setup({ key: name => name === key ? 'fixture' : '', probe })
  await registry.list('phone')
  expect(probe).not.toHaveBeenCalled()
  await registry.list('phone', true)
  expect(probe).toHaveBeenCalledExactlyOnceWith(key, 'fixture')
})

it('accepts only known keys, checks local values first and never returns their contents', async () => {
  const { d, start, read, submit } = setup({ find: () => 'fixture', probe: async () => 'ok' })
  expect(await start('PATH')).toBeNull()
  expect(await submit(key, 'unrequested')).toBeNull()
  await start(key)
  await vi.waitFor(async () => expect(await read(key)).toMatchObject({ status: 'connected' }))
  expect(d.save).toHaveBeenCalledExactlyOnceWith(key, 'fixture')
  expect(JSON.stringify(await read(key))).not.toContain('fixture')
})

it.each(['unknown', 'refused'] as const)('does not save a key when verification says %s', async reason => {
  const { d, read, start, submit } = setup({ probe: async () => reason })
  await start(key)
  await vi.waitFor(async () => expect(await read(key)).toMatchObject({ step: { kind: 'key' } }))
  expect(await submit(key, 'two\nlines')).toBeNull()
  await submit(key, 'fixture')
  await vi.waitFor(async () => expect(await read(key)).toMatchObject({ status: 'broken', reason }))
  expect(d.save).not.toHaveBeenCalled()
})

it('cancellation wins over a late successful check', async () => {
  const done = deferred<'ok'>()
  const { d, start, cancel, submit, read } = setup({ probe: () => done.promise })
  await start(key)
  await vi.waitFor(async () => expect(await read(key)).toMatchObject({ step: { kind: 'key' } }))
  await submit(key, 'fixture')
  await cancel(key)
  done.resolve('ok')
  expect(await read(key)).toMatchObject({ status: 'disconnected' })
  expect(d.save).not.toHaveBeenCalled()
})

it('accepts only the provider’s own device page and strips terminal formatting', () => {
  expect(challenge('codex', url + '\n\x1b[32mTEST-CODE\x1b[0m')).toEqual({ kind: 'device', url, code: 'TEST-CODE' })
  expect(challenge('github', 'https://github.com/login/device\nTEST-CODE')).toMatchObject({ code: 'TEST-CODE' })
  expect(challenge('github', 'https://example.org/login/device\nTEST-CODE')).toBeUndefined()
  expect(challenge('codex', url + '.example.org\nTEST-CODE')).toBeUndefined()
})
