import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { GRACE_MS, LEASE_MS } from './lead-lease.ts'
import { Observation, VaultWitness, type Ticket } from './lead-vault.ts'
import { cloneProjects, projectCopies, readIndex, snapshot } from './lead-snapshot.ts'
import { git, keyFromCode, newKey, recoveryCode, text } from './weevbook/vault.ts'

let root: string, remote: string, key: Buffer
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'core-'))
  remote = path.join(root, 'store.git')
  execFileSync('git', ['init', '--bare', '-q', remote])
  key = newKey()
})
afterEach(() => fs.rmSync(root, { recursive: true, force: true }))
const put = (dir: string, name: string, content: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
  fs.writeFileSync(path.join(dir, name), content)
}
const get = (dir: string, name: string) => fs.readFileSync(path.join(dir, name), 'utf8')
function member(me: string, k = key) {
  const data = path.join(root, me, 'data')
  const config = path.join(root, me, 'config')
  const projects = path.join(root, me, 'projects')
  put(config, 'env', 'WEEVILS_MACHINE=' + me + '\nWEEVILS_LANG=en\nEXAMPLE_KEY=' + me)
  put(config, 'secret', 'fake-' + me)
  return new VaultWitness({ data, config, projects, staging: path.join(data, 'lead/core.git'), remote, key: k })
}

it('waits a full observed lease even across clock skew and resets on any new tip', () => {
  const seen = new Observation()
  const t: Ticket = { term: 1, tip: 'a', asked: -1e12, holder: 'a', state: 'x' }
  const span = LEASE_MS + GRACE_MS
  expect(seen.ready(t, 0)).toBe(false)
  expect(seen.ready(t, span - 1)).toBe(false)
  expect(seen.ready({ ...t, tip: 'b' }, span)).toBe(false)
  expect(seen.ready({ ...t, tip: 'b' }, 2 * span)).toBe(true)
})
it('elects one winner, refuses stale publication even with the same machine name and never falls back to local', async () => {
  const a = member('a'), b = member('b'), c = member('c')
  await expect(b.read()).rejects.toThrow()
  const t = await a.seed()
  await expect(a.seed()).rejects.toThrow()
  const results = await Promise.allSettled([b.take(t.tip, 'same'), c.take(t.tip, 'same')])
  expect(results.filter(x => x.status === 'fulfilled')).toHaveLength(1)
  put(a.o.data, 'boss/ledger.json', 'stale')
  await expect(a.publish(t, 'a', await snapshot(a.o, t.state))).rejects.toThrow()
  expect(await a.read(true)).toMatchObject({ term: 1, state: t.state })
  await expect(c.take(t.tip, 'c')).rejects.toThrow()
}, 30000)

it('recovers a new home with the words, removes deleted records, includes WAL and leaves unrelated credentials local', async () => {
  const a = member('source'), { data, config } = a.o
  const files = ['boss/ledger.json', 'boss/journal.jsonl', 'foryou.json', 'optimizers.json', 'pages/one/index.html', 'automation-configs/one/example', 'tokens.json']
  for (const name of files) put(data, name, '"violet"')
  put(data, 'work/site/index.html', 'published')
  put(data, 'work/site/.env', 'private')
  put(data, 'pages/index.json', JSON.stringify([{ root: path.join(data, 'pages/one') },
    { root: path.join(data, 'work/site'), slug: 'report', entry: 'index.html' }]))
  put(config, 'memory.json', '"known fact"')
  put(config, 'vault.key', 'never')
  put(data, 'local-token', 'never')
  put(data, 'reports/a.txt', 'x'.repeat(9 << 20))
  fs.symlinkSync(path.join(config, 'vault.key'), path.join(data, 'reports/link'))
  const db = new DatabaseSync(path.join(data, 'weevils.db'))
  db.exec("PRAGMA journal_mode=WAL; CREATE TABLE messages (body TEXT); INSERT INTO messages VALUES ('violet')")
  const t = await a.seed()
  db.close()
  const tree = await text(remote, ['ls-tree', '-r', 'refs/core/state'])
  expect(tree).not.toMatch(/violet|pages|memory|ledger/)
  for (const row of tree.split('\n')) {
    const blob = await text(remote, ['cat-file', 'blob', row.split(/\s+/)[2]])
    expect(blob).not.toMatch(/known fact|violet|fake-source|WEEVILS_LANG/)
  }
  const index = await readIndex(a.o, t.state)
  expect(index.packs.flatMap(p => p.parts.map(x => x.name))).not.toContain('data/local-token')
  fs.rmSync(path.join(data, 'boss/ledger.json'))
  const next = await a.publish(t, 'source', await snapshot(a.o, t.state), true)
  const bad = member('wrong', newKey())
  await expect(bad.take(next.tip, 'wrong')).rejects.toThrow()
  expect(get(bad.o.config, 'secret')).toBe('fake-wrong')
  const words = recoveryCode(key)
  fs.rmSync(path.join(root, 'source'), { recursive: true })
  const b = member('fresh', keyFromCode(words))
  put(b.o.data, 'local-token', 'mine')
  put(b.o.data, 'boss/ledger.json', 'old')
  await b.take(next.tip, 'fresh')
  expect(fs.existsSync(path.join(b.o.data, 'boss/ledger.json'))).toBe(false)
  for (const name of files.slice(1)) expect(get(b.o.data, name)).toBe('"violet"')
  expect(get(b.o.data, 'local-token')).toBe('mine')
  expect(get(b.o.config, 'env')).toContain('EXAMPLE_KEY=fresh')
  expect(get(b.o.config, 'env')).not.toContain('source')
  expect(get(b.o.config, 'memory.json')).toBe('"known fact"')
  expect(fs.existsSync(path.join(b.o.data, 'reports/link'))).toBe(false)
  expect(get(b.o.data, 'reports/a.txt').length).toBe(9 << 20)
  expect(JSON.parse(get(b.o.data, 'pages/index.json'))[0].root).toBe(path.join(b.o.data, 'pages/one'))
  const published = JSON.parse(get(b.o.data, 'pages/index.json'))[1].root
  expect(get(published, 'index.html')).toBe('published')
  expect(fs.existsSync(path.join(published, '.env'))).toBe(false)
  const copy = new DatabaseSync(path.join(b.o.data, 'weevils.db'))
  expect(copy.prepare('SELECT * FROM messages').get()).toEqual({ body: 'violet' })
  copy.close()
}, 30000)

