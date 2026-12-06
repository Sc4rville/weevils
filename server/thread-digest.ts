// What happened in weevboss's thread while the person was away, in a few words (2026-12-07). The app folds the messages
// that piled up while nobody looked (overnight, an afternoon out) into one card (src/ui/thread-calm.ts); this writes
// its text. A cheap model writes it once, in the language the person writes in, from the messages themselves: the app
// only names them (ids), they are read from the thread here, never taken from the request. Kept by the ids it covers.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Message } from '../shared/api.ts'
import { parseJson } from './fast.ts'
import type { Lang } from './i18n.ts'
import M from './i18n/thread-digest.ts'
import { TitleRetry } from './titles.ts'

interface Entry { text: string; at: number; lang: Lang }
const MAX = 400
/** What the model reads of each message, and of them all (the latest win when there are too many). */
const EACH = 700
const ALL = 7000

export const digestKey = (ids: readonly string[]) => crypto.createHash('sha256').update(ids.join('\n')).digest('hex').slice(0, 32)

/** A message as the model reads it: its words, without weevils' marks (a win, a button), a link reduced to its words. */
export function plainOf(text: string): string {
  const t = text
    .replace(/\[\[win\]\]/g, '')
    .replace(/\[\[setup:[^\]]+\]\]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\(photo: [^)]+\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return t.length > EACH ? `${t.slice(0, EACH)}…` : t
}

/** The card's text: one short paragraph, no link, no heading, no list, no quotes around it. */
export function cleanDigest(s: unknown): string {
  if (typeof s !== 'string') return ''
  const t = s
    .trim()
    .replace(/^["'«“\s]+|["'»”\s]+$/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*#+\s*/gm, '')
    .replace(/^\s*[-•*]\s+/gm, '')
    .replace(/`/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (t.length <= 420) return t
  const cut = t.lastIndexOf(' ', 419)
  return `${t.slice(0, cut > 200 ? cut : 419)}…`
}

export class ThreadDigests {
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

  /** The few words for these messages (oldest first): kept, or written now. null when no model answers (the app keeps
   *  its own line, made from the messages' first words). */
  get(messages: readonly Message[], lang: Lang): Promise<string | null> {
    const key = digestKey(messages.map((m) => m.id))
    const kept = this.entries[key]
    if (kept && kept.lang === lang) return Promise.resolve(kept.text)
    const flying = this.flying.get(key)
    if (flying) return flying
    if (!this.retry.ready(this.now())) return Promise.resolve(null)
    const p = this.writeOne(key, messages, lang).finally(() => this.flying.delete(key))
    this.flying.set(key, p)
    return p
  }

  private async writeOne(key: string, messages: readonly Message[], lang: Lang): Promise<string | null> {
    let items = messages.map((m) => plainOf(m.text)).filter(Boolean)
    // Too long: the latest ones, what the person needs first.
    while (items.length > 2 && items.join('\n').length > ALL) items = items.slice(1)
    if (!items.length) return null
    try {
      const out = await this.write(M[lang].prompt(items.map((t) => `- ${t}`).join('\n')))
      const text = cleanDigest(parseJson<{ summary?: unknown }>(out)?.summary)
      if (!text) throw new Error('no summary') // i18n-ignore: internal, logged only
      this.entries[key] = { text, at: this.now(), lang }
      this.retry.succeeded()
      this.save()
      return text
    } catch (e) {
      this.retry.failed(this.now())
      console.log(`[digest] ${(e as Error).message.slice(0, 120)}`)
      return null
    }
  }
}
