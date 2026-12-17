// Scrolling back past what the app holds (server/older.ts): pages of a thread before its oldest message shown, and a
// session's file read whole once its live window was cut, with the ids the live store gives.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Message } from '../shared/api.ts'
import { beforeOf, bossPage, pageBefore, type BossArchive } from './older.ts'
import { TranscriptStore } from './transcripts.ts'

const msg = (id: string, at: number, role: Message['role'] = 'assistant'): Message => ({ id, role, text: id, at })

describe('pageBefore', () => {
  const list = [msg('a', 1, 'user'), msg('s1', 2, 'event'), msg('b', 3), msg('c', 4, 'user'), msg('s2', 5, 'event'), msg('d', 6), msg('e', 7)]
  it('brings the read messages just before the given one, with the steps between them', () => {
    expect(pageBefore(list, { id: 'd' }, 2)).toEqual({ messages: [list[2], list[3], list[4]], more: true })
    expect(pageBefore(list, { id: 'b' }, 2)).toEqual({ messages: [list[0], list[1]], more: false })
  })
  it('finds its place by time when the id is not known here, and gives nothing for an unknown place', () => {
    expect(pageBefore(list, { id: 'zz', at: 6 }, 1).messages.map((m) => m.id)).toEqual(['c', 's2'])
    expect(pageBefore(list, { at: 100 }, 1).messages.map((m) => m.id)).toEqual(['e'])
    expect(pageBefore(list, { id: 'zz' }, 3)).toEqual({ messages: [], more: false })
  })
  it('reads its place from the query', () => {
    expect(beforeOf(new URLSearchParams('before=m-1&at=1700'))).toEqual({ id: 'm-1', at: 1700 })
    expect(beforeOf(new URLSearchParams('at=nope'))).toEqual({})
  })
})

describe('bossPage', () => {
  const DAY = 86400_000
  // The turns still followed: the last three days, a reply every hour. Before them, only weevils' own words (setup,
  // the devil's), one a day for sixty days: enough to fill a page by themselves.
  const now = 100 * DAY
  const followed = [
    ...Array.from({ length: 60 }, (_, i) => msg(`setup-${i}`, now - (70 - i) * DAY)),
    ...Array.from({ length: 72 }, (_, i) => msg(`turn-${i}`, now - 3 * DAY + i * 3600_000, i % 2 ? 'assistant' : 'user')),
  ].sort((a, b) => a.at - b.at)
  // The turns no longer followed: every hour of the ten days before.
  const files = Array.from({ length: 240 }, (_, i) => msg(`old-${i}`, now - 13 * DAY + i * 3600_000, i % 2 ? 'assistant' : 'user'))
  const archive = (): BossArchive & { reads: number } => {
    const a = {
      reads: 0,
      newest: files.at(-1)!.at,
      read: (end: number) => {
        a.reads++
        return { messages: files.filter((m) => m.at < end), left: 0 }
      },
    }
    return a
  }

  it('takes in the turns no longer followed as soon as the page reaches their days, never only the sparse words of weevils', () => {
    const first = followed.find((m) => m.id === 'turn-0')!
    const page = bossPage(followed, { id: first.id, at: first.at }, archive(), 40)
    expect(page.messages).toHaveLength(40)
    // The hour before, and the 39 before it: every turn of those days, the setup words of the time among them.
    expect(page.messages.at(-1)!.id).toBe('old-239')
    expect(page.messages.filter((m) => m.id.startsWith('old-'))).toHaveLength(40)
    expect(page.more).toBe(true)
  })

  it('keeps reading back page after page, day after day, to the first turn', () => {
    let before = followed.find((m) => m.id === 'turn-0')!
    const a = archive()
    const seen: string[] = []
    for (let i = 0; i < 20; i++) {
      const page = bossPage(followed, { id: before.id, at: before.at }, a, 40)
      seen.unshift(...page.messages.map((m) => m.id))
      if (!page.more || !page.messages.length) break
      before = page.messages[0]
    }
    // Every archived turn, once, and the setup words older than all of them.
    expect(seen.filter((id) => id.startsWith('old-'))).toEqual(files.map((m) => m.id))
    expect(new Set(seen).size).toBe(seen.length)
    expect(seen[0]).toBe('setup-0')
  })

  it('leaves the archive closed while the page is newer than every file in it', () => {
    const last = followed.at(-1)!
    const a = archive()
    const page = bossPage(followed, { id: last.id, at: last.at }, a, 40)
    expect(page.messages.every((m) => m.id.startsWith('turn-'))).toBe(true)
    expect(a.reads).toBe(0)
  })

  it('without turns kept in files (a Codex weevboss), the followed thread alone', () => {
    const first = followed.find((m) => m.id === 'turn-0')!
    expect(bossPage(followed, { id: first.id, at: first.at }, null, 40)).toEqual(pageBefore(followed, { id: first.id, at: first.at }, 40))
  })
})

