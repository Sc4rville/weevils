#!/usr/bin/env node
// Every file access under the protected folders of a Mac home, seen while weevils installs and runs its first
// minutes, and the verdict: weevils' family must never open or list Music, Downloads, Desktop, Documents, Pictures,
// Movies, nor the private parts of ~/Library (other apps' data, Apple's caches, Mail, Messages, iCloud…). On a
// person's Mac each such read is a permission prompt naming weevils (2026-12-04: Apple Music, Photos, Documents…).
// GitHub's macOS runners never show those prompts (SIP off, broad grants), so the reads themselves are what we check.
//
//   sudo eslogger open readdir stat access getattrlist lookup | node test/macos/es-filter.mjs "<home regex>" files.ndjson stats.json &
//   … install, first minutes …
//   node test/macos/file-watch.mjs files.ndjson <home> [report.json]     exit 1 when weevils touched one
//
// Endpoint Security (eslogger, macOS 13+) gives each event its absolute path and its process (executable, pid, parent).
// Not counted: Apple's own daemons started by launchd (Spotlight indexing the test's bait files, fseventsd…), and the
// headless browser the check itself opens. Everything else is weevils' install, its service and what they run.

import fs from 'node:fs'

export const TCC_FOLDERS = ['Music', 'Downloads', 'Desktop', 'Documents', 'Pictures', 'Movies']
/** Under ~/Library: what macOS guards (each read is a prompt or a refusal), or another app's own data. */
export const PRIVATE_LIBRARY = ['Containers', 'Group Containers', 'Mail', 'Messages', 'Safari', 'Calendars', 'Reminders', 'Mobile Documents', 'Cookies', 'HomeKit', 'Photos', 'Suggestions', 'Biome', 'Metadata', 'Accounts', 'IdentityServices', 'PersonalizationPortrait', 'Sharing', 'Application Support/AddressBook', 'Application Support/CallHistoryDB', 'Application Support/CallHistoryTransactions', 'Application Support/com.apple.TCC', 'Application Support/Knowledge', 'Application Support/MobileSync', 'Application Support/com.apple.sharedfilelist', 'Application Support/FileProvider', 'Application Support/CloudDocs']
/** Folders whose listing means a walk (du, find, rg over them): every child of theirs is someone else's. */
export const WALK_SIGNS = ['', 'Caches', 'Application Support', 'Containers', 'Group Containers']

const S_IFMT = 0o170000
const S_IFDIR = 0o040000

/** Apple's own processes, started by launchd: indexing, file events, iCloud… never weevils'. */
export const systemProcess = (p) => p.ppid === 1 && /^(\/System\/|\/usr\/libexec\/|\/usr\/sbin\/|\/Library\/Apple\/)/.test(p.exe)
/** The headless browser the check opens to take its screenshot. */
export const browserProcess = (p) => /Google Chrome|Chromium|chrome-headless|Safari\.app|WebKit\.framework/.test(p.exe)

function paths(kind, body) {
  if (!body || typeof body !== 'object') return []
  if (kind === 'lookup') {
    const dir = body.source_dir?.path
    const rel = typeof body.relative_target === 'string' ? body.relative_target : body.relative_target?.data
    return dir && rel ? [`${dir.replace(/\/$/, '')}/${rel}`] : []
  }
  const out = []
  for (const k of ['file', 'target', 'source']) {
    const f = body[k]
    if (f?.path) out.push({ path: f.path, dir: typeof f.stat?.st_mode === 'number' ? (f.stat.st_mode & S_IFMT) === S_IFDIR : null })
  }
  return out
}

