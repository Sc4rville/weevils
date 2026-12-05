// The one-line check a Mac owner runs (scripts/mac-permissions.sh): from tccd's lines in macOS's log, which program
// asked for which permission, in whose name, with a prompt or not. Run here with a stand-in for macOS's `log`.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const SCRIPT = path.join(import.meta.dirname, 'mac-permissions.sh')
let dir = ''
afterEach(() => dir && fs.rmSync(dir, { recursive: true, force: true }))

const home = '/Users/alex'
const t = (s: string) => `2026-12-05 02:01:${s}.120 Df tccd[178:1a2b] [com.apple.TCC:access] `
const LINES = [
  // weevils' disk view: du, under weevils' launcher, into Apple Music's caches; sandboxd asks.
  t('10') + 'AUTHREQ_CTX: msgID=412.77, function=TCCAccessRequest, service=kTCCServiceMediaLibrary, preflight=no, query=1, client_dict=(null)',
  t('10') + `AUTHREQ_ATTRIBUTION: msgID=412.77, attribution={responsible={TCCDProcess: identifier=weevils, pid=700, auid=501, euid=501, responsible_path=${home}/.local/share/weevils/launcher/weevils, binary_path=${home}/.local/share/weevils/launcher/weevils}, accessing={TCCDProcess: identifier=com.apple.du, pid=901, auid=501, euid=501, binary_path=/usr/bin/du}, requesting={TCCDProcess: identifier=com.apple.sandboxd, pid=88, auid=0, euid=0, binary_path=/usr/libexec/sandboxd}, },`,
  t('10') + 'AUTHREQ_PROMPTING: msgID=412.77, service=kTCCServiceMediaLibrary, subject=weevils,',
  t('14') + 'AUTHREQ_RESULT: msgID=412.77, authValue=0, authReason=2, authVersion=1, error=(null),',
  // A second du the same minute: counted, not listed again.
  t('20') + 'AUTHREQ_CTX: msgID=412.80, function=TCCAccessRequest, service=kTCCServiceMediaLibrary, preflight=no',
  t('20') + `AUTHREQ_ATTRIBUTION: msgID=412.80, attribution={responsible={TCCDProcess: identifier=weevils, pid=700, responsible_path=${home}/.local/share/weevils/launcher/weevils, binary_path=${home}/.local/share/weevils/launcher/weevils}, accessing={TCCDProcess: identifier=com.apple.du, pid=905, binary_path=/usr/bin/du}, },`,
  t('20') + 'AUTHREQ_RESULT: msgID=412.80, authValue=0, authReason=2',
  // Terminal (the installer), Documents: a separate line, not weevils'.
  t('30') + 'AUTHREQ_CTX: msgID=413.1, function=TCCAccessRequest, service=kTCCServiceSystemPolicyDocumentsFolder, preflight=no',
  t('30') + 'AUTHREQ_ATTRIBUTION: msgID=413.1, attribution={responsible={TCCDProcess: identifier=com.apple.Terminal, pid=5, binary_path=/System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal}, accessing={TCCDProcess: identifier=find, pid=6, binary_path=/usr/bin/find}, },',
  t('30') + 'AUTHREQ_RESULT: msgID=413.1, authValue=2, authReason=4',
  // A preflight check with no dialog: left out.
  t('40') + 'AUTHREQ_CTX: msgID=414.1, function=TCCAccessPreflight, service=kTCCServicePhotos, preflight=yes',
  t('40') + 'AUTHREQ_ATTRIBUTION: msgID=414.1, attribution={responsible={TCCDProcess: identifier=x, binary_path=/Applications/X.app/Contents/MacOS/X}, },',
]

describe('the Mac permission check', () => {
  it('names who asked for what, weevils’ requests marked, from macOS’s log', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-perm-'))
    const log = path.join(dir, 'log')
    fs.writeFileSync(path.join(dir, 'lines'), LINES.join('\n') + '\n')
    fs.writeFileSync(log, `#!/bin/sh\n[ "$1" = show ] && cat '${path.join(dir, 'lines')}'\n`, { mode: 0o755 })
    const r = spawnSync('bash', [SCRIPT], { encoding: 'utf8', env: { PATH: process.env.PATH ?? '', HOME: dir, WVPERM_LOG: log } })
    expect(r.status).toBe(0)
    const rows = r.stdout.split('\n').filter((l) => /^2026-12-05 /.test(l))
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatch(/^2026-12-05 02:01:10 +Apple Music \/ media library +asked by WEEVILS \(weevils\) +touched by du +PROMPT denied x2$/)
    expect(rows[1]).toMatch(/Documents folder +asked by Terminal +touched by find +allowed x1/)
    expect(r.stdout).not.toMatch(/Photos/)
    expect(r.stdout).toContain(`(responsible: ${home}/.local/share/weevils/launcher/weevils)`)
    expect(fs.readFileSync(path.join(dir, 'weevils-permissions.txt'), 'utf8')).toBe(r.stdout)
  })
})
