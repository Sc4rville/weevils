// Durable operation fixtures; provider transports are explicit stand-ins.
import { afterEach, expect, it, vi } from 'vitest'
import { InlinePending, runInlineOperation, type InlineOperation, type InlineRuntime, type InlineSelection, type InlineAttempt, type InlineQuotaObservation, type InlineQuotaAck } from './inline-operation.ts'
import type { ForkHooks } from './side-talks.ts'
import { SideTurnFailure, readCodexEvents } from './session-talks.ts'

const policy = vi.hoisted(() => ({ enabled: true, since: 1 }))
vi.mock('./quota-continuity.ts', () => ({ readQuotaContinuity: () => ({ ...policy }) }))
afterEach(() => { policy.enabled = true; policy.since = 1 })

const selection = (engine: 'claude' | 'codex'): InlineSelection => ({ engine, machine: 'local', account: `account-${engine}`,accountGeneration:'test-generation' })
const operation = (): InlineOperation => ({ id: 'durable-operation', root: 'original-root-key', requests: [{ key: 'original-request-key', text: '  why is it slow  ', origin: 'device', author: 'user' }], state: 'pending', attempts: [], fallbackUsed: false })
const harness = (op: InlineOperation) => {
  let owner = true
  const snapshots: InlineOperation[] = []
  const drafts: string[] = []
  const hooks: ForkHooks = { said: op.requests[0].text, operation: op, owns: () => owner, persistInline: () => snapshots.push(structuredClone(op)), draft: (t) => drafts.push(t), started: () => {} }
  return { hooks, snapshots, drafts, stop: () => { owner = false; op.state = 'revoked' } }
}
const ack = (o: Readonly<InlineQuotaObservation>, status: InlineQuotaAck['status'] = 'applied'): InlineQuotaAck => ({ observationId: o.id, status, revision: 1 })
const runtime = (overrides: Partial<InlineRuntime> = {}): InlineRuntime => ({
  select: async () => selection('claude'), context: async () => 'exact adaptive context', eligible: async () => true,
  continuity: async () => true, quota: async (o) => ack(o), ...overrides,
  run: async (s, a, c, h) => {
    try {
      const result = await (overrides.run ?? (async (): Promise<import('./side-talks.ts').ForkAnswer> => ({text:'Complete answer'})))(s,a,c,h)
      return { ...result, exit: result.exit ?? {event:'close',at:Date.now(),code:0,signal:null,attemptRef:a.id,generation:s.accountGeneration} }
    } catch (e) {
      if (e instanceof SideTurnFailure && e.provider && e.terminal) {
        const sessionId = e.exit?.nativeId ?? 'fixture-native'
        h.started(sessionId)
        if (e.exit) e.exit = { ...e.exit, nativeId: sessionId, attemptRef: a.id, generation: s.accountGeneration }
        const {at,engine,scope} = e.provider
        if (engine === 'claude' && scope === 'account') e.provider.evidence = {
          kind:'claude-rate-limit', sessionId, inputAt:at, at, eventId:'rejection', resultId:'terminal',
          resultAt:at, failedSubtype:'error_during_execution', rateLimitType:'seven_day',
        }
        if (engine === 'codex' && scope === 'account') {
          e.provider.code = 'UsageLimitExceeded'
          e.provider.evidence = {kind:'codex-usage-limit',at,eventId:'failure',code:e.provider.code}
        }
      }
      throw e
    }
  },
})

it('no shared runtime or no eligible provider stays pending without transport or spending', async () => {
  const op = operation(), h = harness(op)
  await expect(runInlineOperation(op, 'brief', h.hooks, null)).rejects.toBeInstanceOf(InlinePending)
  const run = vi.fn()
  await expect(runInlineOperation(op, 'brief', h.hooks, runtime({ select: async () => null, run }))).rejects.toBeInstanceOf(InlinePending)
  expect(run).not.toHaveBeenCalled()
  expect(op.attempts).toEqual([])
  expect(op.requests[0]).toEqual({ key: 'original-request-key', text: '  why is it slow  ', origin: 'device', author: 'user' })
})

