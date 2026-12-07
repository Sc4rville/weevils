// The weevils documentation protocol (docs/project-docs.md): five short files per project, in its own repo, under
// docs/project/, that any agent (Claude Code, Codex, any model, with or without weevils) reads to resume the project
// cold, and that a person reads on a phone.
//
//   PURPOSE.md    what it is for, for whom, what winning looks like, what it will never be   (rare, the person's word)
//   STATUS.md     where it stands now, rewritten, 50 lines at most, stamped with date and commit   (the agent that landed)
//   THREADS.md    open threads, linked to weevils request ids (r12)                                (any agent, talks)
//   DECISIONS.md  settled choices and why, append-only, superseded never erased                    (whoever settled it)
//   LOG.md        what landed, one dated line per outcome                                          (the agent that landed)
//
// An entry block in AGENTS.md (or CLAUDE.md / CONTRIBUTING.md) points there; it is the only part loaded every time.
// This module is plain file work on one repo folder (no server state): the CLI (server/project-docs-cli.ts), the
// routes and the talks entry point (server/project-docs-http.ts) and the tests all go through it. The parser reads only
// structural tokens (## D-12 · date · title, ## T-4 · title, - YYYY-MM-DD · …, « commit <sha> »), never the labels, so
// a file in French or English, or edited by hand, reads the same.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { Lang } from '../shared/i18n.ts'
import T from './i18n/project-docs.ts'

export const DOCS_DIR = 'docs/project'
export const DOC_FILES = { purpose: 'PURPOSE.md', status: 'STATUS.md', threads: 'THREADS.md', decisions: 'DECISIONS.md', log: 'LOG.md' } as const
export type DocName = keyof typeof DOC_FILES
export const MARK_START = '<!-- weevils-docs:start -->'
export const MARK_END = '<!-- weevils-docs:end -->'
export const PROTOCOL_URL = 'https://github.com/Sc4rville/weevils/blob/main/docs/project-docs.md'
/** Where the entry block may live, in the order it is looked for (weevils' own repo keeps it in CONTRIBUTING.md). */
export const ENTRY_FILES = ['AGENTS.md', 'CLAUDE.md', 'CONTRIBUTING.md'] as const
export const LIMITS = { purpose: 60, status: 50, threads: 15, log: 150, decisionLines: 7, threadIdleDays: 21 } as const
export const PURPOSE_SECTIONS = ['summary', 'forWhom', 'winning', 'never', 'principles'] as const
export type PurposeSection = (typeof PURPOSE_SECTIONS)[number]
/** Sections that hold a list: a new text adds a line, unless replace. The others are prose: a new text replaces it. */
const LIST_SECTIONS: readonly PurposeSection[] = ['never', 'principles']

type Msgs = (typeof T)['en']
const LANG_LIST: Lang[] = ['en', 'fr']
/** Today on the person's clock (YYYY-MM-DD): their zone when given, else the process's (the command runs with theirs). */
export const localDay = (tz?: string, at = Date.now()): string => {
  try {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
  } catch {
    return new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
  }
}
const today = () => localDay()
const clean = (s: unknown, max = 600) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const fileOf = (top: string, name: DocName) => path.join(top, DOCS_DIR, DOC_FILES[name])
const read = (f: string) => {
  try {
    return fs.readFileSync(f, 'utf8')
  } catch {
    return ''
  }
}
/** Written whole through a temporary file: a reader never sees half a file. */
function write(f: string, text: string) {
  fs.mkdirSync(path.dirname(f), { recursive: true })
  const tmp = `${f}.${process.pid}.tmp`
  fs.writeFileSync(tmp, text.endsWith('\n') ? text : text + '\n')
  fs.renameSync(tmp, f)
}
const field = (m: Msgs, label: string, value: string) => `- **${label}${m === T.fr ? ' :' : ':'}** ${value}`
/** The language a file is written in, from its title; none: the given one. */
function langOf(text: string, fallback: Lang): Lang {
  const title = /^# (.+)$/m.exec(text)?.[1]?.trim()
  if (!title) return fallback
  for (const l of LANG_LIST) {
    const m = T[l]
    if ([m.purposeTitle, m.statusTitle, m.threadsTitle, m.decisionsTitle, m.logTitle].includes(title)) return l
  }
  return fallback
}
const reqIds = (list: unknown): string[] => [...new Set((Array.isArray(list) ? list : String(list ?? '').split(/[\s,]+/)).map((r) => String(r).trim()).filter((r) => /^r\d+$/.test(r)))]

