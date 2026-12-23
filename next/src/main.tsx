// weevils next — weevboss full screen, a side bar for the rest, and a session that weevboss covers again from the top.
// Built from weevils' own identity: its themes (src/styles.css tokens), icons and logo, its message renderer (Prose),
// the green working star, the magenta automation loop, bold for what is active. Data: the same /api, nothing faked.
import { ConnectionsPage } from '../../src/ui/connections'
import '../../src/styles.css'
import '../../src/ui/dress.css'
import '../../src/ui/living-link.css'
import '../../src/ui/foryou.css'
import './next.css'
// The worlds reshape what the sheets above draw: they come last.
import '../../src/ui/worlds.css'
// 2003 reshapes everything above with sheets and bitmaps of its year (src/ui/y2003/CHALLENGE.md): after the worlds.
import '../../src/ui/y2003/y2003.css'
import { wearMotion } from '../../src/ui/y2003/era.ts'
import { Fragment, StrictMode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { installOutLinks } from '../../src/ui/out-link.ts'
import { AnimatePresence, MotionConfig, animate, motion, useMotionValue, useTransform, type MotionValue } from 'motion/react'
import type { Optimizer, Project, Session, Snapshot, Tool } from '../../shared/api.ts'
import { EngineName, sessionEngine } from '../../src/ui/engine-label.tsx'
import { MODEL_CONTROL_EVENT } from '../../src/model-controls.ts'
import { autoOfSession } from '../../src/ui/auto-model.ts'
import { screenHeight, trackFullHeight } from '../../src/ui/viewport.ts'
import { talkHost } from '../../src/ui/tour-bus.ts'
import { improvingProject, mainProjectRank, selfProject } from '../../src/ui/recursive-identity.ts'
import { Ctx, DEFAULT_THEME, colorSlots, themeColor, themeOf, useDeviceDark, wornTheme, type AppCtx, type Page, type Theme } from '../../src/ui/app-context.tsx'
import { PageView, SessionTalkEdge, SessionTalkSlot } from '../../src/ui/pages.tsx'
import { FootBand } from '../../src/ui/bands.tsx'
import { Collapse, composerLook, spring, threadLook } from '../../src/ui/bits.tsx'
import { Dots } from '../../src/ui/convo/presence.tsx'

// Every box to write in next is the roomy one weevboss has (docs/next-interaction.md).
composerLook.multiline = true
// …and every conversation reads like weevboss's: each message under its author's name.
threadLook.authorsInSessions = true
import { useT } from '../../src/i18n/index.ts'
import BM from '../../src/i18n/bands.ts'
import SR from '../../src/i18n/side-rows.ts'
import { AutoMark, FilledIcon, G, Icon } from '../../src/ui/icons.tsx'
import { setDevil, useDevil } from '../../src/ui/devil.ts'
import DM from '../../src/i18n/devil.ts'
import { WeevbossLogo } from '../../src/ui/logo.tsx'
import { api } from '../../src/api.ts'
import { call, useAuth, useSnapshot } from './data.ts'
import { Sky } from './sky.tsx'
import { Chat } from './chat.tsx'
import { useDispatchTrail } from './dispatch.ts'
import { AUTO_COLOR, projectColor } from '../../src/ui/project-color.ts'
import { followSwipe } from './swipe.ts'
import { slide } from './moves.ts'
import { foldPrefs, saveFold } from './fold.ts'
import { compactBandRows, holds, isBold, rowMachine, runRows, type RowState, type SideRow } from './side-rows.ts'
import { followUnread, isUnread } from './unread.ts'
import { useSeen } from '../../src/ui/seen.ts'
import { closesSideBar } from './keys.ts'
import { registerWorker, useWorker } from './worker.ts'
import { installScrollHint } from './scroll-hint.ts'
import { freshNow, keepFresh } from './fresh.ts'
import { ThemeTryLayer, staleApp } from '../../src/ui/theme-try.tsx'
import { OwnLayer } from '../../src/ui/own-layer.tsx'
import { pageLink, pageOfHash } from '../../shared/pages.ts'
import { automationRun, looseInSideBar } from '../../shared/loose.ts'
import { toAutos, toBoss, type Reach } from './reach.ts'
import { FOCUS_BOSS } from '../../src/ui/follow.ts'
import { NextProjectPage } from './project.tsx'
import { NextAutoConversation, NextAutoPage } from './auto.tsx'
import { autoOrder, droppedNow, onOffNow, useAutoFlips } from './auto-state.ts'
import { drawerOn, drawerPinned, FactorySection, looseSessions, NextMachinePage, pinnedCategories, pinnedProject, showDrawer, showProject, shownNow, useFlips } from './factory.tsx'
import { PinMark } from './pin.tsx'
import { TalkCtx, useTalk, useTalks } from '../../src/ui/auto-talk.ts'
import { useApp } from '../../src/ui/app-context.tsx'
import { TopWords, setTop as showTop, useTop } from '../../src/ui/foryou-top.tsx'
import { ForYouPage } from '../../src/ui/foryou.tsx'
import { useCoversLooks } from '../../src/ui/foryou-looks.ts'
import { ForYouBeside, WIDE } from './fy-side.tsx'
import { Camera, type Spot } from './camera.tsx'
import { CAMERA_SHOWN } from './camera-shown.ts'
import { followClose, followOpen, pulls } from './side-gesture.ts'
import { WideToggle } from './wide.tsx'
import { Select } from './select.tsx'
import { MAX_TALKS, SessionTalkControls, SideTalks, TalkStrokes, sessionTalkEdge, setTalkOwner, startTalk, useSideTalksHere, useTalkWidth, useTalks as useSideTalks } from './side-talk.tsx'
import { TILE } from './tiles.ts'
import TM from '../../src/i18n/thread.ts'
import { NewPage, PageStudio, PagesSection, type NxPage } from './pages.tsx'
import { NextSitePage, SiteRows } from './sites.tsx'
import { NextOwnPage, OwnGroup, sideLine, useReleaseNotes } from './own.tsx'
import OM from '../../src/i18n/own-column.ts'
import { TourLayer, useTour } from './tour.tsx'
import { WeevilLoading } from '../../src/ui/loading.tsx'
import { Away, Reconnecting, SignIn } from './calm-screens.tsx'
import { CalmBoundary } from '../../src/ui/calm-boundary.tsx'
import { lastOpened, noteOpened, recentRest } from './recent.ts'
import { sessionColor } from '../../src/ui/project-color.ts'
import { reportTimeZone } from '../../src/time-zone.ts'

const THEME_KEY = 'weevils-theme'
/** One motion for every move in next (docs/next-interaction.md): the app's own page spring (bits.tsx spring), the
 *  one its pages slide in with. */
const SLIDE = spring
const PANEL = spring
/** The strip of the other conversation at the top (weevboss over a session, the last session over weevboss): one slim
 *  line (2026-12-17: halved, « récupérer de l'espace »). */
const STRIP = 28
/** The other conversations under the recent strip come a page at a time as the list scrolls. */
const RECENT_PAGE = 24
/** How far a page was dragged to the right by its back swipe (0 when it was not). */
function draggedRight(el: Element | null | undefined): number {
  const page = el?.querySelector('.page') ?? null
  if (!page) return 0
  const m = new DOMMatrix(getComputedStyle(page).transform)
  return m.m41 > 20 ? m.m41 : 0
}
/** The star band: as thin as the menu button, the rows of stars packed into it, the rest for the conversation. */
const SKY = 38
/** The rail under the menu (side talk « + », its shrunk strokes) starts this far under the slim top band: where it sat
 *  under the 52 px band (bc656162 slimmed the band to 38 px and the rail, still 2 px under it, came up against it). */
const RAIL_GAP = 16

/** The theme: one for every device and address of this weevils (POST /api/theme, carried back by the snapshot), the
 *  same as the classic app's; kept on the device too, for the first paint. A pick holds for 4 s against an older
 *  snapshot still on its way. */
function useTheme(shared: string | undefined): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const t = themeOf(localStorage.getItem(THEME_KEY))
      if (t) return t
    } catch { /* no storage */ }
    return DEFAULT_THEME
  })
  const dark = useDeviceDark()
  const pickedAt = useRef(0)
  useEffect(() => {
    const known = themeOf(shared)
    if (known && Date.now() - pickedAt.current > 4000) setTheme(known)
    // The person's theme is one this page has never heard of: a newer build has it (fresh.ts loads it).
    else if (shared && !known) freshNow()
  }, [shared])
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = wornTheme(theme, dark)
    wearMotion(wornTheme(theme, dark))
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColor(theme, dark))
    try { localStorage.setItem(THEME_KEY, theme) } catch { /* no storage */ }
  }, [theme, dark])
  const pick = useCallback((t: Theme) => {
    pickedAt.current = Date.now()
    setTheme(t)
    void call('POST', '/api/theme', { theme: t }).catch(() => undefined)
  }, [])
  return [theme, pick]
}

