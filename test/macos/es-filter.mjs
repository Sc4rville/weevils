#!/usr/bin/env node
// eslogger's whole stream, read once: the lines under the watched places are kept, and what Endpoint Security lost is
// counted. ES delivers NOTIFY events through a per-client queue; a client that falls behind loses events silently, and
// the only trace is a gap in their sequence numbers (global_seq_num for the client, seq_num per event type: Apple's
// es_message_t). eslogger itself never says so, and has no path filter: every event of the Mac comes through here.
//
//   sudo eslogger open readdir stat … | node test/macos/es-filter.mjs <watched regex> <kept.ndjson> <stats.json>
//
// <stats.json> is rewritten every 2 s and once more, with done: true, when eslogger stops: events read, lost (gaps),
// by event type, when the first event came (the watch live), how far behind real time the events arrived.
// Lines are handled as bytes (latin1 in and out): a path is kept exactly as eslogger wrote it.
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

/** A counter of one stream: feed it lines, read its stats. */
export function counter() {
  const s = { events: 0, kept: 0, lost: 0, gaps: 0, backwards: 0, noSeq: 0, byType: {}, firstAt: null, firstAtMs: null, firstEventTime: null, maxLagS: 0, lastLagS: null }
  let prev = null
  const prevByType = {}
  return {
    stats: s,
    /** One line of eslogger; `now` in ms. Returns nothing: kept lines are the caller's choice. */
    add(line, now = Date.now()) {
      s.events++
      const type = eventType(line)
      const t = (s.byType[type] ??= { events: 0, lost: 0 })
      t.events++
      const g = numberAfter(line, 'global_seq_num')
      if (g == null) s.noSeq++
      else {
        if (prev != null && g > prev + 1) { s.lost += g - prev - 1; s.gaps++ }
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

if (import.meta.url === `file://${process.argv[1]}`) {
  const [pattern, keptFile, statsFile] = process.argv.slice(2)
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
      fs.writeFileSync(`${statsFile}.tmp`, JSON.stringify({ ...c.stats, startedAt, done }))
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
