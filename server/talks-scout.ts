// Talks' scout (docs/talks.md): what is worth a conversation, read from real state only. Pure functions fed with facts
// (server/talks-facts.ts gathers them on the live server), so every generator and every calm rule is tested on its own.
// Wording is deterministic (server/i18n/talks.ts): the scout never asks a model, never invents a number or a name.

import crypto from 'node:crypto'
import { ACTIVE_MS, KIND_ROLE, TALK_ROLES, TALKS_OPEN_MAX, TALK_GAP_MS, type TalkCard, type TalkKind, type TalkOption, type TalkPicture, type TalkRole } from '../shared/talks.ts'
import { similar, terms } from './boss-ledger.ts'
import { redact } from './memory.ts'
import { tr } from './i18n.ts'
import M from './i18n/talks.ts'

const DAY = 86_400_000
const WEEK = 7 * DAY

export interface ProjectFacts {
  id: string
  name: string
  /** The newest activity of one of its real conversations (tests and probes left out). */
  lastActivityAt: number
  /** What winning looks like: docs/project/PURPOSE.md of its repo, else an active ledger goal. */
  goal?: string
  /** Commits of the last seven days in its repo on this machine (absent: the repo is not here, nothing is guessed). */
  commits7?: number
  /** All commits of its repo (for milestones). */
  commitsTotal?: number
  /** Requests of the ledger closed done in the last seven days whose session worked in this project. */
  done7?: number
  /** Its share of the last seven days' spend, in percent (absent: unknown). */
  spendShare?: number
}

export interface AskFact {
  id: string
  text: string
  quote: string
  at: number
  progressAt: number
  from: string
  status: 'open' | 'dispatched' | 'done' | 'dropped'
}

export interface ShippedFact {
  /** Stable key (the request id, or the landed commit). */
  key: string
  title: string
  at: number
  projectId?: string
}

export interface Facts {
  now: number
  projects: ProjectFacts[]
  /** No goal in the ledger, no purpose written in any repo: a new user (with the talks' own history). */
  noGoals: boolean
  asks: AskFact[]
  /** Verified shipped work: requests done with a landed commit, work landed on main by itself. */
  shipped: ShippedFact[]
  /** All requests closed done. */
  requestsDone: number
  /** Automations and their runs of the last seven days. */
  autos: { id: string; title: string; fails7: number; lastNote?: string }[]
  /** Outside messages (the mail bridge) of the last seven days. */
  mails: { who: string; subject: string; at: number }[]
  /** Engines connected, and when the main one ran out lately (episode starts, the talks' own record). */
  engines?: { main: string; other?: string; outs: number[]; mode?: string }
  /** Machines of yours with their kind, and how often a computer carried heavy work while a server sat idle. */
  machines?: { pc: string; server: string; seen: number[]; /** The server's machine id (WEEVILS_PLACEMENT prefer:<id>). */ serverId?: string }
}

export interface Candidate extends Omit<TalkCard, 'id' | 'at' | 'fadesAt' | 'state' | 'opened' | 'handled'> {
  /** The topic, for « never twice the same topic ». */
  key: string
  /** The team's first lines in the room, one per line of the text (deterministic, end with a question). */
  opening: string
  /** True facts the room's model may use (never shown as such). */
  facts: string[]
  /** The first talks of a new user come together. */
  group?: 'first'
  /** idea: the request it quotes; pattern: the requests it gathers. */
  asks?: string[]
  /** The team should add one model line when the talk is first opened (next move). */
  propose?: boolean
  /** Names an option's outcome needs (agree machines: pc, server). */
  meta?: Record<string, string>
  /** Written by the model from live state before it is shown (a briefing: a position, its facts, a recommendation); a
   *  candidate the model cannot back with facts is never shown. */
  write?: 'briefing'
  /** The action on the table from the start (« Agree? » → yes sends it to weevboss). */
  action?: string
}

