// What a weevboss turn used to fetch with a tool call before it could act, now handed to it at the start of the turn:
// the date and time (the stable prompt leaves them out so its prefix stays cached), the machines, and the sessions with
// their state. Measured on 30 turns (2026-11-24): a model round trip costs ~3.5 s, the `weevils sessions | grep` check
// before a send or a `date` call was one of them in half the turns. Plus the fast path: small talk runs at low effort.

import type { Snapshot } from '../shared/api.ts'
import type { ResultLine } from '../shared/results.ts'
import { clockLine, machineTz, userTz, utcOffset, zoneName } from './user-time.ts'
import { workDigest } from './boss-work.ts'

/** What the sessions part needs beyond the snapshot (server/boss-work.ts workDigest): the server's facts per session,
 *  the requests, and the time of weevboss's last turn. */
export type WorkInput = Omit<Parameters<typeof workDigest>[0], 'sessions' | 'now' | 'names' | 'links'>

/** Rows kept: every session not finished, plus the ones finished in the last hours, newest first. */
const RECENT_DONE_MS = 6 * 3600_000
const MAX_ROWS = 24

const ago = (ms: number) => (ms < 90_000 ? 'just now' : ms < 90 * 60_000 ? `${Math.round(ms / 60_000)} min ago` : ms < 36 * 3600_000 ? `${Math.round(ms / 3600_000)} h ago` : `${Math.round(ms / 86400_000)} d ago`) // i18n-ignore: model context, never shown

/**
 * « Tuesday 24 November 2026, 18:05 Paris time (Europe/Paris, UTC+1) »: the person's own clock (server/user-time.ts),
 * never the machine's (a VPS runs in UTC). When the machine's clock differs, the line says so: a time read from a
 * command, a log or git on this machine is on that other clock.
 */
export function nowLine(now: number, tz = userTz()): string {
  const line = clockLine(now, tz)
  const machine = machineTz()
  const off = utcOffset(now, machine)
  if (off === utcOffset(now, tz)) return line
  const other = zoneName(machine) === off ? off : `${zoneName(machine)} (${off})`
  return `${line}. Every time weevils gives you (thread, ledger, trace, sessions) is on this clock, and so is your shell's; this machine's own clock is ${other}: a time read in a log, in git or in a session's words may be on that one, convert it before you quote it` // i18n-ignore: model context, never shown
}

/**
 * The live part of a turn's hidden block. `skip` drops weevboss's own turns, scratch folders and test sessions.
 * Same columns as `weevils sessions`, so the ids work with every weevils command.
 */
