// What waits for the next version: the last `v*` tag and the changelog headlines added since (server/release-notes.ts).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { addedNotes, releaseNotes, releaseVersion } from './release-notes.ts'

const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.test', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' }
const git = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { env, encoding: 'utf8' })
function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-notes-'))
  git(dir, 'init', '-q', '-b', 'main')
  fs.mkdirSync(path.join(dir, 'docs'))
  return dir
}
const write = (dir: string, text: string, msg: string) => {
  fs.writeFileSync(path.join(dir, 'docs/changelog.md'), text)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', msg)
}

const V1 = `# Changelog

## 2026-12-06

### Older things
- They shipped in 1.0.
`
const NEXT = `# Changelog

## 2026-12-07

### Your own column at the top
- Your name and your photo, with the conversations
  that are just yours.
- Its page lists what is yours.

### Updates follow next
- The author's install takes every commit of next.

## 2026-12-06

### Older things
- They shipped in 1.0.
`

describe('what waits for the next version', () => {
  it('reads the last release and the headlines added since, in their own words', () => {
    const dir = repo()
    write(dir, V1, 'first')
    git(dir, 'tag', 'v1.0.0')
    write(dir, NEXT, 'second')
    fs.writeFileSync(path.join(dir, 'other.txt'), 'x')
    git(dir, 'add', '-A')
    git(dir, 'commit', '-q', '-m', 'third')
    const n = releaseNotes(dir)
    expect(n.released).toMatchObject({ tag: 'v1.0.0', version: '1.0' })
    expect(n.released!.at).toBeGreaterThan(Date.UTC(2020, 0, 1))
    expect(n.pending.commits).toBe(2)
    expect(n.pending.notes).toEqual([
      { title: 'Your own column at the top', lines: ['Your name and your photo, with the conversations that are just yours.', 'Its page lists what is yours.'] },
      { title: 'Updates follow next', lines: ["The author's install takes every commit of next."] },
    ])
  })
  it('right on a release: nothing waits', () => {
    const dir = repo()
    write(dir, V1, 'first')
    git(dir, 'tag', 'v1.0.0')
    expect(releaseNotes(dir)).toEqual({ released: expect.objectContaining({ tag: 'v1.0.0' }), pending: { commits: 0, notes: [] } })
  })
  it('before the first release: everything is waiting; a folder that is no checkout: nothing', () => {
    const dir = repo()
    write(dir, V1, 'first')
    const n = releaseNotes(dir)
    expect(n.released).toBeNull()
    expect(n.pending).toEqual({ commits: 1, notes: [{ title: 'Older things', lines: ['They shipped in 1.0.'] }] })
    expect(releaseNotes(fs.mkdtempSync(path.join(os.tmpdir(), 'wv-none-')))).toEqual({ released: null, pending: { commits: 0, notes: [] } })
  })
  it('the newest numbered tag counts; other tags do not', () => {
    const dir = repo()
    write(dir, V1, 'first')
    git(dir, 'tag', 'v1.0.0')
    write(dir, NEXT, 'second')
    git(dir, 'tag', 'v1.1.0')
    git(dir, 'tag', 'tryweevils-before-something')
    expect(releaseNotes(dir).released).toMatchObject({ tag: 'v1.1.0', version: '1.1' })
    expect(releaseVersion('v1.1.2')).toBe('1.1.2')
  })
  it('an edited line under an older headline is not a new note', () => {
    expect(addedNotes('@@ -5 +5 @@\n-- They shipped.\n+- They shipped in 1.0.\n')).toEqual([])
  })
})
