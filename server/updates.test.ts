// What Settings → Version reads (update.json, written by weevils-update) and the taps it starts (docs/updates.md).
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DATA_DIR } from './config.ts'
import { channelFrom, modeFrom, request, updateInfo, versionBrief } from './updates.ts'

const A = 'a'.repeat(40), B = 'b'.repeat(40), C = 'c'.repeat(40)
const info = (state: Record<string, string>, env: NodeJS.ProcessEnv = {}) => updateInfo({ state: () => state, env, dir: '/nonexistent', now: () => 0 })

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