export function liveDigest(snap: Pick<Snapshot, 'sessions' | 'projects' | 'machines' | 'pageBand'>, now: number, skip: (s: Snapshot['sessions'][number]) => boolean = () => false, tz?: string, links: Map<string, { url: string; label?: string }> = new Map(), work?: WorkInput): string {
  // Where each session's result lives: its newest post's link, else the page it builds. Named in a reply, the thing
  // links to that address; the session link only when the session itself is the point.
  const where = new Map(links)
  for (const p of snap.pageBand ?? []) if (p.session && !where.has(p.session)) where.set(p.session, { url: p.path, label: p.title })
  const names = new Map(snap.projects.map((p) => [p.id, p.name]))
  const here = snap.machines[0]?.id
  // Presence is the server's own link to each machine, never a guess: online, or since when it does not answer.
  const away = (m: Snapshot['machines'][number]) => m.away?.why === 'joining' ? ' (being plugged in)' : m.away?.since ? ` (offline, last answered ${ago(now - m.away.since)})` : ' (offline, never answered)' // i18n-ignore: model context
  const machines = snap.machines.map((m) => `${m.name || m.id}${m.id === here ? ' (this one)' : m.off ? ' (off)' : m.online === false ? away(m) : ' (online)'}`).join(', ') // i18n-ignore: model context
  const head = [
    `right now (read at the start of this turn, so you need no tool call for it): ${nowLine(now, tz)}`,
    machines ? `machines (live from weevils' own link to each; the only source on whether one is on, never ssh or a host name): ${machines}` : '', // i18n-ignore: model context
  ]
  // What each session was asked, delivered and is blocked on, and what moved since the last turn (server/boss-work.ts).
  if (work) return [...head, workDigest({ ...work, sessions: snap.sessions.filter((s) => !s.archived && !skip(s)), now, names, links: where })].filter(Boolean).join('\n')
  const rows = snap.sessions
    .filter((s) => !s.archived && !skip(s) && (s.status !== 'done' || s.background || now - s.lastActivityAt < RECENT_DONE_MS))
    .sort((a, b) => Number(b.status === 'interrupted') - Number(a.status === 'interrupted') || b.lastActivityAt - a.lastActivityAt)
  const lines = rows.slice(0, MAX_ROWS).map((s) => {
    const bits = [`${s.id.slice(0, 8)} ${names.get(s.projectId) ?? s.projectId} · ${s.tool} @${s.machineId} · ${s.status}`, s.title]
    if (s.now) bits.push(s.now)
    if (s.background) bits.push(`${s.background} in background`) // i18n-ignore: model context
    if (s.interrupted) bits.push(`cut (${s.interrupted.reason})`) // i18n-ignore: model context
    const at = where.get(s.id)
    if (at) bits.push(`its result lives at [${(at.label || at.url).replace(/[[\]]/g, '')}](${at.url})`) // i18n-ignore: model context
    bits.push(ago(now - s.lastActivityAt))
    return `- ${bits.join(' · ')}`
  })
  const more = rows.length > MAX_ROWS ? `\n(${rows.length - MAX_ROWS} more: weevils sessions all)` : ''
  return [
    ...head,
    lines.length ? `sessions (state, newest first; done = idle, its pane may be closed):\n${lines.join('\n')}${more}` : 'sessions: none running', // i18n-ignore: model context
  ].filter(Boolean).join('\n')
}

/** Greetings, thanks, laughs, praise and goodbyes (English and French, the way people type them on a phone): words that
 *  ask nothing of the work. */
const CHAT_WORDS = new Set([
  'yo', 'hi', 'hey', 'heya', 'hello', 'hola', 'salut', 'slt', 'coucou', 'cc', 'bonjour', 'bjr', 'bonsoir', 'bsr', 're', 'wesh', // i18n-ignore
  'merci', 'mercii', 'cimer', 'thanks', 'thank', 'you', 'thx', 'ty', 'beaucoup', 'much', 'lot', 'a', 'so', 'very', // i18n-ignore
  'cool', 'top', 'nice', 'great', 'super', 'génial', 'genial', 'bien', 'good', 'bravo', 'magnifique', 'excellent', 'stylé', 'style', 'nickel', // i18n-ignore
  'wow', 'waouh', 'trop', 'love', 'it', 'gg', 'lol', 'haha', 'hahaha', 'ahah', 'ahahah', 'hihi', 'mdr', 'mdrr', 'ptdr', 'xd', // i18n-ignore
  'bonne', 'nuit', 'journée', 'journee', 'soirée', 'soiree', 'night', 'morning', 'evening', 'see', 'later', 'à', 'plus', 'tard', 'ciao', 'bye', // i18n-ignore
  'ça', 'ca', 'va', 'comment', 'tu', 'vas', 'how', 'are', 'u', 'doing', // i18n-ignore
])
/** Yes, no and go-aheads: no task of their own, but they answer what was just proposed, so the turn reads the thread. */
const ACK_WORDS = new Set([
  'ok', 'okay', 'okk', 'oki', 'okok', 'dac', 'daccord', 'accord', 'oui', 'ouais', 'ouaip', 'yes', 'yep', 'yup', 'yeah', 'sure', 'non', 'no', 'nope', 'nan', // i18n-ignore
  'go', 'vas', 'y', 'vasy', 'allez', 'cest', 'bon', 'marche', 'parfait', 'perfect', 'fine', 'tkt', 'np', // i18n-ignore
])

