// The Mac bench's permission watch (test/macos/tcc-watch.mjs) reads tccd's lines right: a request from weevils'
// family fails the run, the system's own requests are only listed.
import { describe, expect, it } from 'vitest'
// @ts-expect-error a plain .mjs run on the Mac bench, no types
import { parse } from './tcc-watch.mjs'

const line = (eventMessage: string) => JSON.stringify({ subsystem: 'com.apple.TCC', category: 'access', eventMessage })
const home = '/Users/runner'

describe('the permission watch', () => {
  it('a request whose responsible process is weevils’ launcher fails, grouped by its msgID', () => {
    const text = [
      line('AUTHREQ_CTX: msgID=412.77, function=TCCAccessRequest, service=kTCCServiceMediaLibrary, preflight=no, query=1'),
      line(`AUTHREQ_ATTRIBUTION: msgID=412.77, attribution={accessing={TCCDProcess: identifier=rg, pid=901, auid=501, euid=501, binary_path=/opt/homebrew/bin/rg}, responsible={TCCDProcess: identifier=weevils, pid=700, auid=501, euid=501, binary_path=${home}/.local/share/weevils/launcher/weevils}, requesting={TCCDProcess: identifier=com.apple.sandboxd, pid=88, auid=0, euid=0, binary_path=/usr/libexec/sandboxd}, },`),
      line('AUTHREQ_PROMPTING: msgID=412.77, service=kTCCServiceMediaLibrary, subject=weevils,'),
      line('AUTHREQ_CTX: msgID=413.1, function=TCCAccessRequest, service=kTCCServiceSystemPolicyDocumentsFolder, preflight=yes'),
      line('AUTHREQ_ATTRIBUTION: msgID=413.1, attribution={responsible={TCCDProcess: identifier=com.apple.Terminal, pid=5, binary_path=/System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal}},'),
      line('AUTHREQ_RESULT: msgID=413.1, authValue=2, authReason=4'),
    ].join('\n')
    const r = parse(text)
    expect(r.requests.map((x: { service: string }) => x.service)).toEqual(['MediaLibrary', 'SystemPolicyDocumentsFolder'])
    expect(r.ours).toHaveLength(1)
    expect(r.ours[0]).toMatchObject({ service: 'MediaLibrary', prompted: true })
  })

  it('reads the older « Handling access request » line, and a node of weevils’ copy', () => {
    const old = line(`Handling access request to kTCCServiceSystemPolicyDesktopFolder, from Sub:{${home}/.local/share/weevils/bin/weevils}Resp:{TCCDProcess: identifier=weevils, pid=1, binary_path=${home}/.local/share/weevils/bin/weevils}, ReqResult(Auth Right: Unknown (None), promptType: 1)`)
    expect(parse(old).ours.map((x: { service: string }) => x.service)).toEqual(['SystemPolicyDesktopFolder'])
    expect(parse(line('AUTHREQ_CTX: msgID=1.1, service=kTCCServiceSystemPolicyDesktopFolder')).ours).toEqual([])
  })
})
