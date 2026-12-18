// « Done » only when it is live (server/foryou-live.ts): what is left of a session's work, read from git (a real
// throwaway repository, an install played by build.json files and a server commit), and the card as read meanwhile.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Message, Session, Snapshot } from '../shared/api.ts'
import type { ForYouItem } from '../shared/foryou.ts'
import { postParts, TITLE_MAX } from '../shared/foryou-format.ts'
import { ForYou } from './foryou.ts'
import { withoutDone } from '../shared/run-line.ts'
import { leftOf, notLiveYet, shipDue, ShipCheck, SHIP_EVERY, MAX_COMMITS, whatIsLeft, workCommits, type Shippable } from './foryou-live.ts'
import { withLang } from './i18n.ts'
import LM from './i18n/foryou-live.ts'
import type { Install } from './landed.ts'

// The repository lives in the system's temporary folder, which the stream takes for a probe's: not here.
vi.mock('./scratch.ts', () => ({ isScratchDir: () => false }))

let dir = ''
const g = (...a: string[]) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim()
const put = (f: string, t: string) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t) }
const commit = (f: string, msg: string) => { put(f, msg); g('add', '-A'); g('commit', '-q', '-m', msg); return g('rev-parse', 'HEAD') }
let base = '', side = '', srv = '', app = '', doc = '', gone = ''
const install = (build: string, server: string): Install => {
  for (const d of ['dist', 'next/dist']) put(`${d}/build.json`, JSON.stringify({ commit: build }))
  return { root: dir, builds: [path.join(dir, 'dist'), path.join(dir, 'next', 'dist')], serverCommit: server }
}

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-ship-'))
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 'alex@example.com'); g('config', 'user.name', 'alex')
  fs.writeFileSync(path.join(dir, '.gitignore'), 'dist/\nnext/dist/\n')
  base = commit('README.md', 'base')
  g('checkout', '-q', '-b', 'next')
  srv = commit('server/core.ts', 'server change')
  app = commit('src/ui/menu.tsx', 'app change')
  doc = commit('docs/menu.md', 'docs change')
  g('checkout', '-q', '-b', 'feat/menu')
  side = commit('src/ui/side.tsx', 'side work')
  // A commit rebased away: no branch holds it any more.
  gone = commit('src/ui/old.tsx', 'old try')
  g('reset', '-q', '--hard', 'HEAD~1')
  g('checkout', '-q', 'next')
})
afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true })
  fs.rmSync(`${dir}-wt`, { recursive: true, force: true })
})