export const isoWeek = (at: number) => {
  const d = new Date(at)
  const day = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - day + 3)
  const first = new Date(Date.UTC(d.getUTCFullYear(), 0, 4))
  return `${d.getUTCFullYear()}-w${1 + Math.round(((d.getTime() - first.getTime()) / DAY - 3 + ((first.getUTCDay() + 6) % 7)) / 7)}`
}
const hash = (s: string) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 10)
const clip = (s: string, k: number) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > k ? `${t.slice(0, k - 1).trimEnd()}…` : t }
/** The person's date, as a person says it. */
export const sayDate = (at: number, l: string) => new Intl.DateTimeFormat(l === 'fr' ? 'fr-FR' : 'en-US', { month: l === 'fr' ? 'long' : 'short', day: 'numeric' }).format(new Date(at))
const opt = (id: string, label: string, detail?: string, setting?: TalkOption['setting']): TalkOption => ({ id, label, ...(detail ? { detail } : {}), ...(setting ? { setting } : {}) })

export const active = (p: Pick<ProjectFacts, 'lastActivityAt'>, now: number) => now - p.lastActivityAt <= ACTIVE_MS
export const MILESTONES = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000]
/** The highest round number reached, or null. */
export const milestoneOf = (k: number) => [...MILESTONES].reverse().find((m) => k >= m) ?? null

// ---------------------------------------------------------------- the generators

export function firstTalks(f: Facts, l: string): Candidate[] {
  if (!f.noGoals) return []
  const t = tr(M)
  const top = f.projects.filter((p) => active(p, f.now)).sort((a, b) => b.lastActivityAt - a.lastActivityAt)[0]
  const base = { group: 'first' as const, facts: top ? [`Project: ${top.name}`] : [], ...(top ? { projectId: top.id } : {}) } // i18n-ignore : model facts
  void l
  return [
    { ...base, key: 'first:building', kind: 'first', role: 'product', headline: t.firstBuildingHead, dek: t.firstBuildingDek(top?.name ?? ''), opening: t.firstBuildingOpen },
    { ...base, key: 'first:winning', kind: 'first', role: 'ceo', headline: t.firstWinningHead, dek: t.firstWinningDek, opening: t.firstWinningOpen },
    { ...base, key: 'first:never', kind: 'first', role: 'critic', headline: t.firstNeverHead, dek: t.firstNeverDek, opening: t.firstNeverOpen },
  ]
}

export function briefings(f: Facts): Candidate[] {
  const t = tr(M)
  return f.projects
    .filter((p) => active(p, f.now) && p.goal)
    .map((p): Candidate => {
      // Only a frame: the CEO's position, its facts and its recommendation are written by the model from live state
      // (talks.ts writePosition), never a template filled with raw fields; no position, no card.
      return {
        key: `briefing:${p.id}:${isoWeek(f.now)}`, kind: 'briefing', role: 'ceo', projectId: p.id, write: 'briefing',
        headline: t.briefingHead(p.name), opening: '',
        // i18n-ignore-next-line : model facts
        facts: [`Project: ${p.name}`, `Goal: ${p.goal}`, ...(p.commits7 !== undefined ? [`Commits in the last 7 days: ${p.commits7}`] : []), ...(p.done7 !== undefined ? [`Requests done in the last 7 days: ${p.done7}`] : [])],
      }
    })
}

/** Open requests that say nearly the same thing (a looser test than the ledger's own merge). */
export function similarGroups(asks: AskFact[], at = 0.45, min = 3): AskFact[][] {
  const open = asks.filter((a) => a.status === 'open' || a.status === 'dispatched')
  const groups: AskFact[][] = []
  const used = new Set<string>()
  for (const a of open) {
    if (used.has(a.id)) continue
    const g = open.filter((b) => !used.has(b.id) && (b === a || similar(a.text, b.text, at)))
    if (g.length >= min) {
      g.forEach((b) => used.add(b.id))
      groups.push(g)
    }
  }
  return groups
}

