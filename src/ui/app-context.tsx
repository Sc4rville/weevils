import { createContext, useContext, useSyncExternalStore } from 'react'
import type { Snapshot } from '../../shared/api.ts'
import { isOwnTheme } from '../../shared/own-layer.ts'
import { ownThemeColor } from '../custom-layer.ts'

export type BuiltinTheme = 'system' | 'swiss' | 'paper' | 'console' | 'aurora' | 'frost' | 'mist' | 'glade' | 'floe' | 'orbit' | 'arcade' | 'ribbon' | 'toy' | 'y2003' | 'light' | 'dark' | 'zen' | 'graphite' | 'desert' | 'synthwave' | 'botanical' | 'vaporwave' | 'deco' | 'chalkboard' | 'chalkdust' | 'blueprint' | 'film' | 'kiln' | 'velvet' | 'seaglass' | 'atlas' | 'crt' | 'woodblock' | 'departures' | 'newsprint'
/** A theme: one of weevils' own, or one of the person's own layer (`my-<name>`, src/custom-layer.ts). */
export type Theme = BuiltinTheme | `my-${string}`

/** Ordre du sélecteur (un tap = le suivant). `system` first: weevils' own look, the one a new install wears, light or
 *  dark with the device (docs/themes.md « System »). */
export const THEMES: BuiltinTheme[] = ['system', 'swiss', 'paper', 'console', 'aurora', 'frost', 'mist', 'glade', 'floe', 'orbit', 'arcade', 'ribbon', 'toy', 'y2003', 'light', 'dark', 'zen', 'graphite', 'desert', 'synthwave', 'botanical', 'vaporwave', 'deco', 'chalkboard', 'chalkdust', 'blueprint', 'film', 'kiln', 'velvet', 'seaglass', 'atlas', 'crt', 'woodblock', 'departures', 'newsprint']
/** One of weevils' own themes (the person's own: isOwnTheme, shared/own-layer.ts). */
export const isTheme = (v: unknown): v is BuiltinTheme => THEMES.includes(v as BuiltinTheme)

/** Themes taken out of the selector (2026-12-02: their identity was a pattern laid over the whole window, text
 *  included), and the theme that stands for each: a person who wore one, or a link that names one, gets this one
 *  instead of a page that thinks it is out of date. docs/themes.md « Retired ». */
export const RETIRED_THEMES: Readonly<Record<string, BuiltinTheme>> = { coastal: 'zen', carbon: 'newsprint', terrazzo: 'desert' }

/** A theme id as this app wears it: a known one as it is, a retired one as the theme standing for it, one of the
 *  person's own as it is (its styles come from their layer, not from this build: every build knows it), else null. */
export const themeOf = (v: unknown): Theme | null =>
  isTheme(v) || isOwnTheme(v) ? v : typeof v === 'string' && Object.hasOwn(RETIRED_THEMES, v) ? RETIRED_THEMES[v] : null

/** Barre d'état iOS (theme-color) quand aucune page n'est ouverte : la couleur de la bande du haut. */
export const THEME_COLOR: Record<BuiltinTheme, string> = { system: '#F8F8FC', swiss: '#FFFFFF', paper: '#F9F6F1', console: '#0A0A0A', aurora: '#14112E', frost: '#F0EEEA', mist: '#F5F5FB', glade: '#EEF7EC', floe: '#E5F1FB', orbit: '#0E162A', arcade: '#FFF9EE', ribbon: '#F8EADD', toy: '#F1EFFE', y2003: '#3F1896', light: '#B39BFF', dark: '#5522B5', zen: '#CFC2D5', graphite: '#C4C4C4', desert: '#D9A07E', synthwave: '#1E0B3A', botanical: '#A6D2A7', vaporwave: '#0D3343', deco: '#1C1507', chalkboard: '#182B23', chalkdust: '#182B23', blueprint: '#082F5F', film: '#291F17', kiln: '#69290C', velvet: '#390F2A', seaglass: '#ACDCD7', atlas: '#EFDCB5', crt: '#1D1105', woodblock: '#0C264A', departures: '#161616', newsprint: '#D9D4C6' }
/** The status bar's colour for a theme: a theme of the person's own gives its --agent (src/custom-layer.ts), else light's. */
export const themeColor = (t: Theme, dark = deviceDark()): string =>
  dark && isTheme(t) && DARK_HALF[t] ? DARK_HALF[t].color : isTheme(t) ? THEME_COLOR[t] : ownThemeColor(t) ?? THEME_COLOR.light

/** The theme a new device wears until the person picks one: weevils' own, following the device. */
export const DEFAULT_THEME: BuiltinTheme = 'system'
/** `system` is one pick with two halves: the page wears `system` on a light device and this id on a dark one, each a
 *  whole theme in the styles (its own block, its own place in every light or dark rule). Never a pick, never stored. */
