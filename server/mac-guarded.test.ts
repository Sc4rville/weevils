// On a Mac, weevils never looks into the folders macOS guards with a permission prompt (« node would like to access
// files in your Documents folder »): not on a timer, not in an import, not in a scan of the disk.
import { describe, expect, it } from 'vitest'
import { duArgs } from './disk-usage.ts'
import { followLauncher, macGuarded, walkRoot } from './platform.ts'
import { repoAt } from './projects.ts'

const home = '/Users/alex'

describe('macGuarded', () => {
  it('names the folders macOS prompts for, on a Mac only', () => {
    for (const p of ['Documents', 'Desktop/shop', 'Downloads/x', 'Pictures', 'Movies', 'Music', '.Trash', 'Library/Mobile Documents/com~apple~CloudDocs/a', 'Library/CloudStorage/Dropbox', 'Library/Mail', 'Library/Containers/x'])
      expect(macGuarded(`${home}/${p}`, 'darwin', home), p).toBe(true)
    expect(macGuarded('/Volumes/USB/work', 'darwin', home)).toBe(true)
    for (const p of ['Library/Caches/com.apple.Music', 'Library/Caches/com.apple.AMPLibraryAgent/x', 'Library/Caches/CloudKit']) expect(macGuarded(`${home}/${p}`, 'darwin', home), p).toBe(true)
    for (const p of ['projects/shop', '.claude/projects', 'weevils', '.local/share/weevils', 'Library', 'Library/Caches', 'Library/Caches/ms-playwright', 'Library/Developer/Xcode', 'Code/app'])
      expect(macGuarded(`${home}/${p}`, 'darwin', home), p).toBe(false)
    expect(macGuarded(`${home}/Documents/shop`, 'linux', home)).toBe(false)
  })
})

describe('the disk scan on a Mac', () => {
  it('walks only what macOS does not guard, never home as a whole, nor ~/Library/Caches (Apple Music’s caches)', () => {
    const tree: Record<string, string[]> = { [home]: ['Desktop', 'Documents', 'Downloads', 'Library', 'Music', 'projects', '.claude', 'big.iso'] }
    const listed: string[] = []
    const args = duArgs(home, 'darwin', (d) => (listed.push(d), tree[d] ?? []), (p) => p === `${home}/Library/Developer`)
    // ~/Library itself is never listed: Xcode's folder is looked up by its name.
    expect(listed).toEqual([home])
    expect(duArgs(home, 'darwin', (d) => tree[d] ?? [], () => false)).not.toContain(`${home}/Library/Developer`)
    expect(args.slice(0, 5)).toEqual(['du', '-x', '-k', '-d', '1'])
    expect(args.slice(5).sort()).toEqual([`${home}/.claude`, `${home}/Library/Developer`, `${home}/big.iso`, `${home}/projects`].sort())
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
    for (const p of [home, '/Users', '/', '/Volumes', `${home}/Library`, `${home}/Library/Application Support`, `${home}/Library/Caches`]) expect(walkRoot(p, 'darwin', home), p).toBe(true)
    for (const p of [`${home}/projects/shop`, `${home}/Documents/shop`, `${home}/Library/Caches/ms-playwright`, `${home}/.local/share/weevils/orchestrateur`, '/tmp']) expect(walkRoot(p, 'darwin', home), p).toBe(false)
    // Elsewhere too: the home folder and above (a listing of all of it is never weevils' to start), not ~/Library.
    expect(walkRoot('/home/alex', 'linux', '/home/alex')).toBe(true)
    expect(walkRoot('/home/alex/Library', 'linux', '/home/alex')).toBe(false)
  })
})

describe('weevils’ own reads around a project macOS guards', () => {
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
