// The person's own layer on this device (docs/updates.md, « The person's own layer »; server/custom-layer.ts): their
// themes and touches, loaded after the app's own styles from GET /api/custom/…, and their themes added to the list.
//
// Guarded, so their touches can never keep weevils from opening:
// - a load that hides the app (the page, its body or its root not shown) is taken back at once;
// - a boot with the layer counts in localStorage until the page has stayed up a few seconds; after FAILED_BOOTS boots in
//   a row with the same layer that never got that far (a page that keeps falling over and reloading), the next boots
//   open without it, until the layer changes or an hour has passed;
// - `#safe` in the address opens without it.
// Either way the person reads one calm line (src/ui/own-layer.tsx), never an alert.
import { isOwnTheme, type CustomConfig, type OwnThemeInfo } from '../shared/own-layer.ts'

export const BOOT_KEY = 'wv-custom-boot'
const THEMES_KEY = 'wv-own-themes'
/** A boot that stayed up this long was a good one. */
export const CLEAR_AFTER_MS = 8000
/** Boots in a row that never got that far before the layer is left out. */
export const FAILED_BOOTS = 2
/** How long a layer stays out before it gets another chance (a few quick reloads for another reason can look like
 *  falling over; a layer that really breaks the app is taken back again at once). */
export const SKIP_MS = 3600_000
/** How long a stylesheet may take before the layer is looked at anyway. */
const SETTLE_MS = 5000

const store = {
  get: (k: string): string | null => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode: this visit only */ } },
  del: (k: string) => { try { localStorage.removeItem(k) } catch { /* private mode */ } },
}

// ---------------------------------------------------------------- the person's themes, for the list and the names

const cached = (): OwnThemeInfo[] => {
  try {
    const v = JSON.parse(store.get(THEMES_KEY) ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((t): t is OwnThemeInfo => !!t && isOwnTheme((t as OwnThemeInfo).id) && typeof (t as OwnThemeInfo).name === 'string') : []
  } catch {
    return []
  }
}
let themes: OwnThemeInfo[] = cached()
const listeners = new Set<() => void>()
/** Their themes as this device last loaded them (kept for the first paint of the next visit). */
export const ownThemes = (): OwnThemeInfo[] => themes
export const subscribeOwnThemes = (l: () => void) => {
  listeners.add(l)
  return () => { listeners.delete(l) }
}
export function setOwnThemes(next: OwnThemeInfo[]) {
  if (JSON.stringify(next) === JSON.stringify(themes)) return
  themes = next
  if (next.length) store.set(THEMES_KEY, JSON.stringify(next))
  else store.del(THEMES_KEY)
  for (const l of listeners) l()
}
/** A theme of their own by its name, else its id without « my- ». */
export const ownThemeName = (id: string): string => themes.find((t) => t.id === id)?.name ?? id.replace(/^my-/, '').replace(/-/g, ' ')
export const ownThemeColor = (id: string): string | undefined => themes.find((t) => t.id === id)?.color
/** A theme's name as the list shows it: a theme of their own by its own name, one of weevils' by its translation. */
export const themeLabel = (id: string, builtin: (id: string) => string): string => (isOwnTheme(id) ? ownThemeName(id) : builtin(id))

// ---------------------------------------------------------------- the guard

export type LayerState = 'off' | 'on' | 'skipped' | 'safe'
export interface BootFlag { rev: string; count: number; at?: number }

const readFlag = (): BootFlag | null => {
  try {
    const v = JSON.parse(store.get(BOOT_KEY) ?? 'null') as BootFlag | null
    return v && typeof v.rev === 'string' && Number.isFinite(v.count) ? v : null
  } catch {
    return null
  }
}

/** Whether this boot loads the layer, and the flag it leaves until it proves good. */
export function bootDecision(flag: BootFlag | null, rev: string, safe: boolean, now = Date.now()): { load: boolean; state: LayerState; flag: BootFlag | null } {
  if (safe) return { load: false, state: 'safe', flag }
  const same = flag?.rev === rev && !(flag.count >= FAILED_BOOTS && now - (flag.at ?? 0) >= SKIP_MS)
  if (same && flag.count >= FAILED_BOOTS) return { load: false, state: 'skipped', flag }
  return { load: true, state: 'on', flag: { rev, count: same ? flag.count + 1 : 1, at: now } }
}

/** The page, its body or its root not shown: what a stylesheet can do to keep weevils from opening. */
export function hidesApp(doc: Document = document): boolean {
  const view = doc.defaultView
  if (!view) return false
  for (const el of [doc.documentElement, doc.body, doc.getElementById('root')]) {
    if (!el) continue
    const s = view.getComputedStyle(el)
    const opacity = s.opacity === '' ? 1 : Number(s.opacity)
    if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse' || opacity < 0.05 || s.getPropertyValue('content-visibility') === 'hidden') return true
  }
  // A real browser lays the root out; one that has no layout (a test's DOM) measures everything at 0.
  const root = doc.getElementById('root')
  if (root && !/jsdom|happy-?dom/i.test(view.navigator.userAgent)) {
    const r = root.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) return true
  }
  return false
}

