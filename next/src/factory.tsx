// Your factory, in weevils next's side bar (docs/next-interaction.md, « Your factory »): one band under Autonomous that
// unfolds, like every band of the side bar, into Machines, Intelligence, Projects and the global Tempo. Each level
// unfolds again into one band per thing, the same height, the same staircase (one small tone step per band), no line,
// no box. What it shows is weevils' own: GET /api/factory (server/your-factory.ts), the snapshot, Tempo's own view.
// Reused from the app: Collapse, Icon, ToolIcon (the providers' monochrome logos), Composer, PageView, Shell, the
// setup flows (askSetup, openKey: a key found on the machine or signed in by a link is never typed; else the masked field), Tempo (useTempo).
import { WeevilLoading } from '../../src/ui/loading.tsx'
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Optimizer, Project, Session, Snapshot } from '../../shared/api.ts'
import type { InfraDetail } from '../../shared/infra.ts'
import { drawerShown, FACTORY_ONLY, type Drawer } from '../../shared/drawers.ts'
import { KEYS, type Brand, type FactoryIntel, type FactoryMachine, type FactoryView } from '../../shared/your-factory.ts'
import { MAX_MONEY_CAP_USD, TEMPO_MODES, type MeterView, type TempoMode } from '../../shared/tempo.ts'
import { useT } from '../../src/i18n/index.ts'
import TM from '../../src/i18n/tempo.ts'
import { useApp } from '../../src/ui/app-context.tsx'
import { selfProject } from '../../src/ui/recursive-identity.ts'
import { AUTO_COLOR, sessionColor } from '../../src/ui/project-color.ts'
import { Collapse, Composer, ToolIcon } from '../../src/ui/bits.tsx'
import { focusBoss } from '../../src/ui/follow.ts'
import { AutoMark, G, Icon, Mark, type IconName, type MarkName } from '../../src/ui/icons.tsx'
import { PageView } from '../../src/ui/pages.tsx'
import { seedPending } from '../../src/ui/pending.ts'
import { askSetup, openKey } from '../../src/ui/setup.tsx'
import { Shell, swapPage } from '../../src/ui/shell.tsx'
import { AwayLine } from '../../src/ui/away.tsx'
import { AppLink } from '../../src/ui/living-link.tsx'
import { mainMeter, metersInOrder, modeAfterTap, usd, useTempo } from '../../src/ui/tempo.tsx'
import { TEMPO_ICONS } from '../../src/ui/tempo-icons.ts'
import { api } from '../../src/api.ts'
import { call } from './data.ts'
import { Flip } from './flip.tsx'
import { machineLine } from './machine-line.ts'
import { foldPrefs, saveFold } from './fold.ts'
import { pageOf, PAGES_SLOT, type NxPage } from './pages.tsx'
import { Pin, PinMark } from './pin.tsx'

// ---------------------------------------------------------------- data

let shared: FactoryView | null = null
const subs = new Set<(v: FactoryView) => void>()
const publish = (v: FactoryView) => {
  shared = v
  for (const f of subs) f(v)
}
const load = () => call<FactoryView>('GET', '/api/factory').then(publish).catch(() => undefined)

/** The factory's view, shared by the side bar and a machine's page; read again every 15 s while one of them shows. */
export function useFactory(live: boolean): [FactoryView | null, (fn: (v: FactoryView) => FactoryView) => void] {
  const [v, setV] = useState(shared)
  useEffect(() => {
    subs.add(setV)
    return () => void subs.delete(setV)
  }, [])
  useEffect(() => {
    if (!live) return
    void load()
    const t = setInterval(() => void load(), 15_000)
    return () => clearInterval(t)
  }, [live])
  return [v, (fn) => shared && publish(fn(shared))]
}

/** Your factory's bands start folded: open is remembered (false = unfolded in the app's key). */
const isOpen = (key: string) => foldPrefs()[key] === false
function useFold(key: string): [boolean, () => void] {
  const [open, setOpen] = useState(() => isOpen(key))
  return [open, () => setOpen((v) => (saveFold(key, v), !v))]
}

/** A repo with no project yet, or a loose conversation, keeps a colour of its own, the same every time (the app's 16
 *  slots). */
export const slotOf = (id: string) => `p${[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 16}`

/** Reserved project ids (server/projects.ts): automations' own folder, and the loose conversations' (« side quests »). */
const HIDDEN_IDS = new Set(['auto', 'divers'])
/** An automation's own folder (server/projects.ts isAutomationFolder): autonomous's, never a project. */
const AUTOMATION_FOLDER = /^auto-[0-9a-f]{10}$/

