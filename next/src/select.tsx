// Explain any text of the app, riding on the real selection (2026-11-30): the browser's own, a held finger on a phone
// or the mouse on a computer. weevils draws no selector of its own: when something is selected anywhere (a thread, For
// you, the side bar, a card), the bar of threads and files (src/ui/ask.tsx: explain, ask, copy) opens just under it, in
// the colours of where the text is, answered with the text around it (server/explain.ts, kind « ui »). On a phone it
// sits under the selection's end handle, never over Apple's menu (above the selection, or under it near the top of the
// screen; onPhone): a page cannot add a line to that menu, so the bar stands beside it. A file's lines are plain text too, and the bar asks with the file's own
// context (« where it's used »); a thread with its own bar keeps it on a computer (askthread.tsx); a finger draws no
// selection of weevils' own anywhere (nativeSelection). A thread's passage asks with the messages around it, and
// « explain » there (or on a file's lines) is a side talk with the agent that knows it (2026-12-17, explainAside: the
// conversation's own fork, or weevboss), its short lesson the first answer; the quick answer only when none can take it.
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { AskPanel, askSourceOf, asideWhere, explainAside, nativeSelection, useAsk, type AskAction, type AskBase, type AskSource } from '../../src/ui/ask.tsx'
import { useT } from '../../src/i18n/index.ts'
import C from '../../src/i18n/codeview.ts'
import { mark } from './camera-geometry.ts'
import { startTalk, useSideTalksHere } from './side-talk.tsx'
import { useTalkOwner } from './side-talk-data.ts'

/** The bar: its own taps, never read as a new selection. */
const OWN = '[data-wv-pick]'
/** A field's own selection (writing, editing) is never something to explain. */
const FIELD = 'input, textarea, select, [contenteditable]'
/** A bar's own answer is never explained again, nor a side talk (it is already a talk; its bar would cover its field). A thread with its own bar (askthread.tsx) takes the mouse's selection
 *  itself (it is gone before it is read here); any other selection is explained here, a file's lines too (with the
 *  file's own context, askSources). */
const HAS_OWN = '.qa, .nx-talk'
const SETTLE_MS = 250

/** What the bar offers, by where the text is: the first entry whose selector holds the selection, else the default.
 *  Empty for now, the same words everywhere; a screen adds its own line here. */
const PAGE_ACTIONS: { where: string; actions: readonly AskAction[] }[] = []
/** « discuss » takes the place of « ask » in next (2026-11-30): a question about a selection is a side talk's first
 *  message (side-talk.tsx), with the selection quoted on top and room for what follows. A file keeps « ask »: its
 *  answer reads the file's own lines and repo. */
const DEFAULT_ACTIONS: readonly AskAction[] = ['explain', 'discuss', 'copy']
/** Where the text knows its repo (a file), « where it's used » too. */
const USAGE_ACTIONS: readonly AskAction[] = ['explain', 'usage', 'ask', 'copy']
export const actionsAt = (el: Element | null, usage = false): readonly AskAction[] =>
  PAGE_ACTIONS.find((p) => el?.closest(p.where))?.actions ?? (usage ? USAGE_ACTIONS : DEFAULT_ACTIONS)

export interface Picked {
  text: string
  rect: { top: number; bottom: number; left: number }
  where: string
  around: string
  /** The colour of the band the text is on, for the bar's own tone. */
  c: string
  actions: readonly AskAction[]
  /** The part of the page that gave its own context (a file), and that context. */
  source?: AskSource
  base?: AskBase
}

const flat = (s: string) => s.replace(/\s+/g, ' ').trim()
const textOf = (el: Element) => flat((el as HTMLElement).innerText || el.textContent || '')
const elementOf = (n: Node | null): Element | null => (n instanceof Element ? n : (n?.parentElement ?? null))
const fine = () => typeof matchMedia !== 'undefined' && matchMedia('(hover: hover) and (pointer: fine)').matches

/** Where the text is and what is around it, as shown: the nearest heading or label, and the block holding it. */
export function contextOf(node: Node): { where: string; around: string } {
  const el = elementOf(node)
  let around = ''
  for (let e = el, i = 0; e && e !== document.body && i < 12; e = e.parentElement, i++) {
    around = textOf(e)
    if (around.length >= 400) break
  }
  const region = el?.closest('section, aside, article, [role="dialog"], main')
  const heading = region?.querySelector('h1, h2, h3')
  const where = (heading ? textOf(heading) : '') || el?.closest('[aria-label]')?.getAttribute('aria-label') || ''
  return { where: where.slice(0, 120), around: around.slice(0, 3000) }
}

