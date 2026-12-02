// A free machine of the pool brings a project it does not hold yet (server/repo-clone.ts), so a new session starts
// there rather than on a saturated machine (2026-12-02).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLONE_TIMEOUT_MS, CloneError, cloneHere, type Git, originOf } from './repo-clone.ts'

let root: string
let projects: string
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-clone-'))
  projects = path.join(root, 'projects')
  fs.mkdirSync(projects)
})
afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

/** A git that knows the origin of each folder (`remote get-url origin`) and whose clone makes the folder, or fails. */
const fakeGit = (origins: Record<string, string>, clone: 'ok' | 'fail' = 'ok') =>
  vi.fn<Git>(async (args) => {
    if (args[0] === '-C' && args[2] === 'remote') {
      const o = origins[path.basename(args[1])]
      return o ? { ok: true, out: o } : { ok: false, out: 'error: No such remote' }
    }
    if (args[0] === 'clone') {
      const to = args[args.length - 1]
      fs.mkdirSync(path.join(to, '.git'), { recursive: true })
      return clone === 'ok' ? { ok: true, out: '' } : { ok: false, out: 'Cloning…\nfatal: could not read Username for https://tok@github.com' }
    }
    return { ok: false, out: '' }
  })

describe('cloneHere', () => {
  it('clones a project it does not hold into the projects folder, partially (fast), within the time limit', async () => {
    const git = fakeGit({})
    expect(await cloneHere('https://github.com/me/app.git', 'app', { projectsDir: projects, roots: [projects], git })).toEqual({ repo: 'app', cloned: true })
    expect(git).toHaveBeenCalledWith(['clone', '--quiet', '--filter=blob:none', '--', 'https://github.com/me/app.git', path.join(projects, 'app')], { timeout: CLONE_TIMEOUT_MS })
    expect(fs.existsSync(path.join(projects, 'app', '.git'))).toBe(true)
  })

  it('a clone already there, under its name or another one: used as it is, never cloned twice', async () => {
    fs.mkdirSync(path.join(projects, 'app', '.git'), { recursive: true })
    let git = fakeGit({ app: 'git@github.com:me/app.git' })
    expect(await cloneHere('https://github.com/me/app', 'app', { projectsDir: projects, roots: [projects], git })).toEqual({ repo: 'app', cloned: false })
    fs.rmSync(path.join(projects, 'app'), { recursive: true })
    fs.mkdirSync(path.join(projects, 'my-app', '.git'), { recursive: true })
    git = fakeGit({ 'my-app': 'https://github.com/me/app.git' })
    expect(await cloneHere('https://github.com/me/app.git', 'app', { projectsDir: projects, roots: [projects], git })).toEqual({ repo: 'my-app', cloned: false })
    expect(git.mock.calls.some(([a]) => a[0] === 'clone')).toBe(false)
  })

  it('a folder of that name that is another repository is never touched', async () => {
    fs.mkdirSync(path.join(projects, 'app', '.git'), { recursive: true })
    fs.writeFileSync(path.join(projects, 'app', 'mine.txt'), 'keep')
    const git = fakeGit({ app: 'https://github.com/someone-else/app.git' })
    await expect(cloneHere('https://github.com/me/app.git', 'app', { projectsDir: projects, roots: [projects], git })).rejects.toThrow(/already exists here/)
    expect(fs.readFileSync(path.join(projects, 'app', 'mine.txt'), 'utf8')).toBe('keep')
  })

  it('a clone that fails leaves nothing behind and says why, without the credentials of the address', async () => {
    const e = await cloneHere('https://tok@github.com/me/app.git', 'app', { projectsDir: projects, roots: [projects], git: fakeGit({}, 'fail') }).catch((x) => x)
    expect(e).toBeInstanceOf(CloneError)
    expect(e.status).toBe(409)
    expect(e.message).toMatch(/^clone of https:\/\/github.com\/me\/app.git failed: fatal: could not read Username for https:\/\/github.com$/)
    expect(e.message).not.toContain('tok')
    expect(fs.existsSync(path.join(projects, 'app'))).toBe(false)
  })

  it('only a real remote address, only a plain folder name', async () => {
    const git = fakeGit({})
    for (const [origin, name] of [['/home/user/app', 'app'], ['ext::sh -c touch% /tmp/x', 'app'], ['--upload-pack=x', 'app'], ['https://github.com/me/app', '../etc'], ['https://github.com/me/app', '.hidden'], ['https://github.com/me/app', 'a/b']]) {
      const e = await cloneHere(origin, name, { projectsDir: projects, roots: [projects], git }).catch((x) => x)
      expect(e).toBeInstanceOf(CloneError)
      expect(e.status).toBe(400)
    }
    expect(git).not.toHaveBeenCalled()
  })
})

describe('originOf', () => {
  it('the origin of a repo here, only when it is a real remote address', async () => {
    expect(await originOf('/x/app', fakeGit({ app: 'git@github.com:me/app.git' }))).toBe('git@github.com:me/app.git')
    expect(await originOf('/x/app', fakeGit({ app: '/srv/git/app.git' }))).toBeNull()
    expect(await originOf('/x/app', fakeGit({}))).toBeNull()
  })
})