for (const first of ['claude', 'codex'] as const) it(`${first} terminal quota preserves partial words and fences one counterpart attempt before launch`, async () => {
  const op = operation(), h = harness(op)
  const other = first === 'claude' ? 'codex' : 'claude'
  const contexts: string[] = []
  const quota = vi.fn(async (o: Readonly<InlineQuotaObservation>) => ack(o))
  const context = vi.fn(async () => 'same frozen adaptive context')
  const r = runtime({ context, quota, select: async (o) => selection(o.attempts.length ? other : first),
    run: async (s, attempt, ctx, hooks) => {
      contexts.push(ctx)
      expect(h.snapshots.some((x) => x.attempts.some((a) => a.id === attempt.id && a.state === 'launching'))).toBe(true)
      if (s.engine === first) {
        hooks.started('actual-native-first')
        hooks.draft('An already visible partial explanation.')
        throw new SideTurnFailure('usage limit reached', 'An already visible partial explanation.', true, { engine: first, at: Date.now(), kind: 'rate_limit_error', scope: 'account' }, { event: 'close', at: Date.now(), code: 1, signal: null, nativeId: 'actual-native-first' })
      }
      expect(h.snapshots.at(-1)?.fallbackUsed).toBe(true)
      hooks.started('actual-native-second')
      return { text: 'The completed counterpart answer.' }
    },
  })
  expect((await runInlineOperation(op, 'brief', h.hooks, r)).text).toBe('The completed counterpart answer.')
  expect(op.attempts.map((a) => [a.engine, a.state, a.nativeId])).toEqual([[first, 'quota', 'actual-native-first'], [other, 'completed', 'actual-native-second']])
  expect(op.attempts[0].partial).toBe('An already visible partial explanation.')
  expect(context).toHaveBeenCalledOnce()
  expect(contexts).toEqual(['same frozen adaptive context', 'same frozen adaptive context'])
  expect(quota).toHaveBeenCalledOnce()
  expect(op.fallbackUsed).toBe(true)
})

it('stop while shared selection awaits prevents any launch or quota recovery', async () => {
  const op = operation(), h = harness(op)
  let release!: (v: InlineSelection) => void
  const run = vi.fn()
  const promise = runInlineOperation(op, 'brief', h.hooks, runtime({ select: () => new Promise((r) => { release = r }), run }))
  while(!release)await Promise.resolve(); h.stop(); release(selection('claude'))
  await expect(promise).rejects.toBeInstanceOf(InlinePending)
  expect(run).not.toHaveBeenCalled()
  expect(op.attempts).toEqual([])
})

it('stop racing terminal quota blocks counterpart launch and late old-attempt output', async () => {
  const op = operation(), h = harness(op)
  const capture: { hooks?: ForkHooks } = {}
  const quota = vi.fn()
  const run = vi.fn(async (_s: InlineSelection, _a: Readonly<InlineAttempt>, _ctx: string, hooks: ForkHooks) => {
    capture.hooks = hooks
    hooks.draft('Before stop')
    h.stop()
    throw new SideTurnFailure('quota exceeded', 'Before stop', true, { engine: 'claude', at: Date.now(), kind: 'rate_limit_error', scope: 'account' })
  })
  await expect(runInlineOperation(op, 'brief', h.hooks, runtime({ run, quota }))).rejects.toBeInstanceOf(InlinePending)
  capture.hooks?.draft('Late unwanted answer')
  expect(op.attempts[0].partial).toBe('Before stop')
  expect(quota).not.toHaveBeenCalled()
  expect(run).toHaveBeenCalledOnce()
})

it('ambiguous launch with partial output stays uncertain; reload cannot replay or pick a counterpart', async () => {
  const op = operation(), h = harness(op)
  await expect(runInlineOperation(op, 'brief', h.hooks, runtime({ run: async (_s, _a, _c, hooks) => {
    hooks.draft('Already visible')
    throw new SideTurnFailure('socket disappeared', 'Already visible', false)
  } }))).rejects.toBeInstanceOf(InlinePending)
  expect(op.state).toBe('uncertain')
  expect(op.attempts[0].partial).toBe('Already visible')
  const loaded = structuredClone(op), loadedHooks = harness(loaded)
  const run = vi.fn()
  await expect(runInlineOperation(loaded, 'brief', loadedHooks.hooks, runtime({ run }))).rejects.toBeInstanceOf(InlinePending)
  expect(run).not.toHaveBeenCalled()
})

it('Codex partial text plus terminal failure preserves structured failure; text without completion is not success', () => {
  const partial = JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'Partial explanation' } })
  expect(readCodexEvents([partial, JSON.stringify({ type: 'turn.failed', error: { message: 'quota exceeded' } })])).toMatchObject({ text: 'Partial explanation', error: 'quota exceeded', completed: false, failed: true })
  expect(readCodexEvents([partial])).toMatchObject({ text: 'Partial explanation', completed: false, failed: false })
  expect(readCodexEvents([partial, JSON.stringify({ type: 'turn.completed' })])).toMatchObject({ completed: true, failed: false })
})

