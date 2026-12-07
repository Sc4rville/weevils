// Scrolling back past what the app holds (server/older.ts): pages of a thread before its oldest message shown, and a
// session's file read whole once its live window was cut, with the ids the live store gives.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Message } from '../shared/api.ts'
import { beforeOf, pageBefore } from './older.ts'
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
