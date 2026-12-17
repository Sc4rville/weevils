#!/usr/bin/env node
// Ships a version: everything on `next` since the last one goes to `main` as a numbered release (docs/release-workflow.md).
// Work lands on `next` (every session, every automation); `main` moves only when the author says so, with this one
// command, run from weevils' checkout:
//
//   npm run ship                     the next minor step (v1.1.0 after v1.0.0): « take all these changes and ship it »
//   npm run ship -- 2.0              a number of your own (2.0, v2.0.0)
//   npm run ship -- --notes <file>   your own words for the notes instead of the changelog's
//   npm run ship -- --dry-run        says what it would do, changes nothing
//
// What it does: fetches main and next from the repository the checkout is fetched from; refuses when main has commits
// next lacks (main moves only this way), when next has nothing new, or, where this runs next to the setup server, when
// its checks found next's commit red or have not finished; tags next's commit `vX.Y.Z` with the notes (the changelog's
// sections new since the last version, in plain words), then pushes main to that commit and the tag, together and
// fast-forward only (never forced). GitHub then builds it, signs it with the stable key and publishes
// the release (.github/workflows/release.yml); installs take it by themselves, quietly, health check and the way back
// included (docs/updates.md).
//
// The pure part below is shared with the workflow:
//   node scripts/ship.mjs previous <vX.Y.Z>              → the commit of the version before it, or « - »
//   node scripts/ship.mjs notes <previous sha|-> <sha>   → the release notes (Markdown) on stdout
//   node scripts/ship.mjs manifest <sha> <vX.Y.Z> [<unix seconds>]  → the stable.txt line
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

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
 * The number of the version to ship: the one asked (« 1.2 », « v1.2.0 », « 2 »), else the last tag's next minor step;
 * with no tag yet, v1.0.0. Never one at or below the last release.
 * @param {{ name: string, sha: string }[]} tags
 * @param {string} [asked]
 */
export function nextVersion(tags, asked) {
  const last = lastRelease(tags)
  let v
  if (asked) {
    const m = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(asked.trim())
    if (!m) throw new Error(`not a version number: ${asked}`)
    v = `v${Number(m[1])}.${Number(m[2] ?? 0)}.${Number(m[3] ?? 0)}`
  } else {
    const b = last ? parseVersion(last.name) : null
    v = b ? `v${b[0]}.${b[1] + 1}.0` : 'v1.0.0'
  }
  if (last && !newer(v, last.name)) throw new Error(`${v} is not after the last version, ${last.name}`)
  return v
}

/** @param {string} a @param {string} b */
function newer(a, b) {
  const x = parseVersion(a), y = parseVersion(b)
  if (!x || !y) return false
  return x[0] !== y[0] ? x[0] > y[0] : x[1] !== y[1] ? x[1] > y[1] : x[2] > y[2]
}

/** « 1.1 » for v1.1.0, « 1.1.2 » for a patch (as Settings → Version shows it). */
export function versionName(v) {
  const p = parseVersion(v)
  return p ? (p[2] === 0 ? `${p[0]}.${p[1]}` : `${p[0]}.${p[1]}.${p[2]}`) : v
}

/** The stable manifest: one line, signed as it is (docs/updates.md « A version »). */
export function manifestLine(sha, version, unixSeconds) {
  if (!SHA.test(sha)) throw new Error(`not a full commit sha: ${sha}`)
  if (!parseVersion(version)) throw new Error(`not a version: ${version}`)
  if (!Number.isInteger(unixSeconds) || unixSeconds <= 0) throw new Error(`not a time: ${unixSeconds}`)
  return `weevils-release stable ${sha} ${version} ${unixSeconds}\n`
}

/**
 * docs/changelog.md cut into its dated sections (`## YYYY-MM-DD`, words after the date allowed: `## 2026-12-17 — Title`
 * was written by sessions and silently left out of the notes), newest first as written.
 * @param {string} md
 */
