// Secrets never leave in what the app reads (shared/secrets.ts). Before a JSON answer goes to a browser, the words of
// conversations (a message, a draft, a question, a post) have each secret swapped for a marker `[[secret:<id>]]`; the
// app draws it masked, with a « copy » control that asks GET /api/secret/<id> for the value at the moment of the tap
// and puts it in the clipboard, never on screen. What the machine's own commands and the other machines read stays as
// it is: the main machine masks what it passes on.
import crypto from 'node:crypto'
import { MASK, replaceSecrets } from '../shared/secrets.ts'

/** The words a thread draws with its copy control: a message's text (in a thread's messages, weevboss's main) and the
 *  drafts being written. Everywhere else a secret is simply masked: a preview or a post has nothing to copy it from. */
const MARKED_IN = new Set(['messages', 'main', 'said'])
const MARKED = new Set(['draft', 'mainDraft'])
/** The fields that carry the words of a conversation, wherever they sit in an answer. */
const WORDS = new Set(['text', 'draft', 'mainDraft', 'lead', 'attention', 'attentionDetail', 'say', 'summary', 'body', 'moreText', 'output', 'now', 'quote', 'preview', 'lastText', 'detail', 'asksYou', 'line', 'caption'])
/** The answers that carry conversations (GET only). */
const ROUTES = /^\/api\/(?:snapshot|sessions\/|foryou|threads|talks|main|conversations|boss|ledger|asks|weevbook\/threads)/

/** The secrets masked lately, by id: the copy control's source. Kept in memory only, the newest few thousand. */
export class SecretVault {
  private salt = crypto.randomBytes(16)
  private map = new Map<string, string>()
  private max: number
  constructor(max = 5000) {
    this.max = max
  }

  /** The id of a secret (the same for the same value as long as this process runs), remembered for its copy. */
  put(value: string): string {
    const id = crypto.createHmac('sha256', this.salt).update(value).digest('hex').slice(0, 16)
    this.map.delete(id)
    this.map.set(id, value)
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value!)
    return id
  }

  get(id: string): string | undefined {
    return this.map.get(id)
  }

  /** A text with its secrets as markers. */
  mask(text: string): string {
    return replaceSecrets(text, (v) => `[[secret:${this.put(v)}]]`)
  }

  /** An answer with the secrets of its conversation words as markers (a new object: the original stays whole). */
  redact<T>(body: T): T {
    // in: the key of the array an object sits in (« messages »), for whether its text keeps a copy control.
    const walk = (v: unknown, depth: number, inside = ''): unknown => {
      if (depth > 12 || v === null || typeof v !== 'object') return v
      if (Array.isArray(v)) {
        let out: unknown[] | undefined
        v.forEach((x, i) => {
          const y = walk(x, depth + 1, inside)
          if (y !== x) (out ??= v.slice())[i] = y
        })
        return out ?? v
      }
      let out: Record<string, unknown> | undefined
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        const y = typeof x === 'string'
          ? WORDS.has(k) ? (MARKED.has(k) || (k === 'text' && MARKED_IN.has(inside)) ? this.mask(x) : replaceSecrets(x, () => MASK)) : x
          : walk(x, depth + 1, Array.isArray(x) ? k : '')
        if (y !== x) (out ??= { ...(v as Record<string, unknown>) })[k] = y
      }
      return out ?? v
    }
    return walk(body, 0) as T
  }
}

/** Does this answer go through the vault: a GET of a conversation, asked by a browser (it carries the app's cookie). */
export function redactsFor(method: string | undefined, url: string | undefined, browser: boolean): boolean {
  if (method !== 'GET' || !browser) return false
  return ROUTES.test((url ?? '').split('?')[0])
}
