import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { EVERY_MS, decide, parseChangelog, whatsNew } from './whats-new.ts'

const MD = `# Changelog

## 2026-12-12

### Going back to the version before is one tap
- details

### Updates come by themselves, checked when weevils restarts

## 2026-12-09

### Your own themes survive every update
### A calmer stream
### Faster start

## 2026-12-05

### You connect your AI yourself
`
const DAY = 86_400_000

describe('what\'s new: one calm card a week at most, never one per update', () => {
  it('reads the headlines of each dated section', () => {
    expect(parseChangelog(MD)).toEqual([
      { date: '2026-12-12', headlines: ['Going back to the version before is one tap', 'Updates come by themselves, checked when weevils restarts'] },
      { date: '2026-12-09', headlines: ['Your own themes survive every update', 'A calmer stream', 'Faster start'] },
      { date: '2026-12-05', headlines: ['You connect your AI yourself'] },
    ])
  })
  it('a fresh install starts from its own changelog: no card about what came before it', () => {
    const d = decide(parseChangelog(MD), null, 1000)
    expect(d.card).toBeUndefined()
    expect(d.state).toEqual({ lastAt: 1000, through: '2026-12-12' })
  })
  it('within 7 days of the last card: nothing, however many updates came', () => {
    expect(decide(parseChangelog(MD), { lastAt: 0, through: '2026-12-05' }, EVERY_MS - 1)).toEqual({})
  })
  it('after 7 days: one card merging every release since, 3 lines, newest first', () => {
    const d = decide(parseChangelog(MD), { lastAt: 0, through: '2026-12-05' }, EVERY_MS + 1)
    expect(d.card).toEqual({ lines: ['Going back to the version before is one tap', 'Updates come by themselves, checked when weevils restarts', 'Your own themes survive every update'], through: '2026-12-12', more: 2 })
    expect(d.state).toEqual({ lastAt: EVERY_MS + 1, through: '2026-12-12' })
  })
  it('nothing new since the last card: no card, even after weeks', () => {
    expect(decide(parseChangelog(MD), { lastAt: 0, through: '2026-12-12' }, 30 * DAY)).toEqual({})
  })
  it('the producer keeps its state on disk: a card once, then quiet', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'whats-new-'))
    const changelog = path.join(dir, 'changelog.md')
    const file = path.join(dir, 'whats-new.json')
    fs.writeFileSync(changelog, MD.replace(/## 2026-12-12[\s\S]*?(?=## 2026-12-09)/, ''))
    const next = whatsNew({ changelog, file })
    expect(next(0)).toBeNull() // baseline: through 12-09
    fs.writeFileSync(changelog, MD)
    expect(next(DAY)).toBeNull() // a newer version came, but not a week yet
    const card = next(8 * DAY)
    expect(card).toMatchObject({ id: 'whats-new:2026-12-12', kind: 'boss', who: 'weevils', title: 'What’s new in weevils', lang: 'en' })
    expect(card!.text.split('\n')).toEqual(['Going back to the version before is one tap', 'Updates come by themselves, checked when weevils restarts'])
    expect(next(20 * DAY)).toBeNull()
    fs.rmSync(dir, { recursive: true, force: true })
  })
})
