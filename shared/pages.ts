// Living links (docs/LINKS.md): a small self-hosted page a session or an automation publishes with `weevils page`,
// opened at /p/<kind>/<slug> on the weevils host, behind the weevils login. Shared by the server and the app.

/** What a page opens; each kind has its own signature colour in the app (src/ui/living-link.css). A « proposal » is
 *  drawn by the app itself, never in a frame (shared/proposal.ts). */
export const PAGE_KINDS = ['opportunities', 'library', 'preview', 'report', 'render', 'proposal'] as const
export type PageKind = (typeof PAGE_KINDS)[number]

export const isPageKind = (k: unknown): k is PageKind => typeof k === 'string' && (PAGE_KINDS as readonly string[]).includes(k)

/** Public description of a page, as GET /api/pages lists it. */
export interface PageInfo {
  slug: string
  kind: PageKind
  title: string
  /** Path on the weevils host: /p/<kind>/<slug> */
  path: string
  updatedAt: number
  /** The page it sits under (its slug), as a sub-page sits in a Notion page: the side bar shows it when its parent is
   *  unfolded, the parent's screen lists it. Absent: a page of its own. */
  parent?: string
}

const PATH_RE = new RegExp(`^/p/(${PAGE_KINDS.join('|')})/([a-z0-9][a-z0-9-]{0,79})/?$`)

export const pagePath = (kind: PageKind, slug: string) => `/p/${kind}/${slug}`

/** The app's own address for a page: the app opens, then the page in it (a proposal page has no file to show alone).
 *  /#p=/p/<kind>/<slug> */
export const appPageHash = (p: string) => `#p=${p}`
/** The page an app address names (#p=/p/<kind>/<slug>), if it is one. */
export function pageOfHash(hash: string): { kind: PageKind; slug: string; path: string } | undefined {
  const m = /^#p=(\/p\/[a-z]+\/[a-z0-9][a-z0-9-]{0,79})$/.exec(hash)
  return m ? pageLink(m[1]) : undefined
}

/** A link to a page, whatever host it was written with (the public address, or this machine's when there is none).
 * `hosts`: the hosts that are this weevils (the app's own, its public one). Loopback always counts: a link printed on a
 * machine without a domain is still ours. */
export function pageLink(href: string, hosts: string[] = []): { kind: PageKind; slug: string; path: string } | undefined {
  let u: URL
  try {
    u = new URL(href, 'http://local')
  } catch {
    return undefined
  }
  // The page's own address, or the app's address for it (/#p=/p/<kind>/<slug>, where /p/proposal/… lands).
  const inApp = u.pathname === '/' || u.pathname === '' ? /^#p=(\/p\/[^#?]+)$/.exec(u.hash)?.[1] : undefined
  const m = PATH_RE.exec(inApp ?? u.pathname)
  if (!m) return undefined
  const host = u.host.toLowerCase()
  const ours = host === 'local' || /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(host) || hosts.some((h) => !!h && h.toLowerCase() === host)
  if (!ours) return undefined
  const kind = m[1] as PageKind
  return { kind, slug: m[2], path: pagePath(kind, m[2]) }
}

/** kebab-case, a-z0-9 only, at most 60 characters: a title becomes a stable address. */
export function slugOf(title: string): string {
  const s = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')
  return s || 'page'
}

/** Preserve page destinations even when a feed headline is shortened to plain words. */
export function pageLinks(text: string, hosts: string[] = []): { href: string; label?: string }[] {
  const out = new Map<string, { href: string; label?: string }>()
  const add = (href: string, label?: string) => {
    const p = pageLink(href, hosts)
    if (p && !out.has(p.path)) out.set(p.path, { href: p.path, label })
  }
  const rest = text.replace(/\[([^\]\n]+)\]\(([^\s)]+)\)/g, (_, label, href) => { add(href, label); return ' ' })
  for (const m of rest.matchAll(/(?:https?:\/\/[^\s<>"')]+|\/p\/[^\s<>"')]+)/g)) add(m[0].replace(/[.,;!?]+$/, ''))
  return [...out.values()]
}
