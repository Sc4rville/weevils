// Shipping a version (scripts/ship.mjs, docs/release-workflow.md): next's commit goes to main as a numbered release,
// on the author's word only, with the changelog's plain words as its notes.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { changelogSections, manifestLine, mayShip, nextVersion, releaseNotes, ship, versionName } from './ship.mjs'

const sha = (c: string) => c.repeat(40).slice(0, 40)

describe('the number', () => {
  it('the first version is 1.0; then the last tag plus one minor step, whatever order the tags come in', () => {
    expect(nextVersion([])).toBe('v1.0.0')
    expect(nextVersion([{ name: 'v1.3.0', sha: sha('a') }, { name: 'v1.10.0', sha: sha('b') }, { name: 'v1.9.2', sha: sha('c') }])).toBe('v1.11.0')
  })
  it('a number of the author\'s own, written as they say it; never one at or below the last', () => {
    const tags = [{ name: 'v1.1.0', sha: sha('a') }]
    expect(nextVersion(tags, '2.0')).toBe('v2.0.0')
    expect(nextVersion(tags, 'v1.1.1')).toBe('v1.1.1')
    expect(nextVersion(tags, '2')).toBe('v2.0.0')
    expect(() => nextVersion(tags, '1.1')).toThrow(/not after/)
    expect(() => nextVersion(tags, 'one')).toThrow(/not a version/)
  })
  it('tags that are not versions are ignored', () => {
    expect(nextVersion([{ name: 'release/public-0.1.0-rc.2', sha: sha('a') }, { name: 'vnext', sha: sha('b') }, { name: 'tryweevils-before-x', sha: sha('c') }])).toBe('v1.0.0')
  })
  it('reads as Settings shows it', () => {
    expect(versionName('v1.1.0')).toBe('1.1')
    expect(versionName('v1.1.2')).toBe('1.1.2')
  })
})

describe('whether next may ship', () => {
  const last = { name: 'v1.0.0', sha: sha('0') }
  it('yes when main is inside next and next has something new', () => {
    expect(mayShip({ mainInNext: true, nextSha: sha('1'), last, verdict: '' })).toEqual({ ok: true })
    expect(mayShip({ mainInNext: true, nextSha: sha('1'), last, verdict: 'green' })).toEqual({ ok: true })
  })
  it('never when main has commits next lacks, nothing is new, or the checks found next red', () => {
    expect(mayShip({ mainInNext: false, nextSha: sha('1'), last, verdict: '' }).why).toMatch(/main has commits/)
    expect(mayShip({ mainInNext: true, nextSha: sha('0'), last, verdict: '' }).why).toMatch(/nothing new on next since 1.0/)
    expect(mayShip({ mainInNext: true, nextSha: sha('1'), last, verdict: 'red' }).why).toMatch(/checks failed/)
    expect(mayShip({ mainInNext: true, nextSha: sha('1'), last, verdict: 'pending' }).why).toMatch(/have not finished/)
  })
})

describe('the manifest line', () => {
  it('one line: commit, number, time', () => {
    expect(manifestLine(sha('a'), 'v0.5.0', 1765000000)).toBe(`weevils-release stable ${sha('a')} v0.5.0 1765000000\n`)
  })
  it('refuses what it cannot sign as it is', () => {
    expect(() => manifestLine('abc', 'v0.5.0', 1)).toThrow()
    expect(() => manifestLine(sha('a'), '0.5', 1)).toThrow()
    expect(() => manifestLine(sha('a'), 'v0.5.0', 0)).toThrow()
  })
})

describe('the release notes', () => {
  const v1 = '# Changelog\n\nIntro.\n\n## 2026-12-04\n\n### Old thing\n- a\n'
  const v2 = '# Changelog\n\nIntro.\n\n## 2026-12-06\n\n### New thing\n- b\n\n## 2026-12-05\n\n### Middle thing\n- c\n\n## 2026-12-04\n\n### Old thing\n- a\n'
  it('cut by date', () => {
    expect(changelogSections(v2).map((s) => s.date)).toEqual(['2026-12-06', '2026-12-05', '2026-12-04'])
  })
  it('the sections new since the previous release, whole', () => {
    const n = releaseNotes(v2, v1)
    expect(n).toContain('### New thing')
    expect(n).toContain('### Middle thing')
    expect(n).not.toContain('Old thing')
    expect(n).not.toContain('Intro')
  })
  it('a section of the same day that grew after the previous release comes again, whole', () => {
    const grown = v1.replace('- a\n', '- a\n\n### Late thing\n- d\n')
    expect(releaseNotes(grown, v1)).toContain('### Late thing')
  })
  it('a heading with words after its date counts, beside another heading of the same day', () => {
    const titled = v1.replace('## 2026-12-04', '## 2026-12-06 — Terminal conversations\n\n- e\n\n## 2026-12-04')
    expect(changelogSections(titled).map((s) => s.date)).toEqual(['2026-12-06', '2026-12-04'])
    const n = releaseNotes(titled, v1)
    expect(n).toContain('## 2026-12-06 — Terminal conversations')
    expect(n).toContain('- e')
    expect(n).not.toContain('Old thing')
    const both = titled.replace('## 2026-12-04', '## 2026-12-06\n\n### Same day\n- f\n\n## 2026-12-04')
    expect(releaseNotes(both, titled)).toContain('### Same day')
    expect(releaseNotes(both, titled)).not.toContain('Terminal conversations')
  })
  it('first release: the newest three sections', () => {
    expect(changelogSections(releaseNotes(v2, null)).length).toBe(3)
  })
  it('nothing changed: empty', () => {
    expect(releaseNotes(v1, v1)).toBe('')
  })
})

