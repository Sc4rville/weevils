// What weevils' author has waiting for the next version (docs/release-workflow.md): the last numbered release (a tag
// `vX.Y.Z` on main) and what landed on next since, in the changelog's own plain words: the `### ` headlines (and their
// `- ` lines) added to docs/changelog.md between that tag and next. Read from git, never from a network: the author's
// weevils column shows it (next/src/own.tsx ReleaseBlock), and the release script uses it for the release's notes.
import { execFileSync } from 'node:child_process'
import type { ReleaseNote, ReleaseNotes } from '../shared/release-notes.ts'

export type { ReleaseNote, ReleaseNotes }

/** git's empty tree: « since the first commit » when no release exists yet. */
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'
const TAG = 'v[0-9]*.[0-9]*.[0-9]*'
const CHANGELOG = 'docs/changelog.md'

function git(dir: string, args: string[]): string {
  return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10_000, maxBuffer: 16 << 20 })
}

/** « v1.2.0 » → « 1.2 », « v1.2.3 » → « 1.2.3 » (as Settings → Version names them). */
export function releaseVersion(tag: string): string {
  const m = /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag)
  return m ? (m[3] === '0' ? `${m[1]}.${m[2]}` : `${m[1]}.${m[2]}.${m[3]}`) : tag
}

/** The headlines added in a unified diff of the changelog, with their bullets (a bullet's wrapped lines joined). */
export function addedNotes(diff: string): ReleaseNote[] {
  const notes: ReleaseNote[] = []
  let cur: ReleaseNote | null = null
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('+++') || raw.startsWith('---')) continue
    if (!raw.startsWith('+')) { cur = null; continue }
    const line = raw.slice(1)
    const head = /^###\s+(.+?)\s*$/.exec(line)
    if (head) { cur = { title: head[1], lines: [] }; notes.push(cur); continue }
    if (!cur) continue
    const bullet = /^\s*-\s+(.+?)\s*$/.exec(line)
    if (bullet) cur.lines.push(bullet[1])
    else if (/^\s+\S/.test(line) && cur.lines.length) cur.lines[cur.lines.length - 1] += ` ${line.trim()}`
    else if (/^#{1,2}\s/.test(line)) cur = null
  }
  return notes
}

/** The last release under `ref` and what came after it. A folder that is not a git checkout: nothing released, nothing
 *  pending. */
export function releaseNotes(dir: string, ref = 'HEAD'): ReleaseNotes {
  let tag = ''
  try { tag = git(dir, ['describe', '--tags', '--abbrev=0', '--match', TAG, ref]).trim() } catch { /* no release yet */ }
  let released: ReleaseNotes['released'] = null
  if (tag) {
    let at = 0
    try { at = Number(git(dir, ['for-each-ref', `refs/tags/${tag}`, '--format=%(creatordate:unix)']).trim()) * 1000 || 0 } catch { /* keeps 0 */ }
    released = { tag, version: releaseVersion(tag), at }
  }
  let commits = 0
  let notes: ReleaseNote[] = []
  try {
    commits = Number(git(dir, ['rev-list', '--count', tag ? `${tag}..${ref}` : ref]).trim()) || 0
    if (commits) notes = addedNotes(git(dir, ['diff', '--no-color', '--unified=0', tag || EMPTY_TREE, ref, '--', CHANGELOG]))
  } catch { /* not a checkout */ }
  return { released, pending: { commits, notes } }
}
