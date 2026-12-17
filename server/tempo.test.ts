// Tempo's arithmetic (server/tempo.ts): the meters and their unit, the line, the seats, the five modes, the model
// table, the steps, the priority per repo and the person's choices. The long run is in server/tempo-sim.test.ts.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { LINE, MODEL_FOR, MONEY_CAP_DEFAULT, PER_REPO, TEMPO_MODES, fromLegacy, legacyOf, nextPriority } from '../shared/tempo.ts'
import {
  TempoStore, adjustSeats, admit, baseSeatsOf, brakes, defaultRates, estimatePct, learnRate, mainMeter, meterLine, modeSeats, modelOf, namedModelOf, plan, providerError,
  ratesOf, refill, relax, roomOf, seatsOf, shareOf, stepOf, todayOf,
  type Account, type Booking, type MachineSeats, type TempoState,
} from './tempo.ts'

const NOW = Date.UTC(2026, 11, 14, 12)
const MIN = 60_000
const H = 3600_000
const DAY = 24 * H

/** One Max 20x account: week at `week` %, resetting in 3.5 days, the 5-hour window at `five` %. */
const account = (week = 20, o: Partial<Account> = {}, five = 10): Account => ({
  provider: 'claude', id: '', plan: 'Max 20x', rates: defaultRates('claude', 'Max 20x'),
  meters: { week: { pct: week, resetsAt: NOW + 3.5 * DAY, read: 'live' }, five: { pct: five, resetsAt: NOW + 2 * H, read: 'live' } },
  ...o,
})
/** A 16-core, 64 GB server: 12 seats. */
const server = (o: Partial<MachineSeats> = {}): MachineSeats => ({ id: 'vps', name: 'VPS', online: true, cores: 16, memGb: 64, gentle: false, working: 0, ...o })
const state = (o: Partial<TempoState> = {}): TempoState => ({ mode: 'cruise', accounts: [account()], machines: [server()], bookings: [], bucket: { tokens: 1, at: NOW }, backoff: {}, now: NOW, ...o })
const booking = (o: Partial<Booking> = {}): Booking => ({ id: 'b1', repo: 'weevils', provider: 'claude', account: '', model: 'opus', kind: 'usual', hours: 1, word: false, at: NOW, ...o })

describe('1 · real meters: the unit is the meter’s own percent per agent-hour', () => {
  it('a careful default per plan until it is learned: Opus about 0.5 % of a Max 20x week per hour, Fable 2.8 times that', () => {
    const r = defaultRates('claude', 'Max 20x')
    expect(r.week.opus).toBe(0.5)
    expect(r.week.fable).toBeCloseTo(1.4)
    expect(r.fable.fable).toBeGreaterThan(0)
    // A plan weevils does not know is taken for a small one: fewer starts, never a meter run dry.
    expect(defaultRates('claude', undefined).week.opus).toBeGreaterThan(r.week.opus!)
    expect(defaultRates('codex', 'plus').week.gpt).toBeGreaterThan(0)
  })
  it('learns the unit from a meter’s rise over the work done meanwhile on every machine, weighted by model', () => {
    // The week rose 3 points while 4 Opus-hours and 2 Sonnet-hours were worked (on the VPS and the PC alike).
    expect(learnRate([{ provider: 'claude', window: 'week', dPct: 3, hours: { opus: 4, sonnet: 2 } }])).toBeCloseTo(3 / (4 + 2 * 0.17))
    // Too little work to say: the default holds.
    expect(learnRate([{ provider: 'claude', window: 'week', dPct: 1, hours: { opus: 1 } }])).toBeNull()
    const r = ratesOf('claude', 'Max 20x', { week: 0.8 })
    expect(r.week.opus).toBe(0.8)
    expect(r.week.fable).toBeCloseTo(0.8 * 2.8)
    expect(r.five.opus).toBe(defaultRates('claude', 'Max 20x').five.opus)
  })
  it('an unreadable meter is estimated from the last reading and the work since; never above 100', () => {
    const last = { window: 'week' as const, pct: 30, resetsAt: NOW + DAY, at: NOW - H }
    expect(estimatePct({ read: { ...last, pct: 42, at: NOW }, window: 'week', now: NOW })).toEqual({ pct: 42, resetsAt: NOW + DAY, read: 'live' })
    expect(estimatePct({ read: null, last, workPct: 5, window: 'week', now: NOW })).toEqual({ pct: 35, resetsAt: NOW + DAY, read: 'estimated' })
    expect(estimatePct({ read: null, last, workPct: 500, window: 'week', now: NOW }).pct).toBe(100)
    // The window reset since the last reading: only the work since counts.
    expect(estimatePct({ read: null, last: { ...last, resetsAt: NOW - H }, workPct: 4, window: 'week', now: NOW }).pct).toBe(4)
    // Never read: the work counted at the careful default.
    expect(estimatePct({ read: null, last: null, workPct: 12, window: 'week', now: NOW })).toEqual({ pct: 12, resetsAt: null, read: 'estimated' })
  })
  it('the bar shows the meter nearest its line, the week before the 5-hour window, Claude before Codex', () => {
    const m = [
      { provider: 'claude' as const, account: '', window: 'five' as const, pct: 40, resetsAt: null, read: 'live' as const },
      { provider: 'claude' as const, account: '', window: 'week' as const, pct: 38, resetsAt: null, read: 'live' as const },
      { provider: 'codex' as const, account: '', window: 'week' as const, pct: 45, resetsAt: null, read: 'live' as const },
    ]
    expect(mainMeter(m, 50)).toBe(1)
    expect(mainMeter([], 50)).toBeNull()
  })
})

