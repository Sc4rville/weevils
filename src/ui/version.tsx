// Settings → Version (docs/updates.md): which weevils runs here, how new versions come, and the way back to the one
// before. In the settings' own colour, one band per part like « ChatGPT and agents » (its styles are reused). Nothing
// here blocks or alarms: a version that did not start is one plain sentence, « Update now » and « Go back » are
// ordinary buttons, and « Go back » asks once more in place.
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { versionLabel, type HistoryRow, type UpdateInfo, type UpdateMode, type VersionRef } from '../../shared/updates.ts'
import { api } from '../api'
import { intlLocale, useT } from '../i18n'
import M from '../i18n/version'
import { useApp } from './app-context'
import { Icon } from './icons'
import { AppLink } from './living-link'
import { WeevilMark, WeevilLoading } from './loading'
import { Shell } from './shell'
import './agent-keys.css'

const step = (n: number) => ({ '--step': n }) as CSSProperties
const day = (at?: number) => (at ? new Date(at).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'short' }) : '')

/** How a version reads: « weevils 0.4 », or a commit with no number (edge, or before the first release) by its date and
 *  short id. */
export function useVersionName() {
  const t = useT(M)
  return (v: VersionRef) => (versionLabel(v.version) ? t.release(versionLabel(v.version)!) : t.commit(day(v.at), v.sha.slice(0, 7)))
}

function Part({ n, title, intro, children }: { n: number; title: string; intro?: ReactNode; children?: ReactNode }) {
  return (
    <section className="ak-part" style={step(n)}>
      <div className="in">
        <h2 className="ak-h">{title}</h2>
        {intro && <p className="ak-intro">{intro}</p>}
        {children}
      </div>
    </section>
  )
}

const MODES: UpdateMode[] = ['auto', 'ask', 'off']