type Mother = { id: string; name: string; repos: string[] }
/** An older machine answers with its folders only: grouped here the way the server does it, by product name. */
export function mothersOf(folders: string[]): Mother[] {
  const by = new Map<string, Mother>()
  for (const f of folders) {
    if (AUTOMATION_FOLDER.test(f) || f === 'automations') continue
    const id = (f.split(/[-_.]/)[0] || f).toLowerCase()
    const m = by.get(id) ?? { id, name: id, repos: [] }
    m.repos.push(f)
    by.set(id, m)
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** A repo is in the side bar only while it is pinned (2026-11-26: a repo not pinned leaves it, whatever its
 *  conversations do; it stays in Your factory's Projects, one switch away). weevils itself is always there, never
 *  pinned. One rule, used by the side bar and by its switch here. */
export function inSideBar(snap: Snapshot, p: Project): boolean {
  if (selfProject(p)) return true
  if (snap.hiddenProjects?.includes(p.id)) return false
  return p.repos.some((r) => snap.pinnedRepos.includes(r)) || snap.pinnedRepos.includes(p.id)
}

/** A project carries its pin in the side bar: one of its repos (or itself) pinned, and not switched off. */
export function pinnedProject(snap: Snapshot, p: Project): boolean {
  if (snap.hiddenProjects?.includes(p.id) || flipped.get(p.id) === false) return false
  return flipped.get(p.id) === true || p.repos.some((r) => snap.pinnedRepos.includes(r)) || snap.pinnedRepos.includes(p.id)
}

/** A switch just flipped, shown at once by the switch and by the side bar until the server's snapshot says the same
 *  (then forgotten): never undone by an unrelated snapshot arriving meanwhile. */
const flipped = new Map<string, boolean>()
const flipSubs = new Set<() => void>()
const flipEmit = () => flipSubs.forEach((f) => f())
export function flipProject(id: string, on: boolean | null) {
  if (on === null) flipped.delete(id)
  else flipped.set(id, on)
  flipEmit()
}
/** Whether a project shows in the side bar now: a switch just flipped, else the rule. */
export function shownNow(snap: Snapshot, p: Project): boolean {
  return flipped.get(p.id) ?? inSideBar(snap, p)
}
/** A repo pinned in the side bar or taken out of it, shown at once (the side bar's pin, Your factory's switch). */
export function showProject(r: { id: string; repos: string[] }, on: boolean) {
  flipProject(r.id, on)
  void call('POST', '/api/factory/project', { id: r.id, repos: r.repos, shown: on }).catch(() => flipProject(r.id, null))
}
/** A drawer (autonomous, pages, a category of Your factory) pinned or taken out, shown at once. */
export function showDrawer(id: Drawer, on: boolean) {
  flipProject(`drawer:${id}`, on)
  void call('POST', '/api/factory/drawer', { id, shown: on }).catch(() => flipProject(`drawer:${id}`, null))
}

/** A drawer's choice now: a switch just flipped, else the one kept (true pinned, false out, undefined its own rule). */
export function drawerChoice(snap: Snapshot, id: Drawer): boolean | undefined {
  return flipped.get(`drawer:${id}`) ?? snap.sideDrawers?.[id]
}
/** What the drawers hold now (shared/drawers.ts DrawerFacts). */
export function drawerFacts(snap: Snapshot) {
  return { autonomous: (snap.optimizers ?? []).some((o) => o.state !== 'proposed' && o.state !== 'refused') }
}
/** The conversations started with no repo (the reserved « divers » id, never shown as such). A page's conversation
 *  (pages band) or a machine's (its page) is not one of them. The side bar shows them only while they work
 *  (shared/loose.ts looseInSideBar); Sessions lists them all. */
export function looseSessions(snap: Snapshot): Session[] {
  const pages = new Set((snap.pageBand ?? []).flatMap((p) => (p.session ? [p.session] : [])))
  return snap.sessions.filter((s) => s.projectId === 'divers' && !s.archived && !pages.has(s.id))
}
/** Whether a drawer is in the side bar now, and whether it wears its pin. */
export function drawerOn(snap: Snapshot, id: Drawer): boolean {
  return drawerShown(drawerChoice(snap, id), id, drawerFacts(snap))
}
export const drawerPinned = (snap: Snapshot, id: Drawer) => drawerChoice(snap, id) === true
/** The categories of Your factory pinned in the side bar now, in their order (each a band of its own: FactorySection only). */
export const pinnedCategories = (snap: Snapshot): Drawer[] => CATEGORY_ORDER.filter((id) => FACTORY_ONLY.includes(id) && drawerOn(snap, id))

/** Re-renders on a flip, and forgets the flips the snapshot now agrees with. */
export function useFlips(snap: Snapshot) {
  const [, tick] = useState(0)
  useEffect(() => {
    const f = () => tick((n) => n + 1)
    flipSubs.add(f)
    return () => void flipSubs.delete(f)
  }, [])
  useEffect(() => {
    let changed = false
    for (const [id, on] of flipped) {
      const agrees = id.startsWith('drawer:') ? snap.sideDrawers?.[id.slice(7)] === on
        : id.startsWith('session:') ? !!snap.pinnedSessions?.includes(id.slice(8)) === on
        : !!snap.hiddenProjects?.includes(id) === !on
      if (agrees) { flipped.delete(id); changed = true }
    }
    if (changed) flipEmit()
  }, [snap])
}

type Row = { id: string; name: string; repos: string[]; project: Project | null }
/** How many products Projects lists before « + ». */
const PRODUCTS_SHOWN = 12
/** Your factory's Projects, in a fixed order (a switch never moves its band): every project weevils knows but its own
 *  block at the top, and those switched off whose project left with their last pin, so they can be switched back on. */
export function factoryProjects(snap: Snapshot): Row[] {
  const projects = snap.projects.filter((p) => !HIDDEN_IDS.has(p.id) && p.kind !== 'installation' && !selfProject(p))
  const gone = (snap.hiddenProjects ?? []).filter((id) => !HIDDEN_IDS.has(id) && !AUTOMATION_FOLDER.test(id) && !snap.projects.some((p) => p.id === id || p.repos.includes(id)))
  return [
    ...projects.map((p): Row => ({ id: p.id, name: p.name, repos: p.repos, project: p })),
    ...gone.map((id): Row => ({ id, name: id, repos: [id], project: null })),
  ].sort((a, b) => a.name.localeCompare(b.name))
}

/** A product as Your factory's Projects lists it: its mother (the repo named after it, else its first one), the other
 *  repos of the same product folded inside it (« shop-api », « shop-web » under « shop »), and when it was last active. */
export type ProductRow = Row & { parts: string[]; at: number; self: boolean }
const familyOf = (name: string) => (name.split(/[-_.]/)[0] || name).toLowerCase()
/** weevils' own storage on GitHub (the weevbook vault and its raw copies): never a project of the person's. */
export const storageRepo = (r: { name: string; description?: string }) => /^weevbook-/.test(r.name) || r.description === 'Encrypted copy kept by weevils'
/** One row per product, the most recently active first: what weevils knows (projects, those switched off) and the
 *  person's GitHub repos, grouped by their product name, never weevils' own storage. */
export function productGroups(snap: Snapshot, rows: Row[], github: { name: string; pushedAt: number; description?: string }[]): ProductRow[] {
  const by = new Map<string, ProductRow>()
  const add = (fam: string, base: Omit<ProductRow, 'parts' | 'at' | 'self'> | null, repos: string[], at: number, self = false) => {
    const g = by.get(fam) ?? { id: fam, name: fam, repos: [], project: null, parts: [], at: 0, self: false }
    if (base) Object.assign(g, { id: base.id, name: base.name, project: base.project ?? g.project })
    for (const r of repos) if (!g.repos.includes(r) && !storageRepo({ name: r })) g.repos.push(r)
    g.at = Math.max(g.at, at)
    g.self ||= self
    by.set(fam, g)
  }
  const self = snap.projects.find((p) => selfProject(p))
  if (self) add(familyOf(self.repos[0] ?? self.id), { id: self.id, name: self.name, repos: [], project: self }, self.repos, self.lastActivityAt ?? 0, true)
  for (const r of rows) add(familyOf(r.id), r, r.repos, r.project?.lastActivityAt ?? 0)
  for (const g of github) if (!storageRepo(g)) add(familyOf(g.name), null, [g.name], g.pushedAt)
  return [...by.values()].filter((g) => g.repos.length || g.project).map((g) => {
    // The mother first (the repo named after the product), so a switch pins it; the others are its parts.
    const mother = g.repos.find((r) => r.toLowerCase() === familyOf(r) && familyOf(r) === g.id) ?? g.repos[0]
    const repos = mother ? [mother, ...g.repos.filter((r) => r !== mother)] : g.repos
    const pre = new RegExp(`^${g.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[-_.]`, 'i')
    // A product of one repo reads as that repo (« cash-tempo », « site.com »), never cut into a name and a part.
    if (repos.length === 1 && !g.project) return { ...g, repos, name: repos[0], parts: [] }
    return { ...g, repos, parts: repos.filter((r) => r.toLowerCase() !== g.id.toLowerCase()).map((r) => r.replace(pre, '')) }
  }).sort((a, b) => b.at - a.at || a.name.localeCompare(b.name))
}

/** What Projects lists at once and what waits behind « + »: a product weevils knows or the person chose about (a
 *  project, a repo pinned, one unpinned) is always listed, so an unpinned repo stays one tap from its pin and never
 *  slips behind « Add a project » (2026-11-27); their other GitHub repos fill the list up to PRODUCTS_SHOWN. The most
 *  recently active first in both. */
export function splitProducts(snap: Snapshot, groups: ProductRow[]): [ProductRow[], ProductRow[]] {
  const chosen = new Set([...snap.pinnedRepos, ...(snap.hiddenProjects ?? [])])
  const kept = (g: ProductRow) => g.self || !!g.project || chosen.has(g.id) || g.repos.some((r) => chosen.has(r))
  let room = PRODUCTS_SHOWN - groups.filter(kept).length
  const shown: ProductRow[] = []
  const rest: ProductRow[] = []
  for (const g of groups) {
    if (kept(g)) shown.push(g)
    else if (room-- > 0) shown.push(g)
    else rest.push(g)
  }
  return [shown, rest]
}

// ---------------------------------------------------------------- small parts

/** The switch: a plain rectangle and its square knob, in the band's own ink. */
export function Switch({ on, label, onChange, small = false, locked = false }: { on: boolean; label: string; onChange: (on: boolean) => void; small?: boolean; locked?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={locked} className={`nx-switch ${small ? 'small' : ''} ${on ? 'on' : ''}`}
      onClick={(e) => { e.stopPropagation(); if (locked) return; navigator.vibrate?.(6); onChange(!on) }}>
      <i />
    </button>
  )
}

/** A provider's logo, monochrome (the app's ToolIcon: Claude, OpenAI); the others, their initial in a small square. */
const INITIAL: Partial<Record<Brand, string>> = { gemini: 'G', mistral: 'M', xai: 'x', openrouter: 'R' }
function Logo({ brand }: { brand: Brand }) {
  if (brand === 'claude' || brand === 'openai') return <ToolIcon tool={brand === 'claude' ? 'claude' : 'codex'} size={18} />
  return <span className="nx-fx-initial" aria-hidden>{INITIAL[brand] ?? brand.slice(0, 1).toUpperCase()}</span>
}

/** One band of a level: the same height as the side bar's, one tone step down from the one above. */
function Band({ step, depth, className = '', children, style }: { step: number; depth: number; className?: string; children: ReactNode; style?: CSSProperties }) {
  return (
    <div className={`nx-row nx-sub nx-fx-band nx-fx-d${depth} ${className}`} style={{ '--step': step, ...style } as CSSProperties}>
      {children}
    </div>
  )
}

/** A category of Your factory as it waits there (Machines, Intelligence, Projects, Sessions, Autonomous, Pages): its
 *  solid mark, its name, which folds what is under it, and the one pin (pin.tsx) in the column of the « + » and « > »
 *  of the bands around it. A tap on the pin takes the category out of Your factory into a band of its own colour in
 *  the side bar (2026-12-07: the same pin on every category). */
function LevelHead({ step, id, open, onFold }: { step: number; id: Drawer; open: boolean; onFold: () => void }) {
  const c = CATEGORY[id]
  return (
    <Band step={step} depth={1} className="nx-fx-drawer">
      <button className="nx-fx-main" onClick={onFold} aria-expanded={open}>
        <span className="nx-mark nx-fx-logo">{c.mark ? <Mark name={c.mark} size={20} /> : <Icon name={c.icon ?? 'page'} />}</span>
        <span className="nx-row-title nx-fx-level">{c.name}</span>
      </button>
      <div className="chars">
        <Pin on={false} name={c.side} className="ch nx-fx-pin" onToggle={() => showDrawer(id, true)} />
      </div>
    </Band>
  )
}

/** Each category of Your factory: its name there, its name as a band of the side bar once pinned (lower case, like
 *  every band there), its sign, and the colour it takes when pinned (« quand tu épingles, ça prend une couleur
 *  attribuée »): each its own, apart from Your factory's calm green. */
export const CATEGORY: Record<Drawer, { name: string; side: string; mark?: MarkName; icon?: IconName; color: string }> = {
  machines: { name: 'Machines', side: 'machines', mark: 'machines', color: 'var(--p8)' },
  intelligence: { name: 'Intelligence', side: 'intelligence', mark: 'brain', color: 'var(--p13)' },
  projects: { name: 'Projects', side: 'projects', mark: 'github', color: 'var(--p5)' },
  sessions: { name: 'Sessions', side: 'sessions', mark: 'chat', color: 'var(--p15)' },
  autonomous: { name: 'Autonomous', side: 'autonomous', icon: 'cycle', color: AUTO_COLOR },
  pages: { name: 'Pages', side: 'pages', icon: 'page', color: `var(--${PAGES_SLOT})` },
  tempo: { name: 'Tempo', side: 'tempo', mark: 'bolt', color: 'var(--p2)' },
}
/** Their order in Your factory, and in the side bar once pinned. */
export const CATEGORY_ORDER: Drawer[] = ['machines', 'intelligence', 'projects', 'sessions', 'autonomous', 'pages', 'tempo']

/** The last band of a level: « + ». */
function PlusBand({ step, label, onClick, open }: { step: number; label: string; onClick: () => void; open?: boolean }) {
  return (
    <Band step={step} depth={2}>
      <button className="nx-fx-main" onClick={onClick} aria-label={label} aria-expanded={open}>
        <span className="nx-mark"><Icon name="plus" /></span>
      </button>
    </Band>
  )
}

// ---------------------------------------------------------------- machines

/** A factory machine with the snapshot's live state: online, and why not. */
function liveMachine(m: FactoryMachine, live: Snapshot['machines']): FactoryMachine {
  const l = live.find((x) => x.id === m.id)
  if (!l) return m
  const { away: _gone, ...rest } = m
  return { ...rest, online: l.online !== false, ...(l.online === false && l.away ? { away: l.away } : {}), ...(l.claude ? { claude: l.claude } : {}) }
}

/** Sessions at work on a machine now. */
const workingOn = (snap: Snapshot, id: string) => snap.sessions.filter((s) => !s.archived && s.status === 'working' && (s.machineId ?? snap.machines[0]?.id) === id).length

/** Active: it answers (or is being plugged in) and is switched on. The rest folds behind one quiet line. */
export const activeMachine = (m: FactoryMachine) => !m.off && (m.online || m.here || m.away?.why === 'joining')

/** Just switched: « connecting… » until it is online (or « switching off… » until it is not), 30 s at most. */
const switching = new Map<string, { on: boolean; at: number }>()
const isSwitching = (m: FactoryMachine) => {
  const s = switching.get(m.id)
  if (!s || Date.now() - s.at > 30_000 || s.on === m.online) return null
  return s.on ? 'connecting' : 'disconnecting'
}

/** A computer or a server: the one glyph of its kind (a computer when not known). */
const kindIcon = (m: { kind: FactoryMachine['kind'] }): IconName => (m.kind === 'server' ? 'server' : 'machine')

function MachineBand({ m, step, busy, onOpen, onPatch }: { m: FactoryMachine; step: number; busy: number; onOpen: () => void; onPatch: (p: Partial<FactoryMachine>) => void }) {
  const [editing, setEditing] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [name, setName] = useState(m.name)
  const hold = useRef<number | null>(null)
  const held = useRef(false)
  useEffect(() => { if (!editing) setName(m.name) }, [m.name, editing])
  useEffect(() => {
    if (!confirm) return
    const t = setTimeout(() => setConfirm(false), 6000)
    return () => clearTimeout(t)
  }, [confirm])
  const save = () => {
    setEditing(false)
    const v = name.replace(/\s+/g, ' ').trim()
    if (v === m.name) return
    onPatch({ name: v || m.name })
    void call('POST', '/api/factory/machine', { id: m.id, name: v }).then(load, load)
  }
  const turn = (on: boolean) => {
    // Off with agents at work there: one short line first.
    if (!on && busy > 0 && !confirm) return setConfirm(true)
    setConfirm(false)
    if (!m.here) switching.set(m.id, { on, at: Date.now() })
    onPatch({ off: !on })
    void call('POST', '/api/factory/machine', { id: m.id, off: !on }).then(load, load)
  }
  const press = {
    onPointerDown: () => {
      held.current = false
      hold.current = window.setTimeout(() => { held.current = true; navigator.vibrate?.(10); setEditing(true) }, 520)
    },
    onPointerUp: () => void (hold.current && clearTimeout(hold.current)),
    onPointerLeave: () => void (hold.current && clearTimeout(hold.current)),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onClick: () => { if (held.current) return void (held.current = false); onOpen() },
  }
  const active = activeMachine(m)
  return (
    <>
      <Band step={step} depth={2} className={`${active ? '' : 'nx-fx-dim'} ${busy ? 'nx-active' : ''}`}>
        {editing ? (
          <form className="nx-fx-main" onSubmit={(e) => { e.preventDefault(); save() }}>
            <span className="nx-mark"><Icon name={kindIcon(m)} /></span>
            <input className="nx-fx-name" value={name} autoFocus maxLength={40} aria-label="Machine name" onChange={(e) => setName(e.target.value)} onBlur={save}
              onKeyDown={(e) => { if (e.key === 'Escape') { setName(m.name); setEditing(false) } }} />
          </form>
        ) : (
          <button className="nx-fx-main" aria-label={`${m.name}, hold to rename`} {...press}>
            <span className={`nx-mark nx-fx-icon ${busy && !m.off ? 'nx-fx-busy' : ''}`}><Icon name={kindIcon(m)} /></span>
            <span className="nx-row-title">{m.name}</span>
            <MachineState m={m} />
          </button>
        )}
        <Switch on={!m.off} label={`${m.name} on`} onChange={turn} />
      </Band>
      <Collapse open={confirm}>
        <Band step={step} depth={2} className="nx-fx-confirm">
          <span className="nx-fx-ask">{busy === 1 ? '1 agent is working here: it stops.' : `${busy} agents are working here: they stop.`}</span>
          <button className="nx-fx-word strong" onClick={() => turn(false)}>Turn off</button>
          <button className="nx-fx-word" onClick={() => setConfirm(false)}>Keep</button>
        </Band>
      </Collapse>
    </>
  )
}

/** A word on a band only when there is something to say: switching, installing, or why an inactive one is inactive. */
function MachineState({ m }: { m: FactoryMachine }) {
  const sw = isSwitching(m)
  const word = sw === 'connecting' ? 'connecting…' : sw === 'disconnecting' ? 'switching off…' : m.off ? 'off' : m.away?.why === 'joining' ? 'installing…' : !m.online && !m.here ? 'offline' : ''
  return word ? <span className="nx-fx-val">{word}</span> : null
}

/** The quiet line under the active bands: « 2 inactive »; a tap unfolds them. */
function FoldLine({ step, n, word, open, onClick }: { step: number; n: number; word: string; open: boolean; onClick: () => void }) {
  return (
    <Band step={step} depth={2} className="nx-fx-fold">
      <button className="nx-fx-main" onClick={onClick} aria-expanded={open}>
        <span className="nx-mark"><Icon name="chevron" dir={open ? 'down' : 'right'} /></span>
        <span className="nx-row-title">{n} {word}</span>
      </button>
    </Band>
  )
}

/** « + »: a computer or a server, then the shortest way in for that one, right there. A computer: the one line to paste
 *  in its terminal (made on the tap), and it shows up by itself. A server: its address and the password its host
 *  sent; weevils goes in, and weevboss's screen shows it doing the rest. Nothing else to read. */
function AddMachine({ step, toBoss }: { step: number; toBoss: () => void }) {
  const [kind, setKind] = useState<'pc' | 'server' | null>(null)
  const [line, setLine] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [host, setHost] = useState('')
  const [password, setPassword] = useState('')
  // No line from here (an older weevilsd, or this machine is out of SSH's reach): weevboss's own setup takes it.
  const viaBoss = () => { toBoss(); askSetup('machine') }
  const pick = (k: 'pc' | 'server') => {
    navigator.vibrate?.(6)
    setKind((x) => (x === k ? null : k))
    if (k === 'pc' && !line) void call<{ line: string }>('POST', '/api/factory/join', {}).then((r) => setLine(r.line), viaBoss)
  }
  const copy = () => {
    if (!line) return
    void navigator.clipboard?.writeText(line).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2200) }, () => undefined)
  }
  const connect = () => {
    if (!host.trim()) return
    toBoss()
    void api.setupApply('machine', { provider: 'other', host: host.trim(), password }).catch(() => undefined)
  }
  const none = () => { toBoss(); void api.setupApply('machine', { provider: 'none' }).catch(() => undefined) }
  const choice = (k: 'pc' | 'server', label: string) => (
    <Band step={step} depth={3} className={kind && kind !== k ? 'nx-fx-dim' : ''}>
      <button className="nx-fx-main" onClick={() => pick(k)} aria-expanded={kind === k}>
        <span className="nx-mark"><Icon name={k === 'server' ? 'server' : 'machine'} /></span>
        <span className="nx-row-title">{label}</span>
      </button>
    </Band>
  )
  return (
    <>
      {choice('pc', 'A computer')}
      <Collapse open={kind === 'pc'}>
        <Band step={step} depth={3} className="nx-fx-steps">
          <p>On it, open a terminal and paste this line:</p>
          <button className="nx-fx-line" onClick={copy} aria-label="Copy the line" disabled={!line}>
            <code>{line ?? '…'}</code>
            <span className="nx-fx-copy">{copied ? 'copied' : 'copy'}</span>
          </button>
        </Band>
      </Collapse>
      {choice('server', 'A server')}
      <Collapse open={kind === 'server'}>
        <Band step={step} depth={3} className="nx-fx-steps">
          <form onSubmit={(e) => { e.preventDefault(); connect() }}>
            <input className="nx-fx-field" value={host} onChange={(e) => setHost(e.target.value)} placeholder="Its address" aria-label="The server’s address" autoCapitalize="off" autoCorrect="off" spellCheck={false} inputMode="url" />
            <input className="nx-fx-field" value={password} onChange={(e) => setPassword(e.target.value)} type="password" placeholder="Its password, from your host’s email" aria-label="The server’s password" autoComplete="off" />
            <p className="nx-fx-quiet">
              <button type="submit" className="nx-fx-word strong" disabled={!host.trim()}>Connect</button>
              <button type="button" className="nx-fx-word" onClick={none}>No server yet?</button>
            </p>
          </form>
        </Band>
      </Collapse>
    </>
  )
}

