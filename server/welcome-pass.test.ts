// The weevils pass's own logic (server/welcome-pass.ts): what it counts, what it asks, what it reads of the person's
// words, what it asks of git. Pure, or a throwaway folder.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { conversationStats, monthName, repoCounts, repoHealth, sinceChoice, tidyBrief } from './welcome-pass.ts'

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

describe('the projects', () => {
  const fake = (answers: Record<string, Record<string, string | null>>) => async (dir: string, args: string[]) => answers[dir]?.[args.join(' ')] ?? null

  it('on GitHub or not, the work saved there or not, asked of git only', async () => {
    const run = fake({
      '/p/shop': { 'remote get-url origin': 'git@github.com:alex/shop.git\n', 'status --porcelain --untracked-files=normal': '', 'rev-list --count @{u}..HEAD': '0\n' },
      '/p/blog': { 'remote get-url origin': 'https://github.com/alex/blog\n', 'status --porcelain --untracked-files=normal': ' M index.html\n', 'rev-list --count @{u}..HEAD': '0\n' },
      '/p/api': { 'remote get-url origin': 'https://github.com/alex/api\n', 'status --porcelain --untracked-files=normal': '', 'rev-list --count @{u}..HEAD': null },
      '/p/notes': { 'status --porcelain --untracked-files=normal': '' },
      '/p/lab': { 'remote get-url origin': 'https://gitlab.com/alex/lab\n', 'status --porcelain --untracked-files=normal': '', 'rev-list --count @{u}..HEAD': '0\n' },
    })
    const h = await repoHealth(['shop', 'blog', 'api', 'notes', 'lab'].map((name) => ({ name, dir: `/p/${name}` })), run)
    expect(h).toEqual([
      { name: 'shop', github: true, unsaved: false },
      { name: 'blog', github: true, unsaved: true },
      // A branch never pushed (no upstream): its work is on this machine only.
      { name: 'api', github: true, unsaved: true },
      { name: 'notes', github: false, unsaved: true },
      { name: 'lab', github: false, unsaved: false },
    ])
    expect(repoCounts(h)).toEqual({ total: 5, missing: 2, unsaved: 2 })
  })

  it('the tidying brief: the exact list and its rules (private, nothing public, nothing deleted, no secret)', () => {
    const brief = tidyBrief([
      { name: 'shop', github: true, unsaved: false },
      { name: 'blog', github: true, unsaved: true },
      { name: 'notes', github: false, unsaved: true },
    ])
    expect(brief).toContain('- blog: work not saved on GitHub\n- notes: no GitHub repository')
    expect(brief).not.toContain('- shop')
    expect(brief).toContain('gh repo create --private')
    expect(brief).toContain('Never make anything public, never delete or rewrite history, never commit a secret')
  })
})
