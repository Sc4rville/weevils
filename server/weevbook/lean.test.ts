import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Budget, GRANDFATHER_ROOM, MB, verdict } from './budget.ts'
import { backfill } from './backfill.ts'
import { backfillFilter, RECENT_DAYS } from './cli.ts'
import { IMAGE_REF, inflateImages, leanLine } from './lean.ts'
import { rebuild } from './resume.ts'
import { Weevbook, walk } from './store.ts'
import { Sessions, syncSession } from './sync.ts'

const FX = path.resolve(import.meta.dirname, '../../test/fixtures/weevbook/home')
const CLAUDE = 'claude/projects/-home-alex-projects-shop-app/3f6c1b2a-8d4e-4c1f-9a7b-2e5d6c8f0a11.jsonl'
const SESSION = '3f6c1b2a-8d4e-4c1f-9a7b-2e5d6c8f0a11'
const LATER = Date.parse('2026-11-20T00:00:00Z')

let tmp: string
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weevbook-lean-'))
})
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

/** A screenshot's worth of bytes, the same every run. */
const picture = (n = 60_000) => {
  const out = Buffer.alloc(n)
  for (let i = 0; i < n; i += 32) crypto.createHash('sha256').update(String(i)).digest().copy(out, i)
  return out
}
const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex')

/** The fixture session with a real screenshot pasted and a 200 KB tool output, as a Mac's sessions look. */
function heavySession(): { file: string; image: Buffer; text: string } {
  const image = picture()
  // The fixture keeps a line a crash cut short: it stays as it is.
  const lines = fs.readFileSync(path.join(FX, CLAUDE), 'utf8').split('\n').filter(Boolean).map((l) => {
    try {
      return JSON.parse(l)
    } catch {
      return l
    }
  })
  for (const o of lines) {
    const content = typeof o === 'object' ? o.message?.content : undefined
    if (!Array.isArray(content)) continue
    for (const p of content) {
      if (p.type === 'image') p.source.data = image.toString('base64')
      if (p.type === 'tool_result' && p.tool_use_id === 'toolu_01A1') p.content = 'x'.repeat(200_000)
    }
  }
  const text = lines.map((o) => (typeof o === 'string' ? o : JSON.stringify(o))).join('\n') + '\n'
  const file = path.join(tmp, 'claude', 'projects', '-home-alex-projects-shop-app', `${SESSION}.jsonl`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
  return { file, image, text }
}

describe('lean raw: no full copy of each conversation (2026-11-30)', () => {
  it('a line with nothing to cut is the same bytes', () => {
    const line = '{"type":"user","message":{"role":"user","content":"hello"}}'
    expect(leanLine(line, 'claude', 'laptop', new Set(['a'.repeat(64)]))).toBe(line)
  })

  it('an image the line brought as an attachment is a reference, and comes back whole at rebuild', () => {
    const image = picture()
    const line = JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: image.toString('base64') } }, { type: 'text', text: 'see' }] } })
    expect(leanLine(line, 'claude', 'laptop')).toBe(line) // not an attachment of this line: kept
    const lean = leanLine(line, 'claude', 'laptop', new Set([sha(image)]))
    expect(lean).toContain(`${IMAGE_REF}${sha(image)}`)
    expect(lean.length).toBeLessThan(400)
    const dir = path.join(tmp, 'attachments')
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, `${sha(image)}.png`), image)
    expect(inflateImages(`${lean}\n`, dir)).toBe(`${line}\n`)
  })

  it('Codex: an input_image keeps its data: prefix and gets its bytes back', () => {
    const image = picture(20_000)
    const line = JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_image', image_url: `data:image/jpeg;base64,${image.toString('base64')}` }] } })
    const lean = leanLine(line, 'codex', 'laptop', new Set([sha(image)]))
    expect(lean).toContain(`"image_url":"data:image/jpeg;base64,${IMAGE_REF}`)
    const dir = path.join(tmp, 'a')
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, `${sha(image)}.jpg`), image)
    expect(inflateImages(lean, dir)).toBe(line)
  })

  it('an image whose file is gone becomes a few words, never a broken image', () => {
    const lean = JSON.stringify({ type: 'user', message: { content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: `${IMAGE_REF}${'b'.repeat(64)}` } }] } })
    const out = JSON.parse(inflateImages(lean, path.join(tmp, 'none')))
    expect(out.message.content[0]).toEqual({ type: 'text', text: '[image not kept]' })
  })

  it('a synced session: the screenshot stored once, the long output cut, and the provider session rebuilt with the picture', async () => {
    const { file, image, text } = heavySession()
    const book = await Weevbook.open(path.join(tmp, 'weevbook'), 'laptop')
    await book.lock()
    const sessions = new Sessions(path.join(tmp, 'weevbook-sessions.jsonl'))
    await syncSession(book, sessions, { file, provider: 'claude' }, { now: LATER, final: true, roots: ['/home/alex/projects'], machine: 'laptop', account: () => 'abc123' })
    const [t] = book.threads()
    const th = (await book.thread(t.id))!
    const dir = book.abs(th.path)
    const raw = (await walk(path.join(dir, 'raw'))).map((f) => fs.readFileSync(path.join(dir, 'raw', f), 'utf8')).join('')
    // The image's bytes are in attachments/ once, not in raw; the 200 KB output keeps its two ends.
    expect(fs.readFileSync(path.join(dir, 'attachments', `${sha(image)}.png`)).equals(image)).toBe(true)
    expect(raw).not.toContain(image.toString('base64').slice(0, 200))
    expect(raw).toContain(`${IMAGE_REF}${sha(image)}`)
    expect(raw).toContain('KB kept on laptop')
    expect(raw.length).toBeLessThan(text.length / 4)
    // Read as far as the file goes: the same line count (how far the session was read).
    expect(raw.split('\n').length).toBe(text.split('\n').length)
    // Rebuilt for Claude Code (resume): the picture is back, byte for byte.
    const rebuilt = await rebuild(book, t.id, th.journal.events, 'claude', SESSION, '/home/alex/projects/shop-app')
    expect(rebuilt).toContain(image.toString('base64'))
    expect(rebuilt).not.toContain(IMAGE_REF)
    await book.unlock(true)
  })
})