describe('what is left, from git', () => {
  it('work on a side branch waits for a merge, whatever else is there, and every commit still waiting is kept', async () => {
    expect(await whatIsLeft(dir, [side], { install: null })).toMatchObject({ left: 'merge', shas: [side], running: false })
    expect((await whatIsLeft(dir, [doc, side], { install: install(base, base) })).left).toBe('merge')
    // Read again after the merge, the one waiting for a restart is still there.
    expect(await whatIsLeft(dir, [srv, side], { install: install(base, base) })).toMatchObject({ left: 'merge', shas: [srv, side], running: false })
  })
  it('a branch merged by its content (a squash) or pushed (merged on the host, perhaps) waits for nothing', async () => {
    g('checkout', '-q', '-b', 'feat/squash')
    const w = commit('src/ui/squash.tsx', 'squashed work')
    g('checkout', '-q', 'next')
    try {
      expect((await whatIsLeft(dir, [w], { install: null })).left).toBe('merge')
      g('merge', '-q', '--squash', 'feat/squash'); g('commit', '-q', '-m', 'squash')
      expect(await whatIsLeft(dir, [w], { install: null })).toMatchObject({ running: false })
      g('reset', '-q', '--hard', doc)
      g('update-ref', 'refs/remotes/origin/feat/squash', w)
      expect(await whatIsLeft(dir, [w], { install: null })).toMatchObject({ running: false })
    } finally {
      g('reset', '-q', '--hard', doc)
      g('update-ref', '-d', 'refs/remotes/origin/feat/squash')
      g('branch', '-q', '-D', 'feat/squash')
    }
  })
  it('on a branch that ships, in this install: the app not rebuilt, the server not restarted, or both', async () => {
    expect(await whatIsLeft(dir, [srv], { install: install(base, base) })).toMatchObject({ left: 'restart', shas: [srv], running: false })
    expect((await whatIsLeft(dir, [app], { install: install(srv, doc) })).left).toBe('build')
    expect((await whatIsLeft(dir, [srv, app], { install: install(base, base) })).left).toBe('build+restart')
  })
  it('a commit rebased onto the branch that ships is read as the commit it became there', async () => {
    g('checkout', '-q', '-b', 'feat/rebased', base)
    const before = commit('server/late.ts', 'late server work')
    g('checkout', '-q', 'next')
    try {
      // Still only on its side branch: a merge is left.
      expect((await whatIsLeft(dir, [before], { install: install(doc, doc) })).left).toBe('merge')
      g('cherry-pick', before)
      const after = g('rev-parse', 'HEAD')
      expect(after).not.toBe(before)
      // In by its content under a new id: what is left is what that commit waits for.
      expect(await whatIsLeft(dir, [before], { install: install(doc, doc) })).toMatchObject({ left: 'restart', shas: [after], running: false })
      expect(await whatIsLeft(dir, [before], { install: install(after, after) })).toMatchObject({ running: true, shas: [after] })
      // The side branch gone (a rebase leaves the old commit on no branch): the same.
      g('branch', '-q', '-D', 'feat/rebased')
      expect((await whatIsLeft(dir, [before], { install: install(doc, doc) })).left).toBe('restart')
    } finally {
      g('reset', '-q', '--hard', doc)
      if (g('branch', '--list', 'feat/rebased')) g('branch', '-q', '-D', 'feat/rebased')
    }
  })
  it('nothing is claimed when everything is there, for another repository, a docs change, an unknown or dropped commit, or a failing git', async () => {
    expect(await whatIsLeft(dir, [srv, app], { install: install(doc, doc) })).toMatchObject({ running: true, shas: [srv, app], components: {app:true,server:true} })
    expect(await whatIsLeft(dir, [srv, app], { install: null })).toMatchObject({ running: false })
    expect(await whatIsLeft(dir, [doc], { install: install(base, base) })).toMatchObject({ running: false })
    expect(await whatIsLeft(dir, ['abcdef1234', gone], { install: null })).toMatchObject({ running: false })
    expect(await whatIsLeft(dir, [side], { install: null, git: async () => null })).toMatchObject({ running: false })
    expect(await whatIsLeft(path.join(dir, 'nowhere'), [side], { install: null })).toMatchObject({ running: false })
  })
  it('the commits are those the closing words name, then those made during the session where only it works', async () => {
    const t = (sha: string) => Number(g('show', '-s', '--format=%ct', sha)) * 1000
    const life = { since: t(base), until: Date.now(), alone: true }
    expect(await workCommits(dir, `Merged as ${side.slice(0, 8)}.`, life)).toEqual([side.slice(0, 8)])
    // The main checkout holds what others merge into it: only the words count there.
    expect(await workCommits(dir, '', life)).toEqual([])
    // A linked worktree of its own: its commits of the session's life, never one made after its card.
    const wt = `${dir}-wt`
    g('worktree', 'add', '-q', '-b', 'feat/own', wt, 'next')
    try {
      const own = execFileSync('git', ['-C', wt, 'log', '--format=%H'], { encoding: 'utf8' }).trim().split('\n')
      expect(await workCommits(wt, '', life)).toEqual(own)
      expect(await workCommits(wt, '', { ...life, alone: false })).toEqual([])
      expect(await workCommits(wt, '', { ...life, since: 0, until: t(base) - 120_000 })).toEqual([])
    } finally {
      g('worktree', 'remove', '--force', wt)
      g('branch', '-q', '-D', 'feat/own')
    }
    // Those made in the repository while one of its own commands wrote to git, whatever the folder and the branch
    // (git's own record), within its life and up to its card; a commit of another moment is not its.
    put('src/ui/quiet.tsx', 'quiet work'); g('add', '-A')
    const then = Date.UTC(2020, 0, 2, 3, 4, 5)
    execFileSync('git', ['-C', dir, 'commit', '-q', '-m', 'quiet work'], { env: { ...process.env, GIT_COMMITTER_DATE: `${then / 1000} +0000` } })
    const quiet = g('rev-parse', 'HEAD')
    g('reset', '-q', '--hard', doc)
    const span = { since: then - 3_600_000, until: then + 3_600_000, alone: true }
    // Reset away since: no branch holds it, git's record still does.
    expect(await workCommits(dir, '', { ...span, writes: [{ from: then - 800, to: then + 800 }] })).toEqual([quiet])
    expect(await workCommits(dir, '', {
      ...span, writes: [{ from: then - 800, to: then + 800 }],
      messages: [{ at: then - 800, toolDetails: { commands: ['git commit -m quiet'], output: `[next ${quiet.slice(0, 8)}] quiet` } }],
    })).toEqual([quiet])
    expect(await workCommits(dir, '', { ...span, writes: [{ from: then - 9_000_000, to: then - 8_000_000 }] })).toEqual([])
    expect(await workCommits(dir, '', { ...span, until: then - 3_000_000, writes: [{ from: then - 800, to: then + 800 }] })).toEqual([])
    expect(await workCommits(path.join(dir, 'nowhere'), 'nothing named', life)).toEqual([])
  })
})

