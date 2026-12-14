// The part of a reply to show when only some of its characters are revealed (docs/conversation-life.md, « words »).
// A reveal that stops anywhere makes markdown jump: « **bo » shows two stars, then turns bold; a table's first row is a
// paragraph, then a table; « # » is a paragraph, then a heading. So the cut is never anywhere:
// - between words, never inside one;
// - never inside what only reads whole: a code block, a fold, a table, a drawn flow, a link, a `command`, a chip, the
//   bold label a line starts with. Those show whole once reached, or not yet;
// - a block's mark (« # », « - », « 1. », « > ») never shows alone;
// - bold or italic open at the cut is closed, the way the reader (md.ts) will read it once whole.
// Pure, and cheap: it runs at each paint of a reply being written.
import { EMPH, FENCE, FOLD, TABLE_SEP } from '../md'
import { flowParagraph } from '../diagram'

/** What to show of `text` when `upTo` characters are revealed. `whole`: nothing more will be added to `text`
 *  (a finished message); false while it is still being written (what follows its end is unknown). */
export function shownText(text: string, upTo: number, whole: boolean): string {
  if (whole && upTo >= text.length) return text
  const at = place(text, upTo, whole)
  if (at.k <= 0) return ''
  const head = text.slice(0, at.k)
  return at.line ? head + closers(text, at.line, at.k, whole) : head
}

/** How many characters of `text` shownText really shows (before what it adds to close an emphasis): where a reply
 *  that takes over from this one carries on. */
export function shownUpTo(text: string, upTo: number, whole: boolean): number {
  if (whole && upTo >= text.length) return text.length
  return Math.max(0, place(text, upTo, whole).k)
}

const place = (text: string, upTo: number, whole: boolean) =>
  cutAt(text, linesOf(text), Math.max(0, Math.min(Math.floor(upTo), text.length)), whole)

type Line = { s: number; e: number; /** A line break follows it in the text. */ nl: boolean }

// One text is cut many times in a row (each paint of its reveal): its lines are read once.
let memo: { text: string; lines: Line[] } | null = null
function linesOf(text: string): Line[] {
  if (memo?.text === text) return memo.lines
  const lines: Line[] = []
  let s = 0
  for (;;) {
    const e = text.indexOf('\n', s)
    if (e < 0) { lines.push({ s, e: text.length, nl: false }); break }
    lines.push({ s, e: text[e - 1] === '\r' ? e - 1 : e, nl: true })
    s = e + 1
  }
  memo = { text, lines }
  return lines
}

