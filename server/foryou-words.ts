// A result card's words, in plain human language (17 Dec, the owner: « des fois il y a des trucs, on comprend rien, c'est
// des vieux trucs de back-end »). Every result of work in For you and in weevboss's « new results » (shared/results.ts:
// a session's closing report, a picture or clip an agent showed, a post) is read once by a light model, which writes
// what a person reads on the card: a short headline (what was done, or found, or what blocks) and at most one sentence
// (why it matters to them), with no engineering words in it (commit ids, branches, paths, « landed », « bundle », test
// counts, « read-only check », « not checked » notes). It also says when there is nothing to see (an automation that
// found no new mail, a check that changed nothing): that card is not shown.
//
// The words are kept on the stored card with a fingerprint of what they were written from: a card rewritten in place
// (a session's next turn, a post that follows something) is read again; until then, and when the model fails, the card
// keeps its own words, cleaned as before (shared/foryou-format.ts postParts). One call at a time, in the background,
// never on the read path; a useless answer is tried again a few times, later.
import crypto from 'node:crypto'
import { internalFeedUpdate } from '../shared/feed-text.ts'

/** What the model wrote for a card. src: the fingerprint of the words it read. */
export interface CardWords {
  head?: string
  line?: string
  how?: string
  topic?: string
  /** Nothing to see: no change, nothing found that matters. */
  quiet?: boolean
  /** A change the person will notice and can use now: its headline may carry the app's signature colour. */
  glow?: boolean
  src: string
  tries?: number
  at?: number
}

/** Tries before a card keeps its own words for good (until it is rewritten). */
export const WORD_TRIES = 3
/** How far back cards are read (older ones are history: as they were). */
export const WORD_DAYS = 3
export const HEAD_MAX = 90
export const LINE_MAX = 140

/** The prompt's version: raised when its rules change, so recent cards are read again under them. */
export const WORDS_VERSION = 2

/** The fingerprint of what a card's words are written from (and under which rules). */
export function wordsKey(source: string): string {
  return crypto.createHash('sha1').update(`${WORDS_VERSION}\n${source}`).digest('hex').slice(0, 12)
}

// Engineering words a card never says, even when a model lets one through: the answer is refused and tried again.
const JARGON = /\b(?:commit(?:s|ted)?|(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}|branch(?:es)?|worktree|bundle|landed|land(?:s|ing)? on|rebase[ds]?|cherry-pick|merge[ds]?|origin\/|push(?:ed|es|ing)?|VPS|deploy(?:ed|ing|s)?|vitest|typecheck|lint|tsc|npm|pnpm|\.tsx?\b|\.md\b|\/home\/|~\/|weevilsd|systemd|rebuild|read-only|not checked|PR #?\d+|pull request|stack trace|endpoint|API route|localhost|127\.0\.0\.1)\b/i // i18n-ignore: detection, never shown

/** One of the model's two fields, kept only if it reads as a person would say it. */
function clean(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return ''
  let s = raw.replace(/\s+/g, ' ').replace(/`([^`]*)`/g, '$1').trim()
  const wrapped = /^(["“«'])\s*([\s\S]*?)\s*(["”»'])$/u.exec(s)
  if (wrapped) s = wrapped[2]
  if (!s || s.length > max + 20) return ''
  if (/(?:\.\.\.|…)$/u.test(s) || JARGON.test(s) || internalFeedUpdate(s)) return ''
  return s
}

/** The model's answer, read: null when it is not usable (then the card keeps its words and it is tried again). */
export function parseCardWords(raw: string): Omit<CardWords, 'src'> | null {
  const json = /\{[\s\S]*\}/.exec(raw ?? '')?.[0]
  if (!json) return null
  let o: Record<string, unknown>
  try { o = JSON.parse(json) as Record<string, unknown> } catch { return null }
  if (o.quiet === true) return { quiet: true }
  const head = clean(o.headline, HEAD_MAX).replace(/[.。]$/u, '')
  if (head.length < 8 || head.split(' ').length < 2) return null
  const line = clean(o.sentence, LINE_MAX)
  const how = clean(o.how, LINE_MAX)
  const topic = clean(o.topic, HEAD_MAX)
  // The sentence only when it adds something the headline does not already say.
  const same = line && line.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').startsWith(head.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''))
  return { head, ...(topic ? { topic } : {}), ...(how && how !== head && how !== topic ? { how } : {}), ...(line && !same ? { line } : {}), ...(o.glow === true ? { glow: true } : {}) }
}

/** What the model reads for a card: who it is from, what was asked, and its words. */
export function wordsSource(c: { project?: string; asked?: string; title?: string; text?: string; body?: string; kind: string; media?: number; link?: string }): string {
  const what = c.kind === 'session' ? 'the closing report of a coding agent' : c.media ? `a post with ${c.media} picture${c.media > 1 ? 's' : ''} or clip an agent showed` : 'a post an agent wrote' // i18n-ignore: model context, never shown
  return [
    `From: ${c.project || 'their projects'} (${what})`, // i18n-ignore
    c.asked ? `What the person had asked: ${c.asked}` : '', // i18n-ignore
    c.title ? `Title: ${c.title}` : '', // i18n-ignore
    c.text ? `Words: ${c.text}` : '', // i18n-ignore
    c.body && c.body !== c.text ? `Full report:\n${c.body.slice(0, 3000)}` : '', // i18n-ignore
    c.link ? `It links to a page or site.` : '', // i18n-ignore
  ].filter(Boolean).join('\n')
}
