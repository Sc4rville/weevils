import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  addDecision, addLog, appendLog, checkDocs, closeThread, digest, endThread, entryBlock, initDocs, localDay, MARK_START, openThread, parseDecisions,
  parseLog, parseThreads, recordDecision, recordThread, setPurpose, stampStatus, statusStamp, templates, updateThread,
} from './project-docs.ts'
import { projectDocs } from './project-docs-http.ts'
// @ts-expect-error plain JavaScript, no types
import { decide as stopDecide, readStretch, startContext } from './docs-hook.mjs'

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
/** A repo with one commit, an identity, on main. */
function repo(name = 'shop-app'): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-'))
  dirs.push(root)
  const d = path.join(root, name)
  fs.mkdirSync(d)
  git(d, 'init', '-q', '-b', 'main')
  git(d, 'config', 'user.email', 'dev@example.com')
  git(d, 'config', 'user.name', 'dev')
  git(d, 'config', 'commit.gpgsign', 'false')
  fs.writeFileSync(path.join(d, 'README.md'), '# shop-app\n')
  git(d, 'add', '.')
  git(d, 'commit', '-q', '-m', 'init')
  return d
}
const read = (d: string, f: string) => fs.readFileSync(path.join(d, f), 'utf8')

describe('init', () => {
  it('writes the five files, the entry block in AGENTS.md and the import in CLAUDE.md, and never overwrites', () => {
    const d = repo()
    const r = initDocs(d, { lang: 'en', who: 'claude', date: '2026-12-07' })
    expect(r.created).toEqual(['docs/project/PURPOSE.md', 'docs/project/STATUS.md', 'docs/project/THREADS.md', 'docs/project/DECISIONS.md', 'docs/project/LOG.md', 'AGENTS.md', 'CLAUDE.md'])
    expect(read(d, 'AGENTS.md')).toContain(MARK_START)
    expect(read(d, 'AGENTS.md')).toContain('docs/project/')
    expect(read(d, 'CLAUDE.md')).toBe('@AGENTS.md\n')
    expect(read(d, 'docs/project/LOG.md')).toContain('- 2026-12-07 · Project docs started (weevils protocol) (shop-app)')
    expect(statusStamp(read(d, 'docs/project/STATUS.md'))).toMatchObject({ date: '2026-12-07', commit: git(d, 'rev-parse', '--short', 'HEAD') })
    fs.writeFileSync(path.join(d, 'docs/project/STATUS.md'), '# Status\n\nmine\n')
    expect(initDocs(d, { lang: 'en', who: 'claude' }).created).toEqual([])
    expect(read(d, 'docs/project/STATUS.md')).toBe('# Status\n\nmine\n')
  })

  it('adds the block to an existing AGENTS.md, imports it from an existing CLAUDE.md, and leaves a CONTRIBUTING.md that already has it alone', () => {
    const d = repo()
    fs.writeFileSync(path.join(d, 'AGENTS.md'), '# Rules\n\nRun the tests.\n')
    fs.writeFileSync(path.join(d, 'CLAUDE.md'), '# Claude\n')
    initDocs(d, { lang: 'en', who: 'x' })
    expect(read(d, 'AGENTS.md')).toMatch(/^# Rules\n\nRun the tests\.\n\n<!-- weevils-docs:start -->/)
    expect(read(d, 'CLAUDE.md')).toBe('# Claude\n\n@AGENTS.md\n')
    const e = repo()
    fs.writeFileSync(path.join(e, 'CONTRIBUTING.md'), `# Contributing\n\n${entryBlock('en')}\n`)
    expect(initDocs(e, { lang: 'en', who: 'x' }).entry).toBe('CONTRIBUTING.md')
    expect(fs.existsSync(path.join(e, 'AGENTS.md'))).toBe(false)
  })

  it('writes French skeletons that read the same', () => {
    const d = repo()
    initDocs(d, { lang: 'fr', who: 'codex', date: '2026-12-07' })
    expect(read(d, 'docs/project/STATUS.md')).toContain('_Mis à jour le 2026-12-07 par codex · commit ')
    expect(read(d, 'AGENTS.md')).toContain('## Documentation du projet (protocole weevils)')
    const t = addDecision(read(d, 'docs/project/DECISIONS.md'), { title: 'Un seul repo', why: 'tout au même endroit', date: '2026-12-07' }, 'en')
    expect(t.text).toContain('- **Pourquoi :** tout au même endroit')
    expect(parseDecisions(t.text)[0]).toMatchObject({ id: 'D-1', title: 'Un seul repo' })
  })
})

describe('decisions', () => {
  const base = templates('en', 'shop-app', 'x', 'abc1234', '2026-12-01').decisions
  it('numbers them, puts the newest first and supersedes without erasing', () => {
    const one = addDecision(base, { title: 'Prices come from the sheet', why: 'the owner edits it already', requests: ['r12', 'bogus'], from: 'talk t-3', by: 'owner', date: '2026-12-01' }, 'en')
    expect(one.id).toBe('D-1')
    expect(one.text).toContain('- **From:** talk t-3 · r12 · owner')
    const two = addDecision(one.text, { title: 'Prices come from the database', why: 'the sheet broke twice', instead: 'keep the sheet', supersedes: 'D-1', date: '2026-12-05' }, 'en')
    expect(two.id).toBe('D-2')
    const ds = parseDecisions(two.text)
    expect(ds.map((d) => d.id)).toEqual(['D-2', 'D-1'])
    expect(ds[0].lines).toContain('- **Status:** active, replaces D-1')
    expect(ds[1]).toMatchObject({ supersededBy: 'D-2', title: 'Prices come from the sheet' })
    expect(two.text).toContain('- **Why:** the owner edits it already')
  })
  it('refuses a decision without its why, and a supersede of nothing', () => {
    expect(() => addDecision(base, { title: 'x', why: ' ' }, 'en')).toThrow(/why/)
    expect(() => addDecision(base, { title: 'x', why: 'y', supersedes: 'D-9' }, 'en')).toThrow(/D-9/)
  })
})

describe('log', () => {
  it('one line per outcome under its month, newest first, a new month on top', () => {
    let t = templates('en', 'shop-app', 'x', '', '2026-11-30').log
    t = addLog(t, { text: 'Menu live', requests: ['r3'], commit: 'abcdef1234', date: '2026-12-02' }, 'en')
    t = addLog(t, { text: 'Cart fixed', date: '2026-12-04' }, 'en')
    expect(parseLog(t)).toEqual([
      { date: '2026-12-04', text: 'Cart fixed' },
      { date: '2026-12-02', text: 'Menu live · r3 · abcdef1' },
      { date: '2026-11-30', text: 'Project docs started (weevils protocol) (shop-app)' },
    ])
    expect(t.indexOf('## 2026-12')).toBeLessThan(t.indexOf('## 2026-11'))
    expect(() => addLog(t, { text: '' }, 'en')).toThrow()
  })
})

describe('threads', () => {
  it('opens, updates and closes; a closed id is never given again', () => {
    let t = templates('en', 'shop-app', 'x', '').threads
    let log = templates('en', 'shop-app', 'x', '').log
    const a = openThread(t, log, { title: 'Real payments', next: 'ask for the API key', waits: 'owner', requests: ['r7'], date: '2026-12-01' }, 'en')
    expect(a.id).toBe('T-1')
    t = openThread(a.text, log, { title: 'Reports', next: 'draft one', date: '2026-12-01' }, 'en').text
    t = updateThread(t, 'T-1', { next: 'key received, wire it', waits: 'agent', requests: ['r9'], date: '2026-12-03' }, 'en')
    const [one, two] = parseThreads(t)
    expect(one).toMatchObject({ id: 'T-1', waits: 'agent · since 2026-12-03', next: 'key received, wire it', requests: ['r7', 'r9'], updated: '2026-12-03' })
    expect(two).toMatchObject({ id: 'T-2', waits: 'agent · since 2026-12-01', requests: [] })
    const closed = closeThread(t, 'T-2', 'en')
    expect(closed.thread.title).toBe('Reports')
    expect(parseThreads(closed.text).map((x) => x.id)).toEqual(['T-1'])
    log = addLog(log, { text: 'Reports out (closes T-2)' }, 'en')
    expect(openThread(closed.text, log, { title: 'Next', next: '…' }, 'en').id).toBe('T-3')
    expect(() => updateThread(t, 'T-9', { next: 'x' }, 'en')).toThrow(/T-9/)
  })

  it('closing writes the log line with the thread\'s requests', () => {
    const d = repo()
    initDocs(d, { lang: 'en', who: 'x', date: '2026-12-01' })
    recordThread(d, { title: 'Checkout', next: 'test on a phone', requests: ['r40'], date: '2026-12-01' }, 'en')
    endThread(d, 'T-1', 'Checkout works on phones', 'en', { date: '2026-12-02' })
    expect(parseThreads(read(d, 'docs/project/THREADS.md'))).toEqual([])
    expect(parseLog(read(d, 'docs/project/LOG.md'))[0]).toEqual({ date: '2026-12-02', text: 'Checkout works on phones (closes T-1) · r40' })
  })
})

describe('purpose', () => {
  const base = templates('en', 'shop-app', 'x', '').purpose
  it('adds to a list section, replaces a prose one, and drops the placeholder', () => {
    let t = setPurpose(base, 'never', 'Never charge a card twice', 'en')
    t = setPurpose(t, 'never', '- Never email without consent', 'en')
    t = setPurpose(t, 'winning', 'By March: 100 shops', 'en')
    t = setPurpose(t, 'winning', 'By April: 200 shops', 'en')
    expect(t).toContain('## Never\n\n- Never charge a card twice\n- Never email without consent\n\n## Principles')
    expect(t).toContain('## Winning looks like\n\nBy April: 200 shops\n\n## Never')
    expect(setPurpose(t, 'never', 'Only this', 'en', true)).toContain('## Never\n\n- Only this\n\n')
  })
  it('adds a missing section before « Where the rest lives »', () => {
    const t = setPurpose('# Purpose\n\n## In one sentence\n\nA shop.\n\n## Where the rest lives\n\n- README.md\n', 'never', 'No ads', 'en')
    expect(t).toBe('# Purpose\n\n## In one sentence\n\nA shop.\n\n## Never\n\n- No ads\n\n## Where the rest lives\n\n- README.md\n')
  })
})

describe('status, digest and check', () => {
  it('reads and rewrites the stamp, even right before the italic underscore', () => {
    const t = '# Status\n\n<!-- note -->\n\n_Updated 2026-12-01 by claude · commit abc1234_\n\n## Now\n'
    expect(statusStamp(t)).toEqual({ date: '2026-12-01', commit: 'abc1234', line: '_Updated 2026-12-01 by claude · commit abc1234_' })
    expect(statusStamp(stampStatus(t, 'codex', 'def5678', 'en', '2026-12-07'))).toMatchObject({ date: '2026-12-07', commit: 'def5678' })
    expect(stampStatus('# Status\n\n<!-- note -->\n\n## Now\n', 'codex', 'def5678', 'en', '2026-12-07')).toBe('# Status\n\n<!-- note -->\n\n_Updated 2026-12-07 by codex · commit def5678_\n\n## Now\n')
  })

  it('says how far the status is behind the work, not counting commits that only touch the docs', () => {
    const d = repo()
    initDocs(d, { lang: 'en', who: 'x' })
    git(d, 'add', '.')
    git(d, 'commit', '-q', '-m', 'docs')
    expect(digest(d, 'en')).toContain('STATUS (up to date with the code)')
    fs.writeFileSync(path.join(d, 'app.js'), '1')
    git(d, 'add', '.')
    git(d, 'commit', '-q', '-m', 'work')
    appendLog(d, { text: 'App works' }, 'en')
    git(d, 'add', '.')
    git(d, 'commit', '-q', '-m', 'docs again')
    const out = digest(d, 'en')
    expect(out).toContain('STATUS (1 work commit since: may be behind)')
    expect(out).toContain('LATEST LANDED\n- ' + localDay() + ' · App works')
    expect(checkDocs(d, 'en').map((p) => p.text)).toContain('STATUS.md is 1 work commit behind the code.')
  })

  it('flags what rots: a long status, an idle thread, a duplicate id', () => {
    const d = repo()
    initDocs(d, { lang: 'en', who: 'x', date: '2026-12-01' })
    fs.writeFileSync(path.join(d, 'docs/project/STATUS.md'), read(d, 'docs/project/STATUS.md') + '\n- line'.repeat(60))
    recordThread(d, { title: 'Old', next: 'x', date: '2026-10-01' }, 'en')
    fs.appendFileSync(path.join(d, 'docs/project/DECISIONS.md'), '\n## D-1 · 2026-12-01 · A\n- **Why:** b\n\n## D-1 · 2026-12-02 · C\n- **Why:** d\n')
    const p = checkDocs(d, 'en', Date.parse('2026-12-07')).map((x) => x.text)
    expect(p.some((x) => /STATUS\.md is \d+ lines/.test(x))).toBe(true)
    expect(p).toContain('T-1 has not moved for 67 days.')
    expect(p).toContain('D-1 appears twice.')
  })

  it('with nothing set up, says how to start', () => {
    expect(digest(repo(), 'en')).toMatch(/does not follow the protocol yet .* weevils docs init/)
  })
})

describe('commits', () => {
  it('commits a recorded decision alone on the default branch, never someone else\'s pending work', () => {
    const d = repo()
    initDocs(d, { lang: 'en', who: 'x' })
    git(d, 'add', '.')
    git(d, 'commit', '-q', '-m', 'docs')
    fs.writeFileSync(path.join(d, 'wip.js'), 'half done')
    git(d, 'add', 'wip.js')
    const w = recordDecision(d, { title: 'Ship on Fridays', why: 'the owner tests on weekends' }, 'en', true)
    expect(w).toEqual({ id: 'D-1', file: 'docs/project/DECISIONS.md', committed: true })
    expect(git(d, 'log', '-1', '--format=%s')).toBe('docs(decisions): D-1 Ship on Fridays')
    expect(git(d, 'show', '--name-only', '--format=', 'HEAD')).toBe('docs/project/DECISIONS.md')
    expect(git(d, 'diff', '--cached', '--name-only')).toBe('wip.js')
  })
  it('leaves it uncommitted on another branch, or when the file already had changes', () => {
    const d = repo()
    initDocs(d, { lang: 'en', who: 'x' })
    git(d, 'add', '.')
    git(d, 'commit', '-q', '-m', 'docs')
    git(d, 'checkout', '-q', '-b', 'feature')
    expect(recordDecision(d, { title: 'A', why: 'b' }, 'en', true).committed).toBe(false)
    git(d, 'checkout', '-q', '-f', 'main')
    // next, where a repository that keeps one lands its work (main moves only on a release): committed there.
    git(d, 'checkout', '-q', '-b', 'next')
    expect(recordDecision(d, { title: 'B', why: 'c' }, 'en', true).committed).toBe(true)
    git(d, 'checkout', '-q', '-f', 'main')
    fs.appendFileSync(path.join(d, 'docs/project/DECISIONS.md'), '\nhand edit\n')
    expect(recordDecision(d, { title: 'C', why: 'd' }, 'en', true).committed).toBe(false)
    expect(git(d, 'log', '-1', '--format=%s')).toBe('docs')
  })
})

describe('projectDocs (the entry point for talks)', () => {
  const project = (repoName: string, machine: string) => ({ id: repoName, name: repoName, kind: 'repo' as const, repos: [repoName], where: { [repoName]: machine }, lastActivityAt: 0 })
  it('finds a project here by id or name and writes its decision there', async () => {
    const d = repo('shop-app')
    initDocs(d, { lang: 'en', who: 'x' })
    const docs = projectDocs({ snapshot: () => ({ projects: [project('shop-app', 'here')] }), remoteById: () => undefined, repoDir: () => d }, () => 'en')
    const w = await docs.decide('shop-app', { title: 'Weekly reports on Mondays', why: 'the owner plans the week then', from: 'talk t-9', requests: ['r1023'], by: 'owner' })
    expect(w.id).toBe('D-1')
    expect(read(d, 'docs/project/DECISIONS.md')).toContain('- **From:** talk t-9 · r1023 · owner')
    await docs.purpose('shop-app', 'never', 'Never a second repo')
    expect(read(d, 'docs/project/PURPOSE.md')).toContain('- Never a second repo')
    expect((await docs.thread('shop-app', { title: 'Pick a domain', next: 'three names to choose from', waits: 'owner' })).id).toBe('T-1')
    expect((await docs.read('shop-app')).digest).toContain('T-1 · Pick a domain · waits on owner')
  })
  it('forwards to the machine that holds the repo, with its repo name and the day decided here', async () => {
    const calls: unknown[][] = []
    const remote = { call: async <R,>(...a: unknown[]): Promise<R> => (calls.push(a), { id: 'D-4', file: 'docs/project/DECISIONS.md', committed: true } as R) }
    const docs = projectDocs({ snapshot: () => ({ projects: [project('shop-app', 'laptop')] }), remoteById: (m) => (m === 'laptop' ? remote : undefined), repoDir: () => { throw new Error('not here') } }, () => 'en')
    expect((await docs.decide('shop-app', { title: 'A', why: 'b' })).id).toBe('D-4')
    expect(calls[0][0]).toBe('POST')
    expect(calls[0][1]).toBe('/api/docs/decision')
    expect(calls[0][2]).toMatchObject({ project: 'shop-app', repo: 'shop-app', title: 'A', why: 'b', date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) })
  })
})

