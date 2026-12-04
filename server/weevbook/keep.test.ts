// Consent first (asked 2026-12-04): a fresh install copies none of the person's conversations until they said yes in
// the app, and then exactly what they chose. These start the very thing weevilsd starts (keep.ts, index.ts), on the
// fixture machine's sessions, and look at what lands in DATA_DIR.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseTranscriptText } from '../transcripts.ts'
import { firstBackfillArgs } from './backfill.ts'
import { main } from './cli.ts'
import { allows, consentFile, consentFilter, giveConsent, readConsent, setAsideUnasked, type Consent } from './consent.ts'
import { keepOnConsent } from './keep.ts'
import { Sessions } from './sync.ts'

const FX = path.resolve(import.meta.dirname, '../../test/fixtures/weevbook/home')
const CLAUDE = path.join(FX, 'claude/projects')
const CODEX = path.join(FX, 'codex/sessions')
const SHOP = path.join(CLAUDE, '-home-alex-projects-shop-app/3f6c1b2a-8d4e-4c1f-9a7b-2e5d6c8f0a11.jsonl') // 2026-11-16
const NOTES = path.join(CLAUDE, '-home-alex-notes/5a1e9c40-2b7d-4e8f-8c3a-7d9b0e1f2a33.jsonl') // 2026-11-18
const CODEX_1117 = path.join(CODEX, '2026/11/17/rollout-2026-11-17T10-00-00-0193a7c2-5e1d-7b8a-9c4f-2d6e8a1b3c5d.jsonl')
/** Every session file of the fixture machine, as the app reads them (with their own times). */
const conversations = () => {
  const out: { file: string; provider: 'claude' | 'codex'; openedAt: number; lastActivityAt: number }[] = []
  const walk = (dir: string, provider: 'claude' | 'codex') => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walk(p, provider)
      else if (e.name.endsWith('.jsonl')) {
        const t = parseTranscriptText(p, provider, fs.readFileSync(p, 'utf8'))
        out.push({ file: p, provider, openedAt: t.openedAt, lastActivityAt: t.lastActivityAt })
      }
    }
  }
  walk(CLAUDE, 'claude')
  walk(CODEX, 'codex')
  return out
}

let data: string
let logs: string[]
let running: ReturnType<typeof keepOnConsent> | null
beforeEach(() => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'weevbook-keep-'))
  logs = []
  running = null
})
afterEach(() => {
  running?.stop()
  fs.rmSync(data, { recursive: true, force: true })
})

/** weevilsd's start, with its first import run in-process (the same command line) and a fast writer. */
function start(kept: 'vault' | 'hub' | null = null) {
  let imported: Promise<number> = Promise.resolve(-1)
  running = keepOnConsent({
    dataDir: data, dir: path.join(data, 'weevbook'), sessions: path.join(data, 'weevbook-sessions.jsonl'), machine: 'laptop', home: FX, claudeDir: CLAUDE, codexDir: CODEX, roots: [],
    conversations, kept: () => kept, pollMs: 20, intervalMs: 30, log: (l) => logs.push(l),
    firstImport: (o) => (imported = main(firstBackfillArgs(o), () => {})),
    moreImport: (o) => (imported = main(['backfill', ...o.args, '--data-dir', o.dataDir, '--claude-dir', CLAUDE, '--codex-dir', CODEX], () => {})),
  })
  return { settled: async () => (await imported, await running!.writer()?.flush(), await running!.writer()?.flush()) }
}