/** The real selection, if it is something to explain here: not empty, not in a field, not where a bar is already. */
export function selectionNow(): Picked | null {
  const s = window.getSelection()
  if (!s || s.isCollapsed || !s.rangeCount) return null
  const range = s.getRangeAt(0)
  const text = flat(s.toString())
  const el = elementOf(range.commonAncestorContainer)
  if (!text || text.length > 2000 || !el || el.closest(OWN) || el.closest(FIELD) || el.closest(HAS_OWN)) return null
  // Under its last line: where the selection ends; the system's menu is above it or at its start.
  const rects = [...range.getClientRects()].filter((r) => r.width || r.height)
  const all = range.getBoundingClientRect()
  const last = rects.at(-1) ?? all
  const c = getComputedStyle(el).getPropertyValue('--c').trim()
  const rect = { top: all.top, bottom: last.bottom, left: rects[0]?.left ?? all.left }
  const source = askSourceOf(el) ?? undefined
  const base = source?.context(range) ?? undefined
  // A file's selection is its exact text (lines and indentation kept, for copy too).
  if (source && base) return { text: base.selection || text, rect, c, actions: actionsAt(el, !!source.usage), source, base, where: base.path, around: base.around }
  return { text, rect, c, actions: actionsAt(el), ...contextOf(range.commonAncestorContainer) }
}

/** Apple's menu (copy, look up…): over the selection, or under it when the selection is too near the top for it. */
const MENU = 64
const MENU_UNDER = 110
/** On a phone the bar takes the screen's width, under the selection's end handle, never where Apple's menu is: under
 *  that menu when it is under the selection, above it when there is no room below, and always all on screen (its answer
 *  scrolls inside it). */
export function onPhone(rect: Picked['rect'], h: number): CSSProperties {
  const menuUnder = rect.top < MENU_UNDER
  const below = rect.bottom + 30 + (menuUnder ? MENU : 0)
  const above = rect.top - (menuUnder ? 10 : MENU)
  if (h - below >= 150 || (h - below >= above && h - below >= 100)) return { top: below, maxHeight: Math.min(h / 2, h - below - 8) }
  if (above >= 100) return { bottom: h - above, maxHeight: Math.min(h / 2, above - 8) }
  // A selection that fills the screen: at its foot, over its last lines rather than over the menu.
  return { bottom: 'max(8px, env(safe-area-inset-bottom))', maxHeight: '50vh' }
}

