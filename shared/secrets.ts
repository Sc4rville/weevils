// Secrets in what the app shows (a password an agent printed, a key pasted in a message): found here, the same way on
// both sides. The server swaps each one for a marker before its answer leaves (server/secret-redact.ts), the app draws
// a marker as a masked value with a « copy » control (src/ui/secret.tsx), and never shows the secret itself. The app
// also masks what an older server still sends in clear.
//
// Two kinds of finds: a value that looks like a known key or token whatever surrounds it (sk-…, ghp_…, AKIA…, a JWT, a
// private key block, a password inside an address), and the value after a word that names a secret (« password: »,
// « mot de passe : », « API key = »). After « token », « key » or « secret » the value must also look like one (long,
// mixed), so « the token: expires in a minute » stays words.

/** A secret's place in a text: [start, end). */
export type SecretSpan = { start: number; end: number }

/** What the server writes in place of a secret: `[[secret:<id>]]` (an id is lowercase letters and digits). */
export const SECRET_MARK = /\[\[secret:([a-z0-9]{4,32})\]\]/g
/** What a masked secret reads as wherever its control can't be drawn (a preview, a copy of the whole message). */
export const MASK = '••••••••'

/** Values that look like a key or a token on their own. */
const TOKENS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bsk-(?:ant-|proj-|live-|svcacct-)?[A-Za-z0-9_-]{20,}/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{40,}\b/g,
  /\bglpat-[A-Za-z0-9_-]{20,}\b/g,
  /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g,
  /\bnpm_[A-Za-z0-9]{36}\b/g,
  /\bhf_[A-Za-z0-9]{30,}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
]
/** `Bearer <token>`: the token only. */
const BEARER = /\bBearer\s+([A-Za-z0-9._~+/=-]{16,})/g
/** A password inside an address: `scheme://user:<password>@host`. */
const USERINFO = /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:([^\s/@]{3,})@/gi

/** Words that name a secret whose value is the secret whatever it looks like. */
const PASSWORD_WORDS = String.raw`pass(?:word|wd|phrase|code)?|pwd|mot[\s-]+de[\s-]+passe|mdp|contrase(?:ñ|n)a|senha|passwort|kennwort|wachtwoord|parola\s+d'ordine|code\s+pin|pin\s+code`
/** Words that name a secret whose value must still look like one. */
const KEY_WORDS = String.raw`(?:api|access|auth|secret|private|client|bearer|refresh|session|app)?[\s_-]?(?:key|token|secret)|cl[ée]\s+(?:d'api|api|secr[èe]te|priv[ée]e)|jeton(?:\s+d'acc[èe]s)?` // i18n-ignore: a detection pattern, never shown
/** The word, then what may sit between it and its value: markdown, « is », « est », a colon or an equals sign. */
const LABEL = new RegExp(
  String.raw`(?<![\w-])(?:(${PASSWORD_WORDS})|(${KEY_WORDS}))(?![\w-])` +
    String.raw`(?:\s*\([^)\n]{0,30}\))?[*_]*\s*(?:(?:(?:is|est|es|ist)(?=\s)|=|:|：)\s*){1,2}[*_]*\s*`, // i18n-ignore: a detection pattern, never shown
  'giu',
)
/** A value: in quotes or backticks, or a run without spaces. */
const VALUE = /`([^`\n]{1,200})`|"([^"\n]{1,200})"|'([^'\n]{1,200})'|«\s?([^»\n]{1,200}?)\s?»|(\S{1,200})/y

/** Not a value: small words of a sentence, what says there is no value, a placeholder or a name. */
const NOT_VALUES = new Set(
  (
    'a an the is are was be been your my his her their our its this that these those it which who what when where how ' +
    'not no yes ok set unset required needed missing unknown hidden empty none null undefined nil same changed reset saved ' +
    'stored wrong incorrect invalid correct valid here below above shown provided given sent expired expires expire ' +
    'at in on for to with from of by and or but if as into via then also only still now new old strong weak ' +
    'le la les un une des du de d ton ta tes mon ma mes son sa ses votre vos notre nos leur leurs est sont pas ne ' + // i18n-ignore: a detection pattern, never shown
    'celui celle même requis requise manquant manquante inconnu caché cachée vide aucun aucune correct incorrect ' + // i18n-ignore: a detection pattern, never shown
    'nouveau nouvelle ancien ancienne avec pour dans sur par et ou mais si que qui ce cette il elle ici ' + // i18n-ignore: a detection pattern, never shown
    'el los las tu su es no nuevo' // i18n-ignore: a detection pattern, never shown
  ).split(/\s+/),
)
const PLACEHOLDER = /^(?:\[?redacted\]?|\*{3,}|•{3,}|x{3,}|\.{3,}|…|<[^>]*>|\{[^}]*\}|\$\{?[A-Za-z_]\w*\}?|%[A-Za-z_]\w*%|\$\(.*|process\.env.*|os\.environ.*|env\..*|\[\[secret:.*)$/i

/** Does a value after « token / key / secret » look like a secret: long enough, no spaces, letters and digits or symbols. */
function looksLikeKey(v: string): boolean {
  if (v.length < 12 || /\s/.test(v)) return false
  if (/[()[\]]/.test(v)) return false
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(v)).length
  return kinds >= 2 && /\d/.test(v)
}

/** Trailing punctuation that belongs to the sentence, not to the value. */
function trimValue(v: string): string {
  let out = v.replace(/[*_]+$/, '').replace(/[.,;:?)»”’"'`]+$/, '')
  while (out.endsWith(')') && (out.match(/\(/g)?.length ?? 0) < (out.match(/\)/g)?.length ?? 0)) out = out.slice(0, -1)
  return out
}

