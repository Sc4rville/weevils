// The « pages » band of next's side bar (docs/LINKS.md, « The pages band »): every page of theirs as a tree of documents,
// as in Notion (a page and its sub-pages), the pages at the top only until one is unfolded, the settled ones folded;
// each deleted from its own screen. A choice page sits here too, calm: a quick way to steer, never a gate. A new page starts on a nearly blank screen, a couple of ideas drawn from their own weevils (their automations,
// their projects) softly taking turns in the middle; a tap on one, or their own words, starts it. Then the page is
// built in a conversation: the app's own session page, the page itself sitting with the thread and reloading each time
// its files change. A page published elsewhere (a report) can sit in the band too: it opens as any living link does.
import { AnimatePresence, motion } from 'motion/react'
import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { BandPage, Snapshot } from '../../shared/api.ts'
import { useApp, type Page } from '../../src/ui/app-context.tsx'
import { Collapse, Composer } from '../../src/ui/bits.tsx'
import { useT } from '../../src/i18n/index.ts'
import PB from '../../src/i18n/page-band.ts'
import { Icon } from '../../src/ui/icons.tsx'
import { PageDelete } from '../../src/ui/page-delete.tsx'
import { PageView, SessionSide } from '../../src/ui/pages.tsx'
import { seedPending } from '../../src/ui/pending.ts'
import { selfProject } from '../../src/ui/recursive-identity.ts'
import { Shell } from '../../src/ui/shell.tsx'
import { call } from './data.ts'
import { foldPrefs, saveFold } from './fold.ts'
import { PinMark } from './pin.tsx'

/** The band's colour, and its pages' (a new page, a page being built). */
export const PAGES_SLOT = 'p10'

/** next's own pages, beside the app's. */
export type PagesPage = { kind: 'pages-new' } | { kind: 'page-studio'; slug: string }
/** The person's own column's page, « Just for you » (own.tsx NextOwnPage). */
export type NxPage = Page | PagesPage | { kind: 'own' } | { kind: 'auto-conv'; id: string } | { kind: 'site'; id: string }

/** Opens a page of the band: one made here, in its studio; one published elsewhere, as a living link. */
export function pageOf(p: BandPage): NxPage {
  return p.session ? { kind: 'page-studio', slug: p.slug } : { kind: 'webpage', path: p.path, title: p.title, pageKind: p.kind }
}

// ---------------------------------------------------------------- the band

/** A page's mark: a page being built wears the turning star, any other the page's own (a choice too: never a « ? »,
 *  never a session's « waits »: nothing is held up by it). */
export function PageMark({ p }: { p: BandPage }) {
  if (p.state === 'building') return <span className="spin fluo"><Icon name="star" /></span>
  return <Icon name="page" />
}

/** The one line under a page's name: a choice's options, or what is being built; else none. */
export function pageSub(p: BandPage, t: { waits: (n: number) => string; building: (n: number) => string }): string {
  return p.state === 'waits' ? t.waits(p.count ?? 0) : p.state === 'building' ? t.building(p.count ?? 0) : ''
}

/** The band as a tree (server/page-band.ts smartBand): the pages at the top, and each page's sub-pages in order, newest
 *  first. A sub-page whose parent is not in the list stands at the top. */
export function pageTree(list: readonly BandPage[]): { top: BandPage[]; under: (slug: string) => BandPage[] } {
  const slugs = new Set(list.map((p) => p.slug))
  const kids = new Map<string, BandPage[]>()
  const top: BandPage[] = []
  for (const p of list) {
    if (p.parent && p.parent !== p.slug && slugs.has(p.parent)) kids.set(p.parent, [...(kids.get(p.parent) ?? []), p])
    else top.push(p)
  }
  return { top, under: (slug) => kids.get(slug) ?? [] }
}

/** Every page of this weevils (server/page-band.ts), as a tree of documents: only the pages at the top, the ones alive
 *  first, then the newest; a page holding sub-pages unfolds them with its chevron, folded until then (the choice kept
 *  on the device). The settled ones wait under « N earlier ». The list scrolls inside its own space, the side bar
 *  never grows with it. */
