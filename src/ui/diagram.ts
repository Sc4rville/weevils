/**
 * Small diagrams in a conversation, drawn natively (src/ui/diagram-view.tsx): a mermaid flowchart (what agents
 * actually write: nodes, labels, shapes, arrows with labels, « A & B --> C » chains) or a plain flow line
 * « A → B → C ». No mermaid library: it weighs more than the whole app, and a thread only needs boxes and arrows.
 * Whatever can't be drawn still never shows as raw code: diagramSteps() reads its parts as a list of steps.
 */
export type Shape = 'box' | 'round' | 'decision'
export interface DNode { id: string; label: string; sub?: string; shape: Shape }
export interface DEdge { from: string; to: string; label?: string; dashed?: boolean; thick?: boolean; both?: boolean }
export interface Diagram { dir: 'down' | 'right'; nodes: DNode[]; edges: DEdge[]; title?: string }

const MAX_NODES = 40
const clean = (s: string) =>
  s.replace(/^\s*["'`]+|["'`]+\s*$/g, '').replace(/#quot;/g, '"').replace(/#amp;/g, '&').replace(/#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\*\*|__|`/g, '').replace(/<\/?(?:b|i|u|em|strong|small|span)[^>]*>/gi, '').replace(/\s+/g, ' ').trim()

/** « Linux : Ubuntu, Fedora » or « Linux<br>Ubuntu, Fedora »: a name, then what it holds, set smaller under it. */
function label(raw: string): Pick<DNode, 'label' | 'sub'> {
  const [head, ...rest] = raw.split(/<br\s*\/?>|\\n/i).map(clean).filter(Boolean)
  if (rest.length) return { label: head ?? '', sub: rest.join(' ') }
  const t = head ?? ''
  const m = /^([^:]{2,30}?)\s*:\s+(\S.*)$/.exec(t)
  return m && !/https?$/i.test(m[1]) ? { label: m[1], sub: m[2] } : { label: t }
}

// Shapes: opener, closer, what it reads as. Longest openers first.
const SHAPES: [string, string | RegExp, Shape][] = [
  ['(((', ')))', 'round'], ['((', '))', 'round'], ['([', '])', 'round'], ['[(', ')]', 'box'], ['[[', ']]', 'box'],
  ['[/', /[/\\]\]/, 'box'], ['[\\', /[/\\]\]/, 'box'], ['{{', '}}', 'decision'], ['[', ']', 'box'], ['(', ')', 'round'],
  ['{', '}', 'decision'], ['>', ']', 'box'],
]
const ID = /^\s*([A-Za-z0-9_À-￿](?:[\wÀ-￿]|-(?![-.>=]))*)/

/** One node reference at the start of src: its id, and what is left after it (shape, label, classes). */
function node(src: string, nodes: Map<string, DNode>): [string, string] | null {
  const m = ID.exec(src)
  if (!m) return null
  const id = m[1]
  let rest = src.slice(m[0].length)
  let found: { raw: string; shape: Shape } | null = null
  const meta = /^@\{([^}]*)\}/.exec(rest)
  if (meta) {
    const l = /label:\s*"([^"]*)"/.exec(meta[1])
    if (l) found = { raw: l[1], shape: /shape:\s*(?:rounded|stadium|circle|circ|pill)/.test(meta[1]) ? 'round' : /shape:\s*(?:diam|diamond|decision|hex)/.test(meta[1]) ? 'decision' : 'box' }
    rest = rest.slice(meta[0].length)
  } else {
    for (const [open, close, shape] of SHAPES) {
      if (!rest.startsWith(open)) continue
      let body = rest.slice(open.length)
      let raw: string
      const q = /^\s*"([^"]*)"\s*/.exec(body)
      if (q) { raw = q[1]; body = body.slice(q[0].length) }
      const at = typeof close === 'string' ? (q ? (body.startsWith(close) ? 0 : -1) : body.indexOf(close)) : (q ? (close.exec(body)?.index === 0 ? 0 : -1) : close.exec(body)?.index ?? -1)
      if (at < 0) return null
      if (!q) raw = body.slice(0, at)
      const len = typeof close === 'string' ? close.length : 2
      found = { raw: raw!, shape }
      rest = body.slice(at + len)
      break
    }
  }
  rest = rest.replace(/^(?::::[\w-]+)+/, '')
  const known = nodes.get(id)
  const l = found ? label(found.raw) : null
  if (!known) nodes.set(id, { id, ...(l && l.label ? l : { label: id }), shape: found?.shape ?? 'box' })
  else if (found) { Object.assign(known, l && l.label ? l : { label: id }, { shape: found.shape }); if (!l?.sub) delete known.sub }
  return [id, rest]
}

