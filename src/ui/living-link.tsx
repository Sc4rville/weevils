// Living links (docs/LINKS.md): what you can tap in a text is bold, in the colours of what the tap does (look, open, do,
// web: shared/link-colors.ts), slowly drifting; nothing you can't tap wears a colour. A link to a page weevils serves
// (/p/<kind>/<slug>) is a result to look at: a tap opens the page in place, full width, behind the weevils login.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { api } from '../api'
import { device } from './setup'
import { pageLink, type PageInfo, type PageKind } from '../../shared/pages'
import { useT } from '../i18n'
import M from '../i18n/living-link'
import { useApp } from './app-context'
import { Icon } from './icons'
import { PageDelete } from './page-delete'
import { Shell } from './shell'
import { GoneBack, useGoneTitle } from './gone'
import './living-link.css'
import { linkCss } from '../../shared/link-colors'
import { startSideTalk, startTour } from './tour-bus'
import { TRIES, type Try } from '../../shared/setup'
import { readCopyLink } from '../../shared/key-sources'
import { copyText } from './copy'
import { ownHosts } from './own-hosts'
import { showWhatItSays } from './follow'
import { LinkMark, Marked } from './link-mark'
import { isBareLabel } from '../../shared/link-brands'

// The colours of each category in each theme (shared/link-colors.ts), once per document.
if (typeof document !== 'undefined' && !document.getElementById('lk-colors')) {
  const style = document.createElement('style')
  style.id = 'lk-colors'
  style.textContent = linkCss()
  document.head.append(style)
}

/** A page link written in a message or a post, if it is one of this weevils' pages. */
export const livingLink = (href: string) => pageLink(href, ownHosts())

// The titles of the pages, for a bare link: fetched once, refreshed at most every minute.
let titles: Map<string, PageInfo> = new Map()
let fetchedAt = 0
const subs = new Set<() => void>()
function refresh() {
  if (Date.now() - fetchedAt < 60_000) return
  fetchedAt = Date.now()
  fetch('/api/pages', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { pages?: PageInfo[] } | null) => {
      if (!d?.pages) return
      titles = new Map(d.pages.map((p) => [p.slug, p]))
      subs.forEach((f) => f())
    })
    .catch(() => {})
}
const subscribe = (f: () => void) => {
  subs.add(f)
  return () => void subs.delete(f)
}

