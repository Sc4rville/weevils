// What the talk agent knows when it answers (docs/talks.md « In context »): a compact digest, built from live state and
// cached a few minutes per talk, never a full transcript. The project's documentation (status, open threads, the latest
// decisions), what weevboss's memory and thread say on the topic, the requests on it, and the sessions working on that
// project. Each part has its own small budget: the whole fits in about a thousand tokens.
import fs from 'node:fs'
import path from 'node:path'

export interface ContextSession { id: string; name: string; state: string; lastAt: number; last?: string }
export interface ContextInput {
  /** The talk's headline and dek: what the search looks for. */
  topic: string
  now: number
  /** docsDigest() of the project's repo, or ''. */
  docs: string
  /** The ledger's search (boss-ledger.ts search): weevboss's memory, the requests and its thread on these words. */
  search?: (q: string) => {
    knowledge: { kind: string; text: string }[]
    asks: { id: string; status: string; text: string; progressAt?: number }[]
    log: { role: string; text: string; at: number }[]
  }
  /** The last lines of weevboss's thread (newest last). */
  recent?: { role: string; text: string; at: number }[]
  /** The sessions of the talk's project (or every recent one when it has none). */
  sessions?: ContextSession[]
}
export interface TalkContext {
  text: string
  /** The sessions the agent may send the person to (their ids are in the text). */
  sessions: { id: string; name: string }[]
}

const clip = (s: string, n: number) => {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}
const ago = (ms: number) => (ms < 3_600_000 ? `${Math.max(1, Math.round(ms / 60_000))} min ago` : ms < 86_400_000 ? `${Math.round(ms / 3_600_000)} h ago` : `${Math.round(ms / 86_400_000)} d ago`) // i18n-ignore: model context

/** The project's documentation, short: status, open threads, the latest decisions, then the purpose (docs/project). */
export function docsDigest(dir: string, max = 1700): string {
  const read = (f: string) => { try { return fs.readFileSync(path.join(dir, 'docs', 'project', f), 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim() } catch { return '' } }
  const head = (t: string, n: number) => (t.length > n ? `${t.slice(0, n)}…` : t)
  const tail = (t: string, n: number) => (t.length > n ? `…${t.slice(-n)}` : t)
  const parts = [
    ['Status', head(read('STATUS.md'), Math.floor(max * 0.38))],
    ['Open threads', head(read('THREADS.md'), Math.floor(max * 0.24))],
    ['Latest decisions', tail(read('DECISIONS.md'), Math.floor(max * 0.24))],
    ['Purpose', head(read('PURPOSE.md'), Math.floor(max * 0.14))],
  ].filter(([, t]) => t) // i18n-ignore: model context
  return parts.map(([h, t]) => `### ${h}\n${t}`).join('\n')
}

/** The digest the agent reads. */
export function talkContext(i: ContextInput): TalkContext {
  const out: string[] = []
  if (i.docs) out.push('## The project’s docs', i.docs) // i18n-ignore: model context
  const hits = i.search?.(i.topic)
  if (hits) {
    const known = hits.knowledge.slice(0, 5).map((k) => `- (${k.kind}) ${clip(k.text, 200)}`)
    if (known.length) out.push('## What weevboss knows on this (decisions, facts, rules)', ...known) // i18n-ignore: model context
    const asks = hits.asks.slice(0, 5).map((a) => `- ${a.id} [${a.status}${a.progressAt ? `, moved ${ago(i.now - a.progressAt)}` : ''}] ${clip(a.text, 160)}`)
    if (asks.length) out.push('## Requests on this topic', ...asks) // i18n-ignore: model context
    const said = hits.log.slice(0, 4).map((l) => `- ${l.role}, ${ago(i.now - l.at)}: ${clip(l.text, 200)}`)
    if (said.length) out.push('## weevboss’s thread on this', ...said) // i18n-ignore: model context
  }
  const recent = (i.recent ?? []).slice(-4).map((l) => `- ${l.role}, ${ago(i.now - l.at)}: ${clip(l.text, 180)}`)
  if (recent.length) out.push('## weevboss’s thread, latest', ...recent) // i18n-ignore: model context
  const sessions = (i.sessions ?? []).sort((a, b) => b.lastAt - a.lastAt).slice(0, 5)
  if (sessions.length) out.push('## Sessions on this project (id: name — state)', ...sessions.map((s) => `- ${s.id}: ${clip(s.name, 70)} — ${s.state}, ${ago(i.now - s.lastAt)}${s.last ? ` · ${clip(s.last, 120)}` : ''}`)) // i18n-ignore: model context
  const text = out.join('\n')
  return { text: text.length > 5200 ? `${text.slice(0, 5199)}…` : text, sessions: sessions.map((s) => ({ id: s.id, name: s.name })) }
}