describe('the session start hook', () => {
  it('gives a new session the rule, the status, the open threads and the active decisions', () => {
    const d = repo()
    initDocs(d, { lang: 'en', who: 'x' })
    recordThread(d, { title: 'Checkout', next: 'test on a phone', waits: 'owner', requests: ['r40'], date: '2026-12-01' }, 'en')
    recordDecision(d, { title: 'Prices from the sheet', why: 'a', date: '2026-12-01' }, 'en')
    recordDecision(d, { title: 'Prices from the database', why: 'b', supersedes: 'D-1', date: '2026-12-02' }, 'en')
    const c = startContext(d, 'en')
    expect(c).toMatch(/^This repo \(shop-app\) follows the weevils documentation protocol/)
    expect(c).toContain('**Health:** on track')
    expect(c).toContain('- T-1 · Checkout (Waits on: owner · since 2026-12-01; Next: test on a phone; Requests: r40; Updated: 2026-12-01)')
    expect(c).toContain('- D-2 · 2026-12-02 · Prices from the database')
    expect(c).not.toContain('Prices from the sheet')
  })
})

describe('the Stop hook', () => {
  const line = (tool: string, input: object) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: tool, input }] } })
  it('asks once when commits landed in a repo with the protocol and its docs were not touched', () => {
    const d = repo()
    initDocs(d, { lang: 'en', who: 'x' })
    const transcript = [line('Edit', { file_path: path.join(d, 'app.js') }), line('Bash', { command: 'git add -A && git commit -m "feat: cart"' })].join('\n') + '\n'
    const first = stopDecide({ cwd: d, stop_hook_active: false }, transcript, {})
    expect(first.reason).toMatch(/weevils docs log/)
    expect(stopDecide({ cwd: d, stop_hook_active: true }, transcript + line('Bash', { command: 'ls' }), first.next).reason).toBeUndefined()
    expect(stopDecide({ cwd: d, stop_hook_active: false }, transcript, first.next).reason).toBeUndefined()
    expect(stopDecide({ cwd: d }, transcript, {}, 'fr').reason).toMatch(/^Avant de t’arrêter/)
  })
  it('stays quiet when the docs were written, when nothing landed, or when the repo has no protocol', () => {
    const d = repo()
    initDocs(d, { lang: 'en', who: 'x' })
    const commit = line('Bash', { command: 'git commit -am fix' })
    expect(stopDecide({ cwd: d }, [commit, line('Bash', { command: 'weevils docs log "Fix landed"' })].join('\n'), {}).reason).toBeUndefined()
    expect(stopDecide({ cwd: d }, [commit, line('Edit', { file_path: path.join(d, 'docs/project/STATUS.md') })].join('\n'), {}).reason).toBeUndefined()
    expect(stopDecide({ cwd: d }, line('Bash', { command: 'git status && git log -3' }), {}).reason).toBeUndefined()
    expect(stopDecide({ cwd: repo('other') }, commit, {}).reason).toBeUndefined()
  })
  it('finds the repo a command worked in (cd … && git push, git -C …)', () => {
    const d = repo()
    initDocs(d, { lang: 'en', who: 'x' })
    const elsewhere = os.tmpdir()
    expect(readStretch([line('Bash', { command: `cd ${d} && git push public HEAD:main` })], elsewhere)).toMatchObject({ landed: true, docs: false, dirs: [elsewhere, d] })
    expect(stopDecide({ cwd: elsewhere }, line('Bash', { command: `git -C ${d} merge --ff-only feature` }), {}).reason).toBeTruthy()
  })
})
