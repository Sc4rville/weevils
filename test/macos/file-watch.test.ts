// The Mac CI's file watch (test/macos/file-watch.mjs) reads Endpoint Security's events right: weevils opening or
// listing a protected folder fails the run; Apple's daemons, the check's own browser and harmless stats only show.
import { describe, expect, it } from 'vitest'
// @ts-expect-error a plain .mjs run on the Mac runner, no types
import { classify, parse } from './file-watch.mjs'

const home = '/Users/runner'
const ev = (kind: string, body: object, exe: string, ppid: number) =>
  JSON.stringify({ time: 't', event: { [kind]: body }, process: { executable: { path: exe }, audit_token: { pid: 900 }, ppid, responsible_audit_token: { pid: 700 } } })
const file = (path: string, dir = false) => ({ path, stat: { st_mode: dir ? 0o040755 : 0o100644 } })

describe('the file watch', () => {
  it('classifies the protected folders, the private Library and the rest', () => {
    expect(classify(home, `${home}/Music/Music/song.m4a`, 'open', false)?.level).toBe('protected')
    expect(classify(home, `${home}/Documents`, 'readdir', true)?.level).toBe('protected')
    expect(classify(home, `${home}/Documents`, 'stat', null)?.level).toBe('touched')
    expect(classify(home, `${home}/Library/Caches`, 'readdir', true)?.level).toBe('protected')
    expect(classify(home, `${home}/Library/Caches/com.apple.Music/x`, 'stat', null)?.area).toBe('Library/Caches/com.apple.*')
    expect(classify(home, `${home}/Library/Containers/com.apple.mail/Data`, 'open', true)?.level).toBe('protected')
    expect(classify(home, `${home}/Library/LaunchAgents/com.github.sc4rville.weevilsd.plist`, 'open', false)?.level).toBe('library')
    expect(classify(home, `${home}/Library/Caches/Homebrew/downloads/x`, 'open', false)?.level).toBe('library')
    expect(classify(home, `${home}/.claude/projects/x.jsonl`, 'open', false)).toBeNull()
    expect(classify(home, `${home}x/Music`, 'open', true)).toBeNull()
  })

  it('fails on weevils’ walk of Music, not on Spotlight indexing it nor on the screenshot browser', () => {
    const text = [
      ev('readdir', { target: file(`${home}/Music`, true) }, '/usr/bin/du', 4100),
      ev('open', { file: file(`${home}/Music/Music/song.m4a`) }, '/System/Library/Frameworks/CoreServices.framework/Versions/A/Frameworks/Metadata.framework/Versions/A/Support/mdworker_shared', 1),
      ev('open', { file: file(`${home}/Downloads`, true) }, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 3000),
      ev('stat', { target: file(`${home}/Desktop`, true) }, `${home}/.local/share/weevils/node/bin/node`, 700),
      'not json',
    ].join('\n')
    const { hits, ours, unread } = parse(text, home)
    expect(unread).toBe(1)
    expect(hits).toHaveLength(4)
    expect(ours).toHaveLength(1)
    expect(ours[0]).toMatchObject({ exe: '/usr/bin/du', area: 'Music', kind: 'readdir' })
  })

  it('rebuilds a lookup’s path from its folder and name', () => {
    const { ours } = parse(ev('lookup', { source_dir: file(`${home}/Library/Containers`, true), relative_target: 'com.apple.Safari' }, '/opt/homebrew/bin/rg', 900), home)
    expect(ours[0]?.path).toBe(`${home}/Library/Containers/com.apple.Safari`)
  })
})
