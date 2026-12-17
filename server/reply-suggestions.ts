// Reply suggestions in weevboss's chat box (2026-12-17, docs/product/reply-suggestions.md). Once a reply of weevboss has
// landed, a cheap model reads the end of the conversation and what the person has going on (open and recent requests,
// goals, results not seen yet, where the projects stand: briefOf) and writes up to four short orders the person could
// fire next, in their own voice and language, as a cofounder would: push what is open, the obvious duty nobody named,
// new ideas. Never a check or a question (isCheck drops any that slips through): checking is the agents' job. The app
// shows them inside the empty box; a tap puts one in the box, to send as is or to change first.
//
// Never in the way: the call starts only after the reply is there (nothing waits on it: not the reply, not its voice),
// it is made once per reply (kept by the reply's id), a suggestion for a reply that is no longer the last one is
// dropped, and any failure means no suggestions, never an error on screen.
//
// Two ways of choosing them, compared offline on the owner's real past conversations (scripts/suggest-eval.mjs):
// `direct` asks for the four at once; `ranked` asks for ten, each scored on five criteria, then keeps the best four
// that say different things (weights: RANKED_WEIGHTS; with no profile of the person yet, affinity's share is spread
// over the others).
//
// What the person does with them is written down (events.jsonl): shown, picked, sent as is, reworded, or a message of
// their own instead. A suggestion left alone is not a refusal. The few latest picks and own messages become a short
// profile the next prompt reads (profileOf): the start of suggestions, and later weevboss's own style, that learn
// from use.
import fs from 'node:fs'
import path from 'node:path'
import type { Message } from '../shared/api.ts'
import { SUGGEST_MODES, type SuggestMode } from '../shared/suggest-mode.ts'
import type { Lang } from './i18n.ts'

/** continue: push or finish what is open · obligation: the obvious duty nobody named (ship what is ready, tell the
 *  people it concerns, fix what a result showed) · idea: something new that moves a goal or a project forward. The box
 *  shows them in this order, the second idea last. */
export type SuggestionKind = 'continue' | 'obligation' | 'idea'
export const KINDS: readonly SuggestionKind[] = ['continue', 'obligation', 'idea']
/** The four places of the box, by kind. */
const SLOTS: readonly SuggestionKind[] = ['continue', 'obligation', 'idea', 'idea']
export type Variant = 'direct' | 'ranked'
export interface Suggestion { text: string; kind: SuggestionKind }
export interface Suggested { after: string; variant: Variant; mode?: Mode; items: Suggestion[]; ms: number }

/** At most this many in the box. */
export const MAX_SHOWN = 4
/** What the model reads: the last messages, each cut (thread-digest's plainOf), the last reply longer. */
const CONTEXT_MESSAGES = 10
const LAST_REPLY = 2400
const ALL = 7000
/** A suggestion longer than this is not one tap's worth: cut at a word. */
const MAX_CHARS = 90

/** The ranked variant's criteria and their weights (the hypothesis to test: context 30 %, usefulness 25 %, affinity
 *  20 %, discovery 15 %, action 10 %). */
export const RANKED_WEIGHTS = { context: 0.3, utility: 0.25, affinity: 0.2, discovery: 0.15, action: 0.1 } as const
export type Criterion = keyof typeof RANKED_WEIGHTS
const CRITERIA = Object.keys(RANKED_WEIGHTS) as Criterion[]

/** The weights in use: affinity's share goes to the others, in proportion, when nothing is known of the person yet. */
export function weights(profiled: boolean): Record<Criterion, number> {
  if (profiled) return { ...RANKED_WEIGHTS }
  const rest = 1 - RANKED_WEIGHTS.affinity
  const out = {} as Record<Criterion, number>
  for (const c of CRITERIA) out[c] = c === 'affinity' ? 0 : RANKED_WEIGHTS[c] / rest
  return out
}

/** A message as the model reads it: its words, without weevils' marks, a link reduced to its words, cut at `max`. */
export function plainOf(text: string, max = 700): string {
  const t = text
    .replace(/\[\[(?:win|setup:[^\]]+)\]\]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\(photo: [^)]+\)/g, '')
    .replace(/⟦[^⟧]*⟧/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

/** The JSON object in a model's answer (the whole answer, or the first « { » to the last « } »). */
export function jsonOf<T>(out: string): T | null {
  for (const s of [out, out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)]) {
    try {
      const v = JSON.parse(s)
      if (v && typeof v === 'object') return v as T
    } catch { /* next */ }
  }
  return null
}

