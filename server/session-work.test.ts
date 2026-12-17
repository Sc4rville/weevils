import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Message, Session } from '../shared/api.ts'
import type { Install } from './landed.ts'
import { gitSteps, landing, newestWork, SessionWork } from './session-work.ts'

const ev = (at: number, command: string, output: string): Message => ({ id: `e${at}`, role: 'event', text: 'Bash', at, toolDetails: { calls: [{ name: 'Bash' }], commands: [command], output } })

describe('gitSteps', () => {
  it('a commit that failed on the identity, then the push that could not log in (a machine with no GitHub access)', () => {
    const steps = gitSteps([
      ev(1, "git add a && git commit -q -F - <<'EOF'\nfix: x\nEOF\ngit push -q origin next; git log -1 --format=%h",
        "*** Please tell me who you are.\n\nfatal: unable to auto-detect email address (got 'me@box.(none)')\nfatal: could not read Username for 'https://github.com': No such device or address\n7625383b"),
      ev(2, 'git -c user.name=A -c user.email=a@b commit -q -F - <<\'EOF\'\nfix: x\nEOF\ngit log -1 --format=%h', '978b9b52\nposted'),
    ])
    expect(steps).toEqual([
      { kind: 'push', at: 1, ok: false, target: 'next', error: "could not read Username for 'https://github.com': No such device or address" },
      { kind: 'commit', at: 2, ok: true, ids: ['978b9b52'] },
    ])
  })
  it('a push that went says where, and its new tip; a refused one says why', () => {
    const [ok, refused, quiet, bg] = gitSteps([
      ev(1, 'git push public HEAD:next', 'To https://github.com/x/y.git\n   e461bdec..b97b38bf  HEAD -> next'),
      ev(2, 'git push -u origin feat/x', ' ! [remote rejected] feat/x -> feat/x (refusing to allow an OAuth App to create or update workflow)\nerror: failed to push some refs to \'https://github.com/x/y.git\''),
      ev(3, 'git push -q public HEAD:next', ''),
      ev(4, 'for i in 1 2 3; do git push -q origin next && break; sleep 10; done', 'Command running in background with ID: b1. You will be notified when it completes'),
    ])
    expect(ok).toEqual({ kind: 'push', at: 1, ok: true, target: 'next', tip: 'b97b38bf' })
    expect(refused).toMatchObject({ ok: false, target: 'feat/x' })
    expect(refused.error).toMatch(/remote rejected/)
    expect(quiet).toMatchObject({ ok: true, target: 'next' })
    expect(bg.ok).toBeUndefined()
  })
  it('a commit line names its id; words about git in other commands are not steps', () => {
    const steps = gitSteps([
      ev(1, 'git commit -m "feat: y"', '[next 1a2b3c4d] feat: y\n 2 files changed'),
      ev(2, 'grep -n "git push" server/auto-merge.ts', 'server/auto-merge.ts:12: git push'),
      ev(3, 'git commit --dry-run', ''),
      ev(4, 'git commit -m x', 'nothing to commit, working tree clean'),
    ])
    expect(steps).toEqual([{ kind: 'commit', at: 1, ok: true, ids: ['1a2b3c4d'] }])
    // A quiet commit and a log of the last few: only the newest is its own.
    expect(gitSteps([ev(1, 'git commit -qm x && git log --oneline -3', '0894a2af x\n60da7a20 older\n3c57df8c older')])[0].ids).toEqual(['0894a2af'])
    expect(gitSteps([ev(1, 'git commit -m "feat: y"', '[next 1a2b3c4d] feat: y')], 1)).toEqual([])
  })
})

