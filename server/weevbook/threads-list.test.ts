// The weevbook page's list and the opening of a saved chat (Threads.lines, list, events), over a real weevbook: the
// list follows the refs that moved, the search finds what was said, and a read never waits for the lock.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { EventDraft } from './journal.ts'
import type { HubSync } from './hub.ts'
import { Weevbook } from './store.ts'
import { Threads, listAnnouncer } from './threads.ts'

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'weevbook-list-'))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const rg = (() => {
  try {
    execFileSync('rg', ['--version'])
    return true
  } catch {
    return false
  }
})()

let n = 0
const eid = () => `01M7HSBBM0${String(++n).padStart(16, '0')}`
const at = (s = 0) => new Date(Date.parse('2026-11-16T09:00:00Z') + s * 1000).toISOString()
const A = '01M7HSBBM02XDK5FKDXG64FE62'
const B = '01M7HSBBM12XDK5FKDXG64FE62'
const C = '01M7HSBBM22XDK5FKDXG64FE62'
const opening = (id: string, title: string, s = 0): EventDraft[] => [
  { id: eid(), at: at(s), leg: null, type: 'meta', thread: id, project: 'shop', title },
  { id: eid(), at: at(s), leg: 'L1', type: 'leg.start', engine: 'claude:abc123@laptop', session: `s-${id}`, cwd: '/home/alex/projects/shop', rung: 0, epoch: 1 },
]
const said = (text: string, s: number): EventDraft => ({ id: eid(), at: at(s), leg: 'L1', type: 'message', role: 'user', text, source: 'claude' })

async function setup() {
  const book = await Weevbook.open(path.join(dir, 'weevbook'), 'laptop')
  // Only what the list and the reads use of the hub sync: no withBook, so a read that took the lock would fail here.
  const sync = { book, status: { here: false, hub: '', working: [] } } as unknown as HubSync
  const threads = new Threads({ sync, machine: 'laptop', dispatcher: false, preferred: 'claude', inboxFile: path.join(dir, 'inbox.jsonl'), projects: () => [], sources: () => [], start: async () => ({ ok: false, why: 'launch', detail: 'test' }), deliver: async () => {}, peers: () => [] })
  return { book, threads }
}
async function write(book: Weevbook, id: string, events: EventDraft[], handoff?: string) {
  expect(await book.lock()).toBe(true)
  await book.append(id, { events })
  if (handoff !== undefined) fs.writeFileSync(path.join(book.abs(book.pathOf(id)!), 'handoff.md'), handoff)
  await book.commitThread(id, 'turn')
  await book.unlock(true)
}

