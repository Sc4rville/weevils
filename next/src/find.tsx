// Find in weevboss's thread (docs/next-interaction.md « follow, find, talk aside »), as WhatsApp and Telegram do it: the
// top band becomes one field, a count and two arrows. Matches light up live as you type (the CSS Custom Highlight API:
// the thread's own text is never touched), the current one in ink, and the arrows step through them, newest first.
// With the field empty the arrows step through your own messages: the way back to an earlier prompt.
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

/** The find band, in place of the top band while it is open. `thread`: the thread's element. */
export function FindBar({ thread, close }: { thread: () => HTMLElement | null; close: () => void }) {
  const t = useT(TM)
  const [q, setQ] = useState('')
  const [ranges, setRanges] = useState<Range[]>([])
  const [mine, setMine] = useState<HTMLElement[]>([])
  // Where we are: an index in the matches (or in your messages when the field is empty); null: nowhere yet.
  const [i, setI] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches

  useEffect(() => {
    if (!coarse) input.current?.focus()
    return clearMarks
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // The matches, again as you type and as the thread moves (a new message, a peek opening).
  useEffect(() => {
    const root = thread()
    if (!root) return
    let tm: ReturnType<typeof setTimeout> | undefined
    const read = () => {
      setMine(prompts(root))
      const nodes = textNodes(root)
      const found = findIn(nodes.map((n) => n.nodeValue ?? ''), q)
      setRanges(found.map(([n, a, b]) => { const r = document.createRange(); r.setStart(nodes[n], a); r.setEnd(nodes[n], b); return r }))
    }
    read()
    const mo = new MutationObserver(() => { clearTimeout(tm); tm = setTimeout(read, 200) })
    mo.observe(root, { childList: true, subtree: true, characterData: true })
    return () => { mo.disconnect(); clearTimeout(tm) }
  }, [q, thread])
  // A new search starts on the newest match.
  useEffect(() => setI(null), [q])
  const list = q.trim() ? ranges : mine
  const n = list.length
  const at = i === null ? null : Math.min(i, n - 1)

  useLayoutEffect(() => {
    const hl = highlights()
    clearMarks()
    if (q.trim() && hl && Highlight) {
      hl.set('wv-find', new Highlight(...ranges))
      const cur = at === null ? ranges.at(-1) : ranges[at]
      if (cur) hl.set('wv-find-now', new Highlight(cur))
    }
    if (!q.trim() && at !== null) mine[at]?.setAttribute('data-find-now', '')
  }, [ranges, mine, at, q])

  /** -1: older (up), +1: newer (down). */
  const step = (d: -1 | 1) => {
    if (!n) return
    // On a phone the keyboard goes away, to see where the arrows lead.
    if (coarse) input.current?.blur()
    const from = at ?? (q.trim() ? n - 1 : n)
    const next = Math.max(0, Math.min(n - 1, from + d))
    setI(next)
    const scroller = thread()?.closest('.nx-scroll') ?? null
    const target = list[next]
    if (target) bring(target.getBoundingClientRect(), scroller)
  }
  // Typing: the newest match comes into view at once.
  useEffect(() => {
    if (!q.trim() || !ranges.length || i !== null) return
    bring(ranges[ranges.length - 1].getBoundingClientRect(), thread()?.closest('.nx-scroll') ?? null)
  }, [ranges]) // eslint-disable-line react-hooks/exhaustive-deps

  const shownAt = at === null ? (q.trim() ? n : 0) : at + 1
  const count = q.trim() ? t.count(n ? shownAt : 0, n) : t.yours(shownAt || n, n)
  return (
    <div className="nx-find" role="search">
      <Icon name="search" />
      <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.findPh} aria-label={t.find} enterKeyHint="search"
        onKeyDown={(e) => {
          if (e.key === 'Escape') close()
          else if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? 1 : -1) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); step(-1) }
          else if (e.key === 'ArrowDown') { e.preventDefault(); step(1) }
        }} />
      <span className="nx-find-count" aria-live="polite">{count}</span>
      <button className="nx-find-btn" aria-label={t.prev} disabled={!n || at === 0} onClick={() => step(-1)}><Icon name="chevron" /></button>
      <button className="nx-find-btn" aria-label={t.next} disabled={!n || at === null || at >= n - 1} onClick={() => step(1)}><Icon name="chevron" dir="down" /></button>
      <button className="nx-find-btn" aria-label={t.close} onClick={close}><Icon name="close" /></button>
    </div>
  )
}
