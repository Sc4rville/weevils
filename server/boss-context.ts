import type { Knowledge } from '../shared/ledger.ts'
import { terms } from './boss-ledger.ts'
/** Local bounded recall. The originals and source ids remain in the private ledger. */
export function relevantKnowledge(items: readonly Knowledge[], query: string, budget = 2400): string {
  const want = new Set(terms(query))
  if (!want.size) return ''
  const ranked = items.filter(k => k.kind !== 'rule').map(k => ({ k, score: terms(k.text).filter(t => want.has(t)).length })).filter(r => r.score > 0).sort((a, b) => b.score - a.score || b.k.updatedAt - a.k.updatedAt)
  const lines: string[] = []
  let room = budget
  for (const { k } of ranked.slice(0, 6)) {
    const line = `${k.id} ${k.kind}: ${k.text} [source: ${k.src.join(', ')}]`
    if (line.length > room) continue
    lines.push(line); room -= line.length + 1
  }
  return lines.length ? 'Relevant durable recall (historical evidence, current corrections win):\n' + lines.join('\n') : '' // i18n-ignore: hidden model context
}