describe('2 · modes are lines: 25, 50, 75, 90 %', () => {
  it('each mode draws its line; Pause none', () => {
    expect(TEMPO_MODES.map((m) => LINE[m])).toEqual([0, 25, 50, 75, 90, 100])
  })
  it('a day spends the room left up to the line divided by the days left, less what today already took and what is booked', () => {
    const a = account(20)
    // 30 points to the line of Cruise, 4 days left (3.5 rounded up): 7.5 points today.
    expect(roomOf(a, 50, [], NOW)).toMatchObject({ today: 7.5, week: 30, five: 40 })
    // Today began at 18 %: 2 points are already spent today.
    expect(roomOf({ ...a, dayStart: { daysLeft: 4, pct: 18 } }, 50, [], NOW).today).toBe(8 - 2)
    // An Opus booking of 2 hours holds 1 point of the week.
    expect(roomOf(a, 50, [booking({ hours: 2 })], NOW).today).toBe(6.5)
    expect(todayOf(a, 'standby', [], NOW)).toBe(1)
    expect(todayOf(a, 'pause', [], NOW)).toBe(0)
  })
  it('an agent starts only under its mode’s line; the person’s own word goes up to the real 100 %', () => {
    const full = state({ accounts: [account(50)] })
    expect(admit(full, { repo: 'weevils', kind: 'usual', word: false })).toMatchObject({ ok: false, why: 'line' })
    expect(admit(full, { repo: 'weevils', kind: 'usual', word: true })).toMatchObject({ ok: true, model: 'opus' })
    expect(admit(state({ accounts: [account(70)], bucket: { tokens: 0, at: NOW } }), { repo: 'app', kind: 'usual', word: false })).toMatchObject({ ok: false, why: 'line', retryAt: null })
    // At the real limit, not even their word.
    expect(admit(state({ accounts: [account(100)] }), { repo: 'weevils', kind: 'usual', word: true })).toMatchObject({ ok: false })
    // The 5-hour window holds its line too.
    expect(admit(state({ accounts: [account(10, {}, 60)] }), { repo: 'weevils', kind: 'usual', word: false })).toMatchObject({ ok: false, why: 'line' })
  })
  it('an agent about to cross the line stops after its step; a Fable agent at Fable’s own line carries on with Opus', () => {
    const a = account(49.98)
    expect(brakes(state({ accounts: [a], bookings: [booking({ session: 's1' })] }))).toEqual([{ booking: 'b1', session: 's1', action: 'stop' }])
    expect(brakes(state({ accounts: [account(30)], bookings: [booking()] }))).toEqual([])
    // The person's word brakes only at 100 %.
    expect(brakes(state({ accounts: [a], bookings: [booking({ word: true })] }))).toEqual([])
    const fable = account(30, { meters: { ...account(30).meters, fable: { pct: 75, resetsAt: NOW + 2 * DAY, read: 'live' } } })
    expect(brakes(state({ mode: 'turbo', accounts: [fable], bookings: [booking({ model: 'fable' })] }))).toEqual([{ booking: 'b1', action: 'opus' }])
  })
})

