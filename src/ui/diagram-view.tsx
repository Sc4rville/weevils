// A diagram in a conversation (src/ui/diagram.ts), drawn directly on the message's ground: words in its ink,
// curved arrows between them, no card or grid. Nothing is sized in advance:
// every block and every word on an arrow is first set with the real font (blocks wrap at a width that suits the
// screen, never cut), then the drawing is laid out around those sizes. Each gap between two ranks is as wide as the
// words that sit in it; arrows leave space for their labels through a mask, so even a textured ground shows through.
// A loop back runs in its own lane outside the words. Across or down, whichever reads best for
// the width it has; branches that share both ends fold into one compact set when a row would not fit; if it still
// doesn't fit, it shrinks a little (never under 13 px text), then scrolls. Blocks rise rank by rank and arrows draw
// the first time it scrolls into view. A tap opens it full screen; the source sits behind a small toggle. A
// ```mermaid block that can't be drawn becomes its steps, never raw code.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { diagramSteps, flowLines, mermaidFlow, ranks, type Diagram, type DEdge, type Steps } from './diagram'
import { CopyButton } from './bits'
import { useT } from '../i18n'
import M from '../i18n/bits'

type Dir = 'right' | 'down'
type Size = { w: number; h: number }
type Rect = { x: number; y: number; w: number; h: number }
interface Line { d: string; head: string; tail?: string; dashed?: boolean; thick?: boolean; i: number }
interface Plan { dir: Dir; W: number; H: number; nodes: Map<string, Rect>; sets: { rank: number; r: Rect }[]; labels: Map<number, Rect>; lines: Line[]; ranks: Map<string, number> }

/** French punctuation stays with its word when a line wraps (« résumé : » never starts a line with « : »). */
const tie = (s: string) => s.replace(/ ([:;!?»])/g, '\u00a0$1').replace(/(«) /g, '$1\u00a0')

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Least-squares packing on one axis: items in order, each as near its wanted centre as the gap allows. */
export function pack(sizes: number[], want: number[], gap: number): number[] {
  const cs: { first: number; n: number; sum: number; len: number }[] = []
  sizes.forEach((s, i) => {
    cs.push({ first: i, n: 1, sum: want[i] - s / 2, len: s })
    while (cs.length > 1) {
      const p = cs[cs.length - 2], q = cs[cs.length - 1]
      if (p.sum / p.n + p.len + gap <= q.sum / q.n) break
      cs.splice(-2, 2, { first: p.first, n: p.n + q.n, sum: p.sum + q.sum - q.n * (p.len + gap), len: p.len + gap + q.len })
    }
  })
  const out: number[] = []
  for (const c of cs) {
    let t = c.sum / c.n
    for (let i = c.first; i < c.first + c.n; i++) { out[i] = t + sizes[i] / 2; t += sizes[i] + gap }
  }
  return out
}

/** A path through points with rounded corners. */
function rounded(pts: [number, number][], r: number) {
  let d = `M${pts[0][0]},${pts[0][1]}`
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1], [x, y] = pts[i], [nx, ny] = pts[i + 1]
    const a = Math.min(r, Math.hypot(x - px, y - py) / 2), b = Math.min(r, Math.hypot(nx - x, ny - y) / 2)
    const ux = Math.sign(x - px), uy = Math.sign(y - py), vx = Math.sign(nx - x), vy = Math.sign(ny - y)
    d += ` L${x - ux * a},${y - uy * a} Q${x},${y} ${x + vx * b},${y + vy * b}`
  }
  const [lx, ly] = pts[pts.length - 1]
  return `${d} L${lx},${ly}`
}

/**
 * The layout, from the measured sizes. Worked on two axes: u runs along the ranks (across: x, down: y), v across
 * them. Ranks sit one after the other, each gap as wide as the words on its arrows; inside a rank, blocks are packed
 * as near their neighbours as they can (a chain stays straight, a parent sits in the middle of its children).
 */
