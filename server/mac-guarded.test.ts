// On a Mac, weevils never looks into the folders macOS guards with a permission prompt (« node would like to access
// files in your Documents folder »): not on a timer, not in an import, not in a scan of the disk.
import os from 'node:os'
import { describe, expect, it } from 'vitest'
import { duArgs } from './disk-usage.ts'
import { followLauncher, macGuarded, walkRoot } from './platform.ts'
import { repoHealth } from './welcome-pass.ts'
import { repoAt } from './projects.ts'

const home = '/Users/alex'

describe('macGuarded', () => {
  it('names the folders macOS prompts for, on a Mac only', () => {
    for (const p of ['Documents', 'Desktop/shop', 'Downloads/x', 'Pictures', 'Movies', 'Music', '.Trash', 'Library/Mobile Documents/com~apple~CloudDocs/a', 'Library/CloudStorage/Dropbox', 'Library/Mail', 'Library/Containers/x'])
      expect(macGuarded(`${home}/${p}`, 'darwin', home), p).toBe(true)
    expect(macGuarded('/Volumes/USB/work', 'darwin', home)).toBe(true)
    for (const p of ['projects/shop', '.claude/projects', 'weevils', '.local/share/weevils', 'Library', 'Library/Caches/x', 'Library/Developer/Xcode', 'Code/app'])
      expect(macGuarded(`${home}/${p}`, 'darwin', home), p).toBe(false)
    expect(macGuarded(`${home}/Documents/shop`, 'linux', home)).toBe(false)
  })
})

describe('the disk scan on a Mac', () => {
  it('walks only what macOS does not guard, never home as a whole', () => {
    const tree: Record<string, string[]> = { [home]: ['Desktop', 'Documents', 'Downloads', 'Library', 'Music', 'projects', '.claude', 'big.iso'], [`${home}/Library`]: ['Caches', 'Mail', 'Mobile Documents', 'Developer', 'Containers'] }
    const args = duArgs(home, 'darwin', (d) => tree[d] ?? [])
    expect(args.slice(0, 5)).toEqual(['du', '-x', '-k', '-d', '1'])
    expect(args.slice(5).sort()).toEqual([`${home}/.claude`, `${home}/Library/Caches`, `${home}/Library/Developer`, `${home}/big.iso`, `${home}/projects`].sort())
    expect(duArgs(home, 'linux')).toEqual(['du', '-x', '-k', '-d', '2', home])
  })
})

describe('a conversation in a folder macOS guards', () => {
  it('is filed by its first folder there, by name, without looking inside', () => {
    expect(repoAt(`${home}/Documents/My Shop/src/app`, { home, platform: 'darwin' })).toMatchObject({ top: `${home}/Documents/My Shop`, repo: 'My-Shop' })
    expect(repoAt('/Volumes/USB/site/x', { home, platform: 'darwin' })).toMatchObject({ top: '/Volumes/USB/site', repo: 'site' })
    expect(repoAt(`${home}/Documents`, { home, platform: 'darwin' })).toBeNull()
    expect(repoAt(`${home}/Library/Mobile Documents/com~apple~CloudDocs/notes`, { home, platform: 'darwin' })).toBeNull()
  })
})

describe('walkRoot: a folder whose whole tree runs through the private ones', () => {
  it('the home folder, above it, /Volumes and ~/Library as a whole; never a project', () => {
    for (const p of [home, '/Users', '/', '/Volumes', `${home}/Library`, `${home}/Library/Application Support`]) expect(walkRoot(p, 'darwin', home), p).toBe(true)
    for (const p of [`${home}/projects/shop`, `${home}/Documents/shop`, `${home}/Library/Caches`, `${home}/.local/share/weevils/orchestrateur`, '/tmp']) expect(walkRoot(p, 'darwin', home), p).toBe(false)
    // Elsewhere too: the home folder and above (a listing of all of it is never weevils' to start), not ~/Library.
    expect(walkRoot('/home/alex', 'linux', '/home/alex')).toBe(true)
    expect(walkRoot('/home/alex/Library', 'linux', '/home/alex')).toBe(false)
  })
})

describe('weevils’ own reads around a project macOS guards', () => {
  it('never opens its .git (no origin read, no worktree), and the welcome’s git check leaves it out', async () => {
    const docs = `${os.homedir()}/Documents/My Shop`
    // On this Linux machine nothing is guarded: the check is the one injected.
    const seen: string[] = []
    const out = await repoHealth([{ name: 'shop', dir: docs }, { name: 'site', dir: '/srv/site' }], async (dir) => { seen.push(dir); return null }, (dir) => dir === docs)
    expect(seen.every((d) => d === '/srv/site')).toBe(true)
    expect(out.map((r) => r.name)).toEqual(['site'])
  })

  it('a launcher killed outright: the server under it leaves', () => {
    let ppid = 4242
    let left = 0
    const t = followLauncher('4242', () => ppid, () => { left++ }, 5)
    expect(t).toBeDefined()
    expect(followLauncher('4242', () => 1, () => undefined)).toBeUndefined() // not its child: nothing followed
    expect(followLauncher(undefined)).toBeUndefined()
    ppid = 1
    return new Promise<void>((resolve) => setTimeout(() => { expect(left).toBe(1); resolve() }, 40))
  })
})