const item = (over: Partial<Shippable> = {}): Shippable => ({ kind: 'session', tone: 'result', at: 1_000_000, sessionId: 's1', text: 'Done: the menu.', ...over })

describe('when a card is read', () => {
  const now = 1_000_000 + 60_000
  it('a recent session result (or the picture it posted) is read once; then again only while something is left and For you is looked at', () => {
    expect(shipDue(item(), now, false)).toBe(true)
    expect(shipDue(item({ kind: 'media' }), now, false)).toBe(true)
    expect(shipDue(item({ tone: 'question' }), now, true)).toBe(false)
    expect(shipDue(item({ sessionId: undefined }), now, true)).toBe(false)
    expect(shipDue(item({ gone: true }), now, true)).toBe(false)
    expect(shipDue(item({ at: now - 4 * 86_400_000 }), now, true)).toBe(true)
    expect(shipDue(item({ ship: { at: now - SHIP_EVERY } }), now, true, 0)).toBe(true)
    const left = item({ ship: { left: 'restart', at: now - SHIP_EVERY } })
    expect(shipDue(left, now, true, 0)).toBe(true)
    expect(shipDue(left, now, false, 0)).toBe(false)
    expect(shipDue(item({ ship: { left: 'restart', at: now - 1000 } }), now, true, 0)).toBe(false)
    // Read before this server started: read again at once (a restart is what it waited for).
    expect(shipDue(item({ ship: { left: 'restart', at: now - 1000 } }), now, true, now - 500)).toBe(true)
  })
  it('a card no longer read says nothing of what was left (it could be stale)', () => {
    const left = item({ ship: { left: 'merge', at: 1_000_000 } })
    expect(leftOf(left, now)).toBe('merge')
    expect(leftOf(left, 1_000_000 + 4 * 86_400_000)).toBe('merge')
  })
  it('a card turns plain by itself once what was left happened, and a session still at work waits', async () => {
    const check = new ShipCheck({ install: null })
    let t = Date.now()
    const cards = [item({ at: t, text: `Done: menu ${side.slice(0, 8)}.` }), item({ at: t, sessionId: 'busy' }), item({ at: t, sessionId: 'remote' })]
    const changed = vi.fn()
    const from = (id: string) => (id === 's1' ? { cwd: dir, since: Date.now() + 3_600_000, alone: true } : id === 'remote' ? null : undefined)
    await check.run(() => cards, from, { now: () => t, wanted: true, changed })
    expect(cards[0].ship).toMatchObject({ left: 'merge', shas: [side], cwd: dir })
    expect(cards[1].ship).toBeUndefined()
    expect(cards[2].ship).toMatchObject({ at: t })
    expect(changed).toHaveBeenCalledTimes(1)
    g('merge', '-q', '--ff-only', 'feat/menu')
    t += SHIP_EVERY
    await check.run(() => cards, from, { now: () => t, wanted: true, changed })
    expect(cards[0].ship).toMatchObject({ at: t, shas: [side], running: false })
    expect(changed).toHaveBeenCalledTimes(2)
    g('reset', '-q', '--hard', doc)
  })
})