/** The session files the weevbook holds a thread for. */
async function keptFiles(): Promise<string[]> {
  const s = new Sessions(path.join(data, 'weevbook-sessions.jsonl'))
  await s.load()
  return [...new Set(s.all().map((r) => r.file))].sort()
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('a fresh install, before the person said yes', () => {
  it('writes no weevbook file at all, logs nothing about it, and its import does nothing', async () => {
    start(null)
    await wait(400)
    expect(fs.readdirSync(data)).toEqual([])
    expect(logs).toEqual([])
    expect(running!.writer()).toBeNull()
    // The import an earlier weevilsd would start: nothing without an answer, not even its « done » marker.
    expect(await main(firstBackfillArgs({ dataDir: data, claudeDir: CLAUDE, codexDir: CODEX }), () => {})).toBe(0)
    expect(fs.readdirSync(data)).toEqual([])
  })
})

describe('the person said yes: exactly what they chose is kept', () => {
  it('everything: every conversation of the machine', async () => {
    const s = start()
    giveConsent(data, { mode: 'all' })
    await s.settled()
    expect(await keptFiles()).toEqual([CODEX_1117, NOTES, SHOP].sort())
    expect(logs).toContain('[weevbook] keeping every conversation (and new ones)')
  })

  it('since a date: only those active since that day', async () => {
    const s = start()
    giveConsent(data, { mode: 'since', since: Date.parse('2026-11-17T00:00:00Z') })
    await s.settled()
    expect(await keptFiles()).toEqual([CODEX_1117, NOTES].sort())
  })

  it('the ones picked: those, and no other', async () => {
    const s = start()
    giveConsent(data, { mode: 'pick', picked: [SHOP] })
    await s.settled()
    expect(await keptFiles()).toEqual([SHOP])
    expect(logs).toContain('[weevbook] keeping 1 chosen conversations (and new ones)')
  })

  it('widened later to everything: the rest comes in', async () => {
    const s = start()
    giveConsent(data, { mode: 'pick', picked: [NOTES] })
    await s.settled()
    expect(await keptFiles()).toEqual([NOTES])
    // A narrower answer after that changes nothing; everything widens it.
    expect(giveConsent(data, { mode: 'since', since: 0 })).toMatchObject({ mode: 'pick' })
    giveConsent(data, { mode: 'all' })
    await s.settled()
    expect(await keptFiles()).toEqual([CODEX_1117, NOTES, SHOP].sort())
  })

  it('an install that kept them before (a vault, a hub) is a yes, everything, as it did', async () => {
    const s = start('vault')
    await s.settled()
    expect(readConsent(data)).toMatchObject({ mode: 'all', by: 'vault' })
    expect(running!.writer()).not.toBeNull()
  })
})

describe('the answer', () => {
  const at = Date.parse('2026-12-04T10:00:00Z')
  const c = (o: Partial<Consent>): Consent => ({ mode: 'all', at, by: 'person', ...o })

  it('none: nothing allowed; all: everything; since: by last activity; pick: the files; new ones always', () => {
    expect(allows(null)({ file: '/a', openedAt: at + 1, lastActivityAt: at + 1 })).toBe(false)
    expect(allows(c({}))({ file: '/a' })).toBe(true)
    const since = allows(c({ mode: 'since', since: Date.parse('2026-11-01') }))
    expect(since({ file: '/old', openedAt: 1, lastActivityAt: Date.parse('2026-10-30') })).toBe(false)
    expect(since({ file: '/recent', openedAt: 1, lastActivityAt: Date.parse('2026-11-02') })).toBe(true)
    const pick = allows(c({ mode: 'pick', picked: ['/a'] }))
    expect(pick({ file: '/a', openedAt: 1, lastActivityAt: 1 })).toBe(true)
    expect(pick({ file: '/b', openedAt: 1, lastActivityAt: at + 5 })).toBe(false)
    // A conversation started after the answer is kept, whatever the mode.
    expect(pick({ file: '/new', openedAt: at + 5, lastActivityAt: at + 5 })).toBe(true)
  })

  it('the first import takes the person\'s choice; an install that kept them before, its own default', () => {
    expect(consentFilter(c({}))).toEqual({})
    expect(consentFilter(c({ mode: 'since', since: 7 }))).toEqual({ since: 7 })
    expect(consentFilter(c({ mode: 'pick', picked: ['/a'] }))).toEqual({ files: ['/a'] })
    expect(consentFilter(c({ by: 'vault' }))).toBeNull()
  })

  it('a file that is not an answer is no answer', () => {
    fs.writeFileSync(consentFile(data), '{"mode":"pick"}')
    expect(readConsent(data)).toBeNull()
    fs.writeFileSync(consentFile(data), 'nope')
    expect(readConsent(data)).toBeNull()
  })

  it('a copy an earlier weevils made without asking is set aside (moved, never deleted) when less than everything is kept', () => {
    fs.mkdirSync(path.join(data, 'weevbook'))
    fs.writeFileSync(path.join(data, 'weevbook', 'x'), 'kept')
    fs.writeFileSync(path.join(data, 'weevbook-sessions.jsonl'), '{}\n')
    fs.writeFileSync(path.join(data, 'setup.json'), '{}')
    giveConsent(data, { mode: 'pick', picked: ['/a'] }, { now: at })
    expect(fs.readdirSync(data).sort()).toEqual(['setup.json', 'weevbook-before-consent', 'weevbook-consent.json'])
    expect(fs.readFileSync(path.join(data, 'weevbook-before-consent', 'weevbook', 'x'), 'utf8')).toBe('kept')
    // Everything: the copy stays where it is (it is all theirs to keep anyway), and the first import, which an earlier
    // weevils marked done after the last 30 days, runs again for all of it.
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'weevbook-keep-'))
    fs.mkdirSync(path.join(other, 'weevbook'))
    fs.writeFileSync(path.join(other, 'weevbook-backfilled'), 'done')
    fs.writeFileSync(path.join(other, 'weevbook-backfill.json'), '{}')
    giveConsent(other, { mode: 'all' })
    expect(fs.existsSync(path.join(other, 'weevbook'))).toBe(true)
    expect(fs.readdirSync(other).sort()).toEqual(['weevbook', 'weevbook-consent.json'])
    expect(setAsideUnasked(fs.mkdtempSync(path.join(os.tmpdir(), 'weevbook-keep-')))).toBeNull()
    fs.rmSync(other, { recursive: true, force: true })
  })
})
