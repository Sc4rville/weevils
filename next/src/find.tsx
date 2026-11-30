// Find in weevboss's thread (docs/next-interaction.md « follow, find, talk aside »): always there, one slim field at the
// bottom right of the thread, right above the box to write in, under the working stars' column; to its left one small
// sign that steps back through your own messages (a tap: the one before). Matches light up live as you type (the CSS
// Custom Highlight API: the thread's own text is never touched), the current one in ink; Enter and the arrows step
// through them, newest first; Escape clears. No label, quiet until used.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useT } from '../../src/i18n/index.ts'
import TM from '../../src/i18n/thread.ts'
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

/** Your own messages in the thread, top to bottom. */
const prompts = (root: Element) => [...root.querySelectorAll<HTMLElement>('.msg.band.tone, .nx-me')]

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

function clearMarks() {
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

/** The find row. `thread`: the thread's element; `onActive`: searching or stepping (the whole thread is then shown). */
export function FindBar({ thread, onActive }: { thread: () => HTMLElement | null; onActive?: (on: boolean) => void }) {
  const t = useT(TM)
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
  useEffect(() => clearMarks, [])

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
    clearMarks()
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
    const sc = thread()?.closest('.nx-scroll')
    if (!sc) return
    const on = () => { if (sc.scrollHeight - sc.scrollTop - sc.clientHeight < 8) { setI(null); clearMarks() } }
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
    if (target) bring(target.getBoundingClientRect(), thread()?.closest('.nx-scroll') ?? null)
  }
  // Typing: the newest match comes into view at once.
  useEffect(() => {
    if (!searching || !ranges.length || i !== null) return
    bring(ranges[ranges.length - 1].getBoundingClientRect(), thread()?.closest('.nx-scroll') ?? null)
  }, [ranges]) // eslint-disable-line react-hooks/exhaustive-deps

  const clear = () => { setQ(''); setI(null); clearMarks(); input.current?.blur() }
  const shownAt = at === null ? n : at + 1
  return (
    <div className={`nx-find${searching ? ' on' : ''}`} role="search">
      <button type="button" className="nx-find-back" aria-label={t.earlierMine} title={t.earlierMine} disabled={searching || !mine.length || at === 0} onClick={() => step(-1)}>
        <Icon name="earlier" />
      </button>
      <label className="nx-find-field">
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.findPh} aria-label={t.find} enterKeyHint="search"
          onKeyDown={(e) => {
            if (e.key === 'Escape') clear()
            else if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? 1 : -1) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); step(-1) }
            else if (e.key === 'ArrowDown') { e.preventDefault(); step(1) }
          }} />
        {searching && <span className="nx-find-count" aria-live="polite">{t.count(n ? shownAt : 0, n)}</span>}
      </label>
    </div>
  )
}
