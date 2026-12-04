// What the onboarding counts of this machine's conversations (server/welcome-pass.ts), and the date « since <month> »
// offers. Pure, or a throwaway folder.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { conversationStats, monthName, sinceChoice } from './welcome-pass.ts'

const DAY = 86_400_000
const NOW = Date.parse('2026-12-04T12:00:00Z')

describe('the conversations of this machine', () => {
  it('counted by their last change, never read: Claude Code by project, Codex by day', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-pass-'))
    const claude = path.join(root, 'claude')
    const codex = path.join(root, 'codex')
    const put = (file: string, ago: number) => {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, '{}\n')
      const at = new Date(NOW - ago)
      fs.utimesSync(file, at, at)
    }
    put(path.join(claude, '-home-a-shop', 'one.jsonl'), 2 * DAY)
    put(path.join(claude, '-home-a-shop', 'two.jsonl'), 40 * DAY)
    put(path.join(claude, '-home-a-blog', 'three.jsonl'), 200 * DAY)
    put(path.join(claude, '-home-a-blog', 'notes.txt'), 1 * DAY)
    put(path.join(codex, '2026', '11', '30', 'rollout-x.jsonl'), 4 * DAY)
    const s = await conversationStats(claude, codex, NOW)
    expect(s).toEqual({ claude: 3, codex: 1, total: 4, oldest: NOW - 200 * DAY, sinceCount: 3 })
    // Counted only: nothing written anywhere, the folders as they were.
    expect(fs.readdirSync(root).sort()).toEqual(['claude', 'codex'])
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('« since <month> » is the first day of the month three months back', () => {
    const at = sinceChoice(new Date(2026, 11, 4, 12).getTime())
    expect(at).toBe(new Date(2026, 8, 1).getTime())
    expect(sinceChoice(new Date(2026, 1, 15).getTime())).toBe(new Date(2025, 10, 1).getTime())
    expect(monthName(at, 'fr')).toBe('septembre')
    expect(monthName(at, 'en')).toBe('September')
  })
})

