// The « pages » band (docs/LINKS.md, « The pages band »): the person's own pages, in next's side bar, as a tree: a page
// may hold sub-pages (`weevils page … --parent <slug>`), shown when it is unfolded. A page made there
// is a living link (server/pages.ts, kind preview) served from its own folder in weevils' data, <data>/made-pages/<slug>,
// and built by a conversation: an ordinary agent session working in that folder, told its job by the folder's
// CLAUDE.md / AGENTS.md. A page published elsewhere (a report…) can join the band too, without a conversation.
//
// A made page may read weevils' own data, read-only: its keyed address serves weevils.json (sessions, automations,
// requests, projects) and weevils.css (the current theme's colours). It still runs in the pages' sandbox, without
// weevils' origin, so nothing it does can drive the API.
import fs from 'node:fs'
import path from 'node:path'
import type { BandPage, Session, Snapshot } from '../shared/api.ts'
import { slugOf } from '../shared/pages.ts'
import { tr } from './i18n.ts'
import M from './i18n/page-band.ts'
import { PageRefused, type PageMeta, type Pages } from './pages.ts'

export interface Entry {
  slug: string
  /** The conversation that builds it (made here); none for a page that joined from elsewhere. */
  session?: string
  at: number
}

const IDEA_MAX = 2000

/** A page nobody kept (published by a session, an automation, weevboss) stays in view this long after its last change,
 *  then waits under « N earlier ». */
export const RECENT_MS = 2 * 86_400_000
/** A proposal answered and built leaves the view a day after its last move. */
export const SETTLED_MS = 86_400_000

/** Where a proposal page stands (server/proposals.ts status). */
export type ProposalStatus = { waiting: number; building: number; at: number }

interface PageBandOptions {
  dataDir: string
  /** Where made pages live (MADE_PAGES_DIR). */
  root: string
  pages: Pages
  /** Starts the conversation that builds a page, in its folder; its first message is the idea. */
  start: (cwd: string, title: string, text: string) => Promise<{ id: string }>
  /** The page's public address (for its brief). */
  url: (pagePath: string) => string
  /** This machine's own address of weevils (http://127.0.0.1:<port>), for the agent to read what its page reads. */
  local: string
  /** A conversation's current id (a resumed one can come back under a new id). */
  resolve: (id: string) => string
  /** Where a proposal page stands, read with the sessions of the snapshot being built. */
  proposal?: (page: PageMeta, sessions: readonly Session[]) => ProposalStatus | undefined
  changed: () => void
  now?: () => number
}

export class PageBand {
  private file: string
  /** Where made pages live, one folder each. */
  readonly root: string

  private o: PageBandOptions

  constructor(o: PageBandOptions) {
    this.o = o
    this.file = path.join(o.dataDir, 'page-band.json')
    this.root = o.root
  }

  private read(): Entry[] {
    try {
      const list = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      return Array.isArray(list) ? list.filter((e) => e && typeof e.slug === 'string') : []
    } catch {
      return []
    }
  }

