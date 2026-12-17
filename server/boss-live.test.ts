import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { isSmallTalk, liveDigest, nowLine, recentTail, resultsDigest, turnWeight } from './boss-live.ts'
import type { ResultLine } from '../shared/results.ts'
import { BossTurns, LIGHT_TURN } from './boss-turns.ts'

const NOW = Date.UTC(2026, 10, 24, 17, 5)
const session = (id: string, over: Record<string, unknown> = {}) => ({ id, projectId: 'p1', machineId: 'vps', tool: 'claude', title: `Title ${id}`, status: 'done', lastActivityAt: NOW - 60_000, cwd: '/x', ...over })
const snap = (sessions: ReturnType<typeof session>[]) => ({
  sessions, projects: [{ id: 'p1', name: 'my-app' }], machines: [{ id: 'vps', name: 'vps', online: true }, { id: 'pc', name: 'pc', online: false, away: { why: 'link', since: NOW - 20 * 60_000 } }],
}) as unknown as Parameters<typeof liveDigest>[0]

describe("the live part of weevboss's turn", () => {
  it('says the date and time in the given zone', () => {
    expect(nowLine(NOW, 'Europe/Paris')).toMatch(/^Tuesday 24 November 2026, 18:05 Paris time \(Europe\/Paris, UTC\+1\)/)
  })

  it('lists machines and sessions with their state, cut ones first, then newest', () => {
    const d = liveDigest(snap([
      session('aaaaaaaa11', { status: 'working', now: 'runs the tests', lastActivityAt: NOW - 5 * 60_000 }),
      session('bbbbbbbb22', { status: 'interrupted', interrupted: { reason: 'limit' }, lastActivityAt: NOW - 3 * 3600_000 }),
      session('cccccccc33', { status: 'needs_user' }),
    ]), NOW, undefined, 'Europe/Paris')
    expect(d).toContain('Tuesday 24 November 2026, 18:05 Paris time')
    expect(d).toContain('vps (this one), pc (offline, last answered 20 min ago)')
    const rows = d.split('\n').filter((l) => l.startsWith('- '))
    expect(rows.map((r) => r.slice(2, 10))).toEqual(['bbbbbbbb', 'cccccccc', 'aaaaaaaa'])
    expect(rows[2]).toBe('- aaaaaaaa my-app · claude @vps · working · Title aaaaaaaa11 · runs the tests · 5 min ago')
    expect(rows[0]).toContain('cut (limit)')
  })

  it('leaves out old finished sessions, archived ones and what the caller skips', () => {
    const d = liveDigest(snap([
      session('old00000', { lastActivityAt: NOW - 2 * 86400_000 }),
      session('arch0000', { archived: true }),
      session('turn0000'),
      session('bg000000', { lastActivityAt: NOW - 2 * 86400_000, background: 1 }),
      session('keep0000'),
    ]), NOW, (s) => s.id === 'turn0000')
    expect(d).not.toMatch(/old00000|arch0000|turn0000/)
    expect(d).toContain('bg000000')
    expect(d).toContain('keep0000')
  })

  it("says where a session's result lives, so the words naming it link to it: its newest post's link, else its page", () => {
    const d = liveDigest({ ...snap([session('land0000'), session('page0000'), session('none0000')]), pageBand: [{ slug: 'notes', title: 'My notes', kind: 'preview', path: '/p/preview/notes', session: 'page0000' }] } as unknown as Parameters<typeof liveDigest>[0],
      NOW, undefined, undefined, new Map([['land0000', { url: 'https://landing.example.com/c', label: 'the [new] landing' }]]))
    const row = (id: string) => d.split('\n').find((l) => l.includes(id)) ?? ''
    expect(row('land0000')).toContain('its result lives at [the new landing](https://landing.example.com/c)')
    expect(row('page0000')).toContain('its result lives at [My notes](/p/preview/notes)')
    expect(row('none0000')).not.toContain('lives at')
  })

  it('caps the list and says how to see the rest', () => {
    const d = liveDigest(snap(Array.from({ length: 30 }, (_, i) => session(`s${String(i).padStart(7, '0')}`, { status: 'working' }))), NOW)
    expect(d.split('\n').filter((l) => l.startsWith('- '))).toHaveLength(24)
    expect(d).toContain('(6 more: weevils sessions all)')
  })
})