describe('the weevbook page', () => {
  it('lists the threads, and after a ref moves, reads again only what changed', async () => {
    const { book, threads } = await setup()
    await write(book, A, [...opening(A, 'Prices with the currency'), said('Show prices with the currency', 1)])
    await write(book, B, [...opening(B, 'Voice notes', 10), said('La dictée ne marche plus', 11)], 'The microphone key does nothing.')
    const first = await threads.lines()
    expect(first.map((l) => [l.thread, l.title])).toEqual([[B, 'Voice notes'], [A, 'Prices with the currency']])
    const rev = threads.listRev
    // Nothing moved: the same list, the same revision.
    expect(await threads.lines()).toBe(first)
    expect(threads.listRev).toBe(rev)

    // One ref moves (a new title, a later message) and one thread comes: the list follows, the revision moves.
    await write(book, A, [{ id: eid(), at: at(20), leg: 'L1', type: 'meta', title: 'Prices and the cart' }, said('And the cart?', 21)])
    await write(book, C, [...opening(C, 'Other', 5), said('Nothing to see', 6)])
    const second = await threads.lines()
    expect(second.map((l) => [l.thread, l.title])).toEqual([[A, 'Prices and the cart'], [B, 'Voice notes'], [C, 'Other']])
    expect(threads.listRev).toBeGreaterThan(rev)
  })

  // The 5 s refresh used to compare the revision with the one read when it began: a page's list() that rebuilt the list
  // in between moved the revision, the refresh found the list cached at it, and the other open pages were never told.
  it('tells the pages about a list rebuilt by a page between two refreshes', async () => {
    const { book, threads } = await setup()
    // Per process start, not 0: a page that saw revision N before a restart is not fooled by the new process's N.
    expect(threads.listRev).toBeGreaterThan(Date.parse('2026-01-01'))
    const moved = listAnnouncer(threads)
    const refresh = async () => (await threads.lines(), moved())
    await write(book, A, [...opening(A, 'Prices'), said('Show prices with the currency', 1)])
    expect(await refresh()).toBe(true)
    expect(await refresh()).toBe(false)
    // A ref moves; a page opens the list (or searches) before the next refresh.
    await write(book, A, [{ id: eid(), at: at(20), leg: 'L1', type: 'meta', title: 'Prices and the cart' }])
    await threads.list()
    expect(await refresh()).toBe(true)
    expect(await refresh()).toBe(false)
  })

  it('finds a thread by its title, its handoff, and what was said in it', async () => {
    const { book, threads } = await setup()
    await write(book, A, [...opening(A, 'Prices'), said('Show prices with the currency', 1)])
    await write(book, B, [...opening(B, 'Voice notes', 10), said('La dictée ne marche plus depuis la mise à jour', 11)], 'The microphone key does nothing.')
    await book.compose()
    expect((await threads.list({ q: 'prices' })).threads.map((t) => t.thread)).toEqual([A])
    expect((await threads.list({ q: 'microphone' })).threads.map((t) => t.thread)).toEqual([B])
    // Only said: found, with the words around it.
    const heard = await threads.list({ q: 'currency' })
    expect(heard.threads.map((t) => t.thread)).toEqual([A])
    expect(heard.threads[0].snippet).toContain('currency')
    expect((await threads.list({ q: 'dictee' })).threads.map((t) => t.thread)).toEqual([B])
    // A title match ranks above a match in the messages.
    await write(book, B, [{ id: eid(), at: at(30), leg: 'L1', type: 'meta', title: 'Currency of the voice notes' }])
    expect((await threads.list({ q: 'currency' })).threads.map((t) => t.thread)).toEqual([B, A])
  })

  it.skipIf(process.getuid?.() === 0)('says when the search could not read every conversation', async () => {
    const { book, threads } = await setup()
    await write(book, A, [...opening(A, 'Prices'), said('Show prices with the currency', 1)])
    await book.compose()
    expect((await threads.list({ q: 'currency' })).partial).toBeUndefined()
    expect((await threads.list()).partial).toBeUndefined()
    const locked = path.join(book.dir, 'projects', 'shop', '2026-12', '01M7HSBBM32XDK5FKDXG64FE62-locked')
    fs.mkdirSync(locked, { recursive: true })
    fs.chmodSync(locked, 0o000)
    try {
      const l = await threads.list({ q: 'currency' })
      expect(l.threads.map((t) => t.thread)).toEqual([A])
      // ripgrep read the rest and says some was not; without it, the files read here skip the folder silently.
      expect(l.partial).toBe(rg ? true : undefined)
    } finally {
      fs.chmodSync(locked, 0o755)
    }
  })

  it('opens a saved chat while the writer holds the lock, without waiting for it', async () => {
    const { book, threads } = await setup()
    await write(book, A, [...opening(A, 'Prices'), said('Show prices with the currency', 1)])
    const writer = await Weevbook.open(book.dir, 'laptop')
    expect(await writer.lock()).toBe(true)
    const t0 = Date.now()
    const view = await threads.view(A)
    expect(Date.now() - t0).toBeLessThan(5000)
    expect(view).toMatchObject({ thread: A, title: 'Prices', project: 'shop' })
    expect(view!.messages.map((m) => m.text)).toEqual(['Show prices with the currency'])
    await writer.unlock(false)
    expect(await threads.view('01M7HSBBM9ZZZZZZZZZZZZZZZZ')).toBeNull()
  })
})
