// The icon of a site a link goes to (docs/LINKS.md, « A logo on every link »): fetched here, once, and kept, so the
// phone never calls a third party to draw a link (no tracking, nothing leaks of what the person reads). A known brand
// never comes here (public/link-icons, shared/link-brands.ts); this is for every other site. Served by
// GET /api/link-icon/<host>, behind the weevils login; 404 when the site has none, the app then draws its plain glyph.
//
// Safety: only public names (shared/link-brands.ts iconHost), each address they resolve to checked before every
// request and every redirect (never a private, loopback or link-local address), https only, a few seconds and a few
// hundred kilobytes at most, and only what really is an image is kept. An SVG is served with scripts off.
import fs from 'node:fs'
import path from 'node:path'
import dns from 'node:dns/promises'
import net from 'node:net'
import { brandOf, iconHost, linkHost } from '../shared/link-brands.ts'

export interface SiteIcon {
  type: string
  body: Buffer
}

type Lookup = (host: string) => Promise<string[]>
type Fetch = (url: string, init: RequestInit) => Promise<Response>

/** A kept icon is asked again after two weeks, a site with none after a day. */
const KEEP_MS = 14 * 86_400_000
const MISS_MS = 86_400_000
const PAGE_MAX = 512 * 1024
const ICON_MAX = 200 * 1024
const TIMEOUT_MS = 5000
const HOPS = 4

/** An address no request from weevils' server may reach on a link's behalf. */
export function privateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number)
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19))
  }
  if (net.isIPv6(ip)) {
    const x = ip.toLowerCase()
    const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x)
    if (v4) return privateAddress(v4[1])
    return x === '::' || x === '::1' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || /^ff/.test(x) || x.startsWith('64:ff9b:') || x.startsWith('2001:db8')
  }
  return true
}

const systemLookup: Lookup = async (host) => (await dns.lookup(host, { all: true, verbatim: true })).map((a) => a.address)

/** What the bytes really are (never the server's word alone). */
export function sniff(body: Buffer, declared = ''): string | undefined {
  if (body.length < 4) return undefined
  if (body[0] === 0x89 && body.toString('latin1', 1, 4) === 'PNG') return 'image/png'
  if (body[0] === 0 && body[1] === 0 && body[2] === 1 && body[3] === 0) return 'image/x-icon'
  if (body.toString('latin1', 0, 3) === 'GIF') return 'image/gif'
  if (body[0] === 0xff && body[1] === 0xd8) return 'image/jpeg'
  if (body.toString('latin1', 0, 4) === 'RIFF' && body.toString('latin1', 8, 12) === 'WEBP') return 'image/webp'
  const head = body.toString('utf8', 0, Math.min(body.length, 1024)).trimStart().toLowerCase()
  if (/^(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!doctype svg[^>]*>\s*)?<svg[\s>]/.test(head) || (declared.includes('svg') && head.includes('<svg'))) return 'image/svg+xml'
  return undefined
}