const LANG_NAME: Record<string, string> = { fr: 'French', en: 'English' }

/** The conversation as the model reads it: oldest first, the person as « me », weevboss's last reply in full. */
export function contextOf(messages: readonly Message[]): string {
  const said = messages.filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.notice && !m.stopped && m.text.trim())
  const tail = said.slice(-CONTEXT_MESSAGES)
  const lines = tail.map((m, i) => {
    const last = i === tail.length - 1
    const t = plainOf(m.text, last ? LAST_REPLY : 700)
    return `${m.role === 'user' ? 'ME' : 'WEEVBOSS'}: ${t}`
  })
  while (lines.length > 2 && lines.join('\n').length > ALL) lines.shift()
  return lines.join('\n\n')
}

// ---------------------------------------------------------------- what the person has going on

/** What the generator reads besides the conversation, built by the server (core.ts suggestionBrief) or, offline, from
 *  what was true at that moment (scripts/suggest-eval.mjs). Each part optional. */
export interface BriefInput {
  goals?: { title: string; progress?: string }[]
  /** Requests still open, newest first: their title, where they are, the latest word on them. */
  open?: { id: string; title: string; status: string; stale?: boolean; latest?: string; project?: string }[]
  /** Requests closed lately, newest first, and what came of them. */
  done?: { id: string; title: string; latest?: string; project?: string }[]
  /** Results the person has not seen yet, already one line each. */
  results?: string
  /** The project docs of the projects at work (docs/project): where each stands, its open threads. */
  docs?: { project: string; status: string[]; threads: { title: string; waits?: string; next?: string }[] }[]
}
const BRIEF_MAX = 5000
const one = (s: string | undefined, n: number) => (s ? plainOf(s, n) : '')

/** The brief, a few compact sections in plain lines; empty when nothing is known. */
export function briefOf(b: BriefInput): string {
  const parts: string[] = []
  if (b.goals?.length) parts.push(`ME's goals:\n${b.goals.slice(0, 5).map((g) => `- ${one(g.title, 80)}${g.progress ? ` (${one(g.progress, 120)})` : ''}`).join('\n')}`)
  if (b.open?.length)
    parts.push(`Requests still open (newest first):\n${b.open.slice(0, 10).map((a) => `- ${a.id} · ${a.status}${a.stale ? ', no progress lately' : ''}${a.project ? ` · ${a.project}` : ''} · ${one(a.title, 90)}${a.latest ? ` — ${one(a.latest, 140)}` : ''}`).join('\n')}`)
  if (b.done?.length) parts.push(`Requests done lately:\n${b.done.slice(0, 6).map((a) => `- ${a.id}${a.project ? ` · ${a.project}` : ''} · ${one(a.title, 90)}${a.latest ? ` — ${one(a.latest, 120)}` : ''}`).join('\n')}`)
  if (b.results) parts.push(one(b.results, 1200).replace(/ - /g, '\n- '))
  for (const d of b.docs ?? []) {
    const lines = [...d.status.slice(0, 8).map((l) => `- ${one(l, 160)}`), ...d.threads.slice(0, 6).map((t) => `- open thread: ${one(t.title, 80)}${t.waits ? ` (waits on ${one(t.waits, 20)})` : ''}${t.next ? ` — ${one(t.next, 140)}` : ''}`)]
    if (lines.length) parts.push(`Project ${d.project}, where it stands:\n${lines.join('\n')}`)
  }
  let out = parts.join('\n\n')
  if (out.length > BRIEF_MAX) out = `${out.slice(0, BRIEF_MAX)}…`
  return out
}

/** The bullets of a STATUS.md worth knowing for what comes next: its « In progress », « Next » and « Watch out ». */
export function statusLines(status: string): string[] {
  const out: string[] = []
  let keep = false
  for (const line of status.split('\n')) {
    const h = /^##\s+(.*)/.exec(line)
    if (h) { keep = /in progress|next|en cours|ensuite|prochain/i.test(h[1]); continue }
    if (keep && /^\s*[-*]\s+/.test(line)) out.push(line.replace(/^\s*[-*]\s+/, '').trim())
    else if (keep && out.length && /^\s{2,}\S/.test(line)) out[out.length - 1] += ` ${line.trim()}`
  }
  return out
}

