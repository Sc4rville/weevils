// Edge → stable (scripts/promote.mjs): which main commit goes out, under which number, with which notes.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { CLEAN_MS, changelogSections, edgeStanding, manifestLine, nextVersion, pickRelease, releaseNotes } from './promote.mjs'

const sha = (c: string) => c.repeat(40).slice(0, 40)
const H = 3600_000
const NOW = Date.parse('2026-12-10T12:00:00Z')
const at = (msAgo: number) => new Date(NOW - msAgo).toISOString()
const st = (state: string, msAgo: number, description = '') => ({ context: 'weevils/edge', state, description, created_at: at(msAgo) })

describe('the number', () => {
  it('first release: the next minor step of package.json', () => {
    expect(nextVersion([], '0.1.0')).toBe('v0.2.0')
  })
  it('then the last tag plus one minor step, whatever order the tags come in', () => {
    expect(nextVersion([{ name: 'v0.3.0', sha: sha('a') }, { name: 'v0.10.0', sha: sha('b') }, { name: 'v0.9.2', sha: sha('c') }], '0.1.0')).toBe('v0.11.0')
  })
  it('tags that are not versions are ignored', () => {
    expect(nextVersion([{ name: 'release/public-0.1.0-rc.2', sha: sha('a') }, { name: 'vnext', sha: sha('b') }], '0.1.0')).toBe('v0.2.0')
  })
})

describe('where a commit stands on edge', () => {
  it('the latest state, the 48 hours counted from the first status', () => {
    const s = edgeStanding([st('success', 1 * H, '48 h clean on edge'), st('pending', 50 * H), { context: 'ci', state: 'failure', created_at: at(0) }])
    expect(s).toEqual({ state: 'success', description: '48 h clean on edge', since: NOW - 50 * H })
  })
  it('no weevils/edge status: unknown', () => {
    expect(edgeStanding([{ context: 'ci', state: 'success', created_at: at(0) }])).toBeNull()
  })
})

