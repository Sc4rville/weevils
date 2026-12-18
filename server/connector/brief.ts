// What a connected chat app hands weevboss or a session: a brief it can act on at once, never the person's last
// dictated words (18 Dec: ChatGPT forwarded « Ouais, tu peux envoyer ça, envoyer euh… weevboss sur la tâche » and
// weevboss spent two minutes digging the task out of the saved chat). docs/spec/05-connector.md « A brief, not a
// fragment ». Model-facing text stays English.

import { hidden, said } from './plain.ts'

export type Intent = 'new_task' | 'correction' | 'question'
export const INTENTS: readonly Intent[] = ['new_task', 'correction', 'question']
/** How weevboss reads each intent, in the hidden block. */
const INTENT_SAID: Record<Intent, string> = { new_task: 'a new task', correction: 'a correction of earlier work', question: 'a question' } // i18n-ignore

/** An intent a model gave under any spelling (« New task », « fix », « ask »…); none when it gave nothing usable. */
export function intentOf(v: unknown): Intent | undefined {
  if (typeof v !== 'string') return undefined
  const k = v.trim().toLowerCase().replace(/[\s-]+/g, '_')
  if (/^(new_?task|task|new|todo|work|request|demande|tache|tâche|nouvelle_tache)$/.test(k)) return 'new_task'
  if (/^(correction|correct|fix|change|update|amend|follow_?up|adjust)$/.test(k)) return 'correction'
  if (/^(question|ask|query|info|information|status)$/.test(k)) return 'question'
  return undefined
}

const L = '[\\p{L}\\p{N}]'
/** Spoken hesitations: one is speech, two in a short message is dictation sent as is. */
const HESITATION = new RegExp(`(?<!${L})(?:euh+|heu+|hum+|uh+|um+|erm+|hmm+|tu vois|you know)(?!${L})`, 'giu') // i18n-ignore: spoken words to recognise
/** « send this », « envoie ça »: words about sending, not the thing to do. */
const POINTING = new RegExp(`(?<!${L})(?:send|forward|pass|hand|envoie|envoies|envoyer|envoyé|transmets|transmettre|passe|file)(?!${L})\\s+(?:ça|ca|cela|this|that|it|le|la|les)(?=\\s*(?:$|[,.!?…]|to(?!${L})|à(?!${L})|a(?!${L})|au(?!${L})|over(?!${L})))`, 'iu') // i18n-ignore: words to recognise
const words = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w))
const fold = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, ' ').trim()

/** The least a brief of each intent holds, in words. */
export const MIN_WORDS: Record<Intent, number> = { new_task: 12, correction: 4, question: 1 }

/** Why `text` is not a brief weevboss can act on (one clause, for the model), or null when it is one. */
export function fragmentWhy(text: string, intent?: Intent, userWords?: string): string | null {
  const t = text.trim()
  const n = words(t).length
  const hesitations = (t.match(HESITATION) ?? []).length + (t.slice(1, -1).match(/\.\.\.|…/g) ?? []).length
  if (hesitations >= 2 && n < 40) return 'it is the user\'s dictated words as spoken (hesitations, cut sentences), not a brief' // i18n-ignore
  // « send this to weevboss: start step one tonight » says it after the colon: a brief, short.
  if (intent !== 'question' && n < 20 && POINTING.test(t) && !/:\s*\S+(?:\s+\S+){2,}/.test(t)) return 'it points at the chat ("send this") instead of saying what to do' // i18n-ignore
  if (n < 25 && (/^\s*(?:\.\.\.|…|,|-)/.test(t) || /(?:\.\.\.|…|-|,)\s*$/.test(t))) return 'it is a cut piece of a sentence' // i18n-ignore
  if (userWords && intent !== 'question' && fold(userWords).length > 0 && fold(t) === fold(userWords)) return 'it is only the user\'s own words, copied' // i18n-ignore
  if (intent && n < MIN_WORDS[intent]) return `${n} words is too short for ${INTENT_SAID[intent]}` // i18n-ignore
  return null
}

/** What a model is told when it sent a fragment: exactly what to send instead. */
export function redo(tool: string, field: string, why: string, text: string): string {
  const quote = text.trim().replace(/\s+/g, ' ')
  return `Not sent: ${why} ("${quote.length > 80 ? `${quote.slice(0, 79)}…` : quote}"). weevboss would have to dig through the chat to guess the task. Call ${tool} again with \`${field}\` written as a complete brief from this conversation: the goal; every concrete requirement the user gave (features, screens, numbers, names, links); constraints (money, publishing, anything that needs the user's own click); the project or repo if known (also in \`project\`); and what to report back. Put the user's own words, short, in \`user_words\` and the key turns in \`context\`. Nothing was sent.` // i18n-ignore
}