describe('the CLI', () => {
  const cli = path.join(import.meta.dirname, 'ship.mjs')
  it('manifest prints the line', () => {
    expect(execFileSync(process.execPath, [cli, 'manifest', sha('b'), 'v1.1.0', '1765000000'], { encoding: 'utf8' })).toBe(`weevils-release stable ${sha('b')} v1.1.0 1765000000\n`)
  })
})

// Shipping end to end: a real origin with main (v1.0.0) and next ahead of it, a checkout that fetches from it.
describe('ship, from git', { timeout: 30_000 }, () => {
  const env = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
  const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, env: { ...process.env, ...env }, encoding: 'utf8' }).trim()
  const log = '# Changelog\n\n## 2026-12-06\n\n### Old thing\n- a\n'
  function world() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-ship-'))
    git(root, 'init', '-q', '--bare', '-b', 'main', 'origin.git')
    const origin = path.join(root, 'origin.git')
    const w = path.join(root, 'w')
    git(root, 'clone', '-q', origin, w)
    fs.mkdirSync(path.join(w, 'docs'))
    fs.writeFileSync(path.join(w, 'docs', 'changelog.md'), log)
    git(w, 'add', '-A'); git(w, 'commit', '-q', '-m', 'one')
    git(w, 'tag', '-a', 'v1.0.0', '-m', 'weevils 1.0')
    git(w, 'push', '-q', 'origin', 'main', 'main:next', 'v1.0.0')
    fs.writeFileSync(path.join(w, 'docs', 'changelog.md'), log.replace('## 2026-12-06', '## 2026-12-07\n\n### New thing\n- b\n\n## 2026-12-06'))
    git(w, 'commit', '-q', '-am', 'two')
    git(w, 'push', '-q', 'origin', 'HEAD:next')
    // The author's checkout: on next, never moved by shipping.
    const me = path.join(root, 'me')
    git(root, 'clone', '-q', '-b', 'next', origin, me)
    return { root, origin, w, me, verdicts: path.join(root, 'ci') }
  }
  const quiet = () => undefined
  const id = { ...process.env, ...env }
  it('main goes to next\'s commit with the tag and its notes; the checkout stays where it was', () => {
    const x = world()
    const next = git(x.origin, 'rev-parse', 'next')
    const dry = ship(['--dry-run'], { cwd: x.me, verdicts: x.verdicts, out: quiet, env: id })
    expect(dry).toEqual({ version: 'v1.1.0', sha: next, dry: true })
    expect(git(x.origin, 'rev-parse', 'main')).not.toBe(next)
    fs.mkdirSync(x.verdicts)
    fs.writeFileSync(path.join(x.verdicts, next), 'green\n')
    const lines: string[] = []
    expect(ship([], { cwd: x.me, verdicts: x.verdicts, out: (l) => lines.push(l), env: id })).toEqual({ version: 'v1.1.0', sha: next, dry: false })
    expect(git(x.origin, 'rev-parse', 'main')).toBe(next)
    expect(git(x.origin, 'rev-list', '-n1', 'v1.1.0')).toBe(next)
    const notes = git(x.origin, 'tag', '-l', '--format=%(contents)', 'v1.1.0')
    expect(notes).toMatch(/^weevils 1\.1\n\n## 2026-12-07\n\n### New thing/)
    expect(notes).not.toContain('Old thing')
    expect(lines.join('\n')).toMatch(/weevils 1\.1: next's \w{7}, 1 commit since 1\.0, checks green[\s\S]*shipped/)
    expect(git(x.me, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('next')
    // Again with nothing new: refused, nothing moves.
    expect(() => ship([], { cwd: x.me, verdicts: x.verdicts, out: quiet, env: id })).toThrow(/nothing new on next since 1\.1/)
  })
  it('refused, nothing moves: next red at the checks, or main with commits next lacks', () => {
    const x = world()
    const main = git(x.origin, 'rev-parse', 'main')
    const next = git(x.origin, 'rev-parse', 'next')
    fs.mkdirSync(x.verdicts)
    fs.writeFileSync(path.join(x.verdicts, next), 'red\n')
    expect(() => ship([], { cwd: x.me, verdicts: x.verdicts, out: quiet, env: id })).toThrow(/checks failed/)
    fs.rmSync(path.join(x.verdicts, next))
    // Next to the setup server, not judged yet: still being checked.
    expect(() => ship([], { cwd: x.me, verdicts: x.verdicts, out: quiet, env: id })).toThrow(/have not finished/)
    fs.rmSync(x.verdicts, { recursive: true })
    git(x.w, 'checkout', '-q', '-b', 'side', main)
    git(x.w, 'commit', '-q', '--allow-empty', '-m', 'straight onto main')
    git(x.w, 'push', '-q', 'origin', 'HEAD:main')
    expect(() => ship([], { cwd: x.me, verdicts: x.verdicts, out: quiet, env: id })).toThrow(/main has commits/)
    expect(git(x.origin, 'tag', '-l', 'v1.1.0')).toBe('')
  })
  it('the author\'s own words for the notes, and a number of their own', () => {
    const x = world()
    const words = path.join(x.root, 'notes.md')
    fs.writeFileSync(words, 'Two weeks of calm work.\n')
    expect(ship(['2.0', '--notes', words], { cwd: x.me, verdicts: x.verdicts, out: quiet, env: id }).version).toBe('v2.0.0')
    expect(git(x.origin, 'tag', '-l', '--format=%(contents)', 'v2.0.0')).toBe('weevils 2.0\n\nTwo weeks of calm work.')
  })
})
