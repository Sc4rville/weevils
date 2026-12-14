// What a talk's model writes, read while it is written (docs/talks.md « How the team answers »). The model writes
// its answer as plain light markdown, then a small tail the person never sees:
//
//   Billing is fixed, so the **Mac bench** can run again.
//   [[action: Run the Mac CI on main now]]
//
// The tail is a few tags between double brackets: [[action: …]] (the one concrete action it proposes, as the person
// would ask it), [[go]] (the person just agreed to the action on the table), [[session: <id>]] (a session already on
// it: the talk goes on there), [[boss]] (weevboss should take it). The words end where the first « [[ » begins, so
// cutting them from a stream is one indexOf, and a half-written tag never leaves.
//
// Every guard here is a pure function of the text so far, and what it shows only ever grows: what was shown stays as
// it was (the app's reply carries on from its draft word for word), the end alone may still be cut.

/** The machine tail of an answer. */
export interface Tail { action: string; go: boolean; exit: 'none' | 'session' | 'boss'; session: string }
/** An answer as the talk keeps it: the line the person reads, and the tail. */
export interface Reply extends Tail { line: string }

const TAIL = '[['
/** Emoji never belong in a talk: dropped as they come (text symbols like → or © stay). */
const EMOJI = /[\p{Emoji_Presentation}\u{FE0F}\u{200D}]/gu
const GREETS = ['hey', 'hi', 'hello', 'hiya', 'yo', 'salut', 'coucou', 'bonjour', 'bonsoir'] // i18n-ignore: detection vocabulary
const GREET_WORD = new RegExp(`^(?:${GREETS.join('|')})(?!\\p{L})`, 'iu')
/** « Hey Sam, … », « Hi! », « Salut Sam — … »: the greeting word, a few words at most, then punctuation. */
const GREETING = new RegExp(`^(?:${GREETS.join('|')})(?!\\p{L})[^,.!?:;—–\\-\\n]{0,24}[,.!?:;—–-]+\\s*`, 'iu')
const GREET_STOP = /[,.!?:;—–\-\n]/

/** The words of an answer, without its tail: up to the first « [[ »; a lone « [ » at the end may be half of one. */
export function wordsOf(raw: string): string {
  const text = String(raw ?? '')
  const i = text.indexOf(TAIL)
  const w = i >= 0 ? text.slice(0, i) : text
  return i < 0 && w.endsWith('[') ? w.slice(0, -1) : w
}

const plain = (s: string) => s.replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim()

/** The tail's tags, read strictly: an unknown tag, an unclosed one or a second action is ignored. */
export function parseTail(raw: string): Tail {
  const text = String(raw ?? '')
  const i = text.indexOf(TAIL)
  const out: Tail = { action: '', go: false, exit: 'none', session: '' }
  if (i < 0) return out
  for (const m of text.slice(i).matchAll(/\[\[\s*([a-z]+)\s*(?::\s*([^[\]\n]*))?\]\]/gi)) {
    const key = m[1].toLowerCase()
    const value = (m[2] ?? '').trim()
    const no = /^(?:no|none|false|0)$/i.test(value)
    if (key === 'action' && !out.action && value && !no) out.action = plain(value)
    else if (key === 'go') out.go ||= !no
    else if (key === 'session' && value && !no && out.exit === 'none') { out.exit = 'session'; out.session = value.split(/\s+/)[0] }
    else if (key === 'boss' && !no && out.exit === 'none') out.exit = 'boss'
    else if (key === 'exit' && out.exit === 'none') {
      const [what, id] = value.split(/\s+/)
      if (what === 'boss') out.exit = 'boss'
      else if (what === 'session' && id) { out.exit = 'session'; out.session = id }
    }
  }
  return out
}

/** The start of a line without its greeting. null: not decided yet (the words so far may still become one). */
function ungreeted(w: string, final: boolean): string | null {
  const m = GREETING.exec(w)
  if (m) {
    // Its punctuation or the space after it may still grow: wait for the first word that follows.
    if (!final && m[0].length === w.length) return null
    return w.slice(m[0].length)
  }
  if (final) return w
  const low = w.toLowerCase()
  if (GREETS.some((g) => g.startsWith(low))) return null
  if (GREET_WORD.test(w)) {
    const rest = w.replace(GREET_WORD, '')
    if (rest.length <= 24 && !GREET_STOP.test(rest)) return null
  }
  return w
}

/** Sentences of a text. A sentence ends on . ! ? … followed by a line break, or by a space and something that is not
 *  a lowercase letter or more punctuation (« 5 Dec. after the test », « le 5 déc. : », « v2.1 », « talks.md » go on).
 *  done: the finished ones, each with the space after it; open: what is still being written (nothing once final). */
export function sentences(w: string, final: boolean): { done: string[]; open: string } {
  const done: string[] = []
  let from = 0
  const END = /[.!?…]+["”»)\]*_]*/g
  for (let m = END.exec(w); m; m = END.exec(w)) {
    const stop = m.index + m[0].length
    const space = /^\s+/.exec(w.slice(stop))?.[0] ?? ''
    const next = w[stop + space.length]
    if (next === undefined) {
      // The end of the text so far: a sentence's end only once nothing more comes.
      if (!final) break
    } else if (!space) continue
    else if (!space.includes('\n') && /[\p{Ll},;:)\]—–-]/u.test(next)) continue
    done.push(w.slice(from, stop + space.length))
    from = stop + space.length
    END.lastIndex = from
  }
  const rest = w.slice(from)
  if (final && rest.trim()) return { done: [...done, rest], open: '' }
  return { done, open: final ? '' : rest }
}

