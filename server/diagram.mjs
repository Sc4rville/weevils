// weevils diagram: a backend result drawn as a calm, thin diagram a phone reads at a glance (docs/foryou.md).
// Input: a mermaid flowchart, the subset agents already write, plus a kind per part (`:::server`, `:::phone`…) and
// `:::new` on what changed (`==>` for a new or changed flow). Output: a PNG, one light panel (no frame of its own: For you
// and weevils compare float it with a small radius, a hairline and one soft shadow, like a before/after). On it, white
// cards with a hairline edge and a fine icon from the weevils set in one ink, thin rounded flows in grey, each label set
// beside its line where nothing else is (never on another label, a line or a card, never cut). What changed wears one
// quiet accent (teal, outside the four link colours: nothing in a diagram can be tapped): a soft tint and a fine edge on
// its cards, its flows drawn in that ink, and a small key at the foot. Always top to bottom: a phone is taller than wide.
// Rows are ordered so flows cross the least and run straight; a loop is drawn as a flow upwards, its arrow at the top.
// Uses the same playwright-core as `weevils capture` / `weevils compare`.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { browser } from './picture.mjs'

export const USAGE = 'usage: weevils diagram <in.mmd> [out.diagram.png]   (a mermaid flowchart; parts get :::phone :::machine :::server :::agent :::repo :::automation :::data :::cloud :::person :::page :::lock :::notify, what changed :::new, a removed part :::gone, a new flow ==>)'
export const MAX_NODES = 8
export const MAX_LABEL = 28

/** The parts: a weevils icon (src/ui/icons.tsx style: 24 grid, one stroke, square ends), drawn fine and in one ink. */
export const KINDS = {
  phone: { icon: 'M7 2h10v20H7zM11 18h2' },
  machine: { icon: 'M5 5h14v10H5zM2 19h20' },
  server: { icon: 'M4 3h16v7H4zM4 14h16v7H4zM8 6.5h2M8 17.5h2' },
  agent: { fill: true, icon: 'M8 2h8v2h2v2h2v16h-3v-2h-2v2h-2v-2h-2v2h-2v-2H7v2H4V6h2V4h2zM8 9v4h3V9zM13 9v4h3V9z' },
  repo: { icon: 'M6 3v18M18 3v5H6M3 21h6M15 8h6' },
  automation: { icon: 'M4 14v6h16V4H4v6M1 7l3 3 3-3' },
  data: { icon: 'M5 4h14v16H5zM5 9.3h14M5 14.7h14' },
  cloud: { icon: 'M2 19h20v-7h-4V7h-9v4H2z' },
  person: { icon: 'M9 3h6v6H9zM4 21v-8h16v8' },
  page: { icon: 'M3 4h18v16H3zM3 9h18M7 13h6' },
  lock: { icon: 'M5 11h14v10H5zM8 11V5h8v6M12 15v2' },
  notify: { icon: 'M3 4h18v12H11l-5 4v-4H3z' },
  part: { icon: 'M4 4h16v16H4z' },
}
// A part without a kind gets one from its words.
const GUESS = [
  ['phone', /\b(phone|iphone|android|app|pwa|mobile|téléphone)\b/i], ['agent', /\b(agent|claude|codex|session|weevboss|model|ai)\b/i],
  ['repo', /\b(repo|git|github|branch|commit|pr)\b/i], ['automation', /\b(automation|cron|timer|schedule|nightly|job|hook)\b/i],
  ['server', /\b(server|weevilsd|api|daemon|backend|service)\b/i], ['lock', /\b(auth|token|key|secret|allow|permission|security|login)\b/i], ['cloud', /\b(hub|cloud|remote|vps|internet)\b/i],
  ['data', /\b(data|store|file|db|database|disk|history|log|jsonl|memory|cache)\b/i], ['notify', /\b(notification|push|message|mail|alert)\b/i],
  ['machine', /\b(laptop|computer|machine|pc|mac)\b/i], ['person', /\b(you|user|people|team)\b/i], ['page', /\b(page|web|site|report)\b/i],
]
const guess = (s) => (GUESS.find(([, re]) => re.test(s)) ?? ['part'])[0]

const clean = (s) => String(s).replace(/^["'`]|["'`]$/g, '').replace(/\s+/g, ' ').trim()
const NODE = /^\s*([A-Za-z0-9_](?:\w|-(?![-.>=]))*)\s*(\(\(([^)]*)\)\)|\(\[([^\]]*)\]\)|\[\(([^)]*)\)\]|\[\[([^\]]*)\]\]|\{\{([^}]*)\}\}|\[([^\]]*)\]|\(([^)]*)\)|\{([^}]*)\})?((?::::[\w-]+)*)/
const ARROW = /^\s*(?:(--|==|-\.)\s+([^|>=-][^>]*?)\s*(-->|==>|\.->)|(-->|---|==>|===|-\.->|-\.-)(?:\s*\|([^|]*)\|)?)/

