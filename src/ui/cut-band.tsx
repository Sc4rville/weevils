import { sessionNoticeKey } from '../../shared/notices.ts'
import { useState } from 'react'
import type { Session } from '../../shared/api.ts'
import { api } from '../api'
import { useT } from '../i18n'
import M from '../i18n/cut-band'
import { dismissNotice } from './notice-store'
import { Notice } from './notice'
import { ENGINE_NAME } from '../../shared/engines.ts'
import { ResumeButton } from './bits'
import { startSetup } from './setup'

/** A session that stopped (crash, usage limit, signed out, service error): its band, in the theme's calm colours,
 * never red, one plain sentence and never a question (« Paused: the usage limit is reached for now. Its work is kept:
 * pick it back up whenever you like. »), its way on as coloured links in that sentence, never buttons (2026-12-05).
 * The tool's own words stay folded away. Signed out, resuming alone would fail again: « Sign in to Claude again »
 * runs the in-app login in weevboss's thread (a link, then a code to paste), then « pick it back up ». Session page
 * and focused thread show the same band, so a stopped session never looks idle. */
export function CutBand({ session: s, onError }: { session: Session; onError: (text: string) => void }) {
  const t = useT(M)
  const [signing, setSigning] = useState(false)
  if (s.status !== 'interrupted') return null
  const signedOut = s.interrupted?.reason === 'auth'
  const why = s.interrupted ? t.cutWhy(s.interrupted.reason) : ''
  const signIn = async () => {
    if (signing) return
    setSigning(true)
    onError('')
    try {
      await startSetup(s.tool, false, false, true)
    } catch (e) {
      onError((e as Error).message)
    } finally {
      setSigning(false)
    }
  }
  return (
    <Notice closable={false} eventId={sessionNoticeKey(s)} about={s.title} className="msg band cut-band">
      <div className="in">
        <p className="cut-line">
          <span className="cut-why">{t.pausedWhy(why)}</span>{' '}
          {signedOut ? (
            <>
              <button type="button" className="living lk-preview sign-in" disabled={signing} aria-busy={signing || undefined} onClick={() => void signIn()} aria-label={t.signInAria(ENGINE_NAME[s.tool])}>
                {t.signInAgain(ENGINE_NAME[s.tool])}
              </button>
              {t.then}
              <ResumeButton session={s} stay onError={onError} label={t.resumeLink} />
              {t.end}
            </>
          ) : (
            <>
              {t.kept}
              <ResumeButton session={s} stay onError={onError} label={t.resumeLink} />
              {t.whenever}
            </>
          )}
        </p>
        {s.interrupted?.detail && (
          <details className="cut-detail">
            <summary className="meta">{t.cutDetail}</summary>
            <div className="text">{s.interrupted.detail}</div>
          </details>
        )}
        <div className="cut-actions">
          <button type="button" className="link small dismiss" onClick={() => void api.dismiss(s.id).then(() => dismissNotice(sessionNoticeKey(s))).catch((e) => onError((e as Error).message))}>
            {t.dismiss}
          </button>
        </div>
      </div>
    </Notice>
  )
}
