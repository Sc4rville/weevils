// Find in weevboss's thread and in a side talk (docs/next-interaction.md « follow, find, talk aside »): two small signs
// inside the box to write in, in its top right corner, each one exactly over a button of that box: a magnifier over the microphone, an up
// chevron over the send arrow. The chevron steps back through your own messages (a tap: the one before); the magnifier
// opens a slim field to its left. Matches light up live as you type (the CSS Custom Highlight API: the text itself is
// never touched), the current one in ink; the chevron, Enter and the arrows step through them, newest first; Escape (or
// the magnifier again) clears and closes. No label, quiet until used. They never hide: the box's words keep clear of
// them, and a tap anywhere else on that first line still goes to the box.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useT } from '../../src/i18n/index.ts'
import TM from '../../src/i18n/thread.ts'
import PM from '../../src/i18n/pages.ts'
import { Icon } from '../../src/ui/icons.tsx'

/** Case and accents aside, char by char, with where each folded char came from. */
export function fold(s: string): { text: string; at: number[] } {
  let text = ''
  const at: number[] = []
  for (let i = 0; i < s.length; i++) {
    const f = s[i].normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    for (let k = 0; k < f.length; k++) at.push(i)
    text += f
  }
  return { text, at }
}

/** Every place the words are found in these texts: [text index, start, end] in the original strings. */
export function findIn(texts: string[], query: string): [number, number, number][] {
  const q = fold(query.trim()).text
  if (!q) return []
  const out: [number, number, number][] = []
  texts.forEach((t, n) => {
    const f = fold(t)
    for (let i = f.text.indexOf(q); i >= 0; i = f.text.indexOf(q, i + q.length)) out.push([n, f.at[i], f.at[i + q.length - 1] + 1])
  })
  return out
}

/** Your own messages in the thread (or the side talk), top to bottom. */
const prompts = (root: Element) => [...root.querySelectorAll<HTMLElement>('.msg.band.tone, .nx-me, .nx-talk-turn.you, .nx-inline-turn.you')]
/** What scrolls: weevboss's thread, or a side talk's body (the talk's own element). */
const scrollerOf = (root: Element | null) => root?.closest('.nx-scroll, .nx-talk-body') ?? null

function textNodes(root: Element): Text[] {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => ((n.parentElement?.closest('.rq-peek, script, style, [aria-hidden="true"]') || !n.nodeValue?.trim()) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  })
  const out: Text[] = []
  for (let n = w.nextNode(); n; n = w.nextNode()) out.push(n as Text)
  return out
}