/** The flowchart → { title, nodes, edges }; throws a plain sentence when it can't be drawn well. */
export function parseDiagram(src) {
  let text = String(src).replace(/\r/g, '')
  let title = ''
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(text)
  if (fm) { title = clean((/^title:\s*(.+)$/m.exec(fm[1]) ?? [])[1] ?? ''); text = text.slice(fm[0].length) }
  const lines = text.replace(/%%.*$/gm, '').split(/\n|;/).map((l) => l.trim()).filter(Boolean)
  if (!/^(?:graph|flowchart)\b/i.test(lines[0] ?? '')) throw new Error('start with « flowchart TD » (a mermaid flowchart)')
  const nodes = new Map()
  const edges = []
  const classes = (s) => s.split(':::').filter(Boolean)
  const node = (s) => {
    const m = NODE.exec(s)
    if (!m || !m[0].trim()) return null
    const id = m[1]
    const raw = [m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10]].find((x) => x !== undefined)
    const known = nodes.get(id) ?? { id, label: id, sub: '', kind: '', state: '' }
    if (raw !== undefined) {
      const [label, ...sub] = raw.split(/<br\s*\/?>|\\n/i).map(clean)
      Object.assign(known, { label: label || id, sub: sub.join(' ') })
    }
    for (const c of classes(m[11] ?? '')) {
      if (c === 'new' || c === 'changed' || c === 'gone') known.state = c
      else if (KINDS[c]) known.kind = c
    }
    nodes.set(id, known)
    return [id, s.slice(m[0].length)]
  }
  for (const line of lines.slice(1)) {
    if (/^(subgraph|end$|style|classDef|linkStyle|click|direction)\b/i.test(line)) continue
    const cls = /^class\s+([\w,\s-]+?)\s+([\w-]+)$/i.exec(line)
    if (cls) { for (const id of cls[1].split(',')) node(`${id.trim()}:::${cls[2]}`); continue }
    const first = node(line)
    if (!first) throw new Error(`can't read « ${line} »`)
    let [from, rest] = first
    while (rest.trim()) {
      const a = ARROW.exec(rest)
      if (!a) throw new Error(`can't read « ${line} »`)
      const next = node(rest.slice(a[0].length))
      if (!next) throw new Error(`can't read « ${line} »`)
      const op = a[1] ?? a[4] ?? ''
      const label = clean(a[2] ?? a[5] ?? '')
      edges.push({ from, to: next[0], label, fresh: op.startsWith('=') || (a[3] ?? '').startsWith('='), dashed: op.includes('.') })
      ;[from, rest] = next
    }
  }
  const all = [...nodes.values()]
  if (!all.length) throw new Error('no parts to draw')
  if (all.length > MAX_NODES) throw new Error(`${all.length} parts: keep ${MAX_NODES} at most, the ones that tell the story`)
  for (const n of all) {
    if (!n.kind) n.kind = guess(`${n.id} ${n.label} ${n.sub}`)
    for (const s of [n.label, n.sub, ...edges.filter((e) => e.from === n.id).map((e) => e.label)]) {
      if (s.length > MAX_LABEL) throw new Error(`« ${s} » is too long: ${MAX_LABEL} characters at most, plain words`)
      if (/\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,}\b/i.test(s)) throw new Error(`« ${s} » has an id: say what it is in plain words`)
    }
  }
  return { title, nodes: all, edges }
}

/** Rows from the top: each part one row below the parts that lead to it (loops ignored), 3 a row at most, then every
 *  row ordered so that flows cross the least and run the most upright. */
export function rows(d) {
  const ids = d.nodes.map((n) => n.id)
  const into = new Map(ids.map((i) => [i, []]))
  const seen = new Set(), stack = new Set()
  const out = (i) => d.edges.filter((e) => e.from === i)
  const visit = (i) => {
    seen.add(i); stack.add(i)
    for (const e of out(i)) {
      if (stack.has(e.to)) continue
      into.get(e.to).push(i)
      if (!seen.has(e.to)) visit(e.to)
    }
    stack.delete(i)
  }
  // In the order the parts were written: the first one written is where the story starts, even inside a loop.
  for (const i of ids) if (!seen.has(i)) visit(i)
  const rank = new Map()
  const r = (i, guard = 0) => {
    if (rank.has(i)) return rank.get(i)
    const v = guard > ids.length ? 0 : Math.max(-1, ...into.get(i).map((p) => r(p, guard + 1))) + 1
    rank.set(i, v)
    return v
  }
  const grid = []
  for (const i of ids) (grid[r(i)] ??= []).push(i)
  // At most 3 a row: a phone is narrow. Extra parts wrap to a row of their own.
  const wrapped = grid.filter(Boolean).flatMap((row) => Array.from({ length: Math.ceil(row.length / 3) }, (_, k) => row.slice(k * 3, k * 3 + 3)))
  return untangle(d, wrapped)
}

/** Every order of every row is tried (8 parts at most): the fewest crossings first, then no flow through a card, then
 *  the straightest flows; a tie keeps the order the parts were written in. */