describe('the card while something is left', () => {
  it('drops the « Done » label, in any of its forms', () => {
    expect(withoutDone('Done: the menu works.')).toBe('The menu works.')
    expect(withoutDone('**Done:** the menu works.')).toBe('The menu works.')
    expect(withoutDone('Fait : le menu marche.')).toBe('Le menu marche.')
    expect(withoutDone('C’est fait : le menu marche.')).toBe('Le menu marche.')
    expect(withoutDone('Terminé. Ouvre pour lire ce qui a été fait.')).toBe('Ouvre pour lire ce qui a été fait.')
    expect(withoutDone('Done.')).toBe('')
    expect(withoutDone('Done is a word.')).toBe('Done is a word.')
    expect(withoutDone('The menu is done.')).toBe('The menu is done.')
  })
  it('says what is left as its title, in the reader’s language, and its outcome as its words', () => {
    const card = (): ForYouItem => ({ id: 's:s1', kind: 'session', tone: 'result', at: 0, who: 'session', title: 'Side menu', text: 'Done: the side menu opens from the left.' })
    const en = card()
    withLang('en', () => notLiveYet(en, 'restart'))
    expect(postParts(en)).toEqual({ title: 'Being prepared', text: 'The side menu opens from the left.' })
    const fr = card()
    withLang('fr', () => notLiveYet(fr, 'merge'))
    expect(postParts(fr).title).toBe('Intégration en attente')
    const media: ForYouItem = { id: 'v:1', kind: 'media', tone: 'result', at: 0, who: 'session', title: 'Done: the new menu', text: '' }
    withLang('en', () => notLiveYet(media, 'build'))
    expect(postParts(media)).toEqual({ title: 'Being prepared', text: 'The new menu' })
    // Words that were only the label: the title alone, never « Done. » under it.
    const bare: ForYouItem = { ...card(), text: 'Done.', body: '**Done.**' }
    withLang('en', () => notLiveYet(bare, 'merge'))
    expect(postParts(bare)).toEqual({ title: 'Awaiting integration', text: '' })
    expect(bare.body).toBeUndefined()
    for (const l of ['en', 'fr'] as const) for (const line of Object.values(LM[l])) expect(line.length).toBeLessThanOrEqual(TITLE_MAX)
  })
})

describe('in the stream', () => {
  it('a session that says « Done » for work still on a side branch: its card says it is not merged, then plain once merged', async () => {
    const data = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-ship-data-'))
    let t = Date.now()
    const s = { id: 's1', projectId: 'shop-app', repo: 'shop-app', machineId: 'test', tool: 'claude', title: 'Side menu', status: 'idle', cwd: dir, openedAt: Date.now() + 3_600_000, lastActivityAt: Date.now(), origin: 'weevils', controllable: true, live: true, hasScreen: true, messageCount: 2, lastMessage: '' } as unknown as Session
    const snap = { machines: [{ id: 'test', name: 'box', online: true }], sessions: [s], projects: [{ id: 'shop-app', name: 'shop-app' }], optimizers: [], conversationCounts: { pending: 0 } } as unknown as Snapshot
    const words: Message = { id: 'm1', role: 'assistant', text: `**Done:** the side menu opens from the left (${side.slice(0, 8)}).`, at: Date.now() }
    const host = { snapshot: () => snap, bump: () => {}, detailAny: async () => ({ session: s, messages: [words] }), send: async () => ({ id: '' }), sendMain: async () => ({ id: '' }), resume: async () => ({ id: '' }), close: async () => ({}), orchestratorId: null }
    const fy = new ForYou(host as never, { file: path.join(data, 'foryou.json'), dataDir: path.join(data, 'own'), machineId: 'test', later: () => {}, now: () => t })
    const card = () => fy.feed(undefined, 'en').items.find((i) => i.id === 's:s1')
    try {
      fy.sessionTurn(s, 'result')
      await vi.waitFor(() => expect(card()?.lead).toBe('Awaiting integration'), { timeout: 10_000 })
      expect(card()!.text).toBe('The side menu opens from the left.')
      // Merged: read again five minutes later while For you is looked at, the card is a plain result, still unseen once.
      g('merge', '-q', '--ff-only', 'feat/menu')
      t += SHIP_EVERY
      card()
      await fy.checkShipped()
      expect(card()!.lead).toBeUndefined()
      expect(card()!.seen).toBeUndefined()
    } finally {
      g('reset', '-q', '--hard', doc)
      fs.rmSync(data, { recursive: true, force: true })
    }
  })
})