// ---------------------------------------------------------------- git

function git(top: string, args: string[], timeout = 8000): string {
  return execFileSync('git', ['-C', top, ...args], { encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'ignore'] }).trim()
}
const tryGit = (top: string, args: string[], timeout?: number): string => {
  try {
    return git(top, args, timeout)
  } catch {
    return ''
  }
}
/** The repo a folder is in (its top), or undefined. */
export const repoTop = (dir: string): string | undefined => tryGit(dir, ['rev-parse', '--show-toplevel']) || undefined
export const hasDocs = (top: string): boolean => fs.existsSync(fileOf(top, 'status'))
/** The repo's name: its folder's, or for a linked worktree (often named after its branch) its main checkout's. */
export function repoName(top: string): string {
  const common = tryGit(top, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
  return common && path.basename(common) === '.git' ? path.basename(path.dirname(common)) : path.basename(top)
}
export const headShort = (top: string): string => tryGit(top, ['rev-parse', '--short', 'HEAD'])
/** Work commits (anything but the docs and their entry files) since STATUS.md was last committed: what the status may
 *  not know yet. Counted from that commit, not from the stamp's: a status written in the same commit as its work is up
 *  to date. 0 while STATUS.md is being edited; undefined when git cannot say (no history of it, a shallow clone). */
export function statusBehind(top: string): number | undefined {
  const rel = `${DOCS_DIR}/${DOC_FILES.status}`
  if (tryGit(top, ['status', '--porcelain', '--', rel])) return 0
  const base = tryGit(top, ['log', '-1', '--format=%H', '--', rel])
  if (!base) return undefined
  const n = tryGit(top, ['rev-list', '--count', `${base}..HEAD`, '--', '.', `:(exclude)${DOCS_DIR}`, ':(exclude)AGENTS.md', ':(exclude)CLAUDE.md'])
  return n === '' ? undefined : Number(n)
}

// ---------------------------------------------------------------- parsing

export interface Decision { id: string; n: number; date: string; title: string; supersededBy?: string; lines: string[] }
export interface Thread { id: string; n: number; title: string; waits?: string; next?: string; requests: string[]; updated?: string; lines: string[] }
export interface LogLine { date: string; text: string }

/** Blocks under « ## <ID> · … » headings, with what comes before the first one (the header). */
function blocks(text: string, head: RegExp): { header: string[]; items: { head: RegExpExecArray; lines: string[] }[] } {
  const header: string[] = []
  const items: { head: RegExpExecArray; lines: string[] }[] = []
  for (const line of text.split('\n')) {
    const h = head.exec(line)
    if (h) items.push({ head: h, lines: [line] })
    else if (/^## /.test(line) && items.length) items.push({ head: null as unknown as RegExpExecArray, lines: [line] })
    else if (items.length) items[items.length - 1].lines.push(line)
    else header.push(line)
  }
  return { header, items }
}
const DECISION_HEAD = /^## (D-(\d+)) · (\d{4}-\d{2}-\d{2}) · (.+)$/
const THREAD_HEAD = /^## (T-(\d+)) · (.+)$/
const FIELD = /^- \*\*(.+?)\s?:\*\*\s?(.*)$/
const SUPERSEDED = /(?:superseded by|remplacée par) (D-\d+)/i

export function parseDecisions(text: string): Decision[] {
  return blocks(text, DECISION_HEAD).items.filter((b) => b.head).map(({ head, lines }) => {
    const body = lines.slice(1).join('\n')
    return { id: head[1], n: Number(head[2]), date: head[3], title: head[4].trim(), supersededBy: SUPERSEDED.exec(body)?.[1], lines: trimEnd(lines) }
  })
}

const labelKey = (label: string): string | undefined => {
  const l = label.trim().toLowerCase()
  for (const lang of LANG_LIST) {
    const m = T[lang]
    if (l === m.waits.toLowerCase()) return 'waits'
    if (l === m.nextStep.toLowerCase()) return 'next'
    if (l === m.requests.toLowerCase()) return 'requests'
    if (l === m.updated.toLowerCase()) return 'updated'
  }
  return undefined
}

export function parseThreads(text: string): Thread[] {
  return blocks(text, THREAD_HEAD).items.filter((b) => b.head).map(({ head, lines }) => {
    const t: Thread = { id: head[1], n: Number(head[2]), title: head[3].trim(), requests: [], lines: trimEnd(lines) }
    for (const line of lines.slice(1)) {
      const f = FIELD.exec(line)
      const key = f && labelKey(f[1])
      if (!f || !key) continue
      if (key === 'waits') t.waits = f[2].trim()
      else if (key === 'next') t.next = f[2].trim()
      else if (key === 'updated') t.updated = /\d{4}-\d{2}-\d{2}/.exec(f[2])?.[0]
    }
    t.requests = reqIds(lines.join(' ').match(/\br\d+\b/g) ?? [])
    return t
  })
}

export const parseLog = (text: string): LogLine[] =>
  text.split('\n').map((l) => /^- (\d{4}-\d{2}-\d{2}) · (.+)$/.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => ({ date: m[1], text: m[2].trim() }))

/** The italic stamp of STATUS.md: its date, who, and the commit it was written at. */
export function statusStamp(text: string): { date?: string; commit?: string; line?: string } {
  for (const line of text.split('\n').slice(0, 12)) {
    const date = /\b(\d{4}-\d{2}-\d{2})\b/.exec(line)?.[1]
    if (date) return { date, commit: /\bcommit ([0-9a-f]{7,40})(?![0-9a-f])/.exec(line)?.[1], line: line.trim() }
  }
  return {}
}

function trimEnd(lines: string[]): string[] {
  const out = [...lines]
  while (out.length && !out[out.length - 1].trim()) out.pop()
  return out
}
const maxN = (text: string, prefix: 'D' | 'T') => Math.max(0, ...[...text.matchAll(new RegExp(`\\b${prefix}-(\\d+)\\b`, 'g'))].map((m) => Number(m[1])))

// ---------------------------------------------------------------- templates

export function templates(lang: Lang, name: string, who: string, commit: string, date = today()): Record<DocName, string> {
  const m = T[lang]
  return {
    purpose: [`# ${m.purposeTitle}`, '', `<!-- ${m.purposeNote} -->`, '', `## ${m.summary}`, '', m.toFill, '', `## ${m.forWhom}`, '', m.toFill, '', `## ${m.winning}`, '', m.toFill, '', `## ${m.never}`, '', m.toFill, '', `## ${m.principles}`, '', m.toFill, '', `## ${m.more}`, '', '- README.md', ''].join('\n'),
    status: [`# ${m.statusTitle}`, '', `<!-- ${m.statusNote} -->`, '', m.stamp(date, who, commit || '—'), '', `**${m.health}${lang === 'fr' ? ' :' : ':'}** ${m.healthValue}`, '', `## ${m.now}`, '', m.toFill, '', `## ${m.inProgress}`, '', m.toFill, '', `## ${m.next}`, '', m.toFill, '', `## ${m.watchOut}`, '', m.toFill, ''].join('\n'),
    threads: [`# ${m.threadsTitle}`, '', `<!-- ${m.threadsNote} -->`, ''].join('\n'),
    decisions: [`# ${m.decisionsTitle}`, '', `<!-- ${m.decisionsNote} -->`, ''].join('\n'),
    log: [`# ${m.logTitle}`, '', `<!-- ${m.logNote} -->`, '', `## ${date.slice(0, 7)}`, '', `- ${date} · ${m.started}${name ? ` (${name})` : ''}`, ''].join('\n'),
  }
}

/** The entry block, between its markers (replaced as a whole by a later init). */
export const entryBlock = (lang: Lang) => `${MARK_START}\n${T[lang].agentsBlock(PROTOCOL_URL)}\n${MARK_END}`

export interface InitResult { created: string[]; entry?: string }

/** Starts the protocol in a repo: the five files that are missing, and the entry block in AGENTS.md (created if
 *  needed; a CLAUDE.md without it gets « @AGENTS.md »). Never overwrites a file that exists. */
export function initDocs(top: string, o: { lang: Lang; who: string; date?: string }): InitResult {
  const created: string[] = []
  const name = repoName(top)
  const t = templates(o.lang, name, o.who, headShort(top), o.date)
  for (const name of Object.keys(DOC_FILES) as DocName[]) {
    const f = fileOf(top, name)
    if (fs.existsSync(f)) continue
    write(f, t[name])
    created.push(path.relative(top, f))
  }
  const found = ENTRY_FILES.find((f) => read(path.join(top, f)).includes(MARK_START))
  if (found) return { created, entry: found }
  const agents = path.join(top, 'AGENTS.md')
  const had = read(agents)
  write(agents, (had ? had.replace(/\s*$/, '\n\n') : `# ${name}\n\n`) + entryBlock(o.lang) + '\n')
  created.push('AGENTS.md')
  const claude = path.join(top, 'CLAUDE.md')
  const claudeText = read(claude)
  if (!claudeText) {
    write(claude, '@AGENTS.md\n')
    created.push('CLAUDE.md')
  } else if (!/^@AGENTS\.md\s*$/m.test(claudeText)) {
    write(claude, claudeText.replace(/\s*$/, '\n\n') + '@AGENTS.md\n')
    created.push('CLAUDE.md')
  }
  return { created, entry: 'AGENTS.md' }
}

// ---------------------------------------------------------------- edits (pure: text in, text out)

export interface DecisionInput {
  /** The decision, in one line: the heading alone must say it. */
  title: string
  why: string
  /** The alternatives set aside. */
  instead?: string
  requests?: string[]
  /** Where it was settled: « talk <id> », « weevboss thread », a document… */
  from?: string
  /** Who settled it: « owner » (the person), an agent's name. */
  by?: string
  /** The decision it replaces (D-3): marked « superseded by » in place, never erased. */
  supersedes?: string
  date?: string
}

/** Below the header (title, note), above the first entry: where newest-first entries go. */
function insertAfterHeader(text: string, entry: string[]): string {
  const lines = text.replace(/\s*$/, '').split('\n')
  let at = lines.findIndex((l) => /^## /.test(l))
  if (at < 0) at = lines.length
  const before = trimEnd(lines.slice(0, at))
  const after = lines.slice(at)
  return [...before, '', ...entry, ...(after.length ? ['', ...after] : [])].join('\n') + '\n'
}

export function addDecision(text: string, d: DecisionInput, fallback: Lang): { text: string; id: string } {
  const title = clean(d.title, 200)
  const why = clean(d.why, 900)
  if (!title) throw new Error(T[fallback].needText)
  if (!why) throw new Error(T[fallback].needWhy)
  const lang = langOf(text, fallback)
  const m = T[lang]
  const date = d.date ?? today()
  const id = `D-${maxN(text, 'D') + 1}`
  const sup = d.supersedes && /^D-\d+$/.test(d.supersedes.trim()) ? d.supersedes.trim() : undefined
  if (sup && !parseDecisions(text).some((x) => x.id === sup)) throw new Error(m.noDecision(sup))
  const src = [clean(d.from, 160), ...reqIds(d.requests), clean(d.by, 60)].filter(Boolean).join(' · ')
  const entry = [
    `## ${id} · ${date} · ${title}`,
    field(m, m.why, why),
    ...(clean(d.instead) ? [field(m, m.instead, clean(d.instead, 600))] : []),
    ...(src ? [field(m, m.from, src)] : []),
    field(m, m.state, sup ? m.replaces(sup) : m.active),
  ]
  let out = insertAfterHeader(text, entry)
  if (sup) out = markSuperseded(out, sup, id, date, m)
  return { text: out, id }
}

function markSuperseded(text: string, old: string, by: string, date: string, m: Msgs): string {
  const lines = text.split('\n')
  const start = lines.findIndex((l) => l.startsWith(`## ${old} · `))
  if (start < 0) return text
  let end = lines.findIndex((l, i) => i > start && /^## /.test(l))
  if (end < 0) end = lines.length
  const status = lines.findIndex((l, i) => i > start && i < end && FIELD.test(l) && [T.en.state, T.fr.state].some((s) => FIELD.exec(l)?.[1].trim() === s))
  const line = field(m, m.state, m.supersededBy(by, date))
  if (status >= 0) lines[status] = line
  else {
    let last = end - 1
    while (last > start && !lines[last].trim()) last--
    lines.splice(last + 1, 0, line)
  }
  return lines.join('\n')
}

export interface LogInput { text: string; requests?: string[]; commit?: string; date?: string }

/** One line under the month's heading (made if missing), newest first. */
export function addLog(text: string, e: LogInput, fallback: Lang): string {
  const what = clean(e.text, 300)
  if (!what) throw new Error(T[fallback].needText)
  const date = e.date ?? today()
  const month = date.slice(0, 7)
  const tail = [reqIds(e.requests).join(' '), /^[0-9a-f]{7,40}$/.test(e.commit ?? '') ? e.commit!.slice(0, 7) : ''].filter(Boolean)
  const line = `- ${date} · ${what.replace(/\s·\s*$/, '')}${tail.length ? ' · ' + tail.join(' · ') : ''}`
  const lines = text.replace(/\s*$/, '').split('\n')
  const head = lines.findIndex((l) => l.trim() === `## ${month}`)
  if (head >= 0) {
    let at = head + 1
    while (at < lines.length && !lines[at].trim()) at++
    lines.splice(at, 0, line)
    return lines.join('\n') + '\n'
  }
  return insertAfterHeader(text, [`## ${month}`, '', line])
}

export interface ThreadInput { title: string; next: string; waits?: string; requests?: string[]; date?: string }

/** A new open thread at the end of THREADS.md. Its number is new across THREADS.md and LOG.md (closed threads are named
 *  there), so an id is never given twice. */
export function openThread(text: string, logText: string, t: ThreadInput, fallback: Lang): { text: string; id: string } {
  const title = clean(t.title, 160)
  if (!title) throw new Error(T[fallback].needText)
  const lang = langOf(text, fallback)
  const m = T[lang]
  const date = t.date ?? today()
  const id = `T-${Math.max(maxN(text, 'T'), maxN(logText, 'T')) + 1}`
  const reqs = reqIds(t.requests)
  const entry = [
    `## ${id} · ${title}`,
    field(m, m.waits, `${clean(t.waits, 60) || 'agent'} · ${m.since} ${date}`),
    field(m, m.nextStep, clean(t.next, 400) || '—'),
    ...(reqs.length ? [field(m, m.requests, reqs.join(' '))] : []),
    field(m, m.updated, date),
  ]
  return { text: text.replace(/\s*$/, '') + '\n\n' + entry.join('\n') + '\n', id }
}

function threadSpan(lines: string[], id: string): [number, number] | undefined {
  const start = lines.findIndex((l) => l.startsWith(`## ${id} · `))
  if (start < 0) return undefined
  let end = lines.findIndex((l, i) => i > start && /^## /.test(l))
  if (end < 0) end = lines.length
  return [start, end]
}

export function updateThread(text: string, id: string, u: { next?: string; waits?: string; requests?: string[]; date?: string }, fallback: Lang): string {
  const lang = langOf(text, fallback)
  const m = T[lang]
  const lines = text.split('\n')
  const span = threadSpan(lines, id)
  if (!span) throw new Error(m.noThread(id))
  const date = u.date ?? today()
  const [start, end] = span
  const body = lines.slice(start + 1, end)
  const set = (key: string, label: string, value: string) => {
    const i = body.findIndex((l) => labelKey(FIELD.exec(l)?.[1] ?? '') === key)
    if (i >= 0) body[i] = field(m, label, value)
    else {
      let last = body.length - 1
      while (last >= 0 && !body[last].trim()) last--
      body.splice(last + 1, 0, field(m, label, value))
    }
  }
  if (clean(u.waits)) set('waits', m.waits, `${clean(u.waits, 60)} · ${m.since} ${date}`)
  if (clean(u.next)) set('next', m.nextStep, clean(u.next, 400))
  const add = reqIds(u.requests)
  if (add.length) {
    const had = parseThreads(lines.slice(start, end).join('\n'))[0]?.requests ?? []
    set('requests', m.requests, [...new Set([...had, ...add])].join(' '))
  }
  set('updated', m.updated, date)
  return [...lines.slice(0, start + 1), ...body, ...lines.slice(end)].join('\n')
}

/** Takes a thread out of THREADS.md; what it was comes back for the log line. */
export function closeThread(text: string, id: string, fallback: Lang): { text: string; thread: Thread } {
  const lines = text.split('\n')
  const span = threadSpan(lines, id)
  if (!span) throw new Error(T[langOf(text, fallback)].noThread(id))
  const thread = parseThreads(lines.slice(span[0], span[1]).join('\n'))[0]
  const out = [...trimEnd(lines.slice(0, span[0])), ...(span[1] < lines.length ? ['', ...lines.slice(span[1])] : [])]
  return { text: trimEnd(out).join('\n') + '\n', thread }
}

const sectionHeads = (key: PurposeSection | 'more') => LANG_LIST.map((l) => `## ${T[l][key]}`)

/** A section of PURPOSE.md: a list section (never, principles) gets one more line unless replace; a prose one is
 *  replaced. A missing section is added before « Where the rest lives ». */
export function setPurpose(text: string, section: PurposeSection, value: string, fallback: Lang, replace = false): string {
  const v = String(value ?? '').trim()
  if (!v) throw new Error(T[fallback].needText)
  if (!PURPOSE_SECTIONS.includes(section)) throw new Error(T[fallback].badSection(PURPOSE_SECTIONS.join(', ')))
  const lang = langOf(text, fallback)
  const m = T[lang]
  const lines = text.replace(/\s*$/, '').split('\n')
  const heads = sectionHeads(section)
  let start = lines.findIndex((l) => heads.includes(l.trim()))
  if (start < 0) {
    const more = lines.findIndex((l) => sectionHeads('more').includes(l.trim()))
    const at = more >= 0 ? more : lines.length
    const head = trimEnd(lines.slice(0, at))
    lines.splice(0, at, ...head, '', `## ${m[section]}`, '')
    start = head.length + 1
  }
  let end = lines.findIndex((l, i) => i > start && /^## /.test(l))
  if (end < 0) end = lines.length
  const old = trimEnd(lines.slice(start + 1, end)).filter((l) => l.trim() && !LANG_LIST.some((x) => l.trim() === T[x].toFill))
  const isList = LIST_SECTIONS.includes(section)
  const item = isList && !/^[-*] /.test(v) ? `- ${v}` : v
  const body = isList && !replace ? [...old, item] : [item]
  return [...lines.slice(0, start + 1), '', ...body, ...(end < lines.length ? ['', ...lines.slice(end)] : [])].join('\n') + '\n'
}

/** STATUS.md's stamp line, set to today, who, and the commit (added under the note when missing). */
export function stampStatus(text: string, who: string, commit: string, fallback: Lang, date = today()): string {
  const lang = langOf(text, fallback)
  const line = T[lang].stamp(date, clean(who, 80) || 'agent', commit || '—')
  const lines = text.split('\n')
  const old = statusStamp(text)
  const i = old.line ? lines.findIndex((l) => l.trim() === old.line) : -1
  if (i >= 0 && /^_.*_$/.test(lines[i].trim())) lines[i] = line
  else {
    let at = lines.findIndex((l) => /-->\s*$/.test(l))
    if (at < 0) at = lines.findIndex((l) => /^# /.test(l))
    lines.splice(at + 1, 0, '', line)
  }
  return lines.join('\n')
}

// ---------------------------------------------------------------- files (the operations the CLI and routes call)

export interface Written { id?: string; file: string; committed: boolean }

/** Commits these files alone, when it is safe: on the default branch or `next` (where a repository that keeps one lands
 *  its work), no merge or rebase under way, an identity set. Anything else, they stay for the next agent's commit.
 *  Never a push. */
export function commitOnly(top: string, files: string[], message: string): boolean {
  const branch = tryGit(top, ['symbolic-ref', '--quiet', '--short', 'HEAD'])
  const def = tryGit(top, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']).replace(/^origin\//, '') || (tryGit(top, ['rev-parse', '--verify', '--quiet', 'main']) ? 'main' : 'master')
  if (!branch || (branch !== def && branch !== 'next')) return false
  const gitDir = tryGit(top, ['rev-parse', '--absolute-git-dir'])
  if (!gitDir || ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply'].some((f) => fs.existsSync(path.join(gitDir, f)))) return false
  try {
    git(top, ['add', '--', ...files])
    git(top, ['commit', '--quiet', '-m', message, '--only', '--', ...files], 20000)
    return true
  } catch {
    return false
  }
}

/** Nothing else waits in this file: committing it alone takes nobody's work along. */
const untouched = (top: string, rel: string) => tryGit(top, ['status', '--porcelain', '--', rel]) === ''

function edit(top: string, name: DocName, lang: Lang, change: (text: string) => { text: string; id?: string }, commit: string | false): Written {
  const f = fileOf(top, name)
  const rel = path.relative(top, f)
  if (!hasDocs(top)) throw new Error(T[lang].noDocs(top))
  const clean0 = commit !== false && untouched(top, rel)
  const r = change(read(f) || templates(lang, path.basename(top), 'weevils', '')[name])
  write(f, r.text)
  const committed = commit !== false && clean0 ? commitOnly(top, [rel], commit.replace('{id}', r.id ?? '')) : false
  return { id: r.id, file: rel, committed }
}

export const recordDecision = (top: string, d: DecisionInput, lang: Lang, commit: boolean = false): Written =>
  edit(top, 'decisions', lang, (t) => addDecision(t, d, lang), commit ? `docs(decisions): {id} ${clean(d.title, 60)}` : false)

export const appendLog = (top: string, e: LogInput, lang: Lang, commit: boolean = false): Written =>
  edit(top, 'log', lang, (t) => ({ text: addLog(t, e, lang) }), commit ? `docs(log): ${clean(e.text, 60)}` : false)

export const recordThread = (top: string, t: ThreadInput, lang: Lang, commit: boolean = false): Written =>
  edit(top, 'threads', lang, (text) => openThread(text, read(fileOf(top, 'log')), t, lang), commit ? `docs(threads): {id} ${clean(t.title, 60)}` : false)

export const changeThread = (top: string, id: string, u: Parameters<typeof updateThread>[2], lang: Lang): Written =>
  edit(top, 'threads', lang, (t) => ({ text: updateThread(t, id, u, lang), id }), false)

/** Closes a thread and logs its outcome (« closes T-4 », or « drops T-4 » when abandoned) in one go. */
export function endThread(top: string, id: string, outcome: string, lang: Lang, o: { dropped?: boolean; commit?: string; date?: string } = {}): Written {
  let thread: Thread | undefined
  const w = edit(top, 'threads', lang, (t) => {
    const r = closeThread(t, id, lang)
    thread = r.thread
    return { text: r.text, id }
  }, false)
  const m = T[langOf(read(fileOf(top, 'log')), lang)]
  const what = `${clean(outcome, 240) || thread!.title} (${o.dropped ? m.drops(id) : m.closes(id)})`
  appendLog(top, { text: what, requests: thread!.requests, commit: o.commit, date: o.date }, lang)
  return w
}

export const recordPurpose = (top: string, section: PurposeSection, value: string, lang: Lang, replace = false, commit = false): Written =>
  edit(top, 'purpose', lang, (t) => ({ text: setPurpose(t, section, value, lang, replace) }), commit ? `docs(purpose): ${section}` : false)

export const stamp = (top: string, who: string, lang: Lang): Written =>
  edit(top, 'status', lang, (t) => ({ text: stampStatus(t, who, headShort(top), lang) }), false)

// ---------------------------------------------------------------- reading: the digest and the check

const body = (text: string) => text.split('\n').filter((l) => !/^# /.test(l) && !/^<!--.*-->$/.test(l.trim())).join('\n').replace(/\n{3,}/g, '\n\n').trim()

/** What weevboss and a resuming agent read first: the status, open threads, active decisions (titles), the latest
 *  landed lines and the purpose in one sentence, with how far the status is behind the code. */
export function digest(top: string, lang: Lang, o: { decisions?: number; log?: number } = {}): string {
  const m = T[lang]
  if (!hasDocs(top)) return m.noDocs(top)
  const status = read(fileOf(top, 'status'))
  const behind = statusBehind(top)
  const threads = parseThreads(read(fileOf(top, 'threads')))
  const decisions = parseDecisions(read(fileOf(top, 'decisions'))).filter((d) => !d.supersededBy)
  const log = parseLog(read(fileOf(top, 'log')))
  const purpose = read(fileOf(top, 'purpose'))
  const summary = (() => {
    const lines = purpose.split('\n')
    const at = lines.findIndex((l) => sectionHeads('summary').includes(l.trim()))
    if (at < 0) return ''
    const rest = lines.slice(at + 1)
    const from = rest.findIndex((l) => l.trim())
    if (from < 0 || /^## /.test(rest[from])) return ''
    const to = rest.findIndex((l, i) => i > from && (!l.trim() || /^## /.test(l)))
    return rest.slice(from, to < 0 ? undefined : to).map((l) => l.trim()).join(' ')
  })()
  const out: string[] = [`# ${repoName(top)} · ${DOCS_DIR}`]
  if (summary && !LANG_LIST.some((l) => summary === T[l].toFill)) out.push('', `${m.digestPurpose}: ${summary}`)
  out.push('', `${m.digestStatus}${behind === undefined ? '' : ` (${behind > 0 ? m.behind(behind) : m.upToDate})`}`, body(status))
  out.push('', `${m.digestThreads} (${threads.length})`)
  for (const t of threads) out.push(`- ${t.id} · ${t.title}${t.waits ? ` · ${m.waits.toLowerCase()} ${t.waits}` : ''}${t.next ? ` · ${t.next}` : ''}${t.requests.length && !(t.next ?? '').includes(t.requests[0]) ? ` · ${t.requests.join(' ')}` : ''}`)
  const nd = o.decisions ?? 12
  out.push('', `${m.digestDecisions} (${Math.min(nd, decisions.length)}/${decisions.length})`)
  for (const d of decisions.slice(0, nd)) out.push(`- ${d.id} · ${d.date} · ${d.title}`)
  out.push('', m.digestLog)
  for (const l of log.slice(0, o.log ?? 8)) out.push(`- ${l.date} · ${l.text}`)
  return out.join('\n')
}

export interface Problem { file: string; text: string }

/** Advisory, never a gate: what makes the docs rot (too long, behind the code, idle threads, duplicate ids). */
export function checkDocs(top: string, lang: Lang, now = Date.now()): Problem[] {
  const m = T[lang]
  const out: Problem[] = []
  for (const name of Object.keys(DOC_FILES) as DocName[]) if (!fs.existsSync(fileOf(top, name))) out.push({ file: DOC_FILES[name], text: m.pMissing(`${DOCS_DIR}/${DOC_FILES[name]}`) })
  if (!ENTRY_FILES.some((f) => read(path.join(top, f)).includes(MARK_START) || read(path.join(top, f)).includes(DOCS_DIR))) out.push({ file: 'AGENTS.md', text: m.pNoEntry })
  const lines = (name: DocName) => read(fileOf(top, name)).replace(/\s*$/, '').split('\n').length
  const status = read(fileOf(top, 'status'))
  if (status && lines('status') > LIMITS.status) out.push({ file: 'STATUS.md', text: m.pStatusLong(lines('status'), LIMITS.status) })
  const st = statusStamp(status)
  if (status && !st.commit) out.push({ file: 'STATUS.md', text: m.pNoStamp })
  const behind = statusBehind(top)
  if (behind) out.push({ file: 'STATUS.md', text: m.pBehind(behind) })
  if (read(fileOf(top, 'purpose')) && lines('purpose') > LIMITS.purpose) out.push({ file: 'PURPOSE.md', text: m.pPurposeLong(lines('purpose'), LIMITS.purpose) })
  const threads = parseThreads(read(fileOf(top, 'threads')))
  if (threads.length > LIMITS.threads) out.push({ file: 'THREADS.md', text: m.pThreads(threads.length, LIMITS.threads) })
  for (const t of threads) {
    const days = t.updated ? Math.floor((now - Date.parse(t.updated)) / 86_400_000) : 0
    if (days > LIMITS.threadIdleDays) out.push({ file: 'THREADS.md', text: m.pThreadOld(t.id, days) })
  }
  const dupes = (ids: string[]) => ids.filter((id, i) => ids.indexOf(id) !== i)
  for (const id of new Set(dupes(threads.map((t) => t.id)))) out.push({ file: 'THREADS.md', text: m.pDuplicate(id) })
  const decisions = parseDecisions(read(fileOf(top, 'decisions')))
  for (const id of new Set(dupes(decisions.map((d) => d.id)))) out.push({ file: 'DECISIONS.md', text: m.pDuplicate(id) })
  for (const d of decisions) if (d.lines.filter((l) => l.trim()).length > LIMITS.decisionLines) out.push({ file: 'DECISIONS.md', text: m.pDecisionLong(d.id) })
  if (read(fileOf(top, 'log')) && lines('log') > LIMITS.log) out.push({ file: 'LOG.md', text: m.pLogLong(lines('log'), LIMITS.log) })
  return out
}
