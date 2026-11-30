// What an automation brought lately, read from its runs alone: stuck after runs that did nothing, a count from its run
// cards, else what its last run said.
import { describe, expect, it } from 'vitest'
import type { AutoRun, Optimizer } from '../../shared/api.ts'
import { held, reasonOf, verdictOf } from './auto-verdict.ts'

const NOW = Date.UTC(2026, 10, 30, 12)
const H = 3_600_000
const D = 24 * H
const run = (ago: number, o: Partial<AutoRun> = {}): AutoRun => ({ at: NOW - ago, startedAt: NOW - ago - 600_000, ok: true, ...o })
const auto = (runs: AutoRun[], o: Partial<Optimizer> = {}) => ({ state: 'queued' as const, every: D, runs, ...o })

describe('verdictOf', () => {
  it('counts what its run cards count: in all, and new since the oldest run of the week', () => {
    const runs = [run(1 * H, { metrics: { new_leads: 1, total_leads: 60 } }), run(4 * H, { metrics: { new_leads: 0, total_leads: 59 } }), run(2 * D, { metrics: { new_leads: 2, total_leads: 59 } })]
    expect(verdictOf(auto(runs), NOW)).toEqual({ kind: 'count', noun: 'leads', total: 60, fresh: 3, since: NOW - 2 * D })
  })

  it('nothing new this week: since its oldest run of the week', () => {
    const runs = [run(1 * D, { metrics: { new: 0, leads: 31 } }), run(2 * D, { metrics: { new: 0, leads: 31 } }), run(8 * D, { metrics: { new: 4, leads: 27 } })]
    expect(verdictOf(auto(runs), NOW)).toEqual({ kind: 'count', noun: 'leads', total: 31, fresh: 0, since: NOW - 2 * D })
  })

  it('a number that is not a count of results (« new_commits_read ») is not taken for one', () => {
    const runs = [run(H, { note: '**Done:** today\'s marketing note is written.', metrics: { new_commits_read: 25, actions_advised: 4 } })]
    expect(verdictOf(auto(runs), NOW)).toEqual({ kind: 'said', text: 'Today\'s marketing note is written.', at: NOW - H })
  })

  it('stuck: three runs in a row that stopped on the same wall, with the reason in plain words', () => {
    const runs = [
      run(1 * D, { summary: 'Stopped at the usage check: usage still not readable from automation runs (5th run in a row)' }),
      run(3 * D, { note: 'I skipped today\'s GitHub polish and changed nothing, because I still can\'t read your subscription usage.' }),
      run(5 * D, { note: 'I didn\'t do the GitHub polish today.' }),
      run(8 * D, { note: 'I drafted 10 repo banners.' }),
    ]
    expect(verdictOf(auto(runs), NOW)).toEqual({ kind: 'stuck', runs: 3, reason: 'usage still not readable from automation runs' })
  })

  it('a weekend\'s two skips are not stuck', () => {
    const runs = [run(1 * D, { note: '**Skipped:** no market data this weekend.' }), run(2 * D, { note: '**Skipped:** markets closed.' }), run(3 * D, { note: '10 setups kept.' })]
    expect(verdictOf(auto(runs), NOW).kind).toBe('said')
  })

  it('stopped after failed runs is stuck at once, with the reason the server gave', () => {
    const runs = [run(H, { ok: false, note: 'no progress for 51 min' })]
    expect(verdictOf(auto(runs, { state: 'failed' }), NOW)).toEqual({ kind: 'stuck', runs: 1, reason: 'no progress for 51 min' })
  })

  it('no run yet', () => {
    expect(verdictOf(auto([]), NOW)).toEqual({ kind: 'none' })
  })
})

describe('reasonOf', () => {
  it('keeps what follows « because » in a long sentence, up to the next clause', () => {
    expect(reasonOf(run(H, { note: '**Stopped:** GitHub polish didn\'t run again because I still can\'t read your subscription usage, so I couldn\'t check the quota.' })))
      .toBe('I still can\'t read your subscription usage')
  })
})

describe('held', () => {
  it('reads a run that did nothing from its first words, in English or French', () => {
    expect(held(run(H, { note: 'Skipped: weekend.' }))).toBe(true)
    expect(held(run(H, { summary: 'batch skipped: v2 world missing' }))).toBe(true)
    expect(held(run(H, { note: 'Je n’ai pas pu lire ton quota.' }))).toBe(true)
    expect(held(run(H, { note: 'No new leads; vendor pages only.' }))).toBe(false)
    expect(held(run(H, { note: 'I added two themes.' }))).toBe(false)
  })
})
