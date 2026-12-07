#!/usr/bin/env node
// Edge → stable, without a button (docs/updates.md « From main to stable, without a button »). The pure part picks the
// main commit to release and its number, writes the stable manifest line and the release notes; the thin CLI below
// feeds it from git and GitHub (`gh api`) for docs/ci/promote.yml.
//
// - A commit is released once an edge install that reports (server/edge-report.ts) says it ran 48 hours cleanly: its
//   GitHub commit status `weevils/edge` is `success`, and its first `weevils/edge` status is 48 hours old or more
//   (checked here again, so a status set too early is not enough).
// - The newest such commit newer than the last release wins; a commit whose `weevils/edge` is `failure` (rolled back,
//   crashed, skipped by the maintainer) never goes out, even asked by hand.
// - « Promote now » (the workflow run by hand with a commit) skips the 48 hours, nothing else.
// - The number: the last `vX.Y.Z` tag plus one minor step (`v0.3.0` → `v0.4.0`); the first release is the next minor
//   step of package.json's version (0.1.0 → v0.2.0).
//
// Usage (the workflow; GH_TOKEN and GITHUB_REPOSITORY set):
//   node scripts/promote.mjs pick [--sha <commit>]          → {"sha":…,"version":…,"previous":…} or {} on stdout
//   node scripts/promote.mjs notes <previous sha|-> <sha>   → the release notes (Markdown) on stdout
//   node scripts/promote.mjs manifest <sha> <vX.Y.Z> [<unix seconds>]  → the stable.txt line
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const CONTEXT = 'weevils/edge'
export const CLEAN_MS = 48 * 3600_000
const SHA = /^[0-9a-f]{40}$/
const VERSION = /^v(\d+)\.(\d+)\.(\d+)$/

/** @param {string} v */
export function parseVersion(v) {
  const m = VERSION.exec(v)
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

/**
 * The highest `vX.Y.Z` among the tags, or null.
 * @param {{ name: string, sha: string }[]} tags
 */
export function lastRelease(tags) {
  let best = null
  for (const t of tags) {
    const v = parseVersion(t.name)
    if (!v) continue
    const b = best && parseVersion(best.name)
    if (!b || v[0] > b[0] || (v[0] === b[0] && (v[1] > b[1] || (v[1] === b[1] && v[2] > b[2])))) best = t
  }
  return best
}

/**
 * The next number: the last tag's next minor step; with no tag yet, the next minor step of package.json's version.
 * @param {{ name: string, sha: string }[]} tags
 * @param {string} pkgVersion
 */
export function nextVersion(tags, pkgVersion) {
  const last = lastRelease(tags)
  const base = last ? parseVersion(last.name) : parseVersion(`v${pkgVersion}`)
  if (!base) throw new Error(`no version to start from (package.json says ${pkgVersion})`)
  return `v${base[0]}.${base[1] + 1}.0`
}

/**
 * Where a commit stands on edge, from its `weevils/edge` statuses (any order): the latest state, and when the first
 * one was set (the start of its 48 hours).
 * @param {{ context: string, state: string, description?: string, created_at: string }[]} statuses
 */
export function edgeStanding(statuses) {
  const mine = statuses.filter((s) => s.context === CONTEXT).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  if (!mine.length) return null
  return { state: mine[0].state, description: mine[0].description ?? '', since: Date.parse(mine[mine.length - 1].created_at) }
}

/**
 * The commit to release, or null with the reason.
 * @param {{
 *   commits: { sha: string, statuses: { context: string, state: string, description?: string, created_at: string }[] }[],
 *   tags: { name: string, sha: string }[],
 *   pkgVersion: string,
 *   now: number,
 *   sha?: string,
 * }} o  commits: main's commits newer than the last release, newest first.
 * @returns {{ sha: string, version: string, previous: string | null, early: boolean } | { sha: null, why: string }}
 */
export function pickRelease(o) {
  const last = lastRelease(o.tags)
  const out = (sha, early) => ({ sha, version: nextVersion(o.tags, o.pkgVersion), previous: last?.sha ?? null, early })
  if (o.sha) {
    const c = o.commits.find((x) => x.sha === o.sha)
    if (!c) return { sha: null, why: `${o.sha.slice(0, 7)} is not a main commit newer than the last release` }
    const st = edgeStanding(c.statuses)
    if (st?.state === 'failure') return { sha: null, why: `${o.sha.slice(0, 7)} failed on edge (${st.description || 'failure'}): not released` }
    return out(c.sha, true)
  }
  for (const c of o.commits) {
    const st = edgeStanding(c.statuses)
    if (!st || st.state !== 'success') continue
    if (o.now - st.since < CLEAN_MS) continue
    return out(c.sha, false)
  }
  return { sha: null, why: 'no main commit has run 48 hours cleanly on edge since the last release' }
}

/** The stable manifest: one line, signed as it is (docs/updates.md « A version »). */
export function manifestLine(sha, version, unixSeconds) {
  if (!SHA.test(sha)) throw new Error(`not a full commit sha: ${sha}`)
  if (!parseVersion(version)) throw new Error(`not a version: ${version}`)
  if (!Number.isInteger(unixSeconds) || unixSeconds <= 0) throw new Error(`not a time: ${unixSeconds}`)
  return `weevils-release stable ${sha} ${version} ${unixSeconds}\n`
}

/**
 * docs/changelog.md cut into its dated sections (`## YYYY-MM-DD`), newest first as written.
 * @param {string} md
 */
export function changelogSections(md) {
  const out = []
  let cur = null
  for (const line of md.split('\n')) {
    const h = /^## (\d{4}-\d{2}-\d{2})\s*$/.exec(line)
    if (h) {
      cur = { date: h[1], lines: [line] }
      out.push(cur)
    } else if (cur) cur.lines.push(line)
  }
  return out.map((s) => ({ date: s.date, text: s.lines.join('\n').trim() }))
}

/**
 * The release notes: the changelog's sections that are new or changed since the previous release (whole sections, as
 * written); for a first release, the newest three.
 * @param {string} now the changelog at the commit released
 * @param {string | null} before the changelog at the previous release, or null
 */
export function releaseNotes(now, before) {
  const cur = changelogSections(now)
  const picked = before === null
    ? cur.slice(0, 3)
    : (() => {
        const old = new Map(changelogSections(before).map((s) => [s.date, s.text]))
        return cur.filter((s) => old.get(s.date) !== s.text)
      })()
  const text = picked.map((s) => s.text).join('\n\n')
  // GitHub refuses a release body over 125 000 characters.
  return (text.length > 120_000 ? text.slice(0, 120_000) + '\n\n…' : text) + (text ? '\n' : '')
}

// ---------------------------------------------------------------- the CLI (git and gh)

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20, ...opts }).trim()
const git = (...args) => run('git', args)
const gh = (...args) => JSON.parse(run('gh', ['api', ...args]) || 'null')