export function untangle(d, grid) {
  const perms = (a) => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])))
  const options = grid.map(perms)
  if (options.reduce((n, o) => n * o.length, 1) > 50000) return grid
  const rowOf = new Map(grid.flatMap((row, i) => row.map((id) => [id, i])))
  // Every flow is drawn downwards: a loop is the same line with its arrow at the top.
  const flows = d.edges.filter((e) => rowOf.get(e.from) !== rowOf.get(e.to))
    .map((e) => (rowOf.get(e.from) < rowOf.get(e.to) ? [e.from, e.to] : [e.to, e.from]))
  const cost = (pick) => {
    const x = new Map()
    pick.forEach((row) => row.forEach((id, i) => x.set(id, i - (row.length - 1) / 2)))
    const seg = flows.map(([a, b]) => ({ r1: rowOf.get(a), r2: rowOf.get(b), x1: x.get(a), x2: x.get(b) }))
    const at = (s, r) => s.x1 + ((s.x2 - s.x1) * (r - s.r1)) / (s.r2 - s.r1)
    let crossings = 0, through = 0, slant = 0
    for (let i = 0; i < seg.length; i++) {
      slant += Math.abs(seg[i].x2 - seg[i].x1)
      for (let r = seg[i].r1 + 1; r < seg[i].r2; r++) if (pick[r].some((_, j) => Math.abs(j - (pick[r].length - 1) / 2 - at(seg[i], r)) < 0.4)) through++
      for (let j = i + 1; j < seg.length; j++) {
        const lo = Math.max(seg[i].r1, seg[j].r1), hi = Math.min(seg[i].r2, seg[j].r2)
        if (lo >= hi) continue
        if ((at(seg[i], lo) - at(seg[j], lo)) * (at(seg[i], hi) - at(seg[j], hi)) < 0) crossings++
      }
    }
    return crossings * 1000 + through * 100 + slant
  }
  let best = grid, low = Infinity
  const walk = (k, pick) => {
    if (k === options.length) { const c = cost(pick); if (c < low) { low = c; best = pick.slice() } return }
    for (const o of options[k]) { pick.push(o); walk(k + 1, pick); pick.pop() }
  }
  walk(0, [])
  return best
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
/** The palette: one panel, white cards, graphite ink, grey flows, and one accent for what changed (OKLCH hue ≈ 192, clear
 *  of the four link hues in shared/link-colors.ts). */
export const PALETTE = { panel: '#f7f7f5', card: '#ffffff', ink: '#18181b', sub: '#6b6b73', line: '#a3a3ab', label: '#4f4f57', icon: '#4f4f57', tile: '#f1f1ee', accent: '#0f8b8d', tint: '#f2f9f9' }
/** The key at the foot, in the app's language (WEEVILS_LANG, or --lang from weevils compare). */
// i18n-ignore: the words drawn into the picture, both languages here
export const LEGEND = { en: { new: 'New', changed: 'Changed', both: 'New or changed', gone: 'Removed' }, fr: { new: 'Nouveau', changed: 'Modifié', both: 'Nouveau ou modifié', gone: 'Retiré' } }
export const legendFor = (lang) => LEGEND[String(lang ?? '').slice(0, 2).toLowerCase()] ?? LEGEND.en
// weevils' own type (Inter's family), shipped with the app: the same letters on every machine.
const FONT_FILE = new URL('../src/fonts/adwaita-sans-latin-normal.woff2', import.meta.url)
const FONT = fs.existsSync(FONT_FILE) ? FONT_FILE.href : ''
/** The geometry, in CSS pixels (the picture is shot at 3×). */
export const GEOM = { content: 344, pad: 24, gapX: 14, gap: 44 }

/** Two flows between the same two parts, one each way, become one line with an arrow at each end: its labels stack,
 *  each after a small arrow saying which way it goes. Labels are returned as HTML, ready for the page. */
export function twoWay(edges, grid) {
  const rowOf = new Map(grid.flatMap((r, k) => r.map((id, j) => [id, [k, j]])))
  const dir = (e) => { const [ra, ja] = rowOf.get(e.from) ?? [0, 0], [rb, jb] = rowOf.get(e.to) ?? [0, 0]; return ra < rb ? '↓' : ra > rb ? '↑' : ja < jb ? '→' : '←' }
  const out = []
  for (const e of edges) {
    const twin = out.find((m) => !m.back && m.from === e.to && m.to === e.from && e.from !== e.to)
    if (twin) { twin.back = e; twin.both = true; twin.fresh ||= e.fresh; twin.dashed &&= e.dashed; continue }
    out.push({ ...e, both: false })
  }
  for (const m of out) {
    const parts = m.back ? [m, m.back].filter((x) => x.label) : m.label ? [m] : []
    m.html = m.back ? parts.map((x) => `<span class="ln"><b class="dir">${dir(x)}</b>${esc(x.label)}</span>`).join('') : parts.map((x) => esc(x.label)).join('')
  }
  return out
}

