// What a finished turn said, in one line. Agents end their work on the report shape they are asked for
// (server/i18n/readable-replies.ts): a bold headline (« **Done:** prices are in the table »), a few short lines,
// then « **Needs you:** … » only when something truly waits for the person. Three readers share these rules: an
// automation's page (how its last run went), the side bar (one row per automation, with what came out), and a
// finished session whose last word still asks something. Pure, tested in run-line.test.ts.

/** Markdown marks away (bold, code, links, headings, list dashes), the words kept, line breaks kept. */
function unmark(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]\n[]{1,300})\]\((?:https?:\/\/|\/)[^)\s]+\)/g, '$1')
    .replace(/\*\*|__|`/g, '')
    .replace(/(^|[\s(«“"])\*(\S[^*\n]*?\S|\S)\*(?=[\s.,;:!?)»”"]|$)/g, '$1$2')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*(?:[-*•]|\d+[.)])[ \t]+/gm, '')
    .replace(/[ \t]+/g, ' ')
}

/** A dot after one of these is not the end of a sentence (« e.g. Shoes », « vs. Hats »). */
const ABBREVIATION = /(?:^|[\s(])(?:e\.g|i\.e|etc|vs|cf|approx|ex|no|nos|p|pp|mr|mrs|ms|dr|st|m|mme|mlle)\.$/i

/** Where the first sentence of one line ends (the index after its closing mark), or -1 when it never does. */
function sentenceEnd(line: string): number {
  const re = /[.!?…]+["”»')\]]*/g
  for (let m = re.exec(line); m; m = re.exec(line)) {
    const end = m.index + m[0].length
    const after = line.slice(end)
    // The end of the line, or a gap then a new start (a capital, a digit, a quote): never « v2. then », « 3.5 ».
    if (after && !/^\s+[^\s\p{Ll}]/u.test(after)) continue
    if (m[0].startsWith('.') && ABBREVIATION.test(line.slice(0, m.index + 1))) continue
    return end
  }
  return -1
}

/**
 * The first whole sentence of a text, as plain words. A text given on one line (a run's stored note: the message with
 * its line breaks folded, so its list reads « … spent. - **Why:** … ») is read the same way. When the text was cut
 * before its first sentence ended (it ends with « … »), the whole words that are there, then « … »: never half a word.
 */
export function firstSentence(text: string): string {
  // Runs of blanks folded first: nothing below then looks twice at a long one.
  let src = text.replace(/[ \t]+/g, ' ').trim()
  // One line holding a folded list: each « - **Label** … » or « - Capital… » was a line of its own.
  if (!src.includes('\n')) src = src.replace(/\s+[-•]\s+(?=\*\*|__|\p{Lu})/gu, '\n')
  const cut = /(?:…|\.{3})\s*$/.test(src)
  // Cut inside a link: its words stay, its half address goes.
  if (cut) src = src.replace(/\[([^\]\n]*)\]\([^)\s]*$/, '$1…').replace(/\[([^\]\n]*)$/, '$1')
  const lines = unmark(src).split('\n').map((l) => l.trim()).filter(Boolean)
  const first = lines[0] ?? ''
  if (!first) return ''
  const body = cut && lines.length === 1 ? first.replace(/(?:…|\.{3})\s*$/, '') : first
  const end = sentenceEnd(body)
  if (end >= 0) return body.slice(0, end).trim()
  // No closing mark. A line of its own is whole (a headline, a list item); a cut text keeps its whole words only.
  if (!(cut && lines.length === 1)) return body.replace(/\s*[:;,–-]+$/, '').trim()
  const words = body.replace(/\s*\S*$/, '').replace(/[\s,;:–-]+$/, '')
  return words ? `${words}…` : ''
}

/** The label a report's headline opens with when all went well (« Done: », « **Fait :** », « Finished. »…). */
const DONE_LABEL = /^\s*(?:\*\*|__)?\s*(?:✅\s*)?(?:all done|done|finished|fait|c['’]est fait|terminé|fini)(?:\*\*|__)?\s*(?:[:.!]|\s[—–-])\s*(?:\*\*|__)?\s*/iu

/** Words without their opening « Done » label (empty when they were only the label); unchanged when there is none. */
export function withoutDone(s: string): string {
  const bare = s.replace(DONE_LABEL, '')
  return bare === s ? s : bare.charAt(0).toLocaleUpperCase() + bare.slice(1)
}

/**
 * How a run went, in one sentence: the first whole sentence of its last message, without the formatting marks, and
 * without the « Done: » label when the run went well (`ok`, the default). Any other label stays, as plain words
 * (« Stopped: … », « Skipped: … »): it is the news.
 */
export function runLine(text: string, ok = true): string {
  const sentence = firstSentence(text.replace(/^\s*\[harness[^\]]*\]\s*/i, ''))
  if (!ok) return sentence
  // The check beside the line already says it went well.
  const bare = withoutDone(sentence)
  return bare.trim() ? bare : sentence
}

const B = String.raw`(?:\*\*|__)`
const W = String.raw`(?:needs you|[àa] toi)` // i18n-ignore: words read in an agent's message, never shown
/** Blanks inside a label: French puts a (narrow) no-break space before its colon. */
const G = String.raw`[ \t  ]*`
// At the start of a line (after a heading or a list mark): the label with its colon, bold or not; or the bold label
// closed by a dash or alone on its line; or a heading that is the label alone. Never « Needs your … », « À toi de … ».
const NEEDS_LABEL = new RegExp(
  String.raw`(?:^|\n)[ \t]*(?:(?:#{1,6}[ \t]+)?(?:[-*•][ \t]+)?(?:${B}${G}${W}${G}(?::${G}${B}|${B}${G}:|${B}${G}[—–-](?=\s)|${B}(?=[ \t]*(?:\n|$)))|${W}${G}:)|#{1,6}[ \t]+${W}(?=[ \t]*(?:\n|$)))[ \t]*([^\n]*)`,
  'giu',
)
// Anywhere in a line (a sentence before it, or a note with its line breaks folded): only the bold label with its colon.
const NEEDS_INLINE = new RegExp(String.raw`${B}${G}${W}${G}(?::${G}${B}|${B}${G}:)[ \t]*([^\n]*)`, 'giu')
/** « Needs you: nothing. », « À toi : rien pour l’instant. »: the line is there, and it asks nothing. */
const NOTHING_TAIL = String.raw`(?:right now|for now|now|today|tonight|yet|else|more|new|at (?:the moment|this time)|this (?:run|time|round|week)|(?:is |are )?(?:needed|required)|(?:a?waits?|(?:is |are )?(?:waiting|pending))(?:\s[^.!?]*)?|from you|on your (?:side|end)|to \p{L}+(?:\s[^.!?]*)?|pour l['’]instant|pour le moment|du tout|cette fois|de ton côté|d['’]autre|de plus|à \p{L}+(?:\s[^.!?]*)?|requise?|nécessaire|n['’]attend(?:\s[^.!?]*)?|en attente(?:\s[^.!?]*)?)` // i18n-ignore: words read in an agent's message, never shown
const NOTHING = new RegExp( // i18n-ignore: words read in an agent's message, never shown
  String.raw`^(?:(?:nothing|none|nope|n\/a|na|rien|aucune?(?: action)?|no(?: actions?| decisions?)?|non|ras|all good|pas besoin de toi)(?![-\p{L}])((?:\s+${NOTHING_TAIL})*)\s*([.!,;:—–-]|$)\s*|[^\p{L}\p{N}]*$)`,
  'iu',
)
/** « Nothing for now, but … », « Rien à valider, sauf … »: something is asked after all. */
const BUT = /\b(?:but|except|unless|however|though|mais|sauf|cependant|par contre|en revanche)\b/iu

/** The whole « Needs you: » line of a message, as plain words on one line; null when there is none or it asks nothing. */
export function needsText(text: string): string | null {
  const body = text.replace(/```[\s\S]*?```/g, ' ')
  const hit = [...body.matchAll(NEEDS_LABEL), ...body.matchAll(NEEDS_INLINE)].sort((a, b) => a.index - b.index).at(-1)
  if (!hit) return null
  // The label alone on its line: what it asks is the next line that says something (the first item of its list).
  const rest = hit[1].trim() ? hit[1] : (body.slice(hit.index + hit[0].length).split('\n').find((l) => l.trim()) ?? '')
  const said = unmark(rest).replace(/\s+/g, ' ').trim()
  if (!said) return null
  const none = NOTHING.exec(said)
  if (none) {
    const after = said.slice(none[0].length)
    const turns = /[,;:—–-]/.test(none[2] ?? '') && BUT.test(after.split(/\s+/).slice(0, 2).join(' '))
    if (!turns && !BUT.test(none[1] ?? '')) return null
  }
  return said
}

const capital = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1)

/**
 * What a message's « Needs you: » line asks, as one plain sentence; null when the message has no such line, or when
 * the line says nothing is needed. The last one in the message counts. Read on the whole message, or on a note with
 * its line breaks folded (then the label is found by its bold marks).
 */
export function needsLine(text: string): string | null {
  const said = needsText(text)
  return said ? capital(firstSentence(said) || said) : null
}

// What makes a « Needs you: » line a real question, one only the person can answer and that is still open (2026-11-30:
// the side bar wore a « ? » for every trailing note, nudge and offer, and the owner was fed up with it). Read on the
// line's own words, deterministic, no model call: a row is drawn at once and never waits for a verdict.
// i18n-ignore-start: words read in an agent's message, never shown
/** It asks: a question mark, or the words of a choice or a go. */
const ASKS = /\?|^which\b|\b(?:(?:say|tell me|decide|choose|pick|know) which|which (?:one|of)|either\b.*\bor|whether|pick|choose|decide|answer|approve|approval|yes or no|your (?:go|call|ok|okay|approval|green light)|a go\b|go-ahead|(?:tap|say|reply)\s+["“«]?(?:yes|no|go)\b)|\b(?:lequel|laquelle|lesquel(?:le)?s|oui ou non|choisis|choisir|choisissez|décide|tranche|valide[sz]?|ton (?:feu vert|accord|go)|soit\b.*\bsoit\b)/iu
/** What only the person can decide, whatever the phrasing: money, publishing outside, deleting for good. */
const STAKES = new RegExp(
  [
    String.raw`[$€£]\s?\d|\d\s?(?:[$€£]|dollars?|euros?)`, // i18n-ignore
    String.raw`\b(?:spend|spending|pay|paid|buy|purchase|subscri\w*|billing|invoice|pricing|budget|credits?|upgrade to|bigger (?:plan|tier)|domain name)\b`, // i18n-ignore
    String.raw`\b(?:publish\w*|release|launch|tweet|announce|go live|make (?:it |this )?public|public (?:repo|page|site|post)|npm|newsletter|press|post (?:it|this|them|on|to)\b|send (?:it |this )?to (?:\w+ )?(?:customers|users|clients|subscribers|list))`, // i18n-ignore
    String.raw`\b(?:delete|deleting|wipe|erase|destroy|drop (?:the )?(?:table|database|db)|for good|permanently|irreversible|can['’]?t be undone|cannot be undone|force[- ]push)\b`, // i18n-ignore
    String.raw`\b(?:dépense\w*|payer|payant|acheter|abonnement|budget|coût\w*|crédits?|publier|publication|mettre en ligne|rendre public|annonce\w*|supprimer|effacer|irréversible|définitivement)`, // i18n-ignore
  ].join('|'),
  'iu',
)
/** The whole line is not a question: it says nothing is asked, or the question lives elsewhere (a For you card, another session). */
const ASKED_ELSEWHERE = new RegExp(
  [
    String.raw`^(?:nothing|none|no action|rien|aucune?|pas besoin)\b`, // i18n-ignore
    String.raw`\b(?:for you|feed|decision card|decision sheet|build it (?:link|button)|pour toi)\b`, // i18n-ignore
    String.raw`\b(?:another|the other|une autre|l['’]autre) session\b`, // i18n-ignore
  ].join('|'),
  'iu',
)
/** This sentence is no question: it waits for something else first, sends to a sign-in, or asks for a try. */
const NOT_A_QUESTION = new RegExp(
  [
    String.raw`^(?:once|dès que|une fois que)\b`, // i18n-ignore
    String.raw`\b(?:tell me|let me know|dis-moi|préviens-moi)\s+(?:when|once|after|quand|dès|une fois)`, // i18n-ignore
    String.raw`\bwhen [^,.?]{1,30}?\s(?:has|have|'ve) (?:signed|logged|done|finished|tapped|approved|opened|clicked|installed|set|checked)\b`, // i18n-ignore
    String.raw`\b(?:sign(?:ed)? (?:back )?in|log(?:ged)? in|signs? in|tap the link|open the (?:link|email)|click the link|se connecter|connecte-toi|reconnecte)\b`, // i18n-ignore
    String.raw`^(?:try|test|check|have a look|look at|essaie|teste|vérifie|regarde)\b`, // i18n-ignore
  ].join('|'),
  'iu',
)
/** Not the person's to settle unless something above is at stake: an offer, a nudge, a technical step the agent owns. */
const AGENTS_OWN = new RegExp(
  [
    String.raw`\b(?:want me to|shall i|should i (?:go ahead|proceed|continue|start|also)|if you(?:['’]d)? (?:want|like|prefer|wish)|if needed|say the word|happy to|feel free|i can (?:also )?(?:do|add|make|run|fix|look)|ready to (?:merge|go|ship)|ok to (?:proceed|continue|go))\b`, // i18n-ignore
    String.raw`\b(?:merge|merging|rebase|restart|reload|reopen|refresh|redeploy|rebuild|re-run|rerun|tests?|lint|branch(?:es)?|pull request|commit|curl|api call|permission|allow(?:ed)?|dependenc\w+|refactor|cache|port|migration|stash)\b`, // i18n-ignore
    String.raw`\b(?:je (?:lance|peux|continue|merge|fais|relance|redémarre)|tu veux que je|veux-tu que je|si tu veux|on y va|je m['’]y mets|redémarre|relance|recharge|fusionne)`, // i18n-ignore
  ].join('|'),
  'iu',
)
/** A report that says its question was already settled, or overtaken by a later request. */
const ANSWERED = /\b(?:superseded|overtaken|already (?:answered|decided|settled|done|chosen)|no longer (?:needed|relevant|open)|déjà (?:répondu|tranché|réglé|décidé)|remplacée? par)\b/iu
/** Keep it or undo it: a choice on something already done in the person's name (archived, moved, changed). */
const KEEP_OR_UNDO = /\b(?:confirm|keep|garde[rsz]?|confirme[rsz]?)\b.*\b(?:or|ou)\b.*\b(?:revert\w*|revers\w*|undo(?:ne)?|roll(?:ed)? back|annul\w*|défai\w*)/iu
// i18n-ignore-end

/** One sentence of a « Needs you: » line that really asks the person: not a note, a nudge, an offer or a technical step. */
export function realQuestion(sentence: string): boolean {
  // A question mark in quotes (« the '?' marks ») is a word, not a question.
  const s = sentence.replace(/['"‘“«]\s*\?\s*['"’”»]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!s || NOT_A_QUESTION.test(s)) return false
  const stakes = STAKES.test(s)
  // « If … » with no question mark: a note on what would happen, unless something is at stake.
  if (/^(?:if|si)\b/iu.test(s) && !/\?/.test(s) && !stakes) return false
  if (!ASKS.test(s) && !(stakes && /\b(?:or|ok|okay|otherwise|ou|sinon)\b/iu.test(s))) return false
  return stakes || !AGENTS_OWN.test(s)
}

/**
 * The real open question a finished message leaves the person, as one plain sentence (the first one that asks);
 * null when its « Needs you: » line asks nothing real: a note, a nudge, an offer, a step the agent owns, or a question
 * already put elsewhere (a For you card, another session).
 */
export function openQuestion(text: string): string | null {
  const said = needsText(text)
  if (!said || ASKED_ELSEWHERE.test(said)) return null
  const asking = said.split(/(?<=[.!?…])\s+(?=\S)/).map((x) => x.replace(/^(?:also|and|plus|aussi|et)\b[,\s]*/iu, '').trim()).find(realQuestion)
  return asking ? capital(asking) : null
}

/**
 * A request's report (the sentence or two its judge wrote on what came back, server/boss-ledger.ts) that leaves the
 * person a real decision of their own, still open: money, publishing, deleting, a choice between options, keeping or
 * undoing what was done in their name. Not a restart, a sign-in, a try on a device, a technical step the agent owns,
 * or a question the report itself says is settled or overtaken (2026-12-02: the requests page said « needs you » for
 * nearly every request). Deterministic, read on the words alone.
 */
export function decisionLeft(report: string | undefined): boolean {
  const s = (report ?? '').replace(/\s+/g, ' ').trim()
  if (!s || ANSWERED.test(s)) return false
  return s.split(/(?<=[.!?…;])\s+(?=\S)/).some((x) => realQuestion(x) || (KEEP_OR_UNDO.test(x) && !NOT_A_QUESTION.test(x)))
}