function cliPick(argv) {
  const repo = process.env.GITHUB_REPOSITORY
  if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('GITHUB_REPOSITORY (owner/repo) is not set')
  const i = argv.indexOf('--sha')
  let sha = i >= 0 ? argv[i + 1] : ''
  if (sha) {
    if (!/^[0-9a-f]{7,40}$/.test(sha)) throw new Error(`not a commit: ${sha}`)
    sha = git('rev-parse', '--verify', `${sha}^{commit}`)
  }
  // Each tag's commit (rev-list sees through an annotated tag).
  const tags = git('tag', '--list', 'v*').split('\n').filter((n) => parseVersion(n)).map((name) => ({ name, sha: git('rev-list', '-n1', name) }))
  const last = lastRelease(tags)
  const range = last ? `${last.sha}..origin/main` : 'origin/main'
  const shas = git('rev-list', '--first-parent', '--max-count=100', range).split('\n').filter(Boolean)
  const pkgVersion = JSON.parse(fs.readFileSync('package.json', 'utf8')).version
  // Only the commits looked at: newest first, stopping at the first one that qualifies (or the one asked).
  const commits = []
  const now = Date.now()
  for (const s of shas) {
    if (sha && s !== sha) { commits.push({ sha: s, statuses: [] }); continue }
    const statuses = gh(`repos/${repo}/commits/${s}/statuses?per_page=100`) ?? []
    commits.push({ sha: s, statuses })
    const st = edgeStanding(statuses)
    if (sha || (st?.state === 'success' && now - st.since >= CLEAN_MS)) break
  }
  const r = pickRelease({ commits, tags, pkgVersion, now, sha: sha || undefined })
  if (!r.sha) {
    process.stderr.write(`promote: ${r.why}\n`)
    return '{}'
  }
  return JSON.stringify(r)
}

function cliNotes(argv) {
  const [prev, sha] = argv
  if (!sha) throw new Error('usage: notes <previous sha|-> <sha>')
  const at = (rev) => { try { return git('show', `${rev}:docs/changelog.md`) } catch { return '' } }
  return releaseNotes(at(sha), prev && prev !== '-' ? at(prev) : null).trimEnd()
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2)
  try {
    if (cmd === 'pick') process.stdout.write(cliPick(rest) + '\n')
    else if (cmd === 'notes') process.stdout.write(cliNotes(rest) + '\n')
    else if (cmd === 'manifest') process.stdout.write(manifestLine(rest[0], rest[1], rest[2] ? Number(rest[2]) : Math.floor(Date.now() / 1000)))
    else throw new Error('usage: promote.mjs pick [--sha <commit>] | notes <previous|-> <sha> | manifest <sha> <vX.Y.Z> [<unix seconds>]')
  } catch (e) {
    process.stderr.write(`promote: ${e instanceof Error ? e.message : e}\n`)
    process.exit(1)
  }
}
