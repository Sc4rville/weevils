// The person's own changes, set aside by an update, brought back by their own agent (server/reapply.ts, docs/updates.md
// « The person's own changes are kept »): tried by itself once per set-aside, in a copy of weevils' checkout (never the
// checkout, never a worktree of it), with a brief that hands the branch to `weevils-update --take`.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { autoReapply, clearOldCopies, COPY_KEEP_MS, memoFile, readMemo, reapplyDue, reapplyOf, SETTLE_MS, startReapply, type ReapplyDeps } from './reapply.ts'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-reapply-'))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))
const gitEnv = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, env: { ...process.env, ...gitEnv }, encoding: 'utf8' }).trim()

/** weevils' checkout after an update that set the person's change aside: c1 + « my v » parked, HEAD on c2. */
function checkout() {
  const home = fs.mkdtempSync(path.join(root, 'home-'))
  const dir = path.join(home, 'weevils')
  fs.mkdirSync(dir)
  git(dir, 'init', '-q', '-b', 'main')
  const commit = (file: string, text: string, msg: string) => { fs.writeFileSync(path.join(dir, file), text); git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', msg); return git(dir, 'rev-parse', 'HEAD') }
  const c1 = commit('v', '1', 'c1')
  commit('v', 'mine', 'my v')
  git(dir, 'branch', 'weevils-kept/2026-12-07-100000')
  git(dir, 'reset', '-q', '--hard', c1)
  const c2 = commit('v', '2', 'c2')
  const state: Record<string, string> = { last_outcome: 'set-aside', kept_branch: 'weevils-kept/2026-12-07-100000', kept_at: '1796600000', kept_base: c1, kept_title: 'my v', blocked: '', current_sha: c2 }
  return { home, dir, dataDir: path.join(home, 'data'), state, c1, c2 }
}
const env = { WEEVILS_UPDATE_MODE: 'auto' } as NodeJS.ProcessEnv
const NOW = 1796700000000

describe('when the agent tries by itself', () => {
  const fresh = { last_outcome: 'set-aside', kept_branch: 'weevils-kept/2026-12-07-100000', kept_at: '1796600000', blocked: '' }
  const at = { env, now: NOW, upSince: NOW - SETTLE_MS, memo: null }
  it('once an update parked the changes and the new version has settled', () => {
    expect(reapplyDue(fresh, at)).toBe(true)
    expect(reapplyDue(fresh, { ...at, upSince: NOW - 60_000 })).toBe(false)
  })
  it('never twice for the same set-aside; again for a new one', () => {
    const memo = { key: 'weevils-kept/2026-12-07-100000@1796600000', at: NOW - 1000, auto: true }
    expect(reapplyDue(fresh, { ...at, memo })).toBe(false)
    expect(reapplyDue({ ...fresh, kept_at: '1796690000' }, { ...at, memo })).toBe(true)
  })
  it('never when the person said no, updates are off, or the copy is being worked on; a failed try or a « Go back » waits for a tap', () => {
    expect(reapplyDue(fresh, { ...at, env: { ...env, WEEVILS_REAPPLY: '0' } })).toBe(false)
    expect(reapplyDue(fresh, { ...at, env: { WEEVILS_UPDATE_MODE: 'off' } })).toBe(false)
    expect(reapplyDue(fresh, { ...at, env: { WEEVILS_AUTO_UPDATE: '0' } })).toBe(false)
    expect(reapplyDue({ ...fresh, blocked: 'worktree' }, at)).toBe(false)
    expect(reapplyDue({ ...fresh, kept_branch: 'weevils-reapply/2026-12-07-110000', last_outcome: 'reapply-failed' }, at)).toBe(false)
    expect(reapplyDue({ ...fresh, last_outcome: 'went-back' }, at)).toBe(false)
  })
})

describe('the agent at work', () => {
  let c: ReturnType<typeof checkout>
  let started: { cwd: string; title: string; text: string }[]
  const deps = (over: Partial<ReapplyDeps> = {}): ReapplyDeps => ({
    dir: c.dir, dataDir: c.dataDir, state: c.state, version: '0.4', updater: '/home/x/.local/bin/weevils-update',
    start: async (cwd, title, text) => (started.push({ cwd, title, text }), { id: `s${started.length}` }), now: NOW, ...over,
  })
  beforeEach(() => {
    c = checkout()
    started = []
  })

  it('works in a clone at the version installed, on its own branch, the parked branch at hand; the checkout untouched', async () => {
    const r = await startReapply(deps(), true)
    expect(r).toMatchObject({ ok: true, session: 's1', branch: 'weevils-reapply/2026-12-08-032000' })
    const cwd = started[0].cwd
    expect(cwd).toBe(path.join(c.dataDir, 'reapply', '2026-12-08-032000'))
    expect(git(cwd, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('weevils-reapply/2026-12-08-032000')
    expect(git(cwd, 'rev-parse', 'HEAD')).toBe(c.c2)
    expect(git(cwd, 'log', '--format=%s', `${c.c1}..weevils-kept/2026-12-07-100000`)).toBe('my v')
    expect(git(cwd, 'remote', 'get-url', 'origin')).toBe(c.dir)
    // Not a worktree of the checkout: an update would take that for a copy being worked on, and wait.
    expect(git(c.dir, 'worktree', 'list').split('\n')).toHaveLength(1)
    expect(git(c.dir, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('main')
    expect(readMemo(memoFile(c.dataDir))).toMatchObject({ key: 'weevils-kept/2026-12-07-100000@1796600000', session: 's1', auto: true })
  })
  it('its brief: their commits and intent, both sides kept on a conflict, the look in their own layer, checks, then push and --take', async () => {
    await startReapply(deps(), true)
    const { title, text } = started[0]
    expect(title).toBe('Bring back your own changes')
    expect(text).toContain('weevils 0.4 without them')
    expect(text).toMatch(/- [0-9a-f]{7} my v/)
    expect(text).toContain(`git cherry-pick ${c.c1.slice(0, 7)}..weevils-kept/2026-12-07-100000`)
    expect(text).toContain('keep both')
    expect(text).toContain('a security fix least of all')
    expect(text).toContain('~/.config/weevils/custom/style.css')
    expect(text).toContain('npm run typecheck')
    expect(text).toContain('git push -q origin weevils-reapply/2026-12-08-032000')
    expect(text).toContain('/home/x/.local/bin/weevils-update --take weevils-reapply/2026-12-08-032000')
  })
  it('by itself at most once per set-aside, even when the start fails; a tap can always try again', async () => {
    const auto = (over: Partial<ReapplyDeps> = {}) => autoReapply({ ...deps(over), env, upSince: NOW - SETTLE_MS })
    expect(await auto({ start: async () => { throw new Error('no engine connected') } })).toBe(false)
    expect(started).toHaveLength(0)
    expect(fs.readdirSync(path.join(c.dataDir, 'reapply'))).toEqual([])
    expect(await auto()).toBe(false)
    expect(started).toHaveLength(0)
    // « Reapply my changes »: by hand, the same work.
    expect(await startReapply(deps({ now: NOW + 60_000 }), false)).toMatchObject({ ok: true })
    expect(started).toHaveLength(1)
    // A new set-aside (a later update): one more try by itself.
    c.state.kept_at = '1796690000'
    expect(await auto({ now: NOW + 120_000 })).toBe(true)
    expect(started).toHaveLength(2)
  })
  it('nothing parked, or the parked branch gone: nothing starts', async () => {
    expect(await startReapply(deps({ state: { ...c.state, kept_branch: '' } }), false)).toEqual({ ok: false, error: 'nothing_kept' })
    expect(await startReapply(deps({ state: { ...c.state, kept_branch: 'weevils-kept/gone' } }), false)).toEqual({ ok: false, error: 'branch_gone' })
    expect(await startReapply(deps({ state: { ...c.state, blocked: 'worktree' } }), false)).toEqual({ ok: false, error: 'working_copy' })
    expect(started).toHaveLength(0)
  })
  it('the agents\' copies go after a day', async () => {
    await startReapply(deps(), true)
    const copy = started[0].cwd
    clearOldCopies(c.dataDir, Date.now())
    expect(fs.existsSync(copy)).toBe(true)
    clearOldCopies(c.dataDir, Date.now() + COPY_KEEP_MS + 60_000)
    expect(fs.existsSync(copy)).toBe(false)
  })
})

describe('what Settings → Version says of it', () => {
  const s = { kept_branch: 'weevils-kept/2026-12-07-100000', kept_at: '1796600000', blocked: '' }
  const memo = { key: 'weevils-kept/2026-12-07-100000@1796600000', at: NOW, session: 's1', auto: true }
  it('an agent at it now, the tap otherwise, nothing to tap on a copy being worked on', () => {
    expect(reapplyOf(s, memo, (id) => id === 's1')).toEqual({ state: 'working', session: 's1' })
    expect(reapplyOf(s, memo, () => false)).toEqual({ state: 'ready' })
    expect(reapplyOf(s, null, () => true)).toEqual({ state: 'ready' })
    expect(reapplyOf({ ...s, kept_branch: 'weevils-reapply/x', kept_at: '1796700000' }, memo, () => true)).toEqual({ state: 'ready' })
    expect(reapplyOf({ ...s, blocked: 'branch' }, memo, () => true)).toEqual({ state: 'blocked' })
    expect(reapplyOf({ kept_branch: '', kept_at: '' }, memo, () => true)).toBeUndefined()
  })
})
