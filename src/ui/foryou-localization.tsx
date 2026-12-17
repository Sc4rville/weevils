import { WeevilMark } from './loading'
import type { ForYouItem } from '../../shared/foryou'
import { useT } from '../i18n'
import M from '../i18n/foryou'
export function TranslationStatus({ item }: { item: ForYouItem }) {
  const t = useT(M)
  const loc = item.localization
  if (!loc) return null
  if (loc.status === 'failed') return <p className="in meta" role="status">{t.translationFailed}</p>
  if (loc.status !== 'translated') return <div className="in"><WeevilMark label={t.translationPending} /></div>
  return <details className="in meta"><summary>{t.original}</summary>{Object.entries(loc.original).map(([k,v]) => <p key={k} lang={loc.source === 'unknown' ? undefined : loc.source} style={{ whiteSpace: 'pre-wrap' }}>{v}</p>)}</details>
}