it('a split app/server result stays pending until the affected server revision is running, then detects rollback', async () => {
 expect(await whatIsLeft(dir,[app,srv],{install:install(doc,base)})).toMatchObject({left:'restart',running:false,components:{app:true,server:false}})
 expect(await whatIsLeft(dir,[app,srv],{install:install(doc,doc)})).toMatchObject({running:true,components:{app:true,server:true}})
 expect(await whatIsLeft(dir,[app,srv],{install:install(base,doc)})).toMatchObject({left:'build',running:false,components:{app:false,server:true}})
})

it('separates a served Next feature from Git integration, the classic build and the server', async () => {
  g('checkout', '-q', '-b', 'feature/next-only', base)
  try {
    put('src/i18n/rows.ts', 'export const label = "Rows"')
    const rows = commit('next/src/rows.ts', "import { label } from '../../src/i18n/rows.ts'")
    const testOnly = commit('server/example.test.ts', 'test only')
    g('checkout', '-q', 'next')
    const current = install(base, base)
    put('next/dist/build.json', JSON.stringify({ commit: testOnly }))
    const result = await whatIsLeft(dir, [rows, testOnly], { install: current })
    expect(result.running).toBe(true)
    expect(result.components).toEqual({ app: true, next: true })
    expect((await whatIsLeft(dir, [rows], { install: null })).left).toBe('merge')
    expect(await whatIsLeft(dir, [rows, srv], { install: current })).toMatchObject({
      running: false, components: { next: true, server: false }, left: 'restart',
    })
    // An older Next build cannot borrow the newer classic commit.
    put('next/dist/build.json', JSON.stringify({ commit: base }))
    put('dist/build.json', JSON.stringify({ commit: testOnly }))
    expect((await whatIsLeft(dir, [rows], { install: current })).running).toBe(false)
    expect((await whatIsLeft(dir, [testOnly], { install: current })).running).toBe(false)
  } finally {
    g('checkout', '-q', 'next')
    g('branch', '-q', '-D', 'feature/next-only')
  }
})

it('uses the producing command’s Git receipt when concurrent commits share its time window', async () => {
  const at = Number(g('show', '-s', '--format=%ct', app)) * 1000
  const message: Message = { role: 'event', id: 'tool', text: '', at, toolDetails: {
    commands: ['git commit -m menu'], kinds: [], commandsTruncated: false, output: `[feature/menu ${app.slice(0, 8)}] menu`,
  } }
  const span = { since: 0, until: Date.now(), alone: false, writes: [{ from: at, to: at + 1000 }], messages: [message] }
  expect(await workCommits(dir, `Server also mentioned: ${srv}`, span)).toEqual([app])
})

