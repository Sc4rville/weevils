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
import { notLiveYet, shipDue, ShipCheck, SHIP_EVERY, whatIsLeft, withoutDone, workCommits, type Shippable } from './foryou-live.ts'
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
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('what is left, from git', () => {
  it('work on a side branch waits for a merge, whatever else is there', async () => {
    expect(await whatIsLeft(dir, [side], { install: null })).toEqual({ left: 'merge', shas: [side] })
    expect((await whatIsLeft(dir, [doc, side], { install: install(base, base) })).left).toBe('merge')
  })
  it('on a branch that ships, in this install: the app not rebuilt, the server not restarted, or both', async () => {
    expect(await whatIsLeft(dir, [srv], { install: install(base, base) })).toEqual({ left: 'restart', shas: [srv] })
    expect((await whatIsLeft(dir, [app], { install: install(srv, doc) })).left).toBe('build')
    expect((await whatIsLeft(dir, [srv, app], { install: install(base, base) })).left).toBe('build+restart')
  })
  it('nothing is claimed when everything is there, for another repository, a docs change, an unknown or dropped commit, or a failing git', async () => {
    expect(await whatIsLeft(dir, [srv, app], { install: install(doc, doc) })).toEqual({ shas: [] })
    expect(await whatIsLeft(dir, [srv, app], { install: null })).toEqual({ shas: [] })
    expect(await whatIsLeft(dir, [doc], { install: install(base, base) })).toEqual({ shas: [] })
    expect(await whatIsLeft(dir, ['abcdef1234', gone], { install: null })).toEqual({ shas: [] })
    expect(await whatIsLeft(dir, [side], { install: null, git: async () => null })).toEqual({ shas: [] })
    expect(await whatIsLeft(path.join(dir, 'nowhere'), [side], { install: null })).toEqual({ shas: [] })
  })
  it('the commits are those the closing words name, then the last ones made in the folder since the session started', async () => {
    const t = (sha: string) => Number(g('show', '-s', '--format=%ct', sha)) * 1000
    const named = await workCommits(dir, Date.now() + 3_600_000, `Merged as ${side.slice(0, 8)}.`)
    expect(named).toEqual([side.slice(0, 8)])
    const own = await workCommits(dir, t(base), '')
    expect(own).toContain(srv)
    expect(own).toContain(doc)
    expect(await workCommits(path.join(dir, 'nowhere'), 0, 'nothing named')).toEqual([])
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
    expect(shipDue(item({ at: now - 4 * 86_400_000 }), now, true)).toBe(false)
    expect(shipDue(item({ ship: { at: now - SHIP_EVERY } }), now, true, 0)).toBe(false)
    const left = item({ ship: { left: 'restart', at: now - SHIP_EVERY } })
    expect(shipDue(left, now, true, 0)).toBe(true)
    expect(shipDue(left, now, false, 0)).toBe(false)
    expect(shipDue(item({ ship: { left: 'restart', at: now - 1000 } }), now, true, 0)).toBe(false)
    // Read before this server started: read again at once (a restart is what it waited for).
    expect(shipDue(item({ ship: { left: 'restart', at: now - 1000 } }), now, true, now - 500)).toBe(true)
  })
  it('a card turns plain by itself once what was left happened, and a session still at work waits', async () => {
    const check = new ShipCheck({ install: null })
    let t = Date.now()
    const cards = [item({ at: t, text: `Done: menu ${side.slice(0, 8)}.` }), item({ at: t, sessionId: 'busy' }), item({ at: t, sessionId: 'remote' })]
    const changed = vi.fn()
    const from = (id: string) => (id === 's1' ? { cwd: dir, since: Date.now() + 3_600_000 } : id === 'remote' ? null : undefined)
    await check.run(() => cards, from, { now: () => t, wanted: true, changed })
    expect(cards[0].ship).toMatchObject({ left: 'merge', shas: [side], cwd: dir })
    expect(cards[1].ship).toBeUndefined()
    expect(cards[2].ship).toEqual({ at: t })
    expect(changed).toHaveBeenCalledTimes(1)
    g('merge', '-q', '--ff-only', 'feat/menu')
    t += SHIP_EVERY
    await check.run(() => cards, from, { now: () => t, wanted: true, changed })
    expect(cards[0].ship).toEqual({ at: t })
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
    expect(withoutDone('Done is a word.')).toBe('Done is a word.')
    expect(withoutDone('The menu is done.')).toBe('The menu is done.')
  })
  it('says what is left as its title, in the reader’s language, and its outcome as its words', () => {
    const card = (): ForYouItem => ({ id: 's:s1', kind: 'session', tone: 'result', at: 0, who: 'session', title: 'Side menu', text: 'Done: the side menu opens from the left.' })
    const en = card()
    withLang('en', () => notLiveYet(en, 'restart'))
    expect(postParts(en)).toEqual({ title: 'Ready, not live yet: waits for a restart', text: 'The side menu opens from the left.' })
    const fr = card()
    withLang('fr', () => notLiveYet(fr, 'merge'))
    expect(postParts(fr).title).toBe('Prêt, pas encore fusionné')
    const media: ForYouItem = { id: 'v:1', kind: 'media', tone: 'result', at: 0, who: 'session', title: 'Done: the new menu', text: '' }
    withLang('en', () => notLiveYet(media, 'build'))
    expect(postParts(media)).toEqual({ title: 'Ready, not live yet: waits for a rebuild of the app', text: 'The new menu' })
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
      await vi.waitFor(() => expect(card()?.lead).toBe('Ready, not merged yet'))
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
