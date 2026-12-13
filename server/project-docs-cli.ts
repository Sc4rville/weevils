// `weevils docs …`: the documentation protocol from a terminal (server/project-docs.ts, docs/project-docs.md). In a
// repo, it works on that repo's docs/project directly (no server needed); with --project <name>, or a bare project
// name, it goes through this machine's weevils, which finds the repo wherever it lives (server/project-docs-http.ts).
//
//   weevils docs [<project>]                              the digest: status, open threads, active decisions, latest landed
//   weevils docs init | check | stamp | requests
//   weevils docs log "what landed" [--request r12]… [--commit <rev>]
//   weevils docs decide "decision" --why "…" [--instead "…"] [--request r12] [--from "…"] [--by "…"] [--supersedes D-3]
//   weevils docs thread open "title" --next "…" [--waits owner|agent|<who>] [--request r12]
//   weevils docs thread update T-4 [--next "…"] [--waits …] [--request r12] · thread close T-4 ["outcome"] [--dropped]
//   weevils docs purpose summary|forWhom|winning|never|principles "text" [--replace]
//   decide, thread open and purpose take --project <name> too.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isLang, type Lang } from '../shared/i18n.ts'
import T from './i18n/project-docs.ts'
import {
  appendLog, changeThread, checkDocs, digest, endThread, hasDocs, initDocs, recordDecision, recordPurpose, recordThread, repoTop, stamp,
  PURPOSE_SECTIONS, type PurposeSection, type Written,
} from './project-docs.ts'
import { execFileSync } from 'node:child_process'
import { landedSentence, landedState } from './landed.ts'

const lang: Lang = isLang(process.env.WEEVILS_LANG) ? process.env.WEEVILS_LANG : 'en'
const m = T[lang]
const SUBS = new Set(['init', 'check', 'stamp', 'requests', 'log', 'decide', 'thread', 'purpose', 'help', '-h', '--help'])
const USAGE = `weevils docs [<project>]   weevils docs init | check | stamp | requests
weevils docs log "what landed" [--request r12]… [--commit <rev>]
weevils docs decide "decision" --why "…" [--instead "…"] [--request r12] [--from "…"] [--by "…"] [--supersedes D-3] [--project <p>]
weevils docs thread open "title" --next "…" [--waits owner|agent|<who>] [--request r12] [--project <p>]
weevils docs thread update T-4 [--next "…"] [--waits …] [--request r12]   weevils docs thread close T-4 ["outcome"] [--dropped] [--commit <rev>]
weevils docs purpose ${PURPOSE_SECTIONS.join('|')} "text" [--replace] [--project <p>]`

/** Positional arguments and flags (repeatable ones gathered: --request). */
function parse(argv: string[]) {
  const pos: string[] = []
  const flags: Record<string, string> = {}
  const requests: string[] = []
  const bools = new Set(['--replace', '--dropped'])
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (bools.has(a)) flags[a.slice(2)] = '1'
    else if (a === '--request' || a === '-r') requests.push(...String(argv[++i] ?? '').split(/[\s,]+/))
    else if (a.startsWith('--')) flags[a.slice(2)] = argv[++i] ?? ''
    else pos.push(a)
  }
  return { pos, flags, requests: requests.filter((r) => /^r\d+$/.test(r)) }
}

const sessionId = () => process.env.CLAUDE_CODE_SESSION_ID || process.env.CLAUDE_SESSION_ID || process.env.CODEX_THREAD_ID || process.env.CODEX_SESSION_ID || ''
/** Who writes: the agent and its session (weevboss reads it with `weevils read <id>`), else « agent ». */
function who(): string {
  if (process.env.WEEVILS_DOCS_WHO) return process.env.WEEVILS_DOCS_WHO
  const tool = process.env.CLAUDECODE || process.env.CLAUDE_CODE_SESSION_ID ? 'claude' : process.env.CODEX_THREAD_ID || process.env.CODEX_SESSION_ID ? 'codex' : 'agent'
  const s = sessionId().slice(0, 8)
  return s ? `${tool} (session ${s})` : tool
}