describe('disk budget: a cap and a free-space check before writing', () => {
  const disk = (freeGb: number, totalGb = 256) => ({ free: freeGb * 1024 * MB, total: totalGb * 1024 * MB })

  it('the verdict: the disk keeps 2 GB and 5 %, the weevbook stays under its cap', () => {
    expect(verdict(100 * MB, 2048 * MB, disk(50), 0).ok).toBe(true)
    expect(verdict(100 * MB, 2048 * MB, disk(10), 0)).toMatchObject({ ok: false, reason: 'disk' }) // 10 GB < 5 % of 256 GB
    expect(verdict(100 * MB, 2048 * MB, disk(1.5, 20), 0)).toMatchObject({ ok: false, reason: 'disk' })
    expect(verdict(2048 * MB, 2048 * MB, disk(50), 0)).toMatchObject({ ok: false, reason: 'cap' })
  })

  it('an older, bigger weevbook keeps 1 GB of room above its size, kept for the next start', async () => {
    const dir = path.join(tmp, 'book')
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, 'big'), Buffer.alloc(3 * MB))
    const file = path.join(tmp, 'weevbook-budget.json')
    const b = new Budget({ dir, file, env: {}, disk: () => disk(100) })
    const v = await b.check()
    expect(v.ok).toBe(true)
    expect(v.cap).toBe(2048 * MB) // 3 MB + 1 GB is under 2 GB
    const small = new Budget({ dir, file: path.join(tmp, 'other.json'), env: { WEEVILS_BOOK_MAX_MB: '2' }, disk: () => disk(100) })
    expect(await small.check()).toMatchObject({ ok: false, reason: 'cap' })
    expect(JSON.parse(fs.readFileSync(path.join(tmp, 'other.json'), 'utf8'))).toMatchObject({ ok: false, reason: 'cap' })
    expect(GRANDFATHER_ROOM).toBe(1024 * MB)
  })

  it('bytes written between two measures count', async () => {
    const dir = path.join(tmp, 'b2')
    fs.mkdirSync(dir)
    const b = new Budget({ dir, env: { WEEVILS_BOOK_MAX_MB: '1' }, disk: () => disk(100) })
    expect((await b.check()).ok).toBe(true)
    b.grew(2 * MB)
    expect(await b.check()).toMatchObject({ ok: false, reason: 'cap' })
  })

  it('the import stops when the disk is nearly full, and says why', async () => {
    heavySession()
    const full = { check: async () => verdict(0, 2048 * MB, disk(1), 0), grew: () => undefined }
    const r = await backfill({ dir: path.join(tmp, 'weevbook'), sessions: path.join(tmp, 's.jsonl'), claudeDir: path.join(tmp, 'claude', 'projects'), codexDir: path.join(tmp, 'codex', 'sessions'), home: tmp, machine: 'laptop', roots: [] }, { budget: full })
    expect(r.stopped).toMatchObject({ ok: false, reason: 'disk' })
    expect(r.created).toBe(0)
  })
})

describe('import: recent conversations only by default', () => {
  const now = Date.parse('2026-11-30T12:00:00Z')
  it('nothing said: the last 30 days; --all: everything; a date or words: as asked', () => {
    const none = path.join(tmp, 'no-config')
    expect(backfillFilter(['backfill'], none, now)).toEqual({ since: now - RECENT_DAYS * 86400_000 })
    expect(backfillFilter(['backfill', '--once'], none, now)).toEqual({ since: now - RECENT_DAYS * 86400_000 })
    expect(backfillFilter(['backfill', '--all'], none, now)).toEqual({})
    expect(backfillFilter(['backfill', '--since', '2026-01-01'], none, now)).toEqual({ since: Date.parse('2026-01-01') })
    expect(backfillFilter(['backfill', '--match', 'shop'], none, now)).toEqual({ match: 'shop' })
    // The join line's « everything » (join.sh --all), left for the import at install.
    const conf = path.join(tmp, 'conf')
    fs.mkdirSync(conf)
    fs.writeFileSync(path.join(conf, 'backfill.json'), '{"all":true}\n')
    expect(backfillFilter(['backfill', '--once'], conf, now)).toEqual({})
  })
})