/** Where a path falls: null (not watched), or { area, rel, level: 'protected' | 'touched' | 'library' }. */
export function classify(home, file, kind, isDir) {
  const h = home.replace(/\/$/, '')
  if (!file.startsWith(`${h}/`)) return null
  const rel = file.slice(h.length + 1).replace(/\/+$/, '')
  const top = rel.split('/')[0]
  const listing = kind === 'readdir' || (kind === 'open' && isDir !== false)
  if (TCC_FOLDERS.includes(top)) {
    // The folder itself only stat'ed (an `ls -l ~` shows it): no prompt. Opened, listed, or anything inside: one.
    if (rel === top && !listing) return { area: top, rel, level: 'touched' }
    return { area: top, rel, level: 'protected' }
  }
  if (top !== 'Library') return null
  const lib = rel.slice('Library'.length).replace(/^\//, '')
  const priv = PRIVATE_LIBRARY.find((p) => lib === p || lib.startsWith(`${p}/`))
  if (priv) return { area: `Library/${priv}`, rel, level: 'protected' }
  if (/^Caches\/com\.apple\./.test(lib)) return { area: 'Library/Caches/com.apple.*', rel, level: 'protected' }
  if (listing && WALK_SIGNS.includes(lib)) return { area: `Library${lib ? `/${lib}` : ''} (listed)`, rel, level: 'protected' }
  return { area: `Library/${lib.split('/').slice(0, 2).join('/')}`, rel, level: 'library' }
}

export function parse(text, home) {
  const hits = []
  let unread = 0
  let events = 0
  for (const raw of text.split('\n')) {
    if (!raw.trim()) continue
    let o
    try {
      o = JSON.parse(raw)
    } catch {
      unread++
      continue
    }
    events++
    const ev = o.event || {}
    const kind = Object.keys(ev)[0]
    if (!kind) continue
    const p = o.process || {}
    const proc = { exe: p.executable?.path || '?', pid: p.audit_token?.pid ?? null, ppid: p.ppid ?? null, responsible: p.responsible_audit_token?.pid ?? null }
    for (const x of paths(kind, ev[kind])) {
      const file = typeof x === 'string' ? x : x.path
      const isDir = typeof x === 'string' ? null : x.dir
      const c = classify(home, file, kind, isDir)
      if (!c) continue
      const who = systemProcess(proc) ? 'system' : browserProcess(proc) ? 'browser' : 'weevils'
      hits.push({ kind, path: file, ...c, ...proc, who, time: o.time || '' })
    }
  }
  const ours = hits.filter((h) => h.who === 'weevils' && h.level === 'protected')
  return { hits, ours, unread, events }
}

/** One line per (process, area, level), with a count and a few examples. */
export function summarize(hits) {
  const groups = new Map()
  for (const h of hits) {
    const k = `${h.who}\t${h.level}\t${h.exe}\t${h.area}`
    const g = groups.get(k) ?? { who: h.who, level: h.level, exe: h.exe, area: h.area, count: 0, kinds: new Set(), examples: new Set() }
    g.count++
    g.kinds.add(h.kind)
    if (g.examples.size < 3) g.examples.add(h.rel)
    groups.set(k, g)
  }
  return [...groups.values()].sort((a, b) => (a.who === 'weevils' ? 0 : 1) - (b.who === 'weevils' ? 0 : 1) || b.count - a.count)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [file, home, report] = process.argv.slice(2)
  if (!file || !home) {
    console.error('usage: file-watch.mjs <files.ndjson> <home> [report.json]')
    process.exit(2)
  }
  const { hits, ours, unread, events } = parse(fs.readFileSync(file, 'utf8'), home)
  const groups = summarize(hits)
  if (report) fs.writeFileSync(report, JSON.stringify({ events, unread, groups: groups.map((g) => ({ ...g, kinds: [...g.kinds], examples: [...g.examples] })), ours: ours.slice(0, 500) }, null, 2))
  console.log(`  ·    ${events} file events read under the home folder (${unread} unreadable lines), ${hits.length} in watched places`)
  for (const g of groups.slice(0, 60)) {
    const tag = g.who === 'weevils' ? (g.level === 'protected' ? 'WEEVILS' : `weevils ${g.level}`) : `  ${g.who}`
    console.log(`  ${tag.padEnd(16)} ${String(g.count).padStart(6)}× ${[...g.kinds].join(',').padEnd(18)} ${g.area.padEnd(34)} ${g.exe}  e.g. ${[...g.examples].join(' | ').slice(0, 200)}`)
  }
  if (ours.length) {
    console.log(`FAIL weevils read ${ours.length} time(s) in protected places: ${[...new Set(ours.map((h) => h.area))].join(', ')}`)
    process.exit(1)
  }
  console.log('PASS weevils read nothing in the protected folders')
}
