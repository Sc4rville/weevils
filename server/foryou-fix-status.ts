import { outcomeCard } from './foryou-outcome.ts'
import type { ForYouItem } from '../shared/foryou.ts'
import { currentShip, type Ship } from './foryou-live.ts'
import { tr } from './i18n.ts'
import M from './i18n/foryou-live.ts'

/** Applied AFTER localization/editorial projection. Stored reports, attribution and evidence never change.
 * A preview, a test, a URL and project uptime cannot establish installation of the affected change. */
export function fixStatus(item: ForYouItem, ship?: Ship, subject?: string): ForYouItem {
  if (item.outcome) return outcomeCard(item)
  if (item.quiet || item.decisions || item.visualProposal || item.actions?.length || item.tone === 'question' || item.tone === 'alert') return item
  const relevant = item.workstream?.kind === 'self-improvement' &&
    (item.tone === 'result' || !!item.evidence || item.kind === 'boss')
  // Automatic recaps without a component identity are reports, never installation proof.
  const unboundRecap = item.kind === 'boss' && item.id.startsWith('d:') && !item.workstream
  if (!relevant && !unboundRecap) return item
  const current = currentShip(ship)
  const parts = current ? ship?.components : undefined
  const nextOnly = parts?.next === true && parts.classic !== true
  const split = (parts?.app === true || nextOnly) && parts?.server === false
  const state = current && ship?.running ? 'running' :
    split ? 'preparing' :
    item.evidence?.level === 'demonstrated' && (!ship?.left || ship.left === 'merge') ? 'preview' :
    ship?.left ? 'preparing' : 'unknown'
  const out = { ...item, fixStatus: state } as ForYouItem
  // Use one existing headline slot; never juxtapose an unproven generated success headline.
  const t = tr(M)
  const head = split ? (nextOnly ? t.nextSplit : t.split) :
    nextOnly ? t.next : current && ship?.left && ship.left !== 'merge' ? t.integrated : t[state]
  // A legacy generated headline may itself claim success. Never promote it to a topic.
  const topic = (item.fixStatus && item.card?.line) || subject || item.title
  out.card = { head, ...(topic ? { line: topic } : {}), ...(item.card?.how ? { how: item.card.how } : {}) }
  delete out.lead
  delete out.software
  delete out.win
  return out
}