export function VersionPage() {
  const t = useT(M)
  const { colors } = useApp()
  const name = useVersionName()
  const [info, setInfo] = useState<UpdateInfo | null>(null)
  const [err, setErr] = useState(false)
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  const [asked, setAsked] = useState(false)
  const load = useCallback(() => api.updates().then((i) => { setInfo(i); setErr(false) }).catch(() => setErr(true)), [])
  useEffect(() => { void load() }, [load])
  // While a tap is on its way, look again now and then: weevils restarts and comes back on the new version.
  useEffect(() => {
    if (!info?.request) return
    const tm = setInterval(() => void load(), 5000)
    return () => clearInterval(tm)
  }, [info?.request, load])

  const act = async (what: 'now' | 'previous' | 'keep' | 'drop' | 'mine' | 'rebuild') => {
    setBusy(true)
    try {
      setInfo(await api.updateRequest(what))
      setSure(false)
    } catch {
      setErr(true)
    } finally {
      setBusy(false)
    }
  }
  // « Go back to this version »: a row of the history, asked once more in place (sureRow), then weevils-update --to.
  const [sureRow, setSureRow] = useState<string | null>(null)
  const goTo = async (r: HistoryRow) => {
    setBusy(true)
    try {
      setInfo(r.previous ? await api.updateRequest('previous') : await api.updateTo(r.head))
      setSureRow(null)
    } catch {
      setErr(true)
    } finally {
      setBusy(false)
    }
  }
  const choose = async (mode: UpdateMode) => {
    if (!info || info.mode === mode) return
    setInfo({ ...info, mode })
    try { setInfo(await api.setUpdateMode(mode)) } catch { setErr(true); void load() }
  }
  // « Reapply my changes »: the person's own agent brings back what an update set aside (server/reapply.ts).
  const [reapplying, setReapplying] = useState(false)
  const reapply = async () => {
    setReapplying(true)
    try { setInfo(await api.reapply()) } catch { setErr(true) } finally { setReapplying(false) }
  }
  // Stuck: most causes are fixed by trying now (it skips the wait for a quiet moment and runs the check itself, even
  // when its timer stopped); the person's own changes in the way, their choice: update and keep them, or update without
  // them (kept on a branch, never deleted), the same two taps as in For you; a lost folder goes to weevboss.
  const stuck = info?.stuck
  const stuckByHand = stuck?.why === 'nodir'
  const stuckOwn = stuck?.why === 'own-changes'
  const askStuck = async () => {
    if (!stuck) return
    try { await api.send('__main', t.stuckBrief(stuck.why)); setAsked(true) } catch { setErr(true) }
  }

  const recent = (at?: number) => !!at && Date.now() - at < 7 * 86_400_000
  const longDay = (at: number) => new Date(at).toLocaleDateString(intlLocale(), { weekday: 'long', day: 'numeric', month: 'long' })
  // A row of the history in plain words: their change by its own words, a version by its name, and when.
  const rowTitle = (r: HistoryRow) => (r.kind === 'mine' ? r.title : r.kind === 'left' ? t.leftTitle : t.release(r.title))
  const rowMeta = (r: HistoryRow) => (r.kind === 'mine' ? t.mineMeta(day(r.at)) : r.kind === 'base' ? t.baseMeta(day(r.at)) : r.kind === 'left' ? t.leftMeta(day(r.at)) : t.updateMeta(day(r.at)))
  return (
    <Shell slot={colors.__foot ?? 'p3'} kicker="weevils" title={t.title}>
      <div className="ak-page version-page">
        {!info && !err && <WeevilLoading inline />}
        {err && <div className="band tone calm-note" role="status"><div className="in">{t.failed}</div></div>}
        {info && (
          <>
            <Part n={0} title={t.nowTitle} intro={info.current ? undefined : t.unknown}>
              {info.current && (
                <div className="ak-card">
                  <div className="ak-card-title">{name(info.current)}</div>
                  {info.channel === 'edge' && <p className="ak-card-text">{t.channelEdge}</p>}
                  {info.request === 'now' && <WeevilMark label={t.updating} />}
                  {info.request === 'previous' && <p className="ak-card-text" role="status">{t.goingBack}</p>}
                  {!info.request && info.last?.outcome === 'rolled-back' && recent(info.last.at) && info.last.to && <p className="ak-card-text">{t.rolledBack(name(info.last.to))}</p>}
                  {!info.request && info.last?.outcome === 'went-back' && recent(info.last.at) && <p className="ak-card-text">{t.wentBack}</p>}
                  {(info.blocked === 'worktree' || info.blocked === 'branch') && <p className="ak-card-text">{t.blockedWork}</p>}
                  {info.blocked === 'nokey' && <p className="ak-card-text">{t.blockedKey}</p>}
                </div>
              )}
              {stuck && !info.request && (
                <div className="ak-card" role="status">
                  <div className="ak-card-title">{t.stuckTitle(new Date(stuck.since).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'long' }))}</div>
                  <p className="ak-card-text">{t.stuckWhy(stuck.why)}</p>
                  <div className="ak-actions">
                    {stuckOwn ? (
                      <>
                        <button type="button" className="ak-btn" disabled={busy} onClick={() => void act('keep')}>
                          <Icon name="check" />
                          <span>{t.keepMine}</span>
                        </button>
                        <button type="button" className="ak-btn" disabled={busy} onClick={() => void act('drop')}>
                          <Icon name="check" />
                          <span>{t.dropMine}</span>
                        </button>
                      </>
                    ) : stuckByHand ? (
                      <button type="button" className="ak-btn" disabled={asked} onClick={() => void askStuck()}>
                        <Icon name={asked ? 'check' : 'bubble'} />
                        <span>{t.keptAsk}</span>
                      </button>
                    ) : (
                      <button type="button" className="ak-btn" disabled={busy} onClick={() => void act('now')}>
                        <Icon name="check" />
                        <span>{stuck.why === 'busy' ? t.updateNow : t.tryAgain}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
              {/* A new version meets the person's own changes: weevboss's question, the same taps as its card in For you. */}
              {info.question && !info.request && (
                <div className="ak-card version-question" role="status">
                  <div className="ak-card-title">{t.askTitle(versionLabel(info.question.to.version) ?? info.question.to.sha.slice(0, 7))}</div>
                  <p className="ak-card-text">{info.question.kind === 'conflict' ? t.conflictText(info.question.title, longDay(info.question.until)) : t.applyText(info.question.title, longDay(info.question.until))}</p>
                  <div className="ak-actions">
                    {info.question.kind === 'conflict' ? (
                      <>
                        <button type="button" className="ak-btn" disabled={busy} onClick={() => void act('mine')}><Icon name="check" /><span>{t.mine}</span></button>
                        <button type="button" className="ak-btn" disabled={busy} onClick={() => void act('drop')}><Icon name="check" /><span>{t.takeNew}</span></button>
                        <button type="button" className="ak-btn" disabled={busy} onClick={() => void act('rebuild')}><Icon name="check" /><span>{t.rebuild}</span></button>
                      </>
                    ) : (
                      <button type="button" className="ak-btn" disabled={busy} onClick={() => void act('now')}><Icon name="check" /><span>{t.apply}</span></button>
                    )}
                  </div>
                </div>
              )}
              {!info.question && !info.request && info.last?.outcome === 'kept-mine' && recent(info.last.at) && (
                <div className="ak-card"><p className="ak-card-text">{t.keptMine}</p></div>
              )}
              {info.ready && !info.request && !info.question && (
                <div className="ak-card" role="status">
                  <div className="ak-card-title">{t.readyTitle(name(info.ready))}</div>
                  <p className="ak-card-text">{t.readyText}</p>
                  <div className="ak-actions">
                    <button type="button" className="ak-btn" disabled={busy} onClick={() => void act('now')}>
                      <Icon name="check" />
                      <span>{t.updateNow}</span>
                    </button>
                  </div>
                </div>
              )}
              {/* Changes set aside by an update: one calm line. While the person's agent brings them back, where to
                  watch it; otherwise one tap that starts it (none on a copy being worked on: it would not be taken). */}
              {info.kept && (
                <div className="ak-card version-kept">
                  <p className="ak-card-text">
                    {t.keptOn(info.kept.branch)}{' '}
                    {info.reapply?.state === 'working' ? (
                      <AppLink href={`/#s=${info.reapply.session}`} label={t.reapplying} />
                    ) : info.reapply?.state !== 'blocked' && (
                      <button type="button" className="living lk-do" disabled={reapplying} aria-busy={reapplying || undefined} onClick={() => void reapply()}>{t.reapply}</button>
                    )}
                  </p>
                  {info.last?.outcome === 'reapply-failed' && recent(info.last.at) && <p className="ak-card-text">{t.reapplyFailed}</p>}
                </div>
              )}
              {!info.kept && info.last?.outcome === 'reapplied' && recent(info.last.at) && (
                <div className="ak-card"><p className="ak-card-text">{t.reapplied}</p></div>
              )}
            </Part>
            <Part n={1} title={t.modeTitle}>
              <div className="ak-actions version-modes" role="radiogroup" aria-label={t.modeTitle}>
                {MODES.map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={info.mode === m} className={`ak-btn${info.mode === m ? '' : ' quiet'}`} onClick={() => void choose(m)}>
                    {info.mode === m && <Icon name="check" />}
                    <span>{t[m]}</span>
                  </button>
                ))}
              </div>
              <p className="ak-intro">{info.mode === 'auto' ? t.autoMeta : info.mode === 'ask' ? t.askMeta : t.offMeta}</p>
            </Part>
            {info.history && info.history.length > 1 ? (
              <Part n={2} title={t.historyTitle} intro={t.historyIntro}>
                <ul className="version-history">
                  {info.loose && (
                    <li className="version-row">
                      <div className="ak-card-title">{t.loose}</div>
                      <p className="ak-card-text">{t.looseMeta}</p>
                    </li>
                  )}
                  {info.history.map((r) => (
                    <li key={r.head} className={`version-row${r.current ? ' current' : ''}`}>
                      <div className="ak-card-title">{rowTitle(r)}</div>
                      <p className="ak-card-text">{rowMeta(r)}{r.current && <> · <strong>{t.nowMark}</strong></>}</p>
                      {!r.current && !info.request && (sureRow === r.head ? (
                        <div className="ak-sure" role="group">
                          <span>{t.goToSure}</span>
                          <span className="ak-actions">
                            <button type="button" className="ak-btn" disabled={busy} onClick={() => void goTo(r)}>{t.confirm}</button>
                            <button type="button" className="ak-btn quiet" onClick={() => setSureRow(null)}>{t.cancel}</button>
                          </span>
                        </div>
                      ) : (
                        <div className="ak-actions">
                          <button type="button" className="ak-btn quiet" onClick={() => setSureRow(r.head)}>
                            <Icon name="arrow" dir="left" />
                            <span>{t.goTo}</span>
                          </button>
                        </div>
                      ))}
                    </li>
                  ))}
                </ul>
              </Part>
            ) : (
            <Part n={2} title={t.backTitle} intro={info.previous ? t.backIntro(name(info.previous)) : t.noBack}>
              {info.previous && !info.request && (
                sure ? (
                  <div className="ak-sure" role="group">
                    <span>{t.backSure}</span>
                    <span className="ak-actions">
                      <button type="button" className="ak-btn" disabled={busy} onClick={() => void act('previous')}>{t.confirm}</button>
                      <button type="button" className="ak-btn quiet" onClick={() => setSure(false)}>{t.cancel}</button>
                    </span>
                  </div>
                ) : (
                  <div className="ak-actions">
                    <button type="button" className="ak-btn quiet" onClick={() => setSure(true)}>
                      <Icon name="arrow" dir="left" />
                      <span>{t.back(name(info.previous))}</span>
                    </button>
                  </div>
                )
              )}
            </Part>
            )}
          </>
        )}
      </div>
    </Shell>
  )
}
