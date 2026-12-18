// The sessions part of weevboss's turn block: what each session was asked, what it delivered, what it is blocked on,
// and what moved since weevboss's last turn, in a fixed budget. Every word comes from what the server observed
// (server/session-work.ts for git, the request ledger, For you's results), never from a model.
//
// Why (17 Dec 2026, r1424): weevboss listed every session with its title and age, and to know whether a session's work
// was landed, live, or stuck on a failed push, or what came back overnight, it ran `weevils read` session after
// session. Now: one line per session that moved since its last turn, is still at work or is stuck, with those facts;
// the quiet ones as a count; a « since your last turn » line; the stuck states named on their own. The whole list,
// over any window, is one call away: `weevils work [hours]`.

import type { Session } from '../shared/api.ts'
import type { Ask } from '../shared/ledger.ts'
import { newestWork, type WorkRecord } from './session-work.ts'
import { clock } from './user-time.ts'

// Everything below is model context, never shown: English, plain.

/** What the server knows about one session beyond its row. */
export interface WorkFacts {
  /** Requests sent to it, still open (ids). */
  asks?: string[]
  /** Its git work (server/session-work.ts). */
  work?: WorkRecord
  /** Its result card in For you: never seen by the person, or seen. */
  result?: 'unseen' | 'seen'
}

const MIN = 60_000
/** A session that stopped with work not pushed, or a push that failed, is stuck after this. */
const STUCK_UNPUSHED = 20 * MIN
/** Work on the branch that ships but not live in this install, after this. */
const STUCK_NOT_LIVE = 15 * MIN
/** A session sent a request, stopped, and nothing came back to the person, after this. */ // i18n-ignore: model context
const STUCK_NOTHING_BACK = 30 * MIN
/** …and stopped less than this ago (older ones are the ledger's stale requests). */
const NOTHING_BACK_WINDOW = 86400_000
/** A request from a connector or an agent, never sent anywhere, after this. */
const STUCK_UNSENT = 20 * MIN
/** Stuck states older than this are history (the ledger keeps them). */
const STUCK_WINDOW = 3 * 86400_000
/** Rows in a turn's block; the rest is counted. */
export const MAX_WORK_ROWS = 12

export const ago = (ms: number) => (ms < 90_000 ? 'just now' : ms < 90 * MIN ? `${Math.round(ms / MIN)} min ago` : ms < 36 * 3600_000 ? `${Math.round(ms / 3600_000)} h ago` : `${Math.round(ms / 86400_000)} d ago`)
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s)
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const still = (s: Pick<Session, 'status' | 'background'>) => s.status === 'working' || !!s.background