/** « A & B & C »: one or more nodes. */
function group(src: string, nodes: Map<string, DNode>): [string[], string] | null {
  const ids: string[] = []
  let rest = src
  for (;;) {
    const n = node(rest, nodes)
    if (!n) return null
    ids.push(n[0])
    const amp = /^\s*&\s*/.exec(n[1])
    if (!amp) return [ids, n[1]]
    rest = n[1].slice(amp[0].length)
  }
}

// An arrow with its words in the middle: -- yes -->, == big ==>, -. maybe .->
const TEXT_ARROW = /^\s*(<?)(--|==|-\.)\s+([^\s|].*?)\s+(-{2,}[>ox]?|={2,}[>ox]?|\.-+[>ox]?)(?=\s|[\w"(À-￿])/
// A bare arrow, words after it between bars: -->, --->, ---, ==>, -.->, --o, ~~~, <-->, -->|yes|
const ARROW = /^\s*(<?)(-{2,}>|={2,}>|-\.+->|-{2,}[ox](?![\w])|={2,}[ox](?![\w])|-{3,}|={3,}|-\.+-|~{3,})(?:\s*\|([^|]*)\|)?/
const SKIP = /^(subgraph|end|style|classDef|class|linkStyle|click|direction|accTitle|accDescr|title)\b/i

/** Lines of a chart, split on new lines and on « ; » outside labels and quotes. */
function statements(code: string): string[] {
  const out: string[] = []
  let cur = '', depth = 0, quote = false
  for (const ch of code) {
    if (ch === '"') quote = !quote
    else if (!quote && '[({'.includes(ch)) depth++
    else if (!quote && '])}'.includes(ch)) depth = Math.max(0, depth - 1)
    if (ch === '\n' || (ch === ';' && !quote && depth === 0)) { out.push(cur); cur = ''; depth = 0; quote = false; continue }
    cur += ch
  }
  out.push(cur)
  return out.map((l) => l.replace(/%%.*$/, '').trim()).filter(Boolean)
}

function frontTitle(code: string): [string, string] {
  const fm = /^\s*---\s*\n([\s\S]*?)\n---\s*\n/.exec(code)
  if (!fm) return ['', code]
  return [clean((/^title:\s*(.+)$/m.exec(fm[1]) ?? [])[1] ?? ''), code.slice(fm[0].length)]
}

/** A mermaid flowchart (graph / flowchart, any direction), or null when it is something else or can't be read. */
export function mermaidFlow(code: string): Diagram | null {
  const [title, body] = frontTitle(code.replace(/\r/g, ''))
  const lines = statements(body)
  const head = /^(?:graph|flowchart)(?:\s+(TD|TB|BT|LR|RL))?\s*$/i.exec(lines[0] ?? '')
  if (!head) return null
  const nodes = new Map<string, DNode>()
  const edges: DEdge[] = []
  let missed = 0
  const seen = new Set<string>()
  for (const line of lines.slice(1)) {
    if (SKIP.test(line)) continue
    // A line is read whole or not at all: half a line would draw a wrong arrow.
    const local = new Map([...nodes].map(([k, v]) => [k, { ...v }]))
    const add: DEdge[] = []
    const ok = (() => {
      const first = group(line, local)
      if (!first) return false
      let [from, rest] = first
      while (rest.trim()) {
        const t = TEXT_ARROW.exec(rest)
        const a = t ?? ARROW.exec(rest)
        if (!a) return false
        const op = t ? `${t[2]}${t[4]}` : a[2]
        const words = clean((t ? t[3] : a[3]) ?? '')
        const next = group(rest.slice(a[0].length), local)
        if (!next) return false
        if (!op.startsWith('~')) {
          for (const f of from) for (const to of next[0]) {
            add.push({ from: f, to, ...(words ? { label: words } : {}), ...(op.includes('.') ? { dashed: true } : {}), ...(op.includes('=') ? { thick: true } : {}), ...(a[1] && /[>ox]$/.test(op) ? { both: true } : {}) })
          }
        }
        ;[from, rest] = next
      }
      return true
    })()
    if (!ok) { missed++; continue }
    for (const [k, v] of local) nodes.set(k, v)
    for (const e of add) {
      const key = `${e.from}>${e.to}>${e.label ?? ''}`
      if (!seen.has(key)) { seen.add(key); edges.push(e) }
    }
  }
  const read = lines.length - 1
  if (!nodes.size || nodes.size > MAX_NODES || (missed && missed * 4 > read)) return null
  return { dir: /LR|RL/i.test(head[1] ?? '') ? 'right' : 'down', nodes: [...nodes.values()], edges, ...(title ? { title } : {}) }
}

export interface Steps { title?: string; kind: string; steps: { label: string; sub?: string }[] }

/**
 * A diagram that can't be drawn (a sequence, a mind map, a chart with a typo), read as its steps in order: the words
 * inside its boxes, or « who → whom: what » for a sequence. Never the raw source.
 */
export function diagramSteps(code: string): Steps {
  const [title, body] = frontTitle(code.replace(/\r/g, ''))
  const lines = statements(body)
  const kind = (/^([A-Za-z-]+)/.exec(lines[0] ?? '')?.[1] ?? '').toLowerCase()
  const steps: Steps['steps'] = []
  const push = (s: { label: string; sub?: string }) => { if (s.label && !steps.some((x) => x.label === s.label && x.sub === s.sub)) steps.push(s) }
  if (/^sequencediagram$/i.test(kind)) {
    const alias = new Map<string, string>()
    for (const l of lines.slice(1)) {
      const p = /^(?:participant|actor)\s+(\S+)(?:\s+as\s+(.+))?$/i.exec(l)
      if (p) { alias.set(p[1], clean(p[2] ?? p[1])); continue }
      const m = /^([^-:>]+?)\s*(?:-{1,2}>>|-{1,2}>|-{1,2}[x)])[+-]?\s*([^:]+?)\s*:\s*(.+)$/.exec(l)
      if (m) push({ label: clean(m[3]), sub: `${alias.get(m[1].trim()) ?? clean(m[1])} → ${alias.get(m[2].trim()) ?? clean(m[2])}` })
      const n = /^note\s+\w+(?:\s+of)?\s+[^:]+:\s*(.+)$/i.exec(l)
      if (n) push({ label: clean(n[1]) })
    }
  } else {
    const tmp = new Map<string, DNode>()
    const charted = /^(?:graph|flowchart)$/i.test(kind)
    for (const l of lines.slice(1)) {
      if (/^(subgraph|end|style|classDef|class|linkStyle|click|direction|accTitle|accDescr|dateFormat|axisFormat|title|section|showData)\b/i.test(l)) continue
      // Boxes with words (A[...], B(...), C{...}): the words, in order.
      const boxed: DNode[] = []
      for (const m of l.matchAll(/([A-Za-z0-9_À-￿][\w-]*)\s*(?=\(|\[|\{|>[^>]|@\{)/g)) {
        if (m.index && /[\w"-]/.test(l[m.index - 1] ?? '') && l[m.index - 1] !== '-') continue
        const r = node(l.slice(m.index), tmp)
        if (r) boxed.push(tmp.get(r[0])!)
      }
      if (boxed.length) { boxed.forEach((n) => push({ label: n.label, ...(n.sub ? { sub: n.sub } : {}) })); continue }
      const quoted = [...l.matchAll(/"([^"]+)"/g)].map((q) => q[1])
      if (quoted.length) { quoted.forEach((q) => push(label(q))); continue }
      if (charted) continue
      // A state, a class, a task, a branch of a mind map: the names around the arrows, or the words before « : ».
      for (const part of l.split(/\s*(?:<?-{1,2}[->|]?>?|\.\.>|[|}o]{1,2}--[|{o]{1,2}|<\|--|--\|>|\*--|o--)\s*/)) {
        const words = clean(part.replace(/\[\*\]/g, '').split(/\s+:\s*|:\s+/)[0].replace(/^[-*+:]+\s*/, ''))
        if (/\p{L}/u.test(words)) push({ label: words })
      }
    }
  }
  return { ...(title ? { title } : {}), kind, steps: steps.slice(0, 16) }
}

const FLOW_ARROW = /\s*(?:→|->|=>|⟶)\s*/
/** « A → B → C », one chain per line (a ```flow block, or a paragraph that is only that). */
export function flowLines(text: string): Diagram | null {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  if (!lines.length) return null
  const nodes = new Map<string, DNode>()
  const edges: DEdge[] = []
  for (const line of lines) {
    const steps = line.split(FLOW_ARROW).map(clean)
    if (steps.length < 2 || steps.some((s) => !s || s.length > 48)) return null
    steps.forEach((s, i) => {
      if (!nodes.has(s)) nodes.set(s, { id: s, label: s, shape: 'box' })
      if (i) edges.push({ from: steps[i - 1], to: s })
    })
  }
  if (nodes.size > MAX_NODES) return null
  // A single short chain reads across; anything with branches reads down.
  return { dir: lines.length === 1 && nodes.size <= 3 ? 'right' : 'down', nodes: [...nodes.values()], edges }
}

/** A paragraph that is just a flow (« Phone → weevils → agent »), at least three steps: drawn, not written. */
export function flowParagraph(text: string): Diagram | null {
  if (/[*`[\]]/.test(text) || text.split(FLOW_ARROW).length < 3) return null
  return flowLines(text)
}

/**
 * Ranks for the layout: each node one rank after the longest path leading to it, loops (edges back up a path) ignored;
 * then, rank by rank, ordered by where their parents sit, so fewer arrows cross.
 */
export function ranks(d: Diagram): string[][] {
  const ids = d.nodes.map((n) => n.id)
  const outs = new Map(ids.map((i) => [i, [] as string[]]))
  for (const e of d.edges) if (e.from !== e.to) outs.get(e.from)?.push(e.to)
  const back = new Set<string>()
  const state = new Map<string, number>()
  const visit = (i: string) => {
    state.set(i, 1)
    for (const t of outs.get(i) ?? []) {
      const s = state.get(t)
      if (s === 1) back.add(`${i}>${t}`)
      else if (!s) visit(t)
    }
    state.set(i, 2)
  }
  const into = new Set(d.edges.filter((e) => e.from !== e.to).map((e) => e.to))
  for (const i of ids) if (!into.has(i) && !state.has(i)) visit(i)
  for (const i of ids) if (!state.has(i)) visit(i)
  const forward = d.edges.filter((e) => e.from !== e.to && !back.has(`${e.from}>${e.to}`))
  const rank = new Map(ids.map((i) => [i, 0]))
  for (let pass = 0; pass < ids.length; pass++) {
    let moved = false
    for (const e of forward) if (rank.get(e.to)! < rank.get(e.from)! + 1) { rank.set(e.to, rank.get(e.from)! + 1); moved = true }
    if (!moved) break
  }
  const rows: string[][] = []
  for (const i of ids) (rows[rank.get(i)!] ??= []).push(i)
  const out = rows.filter(Boolean)
  for (let k = 1; k < out.length; k++) {
    const pos = new Map(out[k - 1].map((id, j) => [id, j]))
    const bary = (id: string) => {
      const p = forward.filter((e) => e.to === id && pos.has(e.from)).map((e) => pos.get(e.from)!)
      return p.length ? p.reduce((a, b) => a + b, 0) / p.length : Infinity
    }
    const keyed = out[k].map((id, j) => ({ id, j, b: bary(id) }))
    keyed.sort((a, b) => (a.b === b.b ? a.j - b.j : a.b === Infinity ? 1 : b.b === Infinity ? -1 : a.b - b.b))
    out[k] = keyed.map((x) => x.id)
  }
  return out
}
