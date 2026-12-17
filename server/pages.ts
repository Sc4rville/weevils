// Living-link pages (docs/LINKS.md). A session or an automation publishes a small page with `weevils page`; weevilsd
// keeps a registry (<data>/pages/index.json) and serves each page at /p/<kind>/<slug>, behind the weevils login:
//
//   /p/<kind>/<slug>            the address everyone shares. Signed in (cookie, or this machine): 302 to the keyed
//                               address below. Not signed in: the app itself, which asks for the code, then opens it.
//   /api/page/<key>/<slug>/…    the page's files. The key (HMAC of the access code and the slug) stands for the cookie,
//                               which a sandboxed document does not carry; it opens this one page and nothing else.
//                               Served with CSP sandbox (no allow-same-origin): the page's script never gets weevils'
//                               origin, so it cannot drive the API.
//
// A page is a folder (or one HTML file) that stays where it was made: the address follows its updates. Two builders
// make real pages from data: `list` (an actionable list from a JSON of leads/items) and `library` (media folders,
// organised by project and series, rebuilt when opened if older than ten minutes).
import crypto from 'node:crypto'
import fs from 'node:fs'
import type http from 'node:http'
import path from 'node:path'
import { linkColors } from '../shared/link-colors.ts'
import { isPageKind, PAGE_KINDS, pagePath, slugOf, type PageInfo, type PageKind } from '../shared/pages.ts'
import { lang, tr } from './i18n.ts'
import M from './i18n/pages.ts'
import A from './i18n/architecture.ts'
import { markdownPage } from './page-markdown.ts'

export interface PageMeta extends PageInfo {
  /** The folder served (absolute). */
  root: string
  /** The file opened at the page's address, relative to root. */
  entry: string
  /** Built pages: what they are made from, so they rebuild themselves. */
  build?: { type: 'list'; source: string; mtime: number } | { type: 'library'; roots: string[]; at: number } | { type: 'machine' } | { type: 'collection'; source: string } | { type: 'data' }
  from?: string
  createdAt: number
}

export class PageRefused extends Error {}

export const KEY_RE = /^\/api\/page\/([\w-]{22})\/([a-z0-9-]{1,80})(\/.*)?$/

const MEDIA_EXT: Record<string, string> = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
}
const MIME: Record<string, string> = {
  ...MEDIA_EXT,
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8',
  '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.ico': 'image/x-icon',
}
const LIBRARY_STALE_MS = 10 * 60_000

/** The « How weevils works » page's live side (server/index.ts): which pieces main touched lately. */
export interface MachineLive {
  state(): Promise<unknown>
}

/** The built-in explainer: one per install. The page it replaced (a live dashboard) had the old slug. */
export const MACHINE_SLUG = 'how-weevils-works'

export class Pages {
  /** Read models only: opening a report never dispatches work or changes a request. */
  collections: Record<string, () => ListItem[]> = {}
  /** Set by the server: without it the explainer marks nothing as recently changed. */
  live?: MachineLive
  /** Set by the server: files a page gets beyond its folder's (a page of the pages band: weevils.json, weevils.css,
   *  server/page-band.ts). */
  extra?: (slug: string, rest: string) => { type: string; body: string } | undefined
  readonly dir: string
  private index: string
  private secret: string
  private roots: string[]

  /** `roots`: where a published folder may live (the projects, weevils' data). */
  constructor(opts: { dataDir: string; secret: string; roots: string[] }) {
    this.dir = path.join(opts.dataDir, 'pages')
    this.index = path.join(this.dir, 'index.json')
    this.secret = opts.secret
    this.roots = [...opts.roots, opts.dataDir].filter(Boolean).map((r) => path.resolve(r))
  }

  private read(): PageMeta[] {
    try {
      const list = JSON.parse(fs.readFileSync(this.index, 'utf8'))
      return Array.isArray(list) ? list.filter((p) => p && isPageKind(p.kind) && typeof p.slug === 'string') : []
    } catch {
      return []
    }
  }