  private write(list: Entry[]) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    const tmp = `${this.file}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(list, null, 1))
    fs.renameSync(tmp, this.file)
    this.o.changed()
  }

  /**
   * The band: every page of this weevils (docs/LINKS.md « The pages band »), weevils' own only when kept. What waits on
   * the person first, then what is being built, then the newest; the settled ones last, `earlier`. Read with the
   * sessions of the snapshot being built (never the snapshot itself: the band is part of it).
   */
  list(sessions: readonly Session[] = []): BandPage[] {
    const entries = new Map(this.read().map((e) => [e.slug, e]))
    return smartBand({
      pages: this.o.pages.entries(),
      kept: entries,
      sessions,
      resolve: this.o.resolve,
      proposal: (p) => this.o.proposal?.(p, sessions),
      stamp: (p) => newest(p.root, 2),
      now: this.o.now?.() ?? Date.now(),
    })
  }

  /** A page made here (its data and theme are served to it). */
  made(slug: string): boolean {
    return this.read().some((e) => e.slug === slug && !!e.session)
  }

  /** A new page from an idea: its folder, a blank first version, its address, and the conversation that builds it. */
  async make(idea: unknown): Promise<{ slug: string; session: string; path: string }> {
    const t = tr(M)
    const text = typeof idea === 'string' ? idea.trim() : ''
    if (!text) throw new PageRefused(t.empty)
    if (text.length > IDEA_MAX) throw new PageRefused(t.tooLong)
    const title = titleOf(text)
    // A free folder: never an existing page's, never another page's folder.
    const base = slugOf(title)
    let slug = base
    for (let i = 2; this.o.pages.get(slug) || fs.existsSync(path.join(this.root, slug)); i++) slug = `${base}-${i}`
    const dir = path.join(this.root, slug)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'index.html'), blankPage(title))
    const page = this.o.pages.publish({ path: dir, title, kind: 'preview', slug })
    const data = `${this.o.local}/api/page/${this.o.pages.key(page.slug)}/${page.slug}/weevils.json`
    const brief = t.brief({ title, url: this.o.url(page.path), slug: page.slug, data })
    fs.writeFileSync(path.join(dir, 'CLAUDE.md'), brief)
    fs.writeFileSync(path.join(dir, 'AGENTS.md'), brief)
    let session: string
    try {
      session = (await this.o.start(dir, title, text)).id
    } catch (e) {
      this.o.pages.remove(page.slug)
      fs.rmSync(dir, { recursive: true, force: true })
      throw e
    }
    this.write([...this.read().filter((e) => e.slug !== page.slug), { slug: page.slug, session, at: Date.now() }])
    return { slug: page.slug, session, path: page.path }
  }

  /** An already published page joins the band (`weevils page pin <slug>`). */
  add(slug: string): BandPage {
    const p = this.o.pages.get(slug)
    if (!p) throw new PageRefused(tr(M).notPage)
    const list = this.read()
    if (!list.some((e) => e.slug === slug)) this.write([...list, { slug, at: Date.now() }])
    return this.list().find((x) => x.slug === slug)!
  }

  /** Leaves the band (`weevils page unpin <slug>`); the page itself stays published. */
  drop(slug: string): boolean {
    const list = this.read()
    if (!list.some((e) => e.slug === slug)) return false
    this.write(list.filter((e) => e.slug !== slug))
    return true
  }

  /**
   * Deleted (from the app, or `weevils page rm`): unpublished, out of the band. Nothing of the person's is erased: a
   * folder that was published stays where it was made, a made page keeps its folder; only what weevils built for the
   * page goes (server/pages.ts remove). Its conversation, when it was made here, is given back to be archived.
   * weevils' own pages come back by themselves: refused. undefined: no such page.
   */
  forget(slug: string): { session?: string } | undefined {
    const p = this.o.pages.get(slug)
    const entry = this.read().find((e) => e.slug === slug)
    if (!p) {
      if (entry) this.drop(slug)
      return undefined
    }
    if (builtin(p)) throw new PageRefused(tr(M).builtin)
    this.o.pages.remove(slug)
    if (entry) this.write(this.read().filter((e) => e.slug !== slug))
    else this.o.changed()
    return entry?.session ? { session: this.o.resolve(entry.session) } : {}
  }

  /** When the page's files last changed: the app reloads its preview when this moves. */
  stamp(slug: string): number {
    const p = this.o.pages.get(slug)
    return p ? newest(p.root, 2) : 0
  }
}

/** weevils' own pages (its requests, its automations, its repositories, how it works): published again at every start. */
const builtin = (p: Pick<PageMeta, 'build'>) => p.build?.type === 'collection' || p.build?.type === 'machine'

/**
 * The band, worked out (pure, tested): a tree of documents, as in Notion. The side bar shows the pages at the top and
 * a page's sub-pages when it is unfolded (next/src/pages.tsx).
 *
 * - A proposal nobody answered comes first (its options counted): a quick way to steer, never a gate (the session goes
 *   ahead with its recommended option). Answered, it is being built while chosen options are under way, then settles
 *   a day after its last move.
 * - A sub-page names its parent (`weevils page … --parent <slug>`); a parent gone or not in the band: at the top.
 * - A page made here is being built while its conversation works; it is the person's own: never settled.
 * - A page kept in the band (`weevils page pin`) stays in view; any other settles two days after the last change in it
 *   or under it, then waits under « N earlier ». A sub-page settles with its parent, never alone.
 * - weevils' own pages are listed only when kept.
 */
export function smartBand(o: {
  pages: readonly PageMeta[]
  kept: ReadonlyMap<string, Entry>
  sessions: readonly Session[]
  resolve: (id: string) => string
  proposal: (p: PageMeta) => ProposalStatus | undefined
  stamp: (p: PageMeta) => number
  now: number
}): BandPage[] {
  const working = new Set(o.sessions.filter((s) => s.status === 'working').map((s) => s.id))
  type Row = BandPage & { kept: boolean; settled: boolean }
  const rows = o.pages.flatMap((p): Row[] => {
    const entry = o.kept.get(p.slug)
    const own = builtin(p)
    if (own && !entry) return []
    const session = entry?.session ? o.resolve(entry.session) : undefined
    const status = p.kind === 'proposal' ? o.proposal(p) : undefined
    const at = Math.max(p.updatedAt, session ? o.stamp(p) : 0, status?.at ?? 0)
    const state: BandPage['state'] = status?.waiting ? 'waits' : (session && working.has(session)) || status?.building ? 'building' : undefined
    const count = status?.waiting || (state === 'building' && status?.building) || 0
    return [{
      slug: p.slug, title: p.title, kind: p.kind, path: p.path,
      ...(session ? { session } : {}),
      ...(p.parent ? { parent: p.parent } : {}),
      at,
      ...(state ? { state } : {}),
      ...(count ? { count } : {}),
      ...(own ? { builtin: true as const } : {}),
      // A proposal settles by its own clock (a day after its last move), kept or not.
      kept: !!entry && !status,
      settled: !!status && !state && o.now - at > SETTLED_MS,
    }]
  })
  const bySlug = new Map(rows.map((r) => [r.slug, r]))
  // A parent that is not in the band (gone, weevils' own and not kept): the page stands at the top.
  for (const r of rows) if (r.parent && (r.parent === r.slug || !bySlug.has(r.parent))) delete r.parent
  const top = (r: Row) => {
    let at = r
    for (let n = 0; at.parent && n < 64; n++) at = bySlug.get(at.parent)!
    return at
  }
  // A page's life is its whole tree's: the newest change under it, kept or alive anywhere in it.
  const tree = new Map<string, { at: number; kept: boolean; alive: boolean }>()
  for (const r of rows) {
    const t = top(r)
    const was = tree.get(t.slug) ?? { at: 0, kept: false, alive: false }
    tree.set(t.slug, { at: Math.max(was.at, r.at ?? 0), kept: was.kept || r.kept, alive: was.alive || !!r.state })
  }
  const out = rows.map(({ kept: _k, settled, ...r }): BandPage => {
    if (r.parent) return r
    const t = tree.get(r.slug)!
    const earlier = !t.alive && (r.kind === 'proposal' ? settled : !t.kept && o.now - t.at > RECENT_MS)
    return { ...r, at: t.at, ...(earlier ? { earlier: true as const } : {}) }
  })
  const rank = (p: BandPage) => (p.earlier ? 3 : p.state === 'waits' ? 0 : p.state === 'building' ? 1 : 2)
  return out.sort((a, b) => rank(a) - rank(b) || (b.at ?? 0) - (a.at ?? 0))
}

/** The idea, as the page's first title: its first line, at most 60 characters on a word. */
export function titleOf(idea: string): string {
  const line = idea.split('\n').map((l) => l.trim()).find(Boolean) ?? idea
  const flat = line.replace(/\s+/g, ' ').replace(/[.!?…:;,\s]+$/, '')
  if (flat.length <= 60) return flat.charAt(0).toUpperCase() + flat.slice(1)
  const cut = flat.slice(0, 60)
  const word = cut.lastIndexOf(' ')
  const t = (word > 30 ? cut.slice(0, word) : cut).replace(/[.!?…:;,\s]+$/, '')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** The first version, before the agent writes anything: the theme's empty page. */
function blankPage(title: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
<link rel="stylesheet" href="weevils.css">
</head>
<body></body>
</html>
`
}