export function Select() {
  const talks = useSideTalksHere()
  const owner = useTalkOwner()
  const c = useT(C)
  // « explain » on a thread's passage or a file's lines (src/ui/ask.tsx explainAside, for this bar and the threads' and
  // files' own bars on a computer): a side talk with whoever knows it, when one runs beside the thread in front.
  const aside = useRef({ talks, owner, first: c.explainAsk })
  aside.current = { talks, owner, first: c.explainAsk }
  useEffect(() => {
    explainAside.open = (o) => {
      const { talks: here, owner: front, first } = aside.current
      if (!here || !o.quote.trim() || (o.owner !== undefined && o.owner !== front)) return false
      startTalk({ quote: o.quote, where: o.where, explain: first })
      return true
    }
    return () => void (explainAside.open = undefined)
  }, [])
  const [picked, setPicked] = useState<Picked | null>(null)
  const pickedRef = useRef(picked)
  pickedRef.current = picked
  // The bar was touched (a word, the question): it stays while its answer is read, whatever the selection does.
  const held = useRef(false)

  const a = useAsk(() => {
    const p = pickedRef.current
    return p?.base ?? { kind: 'ui', repo: '', path: '', title: p?.where ?? '', selection: p?.text ?? '', from: 0, to: 0, around: p?.around ?? '' }
  })
  const aRef = useRef(a)
  aRef.current = a
  const close = useCallback(() => {
    held.current = false
    aRef.current.reset()
    setPicked(null)
  }, [])

  // A finger's tap on a word of the bar acts at once when it lifts: while Apple's menu is up, the browser's own click may
  // only put the menu away and never come (one tap, one answer; the click it would send is cancelled).
  const bar = useRef<HTMLDivElement>(null)
  const open = !!picked
  useEffect(() => {
    const el = bar.current
    if (!el) return
    let start: { x: number; y: number } | null = null
    const touch = (e: TouchEvent) => {
      const t = e.touches[0]
      start = e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY } : null
    }
    const lift = (e: TouchEvent) => {
      const s = start
      start = null
      const t = e.changedTouches[0]
      if (!s || !t || Math.hypot(t.clientX - s.x, t.clientY - s.y) > 10) return
      const b = (e.target as Element | null)?.closest?.('button')
      if (!b || !el.contains(b) || b.disabled || !b.contains(document.elementFromPoint(t.clientX, t.clientY))) return
      e.preventDefault()
      b.click()
    }
    el.addEventListener('touchstart', touch, { passive: true })
    el.addEventListener('touchend', lift, { passive: false })
    return () => {
      el.removeEventListener('touchstart', touch)
      el.removeEventListener('touchend', lift)
    }
  }, [open])

  useEffect(() => {
    nativeSelection.explained = true
    return () => void (nativeSelection.explained = false)
  }, [])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let down = false
    const read = () => {
      if (held.current || down) return
      const p = selectionNow()
      if (!p) return void (pickedRef.current && close())
      const cur = pickedRef.current
      if (cur && cur.text === p.text && cur.rect.bottom === p.rect.bottom && cur.rect.left === p.rect.left) return
      aRef.current.reset()
      setPicked(p)
    }
    const later = () => { clearTimeout(timer); timer = setTimeout(read, SETTLE_MS) }
    const press = (e: PointerEvent) => {
      const own = !!(e.target as Element | null)?.closest?.(OWN)
      // A touch on the bar holds it, before the browser lets the selection go.
      if (own) return void (held.current = true)
      // A tap elsewhere while the bar is held lets it go (the page's own tap goes on as usual).
      if (held.current) close()
      // A mouse still dragging is still choosing: read once it is let go.
      if (e.pointerType === 'mouse') down = true
    }
    const release = (e: PointerEvent) => { if (e.pointerType === 'mouse' && down) { down = false; later() } }
    const moved = () => { if (pickedRef.current && !held.current) later() }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && pickedRef.current && close()
    document.addEventListener('selectionchange', later)
    window.addEventListener('pointerdown', press, true)
    window.addEventListener('pointerup', release, true)
    window.addEventListener('scroll', moved, true)
    window.addEventListener('keydown', key)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('selectionchange', later)
      window.removeEventListener('pointerdown', press, true)
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('scroll', moved, true)
      window.removeEventListener('keydown', key)
    }
  }, [close])

  if (!picked) return null
  const h = window.innerHeight
  const w = window.innerWidth
  const computer = fine()
  let place: CSSProperties
  if (computer) {
    const below = picked.rect.bottom + 10
    place = below + 140 < h || picked.rect.top < h / 2 ? { top: Math.max(8, below) } : { bottom: Math.max(8, h - picked.rect.top + 10) }
    // Where the selection starts (its width is the bar's own).
    place.left = Math.max(8, Math.min(picked.rect.left - 14, w - Math.min(440, w - 32) - 8))
  } else place = onPhone(picked.rect, h)
  const style = { ...place, ...(picked.c ? { '--c': picked.c } : {}) } as CSSProperties
  return (
    <div className="pick-bar" data-wv-pick="" ref={bar} {...mark} style={style}>
      <AskPanel a={a} text={picked.text} usage={!!(picked.base && picked.source?.usage)} actions={picked.actions}
        onHit={(h) => picked.source?.onHit?.(h)} hitLabel={picked.source?.hitLabel}
        onDiscuss={talks ? () => { startTalk({ quote: picked.text, where: picked.where }); window.getSelection()?.removeAllRanges(); close() } : undefined}
        onExplain={picked.source?.aside ? () => {
          if (!explainAside.open?.({ quote: picked.text, where: asideWhere(picked.base), owner: picked.source?.aside?.owner })) return false
          window.getSelection()?.removeAllRanges()
          close()
          return true
        } : undefined} />
    </div>
  )
}