// ---------------------------------------------------------------- the prompts

/** The lens the person picked from the box's bulb: auto (a cofounder's next moves), entrepreneur (the business side),
 *  learner (understanding what is built), or off (no suggestions at all). Kept per install (mode.json). */
export type Mode = SuggestMode
export const MODES = SUGGEST_MODES
export const modeOf = (v: unknown): Mode => (MODES.includes(v as Mode) ? (v as Mode) : 'auto')

function roleOf(mode: Mode): string[] {
  const learner = mode === 'learner'
  return [
    'You write the reply suggestions shown inside a chat box. The chat is between a person (ME) and weevboss, the assistant that runs their AI coding agents, their projects and their apps.',
    `Think like ME's cofounder who knows the whole picture: the conversation, ME's open requests, what was done and what was not, the results ME has not seen, the goals and where each project stands. Then write what ME could fire next in one tap, in ME's own voice: first person, the way ME writes (same register, same casualness), in {lang}.`,
    learner
      ? 'Every suggestion is 2 to 10 words, specific (name the thing: the project, the feature, the request).'
      : 'Every suggestion is an order weevboss can act on right away, 2 to 9 words, imperative, specific (name the thing: the project, the feature, the request). Like "Ship v1.1 tonight" or "Relance la masterclass animations sur Opus".', // i18n-ignore: model prompt, never shown
    `NEVER a check, a test or a verification for ME to ask for ("is it OK on a big screen?", "check it on the phone", "does it work?", "show me the result", "make sure…"): checking is the bare minimum weevboss and the agents do on their own. Never start with "show" or "montre": say what to build, ship, fix, write or launch.${learner ? '' : ' NEVER a question, never a question mark.'} No greeting, no thanks, no acknowledgement. Never something weevboss already did or said it is doing.`,
    `If weevboss's last message asks ME to decide something, one suggestion is ME's decision.`,
    ...(mode === 'entrepreneur'
      ? ['ME picked the entrepreneur lens: every suggestion looks at the business side: users and how to get them, growth, launches, distribution, partners, pricing and money, what competitors do. Kinds: continue (push the business side of what is open), obligation (the business duty nobody named: announce it, price it, tell the users, follow up a partner), idea (a new business idea: a channel, a partner, an offer).']
      : learner
        ? ['ME picked the learner lens: every suggestion helps ME understand what is being built and how, so ME can steer it better: explain this, why it was done this way, how it works under the hood, what a word means, the trade-offs, what to read. Here a question is welcome. Kinds: continue (understand what is under way right now), obligation (what ME should know and has not asked), idea (a deeper concept worth learning, tied to the project).']
        : ['Kinds: continue (push or finish what is open or stalled), obligation (the obvious thing that should be done and nobody mentioned: ship what is ready, tell the users, fix what a result showed, close or relaunch a stalled request, the step a goal needs), idea (a new idea that pushes a goal or a project forward).']),
  ]
}

const briefPart = (brief: string) => (brief ? ['What ME has going on:', brief, ''] : [])

/** The prompt of the `direct` variant: six candidates, two of each kind; the box keeps four (parseDirect). */
export function directPrompt(context: string, lang: Lang, profile = '', brief = '', mode: Mode = 'auto'): string {
  return [
    ...roleOf(mode).map((l) => l.replace('{lang}', LANG_NAME[lang] ?? lang)),
    'Write 6 suggestions, all different in what they ask: 2 continue, 2 obligation, 2 idea.',
    ...(profile ? ['What ME did with earlier suggestions (lean towards what ME picks and types):', profile] : []),
    `Don't read any file, don't run any command. Answer with this JSON only: {"suggestions":[{"kind":"continue","text":"…"}, …]}`,
    ...briefPart(brief),
    'The conversation, oldest first:',
    context,
  ].join('\n')
}

/** The prompt of the `ranked` variant: ten candidates, each scored 0 to 10 on the five criteria. */
export function rankedPrompt(context: string, lang: Lang, profile = '', brief = '', mode: Mode = 'auto'): string {
  return [
    ...roleOf(mode).map((l) => l.replace('{lang}', LANG_NAME[lang] ?? lang)),
    `Write 10 candidate suggestions, as varied as you can. Score each one from 0 to 10 on: context (fits this exact moment and what ME has going on), utility (moves ME's goals forward), affinity (sounds like what ME asks and how ME writes), discovery (opens something ME has not thought of), action (weevboss can act on it right away).`,
    ...(profile ? ['What ME did with earlier suggestions (score affinity against it):', profile] : []),
    `Don't read any file, don't run any command. Answer with this JSON only: {"candidates":[{"kind":"continue","text":"…","context":0,"utility":0,"affinity":0,"discovery":0,"action":0}, …]}`,
    ...briefPart(brief),
    'The conversation, oldest first:',
    context,
  ].join('\n')
}