const asks = (sentence: string) => /\?[.!?…"”»)\]*_]*\s*$/.test(sentence)

/**
 * The line of an answer as it may be shown now, from all the model wrote so far: its tail cut, no emoji, no greeting
 * and no name opening it, `max` sentences at most, one question at most (a second one is left out, what follows it
 * stays), `limit` characters at most. final: the answer is whole. While it is being written, a sentence shows word by
 * word until the first question was asked; after it, each sentence waits until it is whole (it may be a second
 * question, which never shows).
 */
export function spokenLine(raw: string, o: { max?: number; limit?: number; final?: boolean } = {}): string {
  const final = o.final !== false
  const max = o.max ?? 5
  let w = wordsOf(raw).replace(EMOJI, '').replace(/\r/g, '').replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/^\s+/, '')
  // Quotes around the whole line are not part of it.
  const quoted = /^["“«]/.test(w)
  if (quoted) w = w.replace(/^["“«]\s*/, '')
  for (let k = 0; k < 2; k++) {
    const g = ungreeted(w, final)
    if (g === null) return ''
    w = g
  }
  w = w.replace(/\n{3,}/g, '\n\n').replace(/[^\S\n]+/g, ' ')
  // Its first letter is a capital, whatever was cut before it.
  w = w.replace(/^([*_]*)(\p{Ll})/u, (_all, marks: string, c: string) => marks + c.toLocaleUpperCase())
  const { done, open } = sentences(w, final)
  let out = ''
  let count = 0
  let asked = false
  for (const s of done) {
    const q = asks(s)
    if (q && asked) continue
    if (count === max) break
    out += s
    count++
    asked ||= q
  }
  if (count < max && !asked) out += open
  const limit = (o.limit ?? 1600) - 1
  let cut = false
  if (out.length > limit) {
    const head = out.slice(0, limit)
    out = head.slice(0, Math.max(head.search(/\s\S*$/), 0)) || head
    cut = true
  }
  // A paragraph break at the very end waits for the words that follow it (often there are none: the tail comes next).
  if (!final) return out.replace(/\s*\n\s*$/, '')
  out = out.trimEnd()
  if (quoted) out = out.replace(/\s*["”»]$/, '')
  if (cut) out += '…'
  // Bold left open by a cut is closed, as the draft showed it.
  if ((out.match(/\*\*/g)?.length ?? 0) % 2) out += '**'
  return out
}

/** A whole answer, read: its line (the guards applied) and its tail. Plain words with no tail are the line. */
export function parseReply(raw: string, o: { max?: number; limit?: number } = {}): Reply {
  return { line: spokenLine(raw, { ...o, final: true }), ...parseTail(raw) }
}

/**
 * A telling as it may be shown while it is written: the headline on the first line, a blank line, then the text. No
 * emoji, no heading marks or bold around the headline (the card sets it bold itself), one blank line between the two,
 * `limit` characters at most.
 */
export function tellingDraft(raw: string, o: { limit?: number; final?: boolean } = {}): string {
  const final = o.final !== false
  let w = String(raw ?? '').replace(EMOJI, '').replace(/\r/g, '').replace(/^[\s#>]+/, '')
  const nl = w.indexOf('\n')
  let head = nl < 0 ? w : w.slice(0, nl)
  // A lone « * » at the end of the headline being written may be half of « ** ».
  if (nl < 0 && !final && head.endsWith('*') && !head.endsWith('**')) head = head.slice(0, -1)
  head = head.replace(/\*\*|__/g, '').replace(/^["“«]\s*/, '').replace(/[^\S\n]+/g, ' ')
  if (nl < 0) return final ? head.trim().replace(/\s*["”»]$/, '') : head.replace(/^\s+/, '')
  head = head.trim().replace(/\s*["”»]$/, '')
  let body = w.slice(nl).replace(/^\s+/, '').replace(/\n{3,}/g, '\n\n').replace(/[^\S\n]+/g, ' ')
  const limit = (o.limit ?? 1800) - 1
  let cut = false
  if (body.length > limit) {
    const top = body.slice(0, limit)
    body = top.slice(0, Math.max(top.search(/\s\S*$/), 0)) || top
    cut = true
  }
  if (!final) return body ? `${head}\n\n${body}` : `${head}\n\n`
  body = body.trimEnd()
  if (cut) body += '…'
  if ((body.match(/\*\*/g)?.length ?? 0) % 2) body += '**'
  return body ? `${head}\n\n${body}` : head
}

/** A whole telling, read: its headline and its text. A model that wrote one paragraph only: its first sentence is the
 *  headline. Throws when there is nothing to show. */
export function parseTelling(raw: string, o: { limit?: number; headMax?: number } = {}): { headline: string; text: string } {
  const w = tellingDraft(raw, { limit: o.limit, final: true })
  const nl = w.indexOf('\n')
  let headline = (nl < 0 ? w : w.slice(0, nl)).trim()
  let text = nl < 0 ? '' : w.slice(nl).trim()
  // « Headline: … » and « Text: … » labels are not part of it.
  headline = headline.replace(/^(?:headline|title|titre)\s*:\s*/i, '').replace(/^["“«]\s*/, '').replace(/\s*["”»]$/, '') // i18n-ignore: detection vocabulary
  text = text.replace(/^(?:text|body|texte)\s*:\s*/i, '') // i18n-ignore: detection vocabulary
  if (!text) {
    const { done } = sentences(headline, true)
    if (done.length > 1) { headline = done[0].trim(); text = done.slice(1).join('').trim() }
  }
  const headMax = o.headMax ?? 110
  if (headline.length > headMax) headline = `${headline.slice(0, headMax - 1).trimEnd()}…`
  if (!headline) throw new Error('empty telling') // i18n-ignore: internal
  return { headline, text }
}
