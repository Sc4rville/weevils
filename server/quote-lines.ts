// The one line beside a reply of weevboss that says what it answers (2026-12-17, the owner: « tu traduis ce que j'ai
// dit en une ligne »). The person's message, often dictated, rewritten once by a cheap model as a short clean line in
// the language weevboss answers in: typos and filler gone, a request said plainly ("Turn off the evening notifications").
// The app shows nothing until it is written: never the raw words (src/ui/reply-quote.ts, bits.tsx ReplyQuote).
import fs from 'node:fs'
import path from 'node:path'
import { parseJson } from './fast.ts'
import type { Lang } from './i18n.ts'
import M from './i18n/quote-lines.ts'
import { TitleRetry } from './titles.ts'

interface Entry { text: string; at: number; lang: Lang }
const MAX = 2000
const EACH = 900

/** The line as shown: one short sentence, no quotes, no marks, no link, cut cleanly at 90 characters. */
export function cleanLine(s: unknown): string {
  if (typeof s !== 'string') return ''
  const t = s.trim().replace(/^["'«“\s]+|["'»”\s]+$/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*`#]/g, '').replace(/\s+/g, ' ').trim()
  if (t.length <= 90) return t
  const cut = t.lastIndexOf(' ', 88)
  return `${t.slice(0, cut > 40 ? cut : 88)}…`
}

export class QuoteLines {
  private entries: Record<string, Entry> = {}
  private flying = new Map<string, Promise<string | null>>()
  private retry = new TitleRetry()
  private file: string
  private write: (prompt: string) => Promise<string>
  private now: () => number
  constructor(file: string, write: (prompt: string) => Promise<string>, now = Date.now) {
    this.file = file
    this.write = write
    this.now = now
    try {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (d?.version === 1 && d.entries) this.entries = d.entries
    } catch { /* first start */ }
  }

  private save() {
    const keys = Object.keys(this.entries)
    if (keys.length > MAX) for (const k of keys.sort((a, b) => this.entries[a].at - this.entries[b].at).slice(0, keys.length - MAX)) delete this.entries[k]
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 })
    fs.writeFileSync(this.file + '.tmp', JSON.stringify({ version: 1, entries: this.entries }), { mode: 0o600 })
    fs.renameSync(this.file + '.tmp', this.file)
  }

  /** The line for one message of the person (its id and words), kept or written now; null while no model answers. */
  get(id: string, words: string, lang: Lang): Promise<string | null> {
    const kept = this.entries[id]
    if (kept && kept.lang === lang) return Promise.resolve(kept.text)
    const key = `${id}:${lang}`
    const flying = this.flying.get(key)
    if (flying) return flying
    if (!this.retry.ready(this.now())) return Promise.resolve(null)
    const plain = words.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim().slice(0, EACH)
    if (!plain) return Promise.resolve(null)
    const p = this.write(M[lang].prompt(plain)).then((out) => {
      const text = cleanLine(parseJson<{ line?: unknown }>(out)?.line)
      if (!text) throw new Error('no line') // i18n-ignore: internal, logged only
      this.entries[id] = { text, at: this.now(), lang }
      this.retry.succeeded()
      this.save()
      return text
    }).catch((e: unknown) => {
      this.retry.failed(this.now())
      console.log(`[quote-line] ${(e as Error).message.slice(0, 120)}`)
      return null
    }).finally(() => this.flying.delete(key))
    this.flying.set(key, p)
    return p
  }
}