// ---------------------------------------------------------------- intelligence

/** One subscription or key: its logo, its name and plan, its switch. Claude or Codex off takes no new work (weevboss and
 *  new sessions go to the other one); the only AI switched on keeps its switch on, locked, and says why in two words. */
function IntelBand({ x, step, onOpen, onPatch }: { x: FactoryIntel; step: number; onOpen?: () => void; onPatch: (p: Partial<FactoryIntel>) => void }) {
  const turn = (on: boolean) => {
    onPatch({ off: !on })
    void call('POST', '/api/factory/intelligence', { id: x.id, off: !on }).then(load, load)
  }
  return (
    <Band step={step} depth={2} className={x.off ? 'nx-fx-dim' : ''}>
      <button className="nx-fx-main" onClick={onOpen} disabled={!onOpen} aria-label={x.plan ? `${x.name} ${x.plan}` : x.name}>
        <span className="nx-mark nx-fx-logo"><Logo brand={x.brand} /></span>
        <span className="nx-row-title">{x.name}{x.plan && <span className="nx-fx-plan"> {planName(x.plan)}</span>}</span>
        {x.toggle && x.only && <span className="nx-fx-val">Your only AI</span>}
      </button>
      {x.toggle && <Switch on={!x.off} label={x.only ? `${x.name} on, your only AI` : `${x.name} on`} locked={x.only} onChange={turn} />}
    </Band>
  )
}

