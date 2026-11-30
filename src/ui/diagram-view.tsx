// A diagram in a conversation (src/ui/diagram.ts), drawn in the app's own colours: a card one tone step from the band
// the message sits on, solid blocks a step further with a hard offset of the same hue (the app's `.tone` recipe),
// curved arrows in the message's ink. It lays itself out for the width it has: across when it fits, else down, and
// branches that share both ends (B → C, D, E, F → G) fold into one framed set on a phone. Nodes rise rank by rank and
// arrows draw after them the first time it scrolls into view. A tap opens it full screen; the source sits behind a
// small toggle. A ```mermaid block that can't be drawn becomes its steps, never raw code.
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { diagramSteps, flowLines, mermaidFlow, ranks, type Diagram, type DNode, type Steps } from './diagram'
import { CopyButton } from './bits'
import { useT } from '../i18n'
import M from '../i18n/bits'

interface Line { d: string; head: string; dashed?: boolean; thick?: boolean; tail?: string; label?: string; lx: number; ly: number; i: number }
type Box = { l: number; r: number; t: number; b: number; x: number; y: number }

/** Where a node or a set sits inside the drawing (offsets: the entry animation's transforms don't move it). */
function boxOf(el: HTMLElement, host: HTMLElement): Box {
  let l = 0, t = 0
  let n: HTMLElement | null = el
  while (n && n !== host) { l += n.offsetLeft; t += n.offsetTop; n = n.offsetParent as HTMLElement | null }
  const w = el.offsetWidth, h = el.offsetHeight
  return { l, r: l + w, t, b: t + h, x: l + w / 2, y: t + h / 2 }
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** The layout for this width: across or down, which ranks fold into a framed set, how wide it must be at least. */
function plan(d: Diagram, rows: string[][], width: number, big: boolean) {
  const node = big ? 156 : 128, gap = 12, across = big ? 56 : 44
  const w = width || 640
  const dir = d.dir === 'right' && rows.length * (node + 18) + (rows.length - 1) * across <= w ? 'right' : 'down'
  const key = (ids: string[]) => ids.slice().sort().join('\n')
  const parents = (id: string) => key(d.edges.filter((e) => e.to === id && e.from !== id).map((e) => e.from))
  const children = (id: string) => key(d.edges.filter((e) => e.from === id && e.to !== id).map((e) => e.to))
  const sets = new Map<number, number>() // rank → columns of its framed set
  let min = 0
  if (dir === 'down') {
    rows.forEach((row, i) => {
      const need = row.length * node + (row.length - 1) * gap
      if (need <= w) return
      // Siblings: same parents, same children, nothing between them. They read as one set, folded in a grid.
      const same = row.length > 1 && row.every((id) => parents(id) === parents(row[0]) && children(id) === children(row[0])) && (parents(row[0]) || children(row[0]))
        && !d.edges.some((e) => row.includes(e.from) && row.includes(e.to))
      if (same) sets.set(i, Math.max(1, Math.min(row.length, Math.floor((w - 20 + gap) / (node + gap)))))
      else min = Math.max(min, need)
    })
  }
  return { dir, sets, min }
}

function Drawing({ d, big = false }: { d: Diagram; big?: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [lines, setLines] = useState<Line[]>([])
  const [phase, setPhase] = useState<'still' | 'wait' | 'play'>(() => (reduced() ? 'still' : big ? 'play' : typeof IntersectionObserver === 'function' ? 'wait' : 'still'))
  const rows = useMemo(() => ranks(d), [d])
  const rankOf = useMemo(() => new Map(rows.flatMap((r, i) => r.map((id) => [id, i] as const))), [rows])
  const byId = useMemo(() => new Map(d.nodes.map((n) => [n.id, n])), [d])
  const { dir, sets, min } = useMemo(() => plan(d, rows, width, big), [d, rows, width, big])
  const role = (id: string) => {
    const into = d.edges.some((e) => e.to === id && e.from !== id), out = d.edges.some((e) => e.from === id && e.to !== id)
    return into && out ? '' : out ? 'start' : into ? 'end' : ''
  }

  // The width it has (the scroller around it), and the first time it is seen: then it plays.
  useLayoutEffect(() => {
    const el = host.current?.parentElement
    if (!el) return
    const measure = () => setWidth(el.clientWidth)
    measure()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    let io: IntersectionObserver | null = null
    if (phase === 'wait') {
      io = new IntersectionObserver((seen) => { if (seen.some((s) => s.isIntersecting)) { setPhase('play'); io?.disconnect() } }, { threshold: 0.25 })
      io.observe(el)
    }
    return () => { ro?.disconnect(); io?.disconnect() }
  }, [phase])

  useLayoutEffect(() => {
    const el = host.current
    if (!el) return
    const draw = () => {
      const at = (id: string): Box | null => {
        const rank = rankOf.get(id)
        // A node inside a folded set: its arrows meet the set, once.
        const set = rank !== undefined && sets.has(rank) ? el.querySelector<HTMLElement>(`[data-set="${rank}"]`) : null
        const n = set ?? el.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`)
        return n ? boxOf(n, el) : null
      }
      const keyOf = (id: string) => { const r = rankOf.get(id); return r !== undefined && sets.has(r) ? `set${r}` : id }
      const drawn = new Set<string>()
      const real = d.edges.filter((e) => e.from !== e.to && !(keyOf(e.from) === keyOf(e.to)))
      const boxes = new Map<string, Box | null>()
      const box = (k: string, id: string) => (boxes.has(k) ? boxes.get(k)! : (boxes.set(k, at(id)), boxes.get(k)!))
      // Arrows leaving one block start from one point and arrows into one block meet at one point, under one head:
      // a fan reads as a tree, never as a comb of arrowheads.
      const heads = new Set<string>()
      const out: Line[] = []
      for (const e of real) {
        const fk = keyOf(e.from), tk = keyOf(e.to)
        const k = `${fk}>${tk}`
        if (drawn.has(k)) continue
        drawn.add(k)
        const a = box(fk, e.from), b = box(tk, e.to)
        if (!a || !b) continue
        const back = (rankOf.get(e.to) ?? 0) <= (rankOf.get(e.from) ?? 0)
        let path: string, head: string, tail: string | undefined, lx: number, ly: number
        const tip = 7, half = 4.5
        if (!back && dir === 'down') {
          const x1 = a.x, x2 = b.x
          const y1 = a.b, y2 = b.t - tip, m = (y2 - y1) * 0.55
          path = `M${x1},${y1} C${x1},${y1 + m} ${x2},${y2 - m} ${x2},${y2}`
          head = `M${x2 - half},${y2} L${x2 + half},${y2} L${x2},${b.t} Z`
          if (e.both) tail = `M${x1 - half},${y1 + tip} L${x1 + half},${y1 + tip} L${x1},${y1} Z`
          ;[lx, ly] = [(x1 + x2) / 2, (y1 + y2) / 2]
        } else if (!back) {
          const y1 = a.y, y2 = b.y
          const x1 = a.r, x2 = b.l - tip, m = (x2 - x1) * 0.55
          path = `M${x1},${y1} C${x1 + m},${y1} ${x2 - m},${y2} ${x2},${y2}`
          head = `M${x2},${y2 - half} L${x2},${y2 + half} L${b.l},${y2} Z`
          if (e.both) tail = `M${x1 + tip},${y1 - half} L${x1 + tip},${y1 + half} L${x1},${y1} Z`
          ;[lx, ly] = [(x1 + x2) / 2, (y1 + y2) / 2]
        } else if (dir === 'down') {
          // Back up to an earlier step (a loop): around the right-hand side.
          const side = Math.max(a.r, b.r) + 30
          path = `M${a.r},${a.y} C${side},${a.y} ${side},${b.y} ${b.r + tip},${b.y}`
          head = `M${b.r + tip},${b.y - half} L${b.r + tip},${b.y + half} L${b.r},${b.y} Z`
          ;[lx, ly] = [side - 8, (a.y + b.y) / 2]
        } else {
          const low = Math.max(a.b, b.b) + 30
          path = `M${a.x},${a.b} C${a.x},${low} ${b.x},${low} ${b.x},${b.b + tip}`
          head = `M${b.x - half},${b.b + tip} L${b.x + half},${b.b + tip} L${b.x},${b.b} Z`
          ;[lx, ly] = [(a.x + b.x) / 2, low - 8]
        }
        if (heads.has(head)) head = ''
        heads.add(head)
        out.push({ d: path, head, tail, dashed: e.dashed, thick: e.thick, label: e.label, lx, ly, i: rankOf.get(e.from) ?? 0 })
      }
      setLines(out)
    }
    draw()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(draw) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [d, dir, sets, rankOf])

  const loops = d.edges.some((e) => e.from !== e.to && (rankOf.get(e.to) ?? 0) <= (rankOf.get(e.from) ?? 0))
  const tile = (n: DNode, i: number) => (
    <span key={n.id} data-node={n.id} className={`dg-node ${n.shape} ${role(n.id)}`} style={{ '--i': i } as CSSProperties}>
      <b>{n.label}</b>
      {n.sub && <small>{n.sub}</small>}
    </span>
  )
  return (
    <div
      ref={host}
      className={`dg dg-${dir} dg-${phase} ${big ? 'dg-big' : ''} ${loops ? 'dg-loops' : ''} ${d.edges.some((e) => e.label) ? 'dg-labelled' : ''}`}
      style={min ? { minWidth: min } : undefined}
    >
      <svg className="dg-lines" aria-hidden>
        {lines.map((l, k) => (
          <g key={k} style={{ '--i': l.i } as CSSProperties} className={`${l.dashed ? 'dashed' : ''} ${l.thick ? 'thick' : ''}`}>
            <path className="dg-line" d={l.d} pathLength={1} />
            {l.head && <path className="dg-head" d={l.head} />}
            {l.tail && <path className="dg-head" d={l.tail} />}
          </g>
        ))}
      </svg>
      {rows.map((row, i) =>
        sets.has(i) ? (
          <div key={i} className="dg-rank">
            <div className="dg-set" data-set={i} style={{ '--cols': sets.get(i), '--i': i } as CSSProperties}>{row.map((id) => tile(byId.get(id)!, i))}</div>
          </div>
        ) : (
          <div key={i} className="dg-rank">{row.map((id) => tile(byId.get(id)!, i))}</div>
        ),
      )}
      {lines.map((l, k) => (l.label ? <span key={k} className="dg-label" style={{ left: l.lx, top: l.ly, '--i': l.i } as CSSProperties}>{l.label}</span> : null))}
    </div>
  )
}

/** What can't be drawn, read as its steps (numbered blocks joined by a line), never as code. */
function StepList({ s }: { s: Steps }) {
  return (
    <ol className="dg-steps">
      {s.steps.map((x, i) => (
        <li key={i} style={{ '--i': i } as CSSProperties}>
          <span className="dg-node"><b>{x.label}</b>{x.sub && <small>{x.sub}</small>}</span>
        </li>
      ))}
    </ol>
  )
}

function Card({ d, steps, source }: { d: Diagram | null; steps?: Steps; source?: string }) {
  const t = useT(M)
  const [full, setFull] = useState<CSSProperties | null>(null)
  const [showSource, setShowSource] = useState(false)
  const self = useRef<HTMLElement>(null)
  const title = d?.title ?? steps?.title
  // Full screen keeps the colours of the band the message sits on (its --c, read where the card is).
  const open = () => {
    const cs = self.current ? getComputedStyle(self.current) : null
    setFull({ '--dg-c': cs?.getPropertyValue('--dg-c').trim() || undefined, color: cs?.color } as CSSProperties)
  }
  return (
    <figure ref={self} className={`dg-card ${d ? '' : 'dg-fallback'}`}>
      {title && <figcaption className="dg-title">{title}</figcaption>}
      {d ? (
        <button type="button" className="dg-open" aria-label={t.diagramOpen} onClick={(e) => { e.stopPropagation(); open() }}>
          <div className="dg-scroll"><Drawing d={d} /></div>
        </button>
      ) : steps && steps.steps.length ? (
        <StepList s={steps} />
      ) : (
        <p className="dg-empty">{t.diagramEmpty}</p>
      )}
      {(source || d) && (
        <div className="dg-foot">
          {source && (
            <button type="button" className="link dg-src" aria-expanded={showSource} onClick={(e) => { e.stopPropagation(); setShowSource((v) => !v) }}>
              {t.diagramSource}
            </button>
          )}
          {d && <button type="button" className="link dg-expand" onClick={(e) => { e.stopPropagation(); open() }}>{t.diagramFull}</button>}
        </div>
      )}
      {source && showSource && (
        <div className="md-code dg-code">
          <pre className="code mono small">{source}</pre>
          <CopyButton text={source} />
        </div>
      )}
      {full && d && createPortal(
        <div className="dg-full" role="dialog" aria-modal style={full} onClick={() => setFull(null)}>
          <div className="dg-full-head">
            {title ? <span className="dg-title">{title}</span> : <span />}
            <button type="button" className="link dg-close" onClick={() => setFull(null)}>{t.diagramClose}</button>
          </div>
          <div className="dg-full-in" onClick={(e) => e.stopPropagation()}><div className="dg-scroll"><Drawing d={d} big /></div></div>
        </div>,
        document.body,
      )}
    </figure>
  )
}

/** A flow written as a paragraph (« A → B → C »), drawn. */
export function DiagramView({ d }: { d: Diagram }) {
  return <Card d={d} />
}

/** A ```mermaid or ```flow block: drawn when it can be, else its steps; the source only behind its toggle. */
export function DiagramBlock({ lang, code }: { lang: string; code: string }) {
  const d = useMemo(() => (/^flow$/i.test(lang) ? flowLines(code) : mermaidFlow(code)), [lang, code])
  const steps = useMemo(() => (d ? undefined : diagramSteps(code)), [d, code])
  return <Card d={d} steps={steps} source={code} />
}

/** Whether a code block is a diagram (always handled by DiagramBlock, even when it can't be drawn). */
export const isDiagram = (lang: string, code: string) => /^mermaid$/i.test(lang) || (/^flow$/i.test(lang) && flowLines(code) !== null)