/** The real height of the screen and of the status bar (the strip sits under it). */
function useScreen() {
  // The stage's own height (src/ui/viewport.ts screenHeight): installed on an iPhone it can be a status bar taller than
  // innerHeight, and weevboss's strip, placed from it, would then sit that much too low over the session's head.
  const [h, setH] = useState(() => screenHeight())
  const [safeT, setSafeT] = useState(0)
  useLayoutEffect(() => {
    const probe = document.createElement('div')
    probe.style.cssText = 'position:fixed;top:0;height:env(safe-area-inset-top);visibility:hidden'
    document.body.appendChild(probe)
    const read = () => { setH(screenHeight()); setSafeT(probe.getBoundingClientRect().height) }
    read()
    addEventListener('resize', read)
    return () => { removeEventListener('resize', read); probe.remove() }
  }, [])
  return { h, safeT }
}

/** An element's width, followed as it changes (0 while there is none). */
function useWidth(el: HTMLElement | null): number {
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    if (!el) return setW(0)
    setW(el.getBoundingClientRect().width)
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setW(el.getBoundingClientRect().width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [el])
  return w
}

const working = (s: Session) => s.status === 'working'
const live = (s: Session) => s.status === 'working' || s.status === 'needs_user'

/** The mark of a row's state (side-rows.ts). No question mark (D-47): a session that waits on you says it with its
 *  tone band, its bold and its line. */
function StateMark({ state }: { state: RowState }) {
  if (state === 'working') return <span className="spin fluo"><Icon name="star" /></span>
  if (state === 'needs_user') return null
  if (state === 'interrupted') return <Icon name="pause" />
  if (state === 'done') return <Icon name="check" />
  return <Icon name="idle" />
}

/** What a working session shows: the automation loop (AutoMark) only when an automation carries it, as in the app's
 *  StatusChar; any other working session, background tasks included, has the green star. */
function Sign({ snap, s }: { snap: Snapshot; s: Session }) {
  if (s.status === 'working' && autoOfSession(snap, s.id)) return <AutoMark />
  return <StateMark state={s.status} />
}
const alone = (snap: Snapshot, s: Session) => s.status === 'working' && !!autoOfSession(snap, s.id)

/** The engine that carries a row while it works or waits on you (src/ui/engine-label.tsx); a resting row names none. */
const liveEngine = (snap: Snapshot, runs: Session[]): Tool | undefined => {
  const s = runs.find(live)
  return s ? sessionEngine(snap, s) : undefined
}
/** A row's second line: that engine's quiet word first, then what the row does or asks. */
function RowSub({ sub, engine }: { sub?: string; engine?: Tool }) {
  if (!sub && !engine) return null
  return <span className="nx-row-sub">{engine && <><EngineName tool={engine} />{sub ? ' · ' : ''}</>}{sub}</span>
}
/** The machine a row runs on (side-rows.ts rowMachine): plain small text, never a button, in one column under the
 *  head's « > ». Nothing when the machine is not known. */
function MachineTag({ snap, runs }: { snap: Snapshot; runs: Session[] }) {
  const name = rowMachine(snap, runs)
  return name ? <span className="nx-row-machine">{name}</span> : null
}

/** One project in its own colour, bold while it works, with compact conversations and inline history. */
/** boss: this is weevils' own repo, one block with weevboss (they are the same thing: weevils improving itself). Its
 *  head is weevboss's logo and « weevils », and a tap opens weevboss's conversation; « / » and « > » stay the repo's. */
/** Reserved project ids (server/projects.ts): automations' own folder, and the conversations started with no repo
 *  (never a band, never among the projects: rows under weevboss while they work, LooseRows). */
const AUTO_DIR = 'auto'
const MISC = 'divers'
/** The automations whose runs are unfolded under their row, as `<project id>/<automation id>`. Kept outside the
 *  component: the choice holds while the snapshot refreshes, and while the side bar is closed (on a phone it closes
 *  each time a run is opened, and going through an automation's runs one by one is the point of unfolding it). */
const unfoldedRuns = new Set<string>()
/** Expanded history holds its order while snapshots update; new rows append and vanished rows leave.
 * Compact mode always derives its membership afresh. Nothing is persisted across app launches. */
function useBandRows(snap: Snapshot, projectId: string, now: number, extra: readonly Session[]) {
  useSeen()
  const [more, setMore] = useState(false)
  const order = useRef<string[]>([])
  const rows = compactBandRows(snap, projectId, now, extra, { unread: isUnread })
  const all = [...rows.compact, ...rows.older]
  const byKey = new Map(all.map(r => [r.key, r]))
  if (!more) order.current = all.map(r => r.key)
  else {
    const kept = new Set(order.current)
    order.current = [...order.current.filter(k => byKey.has(k)), ...all.filter(r => !kept.has(r.key)).map(r => r.key)]
  }
  return { visible: more ? order.current.map(k => byKey.get(k)!) : rows.compact, older: rows.older, more, setMore }
}

/** A single inline toggle. Restore its focus and visibility after shrinking a long history. */
function HistoryToggle({ more, setMore, waiting }: { more: boolean; setMore: (v: boolean) => void; waiting: boolean }) {
  const t = useT(SR)
  const button = useRef<HTMLButtonElement>(null)
  const restore = useRef(false)
  useLayoutEffect(() => {
    if (!more && restore.current) {
      restore.current = false
      button.current?.focus({ preventScroll: true })
      button.current?.scrollIntoView?.({ block: 'nearest' })
    }
  }, [more])
  return <button ref={button} className={`nx-row nx-sub nx-more ${waiting ? 'tone nx-active' : ''}`} onClick={() => { restore.current = more; setMore(!more) }} aria-expanded={more} aria-label={!more && waiting ? t.seeAllWaiting : undefined}>
    <span className="nx-mark" /><span className="nx-row-text"><span className="nx-row-sub">{more ? t.showLess : t.seeAll}</span></span>
  </button>
}

export function ProjectGroup({ snap, project, color, current, open, page, boss, pinned = false, extra = [] }: { snap: Snapshot; project: Project; color: string; current: string | null; open: (id: string | null) => void; page: (p: NxPage) => void; boss?: boolean; pinned?: boolean
  /** Sessions of no project shown in this band too, ranked with its own (weevboss's block: the conversations with no
   *  repo while they work, looseShownNow). */
  extra?: Session[] }) {
  const own = snap.sessions.filter((s) => !s.archived && s.projectId === project.id)
  const sessions = [...own, ...extra]
  // Working conversations first; recent others fill up to three. Automation runs keep their existing grouping.
  const now = Date.now()
  const { visible, older, more, setMore } = useBandRows(snap, project.id, now, extra)
  const t = useT(SR)
  const [, redraw] = useState(0)
  const toggleRuns = (autoId: string) => {
    const key = `${project.id}/${autoId}`
    if (!unfoldedRuns.delete(key)) unfoldedRuns.add(key)
    redraw((n) => n + 1)
  }
  // A tap on its name folds its sessions away or brings them back, as on the app's home (bands.tsx: same key, so the
  // choice is kept from one visit to the next).
  const [folded, setFolded] = useState(() => !!foldPrefs()[project.id])
  const fold = () => setFolded((v) => (saveFold(project.id, !v), !v))
  const busy = sessions.some(working)
  const recursive = selfProject(project)
  const improving = improvingProject(project, own)
  // weevils' author's install: under « weevils », the version out and what waits on next for the next one (own.tsx).
  const om = useT(OM)
  const release = useReleaseNotes(!!boss && !!snap.config?.author)
  // One row of the band, an active one or a finished one under « N done ».
  const rowOf = (r: SideRow) => {
        // A row holding several runs unfolds them; any other row opens its session.
        const many = r.runs.length > 1
        const unfolded = many && unfoldedRuns.has(`${project.id}/${r.autoId}`)
        // Bold, like an unread message: it works, it waits on you, or it wrote since you last opened it. The tone band
        // is for an agent stopped right now on your answer.
        const waits = r.state === 'needs_user'
        // A fold holding a run that waits live: the tap goes to that run (one tap, as before the fold), runs unfolded.
        const waiting = many ? r.runs.find((s) => s.status === 'needs_user') : undefined
        return (
          <Fragment key={r.key}>
            <button className={`nx-row nx-sub ${waits ? 'tone' : ''} ${isBold(r) ? 'nx-active' : ''} ${holds(r, current) ? 'nx-current' : ''}`}
              onClick={() => {
                if (waiting && r.autoId) { unfoldedRuns.add(`${project.id}/${r.autoId}`); redraw((n) => n + 1); open(waiting.id) }
                else if (many && r.autoId) toggleRuns(r.autoId)
                else open(r.runs[0].id)
              }} {...(many ? { 'aria-expanded': unfolded } : {})}>
              {/* An automation at work turns its own loop, whichever of its runs it is. */}
              <span className="nx-mark">{r.autoId ? (r.state === 'working' ? <AutoMark /> : <StateMark state={r.state} />) : <Sign snap={snap} s={r.runs[0]} />}</span>
              <span className="nx-row-text">
                {many ? (
                  <span className="nx-row-title nx-fold-title"><span className="nx-fold-name">{r.title}</span></span>
                ) : <span className="nx-row-title">{r.title || t.untitled}</span>}
                <RowSub sub={r.sub} engine={liveEngine(snap, r.runs)} />
              </span>
              <MachineTag snap={snap} runs={r.runs} />
            </button>
            {many && (
              <Collapse open={unfolded}>
                {/* Built only while open: this band is drawn again every second. */}
                {unfolded && runRows(r, now).map((x) => (
                  <button key={x.session.id} className={`nx-row nx-sub nx-run ${x.state === 'needs_user' ? 'tone' : ''} ${live(x.session) ? 'nx-active' : ''} ${current === x.session.id ? 'nx-current' : ''}`} onClick={() => open(x.session.id)}>
                    <span className="nx-mark">{x.state === 'working' ? <AutoMark /> : <StateMark state={x.state} />}</span>
                    <span className="nx-row-text">
                      <span className="nx-row-title">{x.session.title || t.untitled}</span>
                      <RowSub sub={x.sub} engine={liveEngine(snap, [x.session])} />
                    </span>
                    <MachineTag snap={snap} runs={[x.session]} />
                  </button>
                ))}
              </Collapse>
            )}
          </Fragment>
        )
  }
  return (
    <section className={`nx-project band ${recursive ? 'recursive-identity' : ''} ${improving ? 'recursive-active' : ''}`} style={{ '--c': `var(--${color})` } as React.CSSProperties}>
      <div className="nx-project-line">
        {boss ? (
          <div className={`nx-row nx-project-head nx-boss-row ${current === null ? 'nx-active' : ''}`}>
            {/* Its logo opens weevboss's conversation; its name folds its sessions, like every project's name. */}
            <button className="nx-boss-logo" onClick={() => open(null)} aria-label="Open weevboss"><WeevbossLogo className="nx-logo" /></button>
            <button className="nx-fold" onClick={fold} aria-expanded={!folded}>
              <span className="nx-row-title nx-project-name">weevils</span>
              {sessions.some((s) => working(s) && !alone(snap, s)) && <span className="spin fluo"><Icon name="star" /></span>}
            </button>
          </div>
        ) : (
        <button className={`nx-row nx-project-head nx-repo-row ${busy ? 'nx-active' : ''}`} onClick={fold} aria-expanded={!folded}>
          {/* In the weevils logo's column, its name under the « w » of weevils. */}
          <span className="nx-repo-mark"><Icon name="repo" />{pinned && <PinMark name={project.name} onUnpin={() => showProject(project, false)} />}</span>
          <span className="nx-row-title nx-project-name">{project.name}</span>
          {sessions.some((s) => working(s) && !alone(snap, s)) && <span className="spin fluo"><Icon name="star" /></span>}
        </button>
        )}
        {/* As on the original home band: « / » its files, « > » its page (what runs, its requests, its sessions). */}
        <div className="chars">
          {project.repos.length > 0 && (
            <button className="ch" aria-label={`Files of ${project.name}`} onClick={() => page({ kind: 'files', projectId: project.id })}>
              <Icon name="slash" />
            </button>
          )}
          <button className="ch" aria-label={`Open ${project.name}`} onClick={() => page({ kind: 'project', projectId: project.id })}>
            <G c=">" />
          </button>
        </div>
      </div>
      <Collapse open={!folded}>
      {/* Its running site, if it has one: a quiet link that opens it (its public site first), unfolded only (sites.tsx). */}
      <SiteRows project={project} page={page} />
      {release && (
        <button className="nx-row nx-sub nx-more nx-release-row" onClick={() => page({ kind: 'project', projectId: project.id })}>
          <span className="nx-mark" />
          <span className="nx-row-text"><span className="nx-row-sub">{sideLine(release, om)}</span></span>
        </button>
      )}
      {visible.map(rowOf)}
      <div className="nx-project-line nx-project-foot">
        {older.length > 0 ? (
          <HistoryToggle more={more} setMore={setMore} waiting={older.some(r => r.state === 'needs_user')} />
        ) : <span className="nx-row nx-sub nx-more" aria-hidden />}
        <div className="chars">
          <button className="ch" aria-label={`New conversation in ${boss ? 'weevils' : project.name}`} onClick={() => page({ kind: 'new', projectId: project.id })}>
            <Icon name="plus" />
          </button>
        </div>
      </div>
      </Collapse>
    </section>
  )
}