/** A plan as its product names it (the app's infra.tsx planName, kept short here). */
function planName(plan: string) {
  if (/[A-Z\s]/.test(plan)) return plan
  return ({ prolite: 'Pro Lite', plus: 'Plus', pro: 'Pro', team: 'Team', max: 'Max', free: 'Free' } as Record<string, string>)[plan] ?? plan.replace(/^\w/, (c) => c.toUpperCase())
}

// ---------------------------------------------------------------- tempo

/** How long a tapped cell shows its line on the bar before the mode is set (a second tap sets it at once). */
const TEMPO_PREVIEW_MS = 1600
/** The money cap's step, dollars. */
const MONEY_STEP = 10

/** One meter as a bar: used in ink, what the mode may still spend up to its line in stripes, the line a tick. Never
 *  past 100 %. */
export function TempoBar({ used, line }: { used: number; line: number }) {
  const u = Math.max(0, Math.min(100, used))
  const l = Math.max(0, Math.min(100, line))
  return (
    <div className="nx-tp-bar" aria-hidden>
      <i className="nx-tp-used" style={{ width: `${u}%` }} />
      <i className="nx-tp-room" style={{ left: `${u}%`, width: `${Math.max(0, l - u)}%` }} />
      {l > 0 && <i className="nx-tp-tick" style={{ left: `${l}%` }} />}
    </div>
  )
}

/**
 * The global Tempo (docs/product/tempo.md), three words and two numbers: the mode's name and icon, 4 cells (Standby to
 * Max, lit up to the mode), one bar (the meter nearest its line: used, the room the mode may still spend, the line),
 * its two numbers, and a dot per seat of the machines online, filled when an agent works. A tap on a cell moves the
 * line on the bar first and sets the mode a moment later (a second tap sets it at once); a tap on the cell in use
 * pauses. Holding the bar shows one bar per meter and the month's money under its cap. Every mode but Pause keeps
 * taking requests; nothing is locked.
 */
