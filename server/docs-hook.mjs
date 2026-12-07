#!/usr/bin/env node
// The documentation protocol's hooks in the Claude Code sessions weevils starts (server/agent-launch.ts
// projectSettings, docs/project-docs.md). Only in a repo that follows the protocol (docs/project/STATUS.md); anywhere
// else they say nothing and cost nothing. Plain JavaScript, no import of weevils' code: it runs with whatever node the
// agent's shell finds.
//
//   SessionStart  a new session (or one just cleared or compacted) starts knowing where the project stands: the rule,
//                 the status, the open threads and the active decisions, read from the repo itself.
//   Stop          when the session committed, merged or pushed since its last stop and touched nothing in
//                 docs/project, it is asked once to record the work before stopping. Never twice in a row
//                 (stop_hook_active), never for the same stretch of transcript (it remembers where it read up to).
//
// Anything unexpected lets the session go on as if the hook were not there.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const DOCS = 'docs/project'

export const MESSAGES = {
  en: {
    start: (repo) => `This repo (${repo}) follows the weevils documentation protocol: docs/project/, rules in its AGENTS.md block. Where it stands is below; read THREADS.md to pick up work and DECISIONS.md before changing direction, architecture or a convention (never undo an active decision without the person). When real work lands (merged, deployed, or a decision settled), before you stop: \`weevils docs log "what changed" --request r… --commit HEAD\` (request ids: your brief, or \`weevils docs requests\`), open, update or close its thread (\`weevils docs thread …\`), record a lasting choice (\`weevils docs decide "…" --why "…"\`), rewrite STATUS.md if where the project stands changed (50 lines at most, then \`weevils docs stamp\`), and commit them. Short and dated; nothing for questions, exploration or unfinished work.`,
    status: 'STATUS (docs/project/STATUS.md)',
    threads: 'OPEN THREADS (docs/project/THREADS.md)',
    decisions: 'ACTIVE DECISIONS, newest first (docs/project/DECISIONS.md)',
    stop: 'Before you stop: this session landed commits in a repo that follows the weevils documentation protocol (docs/project/), and its docs were not touched. If real work landed (merged, deployed, or a decision settled), record it now, short and dated, without asking anyone: one line in LOG.md (`weevils docs log "what changed" --request r… --commit HEAD`), its thread opened, updated or closed in THREADS.md (`weevils docs thread …`), a lasting choice in DECISIONS.md (`weevils docs decide "…" --why "…"`), and STATUS.md rewritten if where the project stands changed (then `weevils docs stamp`); commit them. If nothing here is worth recording (unfinished, trivial), say so in one short line and stop.',
  },
  // i18n-ignore: the French texts of the same messages
  fr: {
    start: (repo) => `Ce repo (${repo}) suit le protocole de documentation weevils : docs/project/, règles dans son bloc AGENTS.md. Où il en est est ci-dessous ; lis THREADS.md pour reprendre un travail et DECISIONS.md avant de changer de direction, d’architecture ou de convention (ne défais jamais une décision active sans la personne). Quand un vrai travail aboutit (fusionné, déployé, ou une décision prise), avant de t’arrêter : \`weevils docs log "ce qui a changé" --request r… --commit HEAD\` (ids de demandes : ton brief, ou \`weevils docs requests\`), ouvre, mets à jour ou ferme son fil (\`weevils docs thread …\`), note un choix durable (\`weevils docs decide "…" --why "…"\`), réécris STATUS.md si l’état du projet a changé (50 lignes au plus, puis \`weevils docs stamp\`), et commite-les. Court et daté ; rien pour une question, une exploration ou un travail pas fini.`,
    status: 'ÉTAT (docs/project/STATUS.md)',
    threads: 'FILS OUVERTS (docs/project/THREADS.md)',
    decisions: 'DÉCISIONS ACTIVES, la plus récente en haut (docs/project/DECISIONS.md)',
    stop: 'Avant de t’arrêter : cette session a fait des commits dans un repo qui suit le protocole de documentation weevils (docs/project/), sans toucher à sa documentation. Si un vrai travail a abouti (fusionné, déployé, ou une décision prise), note-le maintenant, court et daté, sans rien demander à personne : une ligne dans LOG.md (`weevils docs log "ce qui a changé" --request r… --commit HEAD`), son fil ouvert, mis à jour ou fermé dans THREADS.md (`weevils docs thread …`), un choix durable dans DECISIONS.md (`weevils docs decide "…" --why "…"`), et STATUS.md réécrit si l’état du projet a changé (puis `weevils docs stamp`) ; commite-les. Si rien ne mérite d’être noté (pas fini, trivial), dis-le en une ligne courte et arrête-toi.',
  },
}