/** The newest modification time under a folder, a few levels deep, hidden folders and dependencies skipped. */
function newest(dir: string, depth: number): number {
  let max = 0
  let names: fs.Dirent[]
  try {
    names = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const d of names) {
    if (d.name.startsWith('.') || d.name === 'node_modules' || /^(CLAUDE|AGENTS)\.md$/.test(d.name)) continue
    const p = path.join(dir, d.name)
    if (d.isDirectory()) {
      if (depth > 0) max = Math.max(max, newest(p, depth - 1))
    } else {
      try {
        max = Math.max(max, fs.statSync(p).mtimeMs)
      } catch { /* gone meanwhile */ }
    }
  }
  return Math.floor(max)
}

// ---------------------------------------------------------------- what a made page may read

/** weevils.json: what a page may know of weevils, read-only, nothing secret (no paths, keys, addresses). */
export function pageData(snap: Snapshot, requests: unknown[]): unknown {
  const projects = new Map(snap.projects.map((p) => [p.id, p.name]))
  const session = (s: Session) => ({
    id: s.id,
    title: s.title,
    project: projects.get(s.projectId) ?? s.projectId,
    tool: s.tool,
    status: s.status,
    ...(s.now ? { now: s.now } : {}),
    ...(s.attention ? { attention: s.attention } : {}),
    ...(s.openQuestions?.length ? { questions: s.openQuestions.map((q) => q.text) } : {}),
    openedAt: s.openedAt,
    lastActivityAt: s.lastActivityAt,
    ...(s.workStartedAt != null ? { workStartedAt: s.workStartedAt } : {}),
  })
  return {
    at: Date.now(),
    theme: snap.theme ?? null,
    projects: snap.projects.map((p) => ({ id: p.id, name: p.name, lastActivityAt: p.lastActivityAt })),
    sessions: snap.sessions.filter((s) => !s.archived).map(session),
    automations: (snap.optimizers ?? []).filter((o) => o.state !== 'proposed' && o.state !== 'refused').map((o) => ({
      id: o.id,
      title: o.title,
      state: o.state,
      ...(o.scope || o.why ? { what: o.scope || o.why } : {}),
      ...(o.paused ? { paused: true } : {}),
      runCount: o.runCount ?? 0,
      ...(o.startedAt ? { startedAt: o.startedAt } : {}),
      runs: (o.runs ?? []).slice(0, 30).map((r) => ({ at: r.at, ok: r.ok, ...(r.note ? { note: r.note } : {}) })),
    })),
    requests,
  }
}