export function patterns(f: Facts): Candidate[] {
  const t = tr(M)
  const out: Candidate[] = []
  for (const g of similarGroups(f.asks)) {
    const sample = clip(g[0].text, 90)
    const ids = g.map((a) => a.id).sort()
    out.push({
      key: `pattern:asks:${hash(ids.join(','))}`, kind: 'pattern', role: 'product', headline: t.patternAsksHead(g.length), dek: t.patternAsksDek(sample),
      picture: { type: 'pile', count: g.length, label: t.patternAsksPile }, asks: ids,
      options: [opt('once', t.optAnswerOnce), opt('system', t.optBuildSystem)],
      opening: t.patternAsksOpen(g.length, sample), facts: g.map((a) => `Request ${a.id}: ${a.text}`), // i18n-ignore : model facts
    })
  }
  for (const a of f.autos.filter((x) => x.fails7 >= 3)) {
    out.push({
      key: `pattern:auto:${a.id}:${isoWeek(f.now)}`, kind: 'pattern', role: 'ops', headline: t.patternAutoHead(clip(a.title, 60), a.fails7), dek: t.patternAutoDek,
      picture: { type: 'pile', count: a.fails7, label: t.patternAutoPile }, options: [opt('fix', t.optFixIt), opt('rest', t.optLetRest)],
      opening: t.patternAutoOpen(clip(a.title, 60), a.fails7, a.lastNote ? clip(redact(a.lastNote), 120) : ''),
      facts: [`Automation: ${a.title}`, `Runs that failed in 7 days: ${a.fails7}`, ...(a.lastNote ? [`Last note: ${redact(a.lastNote)}`] : [])], // i18n-ignore : model facts
    })
  }
  // Outside messages on one subject (the same words, any sender).
  const mails = f.mails.filter((m) => f.now - m.at <= WEEK && m.subject.trim())
  const seen = new Set<number>()
  mails.forEach((m, i) => {
    if (seen.has(i)) return
    const same = mails.map((x, j) => [x, j] as const).filter(([x, j]) => !seen.has(j) && similar(m.subject.replace(/^\s*(?:re|fwd?)\s*:\s*/i, ''), x.subject.replace(/^\s*(?:re|fwd?)\s*:\s*/i, ''), 0.6))
    if (same.length < 4) return
    same.forEach(([, j]) => seen.add(j))
    const subject = clip(m.subject.replace(/^\s*(?:re|fwd?)\s*:\s*/i, ''), 60)
    out.push({
      key: `pattern:mail:${hash(terms(subject).sort().join(' '))}`, kind: 'pattern', role: 'support', headline: t.patternMailHead(same.length, subject), dek: t.patternMailDek,
      picture: { type: 'pile', count: same.length, label: t.patternMailPile }, options: [opt('once', t.optAnswerOnce), opt('system', t.optBuildSystem)],
      opening: t.patternMailOpen(same.length, subject), facts: same.map(([x]) => `Message from ${x.who}: ${x.subject}`), // i18n-ignore : model facts
    })
  })
  return out
}

export function nextMoves(f: Facts): Candidate[] {
  const t = tr(M)
  const projects = new Map(f.projects.map((p) => [p.id, p]))
  return f.shipped
    .filter((s) => f.now - s.at <= 2 * DAY && (!s.projectId || (projects.has(s.projectId) && active(projects.get(s.projectId)!, f.now))))
    .sort((a, b) => b.at - a.at)
    .map((s): Candidate => {
      const title = clip(s.title, 70)
      const p = s.projectId ? projects.get(s.projectId) : undefined
      return {
        key: `next:${s.key}`, kind: 'next', role: 'product', ...(s.projectId ? { projectId: s.projectId } : {}),
        headline: t.nextHead(title), dek: t.nextDek, picture: { type: 'next', from: title }, propose: true,
        opening: t.nextOpen(title), facts: [`Shipped and verified: ${s.title}`, ...(p ? [`Project: ${p.name}`, ...(p.goal ? [`Goal: ${p.goal}`] : [])] : [])], // i18n-ignore : model facts
      }
    })
}

