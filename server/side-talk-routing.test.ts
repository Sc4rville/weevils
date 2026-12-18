import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { afterEach, expect, it, vi } from 'vitest'
import type { Tool } from '../shared/api.ts'
import type { BossBindingSnapshot } from './boss-bindings.ts'
import { BossProviderRouting } from './boss-provider-routing.ts'
import { ProviderHealth } from './provider-health.ts'
import { inlineEvidence, inlineRevision, createInlineRuntime, sideWait } from './inline-runtime.ts'
import { runInlineOperation } from './inline-operation.ts'
import { SideProc } from './side-proc.ts'
import { SideTalks, type SideTalk } from './side-talks.ts'
import { SideTurnFailure } from './side-turn-failure.ts'

const policy = vi.hoisted(() => ({ enabled: true, since: 1 }))
vi.mock('./quota-continuity.ts', () => ({ readQuotaContinuity: () => ({ ...policy }) }))
const dirs: string[] = []
afterEach(() => {
  vi.restoreAllMocks()
  Object.assign(policy, { enabled: true, since: 1 })
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})
const settle = () => new Promise<void>(resolve => setImmediate(resolve))

// Real persistence, parser, operation owner and routing. No credentials, processes or network.
function fixture(preferred: Tool, failure?: { recover?: boolean; subtype?: string; text?: string; foreign?: boolean }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'side-route-'))
  dirs.push(dir)
  let now = Date.now()
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  const binding = (tool: Tool): BossBindingSnapshot => ({
    tool, machine: 'fixture', accountKey: tool + '-account', generation: tool + '-1', readRevision: '1', env: {},
  })
  const health = new ProviderHealth(path.join(dir, 'health.json'), async () => { throw Error('unexpected refresh') }, () => true)
  const reading = (tool: Tool, percent: number, resetsAt: number | null = null) => {
    health.observeAccountReading({ tool, account: binding(tool).accountKey, machine: 'fixture' },
      { ok: true, source: 'fixture', at: ++now, windows: [{ kind: 'week', percent, resetsAt }] }, now)
  }
  reading('claude', 0)
  reading('codex', 0)
  let owner: SideTalks
  const off = new Set<Tool>()
  const providers = new BossProviderRouting({
    health, machine: 'fixture', binding, eligible: t => !off.has(t), read: async () => null,
    policy: () => policy, owns: r => owner.ownsInlineRoute(r), observationOwned: o => owner.ownsInlineObservation(o),
    permits: r => owner.ownsInlineRoute(r) && !r.restrictions.length,
  })
  const calls: Tool[] = [], inputs: string[] = []
  const times = { rejection: 0, result: 0, close: 0 }
  const runtime = createInlineRuntime({
    providers, binding, policy: () => ({ model: 'configured', effort: 'high', supported: true }),
    context: async (op, brief) => { op.contextRevision = inlineRevision(brief); return brief },
    run: async (s, a, input, h) => {
      const id = 'native-' + a.id
      calls.push(s.engine)
      inputs.push(input)
      a.transportBegun = true
      h.persistInline!()
      h.started(id)
      const launch = { attemptRef: a.id, generation: binding(s.engine).generation }
      if (s.engine !== preferred || !failure) return {
        text: 'A complete answer', exit: { event: 'close', at: ++now, code: 0, signal: null, nativeId: id, ...launch },
      }
      if (s.engine === 'codex') throw new SideTurnFailure('Usage limit reached', 'partial', true, {
        engine: 'codex', code: 'UsageLimitExceeded', scope: 'account', at: ++now,
        evidence: {kind:'codex-usage-limit', eventId:'terminal', at:now, code:'UsageLimitExceeded'},
      }, { event: 'close', at: ++now, code: 1, signal: null, nativeId: id, ...launch })
      const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough() })
      const proc = new SideProc({ id, key: 'fixture', bin: 'fixture', cwd: dir, env: {}, launch, onClose: h.closed,
        args: ['--session-id', id, '--no-session-persistence'], spawnFn: () => child as never })
      const answer = proc.run(input, { draft: h.draft })
      const write = (event: object) => child.stdout.write(JSON.stringify({ session_id: id, ...event }) + '\n')
      times.rejection = ++now
      write({ type: 'rate_limit_event', uuid: 'reject', session_id: failure.foreign ? 'foreign' : id,
        rate_limit_info: { status: 'rejected', errorCode: 'credits_required' } })
      if (failure.recover) reading('claude', 1)
      times.result = ++now
      write({ type: 'result', uuid: 'terminal', is_error: true, subtype: failure.subtype ?? 'error_during_execution',
        result: failure.text ?? 'Request failed' })
      await settle()
      expect(calls).toEqual(['claude'])
      times.close = ++now
      child.emit('close', 1, null)
      return answer
    },
  })
  function reload() {
    owner = new SideTalks(dir, {
      manualPreferred: () => preferred, waitFor: op => sideWait(op, providers),
      fork: async (_t, b, _id, h) => runInlineOperation(h!.operation!, b, h!, runtime),
      fold: async () => null, record: () => {}, changed: () => {},
    })
    owner.resumeInline(now, true)
    return owner
  }
  return { owner: reload(), reload, reading, providers, calls, inputs, times, off, file: path.join(dir, 'side-talks.json'),
    advance: (ms: number) => { now += ms } }
}