/** The page that draws the panel: cards measured by the browser, then flows and labels placed by a small script. */
export function diagramPage(d, { lang = 'en' } = {}) {
  const grid = rows(d)
  const P = PALETTE, G = GEOM
  const words = legendFor(lang)
  const icon = (k) => `<svg viewBox="0 0 24 24" ${KINDS[k].fill ? 'fill="currentColor" fill-rule="evenodd"' : 'fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" stroke-linejoin="miter"'}><path d="${KINDS[k].icon}"/></svg>`
  const card = (n, size) => `<div class="node n${size}${n.state ? ` ${n.state}` : ''}" data-node="${esc(n.id)}">`
    + `<i class="ico">${icon(n.kind)}</i><span class="txt"><span class="label">${esc(n.label)}</span>${n.sub ? `<span class="sub">${esc(n.sub)}</span>` : ''}</span></div>`
  const byId = new Map(d.nodes.map((n) => [n.id, n]))
  const isNew = d.nodes.some((n) => n.state === 'new') || d.edges.some((e) => e.fresh)
  const isChanged = d.nodes.some((n) => n.state === 'changed')
  const keys = [
    isNew || isChanged ? `<span class="key"><i class="sw fresh"></i>${esc(isNew && isChanged ? words.both : isNew ? words.new : words.changed)}</span>` : '',
    d.nodes.some((n) => n.state === 'gone') ? `<span class="key"><i class="sw gone"></i>${esc(words.gone)}</span>` : '',
  ].join('')
  const w2 = (G.content - G.gapX) / 2, w3 = (G.content - 2 * G.gapX) / 3
  const flows = twoWay(d.edges, grid)
  const data = { grid, edges: flows.map((e) => ({ from: e.from, to: e.to, label: !!e.html, fresh: e.fresh, dashed: e.dashed, both: e.both })), G, P }
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${FONT ? `@font-face{font-family:'Adwaita Sans';src:url('${FONT}') format('woff2');font-weight:100 900}` : ''}
*{box-sizing:border-box}
body{margin:0;background:${P.panel};display:inline-block;font-family:'Adwaita Sans',Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${P.ink};-webkit-font-smoothing:antialiased;font-feature-settings:'cv11','ss01'}
.panel{background:${P.panel};padding:${G.pad + 2}px ${G.pad}px ${G.pad}px}
h1{font-size:17px;line-height:1.25;font-weight:650;letter-spacing:-.018em;margin:0 0 24px;max-width:${G.content}px}
.stage{position:relative}
svg.flows{position:absolute;left:0;top:0;overflow:visible}
.node{position:absolute;display:flex;align-items:center;gap:11px;padding:10px 14px 10px 10px;background:${P.card};border-radius:12px;box-shadow:0 0 0 1px rgb(24 24 27 / .085),0 1px 2px rgb(24 24 27 / .05),0 10px 22px -14px rgb(24 24 27 / .24)}
.n1{width:max-content;min-width:196px;max-width:292px}
.n2{width:${w2}px}
.n3{width:${w3}px;flex-direction:column;text-align:center;gap:8px;padding:12px 8px 11px}
.ico{flex:none;width:32px;height:32px;border-radius:9px;background:${P.tile};color:${P.icon};display:grid;place-items:center}
.ico svg{width:17px;height:17px;display:block}
.txt{display:flex;flex-direction:column;gap:2px;min-width:0}
.label{font-size:14.5px;line-height:1.22;font-weight:600;letter-spacing:-.011em;overflow-wrap:break-word}
.sub{font-size:12px;line-height:1.3;color:${P.sub}}
.node.new,.node.changed{background:${P.tint};box-shadow:0 0 0 1px rgb(15 139 141 / .5),0 1px 2px rgb(15 139 141 / .08),0 10px 22px -14px rgb(15 139 141 / .4)}
.node.new .ico,.node.changed .ico{background:rgb(15 139 141 / .11);color:${P.accent}}
.node.gone{background:transparent;box-shadow:none;border:1px dashed ${P.line};opacity:.6}
.lbl{position:absolute;max-width:136px;font-size:11.5px;line-height:1.3;font-weight:500;color:${P.label};letter-spacing:-.004em;white-space:normal}
.lbl.left{text-align:right}
.lbl .ln{display:flex;gap:3px}.lbl.left .ln{justify-content:flex-end}.lbl .ln+.ln{margin-top:4px}
.lbl .dir{flex:none;color:${P.line};font-weight:600}
.legend{display:flex;gap:18px;margin-top:24px;font-size:11.5px;line-height:1;color:${P.sub}}
.key{display:inline-flex;align-items:center;gap:7px}
.sw{display:block;width:16px;height:11px;border-radius:3.5px}
.sw.fresh{background:${P.tint};box-shadow:0 0 0 1px rgb(15 139 141 / .6)}
.sw.gone{border:1px dashed ${P.line}}
</style></head><body><div class="panel">
${d.title ? `<h1>${esc(d.title)}</h1>` : ''}<div class="stage">${grid.map((row) => row.map((id) => card(byId.get(id), row.length)).join('')).join('')}${flows.map((e, i) => (e.html ? `<span class="lbl" data-edge="${i}">${e.html}</span>` : '')).join('')}</div>
${keys ? `<footer class="legend">${keys}</footer>` : ''}
</div><script>
const D = ${JSON.stringify(data).replace(/</g, '\\u003c')}
document.fonts.ready.then(() => { draw(); document.body.dataset.ready = '1' })
function draw() {
  const { grid, edges, G, P } = D
  const W = G.content
  const stage = document.querySelector('.stage')
  stage.style.width = W + 'px' // labels and cards are measured at their real width
  const el = new Map([...document.querySelectorAll('.node')].map((n) => [n.dataset.node, n]))
  const lblEl = new Map([...document.querySelectorAll('.lbl')].map((n) => [Number(n.dataset.edge), n]))
  const size = new Map([...el].map(([id, n]) => [id, { w: n.offsetWidth, h: n.offsetHeight }]))
  // Each label in a few widths, its own first: a narrower one wraps onto more lines when that is what fits.
  const shapes = (n) => {
    const out = [], nat = n.getBoundingClientRect().width
    for (const w of [nat, 120, 104, 90, 76, 64, 54]) {
      if (w > nat + 0.5 || out.some((o) => Math.abs(o.w - w) < 6)) continue
      n.style.width = w + 'px'
      if (n.scrollWidth <= Math.ceil(w) + 1) out.push({ w: Math.ceil(w), h: Math.ceil(n.getBoundingClientRect().height) })
    }
    n.style.width = ''
    return out.length ? out : [{ w: Math.ceil(nat), h: Math.ceil(n.getBoundingClientRect().height) }]
  }
  const lsize = new Map([...lblEl].map(([i, n]) => [i, shapes(n)]))
  const rowOf = new Map(grid.flatMap((r, k) => r.map((id) => [id, k])))
  // Across: each row centred, a gap between cards. This never changes; only the gaps between rows grow.
  const X = new Map()
  for (const row of grid) {
    const total = row.reduce((s, id) => s + size.get(id).w, 0) + (row.length - 1) * G.gapX
    let x = (W - total) / 2
    for (const id of row) { X.set(id, { l: x, r: x + size.get(id).w, cx: x + size.get(id).w / 2 }); x += size.get(id).w + G.gapX }
  }
  // Flows, all drawn downwards (a loop: arrow at the top). Two parts of one row: under them, through the gap below.
  const flows = edges.map((e, i) => {
    if (e.from === e.to || !rowOf.has(e.from) || !rowOf.has(e.to)) return null
    const rf = rowOf.get(e.from), rt = rowOf.get(e.to)
    if (rf === rt) return { i, e, a: e.from, b: e.to, as: 'b', bs: 'b', ra: rf, rb: rf, up: false, same: true }
    return rf < rt ? { i, e, a: e.from, b: e.to, as: 'b', bs: 't', ra: rf, rb: rt, up: false } : { i, e, a: e.to, b: e.from, as: 'b', bs: 't', ra: rt, rb: rf, up: true }
  }).filter(Boolean)
  // A flow that skips rows runs down a free channel: between cards or beside them, the closest to a straight line.
  for (const f of flows) {
    if (f.same || f.rb - f.ra < 2) continue
    const mid = grid.slice(f.ra + 1, f.rb)
    const want = (X.get(f.a).cx + X.get(f.b).cx) / 2
    const cands = [want, X.get(f.a).cx, X.get(f.b).cx]
    for (const row of mid) {
      cands.push(X.get(row[0]).l - 18, X.get(row[row.length - 1]).r + 18)
      for (let k = 1; k < row.length; k++) cands.push((X.get(row[k - 1]).r + X.get(row[k]).l) / 2)
    }
    const free = (x) => mid.every((row) => row.every((id) => x < X.get(id).l - 10 || x > X.get(id).r + 10))
    f.channel = cands.filter(free).sort((p, q) => Math.abs(p - want) - Math.abs(q - want))[0]
    // A channel beside a card, with nothing between them on its row: the flow leaves or enters that card by its side.
    const beside = (id) => { const me = X.get(id), row = grid[rowOf.get(id)]; const clear = (o) => o === id || X.get(o).r < Math.min(f.channel, me.l) || X.get(o).l > Math.max(f.channel, me.r); if (f.channel < me.l - 4) return row.every(clear) ? 'l' : ''; if (f.channel > me.r + 4) return row.every(clear) ? 'r' : ''; return '' }
    f.as = beside(f.a) || 'b'; f.bs = beside(f.b) || 't'
  }
  // Ports: the flows leaving or entering one side of a card sit side by side, ordered by where they go, so they never
  // cross at the card; one flow alone between two cards that face each other runs straight.
  // Each end aims at the other card: two cards that face each other share a column, so the flow runs straight.
  const aim = (f, end) => {
    const me = X.get(f[end]), them = X.get(end === 'a' ? f.b : f.a)
    const clamp = (x) => Math.min(Math.max(x, me.l + 16), me.r - 16)
    if (f.channel !== undefined) return clamp(f.channel)
    const lo = Math.max(me.l, them.l) + 16, hi = Math.min(me.r, them.r) - 16
    return !f.same && hi >= lo ? Math.min(Math.max((me.cx + them.cx) / 2, lo), hi) : clamp(them.cx)
  }
  const sides = new Map()
  for (const f of flows) for (const end of ['a', 'b']) {
    const key = f[end] + ':' + f[end + 's']
    if (!sides.has(key)) sides.set(key, [])
    sides.get(key).push({ f, end, want: aim(f, end) })
  }
  // Several on one side keep their order and 20px between them, inside the card.
  for (const [key, list] of sides) {
    const box = X.get(key.split(':')[0])
    if (/:[lr]$/.test(key)) { list.forEach((p, k) => { p.f[p.end + 'k'] = (k - (list.length - 1) / 2) * 12 }); continue }
    list.sort((p, q) => p.want - q.want || p.f.i - q.f.i)
    const x = list.map((p) => p.want)
    for (let k = 1; k < x.length; k++) x[k] = Math.max(x[k], x[k - 1] + 20)
    x[x.length - 1] = Math.min(x[x.length - 1], box.r - 14)
    for (let k = x.length - 2; k >= 0; k--) x[k] = Math.min(x[k], x[k + 1] - 20)
    list.forEach((p, k) => { p.f[p.end + 'x'] = Math.round(Math.max(x[k], box.l + 14) * 2) / 2 })
  }
  for (const f of flows) if (!f.same && f.channel === undefined && Math.abs(f.ax - f.bx) < 1.5) f.bx = f.ax
  // Jogs: the level stretch of a flow that changes column, in the gap under a row. Jogs that overlap get their own lane,
  // in the order that crosses the least; the rest of the gap stays free for the labels.
  const jogs = new Map()
  const jog = (gap, f, x1, x2, part) => { if (Math.abs(x1 - x2) < 1.5) return; if (!jogs.has(gap)) jogs.set(gap, []); jogs.get(gap).push({ f, x1, x2, part, lo: Math.min(x1, x2), hi: Math.max(x1, x2) }) }
  for (const f of flows) {
    if (f.same) jog(f.ra, f, f.ax, f.bx, 'u')
    else if (f.channel === undefined) jog(f.ra, f, f.ax, f.bx, 'j')
    else { if (f.as === 'b') jog(f.ra, f, f.ax, f.channel, 'j1'); if (f.bs === 't') jog(f.rb - 1, f, f.channel, f.bx, 'j2') }
  }
  const lanes = new Map()
  for (const [gap, list] of jogs) {
    list.sort((p, q) => p.lo - q.lo)
    const ends = []
    for (const j of list) { let k = ends.findIndex((e) => e < j.lo - 8); if (k < 0) { k = ends.length; ends.push(0) } ends[k] = j.hi; j.lane = k }
    const n = ends.length
    const perms = (a) => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])))
    const within = (x, j) => x > j.lo + 1 && x < j.hi - 1
    let best = null, low = Infinity
    for (const order of perms([...Array(n).keys()])) {
      let c = 0
      // u above v: v's line up crosses u, u's line down crosses v; one line down where another comes up overlaps it.
      for (const u of list) for (const v of list) if (order[u.lane] < order[v.lane]) c += (within(v.x1, u) && v.part !== 'u' ? 1 : 0) + (within(u.x2, v) ? 1 : 0) + (Math.abs(u.x2 - v.x1) < 4 && v.part !== 'u' ? 10 : 0)
      if (c < low) { low = c; best = order }
    }
    for (const j of list) j.lane = best[j.lane]
    lanes.set(gap, n)
  }
  const gaps = grid.map((_, k) => Math.max(k === grid.length - 1 ? 0 : G.gap, (lanes.get(k) ?? 0) ? 14 + (lanes.get(k) - 1) * 10 + 30 : 0))
  // Labels need room beside their line: a gap with labels starts taller, then grows until every label fits.
  for (const f of flows) if (f.e.label) { const k = f.same ? f.ra : f.channel !== undefined ? f.rb - 1 : f.ra; gaps[k] = Math.max(gaps[k], (lanes.get(k) ? 14 + (lanes.get(k) - 1) * 10 : 0) + lsize.get(f.i)[0].h + 26) }
  // A gap grows 120px at most: past that the label lacks width, not height, and takes the least bad place.
  let plan
  const grown = gaps.map(() => 0)
  for (let round = 0, last = false; ; round++) {
    plan = place(gaps, last)
    if (!plan.short.length || last) break
    const room = [...new Set(plan.short)].filter((k) => grown[k] < 120)
    for (const k of room) { gaps[k] += 12; grown[k] += 12 }
    if (!room.length || round > 60) last = true
  }
  render(plan)

  function place(gaps, last) {
    // Down: rows one under the other, each card centred on its row.
    const box = new Map(), band = []
    let y = 0
    grid.forEach((row, k) => {
      const h = Math.max(...row.map((id) => size.get(id).h))
      band[k] = { t: y, b: y + h }
      for (const id of row) { const t = y + (h - size.get(id).h) / 2; box.set(id, { ...X.get(id), t, b: t + size.get(id).h }) }
      y += h + gaps[k]
    })
    const laneY = (gap, j) => band[gap].b + 14 + j.lane * 10
    const jogOf = (f, part) => (jogs.get(part === 'j2' ? f.rb - 1 : f.ra) ?? []).find((j) => j.f === f && j.part === part)
    for (const f of flows) {
      const A = box.get(f.a), B = box.get(f.b)
      const side = (C, s, k) => [s === 'l' ? C.l : C.r, (C.t + C.b) / 2 + (k ?? 0)]
      const p = f.as === 'l' || f.as === 'r' ? [side(A, f.as, f.ak), [f.channel, side(A, f.as, f.ak)[1]]] : [[f.ax, A.b]]
      if (f.same) { const j = jogOf(f, 'u'); const yy = j ? laneY(f.ra, j) : band[f.ra].b + 16; p.push([f.ax, yy], [f.bx, yy], [f.bx, B.b]) }
      else if (f.channel === undefined) { const j = jogOf(f, 'j'); if (j) { const yy = laneY(f.ra, j); p.push([f.ax, yy], [f.bx, yy]) } p.push([f.bx, B.t]) }
      else {
        const j1 = jogOf(f, 'j1'), j2 = jogOf(f, 'j2')
        if (j1) { const yy = laneY(f.ra, j1); p.push([f.ax, yy], [f.channel, yy]) }
        if (f.bs === 'l' || f.bs === 'r') { const q = side(B, f.bs, f.bk); p.push([f.channel, q[1]], q) }
        else { if (j2) { const yy = laneY(f.rb - 1, j2); p.push([f.channel, yy], [f.bx, yy]) } p.push([f.bx, B.t]) }
      }
      f.pts = p.filter((q, k) => !k || q[0] !== p[k - 1][0] || q[1] !== p[k - 1][1])
      f.segs = f.pts.slice(1).map((q, k) => ({ x1: f.pts[k][0], y1: f.pts[k][1], x2: q[0], y2: q[1] }))
    }
    // Labels: tried beside each stretch of their own line, never on a card, another label or another line.
    const hit = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t
    const grow = (r, m) => ({ l: r.l - m, r: r.r + m, t: r.t - m, b: r.b + m })
    const segBox = (s) => ({ l: Math.min(s.x1, s.x2), r: Math.max(s.x1, s.x2), t: Math.min(s.y1, s.y2), b: Math.max(s.y1, s.y2) })
    const cards = [...box.values()].map((b) => grow(b, 6))
    const placed = [], short = []
    const gapOf = (f, s) => { const y = (s.y1 + s.y2) / 2; for (let k = 0; k < band.length; k++) if (y >= band[k].b && y <= band[k].b + gaps[k]) return k; return f.ra }
    for (const f of flows) {
      if (!f.e.label) continue
      const cands = []
      lsize.get(f.i).forEach(({ w, h }, narrow) => f.segs.forEach((s, k) => {
        const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1)
        if (Math.abs(s.x1 - s.x2) < 1) {
          for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
            const cy = s.y1 + t * (s.y2 - s.y1)
            for (const side of ['right', 'left']) {
              const l = side === 'right' ? s.x1 + 8 : s.x1 - 8 - w
              cands.push({ k, s, side, r: { l, r: l + w, t: cy - h / 2, b: cy + h / 2 }, score: -len + Math.abs(t - 0.5) * 50 + (side === 'left' ? 8 : 0) + narrow * 14 })
            }
          }
        } else if (len >= 44) {
          const cx = (s.x1 + s.x2) / 2
          for (const dy of [-1, 1]) { const t = dy < 0 ? s.y1 - 5 - h : s.y1 + 5; cands.push({ k, s, side: 'mid', r: { l: cx - w / 2, r: cx + w / 2, t, b: t + h }, score: 40 - len / 4 + (dy > 0 ? 6 : 0) + narrow * 14 }) }
        }
      }))
      cands.sort((p, q) => p.score - q.score)
      const lines = flows.flatMap((g) => g.segs.map((s) => ({ g, s })))
      const ok = (c, soft) => c.r.l >= -14 && c.r.r <= W + 14
        && !cards.some((b) => hit(c.r, b)) && !placed.some((p) => hit(c.r, grow(p.r, 5)))
        && (soft || !lines.some(({ s }) => s !== c.s && hit(c.r, grow(segBox(s), 4))))
      let pick = cands.find((c) => ok(c, false))
      if (!pick) {
        const longest = f.segs.filter((s) => Math.abs(s.x1 - s.x2) < 1).sort((p, q) => Math.abs(q.y2 - q.y1) - Math.abs(p.y2 - p.y1))[0] ?? f.segs[0]
        short.push(gapOf(f, longest))
        pick = (last && (cands.find((c) => ok(c, true)) ?? cands[0])) || null
      }
      if (pick) placed.push({ f, ...pick })
    }
    return { box, band, placed, short, height: y - gaps[grid.length - 1] }
  }

  function render({ box, placed, height }) {
    // Room for what runs past the cards (a channel beside them), kept even on both sides so the cards stay centred.
    const xs = [0, W]
    for (const f of flows) for (const [x] of f.pts) xs.push(x - 8, x + 8)
    for (const p of placed) xs.push(p.r.l, p.r.r)
    const extra = Math.ceil(Math.max(0, -Math.min(...xs), Math.max(...xs) - W))
    const sw = W + 2 * extra
    stage.style.width = sw + 'px'; stage.style.height = Math.ceil(height) + 'px'
    for (const [id, b] of box) { const n = el.get(id); n.style.left = b.l + extra + 'px'; n.style.top = b.t + 'px' }
    for (const p of placed) {
      const n = lblEl.get(p.f.i); n.classList.toggle('left', p.side === 'left')
      n.style.left = p.r.l + extra + 'px'; n.style.top = p.r.t + 'px'; n.style.width = (p.r.r - p.r.l) + 'px'
      if (p.side === 'mid') n.style.textAlign = 'center'
    }
    for (const [i, n] of lblEl) if (!placed.some((p) => p.f.i === i)) n.remove()
    const NS = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'flows'); svg.setAttribute('width', sw); svg.setAttribute('height', Math.ceil(height))
    stage.prepend(svg)
    const ARROW = 7, GAP = 1.5
    const ordered = [...flows].sort((p, q) => Number(p.e.fresh) - Number(q.e.fresh))
    for (const f of ordered) {
      const pts = f.pts.map(([x, y]) => [x + extra, y])
      // The arrow at the real target: the end of the line, or its top for a loop drawn upwards; both ends for a two-way line.
      const heads = []
      for (const tipEnd of f.e.both ? [0, pts.length - 1] : [f.up ? 0 : pts.length - 1]) {
        const nb = tipEnd === 0 ? 1 : pts.length - 2
        const [tx, ty0] = pts[tipEnd], [nx, ny] = pts[nb]
        const len = Math.hypot(tx - nx, ty0 - ny) || 1, ux = (tx - nx) / len, uy = (ty0 - ny) / len
        const tip = [tx - ux * GAP, ty0 - uy * GAP]
        pts[tipEnd] = [tip[0] - ux * (ARROW - 1), tip[1] - uy * (ARROW - 1)]
        heads.push({ tip, ux, uy })
      }
      let dpath = 'M' + pts[0][0] + ',' + pts[0][1]
      for (let k = 1; k < pts.length - 1; k++) {
        const [px, py] = pts[k - 1], [cx, cy] = pts[k], [qx, qy] = pts[k + 1]
        const r = Math.min(9, Math.hypot(cx - px, cy - py) / 2, Math.hypot(qx - cx, qy - cy) / 2)
        const a = [cx - Math.sign(cx - px) * r, cy - Math.sign(cy - py) * r], b = [cx + Math.sign(qx - cx) * r, cy + Math.sign(qy - cy) * r]
        dpath += 'L' + a[0] + ',' + a[1] + 'Q' + cx + ',' + cy + ' ' + b[0] + ',' + b[1]
      }
      dpath += 'L' + pts[pts.length - 1][0] + ',' + pts[pts.length - 1][1]
      const color = f.e.fresh ? P.accent : P.line
      const line = document.createElementNS(NS, 'path')
      line.setAttribute('d', dpath); line.setAttribute('fill', 'none'); line.setAttribute('stroke', color)
      line.setAttribute('stroke-width', f.e.fresh ? 1.7 : 1.5); line.setAttribute('stroke-linecap', 'round'); line.setAttribute('stroke-linejoin', 'round')
      if (f.e.dashed) line.setAttribute('stroke-dasharray', '3 4')
      svg.append(line)
      for (const { tip, ux, uy } of heads) {
        const px = -uy, py = ux
        const head = document.createElementNS(NS, 'path')
        head.setAttribute('d', 'M' + tip[0] + ',' + tip[1] + 'L' + (tip[0] - ux * ARROW + px * 3.6) + ',' + (tip[1] - uy * ARROW + py * 3.6) + 'L' + (tip[0] - ux * ARROW - px * 3.6) + ',' + (tip[1] - uy * ARROW - py * 3.6) + 'Z')
        head.setAttribute('fill', color); head.setAttribute('stroke', color); head.setAttribute('stroke-width', '1'); head.setAttribute('stroke-linejoin', 'round')
        svg.append(head)
      }
    }
  }
}
</script></body></html>`
}

/** Draws the flowchart file into a PNG (3× for a crisp phone picture). */
export async function renderDiagram(src, out, { lang = process.env.WEEVILS_LANG } = {}) {
  const d = parseDiagram(fs.readFileSync(src, 'utf8'))
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-diagram-'))
  const html = path.join(tmp, 'diagram.html')
  fs.writeFileSync(html, diagramPage(d, { lang }))
  const b = await browser()
  try {
    const page = await b.newPage({ deviceScaleFactor: 3 })
    await page.goto(pathToFileURL(html).href)
    await page.waitForSelector('body[data-ready]')
    await page.locator('.panel').screenshot({ path: out })
  } finally {
    await b.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  }
  return out
}

/** in.mmd → in.diagram.png next to it. */
export const defaultOut = (src) => src.replace(/\.(mmd|mermaid)$/i, '') + '.diagram.png'

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const li = args.indexOf('--lang')
  const lang = li >= 0 ? args.splice(li, 2)[1] : undefined
  const [src, out] = args
  try {
    if (!src || src === '--help') throw new Error(USAGE)
    const dest = path.resolve(out ?? defaultOut(src))
    if (!/\.png$/i.test(dest)) throw new Error('the output is a .png')
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    console.log(await renderDiagram(path.resolve(src), dest, lang ? { lang } : undefined))
  } catch (e) {
    console.error(`weevils diagram: ${e.message}`)
    process.exit(1)
  }
}