/** The person's own request, open and untouched for two weeks, never handed to anyone: credited and dated. */
export const IDEA_MS = 14 * DAY
export function ideas(f: Facts, l: string): Candidate[] {
  const t = tr(M)
  return f.asks
    .filter((a) => a.status === 'open' && a.from === 'user' && f.now - Math.max(a.at, a.progressAt) >= IDEA_MS && a.quote.trim().length >= 8)
    .sort((a, b) => a.at - b.at)
    .map((a): Candidate => {
      const quote = clip(a.quote, 220)
      const date = sayDate(a.at, l)
      return {
        key: `idea:${a.id}`, kind: 'idea', role: 'you', headline: t.ideaHead(date), quote: { text: quote, at: a.at }, asks: [a.id],
        options: [opt('now', t.optDoNow), opt('drop', t.optLetGo)],
        opening: t.ideaOpen(date, quote), facts: [`The person's own request ${a.id}, on ${date}: ${a.quote}`], // i18n-ignore : model facts
      }
    })
}

export function milestones(f: Facts): Candidate[] {
  const t = tr(M)
  const out: Candidate[] = []
  const r = milestoneOf(f.requestsDone)
  if (r) out.push(milestone(`milestone:requests:${r}`, String(r), t.milestoneRequests))
  for (const p of f.projects.filter((x) => active(x, f.now) && x.commitsTotal)) {
    const m = milestoneOf(p.commitsTotal!)
    if (m && m >= 100) out.push({ ...milestone(`milestone:commits:${p.id}:${m}`, String(m), t.milestoneCommits(p.name)), projectId: p.id })
  }
  return out
}
function milestone(key: string, value: string, label: string): Candidate {
  const t = tr(M)
  // i18n-ignore-next-line : model facts
  return { key, kind: 'milestone', role: 'growth', headline: t.milestoneHead(value, label), dek: t.milestoneDek, figure: { value, label }, opening: t.milestoneOpen(value, label), facts: [`Verified count: ${value} ${label}`] }
}

/** A project that took at least this share of the week's spend… */
export const WORTH_SHARE = 40
/** …with at most this many commits. */
export const WORTH_COMMITS = 2
export function worth(f: Facts): Candidate[] {
  const t = tr(M)
  return f.projects
    .filter((p) => active(p, f.now) && (p.spendShare ?? 0) >= WORTH_SHARE && p.commits7 !== undefined && p.commits7 <= WORTH_COMMITS)
    .map((p): Candidate => {
      const share = Math.round(p.spendShare!)
      const commits = p.commits7!
      const picture: TalkPicture = { type: 'worth', spent: { label: t.worthSpent, value: share }, out: { label: t.worthOut(commits), value: commits } }
      return {
        key: `worth:${p.id}:${isoWeek(f.now)}`, kind: 'worth', role: 'finance', projectId: p.id, headline: t.worthHead(p.name, share), dek: t.worthDek(commits), picture,
        options: [opt('worth', t.optWorthIt), opt('leaner', t.optLeaner)], opening: t.worthOpen(p.name, share, commits),
        facts: [`Project: ${p.name}`, `Share of the week's spend: ${share}%`, `Commits in the last 7 days: ${commits}`], // i18n-ignore : model facts
      }
    })
}