/** The icons a page names, best first: a small icon (32 to 96 px), a drawn one (SVG), Apple's, any other. */
export function iconsInPage(html: string, base: string): string[] {
  const found: { href: string; score: number }[] = []
  for (const m of html.slice(0, PAGE_MAX).matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0]
    const attr = (n: string) => new RegExp(`\\b${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(tag)?.slice(1).find((x) => x !== undefined)
    const rel = (attr('rel') ?? '').toLowerCase().split(/\s+/)
    const href = attr('href')
    if (!href || !(rel.includes('icon') || rel.includes('apple-touch-icon') || rel.includes('apple-touch-icon-precomposed'))) continue
    let url: URL
    try {
      url = new URL(href.replace(/&amp;/g, '&'), base)
    } catch {
      continue
    }
    if (url.protocol !== 'https:') continue
    const size = Math.max(0, ...(attr('sizes') ?? '').split(/\s+/).map((s) => Number(/^(\d+)x\d+$/i.exec(s)?.[1] ?? 0)))
    const svg = /svg/i.test(attr('type') ?? '') || /\.svg(?:$|\?)/i.test(url.pathname)
    const score = rel.includes('icon') && size >= 32 && size <= 96 ? 4 : svg ? 3 : rel.some((r) => r.startsWith('apple-touch-icon')) ? 2 : rel.includes('icon') && size > 96 ? 1.5 : 1
    found.push({ href: url.href, score })
  }
  return [...new Set(found.sort((a, b) => b.score - a.score).map((f) => f.href))]
}

export class LinkIcons {
  private readonly dir: string
  private readonly fetch: Fetch
  private readonly lookup: Lookup
  private readonly now: () => number
  private readonly inFlight = new Map<string, Promise<SiteIcon | null>>()

  constructor(o: { dir: string; fetch?: Fetch; lookup?: Lookup; now?: () => number }) {
    this.dir = o.dir
    this.fetch = o.fetch ?? ((u, i) => fetch(u, i))
    this.lookup = o.lookup ?? systemLookup
    this.now = o.now ?? Date.now
  }

  /** The icon of a site, from what is kept, else fetched once (several asks at the same time share one fetch). */
  async get(raw: string): Promise<SiteIcon | null> {
    const host = iconHost(raw)
    if (!host) return null
    const kept = this.read(host)
    if (kept && this.now() - kept.at < (kept.icon ? KEEP_MS : MISS_MS)) return kept.icon
    const running = this.inFlight.get(host)
    if (running) return running
    const job = this.find(host)
      .catch(() => null)
      .then((icon) => {
        // A site out of reach for a moment keeps the icon it had.
        const keep = icon ?? kept?.icon ?? null
        this.write(host, keep)
        return keep
      })
      .finally(() => this.inFlight.delete(host))
    this.inFlight.set(host, job)
    return job
  }

  private async find(host: string): Promise<SiteIcon | null> {
    // The host itself, then the site above it (« hpanel.example.com » → « example.com »).
    const labels = host.split('.')
    const hosts = [host, ...(labels.length > 2 && labels[labels.length - 2].length > 3 ? [labels.slice(-2).join('.')] : [])]
    for (const h of hosts) {
      const page = await this.get_(`https://${h}/`, PAGE_MAX, 'text/html').catch(() => null)
      const candidates = [...(page ? iconsInPage(page.body.toString('utf8'), page.url) : []), `https://${h}/favicon.ico`]
      for (const c of candidates.slice(0, 5)) {
        const r = await this.get_(c, ICON_MAX, 'image/*').catch(() => null)
        const type = r && sniff(r.body, r.type)
        if (r && type) return { type, body: r.body }
      }
    }
    return null
  }

  /** One https request, its redirects followed by hand, each hop's address checked first. */
  private async get_(start: string, max: number, accept: string): Promise<{ body: Buffer; type: string; url: string }> {
    let url = start
    for (let hop = 0; hop <= HOPS; hop++) {
      const u = new URL(url)
      if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) throw new Error('not a public https address') // i18n-ignore: internal, caught, never shown
      const host = iconHost(u.hostname)
      if (!host) throw new Error('not a public name') // i18n-ignore: internal, caught, never shown
      const ips = await this.lookup(host)
      if (!ips.length || ips.some(privateAddress)) throw new Error('private address') // i18n-ignore: internal, caught, never shown
      const res = await this.fetch(u.href, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept, 'user-agent': 'Mozilla/5.0 (compatible; weevils link icons)' } })
      if (res.status >= 300 && res.status < 400) {
        const to = res.headers.get('location')
        if (!to) throw new Error('redirect without a place') // i18n-ignore: internal, caught, never shown
        url = new URL(to, u).href
        continue
      }
      if (!res.ok || !res.body) throw new Error(`answered ${res.status}`) // i18n-ignore: internal, caught, never shown
      const declared = Number(res.headers.get('content-length') ?? 0)
      if (declared > max) throw new Error('too big') // i18n-ignore: internal, caught, never shown
      const chunks: Buffer[] = []
      let size = 0
      const reader = res.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > max) {
          await reader.cancel().catch(() => undefined)
          // A page longer than what is read still has its icons in its head.
          if (accept === 'text/html') break
          throw new Error('too big') // i18n-ignore: internal, caught, never shown
        }
        chunks.push(Buffer.from(value))
      }
      return { body: Buffer.concat(chunks), type: (res.headers.get('content-type') ?? '').toLowerCase(), url: u.href }
    }
    throw new Error('too many redirects') // i18n-ignore: internal, caught, never shown
  }

  private file(host: string) {
    return path.join(this.dir, host)
  }

  private read(host: string): { at: number; icon: SiteIcon | null } | null {
    try {
      const meta = JSON.parse(fs.readFileSync(`${this.file(host)}.json`, 'utf8')) as { at: number; type?: string }
      if (!meta.type) return { at: meta.at, icon: null }
      return { at: meta.at, icon: { type: meta.type, body: fs.readFileSync(this.file(host)) } }
    } catch {
      return null
    }
  }

  private write(host: string, icon: SiteIcon | null) {
    try {
      fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 })
      if (icon) fs.writeFileSync(this.file(host), icon.body)
      else fs.rmSync(this.file(host), { force: true })
      fs.writeFileSync(`${this.file(host)}.json`, JSON.stringify({ at: this.now(), ...(icon ? { type: icon.type } : {}) }))
    } catch {
      // Nothing kept: asked again next time.
    }
  }

  /** What is kept for a host, without asking anyone (the pages weevils builds draw it inline). */
  kept(raw: string): SiteIcon | null {
    const host = iconHost(raw)
    return host ? this.read(host)?.icon ?? null : null
  }
}

/** The headers an icon is served with: kept a week by the phone, never run as a page (an SVG with a script). */
export const iconHeaders = (type: string): Record<string, string> => ({
  'content-type': type,
  'cache-control': 'private, max-age=604800',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
})

// ---------------------------------------------------------------- the pages weevils builds

const MARKS_DIR = path.join(import.meta.dirname, '..', 'public', 'link-icons')
const svgData = new Map<string, string>()
function svgMark(file: string): string | undefined {
  if (!svgData.has(file)) {
    try {
      svgData.set(file, `data:image/svg+xml;base64,${fs.readFileSync(path.join(MARKS_DIR, `${file}.svg`)).toString('base64')}`)
    } catch {
      return undefined
    }
  }
  return svgData.get(file)
}

/** A link's mark inside a page weevils builds (server/pages.ts), which is sandboxed and so draws it from the page
 *  itself: a brand's shape (mask), a site's icon kept here (img), else the globe; a site not asked yet is asked now,
 *  for the page's next build. */
export function pageMark(href: string, icons?: LinkIcons): { mask?: string; img?: string } | undefined {
  const host = linkHost(href)
  if (!host) return undefined
  const brand = brandOf(host)
  if (brand) {
    const mask = svgMark(brand.slug)
    return mask ? { mask } : undefined
  }
  const kept = icons?.kept(host)
  if (kept && kept.body.length <= 24 * 1024) return { img: `data:${kept.type};base64,${kept.body.toString('base64')}` }
  if (!kept && icons) void icons.get(host).catch(() => undefined)
  const web = svgMark('_web')
  return web ? { mask: web } : undefined
}