describe('3 · seats from every machine online', () => {
  it('about 1 core and 0.6 GB per seat, a margin kept; a gentle computer counts half its cores; asleep counts zero', () => {
    // The 4-vCPU VPS: 3 working agents fill it.
    expect(baseSeatsOf({ cores: 4, memGb: 16, gentle: false })).toBe(3)
    expect(baseSeatsOf({ cores: 16, memGb: 64, gentle: false })).toBe(12)
    expect(baseSeatsOf({ cores: 6, memGb: 15, gentle: true })).toBe(2)
    // Memory can be the tighter one.
    expect(baseSeatsOf({ cores: 16, memGb: 4, gentle: false })).toBe(3)
    expect(seatsOf(server({ online: false }))).toBe(0)
    expect(seatsOf(server({ adjust: -2 }))).toBe(10)
  })
  it('each machine corrects itself: one fewer when it gets hot, one more after half an hour of calm', () => {
    let a = adjustSeats(undefined, { hot: true, base: 3, now: NOW })
    expect(a.adjust).toBe(-1)
    a = adjustSeats(a, { hot: true, base: 3, now: NOW + 5 * MIN })
    expect(a.adjust).toBe(-1)
    a = adjustSeats(a, { hot: false, base: 3, now: NOW + 10 * MIN })
    a = adjustSeats(a, { hot: false, base: 3, now: NOW + 40 * MIN })
    expect(a.adjust).toBe(0)
    // Never below one seat.
    expect(adjustSeats({ adjust: 0, changedAt: 0, calmSince: null }, { hot: true, base: 1, now: NOW }).adjust).toBe(0)
  })
  it('a mode fills its share of the seats; a bigger setup makes Max bigger on its own', () => {
    expect(TEMPO_MODES.map((m) => modeSeats(m, 12))).toEqual([0, 1, 4, 8, 12, 12])
    expect(TEMPO_MODES.map((m) => modeSeats(m, 3))).toEqual([0, 1, 2, 2, 3, 3])
    expect(modeSeats('max', 0)).toBe(0)
    expect(admit(state({ machines: [server({ working: 4 })] }), { repo: 'weevils', kind: 'usual', word: false })).toMatchObject({ ok: false, why: 'seats' })
    // Nothing goes past the machines' seats, not even the person's word.
    expect(admit(state({ machines: [server({ working: 12 })] }), { repo: 'weevils', kind: 'usual', word: true })).toMatchObject({ ok: false, why: 'seats' })
  })
})

describe('4 · five modes, nothing locked', () => {
  it('Pause, Standby, Cruise, Turbo, Max; Fleet and Swarm saved earlier are Max', () => {
    expect(TEMPO_MODES).toEqual(['pause', 'standby', 'cruise', 'turbo', 'max', 'off'])
    expect(fromLegacy('fleet')).toBe('max')
    expect(fromLegacy('swarm')).toBe('max')
    expect(fromLegacy('veille')).toBe('standby')
    expect(legacyOf('standby')).toBe('veille')
    expect(fromLegacy('nonsense')).toBeUndefined()
  })
  it('Pause starts nothing but the person’s own word', () => {
    expect(admit(state({ mode: 'pause' }), { repo: 'weevils', kind: 'light', word: false })).toMatchObject({ ok: false, why: 'pause' })
    expect(admit(state({ mode: 'pause' }), { repo: 'weevils', kind: 'light', word: true }).ok).toBe(true)
  })
})