describe('TranscriptStore.older', () => {
  let root: string
  let store: TranscriptStore
  const ID = '0b6c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c2d'
  const iso = (ms: number) => new Date(ms).toISOString()
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-older-'))
    store = new TranscriptStore(path.join(root, 'claude'), path.join(root, 'codex'), 3 * 86400_000)
  })
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

  it('reads a long conversation whole for what came before its live window, with the same ids', () => {
    const now = Date.now()
    const T0 = now - 3600_000
    const lines: unknown[] = []
    // 300 exchanges: a question, a tool step, an answer (900 messages, the live window keeps 400).
    for (let i = 0; i < 300; i++) {
      const at = T0 + i * 10_000
      lines.push({ type: 'user', uuid: `u-${i}`, timestamp: iso(at), cwd: '/home/u/projects/demo', message: { role: 'user', content: `question ${i}` } })
      lines.push({ type: 'assistant', uuid: `t-${i}`, timestamp: iso(at + 1000), message: { id: `mt-${i}`, role: 'assistant', model: 'claude-x', content: [{ type: 'tool_use', id: `tool-${i}`, name: 'Bash', input: { command: 'ls' } }] } })
      lines.push({ type: 'assistant', uuid: `a-${i}`, timestamp: iso(at + 2000), message: { id: `ma-${i}`, role: 'assistant', model: 'claude-x', content: [{ type: 'text', text: `answer ${i}` }] } })
    }
    const file = path.join(root, 'claude', '-home-u-projects-demo', `${ID}.jsonl`)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\n')
    store.scan(now)
    const live = store.get(ID)!.messages
    expect(live).toHaveLength(400)
    const page = store.older(ID, { id: live[0].id, at: live[0].at }, 40)!
    expect(page.more).toBe(true)
    expect(page.messages.filter((m) => m.role !== 'event')).toHaveLength(40)
    // Right before the live window, nothing skipped, nothing twice.
    expect(page.messages.at(-1)!.at).toBeLessThanOrEqual(live[0].at)
    expect(page.messages.some((m) => live.some((l) => l.id === m.id))).toBe(false)
    // The live window's messages keep their ids in the whole read: the next page starts where this one did.
    const all = [...page.messages, ...live]
    const next = store.older(ID, { id: all[0].id, at: all[0].at }, 1000)!
    expect(next.more).toBe(false)
    expect(next.messages[0].text).toBe('question 0')
    const said = [...next.messages, ...all].filter((m) => m.role !== 'event').map((m) => m.text)
    expect(said).toHaveLength(600)
    expect(new Set(said).size).toBe(600)
  })

  it('a conversation never cut has nothing older than its first message', () => {
    const now = Date.now()
    const file = path.join(root, 'claude', '-home-u-projects-demo', `${ID}.jsonl`)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify({ type: 'user', uuid: 'u-1', timestamp: iso(now - 1000), cwd: '/home/u/projects/demo', message: { role: 'user', content: 'hello' } }) + '\n')
    store.scan(now)
    expect(store.older(ID, { id: 'u-1', at: now - 1000 })).toEqual({ messages: [], more: false })
    expect(store.older('nope', {})).toBeUndefined()
  })
})
