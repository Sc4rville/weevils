// Searching what was said in the weevbook (17 Dec audit: the app and the connector only matched titles and handoffs).
//
// The words are looked for in each thread's thread.md, the thread as a person reads it (every message, rendered from
// the journal), on this machine's disk: threads of other machines that never came here are not searched. With ripgrep
// (`rg`) when it is installed: one run per word over the whole weevbook, about 0.1 s for 2,200 threads (84 MB) on a
// busy server. Without it, the files are read here, newest first, until a time budget runs out: then the answer says it
// is partial. Either way the search is bounded in time and in output, reads only, and never takes the weevbook's lock
// (thread.md is only ever replaced whole: store.ts « reading without the lock »).
//
// A word matches whatever its accents and case: « dictee » finds « Dictée ». Each word is searched apart; a thread
// carries the words it matched, so the caller ranks it with its other signals (titles, handoffs).

import { execFile } from 'node:child_process'
import fsp from 'node:fs/promises'
import path from 'node:path'

export interface SaidHit {
  /** The words (as given) found in the thread's messages. */
  words: string[]
  /** A few words around the first match, on one line. */
  snippet: string
}
export interface SaidResult {
  hits: Map<string, SaidHit>
  /** Not every thread was read (no ripgrep and the time budget ran out, ripgrep was too slow, or it could not read some
   *  files). */
  partial: boolean
  engine: 'rg' | 'js' | 'none'
}
export interface SaidOptions {
  /** The files searched in each thread folder (default thread.md). */
  files?: string[]
  /** How long the search may take, about (default 1500 ms with ripgrep, 250 ms without). */
  budgetMs?: number
  /** At most this many words are searched (default 6). */
  maxWords?: number
  /** Force the engine (tests). */
  engine?: 'rg' | 'js'
}

const THREAD_DIR = /^([0-9A-HJKMNP-TV-Z]{26})-/
const SNIPPET_BEFORE = 40
const SNIPPET_AFTER = 60

/** Letters and the accented forms they stand for: the search finds both. */
const FOLD: Record<string, string> = {
  // i18n-ignore: letters, not words
  a: 'aàáâãäåæ', c: 'cç', e: 'eéèêëœ', i: 'iìíîï', n: 'nñ', o: 'oòóôõöøœ', u: 'uùúûü', y: 'yýÿ',
}

/** A word without accents, lower case, letters and digits only (what is compared). */
export const foldWord = (w: string) => w.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** The words of a query worth searching: two characters at least, each once. */
export function saidWords(query: string | string[], max = 6): string[] {
  const words = (Array.isArray(query) ? query : query.split(/\s+/)).map(foldWord).flatMap((w) => w.split(' ')).filter((w) => w.length >= 2)
  return [...new Set(words)].slice(0, max)
}

/** A regular expression source matching a folded word in text, whatever its accents (case is the engine's flag). */
export function wordPattern(word: string): string {
  let out = ''
  for (const ch of word) out += FOLD[ch] ? `[${FOLD[ch]}]` : /[a-z0-9]/.test(ch) ? ch : `\\${ch}`
  return out
}

let rgOk: boolean | null = null
/** ripgrep is installed (asked once per process). */
function haveRg(): Promise<boolean> {
  if (rgOk !== null) return Promise.resolve(rgOk)
  return new Promise((resolve) => {
    execFile('rg', ['--version'], { timeout: 5000 }, (err) => resolve((rgOk = !err)))
  })
}

/**
 * One word over the weevbook with ripgrep: thread id → snippet, and whether some files could not be read. Null:
 * ripgrep failed or timed out. ripgrep exits with 2 on any error met while walking (a folder renamed during the walk,
 * one unreadable entry) even when it printed matches: those are kept, and the answer says it is partial.
 */
