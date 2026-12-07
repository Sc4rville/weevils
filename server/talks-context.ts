// What the talk agent knows when it answers (docs/talks.md « In context »): a compact digest, built from live state and
// cached a few minutes per talk, never a full transcript. The project's documentation (status, open threads, the latest
// decisions), what weevboss's memory and thread say on the topic, the requests on it, and the sessions working on that
// project. Each part has its own small budget: the whole fits in about a thousand tokens.
import fs from 'node:fs'
import path from 'node:path'
import { terms } from './boss-ledger.ts'

export interface ContextSession { id: string; name: string; state: string; lastAt: number; last?: string; /** When its current work began (working only). */ since?: number }
export interface ContextInput {
  /** The talk's headline and dek: what the search looks for. */
  topic: string
  /** What the person just said: searched first (« what are the onboarding requests? » brings those requests). */
  heard?: string
  now: number
  /** docsDigest() of the project's repo, or ''. */
  docs: string
  /** The ledger's search (boss-ledger.ts search): weevboss's memory, the requests and its thread on these words. */
  search?: (q: string) => {
    knowledge: { kind: string; text: string }[]
    asks: { id: string; status: string; text: string; progressAt?: number; /** Who asked ('user': the person). */ from?: string; at?: number; /** Their own words. */ quote?: string; /** The goal it serves. */ goal?: string }[]
    log: { role: string; text: string; at: number }[]
  }
  /** The last lines of weevboss's thread (newest last). */
  recent?: { role: string; text: string; at: number }[]
  /** The active goals and how many requests each has open: the only counts the agent may give. */
  goals?: { id: string; title: string; open: number; total: number; why?: string }[]
  /** The sessions of the talk's project (or every recent one when it has none). */
  sessions?: ContextSession[]
}
export interface TalkContext {
  text: string
  /** The sessions the agent may send the person to (their ids are in the text). */
  sessions: { id: string; name: string }[]
  /** Something on this project moves right now: a session working (or active in the last half hour), a request on the
   *  topic sent to a session or moved in the last hours. Only then can a talk's subject already be in hand. */
  live: boolean
}

/** A session counts as at work on something when it works now or moved this recently. */
export const LIVE_SESSION_MS = 30 * 60_000
/** A request on the topic counts as moving when it moved this recently (and is neither done nor dropped). */
export const LIVE_ASK_MS = 6 * 3_600_000