export const SYSTEM_DARK = 'system-dark'
/** The picks with two halves, and the dark one of each: its id on the page and its status bar (the hex of its
 *  --agent). `frost` (aurora's glass on a neutral sky, src/ui/worlds.css) turns with the device like System. */
const DARK_HALF: Partial<Record<BuiltinTheme, { id: string; color: string }>> = {
  system: { id: SYSTEM_DARK, color: '#111116' },
  frost: { id: 'frost-dark', color: '#151619' },
  mist: { id: 'mist-dark', color: '#282738' },
  glade: { id: 'glade-dark', color: '#14251E' },
  floe: { id: 'floe-dark', color: '#142438' },

}
const DARK_DEVICE = '(prefers-color-scheme: dark)'
/** Whether the device asks for dark (false where it cannot say: a test, an old browser). */
export const deviceDark = (): boolean => {
  try { return typeof matchMedia === 'function' && matchMedia(DARK_DEVICE).matches } catch { return false }
}
/** What `data-theme` carries for a pick: the pick itself, or its dark half on a dark device when it has two. */
export const wornTheme = (t: Theme, dark = deviceDark()): string => (dark && isTheme(t) ? DARK_HALF[t]?.id ?? t : t)
const subscribeDevice = (f: () => void) => {
  let mq: MediaQueryList | null = null
  try { mq = typeof matchMedia === 'function' ? matchMedia(DARK_DEVICE) : null } catch { /* cannot say */ }
  mq?.addEventListener?.('change', f)
  return () => mq?.removeEventListener?.('change', f)
}
/** The device's light or dark, live: `system` and `frost` turn with it, at sunset or when the person flips their phone's setting. */
export const useDeviceDark = (): boolean => useSyncExternalStore(subscribeDevice, deviceDark, () => false)

export type Page =
  | { kind: 'think' }
  | { kind: 'lost-features' }
  | { kind: 'models'; id: string }
  | { kind: 'session'; id: string }
  | { kind: 'archived' }
  | { kind: 'files'; projectId: string; repo?: string; dir?: string }
  | { kind: 'file'; projectId: string; repo: string; path: string; line?: number }
  /** The person's own setup, opened from their column « / » (server/own-files.ts): a plain page of what is theirs;
   *  `tech` (or a `dir`): the explorer of the technical files under it, behind its last quiet line. */
  | { kind: 'own-files'; dir?: string; tech?: true }
  | { kind: 'own-file'; path: string }
  | { kind: 'machine'; projectId: string; machine?: string }
  /** A project's own page: what runs now, its to-do, its sessions (src/ui/project-screen.tsx). */
  | { kind: 'project'; projectId: string }
  | { kind: 'new'; projectId: string }
  | { kind: 'conversations'; projectId?: string }
  | { kind: 'conversation'; id: string }
  | { kind: 'import' }
  | { kind: 'repos' }
  | { kind: 'softwares' }
  | { kind: 'software'; id: string }
  | { kind: 'calm' }
  | { kind: 'calmconv'; id: string }
  | { kind: 'fs'; machine: string; path: string }
  | { kind: 'fsfile'; machine: string; path: string }
  | { kind: 'usage' }
  | { kind: 'relay' }
  /** Threads (WEEVILS_THREADS): the weevbook's conversations by project, and one of them reread. */
  | { kind: 'weevbook'; projectId?: string }
  | { kind: 'thread'; id: string }
  | { kind: 'memory' }
  /** weevboss's request ledger, goals and work trace (src/ui/requests.tsx). */
  | { kind: 'requests' }
  /** Agent keys: bots and web agents that write to weevboss (src/ui/agent-keys.tsx, docs/agents.md). */
  | { kind: 'agent-keys' }
  /** Settings → Version: this weevils' version, how new ones come, the way back (src/ui/version.tsx). */
  | { kind: 'version' }
  /** « Pour toi » en plein écran ; who : le participant isolé à l'ouverture. */
  | { kind: 'formats' }
  | { kind: 'foryou'; who?: string }
  /** Un média du flux, seul, en grand. */
  | { kind: 'media'; url: string; type: 'image' | 'video'; name: string; /** The photos it was sent with: a swipe goes from one to the next. */ set?: { url: string; name: string }[] }
  | { kind: 'webpage'; path: string; title: string; pageKind: import('../../shared/pages').PageKind }
  /** A chat a connected app saved in the weevbook (/t/<thread>), read in the app. */
  | { kind: 'chat'; id: string; title: string }
  /** Une automatisation (tâche, proposition, timer, job) et l'un de ses passages (at : sa fin). */
  | { kind: 'auto'; id: string }
  | { kind: 'autorun'; id: string; at: number }