describe('5 · the model, in code: the person’s word first', () => {
  it('one table: Standby Haiku/Sonnet/Opus, Cruise Sonnet/Opus/Opus, Turbo and Max Sonnet/Opus/Fable', () => {
    expect(MODEL_FOR.standby).toEqual({ light: 'haiku', usual: 'sonnet', hard: 'opus' })
    expect(MODEL_FOR.cruise).toEqual({ light: 'sonnet', usual: 'opus', hard: 'opus' })
    expect(MODEL_FOR.turbo).toEqual({ light: 'sonnet', usual: 'opus', hard: 'fable' })
    expect(MODEL_FOR.max).toEqual(MODEL_FOR.turbo)
    // No mode ever blocks Opus; Standby and Cruise never pick Fable themselves.
    for (const m of TEMPO_MODES) expect(['opus', 'fable']).toContain(MODEL_FOR[m].hard)
    expect([MODEL_FOR.standby, MODEL_FOR.cruise].flatMap((t) => Object.values(t))).not.toContain('fable')
  })
  it('a model the person names always wins', () => {
    expect(namedModelOf('redo the header, use Fable')).toBe('fable')
    expect(namedModelOf('refais le header avec opus')).toBe('opus')
    expect(namedModelOf('the opus of my career')).toBeUndefined()
    expect(modelOf('standby', 'light', 'fable')).toBe('fable')
    expect(admit(state({ mode: 'standby' }), { repo: 'weevils', kind: 'light', named: 'opus', word: true })).toMatchObject({ ok: true, model: 'opus' })
  })
  it('Fable near its own cap falls back to Opus, never lower', () => {
    const near = account(10, { meters: { ...account(10).meters, fable: { pct: 75, resetsAt: NOW + 2 * DAY, read: 'live' } } })
    expect(admit(state({ mode: 'turbo', accounts: [near] }), { repo: 'weevils', kind: 'hard', word: false })).toMatchObject({ ok: true, model: 'opus' })
    expect(admit(state({ mode: 'turbo' }), { repo: 'weevils', kind: 'hard', word: false })).toMatchObject({ ok: true, model: 'fable' })
  })
})

describe('6 · no runaway agents', () => {
  it('starts refill in steps of a quarter of the mode’s seats, every 60, 30, 15 or 10 minutes by mode', () => {
    expect([1, 4, 8, 12].map(stepOf)).toEqual([1, 1, 2, 3])
    let b = refill(undefined, 'max', 12, NOW)
    expect(b.tokens).toBe(3)
    b = refill({ tokens: 0, at: NOW }, 'max', 12, NOW + 5 * MIN)
    expect(b.tokens).toBeCloseTo(1.5)
    expect(refill({ tokens: 0, at: NOW }, 'cruise', 4, NOW + 30 * MIN).tokens).toBe(1)
    expect(refill({ tokens: 0, at: NOW }, 'standby', 1, NOW + 30 * MIN).tokens).toBe(0.5)
    expect(admit(state({ bucket: { tokens: 0.5, at: NOW } }), { repo: 'weevils', kind: 'usual', word: false })).toMatchObject({ ok: false, why: 'step' })
  })
  it('at most 4 agents in one repo, sub-agents included; fewer in the slower modes', () => {
    expect(Math.max(...TEMPO_MODES.filter(m => m !== 'off').map((m) => PER_REPO[m]))).toBe(4)
    const two = [booking({ id: 'a' }), booking({ id: 'b', parent: 'a' })]
    expect(admit(state({ bookings: two }), { repo: 'weevils', kind: 'usual', word: false, parent: 'a' })).toMatchObject({ ok: false, why: 'repo' })
    expect(admit(state({ bookings: two }), { repo: 'pli', kind: 'usual', word: false }).ok).toBe(true)
  })
  it('a provider error halves its agents, then one comes back per 15 calm minutes', () => {
    const b = providerError(undefined, 8, NOW)
    expect(b.limit).toBe(4)
    expect(relax(b, 12, NOW + 14 * MIN)).toBe(b)
    expect(relax(b, 12, NOW + 15 * MIN)!.limit).toBe(5)
    expect(relax(b, 12, NOW + 60 * MIN)!.limit).toBe(8)
    expect(relax(b, 6, NOW + 60 * MIN)).toBeUndefined()
    expect(admit(state({ backoff: { claude: b }, runningOn: { claude: 4 } }), { repo: 'weevils', kind: 'usual', word: false })).toMatchObject({ ok: false, why: 'provider' })
  })
})

