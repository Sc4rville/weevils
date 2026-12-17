// A page inside weevboss's thread (r1354, reworked r1398–r1407 at the owner's word, 17 Dec 21:18: « la page tu me l'incrustes
// sur le chat weevboss en mode style mockup fin écran »): a reply that links one of this weevils' pages ends with the
// page itself, small, in For you's own phone mockup (src/ui/foryou-mockup.tsx), lying flat; a tap opens the page full
// width. Inside the screen, the page as it looks on a phone, shrunk: a Markdown page and a proposal are drawn by the app
// in the theme's own look (framed, a Markdown page was a foreign black document with underlined links), any other page
// is its own (its look comes from its subject). Nothing scrolls inside: the thread scrolls, the page opens on a tap.
// Only weevboss's newest replies carry one (PEEKS at most in the thread); older ones keep their link.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Message } from '../../shared/api.ts'
import { pageLinks, type PageInfo } from '../../shared/pages.ts'
import type { ProposalView } from '../../shared/proposal.ts'
import { MockupFrame } from '../../src/ui/foryou-mockup.tsx'
import { Prose } from '../../src/ui/bits.tsx'
import { useApp } from '../../src/ui/app-context.tsx'
import { useT } from '../../src/i18n/index.ts'
import M from '../../src/i18n/living-link.ts'

/** How many of the newest replies show their page: enough for « here it is » and the one before, never a wall of pages. */
export const PEEKS = 2

/** The width a page is drawn at inside the mockup's screen, before it is shrunk to fit: a phone's. */
const PHONE_W = 390
/** The shape of the screen (height / width): a phone's, a little shorter, so the reply and the box stay in view. */
const SCREEN = 1.8

/** The page each of weevboss's newest replies shows (message id → page path): its first link to one of this weevils'
 *  pages, each page once, under the newest reply that links it. */
export function peeksOf(messages: readonly Message[], hosts: string[], max = PEEKS): Map<string, string> {
  const out = new Map<string, string>()
  const seen = new Set<string>()
  for (let i = messages.length - 1; i >= 0 && out.size < max; i--) {
    const m = messages[i]
    if (m.role !== 'assistant' || !m.text) continue
    const page = pageLinks(m.text, hosts).map((l) => l.href).find((p) => !seen.has(p))
    if (!page) continue
    out.set(m.id, page)
    seen.add(page)
  }
  return out
}

/** A page's Markdown, its relative pictures and links made to point inside the page's own folder. */
export function inPage(md: string, path: string): string {
  return md.replace(/(\]\()(?!https?:|\/|#|mailto:|data:)([^)\s]+)/g, (_m, open: string, rel: string) => `${open}${path}/${rel.replace(/^\.\//, '')}`)
}

type Shown = { kind: 'md'; md: string } | { kind: 'proposal'; view: ProposalView } | { kind: 'frame' }

/** What the screen shows, once known: null while asked, false when the page is gone (deleted since). */
function usePage(path: string): { info: PageInfo; shown: Shown } | null | false {
  const slug = path.split('/').filter(Boolean).pop() ?? ''
  const [got, setGot] = useState<{ info: PageInfo; shown: Shown } | null | false>(null)
  useEffect(() => {
    let live = true
    setGot(null)
    const read = (url: string) => fetch(url, { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
    void (async () => {
      const list = (await read('/api/pages')) as { pages?: PageInfo[] } | null
      const info = list?.pages?.find((p) => p.slug === slug)
      if (!live) return
      if (!Array.isArray(list?.pages)) return setGot(null)
      if (!info) return setGot(false)
      if (info.kind === 'proposal') {
        const view = (await read(`/api/pages/${encodeURIComponent(slug)}/proposal`)) as ProposalView | null
        if (live) setGot({ info, shown: view?.items ? { kind: 'proposal', view } : { kind: 'frame' } })
        return
      }
      const md = (await read(`/api/pages/${encodeURIComponent(slug)}/markdown`)) as { markdown?: string } | null
      if (live) setGot({ info, shown: typeof md?.markdown === 'string' ? { kind: 'md', md: inPage(md.markdown, path) } : { kind: 'frame' } })
    })()
    return () => { live = false }
  }, [slug, path])
  return got
}

/** The page drawn at a phone's width, shrunk to the mockup's screen (its words stay a phone's, only smaller). */
function Shrunk({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLSpanElement>(null)
  const [k, setK] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setK(el.clientWidth / PHONE_W)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <span ref={box} className="nx-page-fit">
      <span className="nx-page-phone" style={{ width: PHONE_W, height: k ? `${100 / k}%` : '100%', transform: `scale(${k || 1})` }}>{children}</span>
    </span>
  )
}

/** A proposal as its page draws it, at a glance: why there is a choice, then each option's line with its box. */
function ProposalMini({ view }: { view: ProposalView }) {
  return (
    <div className="nx-page-mini pp">
      <p className="nx-page-mini-t">{view.title}</p>
      <p className="pp-why">{view.why}</p>
      <ul className="nx-page-mini-items">
        {view.items.map((i) => (
          <li key={i.id}><span className={`nx-page-mini-box${i.state !== 'proposed' ? ' on' : ''}`} aria-hidden="true" />{i.title}</li>
        ))}
      </ul>
    </div>
  )
}

/** The page at the end of the reply, in a phone lying flat on the thread; a tap opens it full width. */
export function PagePeek({ path }: { path: string }) {
  const t = useT(M)
  let app: ReturnType<typeof useApp> | null = null
  try {
    app = useApp()
  } catch {}
  const page = usePage(path)
  const screen = useMemo(() => {
    if (!page) return null
    const s = page.shown
    if (s.kind === 'md') return <div className="nx-page-mini"><Prose text={s.md} /></div>
    if (s.kind === 'proposal') return <ProposalMini view={s.view} />
    return (
      <iframe
        src={path}
        title={t.frame}
        loading="lazy"
        tabIndex={-1}
        aria-hidden="true"
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
      />
    )
  }, [page, path, t.frame])
  if (!page) return null
  // Its words are a picture of the page here (nothing in it takes a tap): the whole phone is one link to the page.
  const open = () => {
    if (app) app.push({ kind: 'webpage', path, title: page.info.title, pageKind: page.info.kind })
    else location.assign(path)
  }
  return (
    <div className="nx-page-in" role="link" tabIndex={0} aria-label={page.info.title} data-page={page.shown.kind}
      onClick={open} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } }}>
      <MockupFrame kind="phone" sr={SCREEN} side={-1}>
        <Shrunk>{screen}</Shrunk>
      </MockupFrame>
    </div>
  )
}