// A repository like weevils': next ships; an install that runs an older server.
let dir = ''
let remote = ''
const g = (...a: string[]) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim()
const commit = (f: string, msg: string) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), msg); g('add', '-A'); g('commit', '-q', '-m', msg); return g('rev-parse', 'HEAD') }
let base = '', srv = '', local = ''
let install: Install
beforeAll(() => {
  remote = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-work-remote-'))
  execFileSync('git', ['init', '-q', '--bare', remote])
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-work-'))
  g('init', '-q', '-b', 'next'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't')
  fs.writeFileSync(path.join(dir, '.gitignore'), 'dist/\nnext/dist/\n')
  base = commit('README.md', 'base')
  g('remote', 'add', 'origin', remote)
  srv = commit('server/core.ts', 'server change')
  g('push', '-q', 'origin', 'next')
  local = commit('server/x.ts', 'made here, pushed nowhere')
  g('checkout', '-q', '-b', 'side')
  for (const d of ['dist', 'next/dist']) { fs.mkdirSync(path.join(dir, d), { recursive: true }); fs.writeFileSync(path.join(dir, d, 'build.json'), JSON.stringify({ commit: srv })) }
  install = { root: dir, builds: [path.join(dir, 'dist'), path.join(dir, 'next', 'dist')], serverCommit: base }
})
afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(remote, { recursive: true, force: true }) })

describe('landing', () => {
  it('on next, but the running server does not have it: not live, the restart is what is left', async () => {
    const l = await landing({ cwd: dir, local: true }, srv.slice(0, 8), { install, now: 5 })
    expect(l).toMatchObject({ id: srv.slice(0, 8), known: true, on: 'next', install: true, missing: ['server'], pushed: true })
    expect(l.notHere).toBeUndefined()
  })
  it('a commit of this machine no remote holds is pushed nowhere', async () => {
    const l = await landing({ cwd: dir, local: true }, local.slice(0, 8), { install: { ...install, serverCommit: local } })
    expect(l).toMatchObject({ on: 'next', pushed: false })
  })
  it('another machine\'s commit this repository never saw is unknown', async () => {
    expect(await landing({ cwd: '/elsewhere', local: false }, 'abcdef12', { install })).toMatchObject({ known: false })
  })
})

describe('SessionWork', () => {
  const session = (over: Partial<Session> = {}): Session => ({ id: 's1', projectId: 'p', repo: null, machineId: 'other', tool: 'claude', title: 't', status: 'idle', cwd: '/elsewhere', openedAt: 0, lastActivityAt: 10, workStartedAt: null, origin: 'weevils', controllable: true, live: true, hasScreen: true, subagents: [], background: 0, messageCount: 1, queued: 0, ...over })
  it('reads a thread once it moved, keeps the steps, and the newest work is the pushed tip', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-work-store-'))
    let s = session()
    let msgs: Message[] = [ev(5, 'git commit -m a', '[next 11aa22bb] a'), ev(6, 'git push -q origin next', "fatal: could not read Username for 'https://github.com'")]
    let reads = 0
    const work = new SessionWork({ sessions: () => [s], detail: async () => { reads++; return { session: s, messages: msgs } }, machine: 'here' }, tmp, { install, now: () => 100 })
    await work.refresh()
    expect(work.get('s1')).toMatchObject({ commits: [{ at: 5, ids: ['11aa22bb'] }], push: { at: 6, ok: false, target: 'next' }, scanned: 6 })
    expect(work.get('s1')?.land).toMatchObject({ id: '11aa22bb', known: false })
    await work.refresh()
    expect(reads).toBe(1)
    s = session({ lastActivityAt: 20 })
    msgs = [...msgs, ev(7, 'git push public HEAD:next', '   11aa22bb..33cc44dd  HEAD -> next')]
    await work.refresh()
    expect(reads).toBe(2)
    const r = work.get('s1')!
    expect(r.push).toMatchObject({ ok: true, tip: '33cc44dd' })
    expect(r.commits).toHaveLength(1)
    expect(newestWork(r)).toBe('33cc44dd')
    // A thread that does not come is tried again later, never held for.
    const slow = new SessionWork({ sessions: () => [session({ id: 's2' })], detail: () => new Promise(() => {}), machine: 'here' }, tmp, { install, now: () => 100, wait: 50 })
    const t0 = Date.now()
    await slow.refresh().catch(() => undefined)
    expect(slow.get('s2')).toBeUndefined()
    expect(Date.now() - t0).toBeLessThan(5_000)
    // Kept across a restart of the server.
    expect(new SessionWork({ sessions: () => [], detail: async () => undefined, machine: 'here' }, tmp).get('s1')?.push?.tip).toBe('33cc44dd')
    fs.rmSync(tmp, { recursive: true, force: true })
  })
})