/** Asks to verify, test or show a result: never a suggestion, in any mode (checking is the agents' job). */
const VERIFY = [
  /^(verifie|teste\b|regarde si|montre|affiche[- ]moi|fais[- ]moi voir|show|ca (marche|rend|donne)|tu as (verifie|teste|regarde)|check|test (it|that|this)|show me|let me see|make sure|assure[- ]toi|confirme)\b/,
  /\b(verifi\w*|double[- ]check|check (it|that|this|if|whether|on)|make sure|assure[- ]toi|rendu sur|looks? (good|ok|right|fine)|(is it|c'?est|est[- ]ce que c'?est) (ok|bien|bon|good|fine|right)|en grand ecran|on (a )?(big|large|wide) screen|does it work|ca marche|screenshots?|captures? d'?ecran|en captures?|teste[rz]?|tests?|testing)\b/,
]
/** A question: welcome in the learner lens only. */
const QUESTION = [/\?/, /^(est[- ]ce|as-tu|c'?est (quand|ou|qui|quoi)|pourquoi|comment|quel(le)?s?|does|do you|did you|have you|is it|are (they|we|you)|can you|could you|why|how|what|when|where|which)\b/]
const bare = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()

/** A check, or a question where none is wanted: the box never shows one, whatever the model wrote. */
export function isCheck(text: string, questionsWelcome = false): boolean {
  const t = bare(text)
  return VERIFY.some((r) => r.test(t)) || (!questionsWelcome && QUESTION.some((r) => r.test(t)))
}

/** One suggestion as the box shows it: one line, no quotes or list marks, not too long. */
export function cleanText(s: unknown): string {
  if (typeof s !== 'string') return ''
  let t = s.replace(/\s+/g, ' ').trim().replace(/^[-•*\d.)\s]+/, '').replace(/^["'«“]+|["'»”]+$/g, '').trim()
  if (t.length > MAX_CHARS) {
    const cut = t.lastIndexOf(' ', MAX_CHARS - 1)
    t = `${t.slice(0, cut > 40 ? cut : MAX_CHARS - 1)}…`
  }
  return t
}

const kindOf = (k: unknown): SuggestionKind => (KINDS.includes(k as SuggestionKind) ? (k as SuggestionKind) : 'continue')

/** The words that carry meaning, to tell two suggestions that say the same thing apart from two that don't. */
function wordsOf(t: string): Set<string> {
  return new Set(
    t
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2),
  )
}
/** Two suggestions say the same thing: one's words hold the other's, or they share most of them. */
export function same(a: string, b: string): boolean {
  const x = wordsOf(a)
  const y = wordsOf(b)
  if (!x.size || !y.size) return a.trim().toLowerCase() === b.trim().toLowerCase()
  let both = 0
  for (const w of x) if (y.has(w)) both++
  return both / Math.min(x.size, y.size) >= 0.8 || both / (x.size + y.size - both) >= 0.5
}

/** Up to four, without two that say the same thing, in the given order. */
export function distinct(items: readonly Suggestion[], max = MAX_SHOWN): Suggestion[] {
  const out: Suggestion[] = []
  for (const it of items) {
    if (!it.text || out.some((o) => same(o.text, it.text))) continue
    out.push(it)
    if (out.length >= max) break
  }
  return out
}

/** Four places filled by kind (SLOTS), each with the first not yet taken of that kind, then any left: the order the
 *  box shows them in. */
function bySlots<T extends Suggestion>(items: readonly T[]): T[] {
  const picked: T[] = []
  for (const k of SLOTS) {
    const it = items.find((x) => x.kind === k && !picked.includes(x))
    if (it && picked.length < MAX_SHOWN) picked.push(it)
  }
  for (const it of items) if (picked.length < MAX_SHOWN && !picked.includes(it)) picked.push(it)
  return picked
}

/** The `direct` answer read: checks and questions out, duplicates out, then four by kind. */
export function parseDirect(out: string, mode: Mode = 'auto'): Suggestion[] {
  const list = jsonOf<{ suggestions?: unknown }>(out)?.suggestions
  if (!Array.isArray(list)) return []
  const all = list.map((x) => ({ kind: kindOf((x as { kind?: unknown })?.kind), text: cleanText((x as { text?: unknown })?.text ?? x) }))
  return bySlots(distinct(all.filter((x) => x.text && !isCheck(x.text, mode === 'learner')), all.length))
}

export interface Candidate extends Suggestion { scores: Record<Criterion, number>; score: number }

/** The `ranked` answer read: each candidate's weighted score, the duplicates out (the better one kept), then the best of
 *  each kind first so the four say different kinds of things, then the next best; shown best first. */
export function parseRanked(out: string, profiled = false, mode: Mode = 'auto'): { items: Suggestion[]; candidates: Candidate[] } {
  const list = jsonOf<{ candidates?: unknown }>(out)?.candidates
  if (!Array.isArray(list)) return { items: [], candidates: [] }
  const w = weights(profiled)
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(10, v)) : 0)
  const candidates: Candidate[] = list
    .map((x) => {
      const o = (x ?? {}) as Record<string, unknown>
      const scores = Object.fromEntries(CRITERIA.map((c) => [c, num(o[c])])) as Record<Criterion, number>
      const score = CRITERIA.reduce((s, c) => s + w[c] * scores[c], 0)
      return { kind: kindOf(o.kind), text: cleanText(o.text), scores, score }
    })
    .filter((c) => c.text && !isCheck(c.text, mode === 'learner'))
    .sort((a, b) => b.score - a.score)
  const kept = distinct(candidates, candidates.length) as Candidate[]
  const picked = bySlots(kept)
  picked.sort((a, b) => b.score - a.score)
  return { items: picked.map(({ kind, text }) => ({ kind, text })), candidates }
}

// ---------------------------------------------------------------- what the person does with them

export type EventType = 'shown' | 'picked' | 'sent' | 'reworded' | 'free'
export interface SuggestionEvent {
  at: number
  after: string
  type: EventType
  variant?: Variant
  /** shown: the suggestions in their order. */
  items?: string[]
  /** picked, sent, reworded: the suggestion's place (0 = first) and its words. */
  i?: number
  text?: string
  /** reworded, free: what was really sent. */
  sent?: string
}
const EVENT_TYPES: readonly EventType[] = ['shown', 'picked', 'sent', 'reworded', 'free']
const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : undefined)