export function LivingLink({ href, label }: { href: string; label?: string }) {
  const link = livingLink(href)!
  // Outside the app (a test, a static render) the link is a plain link.
  let app: ReturnType<typeof useApp> | null = null
  try {
    app = useApp()
  } catch {}
  const known = useSyncExternalStore(subscribe, () => titles.get(link.slug))
  useEffect(() => {
    if (!label || label === href) refresh()
  }, [label, href])
  const bare = !label || label === href
  const text = bare ? known?.title ?? link.slug.replace(/-/g, ' ') : label
  return (
    <a
      className="living lk-look"
      href={link.path}
      onClick={(e) => {
        e.stopPropagation()
        if (!app || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
        e.preventDefault()
        app.push({ kind: 'webpage', path: link.path, title: text, pageKind: link.kind })
      }}
    >
      <Marked mark={<LinkMark own />}>{text}</Marked>
    </a>
  )
}

/**
 * A link to a place in the app, written by weevboss: `/#s=<session id or its first 8 characters>` opens that session,
 * `/#foryou` opens For you (both « open », blue); `/#do=…` and an answer do something right there (« do », green); a
 * provider's sign-in page leaves for its site (« web », amber). A tap on the first ones stays in the app.
 */
/** An answer written in weevboss's thread under a blocking question (server/blocking-asks.ts): a dialog's option of a
 *  session (/#ans=s/<session>/<choice>), a For you decision's choice (/#ans=d/<post>/<decision>/<choice>), or an
 *  answer of a session question's card (/#ans=f/<post>/<action>: the same tap as on the card, sent into the session). */
export type Answer = { to: 'session'; session: string; choice: string } | { to: 'decision'; item: string; decision: string; choice: string } | { to: 'post'; item: string; action: string }
export function readAnswer(hash: string): Answer | undefined {
  const m = /^#ans=([sdf])\/([^/]+)\/([^/]+)(?:\/([^/]+))?$/.exec(hash)
  if (!m) return undefined
  let parts: string[]
  try {
    parts = [m[2], m[3], m[4]].filter((x): x is string => x !== undefined).map(decodeURIComponent)
  } catch {
    return undefined
  }
  if (parts.some((x) => !x || x.length > 200)) return undefined
  if (m[1] === 's' && parts.length === 2 && /^[A-Za-z0-9_-]{4,}$/.test(parts[0])) return { to: 'session', session: parts[0], choice: parts[1] }
  if (m[1] === 'd' && parts.length === 3) return { to: 'decision', item: parts[0], decision: parts[1], choice: parts[2] }
  if (m[1] === 'f' && parts.length === 2) return { to: 'post', item: parts[0], action: parts[1] }
  return undefined
}

export function appLink(href: string): { kind: 'session'; id: string } | { kind: 'foryou' } | { kind: 'do'; action: DoAction } | { kind: 'open'; url: string; code: string } | { kind: 'answer'; answer: Answer } | undefined {
  let u: URL
  try {
    u = new URL(href, 'http://local')
  } catch {
    return undefined
  }
  const ours = u.host === 'local' || ownHosts().includes(u.host.toLowerCase())
  if (!ours || (u.pathname !== '/' && u.pathname !== '')) return undefined
  const s = /^#s=([A-Za-z0-9_-]{4,})$/.exec(u.hash)
  if (s) return { kind: 'session', id: s[1] }
  const d = /^#do=([a-z]+(?:\.[a-z]+)?|claude\.[A-Za-z0-9_-]{1,64})$/.exec(u.hash)
  if (d && isDoAction(d[1])) return { kind: 'do', action: d[1] }
  const answer = readAnswer(u.hash)
  if (answer) return { kind: 'answer', answer }
  // A provider's page that asks for a code (GitHub's and Codex's sign-ins): the tap copies the code and opens the page.
  const open = readCopyLink(u.hash)
  if (open) return { kind: 'open', ...open }
  return /^#foryou$/.test(u.hash) ? { kind: 'foryou' } : undefined
}

/** What a link in weevboss's own words does where it is (server/setup.ts act): sign GitHub in, sign Claude in again,
 *  pick Codex instead of Claude, set a server up, « later », show the recovery code; the onboarding's
 *  answers (which conversations to keep, each step's « skip »), the tour, the phone, notifications, another computer,
 *  a side talk, a second account, the examples to try (try.<example>, server/onboarding.ts TRIES), « ask me first » (agents ask before
 *  acting), and Claude's sign-in on another machine of yours (claude.<machine id>, server/machine-claude.ts), npm's
 *  sign-in by link. Never a button: a living link in the sentence (2026-11-22). */
export const DO_ACTIONS = [
  'github', 'npm', 'codex', 'claude', 'server', 'later', 'recovery', 'tour', 'phone', 'push', 'computer', 'ask', 'side', 'account', 'sync',
  // The onboarding (server/onboarding.ts): which conversations to keep (or not now), and each step's skip. sync: that question, later (consent.ts).
  'convs.all', 'convs.since', 'convs.pick', 'convs.skip', 'skip.claude', 'skip.phone', 'skip.github',
] as const
export type DoAction = (typeof DO_ACTIONS)[number] | `try.${Try}` | `claude.${string}`
const isDoAction = (x: string): x is DoAction =>
  (DO_ACTIONS as readonly string[]).includes(x) || (x.startsWith('try.') && (TRIES as readonly string[]).includes(x.slice(4))) || /^claude\.[A-Za-z0-9_-]{1,64}$/.test(x)

export function AppLink({ href, label }: { href: string; label: string }) {
  const link = appLink(href)!
  let app: ReturnType<typeof useApp> | null = null
  try {
    app = useApp()
  } catch {}
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  // A do-link the server refused or never answered: it blinks twice, tap it again.
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!failed) return
    const t = window.setTimeout(() => setFailed(false), 2500)
    return () => window.clearTimeout(t)
  }, [failed])
  // A bare session address (« /#s=1a2b3c4d ») is shown by the session's own title.
  const session = link.kind === 'session' && isBareLabel(label, href) ? app?.snap.sessions.find((x) => x.id === link.id || x.id.startsWith(link.id)) : undefined
  const shown = session?.title || label
  if (link.kind === 'open')
    return (
      // A real link to the provider's page, in a new tab; the code it will ask for is on the clipboard by then.
      <a className="living lk-web" href={link.url} target="_blank" rel="noopener noreferrer" onClick={(e) => (e.stopPropagation(), void copyText(link.code))}>
        <Marked mark={<LinkMark href={link.url} />}>{label}</Marked>
      </a>
    )
  return (
    <a
      className={`living ${link.kind === 'do' || link.kind === 'answer' ? 'lk-do' : 'lk-open'}${busy ? ' busy' : ''}${sent ? ' sent' : ''}${failed ? ' failed' : ''}`}
      href={href}
      aria-busy={busy || undefined}
      onClick={(e) => {
        e.stopPropagation()
        if (link.kind === 'answer') {
          // The very answer the session's card or For you would send; refused (the question moved on), its place opens.
          e.preventDefault()
          if (busy || sent) return
          setBusy(true)
          const a = link.answer
          void (a.to === 'session' ? api.key(a.session, `choice:${a.choice}`) : a.to === 'post' ? api.foryouAct(a.item, a.action) : api.foryouDecide(a.item, a.decision, [a.choice]))
            .then(() => setSent(true))
            .catch(() => {
              if (!app) return
              if (a.to !== 'session') return app.push({ kind: 'foryou' })
              const full = app.snap.sessions.find((x) => x.id === a.session) ?? app.snap.sessions.find((x) => x.id.startsWith(a.session))
              app.push({ kind: 'session', id: full?.id ?? a.session })
            })
            .finally(() => setBusy(false))
          return
        }
        if (link.kind === 'do') {
          // Done here, whatever the app around it: the answer comes in weevboss's thread.
          e.preventDefault()
          if (busy) return
          // The tour plays here when this app has one (next); else the server says where it is.
          if (link.action === 'tour' && startTour()) return
          // A side talk opens here when this app has them; the server only notes it was tried.
          if (link.action === 'side' && startSideTalk()) return void api.setupDo('sided', device()).catch(() => undefined)
          // At once: the link breathes while it is done (and a phone ticks); then what weevils says comes under the eyes.
          setBusy(true)
          setFailed(false)
          navigator.vibrate?.(8)
          const show = showWhatItSays(e.currentTarget)
          void api.setupDo(link.action, device())
            .then((r) => show(r.said), () => (show(), setFailed(true)))
            .finally(() => setBusy(false))
          return
        }
        if (!app || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
        e.preventDefault()
        if (link.kind === 'foryou') return app.push({ kind: 'foryou' })
        // weevboss writes the short id it reads in its session list; the app opens the full one.
        const full = app.snap.sessions.find((x) => x.id === link.id) ?? app.snap.sessions.find((x) => x.id.startsWith(link.id))
        app.push({ kind: 'session', id: full?.id ?? link.id })
      }}
    >
      <Marked mark={markOf(link)}>{sent ? `${shown} ✓` : shown}</Marked>
    </a>
  )
}