export function TempoCells({ step, side }: { step: number; side?: ReactNode }) {
  const t = useT(TM)
  const [v, act] = useTempo()
  const [preview, setPreview] = useState<TempoMode | null>(null)
  const [all, setAll] = useState(false)
  const timer = useRef<number | null>(null)
  const hold = useRef<number | null>(null)
  const held = useRef(false)
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
    if (hold.current) clearTimeout(hold.current)
  }, [])
  if (!v) return null
  const cells = TEMPO_MODES.slice(1)
  const shown = preview ?? v.mode
  const lit = cells.indexOf(shown)
  const stop = () => void (timer.current && clearTimeout(timer.current))
  const commit = (m: TempoMode) => {
    stop()
    setPreview(null)
    void act.setMode(m).catch(() => undefined)
  }
  const tap = (m: TempoMode) => {
    navigator.vibrate?.(6)
    stop()
    if (preview === m) return commit(m)
    if (preview && m === v.mode) return setPreview(null)
    const next = modeAfterTap(v.mode, m)
    if (next === 'pause') return commit(next)
    setPreview(next)
    timer.current = window.setTimeout(() => commit(next), TEMPO_PREVIEW_MS)
  }
  const line = v.modes[shown]?.line ?? 0
  const m = mainMeter(v)
  const release = () => void (hold.current && clearTimeout(hold.current))
  const press = {
    onPointerDown: () => {
      held.current = false
      release()
      hold.current = window.setTimeout(() => {
        held.current = true
        navigator.vibrate?.(10)
        setAll((x) => !x)
      }, 450)
    },
    onPointerUp: release,
    onPointerLeave: release,
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    onClick: () => {
      if (held.current) return void (held.current = false)
      if (all) setAll(false)
    },
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      setAll((x) => !x)
    },
  }
  const cellRow = (
    <div className="nx-fx-cells" role="radiogroup" aria-label={t.globalAria(t.name(v.mode))}>
      {cells.map((c, i) => (
        <button key={c} type="button" role="radio" aria-checked={c === v.mode} aria-label={t.name(c)}
          className={['nx-fx-cell', i <= lit && 'on', c === preview && 'preview'].filter(Boolean).join(' ')} style={{ '--i': i } as CSSProperties}
          onClick={(e) => { e.stopPropagation(); tap(c) }} />
      ))}
    </div>
  )
  const nums = (x: MeterView, l: number, label: string) => (
    <div className="nx-tp-nums">
      <span>{x.pct}%{x.read === 'estimated' && <em className="nx-tp-est"> {t.estimated}</em>}</span>
      <span className="nx-tp-label">{label}</span>
      <span className="nx-tp-line">{l}%</span>
    </div>
  )
  const cap = v.money.capUsd
  const body = (
    <div className="nx-tp-body">
      {m && (
        <div className="nx-tp-gauge" role="button" tabIndex={0} aria-expanded={all} aria-label={t.barAria(m.pct, line, t.meter(m.window, m.provider))} {...press}>
          <TempoBar used={m.pct} line={line} />
          {nums(m, line, t.meter(m.window, m.provider))}
        </div>
      )}
      {v.seats.total > 0 && (
        <div className="nx-tp-seats" role="img" aria-label={t.seatsAria(Math.min(v.seats.working, v.seats.total), v.seats.total)}>
          {Array.from({ length: v.seats.total }, (_, i) => <i key={i} className={i < v.seats.working ? 'on' : undefined} />)}
        </div>
      )}
      {all && (
        <div className="nx-tp-all">
          {metersInOrder(v).slice(m ? 1 : 0).map((x) => (
            <div key={`${x.provider}:${x.account}:${x.window}`} className="nx-tp-meter">
              <TempoBar used={x.pct} line={line} />
              {nums(x, line, t.meterLong(x.window, x.provider, x.account))}
            </div>
          ))}
          <div className="nx-tp-money">
            <span className="nx-tp-label">{t.money}</span>
            <span className="nx-tp-val">{t.moneyOf(usd(v.money.spentUsd), usd(cap))}</span>
            <button type="button" className="ch" aria-label={t.moneyLess} disabled={cap <= 0} onClick={() => void act.setMoneyCap(Math.max(0, cap - MONEY_STEP)).catch(() => undefined)}><Icon name="minus" /></button>
            <button type="button" className="ch" aria-label={t.moneyMore} disabled={cap >= MAX_MONEY_CAP_USD} onClick={() => void act.setMoneyCap(Math.min(MAX_MONEY_CAP_USD, cap + MONEY_STEP)).catch(() => undefined)}><Icon name="plus" /></button>
          </div>
        </div>
      )}
    </div>
  )
  const name = (
    <span className="nx-row-title nx-fx-level nx-tp-mode">{t.name(shown)}</span>
  )
  // Pinned (side): a band of its own in the side bar, its sign and its pin in the logo's column, its cells on its line.
  if (side) return (
    <div className="nx-project-line nx-fx-tempo-side">
      <div className="nx-row nx-project-head nx-repo-row nx-fx-tempo">
        <span className="nx-repo-mark"><Icon name={TEMPO_ICONS[shown]} />{side}</span>
        {name}
        {cellRow}
        {body}
      </div>
    </div>
  )
  return (
    <Band step={step} depth={1} className="nx-fx-tempo">
      <span className="nx-fx-tempo-name">
        <span className="nx-mark nx-fx-logo"><Icon name={TEMPO_ICONS[shown]} /></span>
        {name}
      </span>
      {cellRow}
      <div className="chars">
        <Pin on={false} name={CATEGORY.tempo.side} className="ch nx-fx-pin" onToggle={() => showDrawer('tempo', true)} />
      </div>
      {body}
    </Band>
  )
}

// ---------------------------------------------------------------- sessions

const SESSIONS_PAGE = 40
const STATE_ICON: Partial<Record<Session['status'], IconName>> = { needs_user: 'waits', interrupted: 'pause', done: 'check' }

/** Every session, the most recent first, each with its place in its run: how many bands of the same repo come
 *  right before it (0 for the first of a run), the tone step of its band. */
export function sessionRuns(list: Session[]): { s: Session; run: number }[] {
  const sorted = [...list].sort((a, b) => b.lastActivityAt - a.lastActivityAt)
  let run = 0
  return sorted.map((s, i) => {
    run = i > 0 && sorted[i - 1].projectId === s.projectId ? run + 1 : 0
    return { s, run }
  })
}

/** A band's tone step in its run: up three steps, then back down, and again, so every band of a long run still
 *  differs from the one above it. */
export const runTone = (run: number) => { const t = run % 6; return t <= 3 ? t : 6 - t }

// ---------------------------------------------------------------- the band