describe('all commits confirmed by one command', () => {
  const receipt = (sha: string) => `[next ${sha.slice(0, 8)}] change`
  const spanFor = (output: string, extra: Partial<NonNullable<Message['toolDetails']>> = {}) => {
    const at = Number(g('show', '-s', '--format=%ct', base)) * 1000
    const until = Date.now()
    const commands = ['git commit -m interface && git commit -m backend']
    return { since: at, until, alone: false, writes: [{ from: at, to: until }], messages: [{ at, toolDetails: { commands, output, ...extra } }] }
  }

  it('checks both A and B, including when a legacy cache retained only A', async () => {
    const before = g('rev-parse', 'HEAD')
    try {
      const first = commit('src/ui/one.ts', 'interface')
      const second = commit('server/two.ts', 'backend')
      const span = spanFor([receipt(first), 'one file changed', receipt(second), receipt(first)].join('\r\n'))
      const commits = await workCommits(dir, first, span)
      expect(commits).toEqual([first, second])
      const current = install(first, first)
      const check = new ShipCheck({ install: current })
      const card = item({ at: span.until, ship: { at: 1, cwd: dir, shas: [first], scoped: true, running: true } })
      const run = (now: number) => check.run(() => [card], () => ({ ...span, cwd: dir }), { now: () => now, wanted: true, changed: vi.fn() })
      await run(span.until)
      expect(card.ship).toMatchObject({ running: false, shas: commits, left: 'restart', components: { app: true, server: false } })
      current.serverCommit = second
      await run(span.until + SHIP_EVERY)
      expect(card.ship).toMatchObject({ running: true, shas: commits, components: { app: true, server: true } })
    } finally { g('reset', '-q', '--hard', before) }
  })

  it('rejects an ambiguous prefix, a confirmation from another window and an oversized set', async () => {
    const ids = Array.from({ length: MAX_COMMITS + 1 }, (_, n) => n.toString(16).padStart(8, '0') + 'a'.repeat(32))
    const output = ids.slice(0, 2).map(receipt).join('\n')
    const span = spanFor(output)
    const at = span.since / 1000
    const history = (list: string[]) => async () => list.map(id => id + ' ' + at).join('\n')
    expect(await workCommits(dir, '', span, history([...ids, ids[1].slice(0, 8) + 'b'.repeat(32)]))).toEqual([])
    expect(await workCommits(dir, '', spanFor(ids.map(receipt).join('\n')), history(ids))).toEqual([])
    const later = { from: span.until + 10000, to: span.until + 11000 }
    const separate = { ...span, writes: [...span.writes, later], until: later.to, messages: [
      ...span.messages, { at: later.from, toolDetails: { commands: ['git commit -m later'], output: receipt(ids[2]) } },
    ] }
    expect(await workCommits(dir, '', separate, history(ids))).toEqual([])
  })

  it('refreshes the same card after revalidating an old positive with complete proof', async () => {
    const span = spanFor(receipt(app), { commands: ['git commit -m menu'] })
    const card = item({ at: span.until, ship: { at: 1, scoped: true, cwd: dir, shas: [app], running: true, components: { classic: true, next: true, app: true } } })
    const check = new ShipCheck({ install: install(app, app) })
    const changed = vi.fn()
    await check.run(() => [card], () => ({ ...span, cwd: dir }), { now: Date.now, wanted: true, changed })
    expect(card.ship?.running).toBe(true)
    expect(changed).toHaveBeenCalledOnce()
  })

  it('does not renew a legacy positive when the original transcript is unavailable', async () => {
    const card = item({ ship: { at: 1, scoped: true, cwd: dir, shas: [app], running: true } })
    const check = new ShipCheck({ install: install(app, app) })
    await check.run(() => [card], () => undefined, { now: Date.now, wanted: true, changed: vi.fn() })
    expect(card.ship?.running).not.toBe(true)
    expect(card.ship?.components).toBeUndefined()
  })

  it('cannot certify a subset when the other receipt is missing, unresolved or truncated', async () => {
    const good = receipt(app)
    const both = good + '\n' + receipt(srv)
    for (const span of [spanFor(good), spanFor(good + '\n[next deadbeef] unknown'), spanFor(both, { outputTruncated: true }), spanFor(both, { commandsTruncated: true })]) {
      expect(await workCommits(dir, app, span)).toEqual([])
    }
  })
})