it('discovers new GitHub projects from an encrypted lease without fetching state or exposing local URLs', async () => {
  const a = member('a'), b = member('b')
  const first = await a.seed()
  const add = (name: string, remote: string) => {
    const dir = path.join(a.o.projects, name)
    execFileSync('git', ['init', '-q', dir])
    execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', remote])
  }
  add('garden', 'git@github.com:example/my-garden.git')
  add('local', '/tmp/local')
  add('vault', 'git@github.com:example/weevbook-vault.git')
  const state = await snapshot(a.o, first.state)
  const t = await a.publish(first, 'a', state, true)
  await a.publish(t, 'a', state)
  expect((await b.read()).repos).toEqual({ garden: 'example/my-garden' })
  expect(await text(b.o.staging, ['show-ref'])).not.toContain(state)
  expect(await text(remote, ['cat-file', 'blob', 'refs/core/lease:l'])).not.toContain('garden')
}, 30000)

it('clones each origin once, keeps a local rename and never claims an unrelated checkout', () => {
  const repos = { 'garden-work': 'Test/Garden', garden: 'test/garden', site: 'test/site' }
  expect(projectCopies(repos)).toEqual([['garden', 'test/garden'], ['site', 'test/site']])
  const projects = member('standby').o.projects
  for (const [dir, remote] of [['flowers', 'test/Garden'], ['site', 'test/other']]) {
    const folder = path.join(projects, dir)
    execFileSync('git', ['init', '-q', folder])
    execFileSync('git', ['-C', folder, 'remote', 'add', 'origin', 'https://github.com/' + remote + '.git'])
  }
  expect(cloneProjects(projects, repos)).toEqual(['site'])
  expect(fs.readdirSync(projects).sort()).toEqual(['flowers', 'site'])
})

it('uploads large changes without moving the lease and sends only the delta on the next save', async () => {
  const a = member('a'), b = member('b')
  const s = await a.seed()
  const file = path.join(a.o.data, 'reports', 'sample.bin')
  fs.mkdirSync(path.dirname(file))
  const sample = randomBytes(2 << 20)
  fs.writeFileSync(file, sample)
  const staged = await a.prepare(s.state)
  expect(staged.uploaded).toBe(true)
  expect((await b.read(true)).state).toBe(s.state)
  const renewed = await a.publish(s, 'a', s.state, true)
  const saved = await a.publish(renewed, 'a', staged.state, false, true)
  expect((await git(remote, ['show-ref', '--verify', 'refs/core/upload'], { allowFail: true })).code).not.toBe(0)
  put(a.o.config, 'memory.json', '[]')
  const next = await a.prepare(saved.state)
  expect(next.uploaded).toBe(false)
  const delta = await git(a.o.staging, ['pack-objects', '--revs', '--stdout'], { input: next.state + '\n^' + saved.state + '\n' })
  expect(delta.out.length).toBeLessThan(32 << 10)
  const tip = await a.publish(saved, 'a', next.state)
  await b.take(tip.tip, 'b')
  expect(fs.readFileSync(path.join(b.o.data, 'reports/sample.bin')).equals(sample)).toBe(true)
}, 30000)

it('publishes the first lease already held and resumes only its own interrupted activation', async () => {
  const a = member('first')
  put(a.o.data, 'boss/ledger.json', 'before activation')
  const ticket = await a.bootstrap('first')
  expect(await a.read(true)).toMatchObject({ holder: 'first', term: 1, tip: ticket.tip })
  expect(await a.bootstrap('first')).toMatchObject({ tip: ticket.tip })
  await expect(member('another').bootstrap('first')).rejects.toThrow()
  const changed = await a.publish(ticket, 'first', ticket.state)
  await expect(a.bootstrap('first')).rejects.toThrow()
  expect((await a.read(true)).tip).toBe(changed.tip)
}, 30_000)

it('two first installs racing for one vault can only publish one initial state', async () => {
  const a = member('one'), b = member('two')
  const pair = await Promise.allSettled([a.bootstrap('one'), b.bootstrap('two')])
  expect(pair.filter(r => r.status === 'fulfilled')).toHaveLength(1)
  const expected = pair[0].status === 'fulfilled' ? 'one' : 'two'
  expect(await a.read(true)).toMatchObject({ term: 1, holder: expected })
}, 30_000)
