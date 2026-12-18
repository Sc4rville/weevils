// The chat behind « The full chat » (/t/<thread id>) under a connected agent's message, read for weevboss before its turn
// (18 Dec: a ChatGPT message of one dictated line took weevboss 35 s of ls, grep and python in the weevbook to find that
// chat, then 90 s more before any answer). Its title and its last messages, word for word up to a fixed budget, ride in
// the turn's ⟦weevils⟧ block; the file stays one Read away for the rest. Read from thread.md
// (server/weevbook/journal.ts renderThread), never from a model.

import fsp from 'node:fs/promises'
import path from 'node:path'
import { threadFolder } from './connector/thread-page.ts'

const LINK = /\/t\/([0-9A-HJKMNP-TV-Z]{26})\b/g
const HIDDEN = /\s*⟦weevils\b[^⟧]*(?:⟧|$)/g

/** The thread ids a message links to as « The full chat », in order, each once. */
export function chatLinks(text: string): string[] {
  return [...new Set([...text.matchAll(LINK)].map((m) => m[1]))]
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

/** thread.md as its title and its messages (who, when, words); the tool steps between them left out. */
export function chatMessages(md: string): { title: string; messages: { who: string; at: string; text: string }[] } {
  const blocks = md.replace(HIDDEN, '').replace(/\r\n?/g, '\n').split(/\n{2,}/)
  let title = ''
  const messages: { who: string; at: string; text: string }[] = []
  let cur: { who: string; at: string; text: string } | undefined
  let fresh = false
  for (const b of blocks) {
    const t = b.trim()
    if (!t) continue
    const h = /^#\s+(.+)$/.exec(t)
    if (h && !title && !cur) { title = h[1].trim(); continue }
    if (!cur && (/^Project: .+ · Started .+ · Thread \S+$/.test(t) || t === '---')) continue // i18n-ignore: thread.md's own words
    const who = /^\*\*(.+?)\*\* · (.+)$/.exec(t)
    if (who) {
      cur = { who: who[1], at: who[2], text: '' }
      messages.push(cur)
      fresh = true
      continue
    }
    if (!cur) continue
    // A block of « - step » lines after a message's words: the agent's tool steps, not its words.
    if (!fresh && t.split('\n').every((l) => l.startsWith('- '))) continue
    cur.text = cur.text ? `${cur.text}\n${t}` : t
    fresh = false
  }
  return { title, messages: messages.filter((m) => m.text) }
}

/**
 * The digest of each chat the message links to (at most two): the title, how many messages, the last ones word for
 * word (oldest first, each at most `each` characters, all of them within `budget`), and the file to Read for the rest.
 * '' when the message links to none, or to none this weevbook holds.
 */
export async function chatDigest(weevbookDir: string, text: string, o: { budget?: number; each?: number } = {}): Promise<string> {
  const budget = o.budget ?? 3200
  const each = o.each ?? 1500
  const out: string[] = []
  for (const id of chatLinks(text).slice(0, 2)) {
    const dir = await threadFolder(weevbookDir, id).catch(() => null)
    if (!dir) continue
    const file = path.join(dir, 'thread.md')
    const md = await fsp.readFile(file, 'utf8').catch(() => null)
    if (md === null) continue
    const { title, messages } = chatMessages(md)
    const kept: string[] = []
    let used = 0
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]
      const line = `${m.who}: ${clip(m.text.replace(/\s*\n\s*/g, ' / '), each)}`
      if (used + line.length > budget && kept.length) break
      kept.unshift(line)
      used += line.length
    }
    const older = messages.length - kept.length
    out.push(`the chat behind /t/${id} ("${clip(title, 80)}", ${messages.length} messages), already read for you: no need to look for it in the weevbook. ${older ? `Its last ${kept.length}, word for word (the ${older} before them: Read ${file}):` : 'Word for word:'} ${kept.join(' | ')}`) // i18n-ignore: weevboss's hidden block
  }
  return out.join(' — ')
}