it('late callbacks from a quota-ended attempt cannot overwrite the counterpart stream or native identity', async () => {
  const op = operation(), h = harness(op), old: { hooks?: ForkHooks } = {}
  const result = await runInlineOperation(op, 'brief', h.hooks, runtime({
    select: async (o) => selection(o.attempts.length ? 'codex' : 'claude'),
    run: async (s, _attempt, _ctx, hooks) => {
      if (s.engine === 'claude') {
        old.hooks = hooks
        hooks.started('original-native-id')
        hooks.draft('Original partial')
        throw new SideTurnFailure('quota exceeded', 'Original partial', true, { engine: 'claude', at: Date.now(), kind: 'rate_limit_error', scope: 'account' }, { event: 'close', at: Date.now(), code: 1, signal: null, nativeId: 'original-native-id' })
      }
      hooks.started('counterpart-native-id')
      hooks.draft('Counterpart words')
      old.hooks?.draft('Late unwanted original words')
      old.hooks?.started('wrong-late-native-id')
      expect(op.attempts[0].partial).toBe('Original partial')
      expect(op.attempts[0].nativeId).toBe('original-native-id')
      expect(h.drafts.at(-1)).toBe('Counterpart words')
      return { text: 'Complete counterpart answer' }
    },
  }))
  expect(result.text).toBe('Complete counterpart answer')
})

it('normal completed answer mentioning quota is never classified as a failed provider attempt', async () => {
  const op = operation(), h = harness(op), quota = vi.fn(async (o: Readonly<InlineQuotaObservation>) => ack(o))
  await runInlineOperation(op, 'brief', h.hooks, runtime({ quota, run: async () => ({ text: 'Quota is the amount of work your plan permits.' }) }))
  expect(op.state).toBe('completed')
  expect(quota).not.toHaveBeenCalled()
})

it('provider error code is classified only inside an explicit terminal failure attributed to the captured account', async () => {
  const op = operation(), h = harness(op)
  policy.enabled = false
  const quota = vi.fn(async (o: Readonly<InlineQuotaObservation>) => {
    expect(o.tool).toBe('claude')
    expect(o.accountKey).toBe('account-claude')
    expect(o.machine).toBe('local')
    expect(o.attemptRef).toBe(op.attempts[0].id)
    expect(o.operationId).toBe(op.id)
    expect(o.failure.reason).toBe('quota')
    return ack(o)
  })
  const run = vi.fn(async () => { throw new SideTurnFailure('Plan allowance exhausted', 'Partial answer', true, { engine: 'claude', at: Date.now(), code: 'rate_limit_error', scope: 'account' }, { event: 'close', at: Date.now(), code: 1, signal: null }) })
  await expect(runInlineOperation(op, 'brief', h.hooks, runtime({ run, quota }))).rejects.toBeInstanceOf(InlinePending)
  expect(run).toHaveBeenCalledOnce()
  expect(quota).toHaveBeenCalledOnce()
  expect(op.attempts[0].failure?.reason).toBe('quota')
  expect(op.fallbackUsed).toBe(false)
})

it('failure before persisted consent or a counterpart denied by operation policy cannot launch a retry', async () => {
  for (const beforeConsent of [true, false]) {
    const op = operation(), h = harness(op)
    policy.since = beforeConsent ? Date.now() + 10_000 : 1
    const run = vi.fn(async () => { throw new SideTurnFailure('quota exceeded', '', true, { engine: 'claude', at: Date.now(), scope: 'account' }, { event: 'close', at: Date.now(), code: 1, signal: null }) })
    await expect(runInlineOperation(op, 'brief', h.hooks, runtime({ run, continuity: async () => false, select: async (o) => selection(o.attempts.length ? 'codex' : 'claude') }))).rejects.toBeInstanceOf(InlinePending)
    expect(run).toHaveBeenCalledOnce()
    expect(op.fallbackUsed).toBe(false)
  }
})

it('auth or ambiguous quota-looking transport errors never authorize counterpart recovery', async () => {
  for (const failure of [
    new SideTurnFailure('authentication failed', '', true, { engine: 'claude', at: Date.now(), code: 'authentication_error' }),
    new SideTurnFailure('quota-looking EOF', '', false),
    new Error('quota mentioned by a transport exception'),
  ]) {
    const op = operation(), h = harness(op), quota = vi.fn(async (o: Readonly<InlineQuotaObservation>) => ack(o))
    await expect(runInlineOperation(op, 'brief', h.hooks, runtime({ quota, run: async () => { throw failure } }))).rejects.toBeInstanceOf(InlinePending)
    expect(quota).not.toHaveBeenCalled()
    expect(op.fallbackUsed).toBe(false)
  }
})

