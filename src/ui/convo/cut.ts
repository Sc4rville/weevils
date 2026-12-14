// The part of a reply to show when only some of its characters are revealed (docs/conversation-life.md, « words »).
// A reveal that stops anywhere makes markdown jump: « **bo » shows two stars, then turns bold; a table's first row is a
// paragraph, then a table. So the cut is never anywhere: it stops between words, never inside what only reads whole
// (a code block, a table, a link, a `command`, a chip), and what is open at the cut (bold, italic) is closed.

/** What to show of `text` when `upTo` characters are revealed. `whole`: nothing more will be added to `text`
 *  (a finished message); false while it is still being written (what follows its end is unknown). */
export function shownText(text: string, upTo: number, whole: boolean): string {
  if (upTo >= text.length) return whole ? text : text.slice(0, wordEnd(text, text.length))
  return text.slice(0, wordEnd(text, Math.max(0, Math.floor(upTo))))
}

/** The end of the last whole word at or before `n`. */
function wordEnd(text: string, n: number): number {
  if (n >= text.length || /\s/.test(text[n])) return n
  let k = n
  while (k > 0 && !/\s/.test(text[k - 1])) k--
  return k
}
