// Closer material for a talk told in depth (docs/talks.md « Mental age », ages 10 and up): what is cheaply at hand and
// real. The commit a fact names (its message and the files it touched, `git show --stat`), and the own words of the
// requests it is about. Never a transcript, never more than a few hundred words.
import { execFile } from 'node:child_process'

export interface MaterialInput {
  /** The talk's headline, dek and facts: where commit ids and request ids are looked for. */
  text: string
  /** Requests the talk is about (their ids). */
  asks?: string[]
  /** The project's repository on this machine, when it has one here. */
  repoDir?: string
  /** A request of the ledger: its text and the person's own words. */
  ask?: (id: string) => { text: string; quote?: string; at?: number; status?: string } | undefined
  /** Told all the way down (ages 13 and 14): the change itself is read too, the first lines of the commit's patch,
   *  so the mechanism told is the real one and not a guess from a commit message. */
  deep?: boolean
  /** For the tests. */
  git?: (dir: string, args: string[]) => Promise<string>
}

/** How much of a commit's patch is read for a telling all the way down. */
export const PATCH_MAX = 5000

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

/** Commit ids named in a text: 7 to 40 hex characters with at least one letter and one digit (never a plain number or
 *  a word like « facade »). */
export function commitIds(text: string): string[] {
  const found = text.match(/\b[0-9a-f]{7,40}\b/g) ?? []
  return [...new Set(found.filter((x) => /[a-f]/.test(x) && /\d/.test(x)))].slice(0, 2)
}
/** Request ids named in a text (r1040). */
export function askIds(text: string): string[] {
  return [...new Set(text.match(/\br\d{1,6}\b/g) ?? [])].slice(0, 3)
}

const run = (dir: string, args: string[]): Promise<string> =>
  new Promise((resolve) => {
    execFile('git', ['-C', dir, ...args], { timeout: 4000, maxBuffer: 1 << 20 }, (err, stdout) => resolve(err ? '' : String(stdout)))
  })

export async function talkMaterial(i: MaterialInput): Promise<string> {
  const out: string[] = []
  if (i.repoDir) {
    for (const id of commitIds(i.text)) {
      // The id comes from a fact's text: only ever passed as a revision, after « -- »-safe checks (hex only).
      const shown = (await (i.git ?? run)(i.repoDir, ['show', '--stat=100', '--stat-count=12', '--no-color', '--format=%h %ad%n%s%n%n%b', '--date=short', `${id}^{commit}`]).catch(() => '')).trim()
      if (shown) out.push(`Commit ${id}:\n${clip(shown, 1400)}`) // i18n-ignore: model context, never shown
      if (shown && i.deep) {
        // The patch without its noise: no binary, no lock files, three lines around each change.
        const patch = (await (i.git ?? run)(i.repoDir, ['show', '--no-color', '--format=', '--unified=3', '--no-ext-diff', `${id}^{commit}`, '--', '.', ':(exclude)*.lock', ':(exclude)package-lock.json', ':(exclude)*.snap', ':(exclude)*.min.*']).catch(() => '')).trim()
        if (patch) out.push(`What commit ${id} changed (the start of its patch):\n${clip(patch, PATCH_MAX)}`) // i18n-ignore: model context, never shown
      }
    }
  }
  const ids = [...new Set([...(i.asks ?? []), ...askIds(i.text)])].slice(0, 4)
  for (const id of ids) {
    const a = i.ask?.(id)
    if (!a) continue
    const words = a.quote && a.quote !== a.text ? ` — the person's own words: “${clip(a.quote.replace(/\s+/g, ' '), 300)}”` : '' // i18n-ignore: model context, never shown
    out.push(`Request ${id}${a.status ? ` [${a.status}]` : ''}: ${clip(a.text.replace(/\s+/g, ' '), 240)}${words}`) // i18n-ignore: model context, never shown
  }
  return clip(out.join('\n\n'), i.deep ? 3200 + 2 * PATCH_MAX : 3200)
}
