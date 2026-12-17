#!/usr/bin/env node
// Offline evaluation of weevboss's reply suggestions (server/reply-suggestions.ts, docs/product/reply-suggestions.md).
// On real past moments of weevboss's thread (a reply, then the message the person really sent next), the next message is
// hidden and two generators run:
//   before: the prompt of an earlier version of the module (BEFORE_MODULE, a file path), on the conversation alone;
//   after:  this module's prompt, on the conversation plus what the person had going on AT THAT MOMENT, rebuilt from the
//           request ledger (requests open then, closed in the 48 h before, the latest report written before) and the
//           project docs as they were then (STATUS.md and THREADS.md at the last commit before that moment). Results
//           not seen at the time can't be rebuilt: the brief goes without them.
// Then a stronger model judges, in three separate calls, the two sets in random order:
//   relevance, seeing the real next message: does a suggestion say what the person really sent (0 to 3)?
//   utility, not seeing it but seeing the brief: how useful is each set to the person at that moment (1 to 5)?
//   kind of each suggestion: action (an order weevboss can act on), check (a verification), question, other.
// Latency (wall time of the call) and cost (the CLI's own figure, API prices) are measured per call.
//
//   BEFORE_MODULE=<old reply-suggestions.ts> node scripts/suggest-eval.mjs <thread.json> <ledger.json> <out-dir> [count=50] [concurrency=3]
// thread.json: weevboss's messages, oldest first (GET /api/main/older, page by page); ledger.json: the request ledger
// (server/boss-ledger.ts state). Calls run with --no-session-persistence and no tools, from an empty folder: nothing
// shows in the app.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { briefOf, contextOf, directPrompt, isCheck, jsonOf, parseDirect, statusLines } from '../server/reply-suggestions.ts'
import { parseThreads } from '../server/project-docs.ts'
import { detectLang } from '../shared/detect-lang.ts'

const [threadFile, ledgerFile, outDir, countArg = '50', concArg = '3'] = process.argv.slice(2)
if (!threadFile || !ledgerFile || !outDir || !process.env.BEFORE_MODULE) { console.error('usage: BEFORE_MODULE=<file> suggest-eval.mjs <thread.json> <ledger.json> <out-dir> [count] [concurrency]'); process.exit(2) }
const before = await import(path.resolve(process.env.BEFORE_MODULE))
const ledger = JSON.parse(fs.readFileSync(ledgerFile, 'utf8'))
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REPO_NAME = 'weevils'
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

/** What the person had going on at `t`, from the ledger and the docs as they were then. */
const docsAt = new Map()
function docsOf(t) {
  const day = new Date(t).toISOString().slice(0, 13)
  if (docsAt.has(day)) return docsAt.get(day)
  const git = (args) => { try { return execFileSync('git', ['-C', REPO, ...args], { encoding: 'utf8', maxBuffer: 1 << 24 }) } catch { return '' } }
  const sha = git(['log', '-1', `--before=${new Date(t).toISOString()}`, '--format=%H', '--', 'docs/project/STATUS.md']).trim()
  const d = sha ? { project: REPO_NAME, status: statusLines(git(['show', `${sha}:docs/project/STATUS.md`])), threads: parseThreads(git(['show', `${sha}:docs/project/THREADS.md`])) } : null
  docsAt.set(day, d)
  return d
}
function briefAt(t) {
  const projectOf = (a) => a.dispatches?.at(-1)?.label?.split(' · ')[0]
  const latest = (a, closed) => (closed && a.note) || a.dispatches?.filter((d) => d.report && d.reportAt && d.reportAt < t).at(-1)?.report
  const was = ledger.asks.filter((a) => a.at < t)
  const open = was.filter((a) => !a.closedAt || a.closedAt > t).sort((a, b) => b.at - a.at)
  const done = was.filter((a) => a.status === 'done' && a.closedAt && a.closedAt <= t && t - a.closedAt < 2 * 86400_000).sort((a, b) => b.closedAt - a.closedAt)
  const projects = [...open.slice(0, 10), ...done.slice(0, 6)].map(projectOf)
  const docs = projects.includes(REPO_NAME) ? [docsOf(t)].filter(Boolean) : []
  return briefOf({
    goals: ledger.goals.filter((g) => g.at < t).map((g) => ({ title: g.title, progress: g.progressAt && g.progressAt < t ? g.progress : undefined })),
    open: open.slice(0, 10).map((a) => ({ id: a.id, title: a.title ?? a.text, status: a.dispatches?.some((d) => d.at < t) ? 'dispatched' : 'open', latest: latest(a, false), project: projectOf(a) })),
    done: done.slice(0, 6).map((a) => ({ id: a.id, title: a.title ?? a.text, latest: latest(a, true), project: projectOf(a) })),
    docs,
  })
}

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
function utilityPrompt(ctx, brief, a, b) {
  return [
    'You evaluate reply suggestions shown in a chat box, right after weevboss’s last message. ME taps one to send it (and may edit it first). ME wants them to be what a sharp cofounder would propose: orders that move the projects forward (finish what is open, the obvious duty nobody named, a new idea), never checks or verifications (the agents do those on their own) and not idle questions. Below: what ME had going on, the end of the conversation, then two sets of suggestions (S1, S2).',
    'Judge each set as a whole, from ME’s side: are these the most useful things ME could fire right now? Score each set 1 (useless) to 5 (excellent), then say which set you would rather show (S1, S2 or tie).',
    'Answer with this JSON only: {"S1":0,"S2":0,"better":"S1"}',
    '--- what ME had going on ---', brief || '(nothing known)',
    '--- conversation (oldest first) ---', ctx,
    '--- S1 ---', fmt(a), '--- S2 ---', fmt(b),
  ].join('\n')
}
function kindPrompt(list) {
  return [
    'Each line below is a message a person could send to the assistant that runs their AI coding agents. Label each one: "action" (an order the assistant can carry out: build, ship, fix, launch, write, relaunch, tell someone…), "check" (asks to verify, test, look at or show a result: "is it OK on a big screen", "show me the render", "does it work"), "question" (asks for information or an opinion), "other" (acknowledgement, greeting, anything else).',
    'Answer with this JSON only: {"labels":["action", …]} in the same order.',
    ...list.map((t, i) => `${i + 1}. ${t}`),
  ].join('\n')
}