const MARK_ALONE = /^\s*(?:#{1,6}|[-*+•]|\d{1,3}[.)]|>)?\s*$/
const ARROW = /→|->|=>|⟶/
const SEP_SO_FAR = /^[\s|:-]*$/
/** A word this long (an address) shows whole as soon as the reveal reaches it: it would stall the line otherwise. */
const LONG_WORD = 24

/** Where the shown part ends (`k`), and the line that end is in when it is cut mid-line (its emphasis may need closing). */
function cutAt(text: string, lines: Line[], n: number, whole: boolean): { k: number; line?: Line } {
  const str = (l: Line) => text.slice(l.s, l.e)
  const blank = (i: number) => !str(lines[i]).trim()
  /** The end of what is shown when nothing of line i shows yet: the end of the last line before it that has words. */
  const before = (i: number) => {
    let j = i - 1
    while (j >= 0 && blank(j)) j--
    return j < 0 ? 0 : lines[j].e
  }
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    const line = str(l)
    const known = l.nl || whole // nothing more will be added to this line
    // --- What only reads whole, from line i to line j: shown in one piece as soon as the reveal reaches it, once the
    // text holds all of it (`ended`); until then nothing of it shows.
    let j = -1
    let ended = false
    const fence = FENCE.exec(line)
    const fold = fence ? null : FOLD.exec(line)
    if (fence) {
      j = i + 1
      while (j < lines.length && !str(lines[j]).trim().startsWith(fence[1])) j++
      ended = j < lines.length || whole
      j = Math.min(j, lines.length - 1)
    } else if (fold && fold[1]) {
      j = i + 1
      while (j < lines.length && !(FOLD.test(str(lines[j])) && !FOLD.exec(str(lines[j]))![1])) j++
      ended = (j < lines.length && (lines[j].nl || whole)) || whole
      j = Math.min(j, lines.length - 1)
    } else if (line.includes('|') && line.trim()) {
      const next = lines[i + 1]
      if (!next) {
        // The line under it is not written yet: this may be a table's head.
        if (!whole) j = i
      } else if (TABLE_SEP.test(str(next)) && str(next).includes('|')) {
        j = i + 1
        while (j + 1 < lines.length && str(lines[j + 1]).includes('|') && !blank(j + 1)) j++
        // A table ends where a line that is not one of its rows follows it, or with the text.
        ended = whole || (j + 1 < lines.length && lines[j + 1].nl)
      } else if (!whole && !next.nl && i + 1 === lines.length - 1 && SEP_SO_FAR.test(str(next))) {
        // The line under it is being written and may still become the rule of a table.
        j = i + 1
      }
    } else if (ARROW.test(line) && !/[*`[\]]/.test(line) && (i === 0 || blank(i - 1))) {
      // A paragraph that is only a flow (« A → B → C ») is drawn, not written (diagram.ts): whole, once it is one.
      let b = i
      while (b + 1 < lines.length && !blank(b + 1)) b++
      const over = whole || (b + 1 < lines.length && lines[b + 1].nl)
      const para = text.slice(l.s, lines[b].e)
      // Only once the paragraph is over: before that it is words like any other (a sentence with an arrow in it).
      if (over && flowParagraph(para)) { j = b; ended = true }
    }
    if (j >= 0) {
      if (ended && n > l.s) { i = j; continue }
      return { k: before(i) }
    }
    // --- A line of words.
    if (n > l.e || (n === l.e && known)) continue
    if (n <= l.s) return { k: before(i) }
    let k = wordCut(text, l, n, known)
    k = wholeOnly(line, l, k, known)
    // A bold label the line starts with (« **Next steps** », « **Note:** … ») is one piece: a line that is only that
    // reads as a small heading, so it is never shown before the reader can tell which it is.
    const lead = /^(\s*)\*\*(?=\S)/.exec(line)
    if (lead && k > l.s) {
      const close = line.indexOf('**', lead[0].length)
      if (close < 0) { if (!known) k = l.s }
      else {
        const rest = line.slice(close + 2)
        if (!known && /^[:\s]*$/.test(rest)) k = l.s
        else if (/^\s*:?\s*$/.test(rest)) k = l.e
        else {
          // Words follow the label: it shows with the first of them, or it would read as a heading for a moment.
          let w = close + 2
          while (w < line.length && /\s/.test(line[w])) w++
          while (w < line.length && !/\s/.test(line[w])) w++
          k = Math.max(k, l.s + w)
        }
      }
    }
    while (k > l.s && /\s/.test(text[k - 1])) k--
    if (MARK_ALONE.test(text.slice(l.s, k))) return { k: before(i) }
    return { k, line: l }
  }
  return { k: before(lines.length) }
}

/** The cut inside a line, between two words. */
function wordCut(text: string, l: Line, n: number, known: boolean): number {
  if (n >= l.e) return known ? l.e : backToSpace(text, l.s, l.e)
  if (/\s/.test(text[n])) return n
  const start = backToSpace(text, l.s, n)
  let end = n
  while (end < l.e && !/\s/.test(text[end])) end++
  // A long word that is whole in the text shows whole as soon as it is reached.
  if (end - start >= LONG_WORD && (end < l.e || known)) return end
  return start
}
const backToSpace = (text: string, from: number, n: number) => {
  let k = n
  while (k > from && !/\s/.test(text[k - 1])) k--
  return k
}

/** Pulls the cut back out of what only reads whole inside a line: a `command`, a link, a chip. */
function wholeOnly(line: string, l: Line, k: number, known: boolean): number {
  let rel = k - l.s
  if (rel <= 0) return k
  const inside = (re: RegExp) => {
    for (const m of line.matchAll(re)) {
      const a = m.index ?? 0
      if (a < rel && rel < a + m[0].length) rel = a
    }
  }
  inside(/\[\[[^\]\n]*\]\]/g)
  inside(/\[[^\]\n]*\]\([^)\s]*\)/g)
  inside(/`[^`\n]+`/g)
  if (!known) {
    // Still being written: what has opened and not closed yet may be one of them.
    // (A « [ » may still become a link until what follows its « ] » is known.)
    for (const re of [/\[\[[^\]\n]*$/, /\[[^\]\n]*(?:\](?:\([^)\s]*)?)?$/, /`[^`\n]*$/]) {
      const open = re.exec(line.replace(/`[^`\n]+`/g, (c) => ' '.repeat(c.length)))
      if (open && open.index < rel) rel = open.index
    }
  }
  return l.s + rel
}

/** The marks that close what is open at the cut (bold, italic), as md.ts will read the line once it is whole. */
function closers(text: string, l: Line, k: number, whole: boolean): string {
  if (k >= l.e) return ''
  const line = text.slice(l.s, l.e)
  const rel = k - l.s
  const known = l.nl || whole
  let out = ''
  // Written whole: an emphasis the reader finds on the line, with the cut inside it. One inside another: the inner first.
  const within = (s: string, at: number): boolean => {
    for (const m of s.matchAll(EMPH)) {
      const a = m.index ?? 0
      if (m[1] || !(a < at && at < a + m[0].length)) continue
      const mark = m[2] !== undefined ? '**' : m[3] !== undefined ? '__' : m[4] !== undefined ? '*' : '_'
      const inner = (m[2] ?? m[3] ?? m[4] ?? m[5])!
      if (at - a <= mark.length || at > a + mark.length + inner.length) return false
      within(inner, at - a - mark.length)
      out += out ? `\u2060${mark}` : mark
      return true
    }
    return false
  }
  within(line, rel)
  const shown = line.slice(0, rel)
  // Two closings in a row, or one right after a star of the text, would be read as one run: a word joiner keeps them apart.
  const joined = (have: string, mark: string) => (/[*_]$/.test(have) ? `\u2060${mark}` : mark)
  if (out && /[*_]$/.test(shown)) out = `\u2060${out}`
  if (known) return out
  // Still being written: whatever the shown part opened and the line has not closed yet is closed too, the innermost
  // first (a single mark before a double one), as it will most likely read once written.
  let all = out
  for (let round = 0; round < 3; round++) {
    const have = shown + all
    const next = ['*', '_', '**', '__'].find((mark) => {
      const tried = have + joined(have, mark)
      for (const m of tried.matchAll(EMPH)) {
        if (!m[1] && (m.index ?? 0) + m[0].length === tried.length && m[0].length > 2 * mark.length + 1) return true
      }
      return false
    })
    if (!next) break
    all += joined(have, next)
  }
  return all
}