export interface AppCtx {
  snap: Snapshot
  now: number
  offline: boolean
  /** Emplacement de palette par projet (variable CSS --p0…--p7). */
  colors: Record<string, string>
  push: (page: Page) => void
  replace: (page: Page) => void
  back: () => void
  /** Ferme toutes les pages : retour au fil. */
  home: () => void
  expanded: string | null
  /** Ce rendu ouvre ou ferme la bande weevboss : les bandes projets changent sans animation (bascule immédiate). */
  instant?: boolean
  setExpanded: (id: string | null) => void
  h24Open: boolean
  /** `focus` : l'activité touchée (une ligne 24/7 d'une bande projet), amenée sous les yeux dans le tiroir. */
  setH24Open: (open: boolean, focus?: string) => void
  /** L'activité à montrer à l'ouverture du tiroir 24/7. */
  h24Focus?: string | null
  theme: Theme
  setTheme: (t: Theme) => void
  refresh: () => void
  logout: () => void
}

/**
 * Ordre stable d'une liste vivante : `rank` d'abord (ce qui t'attend remonte), puis l'ordre déjà affiché (`prev`, ids) ;
 * l'activité seule ne fait jamais bouger une ligne. Les nouveaux venus se placent en tête de leur rang, entre eux par
 * `fresh`. `frozen` (doigt posé, défilement) : rien ne bouge, les nouveaux venus vont à la fin, sous le regard.
 */
export function stableOrder<T>(items: readonly T[], id: (x: T) => string, rank: (x: T) => number, fresh: (a: T, b: T) => number, prev: readonly string[], frozen = false): T[] {
  const at = new Map(prev.map((k, i) => [k, i]))
  const idx = (x: T) => at.get(id(x))
  if (frozen) {
    const known = items.filter((x) => idx(x) !== undefined).sort((a, b) => idx(a)! - idx(b)!)
    const news = items.filter((x) => idx(x) === undefined).sort((a, b) => rank(a) - rank(b) || fresh(a, b))
    return [...known, ...news]
  }
  return [...items].sort((a, b) => {
    const ia = idx(a)
    const ib = idx(b)
    return rank(a) - rank(b) || (ia === undefined ? (ib === undefined ? fresh(a, b) : -1) : ib === undefined ? 1 : ia - ib)
  })
}

export const Ctx = createContext<AppCtx | null>(null)

export function useApp(): AppCtx {
  const v = useContext(Ctx)
  if (!v) throw new Error('useApp outside AppProvider') // i18n-ignore : erreur de développement
  return v
}

/** Les 16 teintes --p0…--p15 sont rangées par teinte : deux emplacements voisins se ressemblent, deux emplacements à ≥ 2 d'écart non. */
const SLOTS = 16
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

/**
 * Couleur stable par projet (tirée de son id, sur la liste triée : l'ordre d'affichage ne change rien).
 * Jusqu'à 8 projets, les emplacements utilisés sont espacés d'au moins 2 (45° de teinte, 90° jusqu'à 4 projets) : deux projets
 * quelconques, donc deux bandes voisines quel que soit l'ordre, n'ont jamais la même teinte ni une teinte proche. Au-delà, toutes
 * différentes tant qu'il y en a au plus 16.
 */
export function colorSlots(ids: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  const sorted = [...ids].sort()
  // Le plus grand pas (jusqu'à 4 emplacements = 90° de teinte) qui laisse assez d'emplacements pour tous les projets.
  let stride = 4
  while (stride > 1 && Math.floor(SLOTS / stride) < sorted.length) stride--
  const n = Math.floor(SLOTS / stride)
  const taken = new Set<number>()
  let last = -1
  for (const id of sorted) {
    let k = hash(id) % n
    if (taken.size < n) while (taken.has(k)) k = (k + 1) % n
    taken.add(k)
    last = k * stride
    out[id] = `p${last}`
  }
  out.__foot = `p${(last + 5) % SLOTS}`
  return out
}

/** Freeze during a gesture; release subscribers only when a deferred order can safely be applied. */
let settledNow = true
const settledListeners = new Set<() => void>()
export const isSettled = () => settledNow
export function setSettledNow(v: boolean) {
  if (settledNow === v) return
  settledNow = v
  if (v) for (const listener of settledListeners) listener()
}
const subscribeSettled = (listener: () => void) => { settledListeners.add(listener); return () => { settledListeners.delete(listener) } }
export const useSettled = () => useSyncExternalStore(subscribeSettled, isSettled, isSettled)
