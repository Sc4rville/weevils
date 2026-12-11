#!/usr/bin/env node
// eslogger's whole stream, read once: the lines under the watched places are kept, and what Endpoint Security lost is
// counted. ES delivers NOTIFY events through a per-client queue; a client that falls behind loses events silently, and
// the only trace is a gap in their sequence numbers (global_seq_num for the client, seq_num per event type: Apple's
// es_message_t). eslogger itself never says so, and has no path filter: every event of the Mac comes through here.
//
//   sudo eslogger open readdir stat … | node test/macos/es-filter.mjs <watched regex> <kept.ndjson> <stats.json> [client]
//   node test/macos/es-filter.mjs --get <key> <stats.json>…     one figure of the clients' stats, merged ('' : all)
//
// <stats.json> is rewritten every 2 s and once more, with done: true, when eslogger stops: events read, lost (gaps),
// by event type, when the first event came (the watch live), how far behind real time the events arrived, the reader's
// own CPU time. Several eslogger clients (one per event type or group, test/macos/es-watch.sh) each have their own
// queue, reader and stats; --get merges them. Lines are handled as bytes (latin1 in and out): a path is kept exactly
// as eslogger wrote it.
import fs from 'node:fs'

/** The number after "<key>": in a JSON line, or null. The key's quotes make "seq_num" never match "global_seq_num". */
export function numberAfter(line, key) {
  const i = line.indexOf(`"${key}"`)
  if (i < 0) return null
  let j = i + key.length + 2
  while (j < line.length && (line[j] === ':' || line[j] === ' ')) j++
  let k = j
  while (k < line.length && line.charCodeAt(k) >= 48 && line.charCodeAt(k) <= 57) k++
  return k > j ? Number(line.slice(j, k)) : null
}

/** The event's type, from its "event":{"<type>": … object. */
export function eventType(line) {
  const i = line.indexOf('"event"')
  if (i < 0) return '?'
  const m = /^"event"\s*:\s*\{\s*"([a-z_]{1,40})"/.exec(line.slice(i, i + 60))
  return m ? m[1] : '?'
}

/** The path of the process's executable: the line's first "executable" (open, stat… carry no other). Its keys come in
 * any order from one eslogger run to the next ({"path":…} first, or after its "stat"), so "path" is looked for after
 * it, not right after it. */
export function executable(line) {
  const i = line.indexOf('"executable"')
  if (i < 0) return '?'
  const j = line.indexOf('"path"', i)
  if (j < 0 || j - i > 2000) return '?'
  const a = line.indexOf('"', line.indexOf(':', j + 6) + 1)
  const b = line.indexOf('"', a + 1)
  return a < 0 || b < 0 ? '?' : line.slice(a + 1, b).replaceAll('\\/', '/')
}

/** A counter of one stream: feed it lines, read its stats (`top()` adds the busiest programs and the biggest gaps). */
export function counter() {
  const s = { events: 0, kept: 0, lost: 0, gaps: 0, backwards: 0, noSeq: 0, byType: {}, firstAt: null, firstAtMs: null, firstEventTime: null, maxLagS: 0, lastLagS: null }
  // Who sends the stream, and around whom the losses fell (a gap is put on the program of the event right after it).
  const byExe = new Map()
  const bigGaps = []
  let prev = null
  const prevByType = {}
  return {
    stats: s,
    /** The 15 programs that sent the most events, and the 10 biggest gaps. */
    top() {
      const byExeTop = Object.fromEntries([...byExe].sort((x, y) => y[1].events - x[1].events).slice(0, 15))
      return { byExe: byExeTop, bigGaps: [...bigGaps] }
    },
    /** One line of eslogger; `now` in ms. Returns nothing: kept lines are the caller's choice. */
    add(line, now = Date.now()) {
      s.events++
      const type = eventType(line)
      const exe = executable(line)
      const e = byExe.get(exe)
      if (e) e.events++
      else byExe.set(exe, { events: 1, lostBefore: 0 })
      const t = (s.byType[type] ??= { events: 0, lost: 0 })
      t.events++
      const g = numberAfter(line, 'global_seq_num')
      if (g == null) s.noSeq++
      else {
        if (prev != null && g > prev + 1) {
          const n = g - prev - 1
          s.lost += n
          s.gaps++
          const e = byExe.get(exe) ?? { events: 0, lostBefore: 0 }
          e.lostBefore += n
          byExe.set(exe, e)
          if (bigGaps.length < 10 || n > bigGaps[bigGaps.length - 1].lost) {
            bigGaps.push({ lost: n, type, exe, time: /"time"\s*:\s*"([^"]+)"/.exec(line)?.[1] ?? null })
            bigGaps.sort((x, y) => y.lost - x.lost)
            if (bigGaps.length > 10) bigGaps.pop()
          }
        }
        else if (prev != null && g <= prev) s.backwards++
        if (prev == null || g > prev) prev = g
      }
      const q = numberAfter(line, 'seq_num')
      if (q != null) {
        const p = prevByType[type]
        if (p != null && q > p + 1) t.lost += q - p - 1
        if (p == null || q > p) prevByType[type] = q
      }
      // How late the event arrives (its own time against now): sampled, a Date.parse per line is not free.
      if (s.events === 1 || s.events % 200 === 0) {
        const m = /"time"\s*:\s*"([^"]+)"/.exec(line)
        const at = m ? Date.parse(m[1]) : NaN
        if (s.events === 1) { s.firstAt = new Date(now).toISOString(); s.firstAtMs = now; s.firstEventTime = m ? m[1] : null }
        if (!Number.isNaN(at)) {
          s.lastLagS = Math.round((now - at) / 100) / 10
          if (s.lastLagS > s.maxLagS) s.maxLagS = s.lastLagS
        }
      }
    },
  }
}

