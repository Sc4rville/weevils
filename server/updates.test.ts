// What Settings → Version reads (update.json, written by weevils-update) and the taps it starts (docs/updates.md).
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DATA_DIR } from './config.ts'
import os from 'node:os'
import path from 'node:path'
import { channelFrom, installReport, isUpdateOp, modeFrom, request, stuckNotice, stuckOf, updateInfo, updateOp, versionBrief, watchUpdater } from './updates.ts'

const A = 'a'.repeat(40), B = 'b'.repeat(40), C = 'c'.repeat(40)
const info = (state: Record<string, string>, env: NodeJS.ProcessEnv = {}, now = 0) => updateInfo({ state: () => state, env, dir: '/nonexistent', now: () => now, installed: false, upSince: 0 })

describe('updates: what the app shows', () => {
  it('the mode: WEEVILS_UPDATE_MODE, else the older on/off setting, else auto', () => {
    expect(modeFrom({})).toBe('auto')
    expect(modeFrom({ WEEVILS_AUTO_UPDATE: '0' })).toBe('off')
    expect(modeFrom({ WEEVILS_UPDATE_MODE: 'ask', WEEVILS_AUTO_UPDATE: '0' })).toBe('ask')
    expect(modeFrom({ WEEVILS_UPDATE_MODE: 'nonsense' })).toBe('auto')
    expect(channelFrom({})).toBe('stable')
    expect(channelFrom({ WEEVILS_CHANNEL: 'edge' })).toBe('edge')
  })
  it('current, previous and a version waiting in ask mode', () => {
    const i = info({ current_sha: B, current_version: 'v0.4.0', previous_sha: A, previous_version: 'v0.3.0', previous_head: A, ready_sha: C, ready_version: 'v0.5.0' }, { WEEVILS_UPDATE_MODE: 'ask' })
    expect(i.current).toEqual({ sha: B, version: 'v0.4.0' })
    expect(i.previous).toEqual({ sha: A, version: 'v0.3.0' })
    expect(i.ready).toEqual({ sha: C, version: 'v0.5.0' })
    expect(versionBrief(i)).toEqual({ label: '0.4', ready: true })
  })
  it('nothing to go back to without the head kept; « ready » only in ask mode', () => {
    const i = info({ current_sha: B, previous_sha: A, ready_sha: C })
    expect(i.previous).toBeNull()
    expect(i.ready).toBeNull()
    expect(versionBrief(i)).toEqual({ label: 'bbbbbbb' })
  })
  it('why updates wait, a change set aside, the last outcome', () => {
    const i = info({ current_sha: B, blocked: 'worktree', kept_branch: 'weevils-kept/x', kept_title: 'my colours', kept_at: '100', last_outcome: 'rolled-back', last_at: '200', last_to: C })
    expect(i.blocked).toBe('worktree')
    expect(i.kept).toEqual({ branch: 'weevils-kept/x', title: 'my colours', at: 100_000 })
    expect(i.last).toEqual({ outcome: 'rolled-back', at: 200_000, to: { sha: C } })
  })
  it('changes set aside: where bringing them back stands, only while some are parked; « brought back » as an outcome', () => {
    const parked = { kept_branch: 'weevils-kept/2026-12-07-100000', kept_title: 'my v', kept_at: '1796600000', last_outcome: 'set-aside', last_at: '1796600000' }
    const reapply = () => ({ state: 'working' as const, session: 's1' })
    expect(updateInfo({ state: () => parked, env: {}, dir: '/nonexistent', now: () => 0, installed: false, upSince: 0, reapply }).reapply).toEqual({ state: 'working', session: 's1' })
    const back = { last_outcome: 'reapplied', last_at: '1796700000' }
    const i = updateInfo({ state: () => back, env: {}, dir: '/nonexistent', now: () => 0, installed: false, upSince: 0, reapply })
    expect(i.reapply).toBeUndefined()
    expect(i.last).toMatchObject({ outcome: 'reapplied', at: 1796700000000 })
    expect(info({ last_outcome: 'reapply-failed', last_at: '1796700000' }).last?.outcome).toBe('reapply-failed')
  })
  it('« Go back » with nothing before, or on a working copy: refused, nothing started', () => {
    let kicked = 0
    const kick = { service: () => { kicked++; return true }, detached: () => { kicked++ } }
    expect(request('previous', kick, info({ current_sha: B }))).toEqual({ ok: false, error: 'no_previous' })
    expect(request('now', kick, info({ current_sha: B, blocked: 'branch' }))).toEqual({ ok: false, error: 'working_copy' })
    expect(kicked).toBe(0)
  })
  it('« Update now »: a request file for the updater, then its service (or a detached run when there is none)', () => {
    const calls: string[] = []
    const r = request('now', { service: () => { calls.push('service'); return false }, detached: () => { calls.push('detached') } }, info({ current_sha: B }))
    expect(r).toEqual({ ok: true })
    expect(calls).toEqual(['service', 'detached'])
    expect(fs.readFileSync(`${DATA_DIR}/update.request`, 'utf8')).toBe('now\n')
    expect(updateInfo({ state: () => ({ current_sha: B }), env: {}, dir: '/nonexistent' }).request).toBe('now')
    fs.rmSync(`${DATA_DIR}/update.request`)
  })
})