/** What a session delivered, in a few words, and the stuck state it is in (none: not stuck). */
export function delivered(r: WorkRecord | undefined, s: Pick<Session, 'status' | 'background' | 'lastActivityAt'>, now: number): { text?: string; stuck?: string; since?: number; why?: string } {
  if (!r || (!r.commits.length && !r.push)) return {}
  // One commit printed twice (a log after the commit) counts once; a commit that printed no id counts as one.
  const n = new Set(r.commits.flatMap((c) => c.ids)).size + r.commits.filter((c) => !c.ids.length).length
  const what = n ? plural(n, 'commit') : 'a push' // i18n-ignore: model context
  const last = r.commits.at(-1)
  // The last push with a known outcome; it covers the commits when it came after the last one.
  const push = r.push
  const covers = !!push && (!last || push.at >= last.at)
  const l = r.land?.id === newestWork(r) ? r.land : undefined
  const at = Math.max(last?.at ?? 0, push?.at ?? 0)
  const stopped = !still(s) && s.status !== 'needs_user'
  // On this machine's own branch only: no remote has it (the main checkout's branch ships here, nowhere else yet).
  if (l?.known && l.on && l.pushed === false) {
    const text = `${what} on ${l.on} here, pushed nowhere`
    return { text, ...(stopped && now - s.lastActivityAt > STUCK_UNPUSHED ? { stuck: `${l.id} on ${l.on} on this machine only, pushed nowhere; the session stopped ${ago(now - s.lastActivityAt)}`, since: at } : {}) }
  }
  if (l?.known && l.on) {
    if (!l.missing?.length) return { text: `${what} on ${l.on}${l.install ? ', live' : ''}` } // i18n-ignore: model context
    const left = l.notHere ? `not merged into this install yet` : l.missing.map((p) => (p === 'server' ? 'server not restarted on it' : 'app not rebuilt')).join(', ')
    const text = `${what} on ${l.on}, NOT live: ${left}`
    return { text, ...(now - at > STUCK_NOT_LIVE ? { stuck: `${l.id} on ${l.on} for ${ago(now - at).replace(' ago', '')}, not live: ${left}`, since: at } : {}) }
  }
  // Its last push failed and nothing went since (a commit after it is still not pushed): the work is not there.
  if (push?.ok === false) {
    const why = clip(push.error ?? 'error', 48)
    // Stuck: the reason is in the STUCK list, the row says it in three words.
    return stopped ? { text: `${what} NOT pushed (push failed)`, stuck: `${what} not pushed, push failed ${ago(now - push.at)}: ${why}`, since: push.at, why } : { text: `${what}, push failed: ${why}` } // i18n-ignore: model context
  }
  // Pushed to a side branch git here knows: it waits for a merge. Pushed to next or main, the id checked was most likely
  // rewritten on the way (a rebase before the push): nothing more is said.
  const side = l?.known && !l.on && !!push?.target && !/^(next|main|master)$/.test(push.target)
  if (push?.ok && covers) return { text: `${what}, pushed${push.target ? ` to ${push.target}` : ''}${side ? ', waits for a merge' : ''}` } // i18n-ignore: model context
  if (n) {
    // Seen by git on this machine as held by no remote: stuck once the session stopped. Otherwise (another machine, a
    // repository with no remote) it is said, never flagged.
    const nowhere = l?.pushed === false
    const text = `${what}, ${nowhere ? 'pushed nowhere' : push?.ok ? 'not pushed since its last push' : 'no push seen'}`
    return { text, ...(nowhere && last && stopped && now - s.lastActivityAt > STUCK_UNPUSHED ? { stuck: `${what} made ${ago(now - last.at)}, pushed nowhere; the session stopped`, since: last.at } : {}) }
  }
  return { text: what }
}

/** One session, one line: id, project, machine, state, title, what it does now, requests, delivery, blocks, result. */
export function workLine(s: Session, f: WorkFacts | undefined, now: number, o: { project?: string; at?: { url: string; label?: string } } = {}): string {
  const d = delivered(f?.work, s, now)
  const bits = [`${s.id.slice(0, 8)} ${o.project ?? s.projectId}${s.tool === 'claude' ? '' : ` ${s.tool}`} @${s.machineId} · ${s.status}${still(s) || s.status === 'needs_user' ? '' : ` ${ago(now - s.lastActivityAt)}`}`, clip(s.title, 60)]
  if (s.now && still(s)) bits.push(clip(s.now, 60))
  if (s.background) bits.push(`${s.background} in background`)
  if (f?.asks?.length) bits.push(f.asks.slice(0, 2).join(' ') + (f.asks.length > 2 ? ` +${f.asks.length - 2}` : ''))
  if (d.text) bits.push(d.text)
  if (s.status === 'needs_user' && s.attention) bits.push(`waits on the person: ${clip(s.attention, 70)}`)
  if (s.openQuestions?.length) bits.push(`asked the person: ${clip(s.openQuestions[0].text, 70)}${s.openQuestions.length > 1 ? ` (+${s.openQuestions.length - 1})` : ''}`)
  if (s.interrupted) bits.push(`cut (${s.interrupted.reason})`)
  if (f?.result === 'unseen') bits.push('result not seen yet')
  if (o.at) bits.push(!o.at.label || o.at.label === o.at.url ? `→ ${o.at.url}` : `→ [${o.at.label.replace(/[[\]]/g, '')}](${o.at.url})`)
  if (still(s)) bits.push(ago(now - s.lastActivityAt))
  return `- ${bits.join(' · ')}`
}

