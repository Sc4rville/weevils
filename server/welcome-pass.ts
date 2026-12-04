// What the onboarding's conversations step counts (docs/onboarding.md): how many Claude Code and Codex conversations
// this machine holds, and how many « since <month> » brings. Read from the disk only, never a file's content (tested in
// welcome-pass.test.ts); the words are in server/i18n/onboarding.ts, the taps handled by server/setup.ts (act).
import fsp from 'node:fs/promises'
import path from 'node:path'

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