// ---------------------------------------------------------------- never stuck in silence (2026-12-07)
const H = 3_600_000, D = 24 * H
const sec = (ms: number) => String(Math.floor(ms / 1000))
describe('updates: an install that stops getting new versions says so', () => {
  const T = 100 * D
  const on = { installed: true, upSince: 0 }
  it('a stop counts once it lasted: a day for most, three for versions that do not start, two for agents always busy', () => {
    expect(stuckOf({ checked_at: sec(T), problem: 'unreachable', problem_since: sec(T - 23 * H) }, 'auto', T, on)).toBeUndefined()
    expect(stuckOf({ checked_at: sec(T), problem: 'unreachable', problem_since: sec(T - 25 * H) }, 'auto', T, on)).toEqual({ why: 'unreachable', since: T - 25 * H })
    expect(stuckOf({ checked_at: sec(T), problem: 'failed', problem_since: sec(T - 2 * D) }, 'auto', T, on)).toBeUndefined()
    expect(stuckOf({ checked_at: sec(T), problem: 'failed', problem_since: sec(T - 4 * D) }, 'auto', T, on)?.why).toBe('failed')
    expect(stuckOf({ checked_at: sec(T), busy_since: sec(T - 47 * H) }, 'auto', T, on)).toBeUndefined()
    expect(stuckOf({ checked_at: sec(T), busy_since: sec(T - 49 * H) }, 'auto', T, on)?.why).toBe('busy')
  })
  it('no update check for six hours on a real install: its timer stopped; a dev checkout is never judged', () => {
    expect(stuckOf({ checked_at: sec(T - 7 * H) }, 'auto', T, on)).toEqual({ why: 'no-check', since: T - 7 * H })
    expect(stuckOf({}, 'auto', T, { installed: true, upSince: T - 7 * H })).toEqual({ why: 'no-check', since: T - 7 * H })
    expect(stuckOf({}, 'auto', T, { installed: false, upSince: 0 })).toBeUndefined()
  })
  it('updates turned off, or a copy being worked on: a choice, never « stuck »', () => {
    expect(stuckOf({ problem: 'unreachable', problem_since: '1' }, 'off', T, on)).toBeUndefined()
    expect(stuckOf({ blocked: 'worktree', checked_at: '1' }, 'auto', T, on)).toBeUndefined()
  })
  it('the report for the relay: the version and how updates go, nothing of the person\'s; WEEVILS_LINK_REPORT=0 keeps it here', () => {
    const fine = info({ current_sha: B, current_version: 'v0.4.0', checked_at: sec(T), updated_at: sec(T - D) }, {}, T)
    expect(installReport(fine, {})).toEqual({ version: 'v0.4.0', channel: 'stable', mode: 'auto', state: 'ok', updatedAt: T - D, checkedAt: T })
    const stuck = { ...fine, stuck: { why: 'busy' as const, since: T - 3 * D } }
    expect(installReport(stuck, {})).toMatchObject({ state: 'stuck', why: 'busy', since: T - 3 * D })
    expect(installReport(info({ current_sha: B, blocked: 'branch' }), {})).toMatchObject({ version: B, state: 'blocked', why: 'branch' })
    expect(installReport(info({ current_sha: B }, { WEEVILS_UPDATE_MODE: 'off' }), {})).toMatchObject({ state: 'off', mode: 'off' })
    expect(installReport(fine, { WEEVILS_LINK_REPORT: '0' })).toBeNull()
  })
  it('weevilsd starts the update check itself when its timer has not run for two hours, at most once an hour', () => {
    const kicks: string[] = []
    const kick = { service: () => (kicks.push('service'), false), detached: () => void kicks.push('detached') }
    const memo = { lastKick: 0 }
    const w = (now: number, checked: number, installed = true, env: NodeJS.ProcessEnv = {}) => watchUpdater({ now, kick, installed, env, memo, upSince: 0, state: () => ({ checked_at: sec(checked) }) })
    expect(w(T, T - H)).toBe(false)
    expect(w(T, T - 3 * H)).toBe(true)
    expect(kicks).toEqual(['service', 'detached'])
    expect(w(T + 30 * 60_000, T - 3 * H)).toBe(false)
    expect(w(T + 2 * H, T - 3 * H)).toBe(true)
    expect(w(T + 9 * H, T - 3 * H, false)).toBe(false)
    expect(w(T + 9 * H, T - 3 * H, true, { WEEVILS_UPDATE_MODE: 'off' })).toBe(false)
  })
  it('one calm line in « for you » per stuck episode, opening Settings → Version', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wv-stuck-')), 'update-stuck.json')
    const stuck = { ...info({ current_sha: B }), stuck: { why: 'busy' as const, since: T - 3 * D } }
    const card = stuckNotice({ info: stuck, file })
    expect(card).toMatchObject({ kind: 'boss', who: 'weevils', tone: 'neutral', open: { page: 'version' } })
    expect(card!.text).toMatch(/agents/)
    expect(stuckNotice({ info: stuck, file })).toBeNull()
    expect(stuckNotice({ info: { ...stuck, stuck: { why: 'no-check', since: T } }, file })).not.toBeNull()
    expect(stuckNotice({ info: info({ current_sha: B }), file })).toBeNull()
  })
  it('held back by the person\'s own changes: after a day, one post saying so, with « update and keep » and « update without them »', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wv-stuck-')), 'update-stuck.json')
    const state = { current_sha: B, checked_at: sec(T), problem: 'own-changes', problem_since: sec(T - 2 * H) }
    // Not yet a day: nothing in For you.
    const early = updateInfo({ state: () => state, env: {}, dir: '/nonexistent', now: () => T, installed: true, upSince: 0 })
    expect(early.stuck).toBeUndefined()
    expect(stuckNotice({ info: early, file })).toBeNull()
    const late = updateInfo({ state: () => ({ ...state, checked_at: sec(T + D) }), env: {}, dir: '/nonexistent', now: () => T + D, installed: true, upSince: 0 })
    expect(late.stuck).toMatchObject({ why: 'own-changes' })
    const card = stuckNotice({ info: late, file })!
    expect(card).toMatchObject({ kind: 'boss', who: 'weevils', tone: 'neutral', title: 'Updates are paused because of your changes', open: { page: 'version' } })
    expect(card.text).toMatch(/Nothing is lost/)
    expect(card.actions).toEqual([
      expect.objectContaining({ label: 'Update and keep my changes', op: 'update:keep' }),
      expect.objectContaining({ label: 'Update without my changes', op: 'update:drop' }),
    ])
    // Once per episode.
    expect(stuckNotice({ info: late, file })).toBeNull()
  })
  it('its taps leave the same request as Settings (keep, drop), refused on a copy being worked on', () => {
    const calls: string[] = []
    const kick = { service: () => { calls.push('service'); return true }, detached: () => { calls.push('detached') } }
    expect(isUpdateOp('update:keep') && isUpdateOp('update:drop') && !isUpdateOp('stop:s1')).toBe(true)
    updateOp('update:drop', kick, info({ current_sha: B }))
    expect(fs.readFileSync(`${DATA_DIR}/update.request`, 'utf8')).toBe('drop\n')
    expect(updateInfo({ state: () => ({ current_sha: B }), env: {}, dir: '/nonexistent' }).request).toBe('now')
    updateOp('update:keep', kick, info({ current_sha: B }))
    expect(fs.readFileSync(`${DATA_DIR}/update.request`, 'utf8')).toBe('keep\n')
    expect(calls).toEqual(['service', 'service'])
    fs.rmSync(`${DATA_DIR}/update.request`)
    expect(() => updateOp('update:keep', kick, info({ current_sha: B, blocked: 'worktree' }))).toThrow(/Settings → Version/)
    expect(() => updateOp('update:other', kick, info({ current_sha: B }))).toThrow()
    expect(calls).toHaveLength(2)
  })
})