/** The stuck states, each one line with its session or request: what nobody else will notice. */
export function stuckLines(rows: readonly Session[], facts: ReadonlyMap<string, WorkFacts>, asks: readonly Ask[], now: number, o: { pending?: readonly { at: number; text: string; from: string }[] } = {}): string[] {
  const out: { at: number; line: string }[] = []
  // Several sessions whose pushes fail the same way on the same machine (one that cannot reach GitHub): one line.
  const failing = new Map<string, { at: number; ids: string[]; machine: string; why: string }>()
  for (const s of rows) {
    const f = facts.get(s.id)
    const d = delivered(f?.work, s, now)
    if (d.stuck && d.why && now - (d.since ?? now) < STUCK_WINDOW) {
      const k = `${s.machineId} ${d.why}`
      const g = failing.get(k) ?? { at: d.since ?? now, ids: [], machine: s.machineId, why: d.why }
      g.ids.push(s.id.slice(0, 8))
      g.at = Math.min(g.at, d.since ?? now)
      failing.set(k, g)
      if (g.ids.length === 1) out.push({ at: g.at, line: `${s.id.slice(0, 8)} "${clip(s.title, 40)}": ${d.stuck}` })
      continue
    }
    if (d.stuck && now - (d.since ?? now) < STUCK_WINDOW) out.push({ at: d.since ?? now, line: `${s.id.slice(0, 8)} "${clip(s.title, 40)}": ${d.stuck}` })
    // Sent a request, stopped, and nothing came back: no result card at all.
    if (!still(s) && s.status !== 'needs_user' && f?.asks?.length && !f.result && now - s.lastActivityAt > STUCK_NOTHING_BACK && now - s.lastActivityAt < NOTHING_BACK_WINDOW)
      out.push({ at: s.lastActivityAt, line: `${s.id.slice(0, 8)} "${clip(s.title, 40)}": stopped ${ago(now - s.lastActivityAt)} on ${f.asks.join(' ')}, nothing came back (no result card)` }) // i18n-ignore: model context
  }
  for (const a of asks) {
    if (a.status !== 'open' || a.dispatches.length || a.from === 'user' || a.handling === 'answered' || a.handling === 'queued') continue
    if (now - a.at > STUCK_UNSENT && now - a.at < STUCK_WINDOW) out.push({ at: a.at, line: `${a.id} from ${a.from}, ${ago(now - a.at)}, never sent to a session: ${clip(a.text, 80)}` })
  }
  for (const g of failing.values()) {
    if (g.ids.length < 2) continue
    const first = out.findIndex((x) => x.line.startsWith(`${g.ids[0]} `))
    out[first] = { at: g.at, line: `${g.ids.join(', ')} @${g.machine}: ${g.ids.length} sessions' commits not pushed, every push failed since ${ago(now - g.at)}: ${g.why}` }
  }
  for (const m of o.pending ?? []) {
    if (now - m.at > 30 * MIN && now - m.at < STUCK_WINDOW) out.push({ at: m.at, line: `a message from ${m.from} (${clock(m.at)}) not read into requests yet: "${clip(m.text.replace(/\s+/g, ' '), 70)}"` })
  }
  return out.sort((a, b) => a.at - b.at).map((x) => `- ${x.line}`)
}

/** What moved since the last turn, in one line: sessions that stopped, work that landed or went live, requests. */
export function deltaLine(rows: readonly Session[], facts: ReadonlyMap<string, WorkFacts>, asks: readonly Ask[], since: number, now: number): string {
  const moved = rows.filter((s) => s.lastActivityAt > since)
  const stopped = moved.filter((s) => !still(s) && s.status !== 'interrupted').length
  const started = rows.filter((s) => s.openedAt > since).length
  let live = 0
  let notLive = 0
  let unpushed = 0
  for (const s of rows) {
    const r = facts.get(s.id)?.work
    const t = Math.max(r?.commits.at(-1)?.at ?? 0, r?.push?.at ?? 0)
    if (!r || t <= since) continue
    const d = delivered(r, s, now).text ?? ''
    if (/, live$/.test(d)) live++
    else if (/NOT live/.test(d)) notLive++
    else if (/NOT pushed|pushed nowhere|no push seen/.test(d)) unpushed++
  }
  const parts = [
    started ? `${started} started` : '',
    stopped ? `${stopped} stopped` : '',
    live ? `${live} delivered live` : '',
    notLive ? `${notLive} landed but not live` : '',
    unpushed ? `${unpushed} with work not pushed` : '',
  ].filter(Boolean)
  const closed = asks.filter((a) => (a.closedAt ?? 0) > since).map((a) => `${a.id} ${a.status}`)
  const opened = asks.filter((a) => a.at > since).map((a) => a.id)
  const sent = asks.flatMap((a) => a.dispatches.filter((d) => d.at > since).map((d) => `${a.id}→${d.session.slice(0, 8)}`))
  const reported = asks.flatMap((a) => a.dispatches.filter((d) => (d.reportAt ?? 0) > since && (d.outcome === 'question' || d.outcome === 'failed')).map((d) => `${a.id} ${d.outcome}`))
  const reqs = [...closed, ...sent, ...reported]
  const list = (xs: string[], n: number) => xs.slice(0, n).join(', ') + (xs.length > n ? ` +${xs.length - n}` : '')
  const req = [opened.length ? `${opened.length} new` : '', reqs.length ? list(reqs, 5) : ''].filter(Boolean).join('; ')
  const head = `since your last turn (${clock(since)}, ${ago(now - since)})`
  if (!parts.length && !req) return `${head}: nothing moved`
  return `${head}: sessions ${parts.join(', ') || 'quiet'}${req ? ` · requests: ${req}` : ''}`
}