  private write(list: PageMeta[]) {
    fs.mkdirSync(this.dir, { recursive: true })
    const tmp = `${this.index}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(list, null, 1))
    fs.renameSync(tmp, this.index)
  }

  /** Pages whose folder still exists, newest first. */
  list(): PageInfo[] {
    return this.read()
      .filter((p) => fs.existsSync(path.join(p.root, p.entry)))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(({ slug, kind, title, path, updatedAt, parent }) => ({ slug, kind, title, path, updatedAt, ...(parent ? { parent } : {}) }))
  }

  get(slug: string): PageMeta | undefined {
    return this.read().find((p) => p.slug === slug)
  }

  /** Every page whose folder still exists, with how it is made (the pages band reads them all at once). */
  entries(): PageMeta[] {
    return this.read().filter((p) => fs.existsSync(path.join(p.root, p.entry)))
  }

  /** A page made from one Markdown file: its words as written, for the app to draw them in its own look (weevboss's
   *  thread shows it inline, next/src/page-peek.tsx). Anything else: undefined. */
  markdown(slug: string): string | undefined {
    const p = this.get(slug)
    if (!p || !/\.md$/i.test(p.entry) || p.build) return undefined
    const file = path.join(p.root, p.entry)
    if (!this.inside(file)) return undefined
    try {
      return fs.readFileSync(file, 'utf8').slice(0, 200_000)
    } catch {
      return undefined
    }
  }

  key(slug: string): string {
    return crypto.createHmac('sha256', this.secret).update(`weevils-page:${slug}`).digest('base64url').slice(0, 22)
  }

  keyOk(key: string, slug: string): boolean {
    const a = Buffer.from(key)
    const b = Buffer.from(this.key(slug))
    return a.length === b.length && crypto.timingSafeEqual(a, b)
  }

  private inside(abs: string): boolean {
    let real: string
    try {
      real = fs.realpathSync(abs)
    } catch {
      return false
    }
    return this.roots.some((r) => {
      let rr = r
      try {
        rr = fs.realpathSync(r)
      } catch {}
      return real === rr || real.startsWith(rr + path.sep)
    })
  }

  private check(title: unknown, kind: unknown): { title: string; kind: PageKind } {
    const t = tr(M)
    const tt = typeof title === 'string' ? title.trim().replace(/\s+/g, ' ').slice(0, 120) : ''
    if (!tt) throw new PageRefused(t.noTitle)
    if (!isPageKind(kind)) throw new PageRefused(t.badKind(PAGE_KINDS.join(', ')))
    return { title: tt, kind }
  }

  /** Same kind and title: same page (its address stays). Otherwise a free slug. `parent`: the page it sits under; not
   *  given, a page published again keeps the one it had. */
  private save(meta: Omit<PageMeta, 'slug' | 'path' | 'createdAt' | 'updatedAt'>, wanted?: string): PageMeta {
    const list = this.read()
    const base = slugOf(wanted || meta.title)
    // An address asked for is that page's; otherwise the same kind and title is the same page.
    const same = list.find((p) => p.slug === base) ?? (wanted ? undefined : list.find((p) => p.kind === meta.kind && p.title === meta.title))
    let slug = same?.slug ?? base
    for (let i = 2; !same && list.some((p) => p.slug === slug); i++) slug = `${base}-${i}`
    const now = Date.now()
    const parent = meta.parent === undefined ? same?.parent : this.parentFor(list, slug, meta.parent)
    const { parent: _asked, ...rest } = meta
    const page: PageMeta = { ...rest, ...(parent ? { parent } : {}), slug, path: pagePath(meta.kind, slug), createdAt: same?.createdAt ?? now, updatedAt: now }
    this.write([...list.filter((p) => p.slug !== slug), page])
    return page
  }

  /** The page a page sits under: one that exists, never itself nor one of its own sub-pages. '' : back to the top. */
  private parentFor(list: PageMeta[], slug: string, asked: string): string | undefined {
    const want = asked.trim()
    if (!want) return undefined
    const t = tr(M)
    if (!list.some((p) => p.slug === want)) throw new PageRefused(t.noParent(want))
    const up = new Map(list.map((p) => [p.slug, p.parent]))
    for (let at: string | undefined = want, n = 0; at && n < 64; at = up.get(at), n++) if (at === slug) throw new PageRefused(t.parentLoop)
    return want
  }

  /** A folder (its index.html opens) or one file, served where it is. */
  publish(o: { path: string; title: unknown; kind: unknown; from?: string; slug?: string; parent?: string }): PageMeta {
    const t = tr(M)
    const { title, kind } = this.check(o.title, o.kind)
    const abs = path.resolve(o.path)
    if (!fs.existsSync(abs)) throw new PageRefused(t.missing)
    if (!this.inside(abs)) throw new PageRefused(t.outside)
    const dir = fs.statSync(abs).isDirectory()
    const root = dir ? abs : path.dirname(abs)
    const entry = dir ? 'index.html' : path.basename(abs)
    if (!fs.existsSync(path.join(root, entry))) throw new PageRefused(t.missing)
    return this.save({ kind, title, root, entry, from: o.from, parent: o.parent }, o.slug)
  }

  /** An actionable list from a JSON file of items or leads, rebuilt when that file changes. */
  publishList(o: { source: string; title: unknown; kind: unknown; from?: string; slug?: string; parent?: string }): PageMeta {
    const t = tr(M)
    const { title, kind } = this.check(o.title, o.kind)
    const source = path.resolve(o.source)
    if (!fs.existsSync(source)) throw new PageRefused(t.missing)
    if (!this.inside(source)) throw new PageRefused(t.outside)
    const items = listItems(source) // refuses an unreadable file now, not at the first visit
    const slug = this.slugFor(title, kind, o.slug)
    const root = path.join(this.dir, slug)
    writeListPage(root, title, items)
    return this.save({ kind, title, root, entry: 'index.html', from: o.from, parent: o.parent, build: { type: 'list', source, mtime: fs.statSync(source).mtimeMs } }, slug)
  }

  publishCollection(source: string, title: string): PageMeta {
    const read = this.collections[source]
    if (!read) throw new PageRefused(tr(M).missing)
    const slug = this.slugFor(title, 'report', source)
    const root = path.join(this.dir, slug)
    writeListPage(root, title, read(), true)
    return this.save({ kind: 'report', title, root, entry: 'index.html', build: { type: 'collection', source } }, slug)
  }

  /** A page the app draws itself from its data (a proposal, server/proposals.ts): its file in its own folder of
   *  weevils' data, written by `write`; same kind and title, same page. Never served as a file. */
  publishData(o: { kind: PageKind; title: unknown; from?: string; slug?: string; file: string; write: (root: string) => void }): PageMeta {
    const { title, kind } = this.check(o.title, o.kind)
    const slug = this.slugFor(title, kind, o.slug)
    const root = path.join(this.dir, slug)
    fs.mkdirSync(root, { recursive: true })
    o.write(root)
    return this.save({ kind, title, root, entry: o.file, from: o.from, build: { type: 'data' } }, slug)
  }

  /** How weevils works: one per install, an explainer of its pieces from the code (docs/LINKS.md). The former
   *  live dashboard (slug weevils-machine, same build type) is retired on the way. */
  publishMachine(from?: string): PageMeta {
    const title = tr(A).title
    for (const p of this.read()) if (p.build?.type === 'machine' && p.slug !== MACHINE_SLUG) this.remove(p.slug)
    const root = path.join(this.dir, MACHINE_SLUG)
    writeMachinePage(root, title)
    return this.save({ kind: 'report', title, root, entry: 'index.html', from, build: { type: 'machine' } }, MACHINE_SLUG)
  }

  /** The media of some folders, organised by project and series; rebuilt when opened if older than ten minutes. */
  publishLibrary(o: { roots: string[]; title: unknown; from?: string; slug?: string; parent?: string }): PageMeta {
    const t = tr(M)
    const { title } = this.check(o.title, 'library')
    const roots = (o.roots ?? []).map((r) => path.resolve(r)).filter((r) => fs.existsSync(r) && fs.statSync(r).isDirectory())
    if (!roots.length) throw new PageRefused(t.noRoots)
    if (roots.some((r) => !this.inside(r))) throw new PageRefused(t.outside)
    const slug = this.slugFor(title, 'library', o.slug)
    const root = path.join(this.dir, slug)
    writeLibraryPage(root, title, roots)
    return this.save({ kind: 'library', title, root, entry: 'index.html', from: o.from, parent: o.parent, build: { type: 'library', roots, at: Date.now() } }, slug)
  }

  private slugFor(title: string, kind: PageKind, wanted?: string): string {
    const list = this.read()
    const base = slugOf(wanted || title)
    const same = list.find((p) => p.slug === base || (p.kind === kind && p.title === title))
    if (same) return same.slug
    let slug = base
    for (let i = 2; list.some((p) => p.slug === slug); i++) slug = `${base}-${i}`
    return slug
  }

  /** Forgets a page; a page weevils built (list, library) loses its folder too. A published folder is never touched. */
  remove(slug: string): boolean {
    const list = this.read()
    const page = list.find((p) => p.slug === slug)
    if (!page) return false
    // Its sub-pages are not lost with it: they take its place (its own parent, or the top).
    this.write(list.filter((p) => p !== page).map((p) => (p.parent === slug ? withParent(p, page.parent) : p)))
    if (page.build && path.dirname(page.root) === this.dir) fs.rmSync(page.root, { recursive: true, force: true })
    return true
  }

  /** A built page whose data moved on is rebuilt before it is served (the address never changes). */
  private fresh(page: PageMeta): void {
    const b = page.build
    if (!b || b.type === 'data') return
    if (b.type === 'machine') return void writeMachinePage(page.root, page.title)
    try {
      if (b.type === 'collection') {
        const read = this.collections[b.source]
        if (!read) return
        writeListPage(page.root, page.title, read(), true)
      } else if (b.type === 'list') {
        const m = fs.statSync(b.source).mtimeMs
        if (m === b.mtime) return
        writeListPage(page.root, page.title, listItems(b.source))
        b.mtime = m
      } else {
        if (Date.now() - b.at < LIBRARY_STALE_MS) return
        writeLibraryPage(page.root, page.title, b.roots)
        b.at = Date.now()
      }
      const list = this.read()
      const i = list.findIndex((p) => p.slug === page.slug)
      if (i >= 0) {
        list[i] = { ...page, updatedAt: Date.now() }
        this.write(list)
      }
    } catch {
      // The data is unreadable for now: the last good build stays.
    }
  }

  /** GET /api/page/<key>/<slug>/… : the page's files, Range included (a phone plays a video only that way). */
  serve(req: http.IncomingMessage, res: http.ServerResponse, key: string, slug: string, rest: string | undefined): void {
    const gone = () => {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      res.end(tr(M).gone)
    }
    const page = this.get(slug)
    // A page the app draws (its data is the app's to read, through its own API): nothing here to open alone.
    if (!page || !this.keyOk(key, slug) || page.build?.type === 'data') return gone()
    if (rest === undefined || rest === '/') {
      if (rest === undefined) {
        res.writeHead(302, { location: `/api/page/${key}/${slug}/` })
        return void res.end()
      }
      this.fresh(page)
    }
    if (page.build?.type === 'machine' && rest === '/state.json') return void this.machineState(res)
    const extra = this.extra?.(slug, rest)
    if (extra) {
      res.writeHead(200, { 'content-type': extra.type, 'cache-control': 'no-store', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' })
      return void res.end(req.method === 'HEAD' ? undefined : extra.body)
    }
    if (page.build?.type === 'collection' && rest === '/items.json') {
      try {
        const read = this.collections[page.build.source]
        if (!read) return gone()
        const body = scriptJson({ items: read() })
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' })
        return void res.end(body)
      } catch {
        res.writeHead(503, { 'cache-control': 'no-store', 'access-control-allow-origin': '*' })
        return void res.end('{}')
      }
    }
    let rel: string
    try {
      rel = decodeURIComponent(rest)
    } catch {
      return gone()
    }
    // A file the page names by its full path on this machine (« /home/…/shot.png », « file:///… »): served under a
    // signed name the page's HTML was given (pageHtml below), never any other file.
    const named = /^\/_file\/([\w-]+)\.([\w-]{16})$/.exec(rel)
    if (named) {
      const abs = Buffer.from(named[1], 'base64url').toString('utf8')
      if (!this.fileSigOk(slug, abs, named[2]) || !this.inside(abs) || !SHOWN_EXT.has(path.extname(abs).toLowerCase()) || !fs.statSync(abs, { throwIfNoEntry: false })?.isFile()) return gone()
      return sendFile(req, res, abs)
    }
    if (rel === '/') rel = `/${page.entry}`
    if (rel.split('/').some((seg) => seg.startsWith('.'))) return gone()
    // A library serves only the files it lists, not everything below its folders.
    if (page.build?.type === 'library' && rel.startsWith('/m/') && !libraryFiles(page.root).has(rel.slice(1))) return gone()
    const root = page.root
    // Symlinks are followed on purpose: a library links the media folders it shows under m/ (writeLibraryPage), and serves only the files it lists.
    let file = path.resolve(root, `.${rel}`)
    if (file !== root && !file.startsWith(root + path.sep)) return gone()
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html')
    if (!fs.existsSync(file)) return gone()
    // A page's HTML: its addresses that would miss (from the site's root, or a full path on this machine) are made to
    // point at the page's own files, so its pictures always show (2026-12-07, a page whose 12 pictures got the app).
    if (/\.html?$/i.test(file) && req.method === 'GET' && fs.statSync(file).size < 8 << 20) {
      const html = pageHtml(fs.readFileSync(file, 'utf8'), { base: `/api/page/${key}/${slug}`, root, slug, sign: (abs) => (this.inside(abs) ? this.fileSig(slug, abs) : undefined), link: (other) => (this.get(other) ? `/api/page/${this.key(other)}/${other}/` : undefined) })
      return sendText(res, file, html)
    }
    // A Markdown file is shown formatted, never as its raw text (page-markdown.ts).
    if (/\.(md|markdown)$/i.test(file) && req.method === 'GET' && fs.statSync(file).size < 8 << 20) {
      const html = pageHtml(markdownPage(fs.readFileSync(file, 'utf8'), page.title), { base: `/api/page/${key}/${slug}`, root, slug, sign: (abs) => (this.inside(abs) ? this.fileSig(slug, abs) : undefined), link: (other) => (this.get(other) ? `/api/page/${this.key(other)}/${other}/` : undefined) })
      return sendText(res, 'page.html', html)
    }
    sendFile(req, res, file)
  }

  /** The signature of a file a page names by its full path: only the HTML this page served can name it. */
  private fileSig(slug: string, abs: string): string {
    return crypto.createHmac('sha256', this.secret).update(`weevils-page-file:${slug}:${abs}`).digest('base64url').slice(0, 16)
  }

  private fileSigOk(slug: string, abs: string, sig: string): boolean {
    const a = Buffer.from(sig)
    const b = Buffer.from(this.fileSig(slug, abs))
    return a.length === b.length && crypto.timingSafeEqual(a, b)
  }

  /** The page's script asks from a sandboxed (opaque) origin: no cookie travels, the key in the address is the access. */
  private async machineState(res: http.ServerResponse) {
    const head = { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' }
    try {
      const body = this.live ? await this.live.state() : { changed: {} }
      res.writeHead(200, head)
      res.end(JSON.stringify(body))
    } catch {
      res.writeHead(503, head)
      res.end('{}')
    }
  }
}

const withParent = (p: PageMeta, parent: string | undefined): PageMeta => {
  const { parent: _old, ...rest } = p
  return parent ? { ...rest, parent } : rest
}

/** Every file of a page. The page runs sandboxed, with no origin of its own: what it loads from its own folder with
 *  CORS (a module script, a font, a fetch of its JSON, an image marked crossorigin) needs `access-control-allow-origin`
 *  or the browser refuses it and the page stays empty. The key in the address is the access, not the origin. */
const pageHead = (file: string): Record<string, string> => ({
  'content-type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
  'cache-control': 'no-cache',
  'content-security-policy': 'sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'access-control-allow-origin': '*',
})

function sendText(res: http.ServerResponse, file: string, text: string) {
  const body = Buffer.from(text)
  res.writeHead(200, { ...pageHead(file), 'content-length': body.length })
  res.end(body)
}

/** What a page may show by its full path on this machine: pictures, video, sound, and the files that draw them. */
const SHOWN_EXT = new Set([...Object.keys(MEDIA_EXT), '.svg', '.css', '.js', '.mjs', '.json', '.woff2', '.pdf', '.ico'])

/**
 * A page's HTML with the addresses that would miss made to reach its own files. Inside the app a page lives at
 * /api/page/<key>/<slug>/: an address from the site's root (« /m/0/shot.png », « /assets/app.js ») would reach the app
 * instead, and a full path on this machine (« /home/…/shot.png », « file:///… ») reaches nothing. So, in src, href,
 * poster, srcset and CSS url():
 * - « /p/<kind>/<slug>/x », the page's public address: its file x;
- « /p/<kind>/<other> », another page of this weevils (`link` knows it): that page's keyed address;
 * - « /x » where the page's folder has x: that file;
 * - a full path to a file on this machine that `sign` accepts (inside the folders pages may come from): a signed name;
 * everything else (other sites, the app's own addresses, relative paths) stays as written.
 */
export function pageHtml(html: string, o: { base: string; root: string; slug: string; sign: (abs: string) => string | undefined; link?: (slug: string) => string | undefined }): string {
  const fix = (u: string): string => {
    const url = u.trim()
    if (!url || url.startsWith('//') || /^(?:https?|data|blob|mailto|tel|javascript):/i.test(url) || url.startsWith('#')) return u
    let abs: string | undefined
    if (/^file:\/\//i.test(url)) {
      try {
        abs = decodeURIComponent(new URL(url).pathname)
      } catch {
        return u
      }
    } else if (url.startsWith('/')) {
      const [pathPart, tail = ''] = url.split(/(?=[?#])/)
      const own = new RegExp(`^/p/[a-z]+/${o.slug}(/.*)?$`).exec(pathPart)
      if (own) return `${o.base}${own[1] ?? '/'}${tail}`
      // Another page of this weevils (a sub-page, its parent): its own keyed address, so it opens in the same frame.
      const other = /^\/p\/[a-z]+\/([a-z0-9][a-z0-9-]{0,79})\/?$/.exec(pathPart)
      const there = other && o.link?.(other[1])
      if (there) return `${there}${tail}`
      if (/^\/api\//.test(pathPart)) return u
      let local = pathPart
      try {
        local = decodeURIComponent(pathPart)
      } catch {}
      const inFolder = path.resolve(o.root, `.${local}`)
      if (inFolder.startsWith(o.root + path.sep) && fs.statSync(inFolder, { throwIfNoEntry: false })?.isFile()) return `${o.base}${pathPart}${tail}`
      abs = local
    } else return u
    if (!abs || !path.isAbsolute(abs) || !SHOWN_EXT.has(path.extname(abs).toLowerCase())) return u
    if (!fs.statSync(abs, { throwIfNoEntry: false })?.isFile()) return u
    const sig = o.sign(path.resolve(abs))
    return sig ? `${o.base}/_file/${Buffer.from(path.resolve(abs)).toString('base64url')}.${sig}` : u
  }
  return html
    .replace(/(\s(?:src|href|poster|data-src)\s*=\s*)(["'])([^"'<>]*)\2/gi, (_m, a: string, q: string, u: string) => `${a}${q}${fix(u)}${q}`)
    .replace(/(\ssrcset\s*=\s*)(["'])([^"'<>]*)\2/gi, (_m, a: string, q: string, list: string) => `${a}${q}${list.split(',').map((part) => part.replace(/^(\s*)(\S+)/, (_x, sp: string, u: string) => sp + fix(u))).join(',')}${q}`)
    .replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (m, q: string, u: string) => (fix(u) === u ? m : `url(${q}${fix(u)}${q})`))
}

function sendFile(req: http.IncomingMessage, res: http.ServerResponse, file: string) {
  const size = fs.statSync(file).size
  const head: Record<string, string | number> = { ...pageHead(file), 'accept-ranges': 'bytes' }
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''))
  if (range && size > 0 && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
    let end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
    if (start > end || start >= size) {
      res.writeHead(416, { 'content-range': `bytes */${size}` })
      return void res.end()
    }
    res.writeHead(206, { ...head, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 })
    if (req.method === 'HEAD') return void res.end()
    return void fs.createReadStream(file, { start, end }).pipe(res)
  }
  res.writeHead(200, { ...head, 'content-length': size })
  if (req.method === 'HEAD') return void res.end()
  fs.createReadStream(file).pipe(res)
}

// ---------------------------------------------------------------- list pages

export interface ListItem {
  title: string
  /** A readable report's supporting facts, kept separate from its short outcome. */
  details?: string
  source?: string
  url?: string
  why?: string
  date?: string
  checkedAt?: string
  fit?: number
  /** Text the user copies (a ready reply), then opens url. */
  copy?: string
  /** A link for the action other than url (apply, buy…). */
  actionUrl?: string
  actionLabel?: string
}

const str = (v: unknown, n = 400) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined)
const https = (v: unknown) => (typeof v === 'string' && /^https?:\/\/\S+$/i.test(v.trim()) ? v.trim() : undefined)
const DROPPED = new Set(['skip', 'skipped', 'closed', 'stale', 'ineligible', 'done', 'dismissed'])

/** Items or leads, whatever their exact shape (the Opportunity and Funding hunters' leads.json included). */
export function listItems(source: string): ListItem[] {
  let data: unknown
  try {
    data = JSON.parse(fs.readFileSync(source, 'utf8'))
  } catch {
    throw new PageRefused(tr(M).badList)
  }
  const raw = Array.isArray(data) ? data : Array.isArray((data as any)?.items) ? (data as any).items : Array.isArray((data as any)?.leads) ? (data as any).leads : null
  if (!raw) throw new PageRefused(tr(M).badList)
  const out: ListItem[] = []
  for (const r of raw as any[]) {
    if (!r || typeof r !== 'object' || DROPPED.has(String(r.status ?? '').toLowerCase())) continue
    const title = str(r.title, 200) ?? str(r.name, 200)
    if (!title) continue
    const deadline = str(r.deadlineDate, 20) ?? (str(r.deadline, 40) && r.deadline !== 'unknown' ? str(r.deadline, 40) : undefined)
    out.push({
      title,
      source: str(r.source, 80) ?? ([str(r.platform, 30), str(r.author, 60) ?? str(r.organisation, 80)].filter(Boolean).join(' · ') || undefined),
      url: https(r.url) ?? https(r.officialUrl) ?? https(r.link),
      why: str(r.why, 300) ?? str(r.summary, 300) ?? str(r.fitWhy, 300) ?? str(r.benefit, 300),
      date: deadline ? `→ ${deadline}` : str(r.date, 30) ?? str(r.postedAt, 30) ?? str(r.firstSeen, 30),
      checkedAt: str(r.sourceCheckedAt, 40) ?? str(r.checkedAt, 40),
      fit: typeof r.fit === 'number' ? r.fit : undefined,
      copy: str(r.copy, 2000) ?? str(r.reply, 2000),
      actionUrl: https(r.action?.url),
      actionLabel: str(r.action?.label, 40),
    })
  }
  return out.sort((a, b) => (b.fit ?? 0) - (a.fit ?? 0) || String(b.date ?? '').localeCompare(String(a.date ?? '')))
}

/** JSON inside a <script> element: nothing in it can close the element. */
const scriptJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** A page's colours: the app's link categories (shared/link-colors.ts), shaded for a white and a black page at WCAG
 *  AA. --a1/--a2 are « look » (the page's accents, what opens in place); a `.live.do` (copy) and a `.live.web` (another
 *  site) wear their own, as in the app. Colour is for what you can tap: plain text and bold keep the ink. */
function pageColors(theme: 'page-light' | 'page-dark'): string {
  const c = linkColors(theme)
  return `--a1:${c.look[0]};--a2:${c.look[1]};--do1:${c.do[0]};--do2:${c.do[1]};--web1:${c.web[0]};--web2:${c.web[1]}`
}

function shell(title: string, body: string, script: string, data: unknown): string {
  return `<!doctype html><html lang="${lang()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title><style>
:root{--bg:#fff;--ink:#000;--mute:#0009;${pageColors('page-light')};color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#000;--ink:#fff;--mute:#fff9;${pageColors('page-dark')}}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.4 -apple-system,BlinkMacSystemFont,system-ui,'Segoe UI',Roboto,sans-serif;padding:18px 18px calc(28px + env(safe-area-inset-bottom))}
h1{font-size:22px;line-height:1.15;margin:4px 0 2px;font-weight:800;letter-spacing:-.01em}
.meta{color:var(--mute);font-size:12px}
a{color:inherit}
.live{font-weight:800;text-decoration:none;background:linear-gradient(100deg,var(--a1),var(--a2),var(--a1));background-size:200% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:drift 6s ease-in-out infinite alternate}
@keyframes drift{to{background-position:100% 0}}
.live.do{--a1:var(--do1);--a2:var(--do2)}.live.web{--a1:var(--web1);--a2:var(--web2)}
@media (prefers-reduced-motion:reduce){.live{animation:none}}
button{font:inherit;background:none;border:0;padding:0;color:inherit;cursor:pointer}
${body}</style></head><body><h1>${esc(title)}</h1><div class="meta" id="when"></div><main id="m"></main>
<script id="data" type="application/json">${scriptJson(data)}</script><script>
const D=JSON.parse(document.getElementById('data').textContent);const T=D.t;
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
const ago=(ms)=>{const s=(Date.now()-ms)/1000;return s<3600?Math.max(1,Math.round(s/60))+' min':s<86400?Math.round(s/3600)+' h':Math.round(s/86400)+' d'};
document.getElementById('when').textContent=T.updated+' '+ago(D.at)+(D.count!=null?' · '+D.count:'');
${script}</script></body></html>`
}

function writeAtomic(file: string, text: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, text)
  fs.renameSync(tmp, file)
}

/** The mark a list's link wears before its words (server/link-icons.ts pageMark), set by the server at start. */
let siteMark: ((href: string) => { mask?: string; img?: string } | undefined) | undefined
export const setSiteMark = (f: typeof siteMark) => void (siteMark = f)
/** The host a page's script keys a mark by (the same reading as its own, below). */
const markHost = (u: string) => {
  try {
    return new URL(u).hostname.toLowerCase().replace(/^www\d?\./, '')
  } catch {
    return ''
  }
}

function writeListPage(root: string, title: string, items: ListItem[], refresh = false) {
  const t = tr(M)
  const css = `.it{padding:14px 0;border-bottom:1px solid color-mix(in srgb,var(--ink) 12%,transparent)}
.it .src{color:var(--mute);font-size:12px}.it .tt{display:block;font-weight:700;font-size:16px;margin:2px 0;text-decoration:none}
.it .mk{display:inline-block;box-sizing:border-box;width:1em;height:1em;margin-right:.28em;vertical-align:-.14em;background:var(--web1);-webkit-mask:var(--i) center/contain no-repeat;mask:var(--i) center/contain no-repeat}
.it img.mk{-webkit-mask:none;mask:none;background:#fff;border-radius:.22em;padding:.07em;object-fit:contain}
.it .why{margin:2px 0 6px}.it .act{font-size:14px}.it pre{white-space:pre-wrap;font:inherit;font-size:13px;color:var(--mute);margin:6px 0 0}`
  // i18n-ignore: the page's script, its words come from T (the catalog above)
  const js = `const mk=(u)=>{try{const k=(D.marks||{})[new URL(u).hostname.toLowerCase().replace(/^www\\d?\\./,'')];if(!k)return null;if(k.img){const i=el('img','mk');i.src=k.img;i.alt='';return i}const s=el('span','mk');s.style.setProperty('--i','url("'+k.mask+'")');return s}catch(e){return null}};
const m=document.getElementById('m');let current=JSON.stringify(D.items);function render(items){m.replaceChildren();if(!items.length)m.append(el('p','meta',T.empty));
for(const it of items){const d=el('div','it');d.append(el('div','src',[it.source,it.date,it.checkedAt?T.checked+' '+it.checkedAt:''].filter(Boolean).join(' · ')));
const a=el(it.url?'a':'span',it.url?'tt live web':'tt',it.title);if(it.url){a.href=it.url;a.target='_blank';a.rel='noopener noreferrer';const k=mk(it.url);if(k)a.prepend(k)}d.append(a);
if(it.why)d.append(el('div','why',it.why));
if(it.details){const more=el('details');more.append(el('summary',null,T.details),el('pre',null,it.details));d.append(more)}
if(it.copy){const b=el('button','act live do',T.copyReply);const pre=el('pre',null,it.copy);
b.onclick=()=>{const done=()=>{b.textContent=T.copied;b.onclick=null;if(it.url){const o=el('a','act live web',T.copied);o.href=it.url;o.target='_blank';o.rel='noopener noreferrer';b.replaceWith(o)}};
const fb=()=>{const ta=el('textarea');ta.value=it.copy;ta.style.position='fixed';ta.style.opacity='0';document.body.append(ta);ta.select();try{document.execCommand('copy')}catch(e){}ta.remove();done()};
navigator.clipboard&&navigator.clipboard.writeText?navigator.clipboard.writeText(it.copy).then(done,fb):fb()};d.append(b,pre)}
else if(it.actionUrl||it.url){const o=el('a','act live web',it.actionLabel||T.open);o.href=it.actionUrl||it.url;o.target='_blank';o.rel='noopener noreferrer';d.append(o)}
m.append(d)}}render(D.items);
if(D.refresh)setInterval(async()=>{if(document.hidden||m.querySelector('details[open]')||document.activeElement?.tagName==='BUTTON')return;try{const r=await fetch('./items.json',{cache:'no-store'});if(!r.ok)return;const d=await r.json();if(!Array.isArray(d.items))return;const next=JSON.stringify(d.items);if(next!==current){render(d.items);current=next;document.getElementById('when').textContent=T.updated+' '+ago(Date.now())+' · '+d.items.length}}catch{}},60000);`
  const marks: Record<string, { mask?: string; img?: string }> = {}
  for (const it of items) {
    const h = it.url ? markHost(it.url) : ''
    const k = h && !marks[h] ? siteMark?.(it.url!) : undefined
    if (k) marks[h] = k
  }
  const data = { at: Date.now(), count: items.length, items, refresh, marks, t: { updated: t.updated, open: t.open, details: t.details, checked: t.checked, copyReply: t.copyReply, copied: t.copied, empty: t.empty } }
  writeAtomic(path.join(root, 'index.html'), shell(title, css, js, data))
}

// ---------------------------------------------------------------- library pages

export interface LibraryItem {
  type: 'video' | 'clip' | 'still' | 'card'
  name: string
  /** Relative to the page: m/<root index>/<path in that root>. */
  src: string
  poster?: string
  series?: string
  mtime: number
  size: number
}

/** Folders whose files are finished work; when a root has some, only their media count. */
const FINISHED = new Set(['out', 'final', 'finals', 'export', 'exports', 'shipped', 'published', 'release', 'releases', 'previews', 'og', 'cards'])
/** Never walked: tools, caches and work in progress. */
const SKIP = new Set(['node_modules', 'site-packages', 'venv', '.venv', '__pycache__', 'dist', 'build', 'renders', 'frames', 'tmp', 'cache'])
/** Containers that say nothing about the project ("productions/recursivite" is "recursivite"). */
const GENERIC = new Set(['productions', 'projects', 'content', 'media', 'src', 'assets', 'work'])
const MAX_FILES = 600

/** Media under the roots, grouped by project (the folders above the finished one) and series (the folder inside it). */
export function scanLibrary(roots: string[]): { group: string; items: LibraryItem[] }[] {
  const groups = new Map<string, LibraryItem[]>()
  roots.forEach((root, ri) => {
    const found: { rel: string; st: fs.Stats }[] = []
    const walk = (dir: string, rel: string, depth: number) => {
      if (depth > 7 || found.length > MAX_FILES * 4) return
      let ents: fs.Dirent[]
      try {
        ents = fs.readdirSync(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const e of ents) {
        if (e.name.startsWith('.') || e.name.startsWith('_')) continue
        const r = rel ? `${rel}/${e.name}` : e.name
        if (e.isDirectory()) {
          if (!SKIP.has(e.name.toLowerCase())) walk(path.join(dir, e.name), r, depth + 1)
        } else if (e.isFile() && MEDIA_EXT[path.extname(e.name).toLowerCase()] && !/\.poster\.\w+$/i.test(e.name)) {
          try {
            found.push({ rel: r, st: fs.statSync(path.join(dir, e.name)) })
          } catch {}
        }
      }
    }
    walk(root, '', 0)
    const finishedIdx = (rel: string) => rel.split('/').slice(0, -1).findIndex((s) => FINISHED.has(s.toLowerCase()))
    const anyFinished = found.some((f) => finishedIdx(f.rel) >= 0)
    const rootName = path.basename(root)
    for (const f of found) {
      const segs = f.rel.split('/')
      const fi = finishedIdx(f.rel)
      if (anyFinished && fi < 0) continue
      const above = (fi >= 0 ? segs.slice(0, fi) : segs.slice(0, -1)).filter((s) => !GENERIC.has(s.toLowerCase()))
      const group = above.join(' · ') || (fi >= 0 ? segs[fi] : rootName)
      const inside = fi >= 0 ? segs.slice(fi + 1, -1) : []
      const name = segs.at(-1)!
      const ext = path.extname(name).toLowerCase()
      const video = MEDIA_EXT[ext].startsWith('video/')
      const audio = MEDIA_EXT[ext].startsWith('audio/')
      if (audio) continue
      const lower = f.rel.toLowerCase()
      const type: LibraryItem['type'] = video
        ? /clip|loop|teaser|short|snippet/.test(lower) || f.st.size < 2_500_000 ? 'clip' : 'video'
        : /(^|[/._-])(og|card|cards|share|cover|thumb)([/._-]|$)/.test(lower) ? 'card' : 'still'
      const posterRel = video ? f.rel.replace(/\.\w+$/, '.poster.jpg') : undefined
      const item: LibraryItem = {
        type,
        name: name.replace(/\.\w+$/, '').replace(/[-_]+/g, ' '),
        src: `m/${ri}/${f.rel}`,
        poster: posterRel && fs.existsSync(path.join(root, posterRel)) ? `m/${ri}/${posterRel}` : undefined,
        series: inside.length ? inside.join(' · ') : undefined,
        mtime: f.st.mtimeMs,
        size: f.st.size,
      }
      groups.set(group, [...(groups.get(group) ?? []), item])
    }
  })
  return [...groups.entries()]
    .map(([group, items]) => ({ group, items: items.sort((a, b) => b.mtime - a.mtime).slice(0, MAX_FILES) }))
    .sort((a, b) => b.items[0].mtime - a.items[0].mtime)
}

const libraryCache = new Map<string, { at: number; files: Set<string> }>()

function libraryFiles(root: string): Set<string> {
  const file = path.join(root, 'files.json')
  let at = 0
  try {
    at = fs.statSync(file).mtimeMs
  } catch {
    return new Set()
  }
  const hit = libraryCache.get(root)
  if (hit && hit.at === at) return hit.files
  let files = new Set<string>()
  try {
    files = new Set(JSON.parse(fs.readFileSync(file, 'utf8')))
  } catch {}
  libraryCache.set(root, { at, files })
  return files
}

function writeLibraryPage(root: string, title: string, roots: string[]) {
  const t = tr(M)
  const groups = scanLibrary(roots)
  fs.mkdirSync(path.join(root, 'm'), { recursive: true })
  roots.forEach((r, i) => {
    const link = path.join(root, 'm', String(i))
    try {
      if (fs.readlinkSync(link) === r) return
      fs.rmSync(link, { force: true })
    } catch {}
    fs.symlinkSync(r, link)
  })
  const files = groups.flatMap((g) => g.items.flatMap((it) => [it.src, ...(it.poster ? [it.poster] : [])]))
  writeAtomic(path.join(root, 'files.json'), JSON.stringify(files))
  const css = `nav{margin:12px 0 4px;display:flex;gap:14px;flex-wrap:wrap;font-size:14px}nav button{color:var(--mute);font-weight:600}nav button.on{color:var(--ink);font-weight:800}
h2{font-size:15px;margin:22px 0 8px;font-weight:800}h2 small{color:var(--mute);font-weight:500;margin-left:6px}
.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px}
.t video,.t img{display:block;width:100%;aspect-ratio:16/10;object-fit:cover;background:color-mix(in srgb,var(--ink) 8%,transparent)}
.t .n{font-size:12px;margin:3px 0 0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.t .s{color:var(--mute)}
.t.wide{grid-column:1/-1}.t.wide video{aspect-ratio:auto;max-height:70vh;object-fit:contain;background:#000}`
  const js = `const m=document.getElementById('m');const kinds=['video','clip','still','card'].filter(k=>D.groups.some(g=>g.items.some(i=>i.type===k)));
let on='all';const nav=el('nav');const draw=()=>{m.textContent='';m.append(nav);nav.textContent='';
for(const k of ['all',...kinds]){const b=el('button',k===on?'on':null,T[k]);b.onclick=()=>{on=k;draw()};nav.append(b)}
let any=false;for(const g of D.groups){const items=g.items.filter(i=>on==='all'||i.type===on);if(!items.length)continue;any=true;
const h=el('h2',null,g.group);h.append(el('small',null,String(items.length)));m.append(h);const grid=el('div','g');
for(const it of items){const c=el('div','t');let media;
if(it.type==='video'||it.type==='clip'){media=el('video');media.controls=true;media.playsInline=true;media.preload=it.poster?'none':'metadata';if(it.poster)media.poster=it.poster;media.src=it.src+(it.poster?'':'#t=0.5');
media.onplay=()=>{if(it.type==='video')c.classList.add('wide')};}
else{media=el('img');media.loading='lazy';media.src=it.src;media.alt=it.name;media.onclick=()=>window.open(it.src,'_blank')}
c.append(media);const n=el('div','n',it.name);if(it.series){n.append(' ');n.append(el('span','s','· '+it.series))}c.append(n);grid.append(c)}
m.append(grid)}if(!any)m.append(el('p','meta',T.empty))};draw();`
  const data = { at: Date.now(), count: groups.reduce((n, g) => n + g.items.length, 0), groups, t: { updated: t.updated, empty: t.empty, all: t.all, video: t.video, clip: t.clip, still: t.still, card: t.card } }
  writeAtomic(path.join(root, 'index.html'), shell(title, css, js, data))
}

// ---------------------------------------------------------------- how weevils works

/** The explainer's diagram, top to bottom (the arrows run between rows), then the pieces around it. */
export const ARCH_ROWS = [['phone', 'voice'], ['door'], ['weevilsd'], ['boss', 'foryou', 'pages'], ['ledger', 'memory', 'autos'], ['tmux', 'hooks', 'codex'], ['sessions']]
export const ARCH_AROUND = ['push', 'relay', 'machines', 'mail', 'runpod', 'storage', 'install']

/** Where each piece lives in the repo (a path ending in / is a folder). Shown under its words, and what marks a piece
 *  as recently changed when main touches it. */
export const ARCH_FILES: Record<string, string[]> = {
  phone: ['src/App.tsx', 'src/api.ts', 'src/ui/', 'public/sw.js', 'public/manifest.webmanifest'],
  voice: ['server/transcribe.ts', 'server/voicepipe.ts', 'server/live.ts'],
  door: ['server/http.ts', 'server/boss-door.ts', 'docs/install.md'],
  weevilsd: ['server/index.ts', 'server/core.ts', 'server/config.ts'],
  boss: ['server/boss-turns.ts', 'server/boss-view.ts', 'server/orchestrator.en.md', 'server/weevils-cli'],
  ledger: ['server/boss-ledger.ts', 'server/boss-ledger-http.ts'],
  memory: ['server/memory.ts'],
  foryou: ['server/foryou.ts', 'server/foryou-curator.ts', 'shared/foryou.ts', 'docs/foryou.md'],
  pages: ['server/pages.ts', 'shared/pages.ts', 'docs/LINKS.md'],
  autos: ['server/optimizers.ts', 'server/auto-runs.ts', 'server/sleep.ts'],
  tmux: ['server/mux.ts', 'server/wv', 'server/claude-pump.mjs', 'server/pump.ts'],
  hooks: ['server/claude-pump.mjs', 'server/pump.ts', 'server/hook.sh', 'server/transcripts.ts'],
  codex: ['server/codex-bridge.ts', 'server/transcripts.ts'],
  sessions: ['server/core.ts', 'server/agent-launch.ts'],
  push: ['server/push.ts', 'src/push.ts', 'shared/notification-policy.ts'],
  relay: ['server/relay.ts', 'server/claude-accounts.ts'],
  mail: ['server/mailbridge.ts', 'server/imap.ts', 'server/smtp.ts', 'docs/email.md'],
  machines: ['server/remotes.ts', 'server/infra.ts'],
  runpod: ['server/optimizers.ts'],
  storage: ['server/config.ts'],
  install: ['install.sh', 'server/install.sh', 'server/weevils-update', 'AGENTS.md'],
}

/** The pieces each step of « the life of one message » goes through (same order as the steps' words). */
const ARCH_STEPS = [['phone', 'voice'], ['door', 'weevilsd'], ['weevilsd', 'ledger', 'boss'], ['boss'], ['weevilsd', 'tmux', 'codex'], ['hooks', 'codex', 'sessions'], ['sessions', 'foryou', 'push', 'ledger']]

/** Files nearly every change goes through: they never mark a piece as changed on their own. */
const ARCH_HUBS = new Set(['server/index.ts', 'server/core.ts', 'server/config.ts', 'server/transcripts.ts', 'src/App.tsx', 'src/api.ts'])

/** The newest commit time per piece, from main's log (newest first or not): a piece is touched when a commit changed
 *  one of its files. */
export function changedPieces(log: { at: number; files: string[] }[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const c of log) {
    const own = c.files.filter((f) => !ARCH_HUBS.has(f))
    for (const [id, files] of Object.entries(ARCH_FILES)) {
      if (id === 'runpod') continue // no code of its own: its file is the automations'
      if (!own.some((f) => files.some((x) => (x.endsWith('/') ? f.startsWith(x) : f === x)))) continue
      if (!(out[id] >= c.at)) out[id] = c.at
    }
  }
  return out
}

function writeMachinePage(root: string, title: string) {
  const t = tr(A) as unknown as Record<string, string>
  // i18n-ignore: style sheet
  const css = `#when{font-size:15px;color:var(--mute);margin:6px 0 4px;max-width:34em}
h2{font-size:15px;font-weight:800;color:var(--mute);margin:30px 0 10px}
#dia{margin:22px 0 0}.row{display:flex;justify-content:center;gap:4px 18px;flex-wrap:wrap;text-align:center}
.nd{font-size:15px;font-weight:500;padding:6px 2px;line-height:1.2;transition:color .3s,opacity .3s;position:relative}
.nd.on,.nd.lit{font-weight:800;color:var(--a1)}.dim .nd:not(.lit){opacity:.38}
.nd.new::after{content:'';position:absolute;top:4px;right:-7px;width:6px;height:6px;border-radius:50%;background:var(--a2)}
.ln{width:1.5px;height:18px;margin:2px auto;background:color-mix(in srgb,var(--ink) 18%,transparent);border-radius:2px;transition:background .3s}
.ln.lit{background:linear-gradient(180deg,var(--a1),var(--a2));width:2px}
.det{display:grid;grid-template-rows:0fr;transition:grid-template-rows .35s ease;text-align:left}.det.open{grid-template-rows:1fr}
.det>div{overflow:hidden}.det p{margin:6px 0 4px;font-size:15px;line-height:1.45}
.det code{display:block;font:12px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--mute)}.det .meta{margin:2px 0 12px}
#around{margin-top:4px}ol{list-style:none;padding:0;margin:0;counter-reset:s}
li{counter-increment:s;display:flex;gap:12px;padding:8px 0;cursor:pointer;transition:opacity .3s}li::before{content:counter(s);font-weight:800;color:var(--mute);min-width:1em}
li.on{font-weight:600}li.on::before{color:var(--a1)}ol.dim li:not(.on){opacity:.5}
@media (prefers-reduced-motion:reduce){.det,.nd,.ln,li{transition:none}}`
  // i18n-ignore: the page's script, its words come from T (the catalog above)
  const js = `const m=document.getElementById('m');document.getElementById('when').textContent=T.lede;
const nodes={};let open=null;let step=-1;
function piece(id,row){const b=el('button','nd',T.p[id].name);b.onclick=()=>toggle(id,row);nodes[id]=b;return b}
function toggle(id,row){const was=open;if(open){nodes[open].classList.remove('on');open=null}for(const d of document.querySelectorAll('.det.open'))d.classList.remove('open');if(was===id)return;open=id;nodes[id].classList.add('on');const d=row.nextSibling;fill(d,id);void d.offsetHeight;d.classList.add('open')}
function fill(d,id){const w=el('div');w.append(el('p',null,T.p[id].body));if(D.changed[id])w.append(el('div','meta',T.changed.replace('{t}',ago(D.changed[id]))));for(const f of D.files[id]||[])w.append(el('code',null,f));d.replaceChildren(w)}
function rows(host,list){for(const [i,r] of list.entries()){if(i&&host.id==='dia'){const l=el('div','ln');l.dataset.i=i;host.append(l)}const row=el('div','row');for(const id of r)row.append(piece(id,row));host.append(row);host.append(el('div','det'))}}
const dia=el('div');dia.id='dia';m.append(dia);rows(dia,D.rows);
m.append(el('h2',null,T.around));const around=el('div');around.id='around';m.append(around);rows(around,[D.around]);
m.append(el('h2',null,T.life));const ol=el('ol');m.append(ol);
T.steps.forEach((s,i)=>{const li=el('li',null,s);li.onclick=()=>light(i===step?-1:i);ol.append(li)});
function light(i){step=i;if(i>=0&&open)toggle(open);const on=new Set(i<0?[]:D.steps[i]);for(const [id,n] of Object.entries(nodes))n.classList.toggle('lit',on.has(id));
dia.classList.toggle('dim',i>=0);around.classList.toggle('dim',i>=0);ol.classList.toggle('dim',i>=0);[...ol.children].forEach((li,k)=>li.classList.toggle('on',k===i));
const ks=D.rows.map((r,k)=>r.some(x=>on.has(x))?k:-1).filter(k=>k>=0);for(const l of dia.querySelectorAll('.ln')){const k=+l.dataset.i;l.classList.toggle('lit',ks.length>1&&k>ks[0]&&k<=ks[ks.length-1])}
if(i>=0&&dia.getBoundingClientRect().top<0)dia.scrollIntoView({behavior:'smooth',block:'start'})}
D.changed={};fetch('state.json',{cache:'no-store'}).then(r=>r.ok?r.json():{}).then(S=>{D.changed=S.changed||{};for(const [id,at] of Object.entries(D.changed))if(nodes[id]&&Date.now()-at<86400000)nodes[id].classList.add('new');if(open)fill(nodes[open].parentNode.nextSibling,open)}).catch(()=>{})`
  const data = { at: Date.now(), rows: ARCH_ROWS, around: ARCH_AROUND, files: ARCH_FILES, steps: ARCH_STEPS, t: { updated: '', lede: t.lede, around: t.around, life: t.life, changed: t.changed, p: Object.fromEntries([...ARCH_ROWS.flat(), ...ARCH_AROUND].map((id) => [id, { name: t[id], body: t[`${id}Body`] }])), steps: ARCH_STEPS.map((_, i) => t[`step${i + 1}`]) } }
  const html = shell(title, css, js, data)
  const file = path.join(root, 'index.html')
  // Rewritten when opened only if it changed (the words follow the install's language).
  const strip = (x: string) => x.replace(/"at":\d+/, '')
  try {
    if (strip(fs.readFileSync(file, 'utf8')) === strip(html)) return
  } catch {}
  writeAtomic(file, html)
}
