// The mark a link wears before its words (docs/LINKS.md, « A logo on every link », 2026-12-15): where the tap goes,
// seen before it is read. A known site: its brand's mark (public/link-icons, shared/link-brands.ts), drawn in the
// link's own colour so it reads on every theme. Any other site: its own icon, which weevils' server fetched and kept
// (server/link-icons.ts; the phone never calls the site to draw a link), else a plain globe. A place in weevils (a
// session, a page, For you, an action done here): weevils' own mark. Same size as the text, on its baseline, part of
// the link (a tap on it is a tap on the link), held on the line with the link's first word.
import { useState, type CSSProperties, type ReactNode } from 'react'
import { brandOf, iconHost, linkHost } from '../../shared/link-brands'
import './link-mark.css'

/** Sites whose icon weevils could not find: drawn with the globe at once, never asked again in this session. */
const missing = new Set<string>()

type Props =
  /** Another site, by the address the link goes to. */
  | { href: string; own?: never; brand?: never; app?: never }
  /** A place in weevils (or something done here). */
  | { own: true; href?: never; brand?: never; app?: never }
  /** A brand named outright (an action of weevils that goes through it: « connect your GitHub »). */
  | { brand: string; href?: never; own?: never; app?: never }
  /** Another app's address on the phone (exp://…). */
  | { app: true; href?: never; own?: never; brand?: never }

const masked = (file: string, cls = ''): ReactNode => (
  <span className={`lk-mark${cls}`} style={{ '--lk-icon': `url(/link-icons/${file}.svg)` } as CSSProperties} aria-hidden="true" />
)

export function LinkMark(p: Props) {
  const [, redraw] = useState(0)
  if (p.own) return masked('_weevils', ' lk-mark-own')
  if (p.app) return masked('_app')
  if (p.brand) return masked(p.brand)
  const host = linkHost(p.href ?? '')
  const brand = brandOf(host)
  if (brand) return masked(brand.slug)
  const h = iconHost(host)
  if (!h || missing.has(h)) return masked('_web')
  return (
    <img
      className="lk-mark lk-fav"
      src={`/api/link-icon/${h}`}
      alt=""
      aria-hidden="true"
      decoding="async"
      draggable={false}
      onError={() => {
        missing.add(h)
        redraw((n) => n + 1)
      }}
    />
  )
}

/** A link's words with its mark: the mark and the first word never part at a line's end (a long first word may). */
export function Marked({ mark, children }: { mark: ReactNode; children: string }) {
  const at = children.search(/\s/)
  const first = at < 0 ? children : children.slice(0, at)
  if (first.length > 24) return <>{mark}{children}</>
  return (
    <>
      <span className="lk-lead">{mark}{first}</span>
      {at < 0 ? null : children.slice(at)}
    </>
  )
}