async function one(m, k) {
  const ctxMsgs = thread.slice(Math.max(0, m.reply - 30), m.reply + 1)
  const ctx = contextOf(ctxMsgs)
  const mine = ctxMsgs.filter((x) => x.role === 'user').map((x) => x.text).join(' ')
  const lang = detectLang(mine) ?? 'fr'
  const next = thread[m.next].text.replace(/\(photo: [^)]+\)/g, '').trim().slice(0, 1200)
  const brief = briefAt(thread[m.reply].at)
  const [b, a] = await Promise.all([claude(GEN_MODEL, before.directPrompt(ctx, lang)), claude(GEN_MODEL, directPrompt(ctx, lang, '', brief))])
  const bef = b.ok ? before.parseDirect(b.text) : []
  const aft = a.ok ? parseDirect(a.text) : []
  const flipR = shuffle(), flipU = shuffle()
  const [rel, use, kinds] = await Promise.all([
    claude(JUDGE_MODEL, relevancePrompt(ctx, next, flipR ? aft : bef, flipR ? bef : aft)),
    claude(JUDGE_MODEL, utilityPrompt(ctx, brief, flipU ? aft : bef, flipU ? bef : aft)),
    claude(JUDGE_MODEL, kindPrompt([...bef, ...aft].map((s) => s.text))),
  ])
  const R = jsonOf(rel.text) ?? {}, U = jsonOf(use.text) ?? {}
  const labels = jsonOf(kinds.text)?.labels ?? []
  const relOf = (who) => (flipR ? (who === 'before' ? R.S2 : R.S1) : (who === 'before' ? R.S1 : R.S2))?.score ?? null
  const useOf = (who) => (flipU ? (who === 'before' ? U.S2 : U.S1) : (who === 'before' ? U.S1 : U.S2)) ?? null
  const better = U.better === 'tie' ? 'tie' : U.better === 'S1' ? (flipU ? 'after' : 'before') : U.better === 'S2' ? (flipU ? 'before' : 'after') : null
  const row = {
    k, at: thread[m.reply].at, lang, next, briefChars: brief.length,
    before: { items: bef.map((s) => s.text), labels: labels.slice(0, bef.length), ms: b.ms, cost: b.cost, ok: b.ok && bef.length > 0, relevance: relOf('before'), utility: useOf('before') },
    after: { items: aft.map((s) => s.text), kinds: aft.map((s) => s.kind), labels: labels.slice(bef.length), ms: a.ms, cost: a.cost, ok: a.ok && aft.length > 0, relevance: relOf('after'), utility: useOf('after') },
    better, judgeCost: rel.cost + use.cost + kinds.cost,
  }
  fs.appendFileSync(path.join(outDir, 'rows.jsonl'), JSON.stringify(row) + '\n')
  console.error(`${k + 1}/${picked.length} before ${row.before.relevance}/${row.before.utility} ${b.ms}ms · after ${row.after.relevance}/${row.after.utility} ${a.ms}ms · ${better}`)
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
const labelShares = (ls) => Object.fromEntries(['action', 'check', 'question', 'other'].map((l) => [l, +(ls.filter((x) => x === l).length / (ls.length || 1)).toFixed(2)]))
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
    ...labelShares(ok.flatMap((r) => r[v].labels ?? [])),
    regexChecks: ok.flatMap((r) => r[v].items).filter((t) => isCheck(t)).length,
    shown: ok.reduce((n, r) => n + r[v].items.length, 0),
    medianMs: median(ok.map((r) => r[v].ms)), p90Ms: p90(ok.map((r) => r[v].ms)),
    costPerReply: +(sum(ok.map((r) => r[v].cost)) / ok.length).toFixed(5),
  }
}
const summary = {
  moments: rows.length, genModel: GEN_MODEL, judgeModel: JUDGE_MODEL,
  before: stats('before'), after: stats('after'),
  preferred: { before: rows.filter((r) => r.better === 'before').length, after: rows.filter((r) => r.better === 'after').length, tie: rows.filter((r) => r.better === 'tie').length },
  briefChars: median(rows.map((r) => r.briefChars)),
  judgeCost: +sum(rows.map((r) => r.judgeCost)).toFixed(3),
}
fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2))
console.log(JSON.stringify(summary, null, 2))