export function PagesSection({ snap, page, openSlugs, pinned = false, onUnpin }: { snap: Snapshot; page: (p: NxPage) => void; openSlugs: Set<string>; pinned?: boolean; onUnpin?: () => void }) {
  const t = useT(PB)
  const list = snap.pageBand ?? []
  const { top, under } = useMemo(() => pageTree(list), [list])
  const shown = top.filter((p) => !p.earlier)
  const earlier = top.filter((p) => p.earlier)
  const [folded, setFolded] = useState(() => !!foldPrefs().__pages)
  // « N earlier » stays folded until a tap opens it, and the choice is kept on the device.
  const [more, setMore] = useState(() => foldPrefs()['__pages/earlier'] === false)
  // Sub-pages: folded by default; a page unfolded stays so on this device.
  const [open, setOpen] = useState<Set<string>>(() => new Set(Object.entries(foldPrefs()).flatMap(([k, v]) => (k.startsWith('__pages/tree/') && v === false ? [k.slice(13)] : []))))
  const toggle = (slug: string) => setOpen((s) => {
    const n = new Set(s)
    if (n.has(slug)) n.delete(slug)
    else n.add(slug)
    saveFold(`__pages/tree/${slug}`, !n.has(slug))
    return n
  })
  // Its name folds its pages, like every band's; with no page yet there is nothing to fold: it starts the first one.
  const head = () => (list.length ? setFolded((v) => (saveFold('__pages', !v), !v)) : page({ kind: 'pages-new' }))
  const row = (p: BandPage, i: number, depth = 0): ReactNode => {
    const sub = pageSub(p, t)
    const kids = under(p.slug)
    const unfolded = kids.length > 0 && open.has(p.slug)
    const main = (
      <button className={`nx-row nx-sub ${depth ? 'nx-run' : ''} ${openSlugs.has(p.slug) ? 'nx-active' : ''}`} style={{ '--step': Math.min(i, 8) } as CSSProperties}
        onClick={() => page(pageOf(p))}>
        {!depth && <span className="nx-mark"><PageMark p={p} /></span>}
        <span className="nx-row-text">
          <span className="nx-row-title">{p.title}</span>
          {sub && <span className="nx-row-sub">{sub}</span>}
        </span>
      </button>
    )
    if (!kids.length) return <Fragment key={p.slug}>{main}</Fragment>
    return (
      <Fragment key={p.slug}>
        <div className="nx-page-line" style={{ '--step': Math.min(i, 8) } as CSSProperties}>
          {main}
          <div className="chars">
            <button className="ch" aria-expanded={unfolded} aria-label={unfolded ? t.hideSub(p.title) : t.showSub(p.title, kids.length)} onClick={() => toggle(p.slug)}>
              <Icon name="chevron" dir={unfolded ? 'up' : 'down'} />
            </button>
          </div>
        </div>
        <Collapse open={unfolded}>
          {unfolded && kids.map((k, j) => row(k, i + j + 1, depth + 1))}
        </Collapse>
      </Fragment>
    )
  }
  return (
    <section className="nx-project nx-autos nx-pages band" style={{ '--c': `var(--${PAGES_SLOT})` } as CSSProperties}>
      <div className="nx-project-line">
        <button className="nx-row nx-project-head nx-repo-row" onClick={head} aria-expanded={list.length ? !folded : undefined}>
          <span className="nx-repo-mark"><Icon name="page" />{pinned && <PinMark name="pages" onUnpin={onUnpin} />}</span>
          <span className="nx-row-title nx-project-name">pages</span>
        </button>
        <div className="chars">
          <button className="ch" aria-label="New page" onClick={() => page({ kind: 'pages-new' })}><Icon name="plus" /></button>
        </div>
      </div>
      <Collapse open={!folded}>
        <div className="nx-pages-tree">
          {shown.map((p, i) => row(p, i))}
          {more && earlier.map((p, i) => row(p, shown.length + i))}
        </div>
        {earlier.length > 0 && (
          <button className="nx-row nx-sub nx-more" onClick={() => setMore((v) => (saveFold('__pages/earlier', v), !v))} aria-expanded={more}>
            <span className="nx-mark" />
            <span className="nx-row-text"><span className="nx-row-sub">{more ? t.hideEarlier : t.earlier(earlier.length)}</span></span>
          </button>
        )}
      </Collapse>
    </section>
  )
}

// ---------------------------------------------------------------- a new page

/** A few ideas from the person's own weevils: a visualizer for an automation of theirs, a studio for a project of
 *  theirs, and two that fit anyone's. Taken in turns, the most alive first. */
export function ideasFor(snap: Snapshot): string[] {
  const autos = (snap.optimizers ?? [])
    .filter((o) => o.state !== 'proposed' && o.state !== 'refused' && !o.draft)
    .sort((a, b) => (b.runCount ?? 0) - (a.runCount ?? 0))
    .map((o) => o.title.trim())
    .filter(Boolean)
  const projects = snap.projects
    .filter((p) => p.kind === 'repo' && p.id !== 'auto' && p.id !== 'divers' && !selfProject(p))
    .sort((a, b) => b.lastActivityAt - a.lastActivityAt)
    .map((p) => p.name)
  const forAuto = [(t: string) => `A visualizer for ${t}`, (t: string) => `A live board of every run of ${t}`]
  const forProject = [(n: string) => `A studio for ${n}`, (n: string) => `A map of everything happening in ${n}`]
  const anyone = ['A live map of what my agents are doing right now', 'My week of requests, as a timeline']
  const out: string[] = []
  for (let i = 0; i < 4; i++) {
    if (autos[i]) out.push(forAuto[i % 2](autos[i]))
    if (projects[i]) out.push(forProject[i % 2](projects[i]))
    if (anyone[i]) out.push(anyone[i])
  }
  return [...new Set(out)]
}

