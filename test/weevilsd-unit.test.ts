// The systemd units server/install.sh writes: the services that must always come back never hit systemd's start limit
// (5 starts in 10 s by default), which would leave them stopped for good after a few quick crashes.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'server', 'install.sh'), 'utf8')

/** The unit written to $units/<name> (its heredoc), as section → lines. */
function unit(name: string): Record<string, string[]> {
  const m = new RegExp(`cat >"\\$units/${name.replace('.', '\\.')}" <<EOF\\n([\\s\\S]*?)\\nEOF`).exec(src)
  if (!m) throw new Error(`no unit ${name} in server/install.sh`)
  const sections: Record<string, string[]> = {}
  let cur = ''
  for (const line of m[1].split('\n')) {
    const h = /^\[(\w+)\]$/.exec(line)
    if (h) sections[(cur = h[1])] = []
    else if (cur && line && !line.startsWith('#')) sections[cur].push(line)
  }
  return sections
}

describe('systemd units', () => {
  it.each(['weevilsd.service', 'weevils-tunnel.service'])('%s restarts forever: Restart=always, no start limit', (name) => {
    const u = unit(name)
    expect(u.Service).toContain('Restart=always')
    // In [Unit]: in [Service], systemd ignores it.
    expect(u.Unit).toContain('StartLimitIntervalSec=0')
    expect(u.Service.some((l) => l.startsWith('StartLimit'))).toBe(false)
  })
})