/** The mark of an in-app link: an action that goes through a brand wears it (connect GitHub, sign npm or Claude in),
 *  anything else (a session, For you, an answer, an action of weevils') weevils' own. */
function markOf(link: NonNullable<ReturnType<typeof appLink>>) {
  if (link.kind === 'do') {
    const brand = link.action === 'github' ? 'github' : link.action === 'npm' ? 'npm' : link.action === 'claude' || link.action.startsWith('claude.') ? 'claude' : undefined
    if (brand) return <LinkMark brand={brand} />
  }
  return <LinkMark own />
}

/** Whether a page still exists, read fresh each time a page opens (a page published a minute ago is there): null
 *  while asking or when weevils can't say, false only when its list answered without it. */
export function usePageHere(path: string): boolean | null {
  const slug = path.split('/').filter(Boolean).pop() ?? ''
  const [here, setHere] = useState<boolean | null>(null)
  useEffect(() => {
    let live = true
    setHere(null)
    fetch('/api/pages', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { pages?: { slug: string }[] } | null) => { if (live && Array.isArray(d?.pages)) setHere(d.pages.some((p) => p.slug === slug)) })
      .catch(() => {})
    return () => { live = false }
  }, [slug])
  return here
}

/** A chat a connected app saved in the weevbook, at /t/<thread> (server/connector/thread-page.ts): « The full chat »
 *  under its messages, and weevboss's links to it. Read in the app, like a page: on an iPhone's home-screen app the
 *  link's old new tab never opened (16 Dec, « je clique, ça arrive sur rien »). */
