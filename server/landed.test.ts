import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { commitsIn, isThere, landedSentence, landedState, partsOf, type Install } from './landed.ts'

// A repository like weevils': next ships, a side branch (next-ui) does not; an install serving builds and a server.
let dir = ''
const g = (...a: string[]) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim()
const put = (f: string, t: string) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t) }
const commit = (f: string, msg: string) => { put(f, msg); g('add', '-A'); g('commit', '-q', '-m', msg); return g('rev-parse', 'HEAD') }
let base = '', ui = '', srv = '', doc = ''
const install = (build: string, server: string): Install => {
  for (const d of ['dist', 'next/dist']) put(`${d}/build.json`, JSON.stringify({ commit: build }))
  return { root: dir, builds: [path.join(dir, 'dist'), path.join(dir, 'next', 'dist')], serverCommit: server }
}

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-landed-'))
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't')
  fs.writeFileSync(path.join(dir, '.gitignore'), 'dist/\nnext/dist/\n')
  base = commit('README.md', 'base')
  g('checkout', '-q', '-b', 'next')
  g('checkout', '-q', '-b', 'next-ui')
  ui = commit('next/src/next.css', 'bubble on the side branch')
  g('checkout', '-q', 'next')
  srv = commit('server/core.ts', 'server change on next')
  doc = commit('docs/x.md', 'docs on next')
})
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('landed', () => {
  it('a commit on a side branch is not landed, whatever a session says', async () => {
    const l = await landedState(dir, ui, { install: null })
    expect(l.sha).toBe(ui)
    expect(l.on).toBeUndefined()
    expect(isThere(l)).toBe(false)
    expect(landedSentence(ui, l)).toMatch(/side branch/)
  })
  it('on next but not in what the install serves: the missing part is named', async () => {
    const l = await landedState(dir, srv, { install: install(base, base) })
    expect(l.on).toBe('next')
    expect(l.served).toEqual({ needs: ['server'], missing: ['server'] })
    expect(landedSentence(srv, l)).toMatch(/weevilsd restart/)
    const live = await landedState(dir, srv, { install: install(base, doc) })
    expect(isThere(live)).toBe(true)
  })
  it('an app change needs every built app to hold it', async () => {
    g('checkout', '-q', 'next'); g('merge', '-q', '--no-ff', '-m', 'land', 'next-ui')
    const head = g('rev-parse', 'HEAD')
    const old = await landedState(dir, ui, { install: install(srv, head) })
    expect(old.on).toBe('next')
    expect(old.served?.missing).toEqual(['app'])
    expect(isThere(await landedState(dir, ui, { install: install(head, head) }))).toBe(true)
  })
  it('a docs commit needs no rebuild; an unknown id is not judged', async () => {
    expect(isThere(await landedState(dir, doc, { install: install(base, base) }))).toBe(true)
    expect(await landedState(dir, 'abcdef1234', { install: null })).toEqual({})
  })
  it('reads the parts and the commit ids of a note', () => {
    expect(partsOf(['shared/api.ts'])).toEqual(['app', 'server'])
    expect(partsOf(['docs/a.md'])).toEqual([])
    expect(commitsIn('7d2727eb · Agents now show; also deadbeef and 1234567')).toEqual(['7d2727eb'])
  })
})