for (const tool of ['claude', 'codex'] as const) {
  const other = tool === 'claude' ? 'codex' : 'claude'
  it('uses the available engine for a manual talk when ' + tool + ' is blocked, without replaying old failures', async () => {
    const f = fixture(tool)
    f.reading(tool, 100)
    const t = f.owner.create({ quote: 'Blue kites' })
    t.turns.push({ who: 'you', text: 'Which colour?', at: 1 }, { who: 'boss', text: 'Blue', at: 2 })
    for (let i = 0; i < 3; i++) t.turns.push({ who: 'you', text: 'Earlier question', key: 'old-' + i, at: 10 + i },
      { who: 'boss', text: '', at: 20 + i, kind: 'failed' })
    const text = '  What shape is it?  '
    f.owner.say(t.id, text, 'unique')
    await settle()
    const reloaded = f.reload()
    reloaded.say(t.id, text, 'unique')
    await settle()
    expect(f.calls).toEqual([other])
    expect(f.inputs[0]).toContain('Blue kites')
    expect(f.inputs[0]).toContain('you: Blue')
    expect(f.inputs[0]).not.toContain('Earlier question')
    expect(reloaded.inlineMessages()).toEqual([])
    expect(reloaded.get(t.id)?.operations?.[0].requests).toEqual([{ key: 'unique', text, origin: 'device', author: 'user' }])
    expect(reloaded.view()[0].turns.filter(x => x.kind === 'failed')).toHaveLength(3)
    expect(reloaded.view()[0].turns.at(-1)).toMatchObject({ who: 'boss', text: 'A complete answer' })
  })

  it('uses one fallback after a bound ' + tool + ' rejection and exact close, including generic result text', async () => {
    const f = fixture(tool, {})
    const t = f.owner.create({})
    f.owner.say(t.id, 'What is blue?', 'unique')
    await settle(); await settle()
    expect(f.calls).toEqual([tool, other])
    expect(f.inputs[0]).toEqual(f.inputs[1])
    const a = t.operations![0].attempts[0]
    expect(a.quotaPublication?.status).toBe('applied')
    if (tool === 'claude') {
      expect(a.failure?.at).toBe(f.times.rejection)
      expect(a.quotaPublication?.observation.providerEvidence?.resultAt).toBe(f.times.result)
      expect(a.exit?.at).toBe(f.times.close)
      expect(f.providers.availability(tool).block?.since).toBe(f.times.rejection)
    }
    const loaded = f.reload()
    expect(loaded.view()[0].turns.filter(t => t.who === 'boss')).toHaveLength(1)
    expect(f.calls).toHaveLength(2)
  })
}

it('keeps one changing reason, waits for a verified reading and never infers consent from availability', async () => {
  const f = fixture('claude')
  f.reading('claude', 100, Date.now() + 5000)
  f.reading('codex', 100)
  const t = f.owner.create({})
  f.owner.say(t.id, 'What shape?', 'first')
  f.owner.say(t.id, 'What shape?', 'first')
  expect(f.owner.view()[0].wait?.causes.map(c => c.reason)).toEqual(['weekly', 'weekly'])
  const owner = f.reload()
  f.advance(6000)
  f.off.add('codex')
  owner.resumeInline(Date.now(), true)
  expect(owner.view()[0].wait?.causes).toEqual([{tool:'claude',reason:'weekly'}, {tool:'codex',reason:'disconnected'}])
  f.off.clear()
  policy.enabled = false
  f.reading('codex', 0)
  owner.resumeInline(Date.now(), true)
  expect(owner.view()[0].wait?.reason).toBe('consent')
  policy.enabled = true
  policy.since = Date.now()
  owner.resumeInline(Date.now(), true)
  expect(f.calls).toEqual([])
  expect(owner.view()[0].turns).toHaveLength(1)
  f.reading('claude', 0)
  owner.resumeInline(Date.now(), true)
  await settle()
  expect(f.calls).toEqual(['claude'])
  expect(owner.view()[0].wait).toBeUndefined()
})