const stem = (w: string) => (w.length > 4 ? w.replace(/(?:ing|ed|es|s|e)$/, '') : w)
const clip = (s: string, n: number) => {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}
const span = (ms: number) => (ms < 3_600_000 ? `${Math.max(1, Math.round(ms / 60_000))} min` : ms < 86_400_000 ? `${Math.round(ms / 3_600_000)} h` : `${Math.round(ms / 86_400_000)} d`) // i18n-ignore: model context
const day = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const whose = (a: { from?: string; at?: number }) => {
  const who = a.from === undefined ? '' : a.from === 'user' ? 'the person’s own request' : `asked by ${a.from}` // i18n-ignore: model context
  const when = a.at ? `${who ? ', ' : ''}${day(a.at)}` : ''
  return who || when ? ` ${who}${when}:` : ''
}
const moving = (a: { status: string }) => a.status === 'open' || a.status === 'dispatched'
const dedupe = <T,>(xs: T[], key: (x: T) => string) => { const seen = new Set<string>(); return xs.filter((x) => (seen.has(key(x)) ? false : (seen.add(key(x)), true))) }
const ago = (ms: number) => `${span(ms)} ago` // i18n-ignore: model context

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
  if (i.docs) out.push('## The project’s docs (written by hand, may be days old: where a number differs from the live lists below, the lists are right)', i.docs) // i18n-ignore: model context
  const topical = i.search?.(i.topic)
  const asked = i.heard ? i.search?.(i.heard) : undefined
  const hits = topical && asked
    ? { knowledge: dedupe([...asked.knowledge.slice(0, 3), ...topical.knowledge], (k) => k.text), asks: dedupe([...asked.asks.filter(moving).slice(0, 5), ...topical.asks], (a) => a.id), log: dedupe([...asked.log.slice(0, 2), ...topical.log], (l) => `${l.at}${l.text}`) }
    : topical
  let live = false
  if (hits) {
    live = hits.asks.slice(0, 5).some((a) => a.status === 'dispatched' || (a.status === 'open' && !!a.progressAt && i.now - a.progressAt < LIVE_ASK_MS))
    const known = hits.knowledge.slice(0, 5).map((k) => `- (${k.kind}) ${clip(k.text, 200)}`)
    if (known.length) out.push('## What weevboss knows on this (decisions, facts, rules)', ...known) // i18n-ignore: model context
    // Each request says whose words it was and when: the agent names its source (« your request of 5 Dec »), never
    // « our list » or « the first one ».
    // Requests still open or at work come first: they are what a talk is about; done ones only fill the rest.
    const asks = [...hits.asks.filter(moving), ...hits.asks.filter((a) => !moving(a))].slice(0, 6).map((a) => `- ${a.id} [${a.status}${a.progressAt ? `, moved ${ago(i.now - a.progressAt)}` : ''}${a.goal ? `, goal ${a.goal}` : ''}]${whose(a)} ${clip(a.text, 160)}${a.quote && a.quote !== a.text ? ` — their words: “${clip(a.quote, 140)}”` : ''}`)
    if (asks.length) out.push('## Requests on this topic', ...asks) // i18n-ignore: model context
    const said = hits.log.slice(0, 4).map((l) => `- ${l.role}, ${ago(i.now - l.at)}: ${clip(l.text, 200)}`)
    if (said.length) out.push('## weevboss’s thread on this', ...said) // i18n-ignore: model context
  }
  const goals = (i.goals ?? []).filter((g) => g.open > 0).sort((a, b) => b.open - a.open).slice(0, 8).map((g) => `- ${g.id}: ${clip(g.title, 90)} — ${g.open} open of ${g.total}${g.why ? ` (why: ${clip(g.why, 90)})` : ''}`)
  if (goals.length) out.push('## Live: goals with open requests, most first (the counts to give; every other goal has none open)', ...goals) // i18n-ignore: model context
  const recent = (i.recent ?? []).slice(-4).map((l) => `- ${l.role}, ${ago(i.now - l.at)}: ${clip(l.text, 180)}`)
  if (recent.length) out.push('## weevboss’s thread, latest', ...recent) // i18n-ignore: model context
  // The sessions on the topic first (its words in their title or what they do now), then the most recent: a busy
  // project has a dozen at work, and the one already on the subject must be in the digest.
  const words = new Set(terms(i.topic).map(stem))
  const onTopic = (x: ContextSession) => terms(`${x.name} ${x.last ?? ''}`).map(stem).filter((w) => words.has(w)).length
  const sessions = (i.sessions ?? []).map((x) => ({ x, n: onTopic(x) })).sort((a, b) => (b.n >= 2 ? b.n : 0) - (a.n >= 2 ? a.n : 0) || b.x.lastAt - a.x.lastAt).slice(0, 8).map((e) => e.x)
  if (sessions.length) out.push('## Sessions on this project (id: name — state)', ...sessions.map((s) => `- ${s.id}: ${clip(s.name, 70)} — ${s.state}${s.state === 'working' && s.since ? ` for ${span(i.now - s.since)}` : ''}, ${ago(i.now - s.lastAt)}${s.last ? ` · ${clip(s.last, 120)}` : ''}`)) // i18n-ignore: model context
  live ||= sessions.some((s) => s.state === 'working' || i.now - s.lastAt < LIVE_SESSION_MS)
  const text = out.join('\n')
  return { text: text.length > 5200 ? `${text.slice(0, 5199)}…` : text, sessions: sessions.map((s) => ({ id: s.id, name: s.name })), live }
}