it('confirmed quota without positive source-child close evidence stays pending without a counterpart launch', async () => {
  const op = operation(), h = harness(op), quota = vi.fn(async (o: Readonly<InlineQuotaObservation>) => ack(o))
  const run = vi.fn(async () => { throw new SideTurnFailure('quota exceeded', 'Failed partial', true, { engine: 'claude', at: Date.now(), scope: 'account' }) })
  await expect(runInlineOperation(op, 'brief', h.hooks, runtime({ run, quota, select: async (o) => selection(o.attempts.length ? 'codex' : 'claude') }))).rejects.toBeInstanceOf(InlinePending)
  expect(quota).toHaveBeenCalledOnce()
  expect(run).toHaveBeenCalledOnce()
  expect(op.state).toBe('pending')
  expect(op.attempts[0].partial).toBe('Failed partial')
  expect(op.attempts[0].exit).toBeUndefined()
  expect(op.fallbackUsed).toBe(false)
})

const closedQuota = () => new SideTurnFailure('quota exceeded', 'Already shown partial', true,
  { engine: 'claude', at: Date.now(), scope: 'account' },
  { event: 'close', at: Date.now(), code: 1, signal: null })

it('failed canonical publication is re-driven with the SAME observation after reload before counterpart selection', async () => {
  const op = operation(), h = harness(op), order: string[] = [], published: string[] = []
  let failPublication = true
  const r = runtime({
    select: async (o) => { order.push(`select:${o.attempts.length}`); return selection(o.attempts.length ? 'codex' : 'claude') },
    quota: async (o) => {
      order.push('publish'); published.push(o.id)
      expect(h.snapshots.some((s) => s.attempts.at(-1)?.quotaPublication?.observation.id === o.id)).toBe(true)
      if (failPublication) throw Error('canonical write failed')
      return ack(o)
    },
    run: async (s) => { if (s.engine === 'claude') throw closedQuota(); return { text: 'Complete counterpart answer' } },
  })
  await expect(runInlineOperation(op, 'brief', h.hooks, r)).rejects.toBeInstanceOf(InlinePending)
  expect(order).toEqual(['select:0', 'publish'])
  expect(op.attempts[0].quotaPublication?.status).toBe('pending')
  const reloaded = structuredClone(op), resumed = harness(reloaded)
  failPublication = false
  expect((await runInlineOperation(reloaded, 'brief', resumed.hooks, r)).text).toBe('Complete counterpart answer')
  expect(published).toHaveLength(2)
  expect(published[0]).toBe(published[1])
  expect(order).toEqual(['select:0', 'publish', 'publish', 'select:1'])
  expect(reloaded.attempts[0].quotaPublication).toMatchObject({ status: 'applied', ack: { observationId: published[0], status: 'applied', revision: 1 } })
})

for (const disposition of ['stale', 'unscoped'] as const) it(`${disposition} publication is preserved but never treated as switching authority`, async () => {
  const op = operation(), h = harness(op)
  const select = vi.fn(async () => selection('claude')), quota = vi.fn(async (o: Readonly<InlineQuotaObservation>) => ack(o, disposition))
  const r = runtime({ select, quota, run: async () => { throw closedQuota() } })
  await expect(runInlineOperation(op, 'brief', h.hooks, r)).rejects.toBeInstanceOf(InlinePending)
  await expect(runInlineOperation(op, 'brief', h.hooks, r)).rejects.toBeInstanceOf(InlinePending)
  expect(select).toHaveBeenCalledOnce()
  expect(quota).toHaveBeenCalledOnce()
  expect(op.attempts[0].quotaPublication?.status).toBe(disposition)
  expect(op.fallbackUsed).toBe(false)
})

it('two concurrent operations sharing an account retain distinct operation/attempt/observation bindings', async () => {
  const observations: InlineQuotaObservation[] = []
  const ops = [operation(), operation()]
  ops[0].id = 'operation-a'; ops[1].id = 'operation-b'
  const r = runtime({ quota: async (o) => { observations.push(structuredClone(o)); return ack(o, 'unscoped') }, run: async () => { throw closedQuota() } })
  await Promise.all(ops.map(async (op) => { await expect(runInlineOperation(op, 'brief', harness(op).hooks, r)).rejects.toBeInstanceOf(InlinePending) }))
  expect(observations.map((o) => o.operationId).sort()).toEqual(['operation-a', 'operation-b'])
  expect(new Set(observations.map((o) => o.attemptRef)).size).toBe(2)
  expect(new Set(observations.map((o) => o.id)).size).toBe(2)
  expect(new Set(observations.map((o) => o.accountKey)).size).toBe(1)
})