const LINK = 'link[data-own-layer]'
const hrefs = (c: CustomConfig) => [...c.themes.map((t) => `/api/custom/themes/${t.id}.css`), ...(c.style ? ['/api/custom/style.css'] : [])].map((h) => `${h}?v=${c.rev}`)
const removeLinks = (doc: Document) => doc.querySelectorAll(LINK).forEach((l) => l.remove())

/** The layer counted for this page already (a second effect run, React's strict mode, counts once). */
let counted: string | null = null
/** Tests: a fresh page. */
export function resetForTests() {
  counted = null
  themes = cached()
}

export interface ApplyOptions {
  doc?: Document
  hash?: string
  onState?: (s: LayerState) => void
  now?: () => number
}

/**
 * Brings the page to the layer `c` describes (none: takes it away). Returns what stops its timers (the links stay:
 * the next call replaces them).
 */
export function applyLayer(c: CustomConfig | undefined, o: ApplyOptions = {}): () => void {
  const doc = o.doc ?? document
  const emit = o.onState ?? (() => undefined)
  const timers: ReturnType<typeof setTimeout>[] = []
  const stop = () => timers.forEach(clearTimeout)
  if (!c?.rev || (!c.style && !c.themes.length)) {
    removeLinks(doc)
    setOwnThemes([])
    store.del(BOOT_KEY)
    emit('off')
    return stop
  }
  const safe = /(?:^#|&)safe(?:&|$)/.test(o.hash ?? location.hash)
  const now = (o.now ?? Date.now)()
  const d = counted === c.rev ? { load: true, state: 'on' as const, flag: readFlag() } : bootDecision(readFlag(), c.rev, safe, now)
  if (!d.load) {
    removeLinks(doc)
    setOwnThemes([])
    emit(d.state)
    return stop
  }
  if (counted !== c.rev && d.flag) store.set(BOOT_KEY, JSON.stringify(d.flag))
  counted = c.rev
  const want = hrefs(c)
  const have = [...doc.querySelectorAll<HTMLLinkElement>(LINK)]
  if (have.map((l) => l.getAttribute('href')).join('\n') !== want.join('\n')) {
    have.forEach((l) => l.remove())
    for (const href of want) {
      const l = doc.createElement('link')
      l.rel = 'stylesheet'
      l.href = href
      l.dataset.ownLayer = ''
      doc.head.appendChild(l)
    }
  }
  setOwnThemes(c.themes)
  emit('on')
  // Once the sheets are in (or after SETTLE_MS): a layer that hides the app goes at once, and stays out for this rev.
  const links = [...doc.querySelectorAll<HTMLLinkElement>(LINK)]
  let pending = links.length
  let looked = false
  const look = () => {
    if (looked) return
    looked = true
    if (hidesApp(doc)) {
      removeLinks(doc)
      setOwnThemes([])
      store.set(BOOT_KEY, JSON.stringify({ rev: c.rev, count: FAILED_BOOTS, at: (o.now ?? Date.now)() }))
      emit('skipped')
      return
    }
    // Up long enough: a good boot.
    timers.push(setTimeout(() => { if (readFlag()?.rev === c.rev) store.del(BOOT_KEY) }, CLEAR_AFTER_MS))
  }
  const settled = () => { if (--pending <= 0) look() }
  for (const l of links) {
    if (l.sheet) settled()
    else {
      l.addEventListener('load', settled, { once: true })
      l.addEventListener('error', settled, { once: true })
    }
  }
  if (!links.length) look()
  timers.push(setTimeout(look, SETTLE_MS))
  return stop
}