describe('which commit goes out', () => {
  const tags = [{ name: 'v0.4.0', sha: sha('0') }]
  const base = { tags, pkgVersion: '0.1.0', now: NOW }

  it('the newest commit with 48 clean hours on edge', () => {
    const commits = [
      { sha: sha('3'), statuses: [st('pending', 2 * H)] },
      { sha: sha('2'), statuses: [st('success', 1 * H), st('pending', 49 * H)] },
      { sha: sha('1'), statuses: [st('success', 30 * H), st('pending', 80 * H)] },
    ]
    expect(pickRelease({ ...base, commits })).toEqual({ sha: sha('2'), version: 'v0.5.0', previous: sha('0'), early: false })
  })
  it('a commit that failed on edge never goes out; an older clean one still can', () => {
    const commits = [
      { sha: sha('3'), statuses: [st('failure', 1 * H, 'rolled back'), st('success', 3 * H), st('pending', 60 * H)] },
      { sha: sha('2'), statuses: [st('success', 5 * H), st('pending', 70 * H)] },
    ]
    expect(pickRelease({ ...base, commits })).toMatchObject({ sha: sha('2') })
  })
  it('a success set before 48 hours (by hand, too early) is not enough', () => {
    const commits = [{ sha: sha('2'), statuses: [st('success', 1 * H), st('pending', 10 * H)] }]
    expect(pickRelease({ ...base, commits })).toMatchObject({ sha: null })
  })
  it('exactly 48 hours is enough', () => {
    const commits = [{ sha: sha('2'), statuses: [st('success', 0), st('pending', CLEAN_MS)] }]
    expect(pickRelease({ ...base, commits })).toMatchObject({ sha: sha('2') })
  })
  it('nothing clean since the last release: nothing, with the reason', () => {
    const r = pickRelease({ ...base, commits: [{ sha: sha('2'), statuses: [st('pending', 2 * H)] }, { sha: sha('1'), statuses: [] }] })
    expect(r).toEqual({ sha: null, why: expect.stringMatching(/48 hours/) })
  })
  it('promote now: skips the 48 hours for the commit asked', () => {
    const commits = [{ sha: sha('3'), statuses: [] }, { sha: sha('2'), statuses: [st('pending', 2 * H)] }]
    expect(pickRelease({ ...base, commits, sha: sha('2') })).toEqual({ sha: sha('2'), version: 'v0.5.0', previous: sha('0'), early: true })
  })
  it('promote now never releases a commit that failed on edge (skipped, rolled back, crashed)', () => {
    const commits = [{ sha: sha('2'), statuses: [st('failure', 1 * H, 'skipped by the maintainer')] }]
    expect(pickRelease({ ...base, commits, sha: sha('2') })).toEqual({ sha: null, why: expect.stringMatching(/skipped by the maintainer/) })
  })
  it('promote now on a commit already released (not in the newer list): refused', () => {
    expect(pickRelease({ ...base, commits: [], sha: sha('0') })).toMatchObject({ sha: null })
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
  it('first release: the newest three sections', () => {
    expect(changelogSections(releaseNotes(v2, null)).length).toBe(3)
  })
  it('nothing changed: empty', () => {
    expect(releaseNotes(v1, v1)).toBe('')
  })
})

describe('the CLI', () => {
  const cli = path.join(import.meta.dirname, 'promote.mjs')
  it('manifest prints the line', () => {
    expect(execFileSync(process.execPath, [cli, 'manifest', sha('b'), 'v0.2.0', '1765000000'], { encoding: 'utf8' })).toBe(`weevils-release stable ${sha('b')} v0.2.0 1765000000\n`)
  })
  it('an unknown command fails with its usage', () => {
    expect(() => execFileSync(process.execPath, [cli, 'nope'], { encoding: 'utf8', stdio: 'pipe' })).toThrow(/usage/)
  })
})

// The pick command end to end: a real git history (origin/main, a v-tag), GitHub's statuses from a stand-in `gh`.
describe('pick, from git and gh', () => {
  const cli = path.join(import.meta.dirname, 'promote.mjs')
  const gitEnv = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
  const setup = () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-promote-'))
    const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, env: { ...process.env, ...gitEnv }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    g(root, 'init', '-q', '--bare', '-b', 'main', 'origin.git')
    g(root, 'clone', '-q', path.join(root, 'origin.git'), 'w')
    const w = path.join(root, 'w')
    fs.writeFileSync(path.join(w, 'package.json'), '{"version":"0.1.0"}\n')
    const shas: string[] = []
    for (const n of ['c0', 'c1', 'c2', 'c3']) {
      fs.writeFileSync(path.join(w, 'f'), n)
      g(w, 'add', '-A')
      g(w, 'commit', '-q', '-m', n)
      shas.push(g(w, 'rev-parse', 'HEAD'))
    }
    g(w, 'tag', '-a', 'v0.4.0', shas[0], '-m', 'v0.4.0')
    g(w, 'push', '-q', 'origin', 'main', '--tags')
    g(w, 'fetch', '-q', 'origin')
    const bin = path.join(root, 'bin')
    fs.mkdirSync(bin)
    // gh api repos/<repo>/commits/<sha>/statuses?per_page=100 → the fixture for <sha>; a log of what was asked.
    fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\necho "$*" >> "${root}/gh.log"\nsha=$(printf '%s' "$2" | sed -n 's|.*/commits/\\([0-9a-f]*\\)/statuses.*|\\1|p')\ncat "${root}/st-$sha.json" 2>/dev/null || echo '[]'\n`, { mode: 0o755 })
    const status = (s: string, list: unknown[]) => fs.writeFileSync(path.join(root, `st-${s}.json`), JSON.stringify(list))
    const pick = (...a: string[]) => execFileSync(process.execPath, [cli, 'pick', ...a], { cwd: w, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, GITHUB_REPOSITORY: 'owner/repo' }, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    return { root, shas, status, pick, asked: () => fs.readFileSync(path.join(root, 'gh.log'), 'utf8') }
  }
  const real = (state: string, hoursAgo: number) => ({ context: 'weevils/edge', state, created_at: new Date(Date.now() - hoursAgo * H).toISOString() })

  it('the newest clean commit since the tag, the next number; stops asking GitHub at the first clean one', () => {
    const t = setup()
    t.status(t.shas[3], [real('pending', 3)])
    t.status(t.shas[2], [real('success', 1), real('pending', 50)])
    t.status(t.shas[1], [real('success', 30), real('pending', 90)])
    expect(JSON.parse(t.pick())).toEqual({ sha: t.shas[2], version: 'v0.5.0', previous: t.shas[0], early: false })
    expect(t.asked()).not.toContain(t.shas[1])
    expect(t.asked()).not.toContain(t.shas[0])
    fs.rmSync(t.root, { recursive: true, force: true })
  })
  it('nothing clean: {}', () => {
    const t = setup()
    t.status(t.shas[3], [real('pending', 3)])
    expect(t.pick()).toBe('{}')
    fs.rmSync(t.root, { recursive: true, force: true })
  })
  it('promote now with a short commit: that one, early', () => {
    const t = setup()
    expect(JSON.parse(t.pick('--sha', t.shas[1].slice(0, 9)))).toMatchObject({ sha: t.shas[1], version: 'v0.5.0', early: true })
    fs.rmSync(t.root, { recursive: true, force: true })
  })
})