export interface Brief {
  /** The brief itself: what the person and weevboss read. */
  message: string
  intent?: Intent
  project?: string
  /** The person's own words, short: a quote under the brief. */
  userWords?: string
  /** The turns of the chat that matter, one fact a line: for weevboss only (hidden). */
  context?: string[]
  /** Who wrote the brief when the chat app did not: weevils, from the chat. */
  writtenBy?: 'weevils' | 'weevils-fallback'
}

/** Lines of context a model gave as a list or as text: trimmed, at most 16, each at most 300 characters. */
export function contextOf(v: unknown): string[] | undefined {
  const raw = Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : x && typeof x === 'object' ? Object.values(x as Record<string, unknown>).filter((y) => typeof y === 'string').join(': ') : '')) : typeof v === 'string' ? v.split(/\n+/) : []
  const lines = raw.map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 16).map((l) => (l.length > 300 ? `${l.slice(0, 299)}…` : l))
  return lines.length ? lines : undefined
}

/** The message as delivered: the brief, the person's words as a short quote under it, and for weevboss only what it
 *  is (intent, project) and the turns that matter. `from`: the app's name; `after`: what goes under the words (« The
 *  full chat »), before the hidden block. */
export function briefText(b: Brief, from: string, after = ''): string {
  // In quotes on a line of its own: the agent's bubble shows text, a markdown « > » would stay a sign.
  const quote = b.userWords?.trim() ? `\n\n“${said(b.userWords.trim().replace(/\s+/g, ' ')).replace(/^["“«\s]+|["”»\s]+$/g, '').slice(0, 300)}”` : ''
  const facts = [
    `brief from ${from}${b.writtenBy === 'weevils' ? ' (written by weevils from the whole chat, since the chat app sent only its last words)' : b.writtenBy === 'weevils-fallback' ? ' (put together by weevils from the chat, since the chat app sent only its last words)' : ''}`, // i18n-ignore: for weevboss
    b.intent ? `intent: ${INTENT_SAID[b.intent]}` : '', // i18n-ignore
    b.project ? `project or repo: "${said(b.project).slice(0, 80)}"` : '', // i18n-ignore
  ].filter(Boolean).join(' · ')
  const turns = b.context?.length ? `\nwhat the chat settled:\n${b.context.map((l) => `- ${said(l)}`).join('\n')}` : '' // i18n-ignore
  // A plain message (no intent, project, context or brief of weevils') goes as it always did: words alone.
  const plain = !b.intent && !b.project && !turns && !b.writtenBy
  return `${said(b.message)}${quote}${after}${plain ? '' : hidden(`${facts}${turns}`)}`
}

// ---------------------------------------------------------------- a chat sent whole (the 20 Nov send_to_weevboss)

export interface Turn { role: 'user' | 'assistant'; text: string }

/** A chat as the brief writer reads it: every turn, the person's dictation kept as said, cut to `max` characters
 *  from the start (the latest turns matter most). */
export function transcript(turns: readonly Turn[], max = 24_000): string {
  const lines = turns.map((m) => `${m.role === 'user' ? 'PERSON' : 'CHAT APP'}: ${m.text.trim().replace(/\n{3,}/g, '\n\n')}`) // i18n-ignore
  let out = lines.join('\n\n')
  if (out.length > max) out = `[earlier turns left out]\n\n${out.slice(out.length - max)}` // i18n-ignore
  return out
}

