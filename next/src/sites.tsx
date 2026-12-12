// A project's running site, inside the app (server/site-proxy.ts, docs/LINKS.md « Your running sites »): a dev server
// on any of the person's machines gets one row under its project, « Open the site », and opens as a page of the app,
// behind the weevils login, sandboxed. No new tab, nothing published. The list is asked while the app is in view.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import type { Project } from '../../shared/api.ts'
import type { RunningSite, RunningSites } from '../../shared/sites.ts'
import { useApp } from '../../src/ui/app-context.tsx'
import { Icon } from '../../src/ui/icons.tsx'
import { Shell } from '../../src/ui/shell.tsx'
import { useT } from '../../src/i18n/index.ts'
import M from '../../src/i18n/sites.ts'
import { call } from './data.ts'
import type { NxPage } from './pages.tsx'

/** How often the list is asked while the app is in view. */
export const SITES_EVERY_MS = 30_000

let sites: RunningSite[] | null = null
/** The last address each site was opened with: an open page keeps its frame when the list briefly misses it. */
const lastOpen = new Map<string, RunningSite>()
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | null = null
let users = 0

function load() {
  if (typeof document !== 'undefined' && document.hidden) return
  void call<RunningSites>('GET', '/api/web/sites').then(
    (d) => {
      const next = Array.isArray(d.sites) ? d.sites : []
      for (const s of next) lastOpen.set(s.id, s)
      if (JSON.stringify(next) === JSON.stringify(sites)) return
      sites = next
      listeners.forEach((f) => f())
    },
    () => undefined,
  )
}

const onVisible = () => {
  if (!document.hidden) load()
}

function subscribe(f: () => void) {
  listeners.add(f)
  if (users++ === 0) {
    load()
    timer = setInterval(load, SITES_EVERY_MS)
    document.addEventListener('visibilitychange', onVisible)
  }
  return () => {
    listeners.delete(f)
    if (--users === 0) {
      if (timer) clearInterval(timer)
      timer = null
      document.removeEventListener('visibilitychange', onVisible)
    }
  }
}

/** Every running site (null until the first answer). */
export function useSites(): RunningSite[] | null {
  return useSyncExternalStore(subscribe, () => sites, () => sites)
}

/** A project's sites, the one named like the project first. */
export const sitesOf = (all: readonly RunningSite[] | null, project: Pick<Project, 'id' | 'name'>): RunningSite[] =>
  (all ?? []).filter((s) => s.projectId === project.id).sort((a, b) => Number(b.name === project.name) - Number(a.name === project.name) || a.port - b.port)

/** Under a project's name in the side bar: one row per running site, the one way to open it. */
export function SiteRows({ project, page }: { project: Project; page: (p: NxPage) => void }) {
  const t = useT(M)
  const mine = sitesOf(useSites(), project)
  if (!mine.length) return null
  return (
    <>
      {mine.map((s, i) => (
        <button key={s.id} className="nx-row nx-sub nx-site-row" style={{ '--step': i } as CSSProperties} onClick={() => page({ kind: 'site', id: s.id })}>
          <span className="nx-mark"><Icon name="page" /></span>
          <span className="nx-row-text"><span className="nx-row-title living lk-look">{mine.length > 1 ? t.openNamed(s.name) : t.open}</span></span>
        </button>
      ))}
    </>
  )
}

/** The site, as a page of the app: its name, reload, a tab of its own if wanted, and the site filling the page. */
export function NextSitePage({ id }: { id: string }) {
  const t = useT(M)
  const { snap, colors } = useApp()
  const all = useSites()
  const site = all?.find((s) => s.id === id) ?? lastOpen.get(id)
  const [round, setRound] = useState(0)
  const [ready, setReady] = useState(false)
  // Each reload shows « opening » until the site's page is in.
  useEffect(() => setReady(false), [round, site?.open])
  const project = site?.projectId ? snap.projects.find((p) => p.id === site.projectId) : undefined
  const slot = (project && colors[project.id]) || 'agent'
  // Above its name, its project's; « site » when they are the same name.
  const kicker = project && project.name !== site?.name ? project.name : t.kicker
  // The site reaches the bottom of the screen, whatever the header above it takes.
  const box = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number | null>(null)
  useLayoutEffect(() => {
    const fit = () => {
      const el = box.current
      if (el) setHeight(Math.max(320, Math.round(window.innerHeight - el.getBoundingClientRect().top)))
    }
    fit()
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  }, [site?.id])
  if (!site)
    return (
      <Shell slot={slot} kicker={kicker} title={all ? t.goneTitle : t.opening}>
        {all && <p className="nx-site-note">{t.goneLine}</p>}
      </Shell>
    )
  return (
    <Shell
      slot={slot}
      kicker={kicker}
      title={site.name}
      actions={
        <>
          <button className="key" aria-label={t.reload} onClick={() => setRound((n) => n + 1)}>
            <Icon name="reload" />
          </button>
          <a className="key" href={site.open} target="_blank" rel="noreferrer" aria-label={t.openTab}>
            <Icon name="external" />
          </a>
        </>
      }
    >
      <div className="lp-frame nx-site-frame" ref={box} style={height ? { height } : undefined}>
        {!ready && <p className="nx-site-note nx-site-opening" aria-live="polite">{t.opening}</p>}
        <iframe
          key={`${round}:${site.open}`}
          src={site.open}
          title={t.frame}
          className={ready ? 'ready' : ''}
          onLoad={() => setReady(true)}
          sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"
          allow="clipboard-write; fullscreen; autoplay"
          referrerPolicy="no-referrer"
        />
      </div>
    </Shell>
  )
}