export function layout(d: Diagram, rows: string[][], dir: Dir, sizes: Map<string, Size>, words: Map<number, Size>, room: number, big: boolean): Plan {
  const k = big ? 1.15 : 1
  const gap = 14 * k, rankGap = 40 * k, pad = 14 * k, setPad = 12 * k, laneGap = 14 * k, tip = 7, half = 4.5
  const along = (s: Size) => (dir === 'right' ? s.w : s.h), across = (s: Size) => (dir === 'right' ? s.h : s.w)
  const rankOf = new Map(rows.flatMap((r, i) => r.map((id) => [id, i] as const)))
  const edges = d.edges.map((e, i) => ({ e, i })).filter(({ e }) => e.from !== e.to && rankOf.has(e.from) && rankOf.has(e.to))
  const key = (ids: string[]) => ids.slice().sort().join('\n')
  const parents = (id: string) => key(edges.filter(({ e }) => e.to === id).map(({ e }) => e.from))
  const children = (id: string) => key(edges.filter(({ e }) => e.from === id).map(({ e }) => e.to))
  const words1 = (ids: string[]) => new Set(edges.filter(({ e }) => ids.includes(e.from) || ids.includes(e.to)).map(({ e }) => e.label ?? '')).size <= 1

  // Each rank: its blocks, or one compact set when a row of siblings would not fit across (down only).
  type Item = { id: string; ids: string[]; s: Size; cells?: Map<string, Rect> }
  const items: Item[][] = rows.map((row, r) => {
    const own = row.map((id) => ({ id, ids: [id], s: sizes.get(id) ?? { w: 0, h: 0 } }))
    if (dir !== 'down' || row.length < 2) return own
    const width = own.reduce((a, x) => a + x.s.w, 0) + gap * (row.length - 1)
    const same = row.every((id) => parents(id) === parents(row[0]) && children(id) === children(row[0])) && words1(row)
    if (width <= room || !same) return own
    const cw = Math.max(...own.map((x) => x.s.w))
    let cols = row.length
    while (cols > 1 && cols * cw + (cols - 1) * gap + 2 * setPad > room) cols--
    const lines = Math.ceil(row.length / cols)
    cols = Math.ceil(row.length / lines)
    const heights = Array.from({ length: lines }, (_, l) => Math.max(...own.slice(l * cols, l * cols + cols).map((x) => x.s.h)))
    const cells = new Map<string, Rect>()
    own.forEach((x, j) => {
      const c = j % cols, l = Math.floor(j / cols)
      cells.set(x.id, { x: setPad + c * (cw + gap), y: setPad + heights.slice(0, l).reduce((a, h) => a + h + gap, 0), w: cw, h: heights[l] })
    })
    return [{ id: `set:${r}`, ids: row, s: { w: cols * cw + (cols - 1) * gap + 2 * setPad, h: heights.reduce((a, h) => a + h, 0) + (lines - 1) * gap + 2 * setPad }, cells }]
  })
  const itemOf = new Map(items.flatMap((row) => row.flatMap((it) => it.ids.map((id) => [id, it] as const))))

  // The arrows that are drawn: one per pair of items (a fan into a set is one arrow).
  const seen = new Set<string>()
  const drawn = edges.filter(({ e }) => {
    const a = itemOf.get(e.from)!, b = itemOf.get(e.to)!
    const id = `${a.id}>${b.id}`
    if (a === b || seen.has(id)) return false
    seen.add(id)
    return true
  })
  const back = (e: DEdge) => rankOf.get(e.to)! <= rankOf.get(e.from)!

  // Thickness of each rank along u; across a rank, blocks share it (a column of equal widths, a row of equal heights).
  const thick = items.map((row) => Math.max(0, ...row.map((it) => along(it.s))))
  // Each gap: as wide as the words that sit in it.
  // (A word on an arrow sits in one gap: the one after the arrow's start, or for a loop back, the one after its end.)
  const band = (e: DEdge) => (back(e) ? rankOf.get(e.to)! : rankOf.get(e.from)!)
  const gaps = rows.slice(0, -1).map((_, r) => Math.max(rankGap, ...drawn.filter(({ e, i }) => band(e) === r && e.label && words.has(i)).map(({ i }) => along(words.get(i)!) + 2 * pad)))
  const u0: number[] = []
  rows.forEach((_, r) => { u0[r] = r ? u0[r - 1] + thick[r - 1] + gaps[r - 1] : 0 })

  // Across: packed as near their neighbours as they can be (down, then up, then down again).
  const vc = new Map<Item, number>()
  const place = (row: Item[], want: (it: Item) => number) => {
    const c = pack(row.map((it) => across(it.s)), row.map(want), gap)
    row.forEach((it, j) => vc.set(it, c[j]))
  }
  items.forEach((row) => place(row, () => 0))
  const fwd = drawn.filter(({ e }) => !back(e))
  const mean = (xs: number[], or: number) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : or)
  const sweep = (down: boolean) => {
    const order = items.map((_, r) => r)
    if (!down) order.reverse()
    for (const r of order.slice(1)) {
      place(items[r], (it) => mean(fwd.filter(({ e }) => (down ? itemOf.get(e.to) === it : itemOf.get(e.from) === it)).map(({ e }) => vc.get(itemOf.get(down ? e.from : e.to)!)!), vc.get(it)!))
    }
  }
  sweep(true); sweep(false); sweep(true)

  // Boxes in u/v.
  type B = { u: number; v: number; U: number; V: number }
  const box = new Map<Item, B>()
  items.forEach((row, r) => row.forEach((it) => {
    const a = it.cells ? along(it.s) : thick[r], c = across(it.s), u = u0[r] + (thick[r] - a) / 2, v = vc.get(it)! - c / 2
    box.set(it, { u, v, U: u + a, V: v + c })
  }))

  // Words on forward arrows: in their gap, as near the arrow's middle as they can be without touching each other.
  const word = new Map<number, B>()
  const wordBand = new Map<number, number>()
  rows.slice(0, -1).forEach((_, r) => {
    const here = fwd.filter(({ e, i }) => rankOf.get(e.from) === r && e.label && words.has(i))
    const want = here.map(({ e }) => (vc.get(itemOf.get(e.from)!)! + vc.get(itemOf.get(e.to)!)!) / 2)
    const order = here.map((_, j) => j).sort((a, b) => want[a] - want[b])
    const c = pack(order.map((j) => across(words.get(here[j].i)!)), order.map((j) => want[j]), 6)
    const um = u0[r] + thick[r] + gaps[r] / 2
    order.forEach((j, n) => {
      const s = words.get(here[j].i)!
      word.set(here[j].i, { u: um - along(s) / 2, v: c[n] - across(s) / 2, U: um + along(s) / 2, V: c[n] + across(s) / 2 })
      wordBand.set(here[j].i, r)
    })
  })

  // Loops back: each in its own lane just outside the blocks it passes, on the side its two ends reach without
  // crossing a block. Its words sit on the lane in the gap after its end, the other words of that gap moved aside.
  const lanes: { a: B; b: B; side: -1 | 1; L: number; e: DEdge }[] = []
  for (const { e, i } of drawn.filter(({ e }) => back(e))) {
    const A = itemOf.get(e.from)!, Bi = itemOf.get(e.to)!
    const r0 = rankOf.get(e.to)!, r1 = rankOf.get(e.from)!
    const ra = items[r1], rb = items[r0]
    const first = ra[0] === A && rb[0] === Bi, last = ra[ra.length - 1] === A && rb[rb.length - 1] === Bi
    const side: -1 | 1 = first && !last ? -1 : 1
    // What the lane must clear: the blocks of the ranks it spans, words in the gaps it crosses, earlier lanes.
    const near: B[] = items.slice(r0, r1 + 1).flat().map((it) => box.get(it)!)
    const said = !!(e.label && words.has(i))
    for (const [j, w] of word) { const g = wordBand.get(j)!; if ((g > r0 && g < r1) || (g === r0 && (!said || back(d.edges[j])))) near.push(w) }
    for (const l of lanes) if (l.side === side) near.push({ u: 0, U: 0, v: l.L, V: l.L })
    const L = side < 0 ? Math.min(...near.map((x) => x.v)) - laneGap : Math.max(...near.map((x) => x.V)) + laneGap
    lanes.push({ a: box.get(A)!, b: box.get(Bi)!, side, L, e })
    const s = said ? words.get(i)! : null
    if (!s) continue
    const um = u0[r0] + thick[r0] + gaps[r0] / 2
    const w: B = { u: um - along(s) / 2, v: L - across(s) / 2, U: um + along(s) / 2, V: L + across(s) / 2 }
    // The other words of that gap, moved aside as one block if this one would touch them.
    const others = [...word].filter(([j]) => wordBand.get(j) === r0 && !back(d.edges[j])).map(([, x]) => x)
    if (others.length) {
      const shift = side < 0 ? Math.max(0, w.V + 6 - Math.min(...others.map((x) => x.v))) : Math.min(0, w.v - 6 - Math.max(...others.map((x) => x.V)))
      for (const x of others) { x.v += shift; x.V += shift }
    }
    word.set(i, w)
    wordBand.set(i, r0)
  }
  const lo = Math.min(0, ...[...box.values(), ...word.values()].map((b) => b.v), ...lanes.map((l) => l.L))
  const hi = Math.max(0, ...[...box.values(), ...word.values()].map((b) => b.V), ...lanes.map((l) => l.L))

  // Everything to x/y, from a small margin.
  const all = [...box.values(), ...word.values()]
  const uMin = Math.min(0, ...all.map((b) => b.u)), vMin = Math.min(lo, ...all.map((b) => b.v))
  const uMax = Math.max(0, ...all.map((b) => b.U)), vMax = Math.max(hi, ...all.map((b) => b.V))
  const m = 6
  const xy = (u: number, v: number): [number, number] => (dir === 'right' ? [u - uMin + m, v - vMin + m] : [v - vMin + m, u - uMin + m])
  const rect = (b: B): Rect => { const [x1, y1] = xy(b.u, b.v), [x2, y2] = xy(b.U, b.V); return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) } }
  const P = (u: number, v: number) => xy(u, v).join(',')

  const nodes = new Map<string, Rect>()
  const sets: Plan['sets'] = []
  items.forEach((row, r) => row.forEach((it) => {
    const R = rect(box.get(it)!)
    if (!it.cells) { nodes.set(it.id, R); return }
    sets.push({ rank: r, r: R })
    for (const [id, c] of it.cells) nodes.set(id, { x: R.x + c.x, y: R.y + c.y, w: c.w, h: c.h })
  }))
  const labels = new Map<number, Rect>()
  for (const [i, b] of word) labels.set(i, rect(b))

  const lines: Line[] = []
  const heads = new Set<string>()
  for (const { e, i } of fwd) {
    const a = box.get(itemOf.get(e.from)!)!, b = box.get(itemOf.get(e.to)!)!
    const s: [number, number] = [a.U, (a.v + a.V) / 2], t: [number, number] = [b.u - tip, (b.v + b.V) / 2]
    const w = word.get(i)
    let path: string
    if (w) {
      const c: [number, number] = [(w.u + w.U) / 2, (w.v + w.V) / 2]
      const m1 = (c[0] - s[0]) / 2, m2 = (t[0] - c[0]) / 2
      path = `M${P(...s)} C${P(s[0] + m1, s[1])} ${P(c[0] - m1, c[1])} ${P(...c)} C${P(c[0] + m2, c[1])} ${P(t[0] - m2, t[1])} ${P(...t)}`
    } else {
      const mm = (t[0] - s[0]) * 0.55
      path = `M${P(...s)} C${P(s[0] + mm, s[1])} ${P(t[0] - mm, t[1])} ${P(...t)}`
    }
    let head = `M${P(t[0], t[1] - half)} L${P(t[0], t[1] + half)} L${P(b.u, t[1])} Z`
    if (heads.has(head)) head = ''
    heads.add(head)
    const tail = e.both ? `M${P(s[0] + tip, s[1] - half)} L${P(s[0] + tip, s[1] + half)} L${P(...s)} Z` : undefined
    lines.push({ d: path, head, tail, dashed: e.dashed, thick: e.thick, i: rankOf.get(e.from)! })
  }
  for (const { a, b, side, L, e } of lanes) {
    const ua = (a.u + a.U) / 2, ub = (b.u + b.U) / 2
    const va = side < 0 ? a.v : a.V, vb = side < 0 ? b.v : b.V
    const end = vb + side * tip
    const pts = [[ua, va], [ua, L], [ub, L], [ub, end]].map(([u, v]) => xy(u, v))
    const head = `M${P(ub - half, end)} L${P(ub + half, end)} L${P(ub, vb)} Z`
    lines.push({ d: rounded(pts, 12), head, dashed: e.dashed, thick: e.thick, i: rankOf.get(e.from)! })
  }

  const [W, H] = dir === 'right' ? [uMax - uMin + 2 * m, vMax - vMin + 2 * m] : [vMax - vMin + 2 * m, uMax - uMin + 2 * m]
  return { dir, W, H, nodes, sets, labels, lines, ranks: rankOf }
}