/** The settings a « let's agree » option may change (and only these values). Applied by the server's host. */
export const AGREE_SETTINGS: Record<string, (value: string) => boolean> = {
  /** What happens when the main AI runs out (server/relay.ts): the other engine on its own, after asking, or never. */
  'relay.mode': (v) => ['auto', 'ask', 'never'].includes(v),
  /** Where sessions nobody placed go (server/machine-pick.ts WEEVILS_PLACEMENT): the least busy machine, or one machine
   *  while it has room. */
  placement: (v) => v === 'balanced' || /^prefer:[\w.-]{1,64}$/.test(v),
}
export const allowedSetting = (s: { key: string; value: string } | undefined) => !s || !!AGREE_SETTINGS[s.key]?.(s.value)

export function agreements(f: Facts): Candidate[] {
  const t = tr(M)
  const out: Candidate[] = []
  const e = f.engines
  const outs = e ? e.outs.filter((at) => f.now - at <= WEEK) : []
  if (e?.other && outs.length >= 2) {
    const picture: TalkPicture = { type: 'engines', engines: [{ name: e.main, out: outs.length }, { name: e.other, out: 0 }] }
    out.push({
      key: 'agree:engines', kind: 'agree', role: 'ops', headline: t.agreeEnginesHead, dek: t.agreeEnginesDek(e.main, outs.length), picture,
      options: [
        opt('auto', t.optRelayAuto(e.other), t.optRelayAutoDetail(e.main, e.other), { key: 'relay.mode', value: 'auto' }),
        opt('ask', t.optRelayAsk, t.optRelayAskDetail, { key: 'relay.mode', value: 'ask' }),
        opt('never', t.optRelayNever(e.main), t.optRelayNeverDetail, { key: 'relay.mode', value: 'never' }),
      ],
      opening: t.agreeEnginesOpen(e.main, e.other, outs.length),
      facts: [`${e.main} ran out ${outs.length} times in 7 days`, `${e.other} is connected`, ...(e.mode ? [`Current handover mode: ${e.mode}`] : [])], // i18n-ignore : model facts
    })
  }
  const m = f.machines
  const seen = m ? m.seen.filter((at) => f.now - at <= WEEK) : []
  const days = new Set(seen.map((at) => new Date(at).toISOString().slice(0, 10)))
  if (m && seen.length >= 4 && days.size >= 2) {
    const picture: TalkPicture = { type: 'machines', machines: [{ name: m.pc, load: 0.85, heavy: true }, { name: m.server, load: 0.1 }] }
    out.push({
      key: 'agree:machines', kind: 'agree', role: 'ops', headline: t.agreeMachinesHead, dek: t.agreeMachinesDek(m.pc, m.server), picture,
      // The first two set where new work goes (WEEVILS_PLACEMENT); « ask me » becomes a rule weevboss follows (its notes).
      options: [
        opt('server', t.optHeavyTo(m.server), t.optHeavyToDetail(m.pc), m.serverId ? { key: 'placement', value: `prefer:${m.serverId}` } : undefined),
        opt('keep', t.optKeepWhere, t.optKeepWhereDetail, { key: 'placement', value: 'balanced' }),
        opt('ask', t.optAskEach),
      ], meta: { pc: m.pc, server: m.server },
      opening: t.agreeMachinesOpen(m.pc, m.server),
      facts: [`${m.pc} (a computer) carried heavy work while ${m.server} (a server) sat idle, seen ${seen.length} times on ${days.size} days this week`], // i18n-ignore : model facts
    })
  }
  return out
}

/** The rule an agree option leaves in weevboss's notes when no product setting carries it. */
export function agreeRule(c: Pick<Candidate, 'key'>, option: string, f: { pc?: string; server?: string }): string | undefined {
  const t = tr(M)
  if (c.key !== 'agree:machines') return undefined
  if (option === 'server') return t.optHeavyToRule(f.server ?? '', f.pc ?? '')
  if (option === 'keep') return t.optKeepWhereRule
  if (option === 'ask') return t.optAskEachRule
  return undefined
}

/** Every candidate, in the order of priority (one is admitted per round, except a new user's first talks). */
export function candidates(f: Facts, l: string): Candidate[] {
  return [...firstTalks(f, l), ...patterns(f), ...nextMoves(f), ...briefings(f), ...ideas(f, l), ...agreements(f), ...milestones(f), ...worth(f)]
}

