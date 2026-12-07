// Settings → Version, on the maintainer's own install only (WEEVILS_EDGE_REPORT=1, server/edge-report.ts): the commit it
// runs on its way to stable, which goes out by itself once it ran 48 h cleanly here (docs/ci/promote.yml,
// docs/updates.md). One tap each: release now, skip this one, pause all, resume. Elsewhere the server answers 404
// and this part draws nothing; it is asked only once the page is open (it costs a few gh calls, cached).
import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { versionLabel, type ReleaseOp, type ReleaseView } from '../../shared/updates.ts'
import { api } from '../api'
import { intlLocale, useT } from '../i18n'
import M from '../i18n/version'

const when = (at: number) => new Date(at).toLocaleString(intlLocale(), { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export function ReleasePart({ n }: { n: number }) {
  const t = useT(M)
  const [view, setView] = useState<ReleaseView | null>(null)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<string | null>(null)
  const load = useCallback(() => api.release().then(setView).catch(() => setView(null)), [])
  useEffect(() => { void load() }, [load])
  if (!view) return null
  const act = async (op: ReleaseOp) => {
    setBusy(true)
    try {
      const r = await api.releaseOp(op, view.sha)
      setSaid(r.ok ? t.releaseDone : t.failed)
      await load()
    } catch {
      setSaid(t.failed)
    } finally {
      setBusy(false)
    }
  }
  const last = view.lastRelease ? versionLabel(view.lastRelease.version) : undefined
  const open = view.state !== 'released' && view.state !== 'failure'
  return (
    <section className="ak-part ak-dev" style={{ '--step': n } as CSSProperties}>
      <div className="in">
        <h2 className="ak-h">{t.releaseTitle}</h2>
        <p className="ak-intro">{t.releaseIntro}{last ? ` (${t.releaseLast(last)})` : ''}</p>
        <div className="ak-card">
          <div className="ak-card-title">{t.releaseNext(view.sha.slice(0, 7), view.since ? when(view.since) : '')}</div>
          {view.held === null && <p className="ak-card-text">{t.releaseOff}</p>}
          {view.held === true && <p className="ak-card-text">{t.releaseHeld}</p>}
          {view.state === 'released' && <p className="ak-card-text">{t.releaseOut(last ?? view.sha.slice(0, 7))}</p>}
          {view.state === 'failure' && <p className="ak-card-text">{t.releaseNo}</p>}
          {open && view.held === false && <p className="ak-card-text">{view.promotesAt && view.promotesAt > Date.now() ? t.releaseWaiting(when(view.promotesAt)) : t.releaseDue}</p>}
          {view.held !== null && (
            <div className="ak-actions">
              {open && <button type="button" className="ak-btn" disabled={busy} onClick={() => void act('promote')}>{t.promote}</button>}
              {open && <button type="button" className="ak-btn quiet" disabled={busy} onClick={() => void act('skip')}>{t.skip}</button>}
              <button type="button" className="ak-btn quiet" disabled={busy} onClick={() => void act(view.held ? 'resume' : 'hold')}>{view.held ? t.resume : t.hold}</button>
            </div>
          )}
          {said && <p className="ak-card-text" role="status">{said}</p>}
        </div>
      </div>
    </section>
  )
}
