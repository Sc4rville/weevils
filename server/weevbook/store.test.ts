import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MAX_RAW_BYTES, RAW_SEGMENT_BYTES, parseJournal, renderThread, validateFolder, validateJournal, type EventDraft } from './journal.ts'
import { README, Weevbook, walk, wholeLines } from './store.ts'
import { ensureHubRepo } from './hub.ts'

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'weevbook-'))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const T = '01M7HSBBM02XDK5FKDXG64FE62'
let n = 0
const id = () => `01M7HSBBM0${String(++n).padStart(16, '0')}`
const at = (s = 0) => new Date(Date.parse('2026-11-16T09:00:00Z') + s * 1000).toISOString()
const start = (): EventDraft[] => [
  { id: id(), at: at(), leg: null, type: 'meta', thread: T, project: 'shop-app' },
  { id: id(), at: at(), leg: 'L1', type: 'leg.start', engine: 'claude:abc123@laptop', session: 's1', cwd: '/home/alex/projects/shop-app', rung: 0, epoch: 1 },
]
const said = (text: string, s = 1): EventDraft => ({ id: id(), at: at(s), leg: 'L1', type: 'message', role: 'user', text, source: 'claude' })
const titled = (title: string, s = 1): EventDraft => ({ id: id(), at: at(s), leg: 'L1', type: 'meta', title })
const git = (book: Weevbook, ...args: string[]) => execFileSync('git', args, { env: { ...process.env, GIT_DIR: book.gitDir }, encoding: 'utf8' }).trim()

async function book() {
  const b = await Weevbook.open(path.join(dir, 'weevbook'), 'laptop')
  expect(await b.lock()).toBe(true)
  return b
}
async function folder(b: Weevbook, thread = T) {
  const rel = b.pathOf(thread)!
  const files: Record<string, Uint8Array> = {}
  for (const f of await walk(b.abs(rel))) files[f] = fs.readFileSync(path.join(b.abs(rel), f))
  return { path: rel, files }
}

