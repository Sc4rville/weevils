// A page inside weevboss's thread (r1354, docs/design/chat-pages.md): a reply that links one of this weevils' pages
// shows the page itself right under it, live and scrolling within its own height, so a result is seen where it is
// told. Only weevboss's newest replies carry one (PEEKS at most in the thread); older ones keep their link, which
// opens the page full width as before. A proposal is drawn by the app, never framed; a page deleted since shows nothing.
import type { Message } from '../../shared/api.ts'
import { pageLinks } from '../../shared/pages.ts'
import { usePageHere } from '../../src/ui/living-link.tsx'
import { useT } from '../../src/i18n/index.ts'
import M from '../../src/i18n/living-link.ts'

/** How many of the newest replies show their page: enough for « here it is » and the one before, never a wall of frames. */
export const PEEKS = 2

/** The page each of weevboss's newest replies shows (message id → page path): its first link to a page served as a
 *  file, each page once, under the newest reply that links it. */
export function peeksOf(messages: readonly Message[], hosts: string[], max = PEEKS): Map<string, string> {
  const out = new Map<string, string>()
  const seen = new Set<string>()
  for (let i = messages.length - 1; i >= 0 && out.size < max; i--) {
    const m = messages[i]
    if (m.role !== 'assistant' || !m.text) continue
    const page = pageLinks(m.text, hosts).map((l) => l.href).find((p) => !p.startsWith('/p/proposal/') && !seen.has(p))
    if (!page) continue
    out.set(m.id, page)
    seen.add(page)
  }
  return out
}

/** The page, at the reading column's width: its own ground sets it apart from the thread, no line around it. It
 *  scrolls inside; the thread scrolls around it. The same frame as a page opened full width (living-link.tsx WebPage). */
export function PagePeek({ path }: { path: string }) {
  const t = useT(M)
  const here = usePageHere(path)
  if (here === false) return null
  return (
    <div className="nx-page-in">
      <iframe
        src={path}
        title={t.frame}
        loading="lazy"
        sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"
        allow="clipboard-write; fullscreen; autoplay"
        referrerPolicy="no-referrer"
      />
    </div>
  )
}
