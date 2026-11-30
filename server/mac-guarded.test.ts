// On a Mac, weevils never looks into the folders macOS guards with a permission prompt (« node would like to access
// files in your Documents folder »): not on a timer, not in an import, not in a scan of the disk.
import { describe, expect, it } from 'vitest'
import { duArgs } from './disk-usage.ts'
import { macGuarded } from './platform.ts'
import { repoAt } from './projects.ts'

const home = '/Users/alex'

describe('macGuarded', () => {
  it('names the folders macOS prompts for, on a Mac only', () => {
    for (const p of ['Documents', 'Desktop/shop', 'Downloads/x', 'Pictures', 'Movies', 'Music', 'Library/Mobile Documents/com~apple~CloudDocs/a', 'Library/CloudStorage/Dropbox', 'Library/Mail', 'Library/Containers/x'])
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
