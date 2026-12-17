#!/usr/bin/env node
// Offline evaluation of weevboss's reply suggestions (server/reply-suggestions.ts, docs/product/reply-suggestions.md).
// On real past moments of weevboss's thread (a reply, then the message the person really sent next), the next message is
// hidden and both ways of choosing suggestions run: `direct` (four at once) and `ranked` (ten scored, then the best four
// that differ). Then a stronger model judges, in two separate calls, with the two sets in random order:
//   relevance, seeing the real next message: does a suggestion say what the person really sent (0 to 3)?
//   utility, not seeing it: how useful would each set be to the person at that moment (1 to 5), and which is better?
// Latency (wall time of the call) and cost (the CLI's own figure, API prices) are measured per call.
//
//   node scripts/suggest-eval.mjs <thread.json> <out-dir> [count=50] [concurrency=3]
// thread.json: weevboss's messages, oldest first (GET /api/main/older, page by page). Calls run with
// --no-session-persistence and no tools, from an empty folder: nothing shows in the app.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { contextOf, directPrompt, jsonOf, parseDirect, parseRanked, rankedPrompt } from '../server/reply-suggestions.ts'
import { detectLang } from '../shared/detect-lang.ts'

const [threadFile, outDir, countArg = '50', concArg = '3'] = process.argv.slice(2)
if (!threadFile || !outDir) { console.error('usage: suggest-eval.mjs <thread.json> <out-dir> [count] [concurrency]'); process.exit(2) }
const COUNT = Number(countArg), CONC = Number(concArg)
const GEN_MODEL = process.env.GEN_MODEL || 'haiku'
const JUDGE_MODEL = process.env.JUDGE_MODEL || 'sonnet'
fs.mkdirSync(outDir, { recursive: true })
const quiet = path.join(os.homedir(), '.cache', 'weevils', 'quiet')
fs.mkdirSync(quiet, { recursive: true })

const thread = JSON.parse(fs.readFileSync(threadFile, 'utf8'))
/** A real typed message of the person: not a photo alone, not a brief, a few words at least. */
const typed = (m) => m.role === 'user' && !/^Look at this photo\.|^⟦/.test(m.text) && m.text.replace(/\(photo: [^)]+\)/g, '').trim().length >= 6
const moments = []
for (let i = 1; i < thread.length; i++) {
  if (!typed(thread[i])) continue
  let j = i - 1
  while (j >= 0 && thread[j].role === 'event') j--
  if (thread[j]?.role !== 'assistant' || !thread[j].text.trim()) continue
  moments.push({ reply: j, next: i })
}
// Evenly over the whole history.
const step = moments.length / COUNT
const picked = Array.from({ length: Math.min(COUNT, moments.length) }, (_, k) => moments[Math.floor(k * step)])

function claude(model, prompt) {
  const t0 = Date.now()
  return new Promise((resolve) => {
    const c = execFile('claude', ['-p', '--model', model, '--tools', '', '--no-session-persistence', '--output-format', 'json', '--setting-sources', '', '--strict-mcp-config', prompt], { cwd: quiet, timeout: 180_000, maxBuffer: 1 << 22 }, (err, stdout) => {
      const ms = Date.now() - t0
      let o = null
      try { o = JSON.parse(stdout) } catch { /* below */ }
      if (err || !o || o.is_error) return resolve({ ok: false, ms, text: String(o?.result ?? err?.message ?? '').slice(0, 300), cost: o?.total_cost_usd ?? 0 })
      resolve({ ok: true, ms, text: String(o.result ?? ''), cost: o.total_cost_usd ?? 0, usage: o.usage })
    })
    c.stdin?.end()
  })
}

const shuffle = () => Math.random() < 0.5
const fmt = (items) => items.map((s, i) => `${i + 1}. ${s.text}`).join('\n') || '(none)'

function relevancePrompt(ctx, next, a, b) {
  return [
    'You evaluate reply suggestions shown in a chat box. Below: the end of a conversation between ME and weevboss (an assistant), then what ME really sent next, then two sets of suggestions (S1, S2) that were written without knowing it.',
    'For each set, score how well its best suggestion anticipates what ME really sent: 3 = one suggestion says essentially the same thing; 2 = one has the same intent or asks about the same topic; 1 = loosely related; 0 = none is related. Also say which suggestion (1-4, or 0) matches best.',
    'Answer with this JSON only: {"S1":{"score":0,"best":0},"S2":{"score":0,"best":0}}',
    '--- conversation (oldest first) ---', ctx,
    '--- what ME really sent next ---', next,
    '--- S1 ---', fmt(a), '--- S2 ---', fmt(b),
  ].join('\n')
}
function utilityPrompt(ctx, a, b) {
  return [
    'You evaluate reply suggestions shown in a chat box, right after weevboss’s last message. ME taps one to send it (and may edit it first). Below: the end of the conversation, then two sets of suggestions (S1, S2).',
    'Judge each set as a whole, from ME’s side: are these the most useful, smart and natural things ME could send right now (moving ME’s goals forward, opening good questions or actions, varied, short, in ME’s voice and language, nothing already answered)? Score each set 1 (useless) to 5 (excellent), then say which set you would rather show (S1, S2 or tie).',
    'Answer with this JSON only: {"S1":0,"S2":0,"better":"S1"}',
    '--- conversation (oldest first) ---', ctx,
    '--- S1 ---', fmt(a), '--- S2 ---', fmt(b),
  ].join('\n')
}