const LANDING = /\bgit\b(?:\s+-[cC]\s+\S+)*\s+(?:commit|merge|push|cherry-pick|am)\b|\bgh\s+pr\s+merge\b/
const DOCS_TOUCH = /(?:^|[\s'"/=])docs\/project\/|\bweevils\s+docs\s+(?:log|decide|thread|purpose|stamp|init)\b/

const home = (p) => (p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p)
const unquote = (s) => s.replace(/^['"]|['"]$/g, '')
const read = (f) => {
  try {
    return fs.readFileSync(f, 'utf8')
  } catch {
    return ''
  }
}

/** The repo a folder is in: its top, found by walking up to a .git. */
export function repoOf(dir) {
  let d = path.resolve(dir)
  for (;;) {
    if (fs.existsSync(path.join(d, '.git'))) return d
    const up = path.dirname(d)
    if (up === d) return undefined
    d = up
  }
}
/** The repo's name: its folder's, or for a linked worktree (a .git file pointing into another checkout) that one's. */
export function repoName(top) {
  const link = /^gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees[\\/]/m.exec(read(path.join(top, '.git')))
  return path.basename(link ? link[1] : top)
}
/** The repo's top when it follows the protocol. */
export const protocolRepo = (dir) => {
  const top = dir && repoOf(dir)
  return top && fs.existsSync(path.join(top, DOCS, 'STATUS.md')) ? top : undefined
}

// ---------------------------------------------------------------- SessionStart

/** What a session starts with: the rule and where the project stands, from the files (status, threads, decisions). */
export function startContext(top, lang = 'en', max = 9000) {
  const m = MESSAGES[lang] ?? MESSAGES.en
  const status = read(path.join(top, DOCS, 'STATUS.md')).split('\n').filter((l) => !/^# /.test(l) && !/^<!--.*-->$/.test(l.trim())).join('\n').replace(/\n{3,}/g, '\n\n').trim()
  const threads = []
  let current
  for (const line of read(path.join(top, DOCS, 'THREADS.md')).split('\n')) {
    const h = /^## (T-\d+ · .+)$/.exec(line)
    if (h) threads.push((current = [h[1]]))
    else if (current && /^- \*\*/.test(line)) current.push(line.replace(/^- \*\*(.+?)\s?:\*\*\s?/, '$1: '))
    else if (/^## /.test(line)) current = undefined
  }
  const decisions = []
  const text = read(path.join(top, DOCS, 'DECISIONS.md'))
  for (const part of text.split(/^(?=## D-\d+ · )/m)) {
    const h = /^## (D-\d+ · \d{4}-\d{2}-\d{2} · .+)$/m.exec(part)
    if (h && !/(?:superseded by|remplacée par) D-\d+/i.test(part)) decisions.push(h[1])
  }
  const out = [
    m.start(repoName(top)),
    '',
    m.status,
    status,
    '',
    `${m.threads}: ${threads.length}`,
    ...threads.map((t) => `- ${t[0]}${t.length > 1 ? ` (${t.slice(1).join('; ')})` : ''}`),
    '',
    m.decisions,
    ...decisions.slice(0, 15).map((d) => `- ${d}`),
  ].join('\n')
  return out.length > max ? out.slice(0, max) + '…' : out
}

// ---------------------------------------------------------------- Stop

/** What the transcript lines say: did the session land commits, did it touch the docs, and in which folders. */
export function readStretch(lines, cwd) {
  let landed = false
  let docs = false
  const dirs = new Set([cwd])
  for (const raw of lines) {
    if (!raw.trim()) continue
    let e
    try {
      e = JSON.parse(raw)
    } catch {
      continue
    }
    const content = e?.message?.content
    if (e?.type !== 'assistant' || !Array.isArray(content)) continue
    for (const c of content) {
      if (c?.type !== 'tool_use') continue
      const input = c.input ?? {}
      const file = String(input.file_path ?? input.notebook_path ?? '')
      if (file && file.includes(`/${DOCS}/`)) docs = true
      const cmd = typeof input.command === 'string' ? input.command : ''
      if (!cmd) continue
      if (DOCS_TOUCH.test(cmd)) docs = true
      if (LANDING.test(cmd)) {
        landed = true
        for (const mm of cmd.matchAll(/(?:^|&&|;|\|\|)\s*cd\s+("[^"]+"|'[^']+'|[^\s;&|]+)/g)) dirs.add(home(unquote(mm[1])))
        for (const mm of cmd.matchAll(/\bgit\s+-C\s+("[^"]+"|'[^']+'|\S+)/g)) dirs.add(home(unquote(mm[1])))
      }
    }
  }
  return { landed, docs, dirs: [...dirs].filter(Boolean) }
}

/** The decision for one stop: a reason to keep going, or nothing. */
export function decide(input, transcript, state, lang = 'en') {
  const offset = Math.min(state?.offset ?? 0, transcript.length)
  const next = { offset: transcript.length }
  if (input?.stop_hook_active) return { next }
  const r = readStretch(transcript.slice(offset).split('\n'), input?.cwd ?? '')
  if (!r.landed || r.docs || !r.dirs.some(protocolRepo)) return { next }
  return { next, reason: (MESSAGES[lang] ?? MESSAGES.en).stop }
}

// ---------------------------------------------------------------- the hook itself

async function main() {
  const lang = process.argv.includes('--lang') ? process.argv[process.argv.indexOf('--lang') + 1] : 'en'
  let raw = ''
  for await (const chunk of process.stdin) raw += chunk
  const input = JSON.parse(raw)
  if (input.hook_event_name === 'SessionStart') {
    // A resumed session already has it in its conversation.
    const top = input.source === 'resume' ? undefined : protocolRepo(input.cwd ?? '')
    if (top) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: startContext(top, lang) } }))
    return
  }
  if (input.hook_event_name !== 'Stop') return
  const session = String(input.session_id ?? '').replace(/[^\w-]/g, '')
  if (!session || !input.transcript_path) return
  const stateDir = path.join(os.homedir(), '.local/share/weevils/docs-hook')
  const stateFile = path.join(stateDir, `${session}.json`)
  let state = {}
  try {
    state = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
  } catch {
    /* first stop of this session */
  }
  const out = decide(input, fs.readFileSync(input.transcript_path, 'utf8'), state, lang)
  fs.mkdirSync(stateDir, { recursive: true })
  fs.writeFileSync(stateFile, JSON.stringify(out.next))
  // Now and then, the marks of sessions gone for a month leave.
  if (Math.random() < 0.05) for (const f of fs.readdirSync(stateDir)) {
    const p = path.join(stateDir, f)
    if (Date.now() - fs.statSync(p).mtimeMs > 30 * 86_400_000) fs.rmSync(p, { force: true })
  }
  if (out.reason) process.stdout.write(JSON.stringify({ decision: 'block', reason: out.reason }))
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch(() => process.exit(0))