export function changelogSections(md) {
  const out = []
  let cur = null
  for (const line of md.split('\n')) {
    const h = /^## (\d{4}-\d{2}-\d{2})(?:\s.*)?$/.exec(line)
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
        // By heading, not by date alone: two headings may share a day.
        const head = (/** @type {{ text: string }} */ s) => s.text.split('\n')[0].trim()
        const old = new Map(changelogSections(before).map((s) => [head(s), s.text]))
        return cur.filter((s) => old.get(head(s)) !== s.text)
      })()
  const text = picked.map((s) => s.text).join('\n\n')
  // GitHub refuses a release body over 125 000 characters.
  return (text.length > 120_000 ? text.slice(0, 120_000) + '\n\n…' : text) + (text ? '\n' : '')
}

/**
 * Whether next's commit may ship, from what is known of it: refused when main has commits next lacks, when next has
 * nothing since the last version, or when the setup server's checks found it red. Pure: the CLI feeds it from git.
 * @param {{ mainInNext: boolean, nextSha: string, last: { name: string, sha: string } | null, verdict: string }} o
 */
export function mayShip(o) {
  if (!o.mainInNext) return { ok: false, why: 'main has commits that next does not have: main moves only by shipping, bring them onto next first' }
  if (o.last && o.last.sha === o.nextSha) return { ok: false, why: `nothing new on next since ${versionName(o.last.name)}` }
  if (o.verdict === 'red') return { ok: false, why: `the checks failed on next's ${o.nextSha.slice(0, 7)}: fix next first` }
  if (o.verdict === 'pending') return { ok: false, why: `the checks on next's ${o.nextSha.slice(0, 7)} have not finished: try again in a few minutes` }
  return { ok: true }
}

// ---------------------------------------------------------------- the CLI (git)

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20, ...opts }).trim()

function cliNotes(argv, git) {
  const [prev, sha] = argv
  if (!sha) throw new Error('usage: notes <previous sha|-> <sha>')
  const at = (rev) => { try { return git('show', `${rev}:docs/changelog.md`) } catch { return '' } }
  return releaseNotes(at(sha), prev && prev !== '-' ? at(prev) : null).trimEnd()
}

/** The commit of the version before <tag> (the highest `vX.Y.Z` below it), or « - » for the first one. */
function cliPrevious(argv, git) {
  const [tag] = argv
  if (!parseVersion(tag ?? '')) throw new Error('usage: previous <vX.Y.Z>')
  const below = git('tag', '--list', 'v*').split('\n').filter((n) => parseVersion(n) && newer(tag, n)).map((name) => ({ name, sha: git('rev-list', '-n1', name) }))
  return lastRelease(below)?.sha ?? '-'
}

/**
 * Ships next as a numbered version. <cwd> is a weevils checkout; nothing in it changes (no checkout, no branch moved):
 * the tag is made and pushed from the objects alone.
 * @param {string[]} argv
 * @param {{ cwd?: string, verdicts?: string, out?: (line: string) => void, env?: NodeJS.ProcessEnv }} [o]
 */