export function FactorySection({ snap, colors, page, toBoss, openSession, autos = [], newAuto, only }: {
  snap: Snapshot
  /** One category pinned in the side bar (machines, intelligence, projects, sessions, tempo): drawn alone, as a band of
   *  its own colour with its pin; absent, Your factory with every category not pinned. */
  only?: Drawer
  colors: Record<string, string>
  page: (p: NxPage) => void
  /** The automations, as the side bar's autonomous band lists them (main.tsx): this category's rows when it is out. */
  autos?: Optimizer[]
  /** « + » of autonomous: a new automation, opened at once on its talk. */
  newAuto?: () => void
  /** Opens a session's conversation (its band in Sessions). */
  openSession: (id: string) => void
  /** Closes the side bar onto weevboss's screen (for a « + » that weevboss takes over). */
  toBoss: () => void
}) {
  const [open, fold] = useFold('__factory')
  const [mOpen, mFold] = useFold('__factory_machines')
  const [iOpen, iFold] = useFold('__factory_intel')
  const [pOpen, pFold] = useFold('__factory_projects')
  const [offMOpen, offMFold] = useFold('__factory_machines_off')
  const [offIOpen, offIFold] = useFold('__factory_intel_off')
  const [sOpen, sFold] = useFold('__factory_sessions')
  const [aOpen, aFold] = useFold('__factory_autonomous')
  const [gOpen, gFold] = useFold('__factory_pages')
  const [sessionsShown, setSessionsShown] = useState(SESSIONS_PAGE)
  const [adding, setAdding] = useState(false)
  const [addingMachine, setAddingMachine] = useState(false)
  const [more, setMore] = useState(false)
  // Read while Your factory is open, or always for Machines and Intelligence pinned in the side bar.
  const [v, patch] = useFactory(only ? only === 'machines' || only === 'intelligence' : open)
  const [mothers, setMothers] = useState<Mother[] | null>(null)
  const here = snap.machines[0]?.id
  // The person's GitHub repos, the most recently pushed first: their real projects, listed even before a session ran
  // in them (never weevils' own storage).
  const [github, setGithub] = useState<{ name: string; pushedAt: number; description?: string }[] | null>(null)
  useEffect(() => {
    if (!pOpen) return
    void call<{ repos: { name: string; pushedAt: number; description?: string }[] }>('GET', '/api/github/repos').then((r) => setGithub(r.repos), () => setGithub([]))
  }, [pOpen])
  useEffect(() => {
    if (!more || !here) return
    void call<{ repos: string[]; mothers?: Mother[] }>('GET', `/api/repos?machine=${encodeURIComponent(here)}`).then((r) => setMothers(r.mothers ?? mothersOf(r.repos)), () => setMothers([]))
  }, [more, here])

  const busyOn = (id: string) => workingOn(snap, id)
  // Online and why not come from the live snapshot (pushed as they change): a machine switched on shows « connected »
  // within seconds, not at the factory's next read.
  const machines = (v?.machines ?? snap.machines.map((m): FactoryMachine => ({ id: m.id, name: m.name, kind: null, online: m.online !== false, off: !!m.off, here: m.id === here, load: null, level: 'ok' })))
    .map((m) => liveMachine(m, snap.machines))
  // Machines plugged in since the factory was read: listed at once.
  for (const m of snap.machines) if (!machines.some((x) => x.id === m.id)) machines.push(liveMachine({ id: m.id, name: m.name, kind: null, online: false, off: !!m.off, here: false, load: null, level: 'ok' }, snap.machines))
  const intel = v?.intelligence ?? []
  // Only what works now is listed; the rest folds behind one quiet line (2026-12-01).
  const activeM = machines.filter(activeMachine)
  const inactiveM = machines.filter((m) => !activeMachine(m))
  const activeI = intel.filter((x) => !x.off)
  const inactiveI = intel.filter((x) => x.off)
  const has = new Set(intel.map((x) => x.id))
  const addable = [
    ...(snap.relay?.accounts ? [{ id: 'account', name: 'Another Claude account', brand: 'claude' as Brand }] : []),
    ...(!has.has('codex') ? [{ id: 'codex', name: 'Codex', brand: 'openai' as Brand }] : []),
    ...KEYS.filter((k) => !has.has(`key:${k.name}`)).map((k) => ({ id: `key:${k.name}`, name: k.label, brand: k.brand })),
  ]
  const add = (id: string) => {
    toBoss()
    if (id.startsWith('key:')) { focusBoss({ flash: false }); void openKey(id.slice(4)) }
    else askSetup(id === 'account' ? 'account' : 'codex')
  }
  useFlips(snap)
  const rows = factoryProjects(snap)
  // Already there: every row, and every project weevils knows (its own block at the top included).
  const known = new Set([...rows, ...snap.projects].flatMap((r) => [r.id, ...r.repos]))
  // One row per product, the most recently active first: what weevils knows and the person's GitHub repos, each
  // product's other repos folded inside it. Those it knows always listed, the rest behind « + » with this machine's folders.
  const groups = productGroups(snap, rows, github ?? [])
  for (const g of groups) for (const r of g.repos) known.add(r)
  const [listed, overflow] = splitProducts(snap, groups)
  const others: ProductRow[] = [...overflow, ...(mothers ?? []).filter((m) => !known.has(m.id) && !m.repos.some((r) => known.has(r)) && !storageRepo({ name: m.id })).map((m) => ({ id: m.id, name: m.name, repos: m.repos, project: null, parts: m.repos.filter((r) => r !== m.id), at: 0, self: false }))]
  const sessions = sOpen ? sessionRuns(snap.sessions) : []

  // The staircase: every band one small step from the one above it, counting only what is unfolded (as Autonomous).
  let s = 0
  const step = (shown = true) => (shown ? (s += 0.5) : s)
  // What each category holds, the same in Your factory and pinned in the side bar (only then one level up).
  const folds: Record<Drawer, [boolean, () => void]> = {
    machines: [mOpen, mFold], intelligence: [iOpen, iFold], projects: [pOpen, pFold], sessions: [sOpen, sFold],
    autonomous: [aOpen, aFold], pages: [gOpen, gFold], tempo: [true, () => undefined],
  }
  const body: Partial<Record<Drawer, () => ReactNode>> = {
    machines: () => <>
      {activeM.map((m) => machineBand(m, step(mOpen)))}
      {inactiveM.length > 0 && <FoldLine step={step(mOpen)} n={inactiveM.length} word="inactive" open={offMOpen} onClick={offMFold} />}
      <Collapse open={offMOpen}>
        {inactiveM.map((m) => machineBand(m, step(mOpen && offMOpen)))}
      </Collapse>
      <PlusBand step={step(mOpen)} label="Add a machine" open={addingMachine} onClick={() => setAddingMachine((a) => !a)} />
      <Collapse open={addingMachine}>
        <AddMachine step={step(mOpen && addingMachine)} toBoss={toBoss} />
      </Collapse>
    </>,
    intelligence: () => <>
      {activeI.map((x) => intelBand(x, step(iOpen)))}
      {inactiveI.length > 0 && <FoldLine step={step(iOpen)} n={inactiveI.length} word="off" open={offIOpen} onClick={offIFold} />}
      <Collapse open={offIOpen}>
        {inactiveI.map((x) => intelBand(x, step(iOpen && offIOpen)))}
      </Collapse>
      {addable.length > 0 && <PlusBand step={step(iOpen)} label="Add intelligence" open={adding} onClick={() => setAdding((a) => !a)} />}
      <Collapse open={adding}>
        {addable.map((a) => (
          <Band key={a.id} step={step(iOpen && adding)} depth={3}>
            <button className="nx-fx-main" onClick={() => add(a.id)}>
              <span className="nx-mark nx-fx-logo"><Logo brand={a.brand} /></span>
              <span className="nx-row-title">{a.name}</span>
            </button>
          </Band>
        ))}
      </Collapse>
    </>,
    projects: () => <>
      {listed.map((r) => projectBand(r, step(pOpen), 2))}
      <PlusBand step={step(pOpen)} label="Add a project" open={more} onClick={() => setMore((m) => !m)} />
      <Collapse open={more}>
        {others.map((r) => projectBand(r, step(pOpen && more), 3))}
      </Collapse>
    </>,
    sessions: () => <>
      {/* Every session, the most recent first, each in its repo's colour; a run of the same repo steps its tone,
          band after band (the Autonomous staircase), never a line between them. */}
      {sessions.slice(0, sessionsShown).map(({ s: x, run }) => (
        <Band key={x.id} step={0} depth={2} className="nx-fx-session" style={{ '--c': sessionColor(x.projectId, snap.projects, colors), '--run': runTone(run) } as CSSProperties}>
          <button className="nx-fx-main" onClick={() => openSession(x.id)}>
            <span className="nx-mark">{x.status === 'working' ? <span className="spin fluo"><Icon name="star" /></span> : <Icon name={STATE_ICON[x.status] ?? 'idle'} />}</span>
            {/* Its state is its mark alone: no word repeating it at the end of the row. */}
            <span className="nx-row-title">{x.title || 'Untitled'}</span>
          </button>
        </Band>
      ))}
      {sessions.length > sessionsShown && (
        <Band step={step(sOpen)} depth={2}>
          <button className="nx-fx-main" onClick={() => setSessionsShown((n) => n + SESSIONS_PAGE)}>
            <span className="nx-mark" />
            <span className="nx-row-title nx-fx-plan">{sessions.length - sessionsShown} more</span>
          </button>
        </Band>
      )}
    </>,
    autonomous: () => <>
      {autos.map((o) => (
        <Band key={o.id} step={step(aOpen)} depth={2} className="nx-fx-project">
          <button className="nx-fx-main" onClick={() => page({ kind: 'auto', id: o.id })}>
            <span className="nx-mark">{o.state === 'running' ? <AutoMark /> : <Icon name="cycle" />}</span>
            <span className="nx-row-title">{o.title}</span>
          </button>
        </Band>
      ))}
      {newAuto && <PlusBand step={step(aOpen)} label="New automation" onClick={newAuto} />}
    </>,
    pages: () => <>
      {(snap.pageBand ?? []).map((p) => (
        <Band key={p.slug} step={step(gOpen)} depth={2} className="nx-fx-project">
          <button className="nx-fx-main" onClick={() => page(pageOf(p))}>
            <span className="nx-mark"><Icon name="page" /></span>
            <span className="nx-row-title">{p.title}</span>
          </button>
        </Band>
      ))}
      <PlusBand step={step(gOpen)} label="New page" onClick={() => page({ kind: 'pages-new' })} />
    </>,
  }

  // Pinned: one category alone, a big band of its own colour in the side bar, its pin between its sign and its name
  // (pin.tsx PinMark: a tap takes it back into Your factory), what it holds folded under its name as in Your factory.
  if (only) {
    const c = CATEGORY[only]
    const unpin = <PinMark name={c.side} onUnpin={() => showDrawer(only, false)} />
    if (only === 'tempo') {
      return (
        <section className="nx-project nx-factory nx-fx-side band" style={{ '--c': c.color } as CSSProperties}>
          <TempoCells step={0} side={unpin} />
        </section>
      )
    }
    const [isOpen, onFold] = folds[only]
    return (
      <section className="nx-project nx-factory nx-fx-side band" style={{ '--c': c.color } as CSSProperties}>
        <div className="nx-project-line">
          <button className="nx-row nx-project-head nx-repo-row" onClick={onFold} aria-expanded={isOpen}>
            <span className="nx-repo-mark">{c.mark ? <Mark name={c.mark} size={20} /> : <Icon name={c.icon ?? 'page'} />}{unpin}</span>
            <span className="nx-row-title nx-project-name">{c.side}</span>
          </button>
        </div>
        <Collapse open={isOpen}>{body[only]?.()}</Collapse>
      </section>
    )
  }

  // Every category not pinned: one of Your factory, the same band, fold and pin for all (2026-12-02, then every
  // category on 2026-12-07: « je veux le mettre sur toutes les catégories factory »).
  const waiting = CATEGORY_ORDER.filter((id) => !drawerOn(snap, id))
  return (
    <section className="nx-project nx-factory band" style={{ '--c': 'var(--calm)' } as CSSProperties}>
      <div className="nx-project-line">
        <button className="nx-row nx-project-head nx-repo-row" onClick={fold} aria-expanded={open}>
          {/* Its icon in the weevils logo's column, its name under the « w », like every band of the side bar. */}
          <span className="nx-repo-mark" aria-hidden><Icon name="factory" /></span>
          <span className="nx-row-title nx-project-name">your factory</span>
        </button>
      </div>
      <Collapse open={open}>
        {waiting.map((id) => {
          if (id === 'tempo') return <TempoCells key={id} step={step()} />
          const [isOpen, onFold] = folds[id]
          return (
            <Fragment key={id}>
              <LevelHead step={step()} id={id} open={isOpen} onFold={onFold} />
              <Collapse open={isOpen}>{body[id]?.()}</Collapse>
            </Fragment>
          )
        })}
      </Collapse>
    </section>
  )

  function machineBand(m: FactoryMachine, at: number) {
    return (
      <MachineBand key={m.id} m={m} step={at} busy={busyOn(m.id)}
        onOpen={() => page({ kind: 'machine', projectId: '', machine: m.id })}
        onPatch={(p) => patch((x) => ({ ...x, machines: x.machines.map((y) => (y.id === m.id ? { ...y, ...p } : y)) }))} />
    )
  }

  function intelBand(x: FactoryIntel, at: number) {
    return (
      <IntelBand key={x.id} x={x} step={at} onOpen={x.kind === 'subscription' ? () => page({ kind: 'usage' }) : undefined}
        onPatch={(p) => patch((y) => ({ ...y, intelligence: y.intelligence.map((z) => (z.id === x.id ? { ...z, ...p } : z)) }))} />
    )
  }

  /** A product's row, compact: a small square of its colour, its name, its other repos after it in a quieter line, its
   *  pin for the side bar (weevils itself is always there: none), then « / » and « > ». The pin replaced a switch on
   *  2026-12-07 (« tu n'allumes pas ou n'éteins pas un repo »): it did the same thing, a repo in the side bar or out. */
  function projectBand(r: ProductRow, at: number, depth: number) {
    const on = r.self || (flipped.get(r.id) ?? (r.project ? inSideBar(snap, r.project) : r.repos.some((x) => snap.pinnedRepos.includes(x)) && !snap.hiddenProjects?.includes(r.id)))
    const openPage = () => page({ kind: 'project', projectId: r.id })
    return (
      <Band key={r.id} step={at} depth={depth} className={`nx-fx-project ${on ? '' : 'nx-fx-dim'}`} style={{ '--pc': `var(--${colors[r.id] ?? slotOf(r.id)})` } as CSSProperties}>
        <button className="nx-fx-main" onClick={openPage}>
          <span className="nx-mark"><i className="nx-fx-swatch" /></span>
          <span className="nx-fx-product">
            <span className="nx-row-title">{r.name}</span>
            {r.parts.length > 0 && <span className="nx-fx-parts">{r.parts.join(' · ')}</span>}
          </span>
        </button>
        {r.self ? <span className="nx-fx-room-pin" aria-hidden /> : <Pin on={on} name={r.name} className="ch nx-fx-row-pin" onToggle={(v2) => showProject(r, v2)} />}
        <div className="chars">
          <button className="ch" aria-label={`Files of ${r.name}`} onClick={() => page({ kind: 'files', projectId: r.id, ...(r.project ? {} : { repo: r.repos[0] ?? r.id }) })}>
            <Icon name="slash" />
          </button>
          <button className="ch" aria-label={`Open ${r.name}`} onClick={openPage}>
            <G c=">" />
          </button>
        </div>
      </Band>
    )
  }
}