type HL = { set(name: string, h: unknown): void; delete(name: string): void }
const highlights = (): HL | null => (typeof CSS !== 'undefined' && 'highlights' in CSS ? (CSS as unknown as { highlights: HL }).highlights : null)
const Highlight = (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight

// One page, one set of marks: the find row that drew them last (the thread's or a talk's) is the one that clears them.
let owner: object | null = null
function clearMarks(me: object) {
  if (owner && owner !== me) return
  owner = null
  highlights()?.delete('wv-find')
  highlights()?.delete('wv-find-now')
  document.querySelectorAll('[data-find-now]').forEach((e) => e.removeAttribute('data-find-now'))
}

/** Bring it to the middle of the thread's scroll. */
function bring(rect: DOMRect, scroller: Element | null) {
  if (!scroller) return
  const box = scroller.getBoundingClientRect()
  scroller.scrollBy({ top: rect.top + rect.height / 2 - (box.top + box.height / 2), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}

/** The box to write in under the find row (the row is the find bar's parent). */
const below = (el: HTMLElement) => el.parentElement?.nextElementSibling ?? null

type Placed = { mic: number; send: number; width: number; start: number; drop: number }

/** Where, in the row, the box below has its microphone and its send arrow (their centres, in px from the row's left). */
function aboveButtons(row: HTMLElement): Placed | null {
  const box = below(row)
  const send = box?.querySelector('.send')
  if (!box || !send) return null
  const r = row.getBoundingClientRect()
  // A pane on its way in may be scaled: back to the row's own pixels.
  const k = row.offsetWidth ? r.width / row.offsetWidth : 1
  const mid = (e: Element) => { const b = e.getBoundingClientRect(); return (b.left + b.width / 2 - r.left) / (k || 1) }
  const mic = box.querySelector('.tool-btn[aria-pressed]:not(.talk-devil)')
  const s = mid(send)
  // Where its words start: an open field's words start there too (the field's own inset aside).
  const words = box.querySelector('textarea, input')
  const start = words ? (words.getBoundingClientRect().left - r.left) / (k || 1) - 8 : 14
  const m = mic ? mid(mic) : s - 44
  // The words keep clear of the signs: from the magnifier's left edge to the box's right edge of its words.
  if (words) {
    const right = (words.getBoundingClientRect().right - r.left) / (k || 1)
    ;(box as HTMLElement).style.setProperty('--find-room', `${Math.max(0, Math.round(right - (m - 18) + 4))}px`)
  }
  // A line over the box's words (a stop's outcome, an attachment): the signs go down with the words.
  const line = box.querySelector<HTMLElement>('.attach-line')
  return { send: s, mic: m, width: row.offsetWidth, start: Math.max(4, start), drop: line ? Math.round(line.offsetHeight / (k || 1)) : 0 }
}

/** The find signs, laid over the top of a box to write in (the next sibling of their parent, a row of no height). `thread`: what to search; `onActive`: searching or
 * stepping (weevboss's whole thread is then shown). */
export function FindBar({ thread, onActive, down }: { thread: () => HTMLElement | null; onActive?: (on: boolean) => void
  /** Something arrived under what you read (useFollow().behind): the back sign turns into a down arrow, in its very
   *  place, and a tap glides down to it. Never a button floating over the thread's words. */
  down?: { show: boolean; go: () => void } }) {
  const t = useT(TM)
  const tp = useT(PM)
  const me = useRef({}).current
  const row = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [at2, setAt2] = useState<Placed | null>(null)
  // Over the box's own buttons, again whenever the box or the row changes size.
  useLayoutEffect(() => {
    const el = row.current
    if (!el) return
    const place = () => { const p = aboveButtons(el); setAt2((o) => (p && (!o || o.mic !== p.mic || o.send !== p.send || o.width !== p.width || o.start !== p.start || o.drop !== p.drop) ? p : o)) }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(el)
    const box = below(el)
    if (box) ro.observe(box)
    // The box's own row can change width while the box keeps its size (wide reading on and off, next/src/wide.tsx):
    // the signs follow its buttons then too.
    const inner = box?.querySelector('.in')
    if (inner) ro.observe(inner)
    // A pane sliding in: once more when it has landed.
    const late = setTimeout(place, 700)
    return () => { ro.disconnect(); clearTimeout(late) }
  }, [])
  const [q, setQ] = useState('')
  const [ranges, setRanges] = useState<Range[]>([])
  const [mine, setMine] = useState<HTMLElement[]>([])
  // Where we are: an index in the matches (or in your messages for the back sign); null: nowhere yet.
  const [i, setI] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
  const searching = !!q.trim()
  const active = searching || i !== null
  useEffect(() => { onActive?.(active) }, [active]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearMarks(me), []) // eslint-disable-line react-hooks/exhaustive-deps

  // The matches, again as you type and as the thread moves (a new message, a peek opening).
  useEffect(() => {
    const root = thread()
    if (!root) return
    let tm: ReturnType<typeof setTimeout> | undefined
    const read = () => {
      setMine(prompts(root))
      const nodes = searching ? textNodes(root) : []
      const found = findIn(nodes.map((n) => n.nodeValue ?? ''), q)
      setRanges(found.map(([n, a, b]) => { const r = document.createRange(); r.setStart(nodes[n], a); r.setEnd(nodes[n], b); return r }))
    }
    read()
    const mo = new MutationObserver(() => { clearTimeout(tm); tm = setTimeout(read, 200) })
    mo.observe(root, { childList: true, subtree: true, characterData: true })
    return () => { mo.disconnect(); clearTimeout(tm) }
  }, [q, thread]) // eslint-disable-line react-hooks/exhaustive-deps
  // A new search starts on the newest match.
  useEffect(() => setI(null), [q])
  const list = searching ? ranges : mine
  const n = list.length
  const at = i === null ? null : Math.min(i, n - 1)

  useLayoutEffect(() => {
    const hl = highlights()
    clearMarks(me)
    if (searching || at !== null) owner = me
    if (searching && hl && Highlight) {
      hl.set('wv-find', new Highlight(...ranges))
      const cur = at === null ? ranges.at(-1) : ranges[at]
      if (cur) hl.set('wv-find-now', new Highlight(cur))
    }
    if (!searching && at !== null) mine[at]?.setAttribute('data-find-now', '')
  }, [ranges, mine, at, q]) // eslint-disable-line react-hooks/exhaustive-deps

  // Back at the bottom of the thread by hand: the back sign starts again from your newest message.
  useEffect(() => {
    if (searching || i === null) return
    const sc = scrollerOf(thread())
    if (!sc) return
    const on = () => { if (sc.scrollHeight - sc.scrollTop - sc.clientHeight < 8) { setI(null); clearMarks(me) } }
    sc.addEventListener('scroll', on, { passive: true })
    return () => sc.removeEventListener('scroll', on)
  }, [searching, i, thread])

  /** -1: older (up), +1: newer (down). */
  const step = (d: -1 | 1) => {
    if (!n) return
    // On a phone the keyboard goes away, to see where it leads.
    if (coarse) input.current?.blur()
    const from = at ?? (searching ? n - 1 : n)
    const next = Math.max(0, Math.min(n - 1, from + d))
    setI(next)
    const target = list[next]
    if (target) bring(target.getBoundingClientRect(), scrollerOf(thread()))
  }
  // Typing: the newest match comes into view at once.
  useEffect(() => {
    if (!searching || !ranges.length || i !== null) return
    bring(ranges[ranges.length - 1].getBoundingClientRect(), scrollerOf(thread()))
  }, [ranges]) // eslint-disable-line react-hooks/exhaustive-deps

  const clear = () => { setQ(''); setI(null); clearMarks(me); setOpen(false) }
  const shownAt = at === null ? n : at + 1
  const pos = (x: number) => ({ left: x - 18 })
  return (
    <div ref={row} className={`nx-find${searching ? ' on' : ''}${open ? ' open' : ''}${at2 ? '' : ' unplaced'}`} style={at2?.drop ? { top: 10 + at2.drop } : undefined} role="search">
      {open && (
        <label className="nx-find-field" style={at2 ? { left: at2.start, right: at2.width - at2.mic + 20 } : undefined}>
          <input ref={input} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.findPh} aria-label={t.find} enterKeyHint="search"
            onBlur={() => { if (!q.trim()) setOpen(false) }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') clear()
              else if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? 1 : -1) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); step(-1) }
              else if (e.key === 'ArrowDown') { e.preventDefault(); step(1) }
            }} />
          {searching && <span className="nx-find-count" aria-live="polite">{t.count(n ? shownAt : 0, n)}</span>}
        </label>
      )}
      <button type="button" className={`nx-find-sign nx-find-open${open ? ' on' : ''}`} style={at2 ? pos(at2.mic) : undefined} aria-label={t.find} title={t.find} aria-expanded={open}
        // Keeps the field's focus: a tap on the magnifier closes it, never closes and opens it again.
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => (open ? clear() : setOpen(true))}>
        <Icon name="search" />
      </button>
      {down?.show && !searching ? (
        <button type="button" className="nx-find-sign nx-find-down on" style={at2 ? pos(at2.send) : undefined} aria-label={tp.newBelow} title={tp.newBelow}
          onPointerDown={(e) => e.preventDefault()} onClick={down.go}>
          <Icon name="arrow" dir="down" />
        </button>
      ) : (
        <button type="button" className="nx-find-sign nx-find-back" style={at2 ? pos(at2.send) : undefined} aria-label={searching ? t.earlierMatch : t.earlierMine} title={searching ? t.earlierMatch : t.earlierMine}
          disabled={!n || at === 0} onPointerDown={(e) => e.preventDefault()} onClick={() => step(-1)}>
          <Icon name="earlier" />
        </button>
      )}
    </div>
  )
}