it('failed local ACK persistence restores pending publication and re-drives the same canonical observation', async () => {
  const op = operation(), h = harness(op), ids: string[] = []
  let rejectAckWrite = true
  h.hooks.persistInline = () => {
    if (rejectAckWrite && op.attempts[0]?.quotaPublication?.status === 'applied') { rejectAckWrite = false; throw Error('ack fsync failed') }
    h.snapshots.push(structuredClone(op))
  }
  const select = vi.fn(async (o: Readonly<InlineOperation>) => selection(o.attempts.length ? 'codex' : 'claude'))
  const r = runtime({ select, quota: async (o) => { ids.push(o.id); return ack(o) }, run: async (s) => { if (s.engine === 'claude') throw closedQuota(); return { text: 'Complete' } } })
  await expect(runInlineOperation(op, 'brief', h.hooks, r)).rejects.toBeInstanceOf(InlinePending)
  expect(op.attempts[0].quotaPublication?.status).toBe('pending')
  expect(select).toHaveBeenCalledOnce()
  await runInlineOperation(op, 'brief', h.hooks, r)
  expect(ids).toHaveLength(2)
  expect(ids[0]).toBe(ids[1])
})

for (const scope of ['model', 'unknown'] as const) it(`${scope} quota scope cannot become account-wide retry permission`, async () => {
  const op = operation(), h = harness(op), select = vi.fn(async () => selection('claude'))
  const r = runtime({ select, run: async () => {
    throw new SideTurnFailure('quota exceeded', 'Partial', true, { engine: 'claude', at: Date.now(), scope, model: scope === 'model' ? 'model-fixture' : undefined }, { event: 'close', at: Date.now(), code: 1, signal: null })
  } })
  await expect(runInlineOperation(op, 'brief', h.hooks, r)).rejects.toBeInstanceOf(InlinePending)
  expect(op.attempts[0].failure?.scope).toBe(scope)
  expect(op.attempts[0].quotaPublication).toBeUndefined()
  expect(select).toHaveBeenCalledOnce()
  expect(op.fallbackUsed).toBe(false)
})

it('a structured authentication failure cannot be upgraded by quota-looking prose in that same event',async()=>{
 const op=operation(),h=harness(op),quota=vi.fn()
 await expect(runInlineOperation(op,'brief',h.hooks,runtime({quota,run:async()=>{throw new SideTurnFailure('Authentication failed while fetching quota','',true,{engine:'claude',at:Date.now(),code:'authentication_error',scope:'unknown'})}}))).rejects.toBeInstanceOf(InlinePending)
 expect(quota).not.toHaveBeenCalled();expect(op.attempts[0].failure?.reason).toBe('auth')
})
it('missing native/attempt binding on a close-shaped object cannot launch a counterpart',async()=>{
 const op=operation(),h=harness(op)
 const r=runtime({run:async()=>{throw closedQuota()}})
 // Bypass the test harness transport attestation to model an unbound external callback.
 r.run=async()=>{throw closedQuota()}
 await expect(runInlineOperation(op,'brief',h.hooks,r)).rejects.toBeInstanceOf(InlinePending)
 expect(op.attempts).toHaveLength(1);expect(op.fallbackUsed).toBe(false)
})

it('honors a stricter persisted attempt limit without selecting or launching a counterpart',async()=>{
 const op=operation(),h=harness(op);op.limits={maxAttempts:1,timeoutMs:1000}
 const run=vi.fn(async()=>{throw closedQuota()})
 await expect(runInlineOperation(op,'brief',h.hooks,runtime({run,select:async o=>selection(o.attempts.length?'codex':'claude')}))).rejects.toBeInstanceOf(InlinePending)
 expect(run).toHaveBeenCalledOnce();expect(op.fallbackUsed).toBe(false)
})
it('refreshes stale context before the first transport, then selects again against its new revision',async()=>{
 const op=operation(),h=harness(op);op.context='old verified state';op.contextAt=Date.now()-60_000
 const context=vi.fn(async()=> 'fresh verified state'),select=vi.fn(async()=>selection('claude'))
 const r=runtime({context,select,run:async(_s,_a,body)=>{expect(body).toBe('fresh verified state');return{text:'Current answer'}}})
 await runInlineOperation(op,'brief',h.hooks,r)
 expect(context).toHaveBeenCalledOnce();expect(select).toHaveBeenCalledTimes(2)
 expect(op.requests[0].text).toBe('  why is it slow  ')
})
