// Settings → Version, on the maintainer's own install only (WEEVILS_EDGE_REPORT=1, server/edge-report.ts): the next
// stable release, which goes out by itself once its commit ran 48 h cleanly here (.github/workflows/promote.yml,
// docs/updates.md). One tap each: release now, skip this one, pause all, resume. Elsewhere the server answers 404
// and this part draws nothing.
import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import type { ReleaseOp, ReleaseView } from '../../shared/updates.ts'
import { api } from '../api'
import { intlLocale, useT } from '../i18n'
import M from '../i18n/version'

const when = (at: number) => new Date(at).toLocaleString(intlLocale(), { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export function ReleasePart({ n }: { n: number }) {
  const t = useT(M)
  const [view, setView] = useState<ReleaseView | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const load = useCallback(() => api.release().then(setView).catch(() => setView(null)), [])
  useEffect(() => { void load() }, [load])
  if (!view) return null
  const act = async (op: ReleaseOp) => {
    setBusy(true)
    try {
      setView(await api.releaseOp(op, view.sha))
      setDone(true)
    } catch {
      setDone(false)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="ak-part ak-dev" style={{ '--step': n } as CSSProperties}>
      <div className="in">
        <h2 className="ak-h">{t.releaseTitle}</h2>
        <p className="ak-intro">{t.releaseIntro}</p>
        <div className="ak-card">
          {view.held && <p className="ak-card-text">{t.releaseHeld}</p>}
          {!view.held && !view.sha && <p className="ak-card-text">{t.releaseNone}</p>}
          {view.sha && (
            <>
              <div className="ak-card-title">{t.releaseNext(view.sha.slice(0, 7), view.since ? when(view.since) : '')}</div>
              {!view.held && <p className="ak-card-text">{view.promotesAt && view.promotesAt > Date.now() ? t.releaseAt(when(view.promotesAt)) : t.releaseDue}</p>}
            </>
          )}
          <div className="ak-actions">
            {view.sha && <button type="button" className="ak-btn" disabled={busy} onClick={() => void act('promote')}>{t.promote}</button>}
            {view.sha && <button type="button" className="ak-btn quiet" disabled={busy} onClick={() => void act('skip')}>{t.skip}</button>}
            <button type="button" className="ak-btn quiet" disabled={busy} onClick={() => void act(view.held ? 'resume' : 'hold')}>{view.held ? t.resume : t.hold}</button>
          </div>
          {done && <p className="ak-card-text" role="status">{t.releaseDone}</p>}
        </div>
      </div>
    </section>
  )
}