export function ship(argv, o = {}) {
  const cwd = o.cwd ?? process.cwd()
  const out = o.out ?? ((l) => process.stdout.write(l + '\n'))
  const git = (...args) => run('git', ['-C', cwd, ...args], o.env ? { env: o.env } : {})
  const dry = argv.includes('--dry-run')
  const ni = argv.indexOf('--notes')
  const notesFile = ni >= 0 ? argv[ni + 1] : ''
  if (ni >= 0 && !notesFile) throw new Error('--notes needs a file')
  const asked = argv.filter((a, i) => !a.startsWith('--') && (ni < 0 || i !== ni + 1))[0]
  // The repository main and next live in: where the checkout fetches from (its pushes may go elsewhere on purpose).
  const url = git('remote', 'get-url', 'origin')
  git('fetch', '-q', '--tags', '--force', url, '+refs/heads/main:refs/weevils/ship/main', '+refs/heads/next:refs/weevils/ship/next')
  const main = git('rev-parse', 'refs/weevils/ship/main^{commit}')
  const next = git('rev-parse', 'refs/weevils/ship/next^{commit}')
  let mainInNext = true
  try { git('merge-base', '--is-ancestor', main, next) } catch { mainInNext = false }
  const tags = git('tag', '--list', 'v*').split('\n').filter((n) => parseVersion(n)).map((name) => ({ name, sha: git('rev-list', '-n1', name) }))
  const last = lastRelease(tags)
  // The setup server's verdict on that commit, where this runs next to it (get/follow-main.sh next).
  const verdicts = o.verdicts ?? process.env.WEEVILS_SHIP_VERDICTS ?? path.join(os.homedir(), '.local', 'share', 'weevils-get', 'ci')
  // Next to the setup server (its verdicts folder exists), a commit it has not judged yet is still being checked.
  let verdict = fs.existsSync(verdicts) ? 'pending' : ''
  try { verdict = fs.readFileSync(path.join(verdicts, next), 'utf8').trim() } catch { /* not judged (yet) */ }
  const may = mayShip({ mainInNext, nextSha: next, last, verdict })
  if (!may.ok) throw new Error(may.why)
  const version = nextVersion(tags, asked)
  const notes = notesFile ? fs.readFileSync(notesFile, 'utf8').trim() : cliNotes([last ? last.sha : '-', next], git)
  const count = Number(git('rev-list', '--count', last ? `${last.sha}..${next}` : next))
  out(`weevils ${versionName(version)}: next's ${next.slice(0, 7)}, ${count} commit${count === 1 ? '' : 's'} since ${last ? versionName(last.name) : 'the start'}${verdict === 'green' ? ', checks green' : ' (not checked on this machine: ship from the setup server\'s machine to have its checks)'}`)
  if (dry) {
    out(`would tag ${version} on ${next.slice(0, 7)}, move main ${main.slice(0, 7)} → ${next.slice(0, 7)}, push both to ${url}`)
    out(notes ? `notes:\n${notes}` : 'notes: (none: nothing in the changelog since the last version)')
    return { version, sha: next, dry: true }
  }
  // The tag carries the notes: the release on GitHub is written from it.
  const msgFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'weevils-ship-')), 'notes')
  fs.writeFileSync(msgFile, `weevils ${versionName(version)}\n\n${notes || 'Fixes and small improvements.'}\n`)
  // verbatim: the changelog's « ## date » and « ### title » lines are not comments to strip.
  git('tag', '-a', '--cleanup=verbatim', version, '-F', msgFile, next)
  fs.rmSync(path.dirname(msgFile), { recursive: true, force: true })
  try {
    // Together or not at all, and fast-forward only: main moves to next's commit, the tag with it.
    git('push', '--atomic', '-q', url, `${next}:refs/heads/main`, `refs/tags/${version}`)
  } catch (e) {
    git('tag', '-d', version)
    throw new Error(`push refused, nothing shipped: ${String(e instanceof Error && 'stderr' in e ? e.stderr : e).trim().split('\n').pop()}`)
  }
  out(`shipped: main is on ${next.slice(0, 7)}, tagged ${version}. GitHub builds and signs it, then publishes the release; installs take it by themselves.`)
  return { version, sha: next, dry: false }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2)
  const git = (...args) => run('git', args)
  try {
    if (cmd === 'notes') process.stdout.write(cliNotes(rest, git) + '\n')
    else if (cmd === 'manifest') process.stdout.write(manifestLine(rest[0], rest[1], rest[2] ? Number(rest[2]) : Math.floor(Date.now() / 1000)))
    else if (cmd === 'previous') process.stdout.write(cliPrevious(rest, git) + '\n')
    else ship(process.argv.slice(2))
  } catch (e) {
    process.stderr.write(`ship: ${e instanceof Error ? e.message : e}\n`)
    process.exit(1)
  }
}
