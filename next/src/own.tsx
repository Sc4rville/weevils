import { WeevilMark } from '../../src/ui/loading.tsx'
// The person's own column at the top of next's side bar (docs/next-interaction.md « The top of the side bar »): their
// photo where weevils' logo stands, their name, « / » their files, and the conversations that are just theirs (main.tsx OwnGroup). This
// file: the photo (or the name's first letter), its page « Just for you », and on weevils' author's install what waits
// for the next version (the « weevils » column's quiet row and the block on top of its page).
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Snapshot } from '../../shared/api.ts'
import type { ReleaseNotes } from '../../shared/release-notes.ts'
import { api } from '../../src/api.ts'
import { intlLocale, useT } from '../../src/i18n/index.ts'
import M from '../../src/i18n/own-column.ts'
import { useApp, type Page } from '../../src/ui/app-context.tsx'
import { Collapse, Line } from '../../src/ui/bits.tsx'
import { G, Icon } from '../../src/ui/icons.tsx'
import { ThemeLine } from '../../src/ui/prefs.tsx'
import { Shell } from '../../src/ui/shell.tsx'
import { foldPrefs, saveFold } from './fold.ts'
import { pageOf, pageTree, type NxPage } from './pages.tsx'

export type OwnPage = { kind: 'own' }

/** Their name on the column, as they set it (WEEVILS_OWN_NAME), else their own name. */
export const ownName = (snap: Snapshot, fallback: string) => snap.config?.own?.name || fallback

/** Their photo, round, the size of weevils' logo; with none, the first letter of their name in a calm circle. */
export function OwnFace({ snap }: { snap: Snapshot }) {
  const own = snap.config?.own
  const [broken, setBroken] = useState(false)
  if (own?.avatar && !broken) return <img className="nx-face" src={`/api/me/avatar?v=${own.avatar}`} alt="" draggable={false} onError={() => setBroken(true)} />
  const letter = [...(own?.name ?? '').trim()][0]?.toLocaleUpperCase() ?? ''
  return <span className="nx-face nx-face-letter" aria-hidden>{letter}</span>
}

/** The person's own column: built like weevils' — their photo in the logo's column, their name (a tap folds), « > »
 *  their page « Just for you », « + » a conversation with no repo, and under it those conversations while they work
 *  (children: main.tsx LooseRows). top: it is the side bar's first column (anyone but weevils' author): its photo opens
 *  weevboss's conversation, as weevils' logo does; under weevils' column (the author's), it opens their page. */
export function OwnGroup({ snap, current, open, page, top, busy, newConversation, children }: {
  snap: Snapshot; current: string | null; open: (id: string | null) => void; page: (p: NxPage) => void; top: boolean
  /** One of its conversations works: the star beside the name, as on every column. */
  busy: boolean
  newConversation: () => void
  children?: ReactNode
}) {
  const t = useT(M)
  const name = ownName(snap, t.you)
  const [folded, setFolded] = useState(() => !!foldPrefs().__own)
  const fold = () => setFolded((v) => (saveFold('__own', !v), !v))
  return (
    <section className="nx-project band nx-own-band">
      <div className="nx-project-line">
        <div className={`nx-row nx-project-head nx-boss-row ${top && current === null ? 'nx-active' : ''}`}>
          <button className="nx-boss-logo" onClick={() => (top ? open(null) : page({ kind: 'own' }))} aria-label={top ? t.openBoss : t.openOwn(name)}><OwnFace snap={snap} /></button>
          <button className="nx-fold" onClick={fold} aria-expanded={!folded}>
            <span className="nx-row-title nx-project-name">{name}</span>
            {busy && <span className="spin fluo"><Icon name="star" /></span>}
          </button>
        </div>
        {/* As on every repo's column: « / » their files (their config and their layer), « > » their page. */}
        <div className="chars">
          <button className="ch" aria-label={t.ownFiles} onClick={() => page({ kind: 'own-files' })}>
            <Icon name="slash" />
          </button>
          <button className="ch" aria-label={t.openOwn(name)} onClick={() => page({ kind: 'own' })}>
            <G c=">" />
          </button>
        </div>
      </div>
      <Collapse open={!folded}>
        {children}
        <div className="nx-project-line nx-project-foot">
          <span className="nx-row nx-sub nx-more" aria-hidden />
          <div className="chars">
            <button className="ch" aria-label={t.newOwn} onClick={newConversation}>
              <Icon name="plus" />
            </button>
          </div>
        </div>
      </Collapse>
    </section>
  )
}

// ---------------------------------------------------------------- what waits for the next version (the author's)