describe('small talk', () => {
  it('is a few words with no link, path, id or number', () => {
    for (const t of ['yo', 'ok', 'merci !', 'on est quel jour', 'ok vas-y', 'What day is it?', 'Oui, merci 👍', "c'est bon"]) expect([t, isSmallTalk(t)]).toEqual([t, true])
    for (const t of ['', '/model opus', 'look at https://example.com', 'relance 873a024f', 'merge PR 152', 'fix the menu then deploy it to the shop please', 'a'.repeat(41), 'what now?', 'on en est où', 'and kusaila?', 'yes merge it']) expect([t, isSmallTalk(t)]).toEqual([t, false])
  })

  it("runs at low effort with the same model, and the live part reaches the turn's hidden block", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'boss-live-'))
    const turns = new BossTurns(async () => '{}', path.join(dir, 'boss'), path.join(dir, 't'), 20_000)
    turns.choose('opus', 'high')
    turns.enqueue('yo ⟦weevils — Explicit app locale: English (en).⟧')
    const a = await turns.prepare({ id: 't1', claude: ['claude'], memory: '', instructions: '# weevboss', live: 'right now: Tuesday' })
    expect(a.fast).toBe(true)
    expect(a.command[a.command.indexOf('--effort') + 1]).toBe('low')
    expect(a.command[a.command.indexOf('--model') + 1]).toBe('opus')
    expect(fs.readFileSync(path.join(dir, 'boss', 'turns', 't1.txt'), 'utf8')).toMatch(/^yo ⟦weevils — Explicit app locale: English \(en\)\. — right now: Tuesday/)
    turns.started(a)
    turns.enqueue('send the menu fix to my-app and tell me when it is live')
    const b = await turns.prepare({ id: 't2', claude: ['claude'], memory: '', instructions: '# weevboss' })
    expect(b.fast).toBeUndefined()
    expect(b.command[b.command.indexOf('--effort') + 1]).toBe('high')
  })

  it('weighs each message by rule: a greeting is chat, a go-ahead is ack, anything with a task is full', () => {
    for (const t of ['hi', 'Yo !', 'salut ça va ?', 'merci beaucoup', 'thanks a lot', 'mdr', 'trop bien', 'bonne nuit', 'on est quel jour', 'How are you doing']) expect([t, turnWeight(t)]).toEqual([t, 'chat'])
    for (const t of ['ok', 'ok vas-y', 'oui merci', "c'est bon", 'yes', 'nope', '👍', 'go']) expect([t, turnWeight(t)]).toEqual([t, 'ack'])
    for (const t of ['', '?', 'hi, what is running?', 'salut tu peux relancer le build', 'yes merge it', 'c koi npm', 'pk ça rep pas', 'hey 873a024f', 'merci, et la PR 152 ?', 'quoi de neuf']) expect([t, turnWeight(t)]).toEqual([t, 'full'])
  })

  it('a light turn keeps the last exchanges, a whole message at least, cut on a message line', () => {
    const lines = Array.from({ length: 40 }, (_, i) => `[a1b2c3${String(i).padStart(2, '0')}] 10:${String(i).padStart(2, '0')} you: ${'word '.repeat(60)}`)
    const all = lines.join('\n')
    const tail = recentTail(all, 2000)
    expect(tail.length).toBeLessThanOrEqual(2000)
    expect(tail.startsWith('[a1b2c3')).toBe(true)
    expect(all.endsWith(tail)).toBe(true)
    expect(recentTail('short', 2000)).toBe('short')
    const long = `[a1b2c3d4] 10:00 you: ${'x'.repeat(5000)}`
    expect(recentTail(`[a1b2c3d0] 09:59 boss: hi\n${long}`, 2000)).toBe(long.slice(0, 2000))
  })

  it('a greeting runs on a slim context (no ledger, the last exchanges), a go-ahead keeps everything; both switch a turn started ahead to low', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'boss-live-'))
    const turns = new BossTurns(async () => '{}', path.join(dir, 'boss'), path.join(dir, 't'), 20_000)
    turns.choose('opus', 'high')
    const ledger = '## Open requests (3 open)\n- r1 make the landing page'
    turns.enqueue('salut ça va ?')
    const chat = await turns.prepare({ id: 'c1', claude: ['claude'], memory: '', instructions: '# weevboss', live: 'right now: Tuesday', ledger })
    expect(chat).toMatchObject({ fast: true, weight: 'chat', liveEffort: 'low' })
    expect(chat.prompt).toContain(LIGHT_TURN)
    expect(chat.prompt).not.toContain('Open requests')
    expect(chat.command[chat.command.indexOf('--effort') + 1]).toBe('low')
    turns.started(chat)
    turns.enqueue('ok vas-y')
    const ack = await turns.prepare({ id: 'c2', claude: ['claude'], memory: '', instructions: '# weevboss', live: 'right now: Tuesday', ledger })
    expect(ack).toMatchObject({ fast: true, weight: 'ack', liveEffort: 'low' })
    expect(ack.prompt).toContain('Open requests')
    expect(ack.prompt).not.toContain(LIGHT_TURN)
    turns.started(ack)
    turns.enqueue('relaunch the landing page build on kusaila')
    const full = await turns.prepare({ id: 'c3', claude: ['claude'], memory: '', instructions: '# weevboss', live: 'right now: Tuesday', ledger })
    expect(full.fast).toBeUndefined()
    expect(full.liveEffort).toBeUndefined()
    expect(full.prompt).toContain('Open requests')
    expect(full.command[full.command.indexOf('--effort') + 1]).toBe('high')
  })
})

describe('results the person has not seen', () => {
  const now = Date.UTC(2026, 11, 17, 21, 0)
  const line = (over: Partial<ResultLine>): ResultLine => ({ id: 's:abc', title: 'Jump physics', state: 'done', at: now - 3 * 60_000, seen: false, ...over })
  it('nothing unseen: nothing said', () => expect(resultsDigest([], now)).toBe(''))
  it('one line each with its For you id, where it stands and how to bring it back; at most a dozen', () => {
    const out = resultsDigest([line({ project: 'myshop', text: 'Double jump added.' }), line({ id: 'b:1', title: 'Pick a server', state: 'waiting', at: now - 2 * 3600_000 })], now)
    expect(out).toContain('NOT seen yet (2')
    expect(out).toContain('```results')
    expect(out).toContain('- s:abc · done · 3 min ago · myshop · Jump physics — Double jump added.')
    expect(out).toContain('- b:1 · waits on them · 2 h ago · Pick a server')
    // A title cut from its own text is said once.
    expect(resultsDigest([line({ id: 'd:1', title: 'No new support mails since 14 December. There is no record of t', text: 'No new support mails since 14 December. There is no record of the 15 or 16 checks.' })], now)).toContain('- d:1 · done · 3 min ago · No new support mails since 14 December. There is no record of the 15 or 16 checks.')
    const many = resultsDigest(Array.from({ length: 15 }, (_, i) => line({ id: `s:${i}` })), now)
    expect(many.split('\n').filter((l) => l.startsWith('- '))).toHaveLength(12)
    expect(many).toContain('(3 more: weevils results)')
  })
})
