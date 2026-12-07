// The person's own layer (docs/updates.md, « The person's own layer »; docs/themes.md, « A theme of your own »): what
// they make their weevils look like lives outside the code, in ~/.config/weevils/custom/, so an update never touches
// it and their own changes never hold an update back.
//
//   themes/my-<name>.css   a theme of their own: rules scoped under [data-theme='my-<name>'] only. The id starts with
//                          « my- », so it never takes the place of one of weevils' own themes; it joins the selector.
//   style.css              their touches over every theme.
//
// Only CSS, and only CSS that stays here: no @import, no url() but a data: image or font. A file that breaks a rule is
// left out, with the reason in the manifest (GET /api/custom), never half served. Each device loads the layer after
// the app's own styles and opens once without it when it kept the app from opening (src/custom-layer.ts). The layer is
// backed up with the person's weevbook vault on their GitHub (server/weevbook/vault-custom.ts).
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { LAYER_MAX_BYTES as MAX_BYTES, OWN_THEME, type CustomConfig, type OwnThemeInfo as OwnTheme } from '../shared/own-layer.ts'
import { CONFIG_DIR } from './config.ts'

export const CUSTOM_DIR = process.env.WEEVILS_CUSTOM_DIR?.trim() || path.join(CONFIG_DIR, 'custom')
/** How many themes are read at most. */
export const MAX_THEMES = 40
export interface CustomManifest {
  /** Changes whenever anything served changes: every device reloads the layer then. */
  rev: string
  themes: OwnTheme[]
  style: boolean
  /** Files left out, each with its reason in plain words. */
  skipped: { file: string; why: string }[]
}

const README = `# Your own touches

What you put here is yours: weevils' updates never touch it, and it is kept with your conversations on your GitHub.

- themes/my-<name>.css: a theme of your own. Every rule starts with [data-theme='my-<name>'] (for the colours:
  :root[data-theme='my-<name>'] { --agent: #…; --ink: #…; … }). A first line /* name: Sunset */ gives it its name
  in the theme list.
- style.css: touches over every theme.

Only CSS that stays on this machine: no @import, and url() only for a data: image or font. If something here keeps
weevils from opening, it opens once without it and says so.
`

/** Comments out, the text of strings kept in place (a brace in a string is not a block). */
function stripComments(css: string): string {
  let out = ''
  for (let i = 0; i < css.length; i++) {
    const c = css[i]
    if (c === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2)
      i = end < 0 ? css.length : end + 1
      out += ' '
      continue
    }
    if (c === '"' || c === "'") {
      const start = i
      for (i++; i < css.length && css[i] !== c; i++) if (css[i] === '\\') i++
      out += css.slice(start, i + 1)
      continue
    }
    out += c
  }
  return out
}

interface Block { prelude: string; body: string | null }
/** The top-level statements of a sheet: `prelude { body }`, or `prelude;` (body null). Throws on unbalanced braces. */
function blocks(css: string): Block[] {
  const out: Block[] = []
  let start = 0
  let depth = 0
  let open = -1
  for (let i = 0; i < css.length; i++) {
    const c = css[i]
    if (c === '"' || c === "'") {
      for (i++; i < css.length && css[i] !== c; i++) if (css[i] === '\\') i++
      continue
    }
    if (c === '{') {
      if (depth === 0) open = i
      depth++
    } else if (c === '}') {
      depth--
      if (depth < 0) throw new Error('a closing brace without its opening one') // i18n-ignore: a reason for the manifest, read by agents
      if (depth === 0) {
        out.push({ prelude: css.slice(start, open).trim(), body: css.slice(open + 1, i) })
        start = i + 1
      }
    } else if (c === ';' && depth === 0) {
      const p = css.slice(start, i).trim()
      if (p) out.push({ prelude: p, body: null })
      start = i + 1
    }
  }
  // i18n-ignore: reasons for the manifest, read by agents
  if (depth !== 0) throw new Error('a block is never closed')
  // i18n-ignore: idem
  if (css.slice(start).trim()) throw new Error('it ends in the middle of a rule')
  return out
}