let kept: { at: number; notes: ReleaseNotes } | null = null
const listeners = new Set<() => void>()
const read = () => kept?.notes ?? null
function load() {
  if (kept && Date.now() - kept.at < 60_000) return
  kept = { at: Date.now(), notes: kept?.notes ?? { released: null, pending: { commits: 0, notes: [] } } }
  void api.releaseNotes().then((notes) => {
    kept = { at: Date.now(), notes }
    listeners.forEach((f) => f())
  }).catch(() => { kept = null })
}
/** The last release and what is on next since, asked at most once a minute; null until known, and off any install
 *  that is not weevils' author's. */
export function useReleaseNotes(on: boolean): ReleaseNotes | null {
  const notes = useSyncExternalStore((f) => (listeners.add(f), () => listeners.delete(f)), read, read)
  useEffect(() => { if (on) load() }, [on])
  return on && kept && kept.at > 0 && notes && (notes.released || notes.pending.commits) ? notes : null
}

const day = (at: number) => (at ? new Date(at).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'short' }) : '')
/** How many changes wait: the changelog's headlines, else the commits. */
export const waiting = (n: ReleaseNotes) => n.pending.notes.length || n.pending.commits

/** The quiet line under « weevils » in the author's side bar: the released version and what waits. */
export function sideLine(n: ReleaseNotes, t: { sideLine: (v: string, n: number) => string }) {
  return t.sideLine(n.released?.version ?? '', waiting(n))
}

/** On top of the « weevils » column's page, on the author's install: the version out, and what next holds for the next
 *  one, in the changelog's own words. Plain text: nothing here is a tap. */
export function ReleaseBlock() {
  const t = useT(M)
  const notes = useReleaseNotes(true)
  if (!notes) return null
  const list = notes.pending.notes
  const n = waiting(notes)
  return (
    <section className="nx-release" aria-live="polite">
      <div className="in">
        {notes.released && <p className="nx-release-out">{t.released(notes.released.version, day(notes.released.at))}</p>}
        {n ? <p className="nx-release-next">{t.waiting(n)}</p> : <WeevilMark resting label={t.nothing} />}
        {list.length > 0 && (
          <ul className="nx-release-notes">
            {list.slice(0, 8).map((x, i) => <li key={i}>{x.title}</li>)}
            {list.length > 8 && <li className="nx-release-more">{t.more(list.length - 8)}</li>}
          </ul>
        )}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- « Just for you »

/** The page of their column: what is theirs on this weevils and where it is, kept small. */
export function NextOwnPage() {
  const t = useT(M)
  const { snap, push } = useApp()
  const go = (p: Page | ReturnType<typeof pageOf>) => push(p as Page)
  const autos = (snap.optimizers ?? []).filter((o) => o.state !== 'proposed' && o.state !== 'refused')
  const pages = pageTree(snap.pageBand ?? []).top
  const themes = snap.config?.custom?.themes?.length ?? 0
  const author = !!snap.config?.author
  const version = snap.config?.version
  return (
    <Shell slot="agent" kicker={ownName(snap, t.you)} title={t.title}>
      <div className="in meta nx-own-intro">{t.intro}</div>
      <Line ch="/" meta={author ? t.ownFilesMeta : t.ownFilesCodeMeta} onClick={() => go({ kind: 'own-files' })}>{t.ownFiles}</Line>
      {/* Anyone's install but the author's: their weevils is theirs, its changes and versions one tap away (Settings →
          Version's history, docs/updates.md « Your weevils, versioned »). */}
      {!author && version && <Line ch="v" meta={t.yourWeevilsMeta(version.label, !!version.question)} onClick={() => go({ kind: 'version' })}>{t.yourWeevils}</Line>}
      <Line ch="*" meta={t.memoryMeta} onClick={() => go({ kind: 'memory' })}>{t.memory}</Line>
      {snap.asksOpen !== undefined && <Line ch="!" onClick={() => go({ kind: 'requests' })}>{t.requests}</Line>}
      <div className="in label">{t.automations}{autos.length ? ` · ${autos.length}` : ''}</div>
      {autos.length ? autos.slice(0, 8).map((o) => (
        <Line key={o.id} ch="o" onClick={() => go({ kind: 'auto', id: o.id })}>{o.title}</Line>
      )) : <div className="in"><WeevilMark resting label={t.none} /></div>}
      <div className="in label">{t.pages}{pages.length ? ` · ${pages.length}` : ''}</div>
      {pages.length ? pages.slice(0, 8).map((p) => (
        <Line key={p.slug} ch="#" onClick={() => go(pageOf(p))}>{p.title}</Line>
      )) : <div className="in"><WeevilMark resting label={t.none} /></div>}
      <div className="in label">{t.look}</div>
      <ThemeLine />
      {themes > 0 && <div className="in meta">{t.ownThemes(themes)}</div>}
    </Shell>
  )
}
