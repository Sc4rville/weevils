#!/usr/bin/env node
// The per-process witness of the Mac CI's file check: weevils' service runs, in the CI copy only, under a Seatbelt
// profile that allows everything and reports every read under the protected places of the home folder (the same list
// as test/macos/file-watch.mjs). The kernel checks each read against the profile, in the process itself, so nothing
// waits in Endpoint Security's queue to be dropped (2026-12-11: eslogger lost 6 to 58 % of its events on GitHub's
// Macs, and never showed reads of files made before it started). Reports land in the unified log
// (subsystem com.apple.sandbox.reporting): « Sandbox: cat(2860) allow file-read-data /Users/runner/Pictures/… ».
//
//   node test/macos/seatbelt-watch.mjs profile <home> [setuid program…]   the profile (SBPL), on stdout
//   node test/macos/seatbelt-watch.mjs verdict <home> <report.json> <log.ndjson>…   exit 1 when the service read one
//
// Measured on both runners (test/macos/trace-probe.sh, 2026-12-11): open, read, stat, listing, xattr reports come
// through, from a launchd job too; access() never reports (eslogger stays the only, partial, witness of it); a
// sandbox inside this one fails to start on the Intel runner (sandbox_apply: Operation not permitted), so the install
// line, whose Homebrew sandboxes its own steps, is not run under it; a setuid program (/bin/ps, sudo) is refused
// inside it, so those run outside it, untraced (they read no file of the person's). The planted reads (`wvci-aged-s-<n>`) are made
// by a child of the service, from files made before any watch: all of them must show, or the witness is not live.

import fs from 'node:fs'
import { PRIVATE_LIBRARY, TCC_FOLDERS, WALK_SIGNS, classify } from './file-watch.mjs'

export const PLANTED = /wvci-aged-s-(\d+)\./
const q = (s) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
const re = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Allow everything; report reads under the protected places (and listings of the folders a walk starts from). The
 * system's setuid programs (/bin/ps, sudo…) run outside the sandbox: a sandboxed process may not start them
 * (« Operation not permitted »: 2026-12-11, weevils' software scan failed on /bin/ps and the onboarding changed). */
export function profile(home, setuid = []) {
  const h = home.replace(/\/$/, '')
  const sub = [...TCC_FOLDERS.map((f) => `${h}/${f}`), ...PRIVATE_LIBRARY.map((p) => `${h}/Library/${p}`)]
  const walks = WALK_SIGNS.map((w) => `${h}/Library${w ? `/${w}` : ''}`)
  return [
    '(version 1)',
    '(allow default)',
    `(allow file-read* (with report)\n  ${sub.map((p) => `(subpath ${q(p)})`).join('\n  ')}\n  (regex #"^${re(h)}/Library/Caches/com\\.apple\\."))`,
    `(allow file-read-data (with report)\n  ${walks.map((p) => `(literal ${q(p)})`).join('\n  ')})`,
    ...(setuid.length ? [`(allow process-exec (with no-sandbox)\n  ${setuid.map((p) => `(literal ${q(p)})`).join('\n  ')})`] : []),
    '',
  ].join('\n')
}

const LINE = /^(?:(\d+) duplicate reports? for )?Sandbox: (.+)\((\d+)\) allow (file-read[\w-]*) (\/.*)$/
const KIND = { 'file-read-data': 'open', 'file-read-metadata': 'stat', 'file-read-xattr': 'stat' }

/** Every « allow file-read… » report in the log lines (ndjson from `log stream` or `log show`), once per message. */
export function parse(text, home) {
  const seen = new Set()
  const reports = []
  for (const raw of text.split('\n')) {
    if (!raw.trim()) continue
    let msg = raw
    let key = raw
    try {
      const o = JSON.parse(raw)
      if (typeof o.eventMessage !== 'string') continue
      msg = o.eventMessage
      key = `${o.timestamp ?? ''}|${o.machTimestamp ?? ''}|${msg}`
    } catch {
      /* a plain line */
    }
    if (seen.has(key)) continue
    seen.add(key)
    const m = LINE.exec(msg.trim())
    if (!m) continue
    const [, dup, exe, pid, op, file] = m
    const c = classify(home, file, KIND[op] ?? 'open', null)
    reports.push({ exe, pid: Number(pid), op, path: file, count: dup ? Number(dup) : 1, planted: PLANTED.test(file), ...(c ?? { area: 'elsewhere', rel: file, level: 'library' }) })
  }
  return reports
}

/** The verdict: which planted reads came through, and what the traced service read in the protected places. */
export function verdict(reports, planted) {
  const got = new Set(reports.filter((r) => r.planted).map((r) => Number(PLANTED.exec(r.path)[1])))
  const missing = []
  for (let n = 1; n <= planted; n++) if (!got.has(n)) missing.push(n)
  const own = reports.filter((r) => !r.planted && !/wvci-(canary|aged)-/.test(r.path))
  const ours = own.filter((r) => r.level === 'protected')
  return { planted, seen: planted - missing.length, missing, live: planted >= 2 && missing.length === 0, own, ours }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, home, ...rest] = process.argv.slice(2)
  if (cmd === 'profile' && home) {
    process.stdout.write(profile(home, rest))
  } else if (cmd === 'verdict' && home && rest.length >= 2) {
    const [report, ...logs] = rest
    const planted = Number(process.env.WVCI_PLANTED || 0)
    const text = logs.map((f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '')).join('\n')
    const reports = parse(text, home)
    const v = verdict(reports, planted)
    fs.writeFileSync(report, JSON.stringify({ ...v, reports: reports.slice(0, 2000) }, null, 2))
    console.log(`  ·    ${reports.length} read reports from the traced service; planted reads seen: ${v.seen} of ${planted}${v.missing.length ? ` (missing: ${v.missing.slice(0, 20).join(', ')})` : ''}`)
    const groups = new Map()
    for (const r of v.own) {
      const k = `${r.level}\t${r.exe}\t${r.area}`
      const g = groups.get(k) ?? { ...r, n: 0, ops: new Set(), ex: new Set() }
      g.n += r.count
      g.ops.add(r.op)
      if (g.ex.size < 3) g.ex.add(r.rel)
      groups.set(k, g)
    }
    for (const g of [...groups.values()].sort((a, b) => b.n - a.n).slice(0, 40)) {
      console.log(`  ${(g.level === 'protected' ? 'WEEVILS' : `weevils ${g.level}`).padEnd(16)} ${String(g.n).padStart(6)}× ${[...g.ops].join(',').padEnd(28)} ${g.area.padEnd(30)} ${g.exe}  e.g. ${[...g.ex].join(' | ').slice(0, 200)}`)
    }
    if (v.ours.length) {
      console.log(`FAIL the service read ${v.ours.length} time(s) in protected places: ${[...new Set(v.ours.map((r) => r.area))].join(', ')}`)
      process.exit(1)
    }
    console.log(v.live ? 'PASS the service read nothing in the protected places, and every planted read showed' : 'PARTIAL no protected read reported, but the witness is not proven live')
    process.exit(v.live ? 0 : 3)
  } else {
    console.error('usage: seatbelt-watch.mjs profile <home> | verdict <home> <report.json> <log.ndjson>… (WVCI_PLANTED=<n>)')
    process.exit(2)
  }
}
