import { outcomeCard } from './foryou-outcome.ts'
import type { ForYouItem } from '../shared/foryou.ts'
import { currentShip, type Ship } from './foryou-live.ts'
import { tr } from './i18n.ts'
import M from './i18n/foryou-live.ts'

/** Applied AFTER localization/editorial projection. Stored reports, attribution and evidence never change.
 * A preview, a test, a URL and project uptime cannot establish installation of the affected change. */
export function fixStatus(item: ForYouItem, ship?: Ship): ForYouItem {
  if (item.outcome) return outcomeCard(item)
  if (item.quiet || item.decisions || item.visualProposal || item.actions?.length || item.tone === 'question' || item.tone === 'alert') return item
  const relevant = item.workstream?.kind === 'self-improvement' &&
    (item.tone === 'result' || !!item.evidence || item.kind === 'boss')
  // Automatic recaps without a component identity are reports, never installation proof.
  const unboundRecap = item.kind === 'boss' && item.id.startsWith('d:') && !item.workstream
  if (!relevant && !unboundRecap) return item
  const current = currentShip(ship)
  const state = current && ship?.running ? 'running' :
    item.evidence?.level === 'demonstrated' && (!ship?.left || ship.left === 'merge') ? 'preview' :
    ship?.left ? 'preparing' : 'unknown'
  const out = { ...item, fixStatus: state } as ForYouItem
  // Use one existing headline slot; never juxtapose an unproven generated success headline.
  const split = current && ship?.components?.app === true && ship?.components?.server === false
  const topic = item.title || (unboundRecap ? (item.fixStatus ? item.card?.line : item.card?.head) : undefined)
  out.card = { head: split ? tr(M).split : tr(M)[state], ...(topic ? { line: topic } : {}) }
  delete out.lead
  delete out.software
  delete out.win
  return out
}