function Drawing({ d, big = false }: { d: Diagram; big?: boolean }) {
  const mask = useId().replace(/:/g, '')
  const fit = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(0)
  const [fonts, setFonts] = useState(0)
  const [plan, setPlan] = useState<{ key: string; p: Plan; scale: number } | null>(null)
  const [phase, setPhase] = useState<'still' | 'wait' | 'play'>(() => (reduced() ? 'still' : big ? 'play' : typeof IntersectionObserver === 'function' ? 'wait' : 'still'))
  const rows = useMemo(() => ranks(d), [d])
  const rankOf = useMemo(() => new Map(rows.flatMap((r, i) => r.map((id) => [id, i] as const))), [rows])
  const role = (id: string) => {
    const into = d.edges.some((e) => e.to === id && e.from !== id), out = d.edges.some((e) => e.from === id && e.to !== id)
    return into && out ? '' : out ? 'start' : into ? 'end' : ''
  }
  const w = room || 640
  // Blocks wrap at a width that lets two sit side by side in a folded set (alone on their rank, wider); words on
  // arrows a little narrower.
  const nmax = Math.round(Math.max(120, Math.min(big ? 260 : 220, (w - 2 * 12 - 14 - 12) / 2)))
  const nwide = Math.round(Math.max(nmax, Math.min(big ? 340 : 280, w * 0.68)))
  const lmax = Math.round(Math.max(100, Math.min(big ? 200 : 170, w * 0.36)))
  const solo = new Set(rows.filter((r) => r.length === 1).flat())
  const key = `${w}|${big}|${fonts}`
  const live = plan && plan.key === key ? plan : null

  // The width it has (the scroller around it), the fonts once loaded, and the first time it is seen: then it plays.
  useLayoutEffect(() => {
    const el = fit.current?.parentElement
    if (!el) return
    const measure = () => setRoom(Math.floor(el.clientWidth))
    measure()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    let io: IntersectionObserver | null = null
    if (phase === 'wait') {
      io = new IntersectionObserver((seen) => { if (seen.some((s) => s.isIntersecting)) { setPhase('play'); io?.disconnect() } }, { threshold: 0.01 })
      io.observe(el)
    }
    return () => { ro?.disconnect(); io?.disconnect() }
  }, [phase])
  useLayoutEffect(() => {
    let on = true
    document.fonts?.ready.then(() => { if (on) setFonts((f) => f + 1) })
    return () => { on = false }
  }, [])

  // Measure every block and every word with the real font, then lay out around them: across or down, whichever
  // needs the least shrinking for this width (the author's way when both fit).
  useLayoutEffect(() => {
    const el = host.current
    if (!el || live) return
    const sizes = new Map<string, Size>(), words = new Map<number, Size>()
    el.querySelectorAll<HTMLElement>('[data-node]').forEach((n) => sizes.set(n.dataset.node!, { w: n.offsetWidth + 1, h: n.offsetHeight + 1 }))
    el.querySelectorAll<HTMLElement>('[data-label]').forEach((n) => words.set(Number(n.dataset.label), { w: n.offsetWidth + 1, h: n.offsetHeight + 1 }))
    // Protect the smallest text (14 px details and connector labels), not just the bold node names.
    const min = 13 / 14
    const tries = ([d.dir, d.dir === 'right' ? 'down' : 'right'] as Dir[]).map((dir) => {
      const p = layout(d, rows, dir, sizes, words, w - 4, big)
      return { p, scale: Math.min(1, (w - 2) / Math.max(1, p.W)) }
    })
    const best = tries[0].scale >= 1 || tries[0].scale >= tries[1].scale - 0.02 ? tries[0] : tries[1]
    setPlan({ key, p: best.p, scale: Math.max(min, best.scale) })
  })

  const p = live?.p, s = live?.scale ?? 1
  return (
    <div ref={fit} className="dg-fit" style={p ? { width: Math.ceil(p.W * s), height: Math.ceil(p.H * s) } : undefined}>
      <div
        ref={host}
        className={`dg dg-${p?.dir ?? d.dir} dg-${phase} ${big ? 'dg-big' : ''} ${p ? '' : 'dg-measure'}`}
        style={{ '--nmax': `${nmax}px`, '--nwide': `${nwide}px`, '--lmax': `${lmax}px`, ...(p ? { width: p.W, height: p.H, transform: s < 1 ? `scale(${s})` : undefined } : {}) } as CSSProperties}
      >
        <svg className="dg-lines" aria-hidden width={p?.W ?? 0} height={p?.H ?? 0}>
          <defs>
            <mask id={mask} maskUnits="userSpaceOnUse" x={0} y={0} width={p?.W ?? 0} height={p?.H ?? 0}>
              <rect width={p?.W ?? 0} height={p?.H ?? 0} fill="white" />
              {p && [...p.labels].map(([i, r]) => <rect key={i} x={r.x - 3} y={r.y - 3} width={r.w + 6} height={r.h + 6} fill="black" />)}
            </mask>
          </defs>
          <g mask={`url(#${mask})`}>
            {p?.lines.map((l, k) => (
              <g key={k} style={{ '--i': Math.min(l.i, 5) } as CSSProperties} className={`dg-edge ${l.dashed ? 'dashed' : ''} ${l.thick ? 'thick' : ''}`}>
                <path className="dg-line" d={l.d} pathLength={1} />
                {l.head && <path className="dg-head" d={l.head} />}
                {l.tail && <path className="dg-head" d={l.tail} />}
              </g>
            ))}
          </g>
        </svg>
        {d.nodes.map((n) => {
          const r = p?.nodes.get(n.id)
          return (
            <span key={n.id} data-node={n.id} className={`dg-node ${n.shape} ${role(n.id)} ${solo.has(n.id) ? 'solo' : ''}`} style={{ '--i': Math.min(rankOf.get(n.id) ?? 0, 5), ...(r ? { left: r.x, top: r.y, width: r.w, height: r.h } : {}) } as CSSProperties}>
              <b>{tie(n.label)}</b>
              {n.sub && <small>{tie(n.sub)}</small>}
            </span>
          )
        })}
        {d.edges.map((e, i) => {
          if (!e.label || e.from === e.to) return null
          const r = p?.labels.get(i)
          if (p && !r) return null
          return (
            <span key={i} data-label={i} className="dg-label" style={{ '--i': Math.min(rankOf.get(e.from) ?? 0, 5), ...(r ? { left: r.x, top: r.y, width: r.w, height: r.h } : {}) } as CSSProperties}>
              {tie(e.label)}
            </span>
          )
        })}
      </div>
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
  const dialog = useRef<HTMLDivElement>(null)
  const title = d?.title ?? steps?.title
  // Full screen keeps the colours of the band the message sits on (its --c, read where the card is).
  const open = () => {
    const cs = self.current ? getComputedStyle(self.current) : null
    setFull({ '--dg-c': cs?.getPropertyValue('--dg-c').trim() || undefined, color: cs?.color } as CSSProperties)
  }
  useEffect(() => {
    if (!full) return
    const before = document.activeElement as HTMLElement | null
    dialog.current?.querySelector<HTMLButtonElement>('.dg-close')?.focus()
    return () => before?.focus()
  }, [full])
  const sourceButton = source && (
    <button type="button" className="link dg-src living lk-look" aria-expanded={showSource} onClick={(e) => { e.stopPropagation(); setShowSource((v) => !v) }}>
      {t.diagramSource}
    </button>
  )
  const sourceCode = source && showSource && (
    <div className="md-code dg-code">
      <pre className="code mono small">{source}</pre>
      <CopyButton text={source} />
    </div>
  )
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
          {sourceButton}
          {d && <button type="button" className="link dg-expand living lk-look" onClick={(e) => { e.stopPropagation(); open() }}>{t.diagramFull}</button>}
        </div>
      )}
      {!full && sourceCode}
      {full && d && createPortal(
        <div ref={dialog} className="dg-full" role="dialog" aria-modal aria-label={title || t.diagramFull} style={full} onClick={() => setFull(null)} onKeyDown={(e) => {
          if (e.key === 'Escape') { e.stopPropagation(); setFull(null) }
          if (e.key === 'Tab') {
            const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button')].filter((b) => !b.disabled)
            const first = buttons[0], last = buttons.at(-1)
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus() }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus() }
          }
        }}>
          <div className="dg-full-head">
            {title ? <span className="dg-title">{title}</span> : <span />}
            <div className="dg-full-actions">
              {sourceButton}
              <button type="button" className="link dg-close" onClick={() => setFull(null)}>{t.diagramClose}</button>
            </div>
          </div>
          <div className="dg-full-in" onClick={(e) => e.stopPropagation()}><div className="dg-scroll"><Drawing d={d} big /></div>{sourceCode}</div>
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