function top(): string {
  const t = repoTop(process.cwd())
  if (!t) fail(m.notRepo(process.cwd()))
  return t!
}
function fail(msg: string): never {
  console.error(`weevils docs: ${msg}`)
  process.exit(1)
}
const rev = (t: string, r?: string) => {
  if (!r) return undefined
  try {
    return execFileSync('git', ['-C', t, 'rev-parse', '--short', `${r}^{commit}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return fail(`${r}?`)
  }
}

// ---------------------------------------------------------------- this machine's weevils

function token(): string {
  try {
    const raw = fs.readFileSync(path.join(os.homedir(), '.local/share/weevils/local-token'), 'utf8')
    return /^(?:x-weevils-local:\s*)?([0-9a-f]{32,128})\s*$/i.exec(raw.trim())?.[1] ?? ''
  } catch {
    return ''
  }
}
async function api<R>(method: string, route: string, body?: unknown): Promise<R> {
  const r = await fetch(`http://127.0.0.1:${process.env.WEEVILS_PORT || 4179}${route}`, {
    method,
    headers: { 'x-weevils-local': token(), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  }).catch((e: Error) => fail(e.message))
  const out = (await r.json().catch(() => ({}))) as R & { error?: string }
  if (!r.ok) fail(out.error || `${r.status}`)
  return out
}

const done = (w: Written) => console.log(`${w.id ? w.id + ' → ' : ''}${w.file}${w.committed ? ` (${m.committed})` : ''}`)

async function main() {
  const [sub = '', ...rest] = process.argv.slice(2)
  const { pos, flags, requests } = parse(rest)
  const project = flags.project
  if (sub === 'help' || sub === '-h' || sub === '--help') return console.log(USAGE)
  if (!sub || !SUBS.has(sub)) {
    // A digest: of this repo, or of a project by name (any machine).
    if (!sub) return console.log(digest(top(), lang))
    const v = await api<{ digest: string; problems: { text: string }[] }>('GET', `/api/docs?project=${encodeURIComponent(sub)}`)
    console.log(v.digest)
    if (v.problems?.length) console.log(`\n${m.problems.toUpperCase()}\n${v.problems.map((p) => '- ' + p.text).join('\n')}`)
    return
  }
  switch (sub) {
    case 'init': {
      const t = top()
      const r = initDocs(t, { lang: isLang(flags.lang) ? flags.lang : lang, who: who() })
      return console.log(r.created.length ? m.created(r.created.join(', ')) : m.nothingCreated)
    }
    case 'check': {
      const t = top()
      if (!hasDocs(t)) fail(m.noDocs(t))
      const p = checkDocs(t, lang)
      return console.log(p.length ? p.map((x) => '- ' + x.text).join('\n') : m.allGood)
    }
    case 'stamp': {
      const t = top()
      const w = stamp(t, who(), lang)
      return console.log(m.stampDone(fs.readFileSync(path.join(t, w.file), 'utf8').split('\n').find((l) => /^_.*commit/.test(l.trim())) ?? ''))
    }
    case 'requests': {
      const s = sessionId().slice(0, 8)
      const r = await fetch(`http://127.0.0.1:${process.env.WEEVILS_PORT || 4179}/api/boss/asks?filter=all`, { headers: { 'x-weevils-local': token() }, signal: AbortSignal.timeout(15_000) }).catch(() => undefined)
      if (!r?.ok) return console.log(m.noLedger)
      const { asks = [] } = (await r.json()) as { asks?: { id: string; status: string; title?: string; text: string; dispatches: { session: string }[] }[] }
      const mine = asks.filter((a) => s && a.dispatches.some((d) => d.session.startsWith(s)))
      return console.log(mine.length ? mine.map((a) => `${a.id} · ${a.status} · ${a.title || a.text}`).join('\n') : m.noRequests)
    }
    case 'log': {
      const t = top()
      const commit = rev(t, flags.commit)
      // A log line says work landed: a commit still on a side branch is said so (server/landed.ts), never silently.
      if (commit) {
        const l = await landedState(t, commit, { install: null })
        if (l.sha && !l.on) console.error(landedSentence(commit, l))
      }
      return done(appendLog(t, { text: pos.join(' '), requests, commit }, lang))
    }
    case 'decide': {
      const d = { title: pos.join(' '), why: flags.why ?? '', instead: flags.instead, requests, from: flags.from, by: flags.by ?? who(), supersedes: flags.supersedes }
      if (project) return done(await api<Written>('POST', '/api/docs/decision', { project, ...d }))
      return done(recordDecision(top(), d, lang))
    }
    case 'purpose': {
      const [section = '', ...words] = pos
      if (!PURPOSE_SECTIONS.includes(section as PurposeSection)) fail(m.badSection(PURPOSE_SECTIONS.join(', ')))
      if (project) return done(await api<Written>('POST', '/api/docs/purpose', { project, section, text: words.join(' '), replace: !!flags.replace }))
      return done(recordPurpose(top(), section as PurposeSection, words.join(' '), lang, !!flags.replace))
    }
    case 'thread': {
      const [action = '', ...args] = pos
      if (action === 'open') {
        const th = { title: args.join(' '), next: flags.next ?? '', waits: flags.waits, requests }
        if (project) return done(await api<Written>('POST', '/api/docs/thread', { project, ...th }))
        return done(recordThread(top(), th, lang))
      }
      const [id = '', ...words] = args
      if (!/^T-\d+$/.test(id)) fail(USAGE)
      const t = top()
      if (action === 'update') return done(changeThread(t, id, { next: flags.next, waits: flags.waits, requests }, lang))
      if (action === 'close') return done(endThread(t, id, words.join(' '), lang, { dropped: !!flags.dropped, commit: rev(t, flags.commit) }))
      return fail(USAGE)
    }
  }
}

main().catch((e: Error) => fail(e.message))