/** Two lines in the middle, each taking its turn: one idea fades out as the next fades in, the second line half a
 *  beat after the first. */
function useTurns(count: number, every = 5200): number {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (count < 3) return
    const t = setInterval(() => setN((x) => x + 1), every / 2)
    return () => clearInterval(t)
  }, [count, every])
  return n
}

export function NewPage() {
  const { snap, replace } = useApp()
  const ideas = useMemo(() => ideasFor(snap), [snap.optimizers, snap.projects]) // eslint-disable-line react-hooks/exhaustive-deps
  const n = useTurns(ideas.length)
  // Line one shows the even ideas, line two the odd ones; each moves on every other beat, so only one changes at a time.
  const pick = (line: 0 | 1) => {
    if (ideas.length < 2) return ideas[line]
    const pairs = Math.ceil(ideas.length / 2)
    const turn = Math.floor((n + (line ? 0 : 1)) / 2) % pairs
    return ideas[(turn * 2 + line) % ideas.length]
  }
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const start = async (idea: string) => {
    if (busy) return
    setBusy(idea)
    setErr(null)
    try {
      const r = await call<{ slug: string; session: string }>('POST', '/api/pages/band', { idea })
      // Its first message (the idea) shows at once in its conversation, as for any session launched from the app.
      seedPending(r.session, idea)
      replace({ kind: 'page-studio', slug: r.slug } as unknown as Page)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(null)
    }
  }
  const shown = busy ? [busy] : [pick(0), pick(1)].filter((x): x is string => !!x)
  return (
    <Shell slot={PAGES_SLOT} kicker="pages" title="" scrollHeading
      foot={
        <>
          {err && <div className="in meta" role="status">{err}</div>}
          <Composer draftKey="pages:new" placeholder="A page for…" label="A new page" onSend={start} voice disabled={!!busy} />
        </>
      }>
      <div className="nx-ideas">
        {shown.map((idea, line) => (
          <div key={line} className="nx-idea">
            <AnimatePresence initial={false}>
              <motion.button key={idea} className={`nx-idea-text living lk-do ${busy ? 'busy' : ''}`} onClick={() => void start(idea)} disabled={!!busy}
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.4, ease: 'easeInOut' }}>
                {idea}
              </motion.button>
            </AnimatePresence>
          </div>
        ))}
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------- building a page

/** A page being built: the app's own session page, the page itself sitting with the thread. */
export function PageStudio({ slug }: { slug: string }) {
  const { snap } = useApp()
  const p = snap.pageBand?.find((x) => x.slug === slug)
  const session = p?.session
  const side = useMemo(() => (p ? <LivePage slug={p.slug} path={p.path} title={p.title} /> : null), [p?.slug, p?.path, p?.title]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!p || !session) return null
  return (
    <div className="nx-studio">
      {/* Its delete in the conversation's head, asked once in place (src/ui/page-delete.tsx). */}
      <SessionSide.Provider value={{ side, kicker: 'pages', slot: PAGES_SLOT, actions: <PageDelete slug={p.slug} /> }}>
        <PageView page={{ kind: 'session', id: session }} />
      </SessionSide.Provider>
    </div>
  )
}

/** The page, live: when its files change it loads again underneath, then fades in over the old one (never a blank
 *  flash). Asked every 1.5 s while it is on screen. */
function LivePage({ slug, path, title }: { slug: string; path: string; title: string }) {
  const [frames, setFrames] = useState<{ v: number; ready: boolean }[]>([{ v: 0, ready: false }])
  const last = useRef(0)
  useEffect(() => {
    let off = false
    const ask = () => {
      if (document.hidden) return
      void call<{ stamp: number }>('GET', `/api/pages/band/${slug}/stamp`).then(({ stamp }) => {
        if (off || !stamp) return
        if (!last.current) last.current = stamp
        else if (stamp !== last.current) {
          last.current = stamp
          setFrames((f) => [...f.filter((x) => x.ready).slice(-1), { v: stamp, ready: false }])
        }
      }, () => undefined)
    }
    ask()
    const t = setInterval(ask, 1500)
    return () => { off = true; clearInterval(t) }
  }, [slug])
  const loaded = (v: number) => {
    setFrames((f) => f.map((x) => (x.v === v ? { ...x, ready: true } : x)))
    // Once the new one shows, the older ones go (after its fade).
    setTimeout(() => setFrames((f) => f.filter((x) => x.v >= v)), 450)
  }
  return (
    <div className="nx-live">
      {frames.map((f) => (
        <iframe key={f.v} src={f.v ? `${path}?v=${f.v}` : path} title={title} className={f.ready ? 'ready' : ''} onLoad={() => loaded(f.v)}
          sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"
          allow="clipboard-write; fullscreen; autoplay" referrerPolicy="no-referrer" />
      ))}
    </div>
  )
}