/** The conversations started with no repo while they work (2026-11-30: never a drawer of their own that piles up):
 *  rows of weevboss's block, ranked with its own (what works first, the finished ones behind « N done »), exactly like a
 *  project's session rows, no label, no colour of their own. Once over they stay a short while (shared/loose.ts
 *  looseInSideBar), then they are only in Your factory's Sessions. Automation runs are their automation's row. */
export function looseShownNow(snap: Snapshot, current: string | null): Session[] {
  const run = automationRun(snap.optimizers)
  return looseSessions(snap).filter((s) => !run(s) && looseInSideBar(s, snap.now, current))
}

/** Where weevboss has no repo of its own (anyone else's install): those rows under its row, the same order and fold. */
export function LooseRows({ snap, current, open, extra = [] }: { snap: Snapshot; current: string | null; open: (id: string | null) => void
  /** Ranked with them: the conversations on this install's own weevils, on anyone's but its author's (SideBar). */
  extra?: Session[] }) {
  const t = useT(SR)
  const list = [...looseShownNow(snap, current), ...extra]
  const { visible, older, more, setMore } = useBandRows(snap, '', snap.now, list)
  if (!list.length) return null
  const row = (r: SideRow) => {
    const s = r.runs[0]
    return (
      <button key={r.key} className={`nx-row nx-sub ${r.state === 'needs_user' ? 'tone' : ''} ${isBold(r) ? 'nx-active' : ''} ${current === s.id ? 'nx-current' : ''}`} onClick={() => open(s.id)}>
        <span className="nx-mark"><Sign snap={snap} s={s} /></span>
        <span className="nx-row-text">
          <span className="nx-row-title">{s.title || t.untitled}</span>
          <RowSub sub={r.sub} engine={liveEngine(snap, [s])} />
        </span>
        <MachineTag snap={snap} runs={[s]} />
      </button>
    )
  }
  return (
    <div className="nx-loose" aria-label={t.looseRows}>
      {visible.map(row)}
      {older.length > 0 && <HistoryToggle more={more} setMore={setMore} waiting={older.some(r => r.state === 'needs_user')} />}

    </div>
  )
}

/** still: shown again in place (no slide), as the page that covered it leaves. */
/** The side bar pushes what is beside it (2026-12-17, « ça devrait ramener les autres trucs vers la droite avec elle »):
 *  the stage's left edge rides the bar's right edge, frame by frame (its slide, its drag), so the two move as one
 *  piece. On a computer the stage keeps the rest of the width (its column and its box reflow, wide reading included);
 *  on a phone it keeps its own width and slides partly off the screen, like a native drawer (a tap on it closes the
 *  bar). Its width is the bar's: min(86vw, 380px) (next.css .nx-side). */
function useSidePush(x: MotionValue<number | string>) {
  const [w, setW] = useState(() => (typeof innerWidth === 'number' ? innerWidth : 1024))
  useEffect(() => {
    const on = () => setW(innerWidth)
    addEventListener('resize', on)
    return () => removeEventListener('resize', on)
  }, [])
  const bar = Math.min(w * 0.86, 380)
  const reflows = w >= 760
  const pushX = useTransform(x, (v) => {
    const px = typeof v === 'string' ? (parseFloat(v) / 100) * bar : v
    return Math.round(Math.max(0, Math.min(bar, bar + (Number.isFinite(px) ? px : -bar))))
  })
  const pushOver = useTransform(pushX, (p) => (reflows ? 0 : -p))
  return { pushX, pushOver, reflows }
}