/** An event from the app, read with care: only what is known, each text cut. null: not one. */
export function readEvent(b: unknown, now = Date.now()): SuggestionEvent | null {
  const o = (b ?? {}) as Record<string, unknown>
  const type = o.type as EventType
  const after = clip(o.after, 200)
  if (!EVENT_TYPES.includes(type) || !after) return null
  const e: SuggestionEvent = { at: now, after, type }
  if (o.variant === 'direct' || o.variant === 'ranked') e.variant = o.variant
  if (Array.isArray(o.items)) e.items = o.items.slice(0, MAX_SHOWN).map((x) => clip(x, 200) ?? '')
  if (typeof o.i === 'number' && Number.isInteger(o.i) && o.i >= 0 && o.i < MAX_SHOWN) e.i = o.i
  const text = clip(o.text, 200)
  if (text) e.text = text
  const sent = clip(o.sent, 2000)
  if (sent) e.sent = sent
  return e
}

/** A short profile from the latest events, for the next prompt: what was taken as is, what was reworded into what, and
 *  what the person wrote instead. Empty until there is something to say. */
export function profileOf(events: readonly SuggestionEvent[], max = 6): string {
  const lines: string[] = []
  const recent = events.slice(-60)
  const took = recent.filter((e) => e.type === 'sent' && e.text).slice(-max)
  const reworded = recent.filter((e) => e.type === 'reworded' && e.text && e.sent).slice(-max)
  const own = recent.filter((e) => e.type === 'free' && e.sent).slice(-max)
  if (took.length) lines.push(`Sent as is: ${took.map((e) => `"${e.text}"`).join(', ')}`)
  for (const e of reworded) lines.push(`Picked "${e.text}" and sent instead "${plainOf(e.sent!).slice(0, 160)}"`)
  if (own.length) lines.push(`Wrote their own instead: ${own.map((e) => `"${plainOf(e.sent!).slice(0, 120)}"`).join(', ')}`)
  return lines.join('\n')
}