describe('the local weevbook', () => {
  it('writes a thread in its folder, laid out as main, and commits it to refs/threads/<id>', async () => {
    const b = await book()
    await b.append(T, { events: [...start(), said('Add a dark mode toggle'), titled('Add a dark mode toggle')], raw: { leg: 'L1', provider: 'claude', lines: ['{"type":"user"}'] } })
    expect(b.pathOf(T)).toBe(`projects/shop-app/2026-11/${T}-add-a-dark-mode-toggle`)
    const f = await folder(b)
    expect(Object.keys(f.files).sort()).toEqual(['events.jsonl', 'meta.json', 'raw/L1.claude.0001.jsonl', 'thread.md'])
    expect(validateFolder(f)).toEqual([])
    const commit = await b.commitThread(T, 'turn 1 · claude · laptop')
    expect(git(b, 'log', '--format=%s', `refs/threads/${T}`)).toBe('turn 1 · claude · laptop')
    expect(git(b, 'ls-tree', '--name-only', commit!)).toBe('events.jsonl\nmeta.json\nraw\nthread.md')
    // Nothing changed: no new commit.
    expect(await b.commitThread(T, 'again')).toBe(commit)
    // The repository has no work tree of its own: nothing is ever checked out over the files.
    expect(git(b, 'config', 'core.bare')).toBe('true')
    expect(fs.readFileSync(path.join(b.dir, 'README.md'), 'utf8')).toBe(README)
  })

  it('composes main from the thread refs, with index.json', async () => {
    const b = await book()
    await b.append(T, { events: [...start(), said('Add a dark mode toggle'), titled('Add a dark mode toggle')] })
    const c1 = await b.commitThread(T, 'turn 1 · claude · laptop')
    const main = await b.compose()
    expect(main).toBeTruthy()
    const index = JSON.parse(git(b, 'cat-file', 'blob', 'refs/heads/main:index.json'))
    expect(index).toEqual({ v: 1, threads: [{ thread: T, path: b.pathOf(T), title: 'Add a dark mode toggle', project: 'shop-app', updated: at(1), state: 'waiting', commit: c1 }] })
    // The folder in main is the thread's tree, as it is.
    expect(git(b, 'rev-parse', `refs/heads/main:${b.pathOf(T)}`)).toBe(git(b, 'rev-parse', `${c1}^{tree}`))
    expect(fs.readFileSync(path.join(b.dir, 'index.json'), 'utf8')).toBe(git(b, 'cat-file', 'blob', 'refs/heads/main:index.json') + '\n')
    expect(await b.compose()).toBeNull()
    // A new title moves the folder; main follows, with the previous main as parent.
    await b.append(T, { events: [{ id: id(), at: at(5), leg: 'L1', type: 'meta', title: 'Dark mode' }] })
    expect(b.pathOf(T)).toBe(`projects/shop-app/2026-11/${T}-dark-mode`)
    expect(fs.existsSync(b.abs(`projects/shop-app/2026-11/${T}-add-a-dark-mode-toggle`))).toBe(false)
    await b.commitThread(T, 'meta · laptop')
    const main2 = await b.compose()
    expect(git(b, 'rev-parse', `${main2}^`)).toBe(main)
    expect(git(b, 'ls-tree', '-r', '--name-only', 'refs/heads/main')).toContain(`projects/shop-app/2026-11/${T}-dark-mode/events.jsonl`)
    expect(git(b, 'log', '-1', '--format=%B', 'refs/heads/main')).toContain(`${T} Dark mode`)
  })

  it('keeps the full compose message when it exceeds the command argument limit', async () => {
    const b = await book()
    const title = 'a'.repeat(150_000) + ' last'
    await b.append(T, { events: [...start(), titled(title)] })
    await b.commitThread(T, 'restored')
    await b.compose()
    expect(git(b, 'log', '-1', '--format=%B', 'refs/heads/main')).toContain(`${T} ${title}`)
  })

  it('keeps an event the journal refuses in a note, never drops it', async () => {
    const b = await book()
    const r = await b.append(T, { events: [...start(), said('one'), { id: id(), at: at(2), leg: 'L1', type: 'turn', turn: 1, state: 'done' }] })
    expect(r).toEqual({ written: 4, refused: 1 })
    const events = (await b.thread(T))!.journal.events
    expect(events.at(-1)).toMatchObject({ type: 'note', kind: 'debug', data: { event: { type: 'turn', state: 'done' } } })
    expect(validateJournal(events)).toEqual([])
  })

  it('writes an event again with the same key only once', async () => {
    const b = await book()
    const m = { ...said('one'), key: 'k1' } as EventDraft
    await b.append(T, { events: [...start(), m] })
    expect(await b.append(T, { events: [{ ...m, id: id() }] })).toEqual({ written: 0, refused: 0 })
  })

  it('cuts a message over 1 MiB and keeps it whole as message.txt (02, failure cases)', async () => {
    const b = await book()
    const text = 'a'.repeat(1_200_000)
    await b.append(T, { events: [...start(), said(text)] })
    const f = await folder(b)
    expect(validateFolder(f)).toEqual([])
    const { events } = parseJournal(Buffer.from(f.files['events.jsonl']).toString())
    expect(events[2]).toMatchObject({ type: 'message', text: `${'a'.repeat(4000)}…` })
    expect(events[3]).toMatchObject({ type: 'attachment', name: 'message.txt', mime: 'text/plain', bytes: text.length })
    const file = Object.keys(f.files).find((k) => k.startsWith('attachments/'))!
    expect(Buffer.from(f.files[file]).toString()).toBe(text)
  })

  it('writes an attachment event only with its file', async () => {
    const b = await book()
    const data = Buffer.from('png bytes')
    const sha = 'f'.repeat(64)
    const real = (await import('node:crypto')).createHash('sha256').update(data).digest('hex')
    await b.append(T, {
      events: [...start(), said('see'), { id: id(), at: at(1), leg: 'L1', type: 'attachment', role: 'user', sha256: sha, name: 'a.png', mime: 'image/png', bytes: 9 }, { id: id(), at: at(1), leg: 'L1', type: 'attachment', role: 'user', sha256: real, name: 'b.png', mime: 'image/png', bytes: 9 }],
      contents: new Map([[real, data]]),
    })
    const f = await folder(b)
    expect(Object.keys(f.files).filter((k) => k.startsWith('attachments/'))).toEqual([`attachments/${real}.png`])
    expect(validateFolder(f)).toEqual([])
  })

  it('seals a raw segment at 1 MiB: a bigger line stands alone in its own, none passes 16 MiB', async () => {
    const b = await book()
    const big = JSON.stringify({ type: 'user', text: 'x'.repeat(7 << 20) })
    await b.append(T, { events: [...start(), said('big')], raw: { leg: 'L1', provider: 'claude', lines: [big, big] } })
    await b.append(T, { events: [], raw: { leg: 'L1', provider: 'claude', lines: [big, '{"n":1}'] } })
    const raw = fs.readdirSync(path.join(b.abs(b.pathOf(T)!), 'raw')).sort()
    expect(raw).toEqual(['L1.claude.0001.jsonl', 'L1.claude.0002.jsonl', 'L1.claude.0003.jsonl', 'L1.claude.0004.jsonl'])
    for (const r of raw) expect(fs.statSync(path.join(b.abs(b.pathOf(T)!), 'raw', r)).size).toBeLessThanOrEqual(MAX_RAW_BYTES)
    expect(await b.rawLines(T, 'L1', 'claude')).toBe(4)
    // Read again from the disk, by another process.
    const other = await Weevbook.open(b.dir, 'laptop')
    expect(await other.rawLines(T, 'L1', 'claude')).toBe(4)
    expect(await other.rawBytes(T, 'L1', 'claude')).toBe(3 * (big.length + 1) + 8)
  })

  it('adds at most one segment of 1 MiB to the history per write: the sealed ones are never stored again', async () => {
    const b = await book()
    const line = JSON.stringify({ type: 'assistant', text: 'y'.repeat(50_000) })
    await b.append(T, { events: [...start(), said('go')] })
    for (let turn = 0; turn < 60; turn++) {
      await b.append(T, { events: [], raw: { leg: 'L1', provider: 'claude', lines: [line] } })
      await b.commitThread(T, `turn ${turn}`)
    }
    const dir = path.join(b.abs(b.pathOf(T)!), 'raw')
    const raw = fs.readdirSync(dir).sort()
    expect(raw.length).toBe(Math.ceil(60 / Math.floor(RAW_SEGMENT_BYTES / (line.length + 1))))
    for (const r of raw) expect(fs.statSync(path.join(dir, r)).size).toBeLessThanOrEqual(RAW_SEGMENT_BYTES)
    // Every version of every raw file the history keeps: the growing one's, each a little bigger, and once each sealed.
    const blobs = new Set(git(b, 'rev-list', '--objects', `refs/threads/${T}`).split('\n').filter((l) => / raw\//.test(l)).map((l) => l.split(' ')[0]))
    const stored = [...blobs].reduce((sum, oid) => sum + Number(git(b, 'cat-file', '-s', oid)), 0)
    // 60 writes of 50 KB: about 3 MB of raw. With one growing 3 MB file, the history would keep ~90 MB of versions.
    expect(stored).toBeLessThan(40 << 20)
    expect(validateFolder(await folder(b))).toEqual([])
  }, 30_000) // 60 git commits: about 4 s alone on a 4-core server, more behind a full suite

  it('keeps a segment written before at its size, and goes on in a new one', async () => {
    const b = await book()
    const line = JSON.stringify({ type: 'user', text: 'z'.repeat(1 << 20) })
    await b.append(T, { events: [...start(), said('old')], raw: { leg: 'L1', provider: 'claude', lines: [line] } })
    // A segment of 3 MiB, as an older weevils wrote them (up to 16 MiB).
    const dir = path.join(b.abs(b.pathOf(T)!), 'raw')
    fs.writeFileSync(path.join(dir, 'L1.claude.0001.jsonl'), `${line}\n${line}\n${line}\n`)
    await b.unlock(true)
    const reopened = await Weevbook.open(b.dir, 'laptop')
    expect(await reopened.lock()).toBe(true)
    await reopened.append(T, { events: [], raw: { leg: 'L1', provider: 'claude', lines: ['{"n":1}'] } })
    expect(fs.readdirSync(dir).sort()).toEqual(['L1.claude.0001.jsonl', 'L1.claude.0002.jsonl'])
    expect(fs.readFileSync(path.join(dir, 'L1.claude.0002.jsonl'), 'utf8')).toBe('{"n":1}\n')
    expect(await reopened.rawLines(T, 'L1', 'claude')).toBe(4)
  })

  it('undoes a write a crash cut short: the journal and raw go back together', async () => {
    const b = await book()
    await b.append(T, { events: [...start(), said('one')], raw: { leg: 'L1', provider: 'claude', lines: ['{"a":1}'] } })
    const rel = b.pathOf(T)!
    const before = Object.fromEntries((await walk(b.abs(rel))).map((f) => [f, fs.readFileSync(path.join(b.abs(rel), f), 'utf8')]))
    // The record of a write, then the crash halfway: the journal grew, raw grew, thread.md not yet.
    fs.writeFileSync(path.join(b.gitDir, 'weevbook/tx', `${T}.json`), JSON.stringify({ thread: T, from: rel, to: rel, sizes: { 'events.jsonl': before['events.jsonl'].length, 'raw/L1.claude.0001.jsonl': before['raw/L1.claude.0001.jsonl'].length }, created: [] }))
    fs.appendFileSync(path.join(b.abs(rel), 'events.jsonl'), '{"v":1,"seq":4,"id":"01M7HSBBM0000000000000000X","at":"2026-11-16T09:00:09Z","leg":"L1","type":"mess')
    fs.appendFileSync(path.join(b.abs(rel), 'raw/L1.claude.0001.jsonl'), '{"b":2}\n')
    fs.writeFileSync(path.join(b.abs(rel), 'thread.md.next'), 'half')
    await b.unlock(true)
    fs.writeFileSync(`${b.dir}.lock`, '999999999\n') // left by the process that crashed
    const again = await Weevbook.open(b.dir, 'laptop')
    expect(await again.lock()).toBe(true)
    const after = Object.fromEntries((await walk(again.abs(rel))).map((f) => [f, fs.readFileSync(path.join(again.abs(rel), f), 'utf8')]))
    expect(after).toEqual(before)
    expect(fs.readdirSync(path.join(b.gitDir, 'weevbook/tx'))).toEqual([])
    // And it goes on from there.
    await again.append(T, { events: [said('two', 2)], raw: { leg: 'L1', provider: 'claude', lines: ['{"b":2}'] } })
    expect(validateFolder(await folder(again))).toEqual([])
  })

  it('undoes the creation of a thread a crash cut short', async () => {
    const b = await book()
    const rel = `projects/shop-app/2026-11/${T}-one`
    fs.mkdirSync(b.abs(rel), { recursive: true })
    fs.writeFileSync(path.join(b.abs(rel), 'events.jsonl'), '{"v":1,"seq":1')
    fs.writeFileSync(path.join(b.gitDir, 'weevbook/tx', `${T}.json`), JSON.stringify({ thread: T, from: null, to: rel, sizes: { 'events.jsonl': 0 }, created: [] }))
    await b.unlock(true)
    const again = await Weevbook.open(b.dir, 'laptop')
    await again.lock()
    expect(again.threads()).toEqual([])
    expect(fs.existsSync(again.abs('projects/shop-app'))).toBe(false)
  })

  it('lets one process write at a time', async () => {
    const b = await book()
    const other = await Weevbook.open(b.dir, 'laptop')
    expect(await other.lock()).toBe(false)
    await b.unlock(false)
    expect(await other.lock()).toBe(true)
    // A lock left by a process that is gone is taken.
    await other.unlock(false)
    const child = spawnSync(process.execPath, ['-e', `require('fs').writeFileSync(${JSON.stringify(`${b.dir}.lock`)}, process.pid + '\\n')`])
    expect(child.status).toBe(0)
    expect(await b.lock()).toBe(true)
  })

  it('reads again what another process wrote', async () => {
    const b = await book()
    await b.append(T, { events: [...start(), said('one')] })
    await b.unlock(true)
    const other = await Weevbook.open(b.dir, 'laptop')
    await other.lock()
    await other.append(T, { events: [said('two', 2)] })
    await other.unlock(true)
    await b.lock()
    expect((await b.thread(T))!.journal.events.map((e) => e.type === 'message' && e.text).filter(Boolean)).toEqual(['one', 'two'])
    expect(fs.readFileSync(path.join(b.abs(b.pathOf(T)!), 'thread.md'), 'utf8')).toBe(renderThread((await b.thread(T))!.journal.events))
  })
})

describe('reading without the lock (peek*)', () => {
  it('reads a thread while another Weevbook holds the lock, and touches nothing a writer relies on', async () => {
    const b = await book()
    await b.append(T, { events: [...start(), said('Add a dark mode toggle'), titled('Add a dark mode toggle')], raw: { leg: 'L1', provider: 'claude', lines: ['{"a":1}', '{"b":2}'] } })
    await b.commitThread(T, 'turn 1')
    await b.compose()
    // b keeps the lock: a reader never waits for it.
    const reader = await Weevbook.open(b.dir, 'laptop')
    expect(await reader.lock()).toBe(false)
    const rel = b.pathOf(T)!
    // An append in progress: its line is not finished yet; and a file a write left beside its place.
    fs.appendFileSync(path.join(b.abs(rel), 'events.jsonl'), '{"v":1,"seq":5,"id":"cut')
    fs.writeFileSync(path.join(b.abs(rel), 'thread.md.next'), 'half')
    const events = await reader.peekEvents(T)
    expect(events!.map((e) => e.type)).toEqual(['meta', 'leg.start', 'message', 'meta'])
    const th = (await reader.peekThread(T))!
    expect(th.path).toBe(rel)
    expect(th.events).toHaveLength(4)
    expect(await reader.peekRawLines(th, 'L1', 'claude')).toBe(2)
    expect((await reader.peekMeta(T))!.title).toBe('Add a dark mode toggle')
    expect(await reader.peekFile(T, 'thread.md')).toContain('Add a dark mode toggle')
    expect(await reader.peekFile(T, 'handoff.md')).toBeNull()
    expect((await reader.peekIndex()).map((t) => t.thread)).toEqual([T])
    // Nothing removed, nothing locked.
    expect(fs.existsSync(path.join(b.abs(rel), 'thread.md.next'))).toBe(true)
    expect(fs.readFileSync(`${b.dir}.lock`, 'utf8')).toContain(String(process.pid))
    expect(await reader.peekEvents('01M7HSBBM0ZZZZZZZZZZZZZZZZ')).toBeNull()
  })

  it('finds a folder renamed by another writer (a new title), and a thread created after it opened', async () => {
    const b = await book()
    await b.append(T, { events: [...start(), said('one'), titled('First title')] })
    await b.unlock(true)
    const reader = await Weevbook.open(b.dir, 'laptop')
    expect(await reader.peekPath(T)).toContain('first-title')
    await b.lock()
    await b.append(T, { events: [titled('Second title', 2)] })
    const other = '01M7HSBBM1ZZZZZZZZZZZZZZZZ'
    await b.append(other, { events: [{ id: id(), at: at(), leg: null, type: 'meta', thread: other, project: 'shop-app' }, said('hello')] })
    expect((await reader.peekMeta(T))!.title).toBe('Second title')
    expect((await reader.peekEvents(other))!.length).toBe(2)
    // What the lock holder knows was never changed by the reader.
    expect(reader.pathOf(T)).toContain('first-title')
  })

  it('keeps index.json parsed while it is the same file, and reads it again once main is composed again', async () => {
    const b = await book()
    expect(await b.peekIndex()).toEqual([])
    await b.append(T, { events: [...start(), said('one'), titled('One')] })
    await b.commitThread(T, 'turn 1')
    await b.compose()
    const first = await b.peekIndex()
    const other = await Weevbook.open(b.dir, 'laptop')
    expect(await other.peekIndex()).toBe(first)
    expect(Object.isFrozen(first)).toBe(true)
    await b.append(T, { events: [titled('Two', 2)] })
    await b.commitThread(T, 'turn 1 again')
    await b.compose()
    const second = await other.peekIndex()
    expect(second).not.toBe(first)
    expect(second.map((t) => t.title)).toEqual(['Two'])
  })

  it('keeps whole lines only', () => {
    expect(wholeLines('')).toBe('')
    expect(wholeLines('a\nb\n')).toBe('a\nb\n')
    expect(wholeLines('a\nb')).toBe('a\n')
    expect(wholeLines('cut')).toBe('')
  })
})

describe('the lock, fair to whoever waits', () => {
  it('a caller of this process waiting for the lock gets it before the writer takes it back', async () => {
    const writer = await book()
    const app = await Weevbook.open(writer.dir, 'laptop')
    let got = false
    const waiting = app.lockWait(5000).then((ok) => (got = ok))
    await new Promise((r) => setTimeout(r, 20))
    expect(writer.waiters()).toBe(1)
    await writer.unlock(false)
    await writer.yieldToWaiters({ maxMs: 2000 })
    // The waiter has it: the writer's next try fails, and nothing waited for a 200 ms poll.
    expect(got).toBe(true)
    await waiting
    expect(writer.waiters()).toBe(0)
    expect(await writer.lock()).toBe(false)
    await app.unlock(false)
    expect(await writer.lock()).toBe(true)
  })

  it('a wait that runs out says so and is no longer counted', async () => {
    const writer = await book()
    const app = await Weevbook.open(writer.dir, 'laptop')
    expect(await app.lockWait(50)).toBe(false)
    expect(writer.waiters()).toBe(0)
  })
})

describe('the repositories weevils owns', () => {
  it('prune unreachable objects after a day, the weevbook and the hub', async () => {
    const b = await book()
    expect(git(b, 'config', '--get', 'gc.pruneExpire')).toBe('1.day')
    const hub = path.join(dir, 'hub.git')
    await ensureHubRepo(hub)
    expect(execFileSync('git', ['--git-dir', hub, 'config', '--get', 'gc.pruneExpire'], { encoding: 'utf8' }).trim()).toBe('1.day')
    // Opened again: nothing to change, nothing fails.
    await Weevbook.open(b.dir, 'laptop')
    expect(git(b, 'config', '--get', 'gc.pruneExpire')).toBe('1.day')
  })

  it('commits a thread again when its private index names an object git no longer has', async () => {
    const b = await book()
    await b.append(T, { events: [...start(), said('one')] })
    const c1 = await b.commitThread(T, 'turn 1')
    // The private index damaged (or naming a pruned object): it goes, and the folder is hashed again.
    fs.writeFileSync(path.join(b.gitDir, 'weevbook', 'index', T), 'not an index')
    await b.append(T, { events: [said('two', 2)] })
    const c2 = await b.commitThread(T, 'turn 2')
    expect(c2).not.toBe(c1)
    expect(await b.treeOf(c2!)).toBe(await b.folderTree(T))
  })
})
