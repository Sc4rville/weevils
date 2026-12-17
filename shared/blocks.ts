// The pictures weevboss writes as plain lines (r1426): a fenced block named after its kind, one line per item, the
// cells split by « | », an optional mark first. The app draws them (src/ui/blocks.tsx); this reads them, so a block it
// cannot read stays the plain code it was.

export const BLOCK_KINDS = ['status', 'meter', 'timeline', 'compare', 'cards'] as const
export type BlockKind = (typeof BLOCK_KINDS)[number]

/** ✓ fine or done, ! needs attention, ✗ broken, · not yet, ▸ now. */
export type Mark = 'ok' | 'warn' | 'bad' | 'todo' | 'now'
export interface BlockRow {
  mark?: Mark
  cells: string[]
}

const MARKS: Record<string, Mark> = { '✓': 'ok', '✔': 'ok', '✅': 'ok', '!': 'warn', '⚠': 'warn', '✗': 'bad', '✘': 'bad', '×': 'bad', '❌': 'bad', '·': 'todo', '•': 'todo', '○': 'todo', '▸': 'now', '►': 'now', '→': 'now' }
const MARK_RE = new RegExp(`^(${Object.keys(MARKS).map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\s+`, 'u')

/** The lines of a block: its mark and its cells, empty lines and a table's outer pipes left out. */
export function parseBlock(body: string): BlockRow[] {
  return body
    .split('\n')
    .map((l) => l.replace(/\uFE0F/g, '').trim())
    .filter((l) => l && !/^\|?\s*:?-{2,}/.test(l))
    .map((line) => {
      const m = MARK_RE.exec(line)
      const rest = (m ? line.slice(m[0].length) : line).replace(/^\|\s*/, '').replace(/\s*\|$/, '')
      const cells = rest.split(/\s*\|\s*/).map((c) => c.trim())
      return m ? { mark: MARKS[m[1]], cells } : { cells }
    })
    .filter((r) => r.cells.some(Boolean))
}

/** How full a meter is (0 to 1): « 79 % », « 3/5 », « 0.4 »; undefined when the value says no amount. */
export function meterValue(text: string): number | undefined {
  const num = (s: string) => Number(s.replace(',', '.'))
  const pct = /(-?\d+(?:[.,]\d+)?)\s*%/.exec(text)
  const frac = /(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)/.exec(text)
  const v = pct ? num(pct[1]) / 100 : frac && num(frac[2]) > 0 ? num(frac[1]) / num(frac[2]) : /^0?[.,]\d+$/.test(text.trim()) ? num(text.trim()) : undefined
  return v === undefined || Number.isNaN(v) ? undefined : Math.min(1, Math.max(0, v))
}

/** The link a card line holds: `[title](href)` or a bare address, with what follows it. */
export function cardLink(row: BlockRow): { label: string; href: string; note?: string } | undefined {
  const first = row.cells[0] ?? ''
  const md = /^\[([^\]]+)\]\(([^)\s]+)\)\s*(.*)$/.exec(first)
  const bare = /^((?:https?:\/\/|\/)\S+)\s*(.*)$/.exec(first)
  const note = [md?.[3] ?? bare?.[2] ?? '', ...row.cells.slice(1)].map((s) => s.replace(/^[—–:·-]\s*/, '').trim()).filter(Boolean).join(' · ')
  if (md) return { label: md[1], href: md[2], ...(note ? { note } : {}) }
  if (bare) return { label: bare[1], href: bare[1], ...(note ? { note } : {}) }
  return undefined
}

/** A block the app can draw: at least one line it reads (a card needs its link). */
export function drawable(kind: BlockKind, rows: readonly BlockRow[]): boolean {
  if (!rows.length) return false
  if (kind === 'cards') return rows.every((r) => !!cardLink(r))
  if (kind === 'compare') return rows.every((r) => r.cells.length >= 2)
  return true
}