for (const legacy of [true, false]) it('rejects mismatched pending publications after recovery, legacy=' + legacy, async () => {
  const f = fixture('claude', { recover: true, text: 'Usage limit reached' })
  const t = f.owner.create({})
  f.owner.say(t.id, 'What shape?', 'first')
  await settle(); await settle()
  expect(t.operations![0].attempts[0].quotaPublication?.status).toBe('stale')
  expect(f.providers.availability('claude').canAttempt).toBe(true)
  const [saved]: SideTalk[] = JSON.parse(fs.readFileSync(f.file, 'utf8'))
  const op = saved.operations![0], a = op.attempts[0], pub = a.quotaPublication!
  pub.status = 'pending'
  delete pub.ack
  op.state = 'pending'
  saved.turns[0].waiting = true
  a.failure!.at = pub.observation.failure.at = f.times.result
  if (legacy) delete pub.observation.providerEvidence!.failedSubtype
  fs.writeFileSync(f.file, JSON.stringify([saved]))
  const loaded = f.reload()
  await settle()
  expect(loaded.ownsInlineObservation(inlineEvidence(pub.observation))).toBe(false)
  expect(f.providers.availability('claude').canAttempt).toBe(true)
  expect(f.calls).toEqual(['claude'])
})

for (const failure of [{ subtype:'error_max_turns' }, { subtype:'error_max_budget_usd' },
  { text:'Authentication failed' }, { text:'Permission denied' }, { foreign:true }]) {
  it('does not promote an unrelated failure to quota ' + JSON.stringify(failure), async () => {
    const f = fixture('claude', failure)
    const t = f.owner.create({})
    f.owner.say(t.id, 'Which colour?', 'first')
    await settle(); await settle()
    f.reload()
    expect(f.calls).toEqual(['claude'])
    expect(f.providers.availability('claude').block).toBeUndefined()
    expect(t.operations![0].attempts[0].quotaPublication).toBeUndefined()
  })
}

it('cancels a held request and leaves earlier unbound work alone across restart', async () => {
  const f = fixture('claude')
  fs.writeFileSync(f.file, JSON.stringify([{id:'old',at:10,open:true,running:'unknown',turns:[
    {who:'you',text:'Unfinished',at:10,key:'previous',waiting:true}]}]))
  const owner = f.reload()
  expect(owner.view()[0].wait?.reason).toBe('interrupted')
  f.reading('claude', 100)
  f.reading('codex', 100)
  owner.say('old', 'New question', 'new')
  owner.stop('old')
  f.reading('claude', 0)
  f.reload()
  await settle()
  expect(f.calls).toEqual([])
})

it('keeps new questions ordered behind a blocked owner and sends each original once after reconnect', async () => {
  const f = fixture('claude')
  f.reading('claude', 100)
  f.reading('codex', 100)
  const t = f.owner.create({})
  f.owner.say(t.id, 'How many kites?', 'one')
  f.owner.say(t.id, 'And their colour?', 'two')
  const owner = f.reload()
  expect(f.calls).toHaveLength(0)
  expect(owner.view()[0].turns.map(t => t.key)).toEqual(['one', 'two'])
  f.reading('codex', 15)
  owner.resumeInline(Date.now(), true)
  owner.say(t.id, 'And their colour?', 'two')
  await settle()
  expect(f.calls).toEqual(['codex', 'codex'])
  expect(f.inputs[0]).not.toContain('And their colour?')
  expect(f.inputs[1]).toContain('you: A complete answer')
  expect(f.reload().view()[0].turns.map(t => t.who)).toEqual(['you','boss','you','boss'])
})

it('preserves one exact failed operation when consent is revoked before a second launch', async () => {
  const f = fixture('claude', {})
  const t = f.owner.create({})
  f.owner.say(t.id, 'Which colour?', 'one')
  await settle()
  policy.enabled = false
  await settle()
  expect(f.calls).toEqual(['claude'])
  expect(t.wait?.reason).toBe('consent')
  expect(t.operations![0].attempts[0].quotaPublication?.status).toBe('applied')
  f.reload()
  await settle()
  expect(f.calls).toEqual(['claude'])
})