const THEME_BLOCK = /([^{}]+)\{([^{}]*)\}/g

/** weevils.css: the theme's colours as CSS variables, read from the app's own stylesheet, and the house look's few
 *  rules. With no theme picked, light, and dark where the device prefers it. */
export function themeCss(theme: string | undefined, stylesheet: string | null): string {
  const tokens = new Map<string, string>()
  if (stylesheet) {
    // Only the theme blocks at the head of the stylesheet (before its first element rule).
    const head = stylesheet.slice(0, Math.max(0, stylesheet.indexOf('\n* {')) || stylesheet.length).replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of head.matchAll(THEME_BLOCK)) {
      const sel = m[1].trim()
      const vars = m[2].split(';').map((l) => l.trim()).filter((l) => l.startsWith('--') || l.startsWith('color-scheme')).join(';\n  ')
      if (sel === ':root') tokens.set('root', vars)
      for (const t of sel.matchAll(/data-theme='([\w-]+)'/g)) if (!tokens.has(t[1])) tokens.set(t[1], vars)
    }
  }
  const light = tokens.get('light') ?? 'color-scheme: light;\n  --ink: #000;\n  --agent: #b39bff;\n  --h24: #ffc64c'
  const dark = tokens.get('dark') ?? 'color-scheme: dark;\n  --ink: #fff;\n  --agent: #5522b5;\n  --h24: #744900'
  const root = tokens.get('root') ?? "--font: -apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
  const picked = theme && theme !== 'light' && tokens.get(theme)
  const bgOf = (scheme: string) => (/color-scheme:\s*dark/.test(scheme) ? '#000' : '#fff')
  const vars = picked
    ? `:root {\n  ${root};\n  ${light};\n  --bg: ${bgOf(light)};\n}\n:root {\n  ${picked};\n  --bg: ${bgOf(picked)};\n}\n`
    : `:root {\n  ${root};\n  ${light};\n  --bg: #fff;\n}\n@media (prefers-color-scheme: dark) {\n  :root {\n  ${dark};\n  --bg: #000;\n  }\n}\n`
  return `${vars}* { box-sizing: border-box; border-radius: 0; }
html { background: var(--bg); color: var(--ink); font-family: var(--font); -webkit-text-size-adjust: 100%; -webkit-font-smoothing: antialiased; }
body { margin: 0; min-height: 100dvh; }
h1, h2, h3 { margin: 0; font-weight: 800; letter-spacing: -0.02em; }
a { color: inherit; text-decoration: none; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
.band { background: var(--c, var(--agent)); color: var(--ink); padding: 18px; }
`
}

/** The app's stylesheet beside the server (a checkout or an install's bundle); none: the built-in colours. */
export function readStylesheet(): string | null {
  try {
    return fs.readFileSync(path.join(import.meta.dirname, '..', 'src', 'styles.css'), 'utf8')
  } catch {
    return null
  }
}
