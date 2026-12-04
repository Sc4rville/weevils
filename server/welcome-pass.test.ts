// The weevils pass's own logic (server/welcome-pass.ts): what it counts, what it asks, what it reads of the person's
// words, what it asks of git. Pure, or a throwaway folder.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { conversationStats, convsAsk, monthName, readTopics, repoCounts, repoHealth, sinceArg, sinceChoice, tidyBrief, type ConversationStats } from './welcome-pass.ts'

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
    expect(s).toEqual({ claude: 3, codex: 1, total: 4, oldest: NOW - 200 * DAY, recent: 2, sinceCount: 3 })
    expect(convsAsk(s)).toBe('choose')
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('none, all in already (none older than the import took), or a choice', () => {
    const s = (total: number, recent: number): ConversationStats => ({ claude: total, codex: 0, total, oldest: 0, recent, sinceCount: total })
    expect(convsAsk(s(0, 0))).toBe('none')
    expect(convsAsk(s(12, 12))).toBe('all-in')
    expect(convsAsk(s(340, 25))).toBe('choose')
  })

  it('« since <month> » is the first day of the month three months back, as the backfill takes it', () => {
    const at = sinceChoice(new Date(2026, 11, 4, 12).getTime())
    expect(sinceArg(at)).toBe('2026-09-01')
    expect(sinceArg(sinceChoice(new Date(2026, 1, 15).getTime()))).toBe('2025-11-01')
    expect(monthName(at, 'fr')).toBe('septembre')
    expect(monthName(at, 'en')).toBe('September')
  })
})

describe('the topics the person writes', () => {
  it('a short list: each topic its own import, its words kept', () => {
    expect(readTopics('boutique, facturation')).toEqual(['boutique', 'facturation'])
    expect(readTopics('the shop and invoicing; Mobile App')).toEqual(['the shop', 'invoicing', 'mobile app'])
    expect(readTopics('site vitrine ou newsletter')).toEqual(['site vitrine', 'newsletter'])
    expect(readTopics('  Boutique , boutique ')).toEqual(['boutique'])
  })

  it('anything else is not a list of topics (it goes to weevboss as usual)', () => {
    expect(readTopics('')).toBeNull()
    expect(readTopics('what are my projects up to?')).toBeNull()
    expect(readTopics('look at https://example.com')).toBeNull()
    expect(readTopics('a, b, c, d, e, f, g')).toBeNull()
    expect(readTopics('je voudrais que tu reprennes tout ce que je faisais hier')).toBeNull()
    expect(readTopics('one\ntwo')).toBeNull()
    expect(readTopics('x'.repeat(121))).toBeNull()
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