export function chatCopyLink(href: string): { id: string; path: string } | undefined {
  let u: URL
  try {
    u = new URL(href, 'http://local')
  } catch {
    return undefined
  }
  const m = /^\/t\/([0-9A-HJKMNP-TV-Z]{26})\/?$/.exec(u.pathname)
  if (!m || !(u.host === 'local' || ownHosts().includes(u.host.toLowerCase()))) return undefined
  return { id: m[1], path: `/t/${m[1]}` }
}

export function ChatCopyLink({ href, label }: { href: string; label: string }) {
  const link = chatCopyLink(href)!
  let app: ReturnType<typeof useApp> | null = null
  try {
    app = useApp()
  } catch {}
  return (
    <a
      className="living lk-look"
      href={link.path}
      onClick={(e) => {
        e.stopPropagation()
        if (!app || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
        e.preventDefault()
        // The link's own words are not the chat's title: the page reads it from the chat (chat-copy.tsx).
        app.push({ kind: 'chat', id: link.id, title: '' })
      }}
    >
      <Marked mark={<LinkMark own />}>{label}</Marked>
    </a>
  )
}

/** The page itself, in the app: its title, then the page. A page that was deleted says so in one line and takes the
 *  reader back, never an empty frame or the browser's « refused to connect ». */
export function WebPage({ path, title: given, pageKind }: { path: string; title: string; pageKind: PageKind }) {
  const t = useT(M)
  const here = usePageHere(path)
  const goneTitle = useGoneTitle()
  // Opened from its address alone (a notification, a link from outside), it only knew its slug: its real title.
  const slug = path.split('/').pop() ?? ''
  const bare = given === slug.replace(/-/g, ' ')
  const known = useSyncExternalStore(subscribe, () => titles.get(slug))
  useEffect(() => {
    if (bare) refresh()
  }, [bare])
  const title = bare ? known?.title ?? given : given
  // Its place among the pages, as in Notion: the page it sits under, and its own sub-pages (server/page-band.ts).
  const { snap, push } = useApp()
  const band = snap.pageBand ?? []
  const parent = band.find((p) => p.slug === band.find((x) => x.slug === slug)?.parent)
  const kids = band.filter((p) => p.parent === slug)
  const go = (p: { path: string; title: string; kind: PageKind }) => push({ kind: 'webpage', path: p.path, title: p.title, pageKind: p.kind })
  const family = parent || kids.length ? (
    <span className="lp-family">
      {parent && <button className="living lk-look lp-up" onClick={() => go(parent)}><Icon name="chevron" dir="left" />{parent.title}</button>}
      {kids.map((k) => <button key={k.slug} className="living lk-look" onClick={() => go(k)}>{k.title}</button>)}
    </span>
  ) : undefined
  // Opened: the posts that brought this page are results seen, on every device (shared/results.ts).
  useEffect(() => {
    api.resultsSeen?.({ page: path })?.catch(() => undefined)
  }, [path])
  if (here === false)
    return (
      <Shell slot="agent" kicker={t.kind(pageKind)} title={goneTitle}>
        <GoneBack />
      </Shell>
    )
  return (
    <Shell
      slot="agent"
      kicker={t.kind(pageKind)}
      title={title}
      meta={family}
      actions={
        <>
          {/* Asked once in place; deleted, the screen goes back (src/ui/page-delete.tsx). */}
          <PageDelete slug={path.split('/').filter(Boolean).pop() ?? ''} />
          <a className="key" href={path} target="_blank" rel="noreferrer" aria-label={t.openTab}>
            <Icon name="external" />
          </a>
        </>
      }
    >
      <div className={family ? 'lp-frame lp-in-family' : 'lp-frame'}>
        <iframe
          src={path}
          title={t.frame}
          sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"
          allow="clipboard-write; fullscreen; autoplay"
          referrerPolicy="no-referrer"
        />
      </div>
    </Shell>
  )
}