export function SideBar({ snap: all, colors, current, open, close, page, openPages, still = false, x, beside = false }: {
  still?: boolean
  /** Beside the screen it pushed (a computer: the screen keeps the rest of the width, useSidePush): everything there
   *  stays usable while it is open, so nothing covers it. On a phone the screen slides mostly off and a tap on what is
   *  left of it closes the bar. */
  beside?: boolean
  /** Where the bar is across its slide (0 open, « -100% » away): the stage under it follows it (useSidePush). */
  x: MotionValue<number | string>
  page: (p: NxPage) => void
  /** The pages of the pages band open right now (bold in it). */
  openPages: Set<string>
  snap: Snapshot
  colors: Record<string, string>
  current: string | null
  open: (id: string | null) => void
  close: () => void
}) {
  // Open, it covers For you: the cards under it count no time (foryou-looks.ts).
  useCoversLooks()
  // A page's conversation lives in the pages band, never under a project (pages.tsx).
  const building = new Set((all.pageBand ?? []).flatMap((p) => (p.session ? [p.session] : [])))
  const snap = building.size ? { ...all, sessions: all.sessions.filter((s) => !building.has(s.id)) } : all
  // Projects as on the original home: weevils itself first, then what works, then the most recent.
  const last = (p: Project) => Math.max(0, ...snap.sessions.filter((s) => s.projectId === p.id && !s.archived).map((s) => s.lastActivityAt))
  const busy = (p: Project) => snap.sessions.some((s) => s.projectId === p.id && !s.archived && live(s))
  // « auto » is where automations without a repo run: backend, never a project of yours (an automation shows on its
  // own row below). Your factory decides what is here (factory.tsx inSideBar): only what is pinned, weevils always; a
  // switch just flipped shows here at once (shownNow).
  useFlips(snap)
  // No catch-all band (2026-11-26): a conversation started with no repo is its own band below, while pinned. A repo
  // shows while it is pinned (factory.tsx inSideBar), and always while one of its conversations works or waits on you
  // (shownNow); weevils always.
  const projects = snap.projects
    .filter((p) => p.id !== AUTO_DIR && p.id !== MISC && shownNow(snap, p))
    .sort((a, b) => mainProjectRank(a, busy(a) ? 0 : 1) - mainProjectRank(b, busy(b) ? 0 : 1) || last(b) - last(a))
  const self = snap.projects.find((p) => selfProject(p))
  // weevils' author (a setting of the install, server/own-column.ts): their « weevils » column above their own.
  const author = !!snap.config?.author
  // Anyone else: weevils itself is no product of theirs. A conversation on their own install (their weevils, changed
  // for them) is theirs, a row of their own column.
  const ownWeevils = !author && self ? snap.sessions.filter((s) => !s.archived && s.projectId === self.id) : []
  const [autosFolded, setAutosFolded] = useState(() => !!foldPrefs().__automations)
  const foldAutos = () => setAutosFolded((v) => (saveFold('__automations', !v), !v))
  // A switch just flipped or a delete just confirmed on an automation's page shows here at once (auto-state.ts).
  useAutoFlips(snap)
  const autos = (snap.optimizers ?? []).filter((o) => o.state !== 'proposed' && o.state !== 'refused' && !droppedNow(o.id))
  const autosOn = drawerOn(snap, 'autonomous')
  // What works first, then the latest made or changed: a new automation is at the top, never buried at the bottom.
  autos.sort(autoOrder)
  // « + » as in the app's automations drawer (h24.tsx): a new automation, opened at once on its talk.
  const talks = useTalk()
  const [creating, setCreating] = useState(false)
  const create = () => {
    if (creating) return
    setCreating(true)
    talks.create().then((o) => page({ kind: 'auto', id: o.id })).catch(() => undefined).finally(() => setCreating(false))
  }
  // Closing takes a clear, sideways drag: past 38 % of the bar (never under the app's 110 px back swipe), or a real
  // fling (the app's 600 px/s, plus 40 px of travel so a flick while scrolling does not count). Less snaps back open.
  const nav = useRef<HTMLElement>(null)
  // Escape on a computer's keyboard closes it, as a tap outside it does.
  const closeNow = useRef(close)
  closeNow.current = close
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (closesSideBar(e)) closeNow.current() }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [])
  // A drag that ends over a row is not a tap on it; a tap whose finger slid a few pixels (a small pin, a switch) still is.
  const dragged = useRef(false)
  const noTapAfterDrag = (e: React.MouseEvent) => { if (dragged.current) { e.preventDefault(); e.stopPropagation() } }
  return (
    <>
      {!beside && <motion.div className="nx-scrim" initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} />}
      <motion.nav className="nx-side" style={{ x }} initial={still ? false : { x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={PANEL}
        ref={nav} onPointerDownCapture={() => { dragged.current = false }} onClickCapture={noTapAfterDrag}
        // A deliberate leftward swipe closes it; a scroll, even a slanted one, never moves it (side-gesture.ts).
        onTouchStart={(e) => followClose(e.nativeEvent, { x, width: nav.current?.offsetWidth ?? 340, close, dragged: () => { dragged.current = true }, settle: PANEL })}>
        <div className="nx-side-scroll" onClick={(e) => { if (e.target === e.currentTarget) close() }}>
          {/* The top of the side bar (docs/next-interaction.md): on weevils' author's install (WEEVILS_AUTHOR=1), the
              « weevils » column — weevboss and weevils' own repo in one block, what goes to next and then a release —
              and right under it their own column; on anyone else's, their own column alone, first. */}
          {author && (self ? (
            <ProjectGroup snap={snap} project={self} color={colors[self.id] ?? 'p0'} current={current} open={open} page={page} boss />
          ) : (
            <section className={`nx-project band nx-boss-band recursive-identity recursive-active`}>
              <button className={`nx-row nx-boss-row ${current === null ? 'nx-active' : ''}`} onClick={() => open(null)} aria-label="weevboss">
                <WeevbossLogo className="nx-logo" />
                <span className="nx-row-title">weevils</span>
              </button>
            </section>
          ))}
          <OwnGroup snap={snap} current={current} open={open} page={page} top={!author} newConversation={() => page({ kind: 'new', projectId: MISC })}
            busy={[...looseShownNow(snap, current), ...ownWeevils].some((s) => working(s) && !alone(snap, s))}>
            <LooseRows snap={snap} current={current} open={open} extra={ownWeevils} />
          </OwnGroup>
          {projects.filter((p) => p !== self).map((p) => (
            <ProjectGroup key={p.id} snap={snap} project={p} color={colors[p.id] ?? 'p0'} current={current} open={open} page={page}
              pinned={pinnedProject(snap, p)} />
          ))}
          {autosOn && (
            <section className="nx-project nx-autos band" style={{ '--c': AUTO_COLOR } as React.CSSProperties}>
              {/* A tap on its name folds it, like a project's (same motion, kept from one visit to the next). */}
              <div className="nx-project-line">
                {/* Laid out like weevils and the repos: its icon in the logo's column, its name under the « w ». No star:
                    while anything here runs, that icon itself lights up and turns (the app's AutoMark); else it rests. */}
                <button className="nx-row nx-project-head nx-repo-row" onClick={foldAutos} aria-expanded={!autosFolded}>
                  <span className="nx-repo-mark nx-autos-mark">{autos.some((o) => o.state === 'running') ? <AutoMark /> : <Icon name="cycle" />}{drawerPinned(snap, 'autonomous') && <PinMark name="autonomous" onUnpin={() => showDrawer('autonomous', false)} />}</span>
                  <span className="nx-row-title nx-project-name">autonomous</span>
                </button>
                <div className="chars">
                  <button className="ch" aria-label="New automation" disabled={creating} onClick={create}>
                    {creating ? <AutoMark /> : <Icon name="plus" />}
                  </button>
                </div>
              </div>
              <Collapse open={!autosFolded}>
              {autos.map((o, i) => (
                <button key={o.id} className={`nx-row nx-sub ${o.state === 'running' ? 'nx-active' : ''} ${offNow(o) ? 'nx-auto-off' : ''}`} style={{ '--step': Math.min(i, 8) } as React.CSSProperties}
                  onClick={() => page({ kind: 'auto', id: o.id })}>
                  <span className="nx-mark">{o.state === 'running' ? <AutoMark /> : <Icon name="cycle" />}</span>
                  <span className="nx-row-text"><span className="nx-row-title">{o.title}</span></span>
                </button>
              ))}
              </Collapse>
            </section>
          )}
          {/* Pages: the person's own pages, each built in a conversation (pages.tsx). */}
          {drawerOn(snap, 'pages') && <PagesSection snap={all} page={page} openSlugs={openPages} pinned={drawerPinned(snap, 'pages')} onUnpin={() => showDrawer('pages', false)} />}
          {/* The categories of Your factory pinned here (2026-12-07): each a band of its own colour, its pin to take it
              back into Your factory (factory.tsx FactorySection only). */}
          {pinnedCategories(snap).map((id) => (
            <FactorySection key={id} only={id} snap={snap} colors={colors} page={page} toBoss={close} openSession={(sid) => open(sid)} />
          ))}
          {/* Your factory: machines, intelligence and projects (factory.tsx), all those not pinned. */}
          <FactorySection snap={snap} colors={colors} page={page} toBoss={close} openSession={(id) => open(id)} autos={autos} newAuto={create} />
          {/* Settings: the app's own band (bands.tsx FootBand), every other line of it, so whatever the app adds there
              shows here too; machines and subscriptions live in Your factory; no line to the classic app (an address away). */}
          {/* Always there, like weevils: no pin, no switch (2026-11-27). It is the way back to everything else. */}
          <div className="nx-settings"><FootBand toNext={false} factory mark={<span className="nx-repo-mark"><Icon name="settings" /></span>} /></div>
        </div>
      </motion.nav>
    </>
  )
}

/** Paused, or stopped after failed runs: its row rests, calmly dimmed (never a warning colour). */
const offNow = (o: Optimizer) => { const s = onOffNow(o); return s === 'paused' || s === 'stopped' }

// ---------------------------------------------------------------- screens

/** weevboss's screen: the band (menu, the app's « weevboss · for you » words in the middle, the star rows), then
 *  weevboss's thread or For you. For you is the app's own page (foryou.tsx ForYouPage: its feed, its cards, its fresh
 *  notice), set in place under the band; its swipe back, or a tap on « weevboss », comes back to the thread. */