/**
 * How much a message from the person needs, decided by rule, never by a model (the same words, the same turn):
 * - `chat`: a greeting, thanks, a laugh, praise, a goodbye, « ça va ? », asking the date or time. Low effort and a slim
 *   context (the live part and the last exchanges; no ledger, no older thread): the first words come in about 2 s.
 * - `ack`: yes, no, a go-ahead, an emoji alone. Low effort, the whole context (it answers what was just proposed).
 * - `full`: everything else, at the chosen effort with everything.
 * At most 5 words and 40 characters, nothing that looks like a link, path, id or number.
 */
export function turnWeight(text: string): 'chat' | 'ack' | 'full' {
  const t = text.trim().toLowerCase()
  if (!t || t.length > 40 || t.startsWith('/')) return 'full'
  if (/https?:|www\.|[/\\@#`]|\d/.test(t)) return 'full'
  if (/^(on est quel jour|quel jour (on est|sommes-nous|est-on)|quelle (heure|date)( est-il| il est)?|what (day|time|date) is it( today)?|what'?s the (date|time)( today)?)\s*\??$/.test(t.replace(/[?!.]+$/, '').trim())) return 'chat'
  const words = t.replace(/[’']/g, '').split(/[^\p{L}+]+/u).filter(Boolean)
  // An emoji or punctuation alone (👍, ❤️, ?!): an answer to what was just said.
  if (!words.length) return /[\p{Extended_Pictographic}]/u.test(t) ? 'ack' : 'full'
  if (words.length > 5) return 'full'
  if (words.every((w) => CHAT_WORDS.has(w))) return 'chat'
  if (words.every((w) => CHAT_WORDS.has(w) || ACK_WORDS.has(w))) return 'ack'
  return 'full'
}

/** Small talk and one-word answers need no deliberation: the turn runs at low effort (turnWeight). */
export const isSmallTalk = (text: string): boolean => turnWeight(text) !== 'full'

/** The last exchanges of the word-for-word part, about `maxChars` (a whole message at least): a light turn's thread. */
export function recentTail(recent: string, maxChars = 6000): string {
  if (recent.length <= maxChars) return recent
  const cut = recent.slice(-maxChars)
  const i = cut.search(/\n\[\w{4,12}\] /)
  if (i >= 0) return cut.slice(i + 1)
  // One message longer than the whole budget: its start, from its own line.
  const j = recent.lastIndexOf('\n[')
  return (j >= 0 ? recent.slice(j + 1) : recent).slice(0, maxChars)
}

/** Results listed at most in a turn's block: the rest is one `weevils results` away. */
const MAX_RESULTS = 12
const STATE_WORD: Record<ResultLine['state'], string> = { waiting: 'waits on them', blocked: 'important unresolved impact, no retry prompt', partial: 'partly delivered, keep the limits', done: 'done', unfinished: 'not finished' } // i18n-ignore: model context, never shown

/**
 * The results of work the person has not seen yet (shared/results.ts: not looked at in For you, its session not opened,
 * its page not opened, on any device), newest first, one line each with its For you id: what weevboss brings back
 * (a ```results block of those ids), and nothing else it already saw. Empty when everything was seen.
 */
export function resultsDigest(list: readonly ResultLine[], now: number): string {
  if (!list.length) return ''
  // A title cut from its own text (a post with no title of its own) is said once: the text alone.
  const fold = (t: string) => t.replace(/…$/, '').trim().slice(0, 40).toLowerCase()
  const said = (r: ResultLine) => (r.text && r.text.toLowerCase().startsWith(fold(r.title)) ? r.text.slice(0, 120) : `${r.title}${r.text ? ` — ${r.text.slice(0, 100)}` : ''}`)
  const rows = list.slice(0, MAX_RESULTS).map((r) => `- ${r.id} · ${STATE_WORD[r.state]} · ${ago(now - r.at)}${r.project ? ` · ${r.project}` : ''} · ${said(r)}`)
  const more = list.length > MAX_RESULTS ? `\n(${list.length - MAX_RESULTS} more: weevils results)` : ''
  // i18n-ignore-next-line
  return `Results the person has NOT seen yet (${list.length}; everything else that came back they saw, never bring it again). To bring them back, reply with a \`\`\`results block listing these ids, one per line, select only a few useful outcomes. Lead with what changed and how, preserve availability and limits, and ask only for a necessary decision:\n${rows.join('\n')}${more}`
}