/** Selectors of a list, split at the commas outside parentheses and brackets. */
function selectors(list: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (const c of list) {
    if (c === '(' || c === '[') depth++
    else if (c === ')' || c === ']') depth--
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = '' } else cur += c
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

/** Why this CSS may not be served from here (anything that reaches out or runs), else null. */
export function unsafe(css: string): string | null {
  const flat = stripComments(css)
  if (/@import\b/i.test(flat)) return 'it imports another sheet (@import): only what is in the file is used'
  if (/expression\s*\(|javascript:|-moz-binding|behavior\s*:/i.test(flat)) return 'it holds something that runs code'
  if (/\\/.test(flat.replace(/(["'])(?:\\.|(?!\1).)*\1/g, ''))) return 'it escapes characters outside a string'
  for (const m of flat.matchAll(/url\(\s*(["']?)([^)]*?)\1\s*\)/gi)) {
    if (!/^data:(image\/(png|jpeg|webp|gif|avif)|font\/(woff2?|ttf|otf));base64,[a-z0-9+/=\s]*$/i.test(m[2])) return 'it loads something from elsewhere (url() other than a data: image or font)'
  }
  if (/url\(/i.test(flat.replace(/url\(\s*(["']?)([^)]*?)\1\s*\)/gi, ''))) return 'an url() it cannot read'
  if (/image-set\(|@namespace\b/i.test(flat)) return 'it uses image-set() or @namespace, not kept here'
  return null
}

/** Why a theme file is not a theme of `id` (a rule outside [data-theme='<id>']), else null. */
export function notScoped(css: string, id: string): string | null {
  const scope = new RegExp(`^(:root)?\\[data-theme=(["']?)${id}\\2\\](?![\\w-])`)
  const check = (list: Block[]): string | null => {
    for (const b of list) {
      if (b.prelude.startsWith('@')) {
        const at = /^@([\w-]+)/.exec(b.prelude)?.[1]?.toLowerCase() ?? ''
        if (at === 'media' || at === 'supports' || at === 'container') {
          if (b.body === null) return `@${at} without a block`
          const inner = check(blocks(b.body))
          if (inner) return inner
          continue
        }
        if (at === 'font-face' || at === 'keyframes' || at === '-webkit-keyframes') continue
        if (at === 'charset' && b.body === null) continue
        return `@${at} is not kept in a theme`
      }
      if (b.body === null) return 'a statement outside any rule'
      const out = selectors(b.prelude).find((s) => !scope.test(s))
      if (out !== undefined) return `the rule « ${out.slice(0, 60)} » is outside [data-theme='${id}']` // i18n-ignore: a reason for the manifest, read by agents
    }
    return null
  }
  try {
    return check(blocks(stripComments(css)))
  } catch (e) {
    return `it does not read as CSS: ${(e as Error).message}`
  }
}

/** The name a theme gives itself (a first comment « name: … »), else its id without « my- ». */
export function themeName(css: string, id: string): string {
  const m = /^\s*\/\*\s*name\s*:\s*([^*\n]{1,40}?)\s*\*\//i.exec(css)
  return m ? m[1].trim() : id.slice(3).replace(/-/g, ' ')
}

/** The colour of its top band (--agent, a hex value), for the phone's status bar. */
export function themeColor(css: string): string | undefined {
  return /--agent\s*:\s*(#[0-9a-f]{3,8})\b/i.exec(stripComments(css))?.[1]
}

interface Read { manifest: CustomManifest; files: Map<string, string> }

/** The layer as it is on disk now: what may be served, and what was left out. */
export function readLayer(dir: string): Read {
  const files = new Map<string, string>()
  const skipped: CustomManifest['skipped'] = []
  const themes: OwnTheme[] = []
  const read = (rel: string): string | null => {
    const p = path.join(dir, rel)
    let st: fs.Stats
    try { st = fs.lstatSync(p) } catch { return null }
    if (!st.isFile()) { skipped.push({ file: rel, why: 'not a plain file' }); return null }
    if (st.size > MAX_BYTES) { skipped.push({ file: rel, why: `over ${MAX_BYTES / 1024} KB` }); return null }
    try { return fs.readFileSync(p, 'utf8') } catch { return null }
  }
  const style = read('style.css')
  if (style !== null) {
    const why = unsafe(style) ?? (() => { try { blocks(stripComments(style)); return null } catch (e) { return `it does not read as CSS: ${(e as Error).message}` } })()
    if (why) skipped.push({ file: 'style.css', why })
    else files.set('style.css', style)
  }
  let names: string[] = []
  try { names = fs.readdirSync(path.join(dir, 'themes')).filter((n) => n.endsWith('.css')).sort() } catch { /* no themes */ }
  for (const n of names) {
    const rel = `themes/${n}`
    const id = n.slice(0, -4)
    if (!OWN_THEME.test(id)) { skipped.push({ file: rel, why: 'a theme of your own is named my-<name> (lowercase letters, digits, dashes), so it never takes the place of one of weevils\' own' }); continue }
    if (themes.length >= MAX_THEMES) { skipped.push({ file: rel, why: `more than ${MAX_THEMES} themes` }); continue }
    const css = read(rel)
    if (css === null) continue
    const why = unsafe(css) ?? notScoped(css, id)
    if (why) { skipped.push({ file: rel, why }); continue }
    files.set(rel, css)
    const color = themeColor(css)
    themes.push({ id, name: themeName(css, id), ...(color ? { color } : {}) })
  }
  const h = crypto.createHash('sha256')
  for (const [k, v] of files) h.update(`${k}\0${v}\0`)
  return { manifest: { rev: files.size ? h.digest('hex').slice(0, 16) : '', themes, style: files.has('style.css'), skipped }, files }
}

/**
 * The layer of this machine, read again only when one of its files changed (sizes and dates: a few stats).
 */
export class CustomLayer {
  private key = '\0'
  private last: Read = { manifest: { rev: '', themes: [], style: false, skipped: [] }, files: new Map() }
  readonly dir: string
  constructor(dir: string = CUSTOM_DIR) {
    this.dir = dir
  }

  private ensure() {
    try {
      if (fs.existsSync(this.dir)) return
      fs.mkdirSync(path.join(this.dir, 'themes'), { recursive: true, mode: 0o700 })
      fs.chmodSync(this.dir, 0o700)
      fs.writeFileSync(path.join(this.dir, 'README.md'), README, { mode: 0o600 })
    } catch { /* read-only home: the layer stays empty */ }
  }

  private stamp(): string {
    const parts: string[] = []
    const add = (rel: string) => {
      try { const s = fs.statSync(path.join(this.dir, rel)); parts.push(`${rel}:${s.size}:${s.mtimeMs}`) } catch { /* absent */ }
    }
    add('style.css')
    try { for (const n of fs.readdirSync(path.join(this.dir, 'themes')).sort()) add(`themes/${n}`) } catch { /* no themes */ }
    return parts.join('|')
  }

  private now(): Read {
    const k = this.stamp()
    if (k !== this.key) {
      this.key = k
      this.last = readLayer(this.dir)
    }
    return this.last
  }

  /** create: make the folder and its README when it is missing (GET /api/custom: an agent looks for where the
   *  person's touches go). A snapshot only reads. */
  manifest(create = false): CustomManifest {
    if (create) this.ensure()
    return this.now().manifest
  }
  /** A file that may be served (style.css, themes/<id>.css), else null. */
  file(rel: string): string | null {
    return this.now().files.get(rel) ?? null
  }
  /** Every theme of the person's own, in one sheet (a made page's weevils.css reads its colours from it). */
  themesCss(): string {
    return [...this.now().files].filter(([k]) => k.startsWith('themes/')).map(([, v]) => v).join('\n')
  }
  /** What the snapshot carries: the rev and the themes, or nothing while the layer is empty. */
  config(): CustomConfig | undefined {
    const m = this.manifest()
    return m.rev ? { rev: m.rev, themes: m.themes, style: m.style } : undefined
  }
}

export const customLayer = new CustomLayer()
