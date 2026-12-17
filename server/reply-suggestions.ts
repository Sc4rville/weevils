// Reply suggestions in weevboss's chat box (2026-12-17, docs/product/reply-suggestions.md). Once a reply of weevboss has
// landed, a cheap model reads the end of the conversation and writes up to four short things the person could send
// next, in their own voice and language: the likely follow-up, a useful question, an action, a wider idea. The app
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
import type { Lang } from './i18n.ts'

export type SuggestionKind = 'next' | 'question' | 'action' | 'explore'
export const KINDS: readonly SuggestionKind[] = ['next', 'question', 'action', 'explore']
export type Variant = 'direct' | 'ranked'
export interface Suggestion { text: string; kind: SuggestionKind }
export interface Suggested { after: string; variant: Variant; items: Suggestion[]; ms: number }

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

const ROLE = [
  'You write the reply suggestions shown inside a chat box. The chat is between a person (ME) and weevboss, the assistant that runs their AI coding agents, their projects and their apps.',
  `Put yourself in ME's place, right after weevboss's last message. Write what ME could send next, in ME's own voice: first person, the way ME writes (same register, same casualness), in {lang}.`,
  'Each one is short (2 to 9 words), something ME would really type, never a description of a message. No greeting, no thanks, no "Can you… please", no empty acknowledgement ("ok, keep me posted"): each one asks for something. Never ask for something weevboss already did or said in the last message.',
  `If weevboss's last message asks ME something, one suggestion answers it.`,
  'Kinds: next (the most likely follow-up), question (a useful question ME may not think of), action (a concrete thing to have weevboss do now), explore (a wider idea worth opening).',
]

/** The prompt of the `direct` variant: four suggestions, one of each kind when it makes sense. */
export function directPrompt(context: string, lang: Lang, profile = ''): string {
  return [
    ...ROLE.map((l) => l.replace('{lang}', LANG_NAME[lang] ?? lang)),
    'Write 4 suggestions, all different in what they ask, one of each kind when it makes sense.',
    ...(profile ? ['What ME did with earlier suggestions (lean towards what ME picks and types):', profile] : []),
    `Don't read any file, don't run any command. Answer with this JSON only: {"suggestions":[{"kind":"next","text":"…"}, …]}`,
    'The conversation, oldest first:',
    context,
  ].join('\n')
}

/** The prompt of the `ranked` variant: ten candidates, each scored 0 to 10 on the five criteria. */
export function rankedPrompt(context: string, lang: Lang, profile = ''): string {
  return [
    ...ROLE.map((l) => l.replace('{lang}', LANG_NAME[lang] ?? lang)),
    `Write 10 candidate suggestions, as varied as you can. Score each one from 0 to 10 on: context (fits this exact moment of the conversation), utility (moves ME's goals forward), affinity (sounds like what ME asks and how ME writes), discovery (opens something ME has not thought of), action (weevboss can act on it right away).`,
    ...(profile ? ['What ME did with earlier suggestions (score affinity against it):', profile] : []),
    `Don't read any file, don't run any command. Answer with this JSON only: {"candidates":[{"kind":"next","text":"…","context":0,"utility":0,"affinity":0,"discovery":0,"action":0}, …]}`,
    'The conversation, oldest first:',
    context,
  ].join('\n')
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

const kindOf = (k: unknown): SuggestionKind => (KINDS.includes(k as SuggestionKind) ? (k as SuggestionKind) : 'next')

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

/** The `direct` answer read. */
export function parseDirect(out: string): Suggestion[] {
  const list = jsonOf<{ suggestions?: unknown }>(out)?.suggestions
  if (!Array.isArray(list)) return []
  return distinct(list.map((x) => ({ kind: kindOf((x as { kind?: unknown })?.kind), text: cleanText((x as { text?: unknown })?.text ?? x) })))
}

export interface Candidate extends Suggestion { scores: Record<Criterion, number>; score: number }

/** The `ranked` answer read: each candidate's weighted score, the duplicates out (the better one kept), then the best of
 *  each kind first so the four say different kinds of things, then the next best; shown best first. */
export function parseRanked(out: string, profiled = false): { items: Suggestion[]; candidates: Candidate[] } {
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
    .filter((c) => c.text)
    .sort((a, b) => b.score - a.score)
  const kept = distinct(candidates, candidates.length) as Candidate[]
  const picked: Candidate[] = []
  for (const k of KINDS) {
    const best = kept.find((c) => c.kind === k && !picked.includes(c))
    if (best && picked.length < MAX_SHOWN) picked.push(best)
  }
  for (const c of kept) if (picked.length < MAX_SHOWN && !picked.includes(c)) picked.push(c)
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
  get(after: string, messages: readonly Message[], lang: Lang, variant: Variant = 'direct'): Promise<Suggested | null> {
    const k = `${variant}:${after}`
    const kept = this.kept.get(k)
    if (kept) return Promise.resolve(kept.value)
    const flying = this.flying.get(k)
    if (flying) return flying
    if (this.now() - this.failedAt < RETRY_MS) return Promise.resolve(null)
    const p = this.writeOne(after, messages, lang, variant).finally(() => this.flying.delete(k))
    this.flying.set(k, p)
    return p
  }

  private async writeOne(after: string, messages: readonly Message[], lang: Lang, variant: Variant): Promise<Suggested | null> {
    const t0 = this.now()
    const profile = profileOf(this.events())
    const context = contextOf(messages)
    try {
      const out = await this.write(variant === 'ranked' ? rankedPrompt(context, lang, profile) : directPrompt(context, lang, profile))
      const items = variant === 'ranked' ? parseRanked(out, !!profile).items : parseDirect(out)
      if (!items.length) throw new Error('no suggestions') // i18n-ignore: internal, logged only
      const value: Suggested = { after, variant, items, ms: this.now() - t0 }
      this.kept.set(`${variant}:${after}`, { at: this.now(), value })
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
