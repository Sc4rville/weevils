import { sessionNoticeKey } from '../../shared/notices.ts'
import { dismissNotice } from './notice-store'
import { Notice } from './notice'
import { ChoiceCard } from './choice-card'
import { useEffect, useState } from 'react'
import type { Session } from '../../shared/api.ts'
import { cleanAsk } from '../../shared/asks.ts'
import { api } from '../api'
import { useT } from '../i18n'
import M from '../i18n/pages'

/**
 * A live choice on the agent's screen (a dialog, a permission) that the thread does not show: one ordinary line, the
 * question then its answers as links to tap, in the thread's own type. Never a card or a header (2026-12-01, Scarville:
 * « ya pas besoin de ces gros blocs », « ils servent à rien »): a question the agent wrote in its message is already
 * there, so nothing is added for it, and a question with nothing to tap adds nothing either (the side bar marks the
 * session, weevboss's thread says it once). Terminal input and key names never belong here.
 */
export function SessionQuestion({ session: s, onError }: { session: Session; onError: (text: string) => void }) {
  const t = useT(M)
  const [busy, setBusy] = useState(false)
  const choices = s.choices?.map((c) => c.id).join(',')
  useEffect(() => setBusy(false), [s.id, s.status, choices])
  if (s.status !== 'needs_user' || /^[›❯>]\s/.test(s.attention ?? '') || !s.choices?.length) return null
  const choose = async (id: string) => {
    if (busy) return
    setBusy(true)
    onError('')
    try { await api.key(s.id, `choice:${id}`); dismissNotice(sessionNoticeKey(s)) }
    catch (e) { setBusy(false); onError((e as Error).message) }
  }
  // Answers that combine: ticked, then sent together (choice-card.tsx), each toggled on the screen, then its « Submit ».
  if (s.multiChoice) {
    const submit = s.multiChoice.submit
    const options = s.choices.filter((c) => c.id !== submit)
    const initial = options.filter((c) => /^✓\s/.test(c.label)).map((c) => c.id)
    const sendMany = async (ids: string[]) => {
      onError('')
      try {
        for (const id of options.map((c) => c.id).filter((id) => ids.includes(id) !== initial.includes(id))) await api.key(s.id, `choice:${id}`)
        if (submit) await api.key(s.id, `choice:${submit}`)
        dismissNotice(sessionNoticeKey(s))
      } catch (e) { onError((e as Error).message); throw e }
    }
    return (
      <Notice closable={false} eventId={sessionNoticeKey(s)} about={s.title} className="msg band ask-line">
        <div className="in fy-decs">
          <section className="fy-dec">
            <p className="fy-dec-q">{cleanAsk(s.attention || '') || t.waitingForYou}</p>
            <ChoiceCard choices={options.map((c) => ({ id: c.id, label: c.label.replace(/^✓\s+/, '') }))} many initial={initial} onSend={sendMany} />
          </section>
        </div>
      </Notice>
    )
  }
  return (
    <Notice closable={false} eventId={sessionNoticeKey(s)} about={s.title} className="msg band ask-line">
      <div className="in">
        <div className="text">
          {cleanAsk(s.attention || '') || t.waitingForYou}{' '}
          {s.choices.map((choice, i) => (
            <span key={choice.id}>
              {i > 0 && ' · '}
              <button type="button" disabled={busy} className="link inline choice" onClick={() => void choose(choice.id)}>{choice.label}</button>
            </span>
          ))}
        </div>
        {s.attentionDetail && (
          <details className="step-detail ask-detail">
            <summary className="step-head meta">{t.askDetails}</summary>
            <div className="step-content meta">{s.attentionDetail}</div>
          </details>
        )}
      </div>
    </Notice>
  )
}