// ---------------------------------------------------------------- the store

interface Kept { at: number; value: Suggested }
const KEEP = 200
const RETRY_MS = 60_000

export class ReplySuggestions {
  private kept = new Map<string, Kept>()
  private flying = new Map<string, Promise<Suggested | null>>()
  private failedAt = -Infinity
  private dir: string
  private write: (prompt: string) => Promise<string>
  private now: () => number
  constructor(dir: string, write: (prompt: string) => Promise<string>, now = Date.now) {
    this.dir = dir
    this.write = write
    this.now = now
  }

  /** The suggestions for weevboss's reply `after`, the last message of `messages`: kept, or written now. null when there
   *  are none to show (that reply is not the last one any more, the model failed or said nothing usable). */
  get(after: string, messages: readonly Message[], lang: Lang, variant: Variant = 'direct', brief: () => string = () => ''): Promise<Suggested | null> {
    const mode = this.mode()
    if (mode === 'off') return Promise.resolve(null)
    const k = `${variant}:${mode}:${after}`
    const kept = this.kept.get(k)
    if (kept) return Promise.resolve(kept.value)
    const flying = this.flying.get(k)
    if (flying) return flying
    if (this.now() - this.failedAt < RETRY_MS) return Promise.resolve(null)
    const p = this.writeOne(k, after, messages, lang, variant, mode, brief).finally(() => this.flying.delete(k))
    this.flying.set(k, p)
    return p
  }

  private async writeOne(k: string, after: string, messages: readonly Message[], lang: Lang, variant: Variant, mode: Exclude<Mode, 'off'>, brief: () => string): Promise<Suggested | null> {
    const t0 = this.now()
    const profile = profileOf(this.events())
    const context = contextOf(messages)
    try {
      const b = brief()
      const out = await this.write(variant === 'ranked' ? rankedPrompt(context, lang, profile, b, mode) : directPrompt(context, lang, profile, b, mode))
      const items = variant === 'ranked' ? parseRanked(out, !!profile, mode).items : parseDirect(out, mode)
      if (!items.length) throw new Error('no suggestions') // i18n-ignore: internal, logged only
      const value: Suggested = { after, variant, mode, items, ms: this.now() - t0 }
      this.kept.set(k, { at: this.now(), value })
      if (this.kept.size > KEEP) this.kept.delete(this.kept.keys().next().value!)
      return value
    } catch (e) {
      this.failedAt = this.now()
      console.log(`[suggestions] ${(e as Error).message.slice(0, 120)}`)
      return null
    }
  }

  private get file() {
    return path.join(this.dir, 'events.jsonl')
  }

  /** The lens picked from the box's bulb (auto until one is picked), kept across restarts and devices. */
  mode(): Mode {
    try {
      return modeOf(JSON.parse(fs.readFileSync(path.join(this.dir, 'mode.json'), 'utf8')).mode)
    } catch {
      return 'auto'
    }
  }
  setMode(mode: Mode) {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 })
    fs.writeFileSync(path.join(this.dir, 'mode.json'), JSON.stringify({ mode }) + '\n', { mode: 0o600 })
  }

  /** Writes down what the person did with the suggestions. */
  record(e: SuggestionEvent) {
    try {
      fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 })
      fs.appendFileSync(this.file, JSON.stringify(e) + '\n', { mode: 0o600 })
    } catch (err) {
      console.log(`[suggestions] event not written: ${(err as Error).message.slice(0, 80)}`)
    }
  }

  /** The latest events, oldest first. */
  events(max = 200): SuggestionEvent[] {
    try {
      const lines = fs.readFileSync(this.file, 'utf8').trim().split('\n').slice(-max)
      return lines.flatMap((l) => {
        try { return [JSON.parse(l) as SuggestionEvent] } catch { return [] }
      })
    } catch {
      return []
    }
  }
}

/** Is it on for this install? WEEVILS_SUGGESTIONS=1 (`weevils config set`), read at each call. Off by default. */
export function suggestionsOn(value: string | undefined): boolean {
  return value?.trim() === '1'
}
/** Which way of choosing: WEEVILS_SUGGESTIONS_VARIANT, `direct` unless it says `ranked`. */
export function variantOf(value: string | undefined): Variant {
  return value?.trim() === 'ranked' ? 'ranked' : 'direct'
}