/** Cheap first look: no word or prefix that a secret needs, nothing to search. */
const MAYBE = /pass|pwd|mdp|mot de|senha|contrase|kennwort|wachtwoord|key|token|secret|jeton|cl[ée]|bearer|sk-|gh[pousr]_|github_pat|glpat|xox|AKIA|ASIA|AIza|_live_|_test_|npm_|hf_|eyJ|PRIVATE KEY|:\/\/[^\s/]*:[^\s/]*@|code pin|pin code/i

/** Where the secrets of a text are, in order, never overlapping. A marker already in the text is not one. */
export function secretSpans(text: string): SecretSpan[] {
  if (!text || !MAYBE.test(text)) return []
  const found: SecretSpan[] = []
  for (const re of TOKENS) for (const m of text.matchAll(re)) found.push({ start: m.index!, end: m.index! + m[0].length })
  for (const m of text.matchAll(BEARER)) found.push({ start: m.index! + m[0].length - m[1].length, end: m.index! + m[0].length })
  for (const m of text.matchAll(USERINFO)) {
    const end = m.index! + m[0].length - 1
    found.push({ start: end - m[1].length, end })
  }
  for (const m of text.matchAll(LABEL)) {
    VALUE.lastIndex = m.index! + m[0].length
    const v = VALUE.exec(text)
    if (!v) continue
    const quoted = v[1] ?? v[2] ?? v[3] ?? v[4]
    const raw = quoted ?? trimValue(v[5] ?? '')
    if (!raw || raw.length < 3 || PLACEHOLDER.test(raw) || NOT_VALUES.has(raw.toLowerCase())) continue
    // A word that ends a label of its own (« Password: Username: … ») or a value that is a sentence's next word.
    if (!quoted && /:$/.test(v[5] ?? '')) continue
    if (m[2] && !looksLikeKey(raw)) continue
    const start = quoted ? v.index + v[0].indexOf(quoted) : v.index
    found.push({ start, end: start + raw.length })
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end)
  const out: SecretSpan[] = []
  for (const s of found) {
    const inMark = [...text.matchAll(SECRET_MARK)].some((k) => s.start >= k.index! && s.start < k.index! + k[0].length)
    if (inMark) continue
    const last = out[out.length - 1]
    if (last && s.start < last.end) last.end = Math.max(last.end, s.end)
    else out.push({ ...s })
  }
  return out
}

/** In a text still being written: where a secret's quoted value has opened and not closed yet (« password: "correct
 *  horse »), or -1. Until its closing quote is written, its words can't be told from the sentence's: what streams the
 *  text out as it grows (server/draft-stream.ts) holds everything from there. */
export function unclosedSecretAt(text: string): number {
  const CLOSE: Record<string, string> = { '`': '`', '"': '"', "'": "'", '«': '»' }
  for (const m of text.matchAll(LABEL)) {
    const at = m.index! + m[0].length
    const close = CLOSE[text[at]]
    if (!close) continue
    const end = text.indexOf(close, at + 1)
    const line = text.indexOf('\n', at)
    // Closed on its line: the whole value is there to be masked. A line that ended without it: not a quoted value.
    if (end < 0 && line < 0 && text.length - at <= 220) return at
  }
  return -1
}

/** A text still being written, without a secret's quoted value that has not closed yet (unclosedSecretAt). */
export function withoutOpenSecret(text: string): string {
  const at = unclosedSecretAt(text)
  return at < 0 ? text : text.slice(0, at)
}

/** The text with each secret replaced by what `swap` gives for it (a marker, a mask). */
export function replaceSecrets(text: string, swap: (secret: string) => string): string {
  const spans = secretSpans(text)
  if (!spans.length) return text
  let out = ''
  let last = 0
  for (const s of spans) {
    out += text.slice(last, s.start) + swap(text.slice(s.start, s.end))
    last = s.end
  }
  return out + text.slice(last)
}

/** The text with no secret in it, markers included: for previews and for a copy of the whole message. */
export const maskSecrets = (text: string): string => replaceSecrets(text, () => MASK).replace(/`?\[\[secret:[a-z0-9]*\]\]`?/g, MASK)