/** The stats of several clients as one: counts summed, by type merged, the watch live once every client is, the worst
 * lag; each client's own figures under `clients`. */
export function merge(list) {
  const m = { events: 0, kept: 0, lost: 0, gaps: 0, backwards: 0, noSeq: 0, byType: {}, firstAt: null, firstAtMs: null, firstEventTime: null, maxLagS: 0, lastLagS: null, startedAt: null, done: list.length > 0, clients: [] }
  let live = list.length > 0
  const byExe = {}
  const gaps = []
  for (const s of list) {
    for (const k of ['events', 'kept', 'lost', 'gaps', 'backwards', 'noSeq']) m[k] += s[k] ?? 0
    for (const [type, t] of Object.entries(s.byType ?? {})) {
      const into = (m.byType[type] ??= { events: 0, lost: 0 })
      into.events += t.events
      into.lost += t.lost
    }
    if (s.firstAtMs == null) live = false
    else if (m.firstAtMs == null || s.firstAtMs > m.firstAtMs) Object.assign(m, { firstAt: s.firstAt, firstAtMs: s.firstAtMs, firstEventTime: s.firstEventTime })
    m.maxLagS = Math.max(m.maxLagS, s.maxLagS ?? 0)
    if (s.lastLagS != null) m.lastLagS = Math.max(m.lastLagS ?? 0, s.lastLagS)
    if (s.startedAt && (!m.startedAt || s.startedAt < m.startedAt)) m.startedAt = s.startedAt
    if (!s.done) m.done = false
    m.clients.push({ client: s.client ?? '?', events: s.events, lost: s.lost, maxLagS: s.maxLagS, cpuS: s.cpuS ?? null })
    for (const [exe, e] of Object.entries(s.byExe ?? {})) {
      const into = (byExe[exe] ??= { events: 0, lostBefore: 0 })
      into.events += e.events
      into.lostBefore += e.lostBefore
    }
    gaps.push(...(s.bigGaps ?? []))
  }
  m.byExe = Object.fromEntries(Object.entries(byExe).sort((x, y) => y[1].events - x[1].events).slice(0, 15))
  m.bigGaps = gaps.sort((x, y) => y.lost - x.lost).slice(0, 10)
  if (!live) Object.assign(m, { firstAt: null, firstAtMs: null, firstEventTime: null })
  return m
}

if (import.meta.url === `file://${process.argv[1]}` && process.argv[2] === '--get') {
  // '' when no client wrote stats yet: the shell reads that as « not counted ».
  const [key, ...files] = process.argv.slice(3)
  const list = []
  for (const f of files) try { list.push(JSON.parse(fs.readFileSync(f, 'utf8'))) } catch {}
  const v = !list.length ? '' : key ? key.split('.').reduce((o, k) => o?.[k], merge(list)) : merge(list)
  console.log(typeof v === 'object' && v !== null ? JSON.stringify(v) : v ?? '')
} else if (import.meta.url === `file://${process.argv[1]}`) {
  const [pattern, keptFile, statsFile, client = 'all'] = process.argv.slice(2)
  if (!pattern || !keptFile || !statsFile) {
    console.error('usage: es-filter.mjs <watched regex> <kept.ndjson> <stats.json>')
    process.exit(2)
  }
  const watched = new RegExp(pattern)
  const out = fs.openSync(keptFile, 'a')
  const c = counter()
  const startedAt = new Date().toISOString()
  const writeStats = (done) => {
    try {
      const u = process.cpuUsage()
      fs.writeFileSync(`${statsFile}.tmp`, JSON.stringify({ ...c.stats, ...c.top(), client, startedAt, done, cpuS: Math.round((u.user + u.system) / 1e5) / 10 }))
      fs.renameSync(`${statsFile}.tmp`, statsFile)
    } catch {}
  }
  const timer = setInterval(() => writeStats(false), 2000)
  let rest = ''
  let first = false // the first count written at once: the watch live
  process.stdin.setEncoding('latin1')
  process.stdin.on('data', (chunk) => {
    const lines = (rest + chunk).split('\n')
    rest = lines.pop()
    const now = Date.now()
    let keep = ''
    for (const line of lines) {
      if (!line) continue
      c.add(line, now)
      if (watched.test(line)) { keep += `${line}\n`; c.stats.kept++ }
    }
    if (keep) fs.writeSync(out, Buffer.from(keep, 'latin1'))
    if (!first) { first = true; writeStats(false) }
  })
  const end = () => {
    clearInterval(timer)
    if (rest) { c.add(rest); if (watched.test(rest)) { fs.writeSync(out, Buffer.from(`${rest}\n`, 'latin1')); c.stats.kept++ } }
    rest = ''
    writeStats(true)
    process.exit(0)
  }
  process.stdin.on('end', end)
  process.on('SIGTERM', end)
  process.on('SIGINT', end)
}