// ---------------------------------------------------------------- a machine's page

const GB = 1024 ** 3
const size = (b: number) => (b >= 1024 * GB ? `${(b / 1024 / GB).toFixed(1)} TB` : `${Math.round(b / GB)} GB`)
const pct = (used: number, total: number) => (total > 0 ? Math.round((used / total) * 100) : undefined)
/** « 25 days », « 7 hours », « 12 min ». */
function awake(ms: number): [string, string] {
  const h = ms / 3_600_000
  if (h >= 48) return [String(Math.floor(h / 24)), 'days']
  if (h >= 1) return [String(Math.floor(h)), Math.floor(h) === 1 ? 'hour' : 'hours']
  return [String(Math.max(1, Math.floor(ms / 60_000))), 'min']
}
/** « AMD EPYC 9354P », not « AMD EPYC 9354P 32-Core Processor ». */
const cpuName = (x?: string) => x?.replace(/\(R\)|\(TM\)|\bCPU\b|@.*$|\d+-Core Processor|Processor/gi, '').replace(/\s+/g, ' ').trim()

/** Its live detail (GET /api/infra), read again every 15 s while its screen shows; null until then or when it does
 *  not answer. */
function useInfra(id: string, live: boolean): InfraDetail | null {
  const [d, setD] = useState<InfraDetail | null>(null)
  useEffect(() => {
    if (!live) return setD(null)
    let off = false
    const read = () => void api.infra(id).then((x) => !off && setD(x), () => undefined)
    read()
    const t = setInterval(read, 15_000)
    return () => { off = true; clearInterval(t) }
  }, [id, live])
  return d
}