function BossInner({ snap, stars, theme, safeT, openSide, ctx, placeholder, label, reach, active, recent, openRecent }: {
  snap: Snapshot; stars: string[]; theme: Theme; safeT: number; openSide: () => void; ctx: AppCtx; placeholder: string; label: string
  /** The conversation opened last (recent.ts): its strip sits at the very top, the mirror of weevboss's over a session. */
  recent?: Session
  /** A tap or a pull down on its strip (main.tsx App dropRecent): the conversation comes down over weevboss. */
  openRecent: (e: React.PointerEvent | null, id: string) => void
  /** Its screen is the one in view (no session, no page over it). */
  active: boolean
  /** What next does for the app's « open weevboss's thread » (everything but showing the thread, done here). */
  reach: Omit<Reach, 'showThread'>
}) {
  const [top, setTop] = useTop()
  // weevboss hands work to a session: its weevil sends a streak to the menu (dispatch.ts).
  const menu = useRef<HTMLButtonElement>(null)
  const panes = useRef<HTMLDivElement>(null)
  useDispatchTrail(snap, ctx.colors, menu, panes)
  // « Open weevboss's thread » (a For you post's step, an action answered there): the app says it with this event
  // (src/ui/follow.ts focusBoss); in next it brings weevboss's screen, on its thread.
  const reachRef = useRef(reach)
  reachRef.current = reach
  useEffect(() => {
    const on = () => toBoss({ ...reachRef.current, showThread: () => setTop('boss') })
    addEventListener(FOCUS_BOSS, on)
    return () => removeEventListener(FOCUS_BOSS, on)
  }, [setTop])
  // Find in the thread (find.tsx): a magnifier over the box's microphone; Ctrl F / ⌘ F opens it on a computer.
  const canFind = useRef(false)
  canFind.current = active && top !== 'foryou'
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 'f' || !canFind.current) return
      // Open (the magnifier), or already open: into its field.
      const field = panes.current?.querySelector<HTMLInputElement>('.nx-find input')
      const open = panes.current?.querySelector<HTMLButtonElement>('.nx-find-open')
      if (!field && !open) return
      e.preventDefault()
      if (field) { field.focus(); field.select() } else open?.click()
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [])
  const sideTalks = useSideTalks()
  const talksHere = useSideTalksHere()
  // Devil mode (server/devil.ts): only where a devil model is plugged in (DEVIL_API_URL in the install's own settings),
  // a small imp in the rail under the side-talk button. On, what you write goes to that model, in this same thread, and
  // the screen takes the devil's colour; off, back to weevboss. Remembered on the device (src/ui/devil.ts).
  const td = useT(DM)
  const devilOn = useDevil(!!snap.devil?.enabled)
  const devilWorking = !!snap.devil?.working
  // A link in weevboss's thread opens a side talk here (/#do=side, src/ui/tour-bus.ts).
  useEffect(() => (talksHere ? talkHost(() => void startTalk()) : undefined), [talksHere])
  // For you's own pane, and whether it is wide enough for a conversation beside its posts (side talks open beside it
  // leave it its half only).
  const [fyPane, setFyPane] = useState<HTMLDivElement | null>(null)
  const fyWide = useWidth(fyPane) >= WIDE
  // Only personal rows can offer “Send now” or claim the person has a message pending.
  const personal = useMemo(() => snap.mainWaiting?.filter(m =>
    m.role === 'user' && !m.author && !m.sourceThreadId && !m.coordination), [snap.mainWaiting])
  const tt = useT(TM)
  const dir = top === 'foryou' ? 1 : -1
  // A sideways swipe on the thread switches, like a tap on the other word (swipe.ts: decided where the finger lifts).
  const swipe = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('textarea, input, button, a, .nx-composer')) return
    followSwipe(e, setTop)
  }
  // With the strip of the conversation opened last, the strip takes the status bar's inset and the sky sits under it.
  const strip = recent ? STRIP + safeT : 0
  const skyT = recent ? 0 : safeT
  return (
    <>
      {recent && <RecentStrip snap={snap} s={recent} color={sessionColor(recent.projectId, snap.projects, ctx.colors)} safeT={safeT} onPull={openRecent} colors={ctx.colors} />}
      <div className="nx-top" style={{ height: SKY + skyT, paddingTop: skyT }}>
        <Sky ids={stars} theme={theme} onTap={openSide} reserve={snap.foryou ? 92 : 0} />
        <button ref={menu} className="nx-menu" style={{ top: skyT + 1 }} aria-label="Open the side bar" onClick={openSide}>
          <Icon name="agents" />
        </button>
        {snap.foryou && <div className="nx-words" style={{ top: skyT }}><TopWords active={top} onPick={setTop} /></div>}
        {/* The connection dropped: said in the bar's own room beside the menu, never floating over the thread. */}
        {ctx.offline && <Reconnecting top={skyT} />}
      </div>
      {/* Under the menu (docs/next-interaction.md « follow, find, talk aside »): a new side talk, then a thin stroke of
          colour per side talk shrunk out of the way, down the left edge. weevboss's thread only. */}
      {top !== 'foryou' && (
        <div className="nx-rail" style={{ top: strip + SKY + skyT + RAIL_GAP }}>
          {talksHere && sideTalks.length < MAX_TALKS && <button className="nx-rail-btn" aria-label={tt.newSide} title={tt.newSide} onClick={() => startTalk()}><Icon name="aside" /></button>}
          <WideToggle className="nx-rail-btn" />
          {snap.devil?.enabled && (
            <button className={`nx-rail-btn nx-devil${devilOn ? ' on' : ''}`} aria-pressed={devilOn} aria-label={td.devil} title={td.devil} onClick={() => setDevil(!devilOn)}>
              <FilledIcon name="devil" />
            </button>
          )}
          <TalkStrokes owner={null} />
        </div>
      )}
      <div className="nx-panes" ref={panes} onPointerDown={swipe}>
        <AnimatePresence initial={false} custom={dir}>
          {top === 'foryou' && snap.foryou ? (
            <motion.div key="fy" ref={setFyPane} className={`nx-pane nx-fy${fyWide ? ' fy-wide' : ''}`} custom={dir} variants={PANE} initial="enter" animate="shown" exit="leave" transition={TAB_CHANGE}>
              <Ctx.Provider value={{ ...ctx, back: () => setTop('boss') }}>
                {/* On a wide pane, the conversation behind the post being read sits on its left (fy-side.tsx). */}
                <ForYouBeside pane={fyPane} on={fyWide}>
                  <ForYouPage />
                </ForYouBeside>
              </Ctx.Provider>
            </motion.div>
          ) : (
            <motion.div key="boss" className={`nx-pane${devilOn ? ' devil-on' : ''}`} custom={dir} variants={PANE} initial="enter" animate="shown" exit="leave" transition={TAB_CHANGE}>
              <Chat id={null} messages={snap.main} working={snap.mainWorking || devilWorking} queued={personal?.some(m => m.queued)} queue={personal} stoppable={!!snap.stops && !devilWorking} draft={snap.mainDraft} draftReplyTo={snap.mainDraftReplyTo} author="weevboss"
                placeholder={devilOn ? td.placeholder : placeholder} label={devilOn ? td.placeholder : label}
                send={(text, files) => (devilOn ? api.devil(text) : files?.length ? api.mainAttach(text, files) : api.main(text))} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  )
}
/** The conversation you opened last, at the top of weevboss's screen: weevboss's strip over a session, mirrored. Its
 *  repo's colour, its live mark (the green star while it works; no question mark, D-47), its title, the arrow down.
 *  A tap or a pull down brings it down over weevboss, the way weevboss's strip comes down over a session (2026-12-01).
 *  carried: the same strip drawn at the foot of the conversation while it comes down or goes back up (inert). */
export function RecentStrip({ snap, s, color, safeT, onPull, carried, colors }: { snap: Snapshot; s: Session; color: string; safeT: number
  onPull?: (e: React.PointerEvent | null, id: string) => void
  carried?: MotionValue<number>
  /** The projects' colours, for the other conversations unfolded under it. */
  colors?: Record<string, string> }) {
  const t = useT(SR)
  const tt = useT(TM)
  const [more, setMore] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // A tap anywhere else folds it back.
  useEffect(() => {
    if (!more) return
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setMore(false) }
    addEventListener('pointerdown', away, true)
    return () => removeEventListener('pointerdown', away, true)
  }, [more])
  const title = s.title || t.untitled
  const inner = (
    <>
      <span className="nx-mark"><Sign snap={snap} s={s} /></span>
      <span className="nx-row-title">{title}</span>
    </>
  )
  const style = { '--c': color, height: STRIP + safeT, paddingTop: safeT } as React.CSSProperties
  if (carried) return <motion.div className="nx-recent nx-recent-carried" aria-hidden style={{ ...style, opacity: carried } as never}>{inner}</motion.div>
  // Every other conversation, drawn a page at a time as the list scrolls (never one long render on a phone).
  const [pages, setPages] = useState(1)
  useEffect(() => { if (!more) setPages(1) }, [more])
  const all = more ? recentRest(snap, s.id) : []
  const rest = all.slice(0, pages * RECENT_PAGE)
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    if (rest.length < all.length && el.scrollTop + el.clientHeight > el.scrollHeight - 4 * STRIP) setPages((n) => n + 1)
  }
  return (
    <div className="nx-recent-host" ref={box}>
      <div className="nx-recent" style={style}>
        {/* The strip itself opens its conversation (a tap, or pulled down); its « + » unfolds the others. */}
        <button className="nx-recent-open" aria-label={`${t.backTo} ${title}`}
          onPointerDown={(e) => onPull?.(e, s.id)}
          // The keyboard's Enter or Space (no pointer): straight down.
          onClick={(e) => { if (e.detail === 0) onPull?.(null, s.id) }}>
          {inner}
        </button>
        <button className={`nx-recent-more${more ? ' on' : ''}`} aria-expanded={more} aria-label={more ? tt.lessRecent : tt.moreRecent} title={more ? tt.lessRecent : tt.moreRecent} onClick={() => setMore((v) => !v)}>
          <Icon name="plus" />
        </button>
      </div>
      <AnimatePresence initial={false}>
        {more && rest.length > 0 && (
          <motion.div key="rest" className="nx-recent-rest" initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} transition={PANEL}>
            <div className="nx-recent-scroll" onScroll={onScroll}>
              {rest.map((x) => (
                <button key={x.id} className="nx-recent nx-recent-row" style={{ '--c': sessionColor(x.projectId, snap.projects, colors ?? {}), height: STRIP } as React.CSSProperties}
                  aria-label={`${t.backTo} ${x.title || t.untitled}`} onClick={() => { setMore(false); onPull?.(null, x.id) }}>
                  <span className="nx-mark"><Sign snap={snap} s={x} /></span>
                  <span className="nx-row-title">{x.title || t.untitled}</span>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** The two screens slide side by side, the way the words read: For you comes from the right, weevboss from the left. */
const TAB_CHANGE = { duration: .26, ease: [.23, 1, .32, 1] } as const
const PANE = {
  enter: (d: number) => ({ x: d * 32, opacity: 0 }),
  shown: { x: 0, opacity: 1 },
  leave: (d: number) => ({ x: -d * 20, opacity: 0, transition: { duration: .12 } }),
}

function App() {
  const [started, setStarted] = useState(false)
  const [auth, login, logout, authInfo] = useAuth()
  const { snap, offline } = useSnapshot(auth === 'in')
  // Unread rows (unread.ts): the first snapshot ever on this device makes everything in it read.
  useEffect(() => { if (snap) followUnread(snap.sessions, snap.now) }, [snap])
  // weevboss and the server's lines read the person's clock: this device tells its zone once per visit (src/time-zone.ts).
  useEffect(() => { if (auth === 'in') reportTimeZone() }, [auth])
  const [theme, setTheme] = useTheme((snap as (Snapshot & { theme?: string }) | null)?.theme)
  const { h, safeT } = useScreen()
  const talkW = useTalkWidth(snap ?? null)
  // The side bar pushes the stage along instead of covering it (2026-12-17): the stage's left edge rides the bar's.
  const sideX = useMotionValue<number | string>('-100%')
  const { pushX, pushOver, reflows: sideBeside } = useSidePush(sideX)
  const [side, setSideRaw] = useState(false)
  const setSide = useCallback((v: boolean) => { setSideRaw(v); if (!v) setSideStill(false) }, [])
  const bt = useT(BM)
  const hostRef = useRef<HTMLDivElement>(null)
  // The app's own pages (files, a file, a project's page…), drawn by its PageView on top of everything, as a stack.
  const [pages, setPages] = useState<{ p: NxPage; side: boolean }[]>([])
  const pagesRef = useRef(pages)
  pagesRef.current = pages
  // The side bar: `side` open, `sideStill` shown again in place (no slide) as a page leaves to uncover it.
  const [sideStill, setSideStill] = useState(false)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  // Installed on an iPhone, every screen reaches the bottom edge (src/ui/viewport.ts).
  useEffect(trackFullHeight, [])
  const [session, setSession] = useState<string | null>(() => /#s=([^&]+)/.exec(location.hash)?.[1] ?? null)
  const collapsedY = -(h - STRIP - safeT)
  const y = useMotionValue(session ? collapsedY : 0)
  // 0: weevboss fills the screen; 1: weevboss is the strip at the top.
  const p = useTransform(y, (v) => Math.min(1, Math.max(0, v / (collapsedY || -1))))
  const wash = useTransform(p, (v) => Math.sin(Math.PI * v))
  const peek = useTransform(p, [0.7, 1], [0, 1])
  const under = useTransform(p, (v) => 0.92 + 0.08 * v)
  const underFade = useTransform(p, (v) => 0.4 + 0.6 * v)
  const [down, setDown] = useState(!session)
  // The conversation opened last comes down from its strip over weevboss (RecentStrip), the mirror of weevboss coming
  // down over a session: the session layer's own vertical place, collapsedY (only its foot, the strip, on screen) to 0.
  const dy = useMotionValue(0)
  // 0: the conversation is its strip at the top of weevboss; 1: it fills the screen.
  const q = useTransform(dy, (v) => 1 - Math.min(1, Math.max(0, v / (collapsedY || -1))))
  const dropWash = useTransform(q, (v) => 0.7 * Math.sin(Math.PI * v))
  const dropPeek = useTransform(q, [0, 0.3], [1, 0])
  const bossUnder = useTransform(q, (v) => 1 - 0.08 * v)
  const bossFade = useTransform(q, (v) => 1 - 0.6 * v)
  /** It is coming down (or going back up): the layer above weevboss, its strips carried with it. */
  const [dropping, setDropping] = useState(false)
  /** This session came down from its strip: its back goes back up. */
  const dropped = useRef(false)

  useEffect(() => {
    if (session) history.replaceState(null, '', `#s=${session}`)
    else if (location.hash.startsWith('#s=')) history.replaceState(null, '', location.pathname)
  }, [session])
  // The conversation opened last (recent.ts): whatever really came on screen, in the session layer or as a page.
  const topPage = pages.at(-1)?.p
  const openedId = topPage?.kind === 'session' ? topPage.id : session
  useEffect(() => { if (openedId) noteOpened(openedId) }, [openedId])
  // The thread in front owns the side talks on screen (side-talk-data.ts): a session's, or weevboss's once it is down.
  const talkOwner = topPage?.kind === 'session' ? topPage.id : down ? null : session
  useEffect(() => setTalkOwner(talkOwner), [talkOwner])
  useEffect(() => { if (session && y.get() !== 0) y.set(collapsedY) }, [collapsedY]) // eslint-disable-line react-hooks/exhaustive-deps

  const colors = useMemo(() => colorSlots(snap ? [...new Set(snap.projects.map((x) => x.id))] : []), [snap?.projects.map((x) => x.id).join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  // One navigation model (docs/next-interaction.md, moves.ts): whatever you open comes in from the right edge and goes
  // back out to the right (or on from where the finger left it), uncovering what was under it, the side bar included.
  // weevboss alone lives at the top: it comes down and goes up, with the colour wash.
  const sx = useMotionValue(0)
  const [underTop, setUnderTop] = useState(false)
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
  const hgo = () => (reduced() ? { duration: 0 } : spring)
  /** The side bar was open under this session: going back shows it again, as it was. */
  const sideUnder = useRef(false)
  const open = useCallback((id: string | null, fromSide = false) => {
    if (id === null) {
      setSide(false)
      setDown(true)
      void animate(y, 0, reduced() ? { duration: 0 } : SLIDE).then(() => setSession(null))
      return
    }
    navigator.vibrate?.(8)
    sideUnder.current = fromSide
    dropped.current = false
    setSession(id)
    setDown(false)
    setUnderTop(true)
    // Pushed like a page: in from the right edge, over whatever was there (the side bar too); once it has landed,
    // weevboss is the strip above it and the side bar closes behind it, unseen.
    void slide(sx, 'push', innerWidth, hgo()).then(() => {
      y.jump(collapsedY)
      setUnderTop(false)
      setSide(false)
    })
  }, [y, sx, collapsedY]) // eslint-disable-line react-hooks/exhaustive-deps
  /** The session's own back (its chevron, or its swipe): it leaves where it came in from, or with the finger. */
  const leave = useCallback(() => {
    // Popped like a page: out to the right edge (from where the finger left it), uncovering what was under it: the
    // side bar when it was opened from there, else weevboss.
    const dragged = draggedRight(hostRef.current)
    // Come down from its strip and left with its chevron: it goes back up into its strip, weevboss under it.
    if (dropped.current && !dragged) {
      dropped.current = false
      y.jump(0)
      dy.jump(0)
      setDown(true)
      setDropping(true)
      void animate(dy, collapsedY, hgo()).then(() => {
        setSession(null)
        setDropping(false)
        dy.jump(0)
      })
      return
    }
    dropped.current = false
    y.jump(0)
    setDown(true)
    setUnderTop(true)
    if (sideUnder.current) { setSideStill(true); setSideRaw(true) }
    void slide(sx, 'pop', innerWidth, hgo(), dragged).then(() => {
      setSession(null)
      sx.jump(0)
      setUnderTop(false)
    })
  }, [y, sx, collapsedY]) // eslint-disable-line react-hooks/exhaustive-deps

  /** The conversation opened last, down over weevboss: from its strip (a tap) or with the finger (a pull, the same
   *  rule as weevboss's strip: past 30 % of the screen, never under 140 px, or a real fling). */
  const dropTo = useCallback(() => {
    navigator.vibrate?.(8)
    sideUnder.current = false
    dropped.current = true
    setSide(false)
    setDown(false)
    setDropping(true)
    void animate(dy, 0, reduced() ? { duration: 0 } : SLIDE).then(() => {
      y.jump(collapsedY)
      setDropping(false)
    })
  }, [y, dy, collapsedY]) // eslint-disable-line react-hooks/exhaustive-deps
  const dropRecent = (e: React.PointerEvent | null, id: string) => {
    const start = () => { dy.jump(collapsedY); setSession(id); setDropping(true) }
    // A keyboard press: no finger to follow.
    if (!e) { start(); dropTo(); return }
    const x0 = e.clientX
    const y0 = e.clientY
    let pulling = false
    let last = { y: y0, t: performance.now() }
    let speed = 0
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0
      const d = ev.clientY - y0
      // Only a deliberate pull down brings the conversation down (side-gesture.ts pulls): a slip of the finger on the
      // way to the words under the strip never does (2026-12-17, it bounced the screen to that conversation).
      if (!pulling && pulls(dx, d)) { pulling = true; start() }
      if (!pulling) return
      const t = performance.now()
      speed = ((ev.clientY - last.y) / Math.max(1, t - last.t)) * 1000
      last = { y: ev.clientY, t }
      dy.set(Math.min(0, collapsedY + Math.max(0, d)))
    }
    const up = (ev: PointerEvent) => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', up)
      const d = ev.clientY - y0
      if (!pulling) {
        if (ev.type === 'pointerup' && Math.abs(d) < 10 && Math.abs(ev.clientX - x0) < 10) { start(); dropTo() }
        return
      }
      if (d > Math.max(140, h * 0.3) || (speed > 700 && d > 40)) dropTo()
      // Let go too early: back into its strip, weevboss as it was.
      else void animate(dy, collapsedY, SLIDE).then(() => { setSession(null); setDropping(false); dy.jump(0) })
    }
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
  }

  // The strip pulls weevboss down with the finger; let go past a third (or with a flick) and it comes all the way.
  // Same rule for the strip: it follows the finger only on a mostly vertical drag, and weevboss comes down past 30 % of
  // the screen (never under the app's 140 px) or on a real fling (the app's 700 px/s, with 40 px of travel).
  // A session asked for from weevboss's screen or the side bar opens in the session layer (weevboss's strip above
  // it); asked for from a page, it is one more page on that page, so back comes back to the page.
  const push = useCallback((p: NxPage, fromSide = false) => {
    if (p.kind === 'calm') return
    if (p.kind === 'session' && (fromSide || !pagesRef.current.length)) { open(p.id, fromSide); return }
    // On a phone the drawer covers the stage. Reveal Connections on the very tap that opens it.
    if (p.kind === 'connections' && !sideBeside) setSide(false)
    setPages((s) => [...s, { p, side: fromSide }])
  }, [open, setSide, sideBeside])
  // A photo you sent shows as a small thumbnail in your message (next.css .user-photo); a tap opens it whole in the
  // app's own viewer (foryou.tsx MediaPage: on the page's colour, back with the chevron or a swipe right) rather
  // than in a new browser tab.
  const openPhoto = useCallback((e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a.user-photo')
    if (!a) return
    e.preventDefault()
    e.stopPropagation()
    // Sent with others (one row, bits.tsx UserPhotos): the viewer gets them all, a swipe from one to the next.
    const all = [...(a.closest('.user-photos.row')?.querySelectorAll<HTMLAnchorElement>('a.user-photo') ?? [])]
      .map((x) => ({ url: x.getAttribute('href')!, name: x.querySelector('img')?.alt || 'Photo' }))
    push({ kind: 'media', url: a.getAttribute('href')!, type: 'image', name: a.querySelector('img')?.alt || 'Photo', ...(all.length > 1 ? { set: all } : {}) })
  }, [push])
  const back = useCallback(() => setPages((s) => s.slice(0, -1)), [])
  // A model and reasoning picker asked for (settings › « weevboss runs on », a bare « /model »): the app's own page,
  // where weevboss's AI is chosen too (src/ui/model-controls.tsx), on top like any page from the side bar.
  useEffect(() => {
    const on = (e: Event) => {
      const id = (e as CustomEvent<{ id: string }>).detail?.id
      if (typeof id === 'string' && id) push({ kind: 'models', id }, true)
    }
    addEventListener(MODEL_CONTROL_EVENT, on)
    return () => removeEventListener(MODEL_CONTROL_EVENT, on)
  }, [push])

  // Plain pointer tracking (one gesture, tap or pull): a tap brings weevboss; a pull follows the finger once it is
  // clearly vertical (10 px, more down than sideways) and decides on release.
  const pull = (e: React.PointerEvent) => {
    const x0 = e.clientX
    const y0 = e.clientY
    const t0 = performance.now()
    let pulling = false
    let last = { y: y0, t: t0 }
    let speed = 0
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0
      const dy = ev.clientY - y0
      if (!pulling && pulls(dx, dy)) pulling = true
      if (!pulling) return
      const t = performance.now()
      speed = ((ev.clientY - last.y) / Math.max(1, t - last.t)) * 1000
      last = { y: ev.clientY, t }
      y.set(Math.min(0, collapsedY + Math.max(0, dy)))
    }
    const up = (ev: PointerEvent) => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', up)
      const dy = ev.clientY - y0
      if (!pulling) return void (Math.abs(dy) < 10 && Math.abs(ev.clientX - x0) < 10 && open(null))
      const far = dy > Math.max(140, h * 0.3)
      const fling = speed > 700 && dy > 40
      if (far || fling) open(null)
      else void animate(y, collapsedY, SLIDE)
    }
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
  }

  // Edge swipe from the left opens the side bar, on weevboss's screen only: over a session or a page, the same swipe
  // is their back (the app's swipe right), never both.
  const onBoss = useRef(true)
  onBoss.current = !session && !pages.length
  useEffect(() => {
    // A deliberate swipe from the left edge only (side-gesture.ts): a scroll never opens it, even a slanted one.
    const start = (e: TouchEvent) => followOpen(e, () => setSide(true), () => onBoss.current)
    addEventListener('touchstart', start, { passive: true })
    return () => removeEventListener('touchstart', start)
  }, [])

  // A page link opened outside the app (/p/<kind>/<slug>, signed in only now): the page, in the app (as App.tsx does).
  useEffect(() => {
    if (auth !== 'in') return
    // « /#foryou » (a link weevboss wrote, a post's link, a capture): the app opens on For you, as App.tsx does.
    if (/^#foryou\b/.test(location.hash)) {
      history.replaceState(history.state, '', '/')
      return showTop('foryou')
    }
    // …or its app address (/#p=/p/<kind>/<slug>: a proposal page, server/index.ts), the app opened on it.
    const page = pageLink(location.pathname) ?? pageOfHash(location.hash)
    if (!page) return
    history.replaceState(history.state, '', '/')
    push({ kind: 'webpage', path: page.path, title: page.slug.replace(/-/g, ' '), pageKind: page.kind })
  }, [auth]) // eslint-disable-line react-hooks/exhaustive-deps
  // Notifications, from the app's own service worker: a tap opens its session, or weevboss.
  useWorker(auth === 'in', snap ?? null, useCallback((to: { session: string } | 'boss') => open(to === 'boss' ? null : to.session), [open]))

  // The guided tour (tour.tsx), started from weevboss's thread: each stop brings its screen, the side bar or weevboss's.
  const snapRef = useRef(snap)
  snapRef.current = snap
  const tour = useTour(
    () => {
      const sn = snapRef.current
      return {
        projects: sn?.projects.filter((x) => x.id !== AUTO_DIR && x.id !== MISC && !selfProject(x) && shownNow(sn, x)).length ?? 0,
        automations: (sn?.optimizers ?? []).filter((o) => o.state !== 'proposed' && o.state !== 'refused').length,
        foryou: !!sn?.foryou,
      }
    },
    (screen) => {
      setPages([])
      if (screen === 'side') return setSide(true)
      setSide(false)
      if (session) open(null)
    },
  )

  // What the camera records with a capture (camera.tsx): the screen on top, its conversation or page, theme, size.
  const spotRef = useRef<() => Spot>(() => ({ context: {} }))
  spotRef.current = () => {
    const top = pages.at(-1)?.p
    const sid = top ? (top.kind === 'session' ? top.id : undefined) : session ?? undefined
    const s = sid ? snap?.sessions.find((x) => x.id === sid) : undefined
    const proj = s ? snap?.projects.find((x) => x.id === s.projectId) : top && 'projectId' in top ? snap?.projects.find((x) => x.id === top.projectId) : undefined
    const screen = top ? top.kind : session ? 'session' : side ? 'side bar' : document.querySelector('.nx-fy') ? 'for you' : 'weevboss'
    const page = top && top.kind !== 'session' ? pageFacts(top as Page) : undefined
    return {
      context: {
        ui: 'next', screen, theme, viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio || 1 },
        ...(s ? { sessionId: s.id, sessionTitle: s.title } : {}),
        ...(proj ? { projectId: proj.id, project: proj.name } : {}),
        ...(page ? { page } : {}),
      },
    }
  }
  const spot = useCallback(() => spotRef.current(), [])

  if (auth === 'out') return <SignIn login={login} linkFailed={authInfo.linkFailed} />
  if (auth === 'away') return <Away retry={authInfo.retry} />
  if (auth === 'checking' || !snap) return <main className="nx-center"><WeevilLoading inline kind="opening" /></main>

  const stars = snap.sessions.filter((s) => !s.archived && working(s))
    // In the order they started, so a new agent's star takes the next slot and the others stay put.
    .sort((a, b) => a.openedAt - b.openedAt || a.id.localeCompare(b.id)).map((s) => s.id)
  // Preview only: ?sky=200 adds stand-in stars to see how the sky holds many agents (never on by default).
  const demo = Number(new URLSearchParams(location.search).get('sky')) || 0
  for (let i = stars.length; i < demo; i++) stars.push(`demo-${i}`)
  const sProject = session ? snap.projects.find((x) => x.id === snap.sessions.find((s) => s.id === session)?.projectId) : undefined
  // The session's colour behind it and in weevboss's wash: its repo's, and for weevils' own repo the base of its
  // gradient (the page itself wears the gradient: shell.tsx identity).
  // The band's pages open right now: bold in the pages band.
  const openPages = new Set(pages.flatMap(({ p }) => (p.kind === 'page-studio' ? [p.slug] : p.kind === 'webpage' ? [p.path.split('/').pop() ?? ''] : [])))
  const sColor = projectColor(sProject, colors)
  const dropSession = session ? snap.sessions.find((s) => s.id === session) : undefined

  /** Where the two For you destinations that are not pages lead (reach.ts). */
  const reach: Omit<Reach, 'showThread'> = {
    closePages: () => setPages([]),
    setSide,
    bossDown: () => { if (session) open(null) },
    unfoldAutos: () => saveFold('__automations', false),
  }
  const ctx: AppCtx = {
    snap, now, offline, colors, push, back,
    replace: (p) => setPages((s) => [...s.slice(0, -1), { p, side: s.at(-1)?.side ?? false }]),
    home: () => setPages([]),
    // The app's « open the automations » (its drawer): in next, the side bar on its Autonomous section.
    expanded: null, setExpanded: () => {}, h24Open: false, setH24Open: (v) => { if (v) toAutos({ ...reach, showThread: () => {} }) },
    theme, setTheme, refresh: () => {}, logout,
  }

  if (ctx.snap.setup?.connections && !ctx.snap.setup.welcomed && !started && !session && !pages.length) {
    const finish = () => setStarted(true)
    return <Ctx.Provider value={{ ...ctx, back: finish }}><ConnectionsPage finish={finish} /></Ctx.Provider>
  }

  return (
    <Ctx.Provider value={ctx}>
    <SessionTalkSlot.Provider value={<SessionTalkControls />}>
    <SessionTalkEdge.Provider value={sessionTalkEdge}>
    <TalkHost>
    {/* On a computer, side talks tile the right of the screen (side-talk.tsx, tiles.ts): the stage narrows to the
        left as they come in, the thread recentring in what remains, with the panes' own spring. */}
    <motion.div className="nx-stage" style={{ '--sc': sColor, left: pushX, marginRight: pushOver } as unknown as React.CSSProperties} initial={false} animate={{ right: talkW }} transition={TILE} onClickCapture={openPhoto}>
      {session && (
        <motion.div className="nx-under" style={{ x: sx, y: dropping ? dy : 0, scale: underTop || dropping ? 1 : under, opacity: underTop || dropping ? 1 : underFade, zIndex: underTop || dropping ? 20 : 1, '--strip': `${STRIP + safeT}px` } as unknown as React.CSSProperties}>
          {/* The app's own session page (pages.tsx SessionPage: header, thread, question, errors, composer), every
              display rule in one place; here, its back brings weevboss down. */}
          <Ctx.Provider value={{ ...ctx, back: leave, home: leave,
            replace: (p) => (p.kind === 'session' ? setSession(p.id) : ctx.replace(p)) }}>
            {/* While it slides in or out, the layer carries weevboss's strip with it (the same strip, drawn here): one
                solid screen moving as one, never a hole at the top showing what is under it. */}
            {(underTop || dropping) && <div className="nx-peek nx-peek-carried" aria-hidden style={{ height: STRIP + safeT, paddingTop: safeT }}><StripInner working={snap.mainWorking} /></div>}
            {/* Coming down from its strip: weevboss's colour washing through it from its leading edge, and the strip it
                came from at its foot, fading as it comes down (weevboss's own move, mirrored). */}
            {dropping && <motion.div className="nx-drop-wash" style={{ opacity: dropWash }} />}
            {dropping && dropSession && <RecentStrip snap={snap} s={dropSession} color={sColor} safeT={safeT} carried={dropPeek} />}
            <div className="nx-session-host" ref={hostRef}>
              {/* Its own entrance (a slide from the right) is skipped here, the layer around it moves instead; inside,
                  every motion of the app's thread stays on (a new message opens in place at the bottom, as in the app). */}
              <AnimatePresence initial={false}><PageView key={session} page={{ kind: 'session', id: session }} /></AnimatePresence>
            </div>
          </Ctx.Provider>
        </motion.div>
      )}
      <motion.section className="nx-boss" style={{ y, scale: dropping ? bossUnder : 1, opacity: dropping ? bossFade : 1 }}>
        <motion.div className="nx-wash" style={{ opacity: wash }} />
        <BossInner snap={snap} stars={stars} theme={theme} safeT={safeT} openSide={() => setSide(!side)} ctx={ctx}
          placeholder={bt.agentPlaceholder} label={bt.agentLabel} reach={reach} active={!session && !pages.length && !side}
          recent={lastOpened(snap)} openRecent={dropRecent} />
        <motion.div className="nx-peek" style={{ opacity: peek, height: STRIP + safeT, paddingTop: safeT, pointerEvents: down ? 'none' : 'auto' }}
          onPointerDown={pull}>
          <StripInner working={snap.mainWorking} />
        </motion.div>
      </motion.section>
      <div className="nx-pages">
        {/* Every page, wherever it was asked from, is the app's own page and its own move: in from the right edge,
            back out to the right (its chevron, or its swipe following the finger), uncovering what was under it. */}
        <AnimatePresence>
          {pages.map(({ p }, i) => {
            const key = `${i}:${p.kind}:${p.kind === 'files' ? `${p.repo}/${p.dir}` : p.kind === 'own-files' ? `${p.tech ? 't' : ''}${p.dir ?? ''}` : p.kind === 'file' || p.kind === 'own-file' ? p.path : p.kind === 'project' ? p.projectId : p.kind === 'session' || p.kind === 'auto' || p.kind === 'auto-conv' ? p.id : p.kind === 'page-studio' ? p.slug : p.kind === 'webpage' ? p.path : p.kind === 'site' ? p.id : ''}`
            if (p.kind === 'pages-new') return <NewPage key={key} />
            if (p.kind === 'page-studio') return <PageStudio key={key} slug={p.slug} />
            if (p.kind === 'own') return <NextOwnPage key={key} />
            if (p.kind === 'site') return <NextSitePage key={key} id={p.id} />
            return p.kind === 'project' ? <NextProjectPage key={key} projectId={p.projectId} /> : p.kind === 'auto' ? <NextAutoPage key={key} id={p.id} /> : p.kind === 'auto-conv' ? <NextAutoConversation key={key} id={p.id} /> : p.kind === 'machine' && p.machine ? <NextMachinePage key={key} id={p.machine} /> : <PageView key={key} page={p} />
          })}
        </AnimatePresence>
      </div>
      {CAMERA_SHOWN && <Camera spot={spot} />}
      {/* Under any real selection, one small « Explain » pill (select.tsx). */}
      <Select />
      <TourLayer {...tour} />
      <ThemeTryLayer />
      <OwnLayer />
    </motion.div>
    {/* The side bar, beside the stage rather than inside it: the stage rides along with it (useSidePush). */}
    <AnimatePresence>
      {side && <SideBar x={sideX} beside={sideBeside} still={sideStill} openPages={openPages} snap={snap} colors={colors} current={session} open={(id) => (id === null ? open(null) : open(id, true))} close={() => setSide(false)} page={(p) => push(p, true)} />}
    </AnimatePresence>
    {/* Side talks with weevboss (side-talk.tsx): beside the stage on a computer, over it on a phone. */}
    <SideTalks />
    </TalkHost>
    </SessionTalkEdge.Provider>
    </SessionTalkSlot.Provider>
    </Ctx.Provider>
  )
}

/** A page as the camera names it: its kind, what identifies it, its title when it has one. */
function pageFacts(p: Page): { kind: string; id?: string; title?: string } {
  const r = p as Record<string, unknown>
  const id = ['id', 'projectId', 'path', 'url'].map((k) => r[k]).find((v) => typeof v === 'string') as string | undefined
  const title = typeof r.title === 'string' ? r.title : typeof r.name === 'string' ? r.name : undefined
  return { kind: p.kind, ...(id ? { id } : {}), ...(title ? { title } : {}) }
}

/** weevboss's strip over a session: its logo (wiggling with the three dots while it works, bits.tsx WorkingMark), its
 *  name, the arrow down. */
function StripInner({ working }: { working: boolean }) {
  const { offline } = useApp()
  return (
    <>
      {/* weevboss at work, seen from a session: its logo with the dots, never its walking weevil (that one is under the
          last message of its own thread only). */}
      <WeevbossLogo className="nx-logo" />
      <span className="nx-row-title">weevboss</span>
      {working && <span className="nx-strip-dots"><Dots /></span>}
      {offline && <Reconnecting inline />}
      <span className="nx-right nx-chev"><Icon name="chevron" dir="down" /></span>
    </>
  )
}

/** One shared state for automation talks, as the app's App holds it: a « + » made in the side bar is found at once by
 *  the page it opens, before the next snapshot. */
function TalkHost({ children }: { children: React.ReactNode }) {
  const { snap } = useApp()
  return <TalkCtx.Provider value={useTalks(snap.optimizers)}>{children}</TalkCtx.Provider>
}

registerWorker()
keepFresh()
installScrollHint()
// Links to other sites open from an iPhone's home-screen app too (src/ui/out-link.ts).
installOutLinks()
staleApp.check = freshNow
createRoot(document.getElementById('root')!).render(<StrictMode><CalmBoundary><MotionConfig reducedMotion="user"><App /></MotionConfig></CalmBoundary></StrictMode>)