function rgWord(root: string, word: string, files: string[], timeoutMs: number): Promise<{ found: Map<string, string>; partial: boolean } | null> {
  const pattern = `.{0,${SNIPPET_BEFORE}}${wordPattern(word)}.{0,${SNIPPET_AFTER}}`
  const args = ['--no-config', '--no-messages', '--no-ignore', '--hidden', '--ignore-case', '--only-matching', '--max-count', '1', '--with-filename', '--null', '--no-line-number', '--no-heading', '--color', 'never', '--threads', '2', ...files.flatMap((f) => ['--glob', f]), '--regexp', pattern, '--', '.']
  return new Promise((resolve) => {
    execFile('rg', args, { cwd: root, timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: 16 << 20, encoding: 'utf8' }, (err, stdout) => {
      // 1: nothing matched; 2: an error while walking, what was printed stands; anything else (a kill, a timeout, no
      // ripgrep, too much output) is a failure.
      const e = err as { code?: unknown; killed?: boolean; signal?: unknown } | null
      if (e && (e.killed || e.signal || (e.code !== 1 && e.code !== 2))) return resolve(null)
      const out = new Map<string, string>()
      for (const line of String(stdout).split('\n')) {
        const nul = line.indexOf('\0')
        if (nul < 0) continue
        const id = threadOf(line.slice(0, nul))
        if (id && !out.has(id)) out.set(id, oneLine(line.slice(nul + 1)))
      }
      resolve({ found: out, partial: e?.code === 2 })
    })
  })
}

/** The thread id of a file path under projects/ (its folder `<id>-<slug>`). */
function threadOf(file: string): string | undefined {
  for (const part of file.split(/[\\/]/).reverse()) {
    const m = THREAD_DIR.exec(part)
    if (m) return m[1]
  }
  return undefined
}
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()

/** The thread folders under projects/, newest thread first (by id: a ULID starts with its time). */
async function folders(root: string): Promise<{ id: string; dir: string }[]> {
  const out: { id: string; dir: string }[] = []
  for (const project of await fsp.readdir(root).catch(() => [] as string[])) {
    for (const month of await fsp.readdir(path.join(root, project)).catch(() => [] as string[])) {
      for (const name of await fsp.readdir(path.join(root, project, month)).catch(() => [] as string[])) {
        const m = THREAD_DIR.exec(name)
        if (m) out.push({ id: m[1], dir: path.join(root, project, month, name) })
      }
    }
  }
  return out.sort((a, b) => (a.id < b.id ? 1 : -1))
}

/** Without ripgrep: the files read here, a few at a time, until the budget runs out. */
async function jsSearch(root: string, words: string[], files: string[], budgetMs: number): Promise<{ hits: Map<string, SaidHit>; partial: boolean }> {
  const until = Date.now() + budgetMs
  const res = words.map((w) => new RegExp(wordPattern(w), 'iu'))
  const hits = new Map<string, SaidHit>()
  const list = await folders(root)
  let next = 0
  let partial = false
  const worker = async () => {
    while (next < list.length) {
      if (Date.now() > until) {
        partial = true
        return
      }
      const { id, dir } = list[next++]
      for (const f of files) {
        const text = await fsp.readFile(path.join(dir, f), 'utf8').catch(() => '')
        if (!text) continue
        words.forEach((w, i) => {
          const m = res[i].exec(text)
          if (!m) return
          const hit = hits.get(id) ?? { words: [], snippet: '' }
          if (!hit.words.includes(w)) hit.words.push(w)
          if (!hit.snippet) hit.snippet = oneLine(text.slice(Math.max(0, m.index - SNIPPET_BEFORE), m.index + m[0].length + SNIPPET_AFTER))
          hits.set(id, hit)
        })
      }
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker))
  return { hits, partial }
}

/**
 * The threads of the weevbook in `dir` whose messages contain the words of `query` (any of them: each hit lists the
 * words it has). Reads only, never takes the lock; bounded in time (SaidOptions.budgetMs).
 */
export async function searchSaid(dir: string, query: string | string[], o: SaidOptions = {}): Promise<SaidResult> {
  const words = saidWords(query, o.maxWords ?? 6)
  if (!words.length) return { hits: new Map(), partial: false, engine: 'none' }
  const root = path.join(dir, 'projects')
  const files = o.files ?? ['thread.md']
  const useRg = o.engine ? o.engine === 'rg' : await haveRg()
  if (useRg) {
    const found = await Promise.all(words.map((w) => rgWord(root, w, files, o.budgetMs ?? 1500)))
    if (found.every((f) => f !== null)) {
      const hits = new Map<string, SaidHit>()
      words.forEach((w, i) => {
        for (const [id, snippet] of found[i]!.found) {
          const hit = hits.get(id) ?? { words: [], snippet }
          hit.words.push(w)
          hits.set(id, hit)
        }
      })
      return { hits, partial: found.some((f) => f!.partial), engine: 'rg' }
    }
    // ripgrep failed (or took too long): the same search here, within a short budget.
  }
  const r = await jsSearch(root, words, files, useRg ? 250 : (o.budgetMs ?? 250))
  return { ...r, engine: 'js' }
}
