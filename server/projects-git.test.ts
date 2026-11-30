// A conversation is filed by its folder's git repository and that repository's GitHub name (2026-11-30), on a
// simulated Mac home: code in Documents, Desktop, Developer and a capitalised Projects, never in ~/projects.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MISC, outsideRepo, place, repoAt } from './projects.ts'

let home: string
const NEVER = /(?!)/ // the test's home lives in a temporary folder: nothing is skipped as a throwaway here
const git = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { stdio: 'ignore' })
function repo(rel: string, origin?: string) {
  const dir = path.join(home, rel)
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true })
  git(dir, 'init', '-q')
  if (origin) git(dir, 'remote', 'add', 'origin', origin)
  return dir
}

beforeAll(() => {
  // /Users/bob, as on a Mac.
  home = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mac-home-')), 'Users', 'bob')
  fs.mkdirSync(home, { recursive: true })
  repo('Documents/SeamPop', 'git@github.com:bob/seampop.git')
  repo('Desktop/hakama-web', 'https://github.com/bob/hakama.git')
  repo('Developer/notes')
  repo('Projects/My App', 'https://github.com/bob/my-app')
  fs.mkdirSync(path.join(home, 'Documents', 'loose', 'deep'), { recursive: true })
})
afterAll(() => fs.rmSync(path.dirname(path.dirname(home)), { recursive: true, force: true }))

describe('projects: from the folder to its git repo to its GitHub name', () => {
  const at = (rel: string, roots: string[] = [path.join(home, 'projects')]) => place(path.join(home, rel), roots, { home, skip: NEVER })

  it('a repo in Documents, worked in from a subfolder: filed under its GitHub name', () => {
    expect(at('Documents/SeamPop/src')).toMatchObject({ projectId: 'seampop', kind: 'repo', repo: 'SeamPop' })
    expect(outsideRepo('SeamPop')).toBe(path.join(home, 'Documents', 'SeamPop'))
  })

  it("a repo's parts fold into its product, by its GitHub name (hakama-web → hakama)", () => {
    expect(at('Desktop/hakama-web')).toMatchObject({ projectId: 'hakama', repo: 'hakama-web' })
  })

  it('a repo with no GitHub remote: its folder names it', () => {
    expect(at('Developer/notes/src')).toMatchObject({ projectId: 'notes', repo: 'notes' })
  })

  it('a folder name with a space gets a safe name that still leads to its folder', () => {
    expect(at('Projects/My App/src')).toMatchObject({ projectId: 'my', repo: 'My-App' })
    expect(outsideRepo('My-App')).toBe(path.join(home, 'Projects', 'My App'))
  })

  it('a worktree reads its main repository: the same project', () => {
    const wt = path.join(home, 'Documents', 'seampop-fix')
    const main = path.join(home, 'Documents', 'SeamPop')
    fs.writeFileSync(path.join(main, 'a'), 'a')
    git(main, 'add', 'a')
    execFileSync('git', ['-C', main, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'a'], { stdio: 'ignore' })
    git(main, 'worktree', 'add', '-q', wt)
    expect(at('Documents/seampop-fix')).toMatchObject({ projectId: 'seampop', repo: 'seampop-fix' })
  })

  it('a conversation in no repository is never a project', () => {
    expect(at('Documents/loose/deep')).toMatchObject({ projectId: MISC, kind: 'invented', repo: null })
    expect(place(home, [], { home, skip: NEVER }).projectId).toBe(MISC)
  })

  it('the home folder as a dotfiles repository makes no project of everything under it', () => {
    git(home, 'init', '-q')
    try {
      expect(at('Documents/loose')).toMatchObject({ projectId: MISC })
    } finally {
      fs.rmSync(path.join(home, '.git'), { recursive: true, force: true })
    }
  })

  it('a git repository in a temporary folder (a test run) is never a project', () => {
    expect(repoAt('/tmp/some-test-repo/src')).toBeNull()
    expect(repoAt('/private/var/folders/xy/T/scratch')).toBeNull()
  })

  it('inside a root, the first folder is the repo and its GitHub name the project', () => {
    const roots = [path.join(home, 'code')]
    const dir = path.join(home, 'code', 'myclone')
    fs.mkdirSync(dir, { recursive: true })
    git(dir, 'init', '-q')
    git(dir, 'remote', 'add', 'origin', 'git@github.com:bob/lastshop.git')
    expect(at('code/myclone/src', roots)).toMatchObject({ projectId: 'lastshop', repo: 'myclone' })
    // Not a git folder: its name, as before.
    fs.mkdirSync(path.join(home, 'code', 'shop-api'))
    expect(at('code/shop-api', roots)).toMatchObject({ projectId: 'shop', repo: 'shop-api' })
  })
})