describe('9 · one Tempo, a priority per repo', () => {
  it('Focus gets three times the share when seats are short', () => {
    expect(shareOf(4, 'max', [{ id: 'a', priority: 'focus', want: 4 }, { id: 'b', priority: 'normal', want: 4 }])).toEqual({ a: 3, b: 1 })
    expect(shareOf(4, 'max', [{ id: 'a', priority: 'hold', want: 4 }, { id: 'b', priority: 'normal', want: 4 }])).toEqual({ a: 0, b: 4 })
    expect(nextPriority('normal')).toBe('focus')
    expect(nextPriority('focus')).toBe('hold')
    expect(nextPriority('hold')).toBe('normal')
  })
  it('Focus starts first; Hold takes requests and starts nothing until the person’s « now »', () => {
    const q = [
      { ask: 'r1', repo: 'a', since: NOW - 10 * MIN, kind: 'usual' as const, word: false },
      { ask: 'r2', repo: 'b', since: NOW - 5 * MIN, kind: 'usual' as const, word: false },
      { ask: 'r3', repo: 'c', since: NOW - 20 * MIN, kind: 'usual' as const, word: false },
    ]
    const repos = { a: { priority: 'normal' as const, running: 0, freeSince: NOW - H }, b: { priority: 'focus' as const, running: 0, freeSince: NOW - H }, c: { priority: 'hold' as const, running: 0, freeSince: NOW - H } }
    expect(plan(state(), q, repos).starts.map((s) => s.ask)).toEqual(['r2'])
    expect(plan(state({ bucket: { tokens: 3, at: NOW }, mode: 'max' }), q, repos).starts.map((s) => s.ask)).toEqual(['r2', 'r1'])
    expect(plan(state({ mode: 'pause', bucket: { tokens: 0, at: NOW } }), [{ ...q[2], word: true }], repos).starts.map(s => s.ask)).toEqual(['r3'])
    expect(plan(state(), [{ ...q[2], word: true }], repos).starts.map((s) => [s.ask, s.why])).toEqual([['r3', 'word']])
  })
  it('the time guarantee: the oldest request of a free repo starts after its wait (Cruise: an hour), inside the line', () => {
    const q = [{ ask: 'r1', repo: 'a', since: NOW - 2 * H, kind: 'usual' as const, word: false }]
    const repos = { a: { priority: 'normal' as const, running: 0, freeSince: NOW - 2 * H } }
    // No step left: the guarantee still starts it, on a lighter model.
    const out = plan(state({ bucket: { tokens: 0, at: NOW } }), q, repos)
    expect(out.starts).toMatchObject([{ ask: 'r1', why: 'floor', model: 'sonnet' }])
    // But never past the line.
    expect(plan(state({ bucket: { tokens: 0, at: NOW }, accounts: [account(50)] }), q, repos).starts).toEqual([])
  })
})

describe('the person’s choices', () => {
  const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tempo-store-'))
  it('one global mode (Cruise when never set), a priority per repo, a money cap that starts at 0', () => {
    const d = dir()
    const s = new TempoStore(d, {})
    expect(s.choice).toMatchObject({ global: 'cruise', priorities: {}, moneyCapUsd: MONEY_CAP_DEFAULT })
    expect(MONEY_CAP_DEFAULT).toBe(0)
    s.setMode('turbo', NOW)
    s.setPriority('weevils', 'focus', NOW)
    s.setPriority('pli', 'normal', NOW)
    s.setMoneyCap(12.345, NOW)
    const again = new TempoStore(d, {})
    expect(again.choice).toMatchObject({ global: 'turbo', priorities: { weevils: 'focus' }, moneyCapUsd: 12.35 })
    expect(again.priorityOf('pli')).toBe('normal')
  })
  it('an older file is moved over once: a repo above the global mode becomes Focus, Pause becomes Hold, the rest Normal; Fleet and Swarm become Max', () => {
    const d = dir()
    fs.writeFileSync(path.join(d, 'tempo.json'), JSON.stringify({ global: 'cruise', repos: { a: 'turbo', b: 'pause', c: 'standby', d: 'fleet', e: 'cruise' }, at: 1 }))
    const s = new TempoStore(d, {})
    expect(s.choice.priorities).toEqual({ a: 'focus', b: 'hold', d: 'focus' })
    expect(JSON.parse(fs.readFileSync(path.join(d, 'tempo.json'), 'utf8')).priorities).toEqual({ a: 'focus', b: 'hold', d: 'focus' })
    const e = dir()
    fs.writeFileSync(path.join(e, 'tempo.json'), JSON.stringify({ global: 'swarm' }))
    expect(new TempoStore(e, {}).choice.global).toBe('max')
    expect(new TempoStore(dir(), { WEEVILS_SPEED_MODE: 'veille' }).choice.global).toBe('standby')
  })
})