/** A machine's screen: one sentence on how it is doing now (machine-line.ts), then what it is, set in type alone: its
 *  live figures large, its facts small, no box, no card. Offline: why and since when, and the line that brings it back. */
function MachineOverview({ m, working }: { m: FactoryMachine; working: number }) {
  const { snap } = useApp()
  const d = useInfra(m.id, (m.online || m.here) && !m.off)
  const memPct = m.mem ?? (d ? pct(d.memUsed, d.memTotal) : undefined)
  const diskPct = m.disk ?? (d ? pct(d.diskUsed, d.diskTotal) : undefined)
  const line = machineLine({ online: m.online, off: m.off, here: m.here, kind: m.kind, away: m.away, claude: m.claude, working, cpu: m.cpu ?? d?.cpu, mem: memPct, disk: diskPct, diskFree: d ? d.diskTotal - d.diskUsed : undefined })
  // One measured insight under it, only while nothing more pressing is said (the machine's own advice, from its figures).
  const insight = (line.tone === 'calm' || line.tone === 'busy') && d?.advice?.[0]
  const f = d?.facts
  const figs: [string, string, string][] = []
  if (m.online || m.here) {
    if (m.cpu ?? d?.cpu) figs.push([String(m.cpu ?? d!.cpu), '%', d?.cores ? `processor · ${d.cores} cores` : 'processor'])
    if (memPct != null) figs.push([String(memPct), '%', d ? `memory of ${size(d.memTotal)}` : 'memory'])
    if (diskPct != null) figs.push([String(diskPct), '%', d ? `disk · ${size(d.diskTotal - d.diskUsed)} free` : 'disk'])
    figs.push([String(working), '', working === 1 ? 'session at work' : 'sessions at work'])
    if (d?.uptime) { const [n, u] = awake(d.uptime); figs.push([n, ` ${u}`, 'awake']) }
  }
  const kind = m.kind === 'server' ? (m.provider || f?.provider ? `Server at ${(m.provider || f!.provider!).replace(/\s+(Operations|Online|GmbH|UAB|SAS|Inc\.?|LLC|Ltd\.?)\b.*$/i, '')}` : 'Server') : f?.laptop ? 'Laptop' : /mac/i.test(f?.os ?? '') ? 'Mac' : 'Computer'
  const facts: [string, ReactNode][] = [
    ['kind', kind],
    ...(f?.os ? [['system', f.os] as [string, ReactNode]] : []),
    ...(cpuName(f?.cpuModel) ? [['processor', cpuName(f?.cpuModel)] as [string, ReactNode]] : []),
    ...(f?.city || f?.country ? [['place', [f.city, f.country].filter(Boolean).join(', ')] as [string, ReactNode]] : []),
    ['reached', m.here ? `${location.host} · weevboss lives here` : `through ${snap.machines[0]?.name ?? 'the main machine'}`],
    ...(f?.hostname && f.hostname !== m.name ? [['host name', f.hostname] as [string, ReactNode]] : []),
  ]
  return (
    <div className={`nx-mo nx-mo-${line.tone}`}>
      <p className="nx-mo-line"><span className="nx-mo-hot">{line.hot}</span>{line.rest && <> {line.rest}</>}</p>
      {insight && <p className="nx-mo-insight">{insight}</p>}
      {!m.online && !m.here && !m.off && (
        <div className="nx-mo-away">
          <AwayLine name={m.name} away={m.away} off={m.off} connecting={isSwitching(m) === 'connecting'}
            line={() => call<{ line: string }>('POST', '/api/factory/rejoin', { machine: m.id }).then((r) => r.line)} />
        </div>
      )}
      {m.online && !m.here && m.claude && !m.claude.logged && (
        <p className="nx-mo-insight"><AppLink href={`/#do=claude.${m.id}`} label={m.claude.installed ? 'Sign Claude in here' : 'Install Claude Code and sign it in'} /></p>
      )}
      {figs.length > 0 && (
        <div className="nx-mo-figs">
          {figs.map(([n, unit, label]) => (
            <div key={label} className="nx-mo-fig">
              <span className="nx-mo-n">{n}<small>{unit}</small></span>
              <span className="nx-mo-label">{label}</span>
            </div>
          ))}
        </div>
      )}
      <dl className="nx-mo-facts">
        {facts.map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
      {m.panel && (
        <a className="living lk-web nx-mo-panel" href={m.panel} target="_blank" rel="noreferrer">
          {m.provider ?? 'Host'} dashboard <Icon name="external" />
        </a>
      )}
    </div>
  )
}

/** A machine (Your factory, a machine's band): its screen first; « Conversation » in the head flips to its own
 *  conversation (before the first message, the field to write it in; then the app's own session page), and the
 *  machine's glyph there flips back (2026-12-01: never an empty conversation first). */
export function NextMachinePage({ id }: { id: string }) {
  const { snap } = useApp()
  const [v] = useFactory(true)
  const found = v?.machines.find((x) => x.id === id)
  const fromSnap = snap.machines.find((x) => x.id === id)
  const m = found ? liveMachine(found, snap.machines) : fromSnap ? liveMachine({ id, name: fromSnap.name, kind: null, online: fromSnap.online !== false, off: !!fromSnap.off, here: id === snap.machines[0]?.id, load: null, level: 'ok' }, snap.machines) : undefined
  const name = m?.name ?? id
  const [view, setView] = useState<'overview' | 'talk'>('overview')
  const [started, setStarted] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const talk = started ?? m?.talk ?? null
  const session = talk && snap.sessions.some((s) => s.id === talk) ? talk : null
  const box = useRef<HTMLDivElement>(null)
  const [head, setHead] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const b = box.current
    setHead(b?.querySelector<HTMLElement>('.session-header-row')?.parentElement ?? b?.querySelector<HTMLElement>('.page-head') ?? null)
  }, [view, session])
  const flip = () => { swapPage(); setView((x) => (x === 'overview' ? 'talk' : 'overview')) }
  const send = async (text: string) => {
    setErr(null)
    try {
      const r = await call<{ id: string }>('POST', '/api/factory/talk', { machine: id, text })
      seedPending(r.id, text)
      setStarted(r.id)
    } catch (e) {
      setErr((e as Error).message)
      throw e
    }
  }
  const body = view === 'overview' ? (
    <Shell slot="calm" kicker="your factory" title={name}>
      {m && <MachineOverview m={m} working={workingOn(snap, id)} />}
    </Shell>
  ) : session ? (
    <PageView page={{ kind: 'session', id: session }} />
  ) : (
    <Shell slot="calm" kicker="your factory" title={name}
      foot={talk || (m?.online === false && !m.here) ? undefined : <Composer placeholder={`Talk to ${name}…`} label={`Message to ${name}`} onSend={send} sayErrors />}>
      {err && <p className="in meta" role="alert">{err}</p>}
      {talk && <WeevilLoading kind="messages" />}
    </Shell>
  )
  return (
    <div ref={box} className={`nx-machine nx-mx-${view}`}>
      {body}
      <Flip host={head} onClick={flip} label={view === 'overview' ? `Conversation with ${name}` : `${name} at a glance`}>
        {view === 'overview' ? <><Icon name="bubble" /><span>Conversation</span></> : <Icon name={m ? kindIcon(m) : 'machine'} />}
      </Flip>
    </div>
  )
}
