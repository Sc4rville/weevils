// The Mac CI's per-process witness (test/macos/seatbelt-watch.mjs): its profile reports reads under the protected
// places only, and its verdict fails on one, passes only when every planted read showed.
import { describe, expect, it } from 'vitest'
// @ts-expect-error a plain .mjs run on the Mac runner, no types
import { parse, profile, verdict } from './seatbelt-watch.mjs'

const home = '/Users/runner'
const line = (msg: string) => JSON.stringify({ timestamp: `t${msg.length}`, eventMessage: msg })

describe('the Seatbelt witness', () => {
  it('allows everything and reports reads under the protected places', () => {
    const p = profile(home)
    expect(p).toMatch(/^\(version 1\)\n\(allow default\)\n/)
    expect(p).toContain('(subpath "/Users/runner/Pictures")')
    expect(p).toContain('(subpath "/Users/runner/Library/Group Containers")')
    expect(p).toContain('(literal "/Users/runner/Library/Caches")')
    expect(p).toContain(String.raw`(regex #"^/Users/runner/Library/Caches/com\.apple\.")`)
    expect(p).not.toContain('deny')
    expect(p).not.toContain('process-exec')
    expect(profile(home, ['/bin/ps', '/usr/bin/sudo'])).toContain('(allow process-exec (with no-sandbox)\n  (literal "/bin/ps")\n  (literal "/usr/bin/sudo"))')
  })

  it('fails on a protected read, ignores a mere stat of a folder, and proves itself with the planted reads', () => {
    const text = [
      line('Sandbox: cat(2860) allow file-read-data /Users/runner/Pictures/originals/wvci-aged-s-1.heic'),
      line('Sandbox: cat(2861) allow file-read-data /Users/runner/Pictures/originals/wvci-aged-s-2.heic'),
      line('Sandbox: node(900) allow file-read-metadata /Users/runner/Documents'),
      line('Sandbox: spotlightknowledged(2553) deny(1) mach-lookup com.apple.diagnosticd'),
    ].join('\n')
    const clean = verdict(parse(text, home), 2)
    expect(clean).toMatchObject({ seen: 2, live: true, ours: [] })
    expect(clean.own).toHaveLength(1)
    expect(verdict(parse(text, home), 3)).toMatchObject({ live: false, missing: [3] })
    const read = `${text}\n${line('2 duplicate reports for Sandbox: node(900) allow file-read-data /Users/runner/Music/Music/song.m4a')}`
    expect(verdict(parse(read, home), 2).ours[0]).toMatchObject({ exe: 'node', area: 'Music', count: 2 })
    const walk = `${text}\n${line('Sandbox: du(901) allow file-read-data /Users/runner/Library/Caches')}`
    expect(verdict(parse(walk, home), 2).ours[0]?.level).toBe('protected')
  })
})