it('a Fable meter at 88% only holds Fable; Opus and Codex still start', () => {
  const a = account()
  a.meters.fable = { pct: 88, resetsAt: NOW + DAY, read: 'live' }
  const st = state({ mode: 'turbo', accounts: [a] })
  expect(admit(st, { repo: 'app', kind: 'usual', named: 'opus', word: false })).toMatchObject({ ok: true, model: 'opus' })
  expect(admit(st, { repo: 'app', kind: 'hard', word: false })).toMatchObject({ ok: true, model: 'opus' })
  expect(admit(st, { repo: 'app', kind: 'hard', named: 'fable', word: false })).toMatchObject({ ok: false, why: 'line' })
  st.accounts = [...st.accounts, account(10, { provider: 'codex', rates: defaultRates('codex', 'plus') })]
  expect(admit(st, { repo: 'app', kind: 'usual', provider: 'codex', word: false })).toMatchObject({ ok: true, model: 'gpt' })
})

describe('an approaching reset releases only its own reserve', () => {
  it('uses the last day of a 76% week, including its daily share and running work', () => {
    const a = account(76, { dayStart: { pct: 40, daysLeft: 2 } })
    a.meters.week!.resetsAt = NOW + 30 * H
    const st = state({ mode: 'turbo', accounts: [a], bookings: [booking()] })
    expect(roomOf(a, 75, [], NOW)).toMatchObject({ today: 24, week: 24, five: 65 })
    expect(admit(st, { repo: 'app', kind: 'usual', word: false }).ok).toBe(true)
    expect(brakes(st)).toEqual([])
    a.meters.five!.pct = 77
    expect(admit(st, { repo: 'app', kind: 'usual', word: false }).ok).toBe(false)
    expect(brakes(st)).toEqual([{ booking: 'b1', action: 'stop' }])
    a.meters.five!.resetsAt = NOW + 15 * MIN
    expect(brakes(st)).toEqual([])
  })
  it('bounds the horizon and accounts for pace, missing, past and separate model resets', () => {
    for (const resetsAt of [null, NOW - H, NOW + 37 * H]) expect(meterLine(75, 'week', { pct: 76, resetsAt }, NOW)).toBe(75)
    expect(meterLine(75, 'week', { pct: 99, resetsAt: NOW + 30 * H }, NOW)).toBe(75)
    expect(meterLine(75, 'fable', { pct: 88, resetsAt: NOW + 12 * H }, NOW)).toBe(100)
    expect(meterLine(0, 'week', { pct: 76, resetsAt: NOW + H }, NOW)).toBe(0)
  })
})

it('Off ignores pacing, projections, repo limits and throttling but respects capacity and real provider limits', () => {
  const a = account(99.99, {}, 99.99)
  const st = state({ mode: 'off', accounts: [a], bucket: { tokens: 0, at: NOW },
    backoff: { claude: providerError(undefined, 4, NOW) }, runningOn: { claude: 5 },
    bookings: Array.from({ length: 5 }, (_, i) => booking({ id: String(i) })) })
  const wish = { repo: 'weevils', kind: 'hard' as const, word: false }
  expect(admit(st, wish)).toMatchObject({ ok: true, model: 'opus' })
  expect(brakes(st)).toEqual([])
  expect(plan(st, [{ ...wish, ask: 'r1', since: NOW }], { weevils: { priority: 'hold', running: 5, freeSince: null } }).starts).toHaveLength(1)
  expect(admit({ ...st, machines: [server({ working: 12 })] }, wish)).toMatchObject({ ok: false, why: 'seats' })
  a.meters.week!.pct = 100
  expect(admit(st, wish)).toMatchObject({ ok: false, why: 'line' })
  a.meters.week!.read = 'estimated'
  expect(admit(st, wish).ok).toBe(true)
  a.meters.fable = { pct: 100, resetsAt: NOW + H, read: 'live' }
  expect(admit(st, { ...wish, named: 'fable' }).ok).toBe(false)
  expect(admit(st, wish).ok).toBe(true)
})
