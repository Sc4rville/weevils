#!/usr/bin/env node
// Every macOS permission request (TCC) made while weevils installs and runs on a real Mac, and the verdict: none may
// come from weevils' family (its launcher, node, tmux, the agents and their commands). On a person's Mac, each one is
// a prompt naming weevils (2026-12-04, a friend's new Mac: Music, Photos, Documents, other apps' data…).
//
//   sudo log stream --style ndjson --level debug --predicate 'subsystem == "com.apple.TCC"' > tcc.ndjson &
//   … install, first hour …
//   node test/macos/tcc-watch.mjs tcc.ndjson        prints every request, exit 1 when one is weevils'
//
// tccd's lines, grouped by their msgID: AUTHREQ_CTX (the service), AUTHREQ_ATTRIBUTION (accessing, responsible and
// requesting processes, with their binary_path), AUTHREQ_RESULT, and on older systems one « Handling access request
// to kTCCService…, from Sub:{…}Resp:{…} » line. Lines it cannot read are counted, never ignored silently.
import fs from 'node:fs'

/** Services whose request shows the person a dialog (the rest: checked, or settings only an admin opens). */
export const PROMPTING = new Set(['SystemPolicyDocumentsFolder', 'SystemPolicyDesktopFolder', 'SystemPolicyDownloadsFolder', 'SystemPolicyNetworkVolumes', 'SystemPolicyRemovableVolumes', 'SystemPolicyAppData', 'SystemPolicyAppBundles', 'MediaLibrary', 'Photos', 'PhotosAdd', 'AddressBook', 'Calendar', 'Reminders', 'AppleEvents', 'Accessibility', 'PostEvent', 'ScreenCapture', 'Camera', 'Microphone', 'FileProviderDomain', 'FileProviderPresence', 'UbiquityFileProvider', 'Liverpool', 'BluetoothAlways', 'SpeechRecognition', 'Willow', 'SystemPolicyAllFiles', 'ListenEvent', 'UserTracking', 'Siri', 'FocusStatus', 'Motion'])

/** weevils' family: its launcher or copy, node, tmux, the agents and the tools they run, under the test home. */
export const FAMILY = /\/\.local\/share\/weevils\/|\/\.local\/bin\/|\/weevils(-[\w-]+)?\/|\/(node|tmux|claude|codex|rg|weevilsd)(\s|$|,|})|caffeinate/

export function parse(text) {
  const byId = new Map()
  let unread = 0
  let n = 0
  for (const raw of text.split('\n')) {
    if (!raw.trim()) continue
    let msg = raw
    try {
      const o = JSON.parse(raw)
      msg = String(o.eventMessage ?? '')
      if (o.subsystem && o.subsystem !== 'com.apple.TCC') continue
    } catch {
      if (!raw.includes('kTCCService') && !raw.includes('AUTHREQ')) { unread++; continue }
    }
    if (!/AUTHREQ|Handling access request|kTCCService/.test(msg)) continue
    const id = /msgID=([\w.:-]+)/.exec(msg)?.[1] ?? `line${n++}`
    const r = byId.get(id) ?? { id, service: '', paths: new Set(), prompted: false, auth: '' }
    const svc = /kTCCService(\w+)/.exec(msg)?.[1]
    if (svc && !r.service) r.service = svc
    for (const m of msg.matchAll(/(?:binary_path|responsible_path|subject)=([^,}]+)/g)) r.paths.add(m[1].trim())
    for (const m of msg.matchAll(/(?:Sub|Resp):\{([^}]*)\}/g)) r.paths.add(m[1].trim())
    if (/PROMPT/i.test(msg)) r.prompted = true
    const auth = /authValue=(\d+)/.exec(msg)?.[1]
    if (auth) r.auth = auth
    byId.set(id, r)
  }
  const requests = [...byId.values()].filter((r) => r.service)
  const ours = requests.filter((r) => [...r.paths].some((p) => FAMILY.test(p)) && (PROMPTING.has(r.service) || r.prompted))
  return { requests, ours, unread }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = process.argv[2]
  if (!file) { console.error('usage: tcc-watch.mjs <tcc.ndjson>'); process.exit(2) }
  const { requests, ours, unread } = parse(fs.readFileSync(file, 'utf8'))
  console.log(`  ·    ${requests.length} permission requests seen in all (${unread} unreadable lines)`)
  for (const r of requests) console.log(`  ${ours.includes(r) ? 'WEEVILS' : '  other'}  ${r.service.padEnd(30)} ${r.prompted ? 'prompted ' : ''}auth=${r.auth || '?'}  ${[...r.paths].join(' | ').slice(0, 300)}`)
  if (ours.length) {
    console.log(`FAIL ${ours.length} permission request(s) from weevils: ${[...new Set(ours.map((r) => r.service))].join(', ')}`)
    process.exit(1)
  }
  console.log('PASS no permission request from weevils')
}