async function one(m, k) {
  const ctxMsgs = thread.slice(Math.max(0, m.reply - 30), m.reply + 1)
  const ctx = contextOf(ctxMsgs)
  const mine = ctxMsgs.filter((x) => x.role === 'user').map((x) => x.text).join(' ')
  const lang = detectLang(mine) ?? 'fr'
  const next = thread[m.next].text.replace(/\(photo: [^)]+\)/g, '').trim().slice(0, 1200)
  const [d, r] = await Promise.all([claude(GEN_MODEL, directPrompt(ctx, lang)), claude(GEN_MODEL, rankedPrompt(ctx, lang))])
  const direct = d.ok ? parseDirect(d.text) : []
  const ranked = r.ok ? parseRanked(r.text).items : []
  const flipR = shuffle(), flipU = shuffle()
  const [rel, use] = await Promise.all([
    claude(JUDGE_MODEL, relevancePrompt(ctx, next, flipR ? ranked : direct, flipR ? direct : ranked)),
    claude(JUDGE_MODEL, utilityPrompt(ctx, flipU ? ranked : direct, flipU ? direct : ranked)),
  ])
  const R = jsonOf(rel.text) ?? {}, U = jsonOf(use.text) ?? {}
  const relOf = (who) => (flipR ? (who === 'direct' ? R.S2 : R.S1) : (who === 'direct' ? R.S1 : R.S2))?.score ?? null
  const useOf = (who) => (flipU ? (who === 'direct' ? U.S2 : U.S1) : (who === 'direct' ? U.S1 : U.S2)) ?? null
  const better = U.better === 'tie' ? 'tie' : U.better === 'S1' ? (flipU ? 'ranked' : 'direct') : U.better === 'S2' ? (flipU ? 'direct' : 'ranked') : null
  const row = {
    k, at: thread[m.reply].at, lang, next,
    direct: { items: direct.map((s) => s.text), ms: d.ms, cost: d.cost, ok: d.ok && direct.length > 0, relevance: relOf('direct'), utility: useOf('direct') },
    ranked: { items: ranked.map((s) => s.text), ms: r.ms, cost: r.cost, ok: r.ok && ranked.length > 0, relevance: relOf('ranked'), utility: useOf('ranked') },
    better, judgeCost: rel.cost + use.cost,
  }
  fs.appendFileSync(path.join(outDir, 'rows.jsonl'), JSON.stringify(row) + '\n')
  console.error(`${k + 1}/${picked.length} direct ${row.direct.relevance}/${row.direct.utility} ${d.ms}ms · ranked ${row.ranked.relevance}/${row.ranked.utility} ${r.ms}ms · ${better}`)
  return row
}

fs.rmSync(path.join(outDir, 'rows.jsonl'), { force: true })
const rows = []
let next = 0
await Promise.all(Array.from({ length: CONC }, async () => {
  while (next < picked.length) { const k = next++; rows.push(await one(picked[k], k)) }
}))

const sum = (xs) => xs.reduce((a, b) => a + b, 0)
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null }
const p90 = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length * 0.9)] : null }
const stats = (v) => {
  const ok = rows.filter((r) => r[v].ok)
  const rel = ok.map((r) => r[v].relevance).filter((x) => typeof x === 'number')
  const use = ok.map((r) => r[v].utility).filter((x) => typeof x === 'number')
  return {
    answered: `${ok.length}/${rows.length}`,
    relevance: +(sum(rel) / rel.length).toFixed(2),
    hit2: +(rel.filter((x) => x >= 2).length / rel.length).toFixed(2),
    hit3: +(rel.filter((x) => x >= 3).length / rel.length).toFixed(2),
    utility: +(sum(use) / use.length).toFixed(2),
    medianMs: median(ok.map((r) => r[v].ms)), p90Ms: p90(ok.map((r) => r[v].ms)),
    costPerReply: +(sum(ok.map((r) => r[v].cost)) / ok.length).toFixed(5),
  }
}
const summary = {
  moments: rows.length, genModel: GEN_MODEL, judgeModel: JUDGE_MODEL,
  direct: stats('direct'), ranked: stats('ranked'),
  preferred: { direct: rows.filter((r) => r.better === 'direct').length, ranked: rows.filter((r) => r.better === 'ranked').length, tie: rows.filter((r) => r.better === 'tie').length },
  judgeCost: +sum(rows.map((r) => r.judgeCost)).toFixed(3),
}
fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2))
console.log(JSON.stringify(summary, null, 2))