// ---------------------------------------------------------------- the calm rules

export interface CalmState {
  now: number
  /** Talks on the stream now (after fading). */
  open: { kind: TalkKind; projectId?: string }[]
  /** Every topic raised in the last 60 days (and the permanent ones), with when and what. */
  history: { key: string; at: number; kind: TalkKind; projectId?: string; by?: string }[]
  /** Projects and their last activity. */
  projects: Pick<ProjectFacts, 'id' | 'lastActivityAt'>[]
}

export const HISTORY_MS = 60 * DAY
/** The same kind of talk about the same project, at most once in this time. */
export const COOLDOWN: Partial<Record<TalkKind, number>> = { briefing: 6 * DAY, worth: 6 * DAY, milestone: 3 * DAY, pattern: 3 * DAY, next: 2 * DAY }
/** Topics never raised twice, whatever the time (a settled agreement, a first question). */
export const forever = (key: string) => key.startsWith('first:') || key.startsWith('agree:')
/** Kinds that may speak of no project (the rest is only about active projects). */
const PROJECTLESS = new Set<TalkKind>(['first', 'agree', 'idea', 'milestone', 'pattern', 'fork', 'pushback', 'plain'])

export type Refusal = 'open' | 'plain' | 'gap' | 'seen' | 'quiet' | 'cooldown'

/** Why a talk may not join the stream now, or null when it may. gap: false for a talk exempt from the one-a-day gap
 *  (an agent's, grounded in facts; the scout's first round after a start). The cap and the one « we need to talk »
 *  always hold. */
export function refusal(c: Pick<Candidate, 'key' | 'kind' | 'projectId' | 'group'>, s: CalmState, o: { gap?: boolean } = {}): Refusal | null {
  if (s.open.length >= TALKS_OPEN_MAX) return 'open'
  if (c.kind === 'plain' && s.open.some((o) => o.kind === 'plain')) return 'plain'
  if (s.history.some((h) => h.key === c.key && (forever(h.key) || s.now - h.at <= HISTORY_MS))) return 'seen'
  if (c.projectId) {
    const p = s.projects.find((x) => x.id === c.projectId)
    if (!p || !active(p, s.now)) return 'quiet'
  } else if (!PROJECTLESS.has(c.kind)) return 'quiet'
  const cool = COOLDOWN[c.kind]
  if (cool && s.history.some((h) => h.kind === c.kind && h.projectId === c.projectId && s.now - h.at < cool)) return 'cooldown'
  // The scout: a new user's first questions come together; everything else, at most one a day.
  if (o.gap === false) return null
  const last = Math.max(0, ...s.history.filter((h) => !(c.group === 'first' && h.key.startsWith('first:'))).map((h) => h.at))
  if (s.now - last < TALK_GAP_MS) return 'gap'
  return null
}

/** The candidates admitted this round: the first that passes, or a new user's first talks together. fill (the first
 *  round after weevils starts): every candidate that passes, up to the cap, with no gap between them. */
export function admit(cands: Candidate[], s: CalmState, o: { fill?: boolean } = {}): Candidate[] {
  const out: Candidate[] = []
  let state = s
  for (const c of cands) {
    if (!o.fill && out.length && !(c.group === 'first' && out.every((x) => x.group === 'first'))) break
    if (refusal(c, state, { gap: !o.fill })) continue
    out.push(c)
    state = { ...state, open: [...state.open, c], history: [...state.history, { key: c.key, at: state.now, kind: c.kind, projectId: c.projectId }] }
  }
  return out
}

/** The usual role, unless one was given and is a role. */
export const roleOf = (kind: TalkKind, role?: unknown): TalkRole => (TALK_ROLES.includes(role as TalkRole) ? (role as TalkRole) : KIND_ROLE[kind])
