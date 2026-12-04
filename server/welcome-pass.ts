// The weevils pass (docs/onboarding.md « The pass »): right after the hello, weevils offers to put the person's work in
// order in three steps (Claude, their conversations, their projects), from what it finds on the machine. Asked
// 2026-12-02 and 2026-12-04 (r961, r965): « au début le pass weevils… combien de conv tu veux synchro, organiser ses
// repos… qu'il se sente guidé entre d'excellentes mains, mais pas comme un bébé ». No model decides any of it: the
// counts here, the words in server/i18n/journey.ts, the taps handled by server/setup.ts (act). Everything here is pure
// or reads the disk only (tested in welcome-pass.test.ts).
import { execFile } from 'node:child_process'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { macGuarded } from './platform.ts'

export interface ConversationStats {
  claude: number
  codex: number
  total: number
  /** The oldest one's last change (ms), 0 when there is none. */
  oldest: number
  /** Those changed since `since` (sinceChoice): what « since <month> » brings. */
  sinceCount: number
}

/** Every Claude Code and Codex conversation file of this machine, counted by its last change (never read, never
 *  copied: nothing is copied before the person's yes, server/weevbook/consent.ts). */
export async function conversationStats(claudeDir: string, codexDir: string, now = Date.now()): Promise<ConversationStats> {
  const s: ConversationStats = { claude: 0, codex: 0, total: 0, oldest: 0, sinceCount: 0 }
  const since = sinceChoice(now)
  const count = async (file: string, tool: 'claude' | 'codex') => {
    const st = await fsp.stat(file).catch(() => null)
    if (!st?.isFile()) return
    s[tool]++
    s.total++
    if (!s.oldest || st.mtimeMs < s.oldest) s.oldest = st.mtimeMs
    if (st.mtimeMs >= since) s.sinceCount++
  }
  for (const d of await fsp.readdir(claudeDir).catch(() => [] as string[])) {
    for (const f of await fsp.readdir(path.join(claudeDir, d)).catch(() => [] as string[])) if (f.endsWith('.jsonl')) await count(path.join(claudeDir, d, f), 'claude')
  }
  const walk = async (dir: string, depth: number): Promise<void> => {
    if (depth > 5) return
    for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) await walk(p, depth + 1)
      else if (e.name.endsWith('.jsonl')) await count(p, 'codex')
    }
  }
  await walk(codexDir, 0)
  return s
}

/** « Since <month> »: the first day of the month three months back (2026-12-04 → 2026-09-01, local time). */
export function sinceChoice(now = Date.now()): number {
  const d = new Date(now)
  return new Date(d.getFullYear(), d.getMonth() - 3, 1).getTime()
}

/** A month as the person reads it (« mars », « March »). */
export const monthName = (at: number, lang: string): string => new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', { month: 'long' }).format(new Date(at))

// ---------------------------------------------------------------- step 3, the projects

export interface RepoHealth {
  name: string
  /** Its origin is on GitHub. */
  github: boolean
  /** Work not saved there: changes not committed, or commits not pushed (or no remote to push to). */
  unsaved: boolean
}

type Git = (dir: string, args: string[]) => Promise<string | null>
const git: Git = (dir, args) =>
  new Promise((resolve) => {
    execFile('git', ['-C', dir, ...args], { timeout: 5000, maxBuffer: 1 << 20 }, (err, out) => resolve(err ? null : String(out)))
  })

/** Each project's main folder: on GitHub or not, work saved there or not. Asked of git, read only, a few at a time. */
export async function repoHealth(repos: { name: string; dir: string }[], run: Git = git, guarded: (dir: string) => boolean = macGuarded): Promise<RepoHealth[]> {
  const one = async (r: { name: string; dir: string }): Promise<RepoHealth> => {
    const url = (await run(r.dir, ['remote', 'get-url', 'origin']))?.trim() ?? ''
    const github = /github\.com[:/]/i.test(url)
    const dirty = !!(await run(r.dir, ['status', '--porcelain', '--untracked-files=normal']))?.trim()
    const ahead = url ? Number((await run(r.dir, ['rev-list', '--count', '@{u}..HEAD']))?.trim() ?? 'NaN') : NaN
    // No remote, or a branch never pushed (no upstream): its work is on this machine only.
    return { name: r.name, github, unsaved: dirty || !(ahead === 0) }
  }
  const out: RepoHealth[] = []
  // A project in a folder macOS guards (~/Documents/X…) is left out: git there would be a permission prompt naming
  // weevils, on weevils' own initiative (2026-12-04, a friend's new Mac).
  repos = repos.filter((r) => !guarded(r.dir))
  for (let i = 0; i < Math.min(repos.length, 60); i += 6) out.push(...(await Promise.all(repos.slice(i, i + 6).map(one))))
  return out
}

export interface RepoCounts {
  total: number
  /** Not on GitHub. */
  missing: number
  /** On GitHub, with work not saved there. */
  unsaved: number
}
export function repoCounts(h: RepoHealth[]): RepoCounts {
  return { total: h.length, missing: h.filter((r) => !r.github).length, unsaved: h.filter((r) => r.github && r.unsaved).length }
}

/** What an agent is asked when the person taps « tidy them »: the exact list, the rules (private, nothing published,
 *  nothing deleted). The person's own words go to weevboss; this brief is for it only. */
export function tidyBrief(h: RepoHealth[]): string {
  const todo = h.filter((r) => !r.github || r.unsaved)
  const lines = todo.map((r) => `- ${r.name}: ${!r.github ? 'no GitHub repository' : 'work not saved on GitHub'}`)
  return [
    'The user tapped "tidy my projects" in their welcome (weevils\' own step 3; their request now).',
    'For each project below: a project with no GitHub repository gets a new PRIVATE repository on their GitHub (gh repo create --private, the folder\'s name), its work committed and pushed; a project with work not saved gets its changes committed (a plain message saying what changed) and pushed to its own branch, never forced, never on someone else\'s branch.',
    'Never make anything public, never delete or rewrite history, never commit a secret (.env, keys: add them to .gitignore instead). One session for all of it is enough.',
    'When done, one short message: how many repositories were created and how many projects saved, each with its link.',
    `The projects:\n${lines.join('\n')}`,
  ].join('\n')
}