/** What the brief writer is asked (server/fast.ts smart, JSON schema below). */
export function briefPrompt(turns: readonly Turn[], app: string): string {
  return [
    `A person talked with ${app} (often by voice: hesitations, cut words, sentences split across turns), then asked to hand the work to weevboss, their assistant that runs coding agents on their machines. weevboss will act on what you write without reading the chat, so everything it needs must be in your brief.`, // i18n-ignore
    'Write, in the language the person speaks in the chat:', // i18n-ignore
    '- message: a complete, self-contained brief addressed to weevboss. Start with the goal in one sentence. Then, as short lines or bullets: every concrete requirement the person gave or agreed to (features, screens, behaviours, numbers, names, links, tools), constraints (money, publishing, accounts, anything that needs the person\'s own click or approval), the project or repo if the chat names one, and what to report back to the person. Use the person\'s ideas, cleaned of hesitations; never invent requirements. No greeting, no sign-off, at most 1800 characters.', // i18n-ignore
    '- intent: new_task, correction (it changes earlier work) or question.', // i18n-ignore
    '- project: the project or repo the work belongs to, if the chat names one; else empty.', // i18n-ignore
    '- user_words: the person\'s last ask, cleaned of hesitations, at most 200 characters.', // i18n-ignore
    '- context: up to 10 one-line facts from the chat that a brief reader may need (decisions taken, options rejected, examples the person gave).', // i18n-ignore
    '', 'The chat:', '', transcript(turns), // i18n-ignore
  ].join('\n')
}
export const BRIEF_SCHEMA = {
  type: 'object',
  properties: {
    message: { type: 'string' }, intent: { type: 'string', enum: INTENTS }, project: { type: 'string' },
    user_words: { type: 'string' }, context: { type: 'array', items: { type: 'string' } },
  },
  required: ['message', 'intent', 'user_words', 'context'],
} as const

/** The writer's answer as a brief; null when it is not one (empty, a fragment itself, not JSON). */
export function briefFromModel(answer: string): Brief | null {
  let o: Record<string, unknown>
  try { o = JSON.parse(answer) } catch { return null }
  const message = typeof o?.message === 'string' ? o.message.trim().slice(0, 2400) : ''
  if (!message || fragmentWhy(message) || words(message).length < 8) return null
  const project = typeof o.project === 'string' && o.project.trim() ? o.project.trim().slice(0, 80) : undefined
  const userWords = typeof o.user_words === 'string' && o.user_words.trim() ? o.user_words.trim().slice(0, 300) : undefined
  return { message, intent: intentOf(o.intent), project, userWords, context: contextOf(o.context), writtenBy: 'weevils' }
}

/** Without a model: the chat app's latest long reply (in a voice chat, where it sums up what was agreed), else the
 *  person's turns joined; the person's turns as the context. Never the last words alone. */
export function briefByHand(turns: readonly Turn[], ask: string): Brief {
  const clean = (t: string) => t.replace(HESITATION, '').replace(/\s*(?:\.\.\.|…)\s*/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/\s{2,}/g, ' ').replace(/^[\s,.-]+/, '').trim()
  // A reply split in two turns (« Là, on tient une vraie station » / « de pilotage. Je structure… ») reads as one.
  const joined: Turn[] = []
  for (const m of turns) {
    const prev = joined.at(-1)
    if (prev && prev.role === m.role) prev.text = `${prev.text} ${m.text}`
    else joined.push({ ...m })
  }
  const at = joined.findLastIndex((m) => m.role === 'assistant' && words(m.text).length >= 30)
  // A reply that goes on from the one before, past a word of the person's in between (« de pilotage. Je… »).
  const before = at >= 2 && /^[\p{Ll}]/u.test(joined[at].text.trim()) && joined[at - 2].role === 'assistant' ? `${joined[at - 2].text.trim()} ` : ''
  const people = joined.filter((m) => m.role === 'user').map((m) => clean(m.text)).filter((t) => words(t).length >= 3)
  const message = at >= 0 ? `${before}${joined[at].text.trim()}`.slice(0, 2400) : people.join(' ').slice(0, 2400)
  return { message: message || clean(ask), userWords: clean(ask).slice(0, 300), context: contextOf(people.map((t) => (t.length > 300 ? `${t.slice(0, 299)}…` : t))), writtenBy: 'weevils-fallback' }
}

/** A brief from a whole chat: the model's within `ms`, else one put together by hand. */
export async function briefOfChat(turns: readonly Turn[], ask: string, app: string, write: ((prompt: string, schema: object, ms: number) => Promise<string>) | undefined, ms: number, log: (line: string) => void): Promise<Brief> {
  if (write) {
    const t0 = Date.now()
    try {
      const answer = await Promise.race([write(briefPrompt(turns, app), BRIEF_SCHEMA, ms), new Promise<never>((_, no) => setTimeout(() => no(new Error(`no brief within ${ms} ms`)), ms).unref?.())]) // i18n-ignore: log
      const b = briefFromModel(answer)
      log(`[connector] brief written in ${Date.now() - t0} ms${b ? '' : ': not usable, put together by hand'}`) // i18n-ignore: log
      if (b) return b
    } catch (e) {
      log(`[connector] brief: ${(e as Error).message}: put together by hand`) // i18n-ignore: log
    }
  }
  return briefByHand(turns, ask)
}
