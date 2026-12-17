// Tempo's long run (r1152): 36 fortnights of requests, the person's own sessions, provider errors and an agent asking
// for 50 helpers at once, driven through plan(), admit() and brakes() exactly as the service calls them, against
// meters that move with the work. It checks the two promises: weevils' own work never takes a meter past its mode's
// line, and never more agents run than the machines online have seats. Seeded: the same run every time.
import { describe, expect, it } from 'vitest'
import { BOOK_HOURS, LINE, PER_REPO, TEMPO_MODES, type ModelId, type Priority, type TaskKind, type TempoMode } from '../shared/tempo.ts'
import {
  admit, book, brakes, defaultRates, meterLine, modeSeats, plan, providerError, refill, relax, rollDay, seatsOf,
  type Account, type Backoff, type Booking, type Bucket, type MachineSeats, type Queued, type RepoState, type TempoState,
} from './tempo.ts'

const MIN = 60_000
const H = 60 * MIN
const DAY = 24 * H
const DT = 5 * MIN
const FORTNIGHT = 14 * DAY

/** A small seeded generator (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Agent {
  b: Booking
  /** Hours it really works (its booking is the 75th percentile: some run longer). */
  left: number
  ask?: Queued
  person: boolean
  repo: string
}

describe('Tempo over 36 fortnights', () => {
  it('never takes a meter past the mode’s line, never runs more agents than seats, and still gets the work done', () => {
    const r = rng(20261214)
    const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]
    const rates = defaultRates('claude', 'Max 20x')
    const start = Date.UTC(2027, 0, 4)
    let now = start
    // One Max 20x account, its week resetting every 7 days, its 5-hour window every 5 hours, Fable's cap weekly.
    let weekReset = start + 7 * DAY
    let fiveReset = start + 5 * H
    const pct = { week: 0, five: 0, fable: 0 }
    let account: Account = { provider: 'claude', id: '', plan: 'Max 20x', rates, meters: {} }
    // The VPS (4 vCPU, 16 GB: 3 seats) and the PC (6 cores kept gentle: 2 seats), the PC asleep at night.
    const vps: MachineSeats = { id: 'vps', name: 'VPS', online: true, cores: 4, memGb: 16, gentle: false, working: 0 }
    const pc: MachineSeats = { id: 'pc', name: 'PC', online: true, cores: 6, memGb: 15, gentle: true, working: 0 }
    const priorities: Record<string, Priority> = { weevils: 'focus', site: 'normal', game: 'normal' }
    let agents: Agent[] = []
    let queue: Queued[] = []
    let bucket: Bucket | undefined
    let backoff: Partial<Record<'claude' | 'codex', Backoff>> = {}
    let n = 0
    const stats = { overLine: 0, overSeats: 0, weevilsHours: 0, started: 0, asked: 0, helpersBurst: 0, maxStartsIn10: 0, fortnights: 0, braked: 0 }
    const starts: number[] = []

    const sync = () => {
      account = rollDay({ ...account, meters: { week: { pct: pct.week, resetsAt: weekReset, read: 'live' }, five: { pct: pct.five, resetsAt: fiveReset, read: 'live' }, fable: { pct: pct.fable, resetsAt: weekReset, read: 'live' } } }, now)
      const working = agents.length
      const v = seatsOf(vps)
      vps.working = Math.min(working, v)
      pc.working = working - vps.working
    }
    const state = (mode: TempoMode): TempoState => {
      sync()
      return { mode, accounts: [account], machines: [vps, pc], bookings: agents.map((a) => a.b), bucket: bucket!, backoff, runningOn: { claude: agents.length }, now }
    }
    const totalSeats = () => seatsOf(vps) + seatsOf(pc)
    const work = (a: Agent, h: number) => {
      const m = a.b.model as ModelId
      pct.week = Math.min(100, pct.week + (rates.week[m] ?? 0) * h)
      pct.five = Math.min(100, pct.five + (rates.five[m] ?? 0) * h)
      if (m === 'fable') pct.fable = Math.min(100, pct.fable + (rates.fable.fable ?? 0) * h)
    }

    for (let f = 0; f < 36; f++) {
      stats.fortnights++
      // Each fortnight its mode: mostly Cruise and Turbo, sometimes Standby, Max or Pause.
      const mode: TempoMode = pick(['standby', 'cruise', 'cruise', 'turbo', 'turbo', 'max', 'max', 'pause'] as const)
      priorities.game = pick(['normal', 'hold', 'focus'] as const)
      const helpersAt = start + f * FORTNIGHT + Math.floor(r() * 13 * DAY)
      const end = start + (f + 1) * FORTNIGHT
      for (; now < end; now += DT) {
        if (now >= weekReset) (pct.week = 0), (pct.fable = 0), (weekReset += 7 * DAY)
        if (now >= fiveReset) (pct.five = 0), (fiveReset = now + 5 * H)
        const hour = new Date(now).getUTCHours()
        // The PC sleeps at night once nothing works on it (weevils keeps it awake while its sessions work).
        pc.online = (hour >= 7 && hour < 23) || pc.working > 0
        // The person asks for work in the day (about one request an hour), and now and then says « now ».
        if (hour >= 8 && hour < 22 && r() < DT / H) {
          const repo = pick(['weevils', 'site', 'game'])
          const kind: TaskKind = pick(['light', 'usual', 'usual', 'hard'] as const)
          queue.push({ ask: `r${++n}`, repo, since: now, kind, word: r() < 0.08 })
          stats.asked++
        }
        // The person's own session now and then (their word: past the line, never past the seats).
        if (r() < DT / (6 * H)) {
          const st = state(mode)
          const a = admit(st, { repo: 'site', kind: 'usual', word: true })
          if (a.ok) agents.push({ b: { id: `p${++n}`, repo: 'site', provider: a.provider, account: a.account, model: a.model, kind: 'usual', hours: a.hours, word: true, at: now }, left: 0.5 + r(), person: true, repo: 'site' })
        }
        // A provider error now and then: its agents halved, back one per calm quarter hour.
        if (r() < DT / (3 * DAY)) backoff = { claude: providerError(backoff.claude, agents.length, now) }
        const relaxed = relax(backoff.claude, totalSeats(), now)
        backoff = relaxed ? { claude: relaxed } : {}
        bucket = refill(bucket, mode, modeSeats(mode, totalSeats()), now)

        // The person's own work shows on the meters as it goes.
        for (const a of agents) if (a.person) work(a, DT / H)

        // The brake: agents about to cross the line stop after their step and go back to the queue.
        for (const br of brakes(state(mode), DT / MIN)) {
          const a = agents.find((x) => x.b.id === br.booking)
          if (!a) continue
          if (br.action === 'opus') {
            a.b = { ...a.b, model: 'opus' }
            continue
          }
          stats.braked++
          agents = agents.filter((x) => x !== a)
          if (a.ask) queue.push({ ...a.ask, since: now })
        }

        // An agent asks for 50 helpers at once: each goes through the same door, as a sub-agent.
        if (now <= helpersAt && helpersAt < now + DT && mode !== 'pause') {
          let got = 0
          for (let i = 0; i < 50; i++) {
            const st = state(mode)
            const a = admit(st, { repo: 'weevils', kind: 'light', word: false, parent: 'boss-agent' })
            if (!a.ok) continue
            got++
            const b: Booking = { id: `h${++n}`, repo: 'weevils', provider: a.provider, account: a.account, model: a.model, kind: 'light', hours: a.hours, word: false, parent: 'boss-agent', at: now }
            bucket = book(st, b).bucket
            agents.push({ b, left: BOOK_HOURS.light, person: false, repo: 'weevils' })
            starts.push(now)
          }
          stats.helpersBurst = Math.max(stats.helpersBurst, got)
          expect(got).toBeLessThanOrEqual(PER_REPO[mode])
        }

        // Tempo's queue: which requests start now.
        const repos: Record<string, RepoState> = {}
        for (const id of ['weevils', 'site', 'game']) {
          const running = agents.filter((a) => a.repo === id).length
          repos[id] = { priority: priorities[id], running, freeSince: running ? null : now - H }
        }
        const out = plan(state(mode), queue, repos, { newId: (q) => `${q.ask}@${now}` })
        bucket = out.state.bucket
        for (const s of out.starts) {
          const q = queue.find((x) => x.ask === s.ask)!
          queue = queue.filter((x) => x !== q)
          const b = out.state.bookings.find((x) => x.ask === s.ask && x.at === now)!
          agents.push({ b, left: BOOK_HOURS[s.kind] * (0.5 + r()), ask: q, person: false, repo: s.repo })
          stats.started++
          if (!q.word) starts.push(now)
          if (priorities[s.repo] === 'hold') expect(q.word).toBe(true)
          if (mode === 'pause') expect(q.word).toBe(true)
        }

        // Never more agents than seats.
        sync()
        if (agents.length > totalSeats()) stats.overSeats++

        // A step of weevils' work: it never takes a meter past the line.
        const h = DT / H
        let mine = 0
        for (const a of agents) {
          if (a.person) continue
          const line = (w: 'week' | 'five' | 'fable') => a.b.word ? 100 : meterLine(LINE[mode], w, account.meters[w]!, now)
          const was = { ...pct }
          work(a, h)
          mine += h
          if ((pct.week > line('week') + 1e-9 && pct.week > was.week) || (pct.five > line('five') + 1e-9 && pct.five > was.five) || (pct.fable > line('fable') + 1e-9 && pct.fable > was.fable && !a.b.word)) stats.overLine++
        }
        stats.weevilsHours += mine
        for (const a of agents) a.left -= h
        agents = agents.filter((a) => a.left > 0)
        // Count automatic starts in (now - 10 minutes, now]. Explicit starts skip the pacing limit.
        while (starts.length && starts[0] <= now - 10 * MIN) starts.shift()
        stats.maxStartsIn10 = Math.max(stats.maxStartsIn10, starts.length)
      }
    }
    expect(stats.fortnights).toBe(36)
    expect(stats.overLine).toBe(0)
    expect(stats.overSeats).toBe(0)
    // It still works: most requests start, hundreds of agent-hours are done.
    expect(stats.started).toBeGreaterThan(stats.asked * 0.6)
    expect(stats.weevilsHours).toBeGreaterThan(300)
    // 50 helpers asked at once: a handful start, the rest wait.
    expect(stats.helpersBurst).toBeGreaterThan(0)
    expect(stats.helpersBurst).toBeLessThanOrEqual(4)
    expect(stats.maxStartsIn10).toBeLessThanOrEqual(6)
    expect(TEMPO_MODES).toContain('off')
  }, 120_000)
})