/**
 * The sessions part of a turn's block. `since`: weevboss's last turn. Rows: every session at work, waiting on the person,
 * cut or stuck, and those that moved since the last turn (at least the last two hours), most pressing first, at most
 * `max`; the quiet ones counted.
 */
export function workDigest(o: {
  sessions: readonly Session[]
  facts: ReadonlyMap<string, WorkFacts>
  asks: readonly Ask[]
  pending?: readonly { at: number; text: string; from: string }[]
  since: number
  now: number
  names: ReadonlyMap<string, string>
  links?: ReadonlyMap<string, { url: string; label?: string }>
  max?: number
}): string {
  const { now, facts } = o
  const window = Math.min(o.since, now - 2 * 3600_000)
  const stuck = new Set(o.sessions.filter((s) => delivered(facts.get(s.id)?.work, s, now).stuck).map((s) => s.id))
  const rank = (s: Session) => (stuck.has(s.id) ? 0 : s.status === 'needs_user' || s.status === 'interrupted' ? 1 : still(s) ? 2 : 3)
  const rows = o.sessions
    .filter((s) => rank(s) < 3 || s.lastActivityAt > window)
    .sort((a, b) => rank(a) - rank(b) || b.lastActivityAt - a.lastActivityAt)
  const max = o.max ?? MAX_WORK_ROWS
  const shown = rows.slice(0, max)
  const quiet = o.sessions.length - rows.length
  const more = [rows.length > max ? `${rows.length - max} more moved since ${clock(window)}` : '', quiet ? `${quiet} quiet` : ''].filter(Boolean).join(', ')
  const lines = shown.map((s) => workLine(s, facts.get(s.id), now, { project: o.names.get(s.projectId), at: o.links?.get(s.id) }))
  const stuckList = stuckLines(o.sessions, facts, o.asks, now, { pending: o.pending })
  return [
    deltaLine(o.sessions, facts, o.asks, o.since, now),
    stuckList.length ? `STUCK (internal follow-up, only surface a necessary decision or serious impact):\n${stuckList.slice(0, 6).join('\n')}${stuckList.length > 6 ? `\n- …${stuckList.length - 6} more: weevils work` : ''}` : '',
    lines.length
      ? `sessions (at work, stuck or moved since ${clock(window)}; requests · delivered · blocked):\n${lines.join('\n')}${more ? `\n(${more}: weevils work [hours])` : ''}`
      : `sessions: none moved since ${clock(window)}${quiet ? ` (${quiet} quiet: weevils work [hours])` : ''}`,
  ].filter(Boolean).join('\n')
}

/** `weevils work [hours]`: every session that moved in the window, one line each, then the stuck states. */
export function workReport(o: Parameters<typeof workDigest>[0] & { results?: ReadonlyMap<string, string> }): string {
  const rows = o.sessions.filter((s) => s.lastActivityAt > o.since || still(s) || s.status === 'needs_user').sort((a, b) => b.lastActivityAt - a.lastActivityAt)
  const lines = rows.map((s) => {
    const line = workLine(s, o.facts.get(s.id), o.now, { project: o.names.get(s.projectId), at: o.links?.get(s.id) })
    const said = o.results?.get(s.id)
    return said ? `${line}\n    said: ${clip(said, 160)}` : line
  })
  const stuck = stuckLines(o.sessions, o.facts, o.asks, o.now, { pending: o.pending })
  return [
    deltaLine(o.sessions, o.facts, o.asks, o.since, o.now).replace(/^since your last turn/, 'since'),
    stuck.length ? `STUCK:\n${stuck.join('\n')}` : '',
    lines.length ? `sessions that moved (${rows.length}):\n${lines.join('\n')}` : 'no session moved',
  ].filter(Boolean).join('\n')
}
