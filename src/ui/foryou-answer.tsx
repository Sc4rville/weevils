// A « needs you » post answered from For you itself, on a phone as on a computer (2026-12-07: on a phone the post
// offered nothing to tap, and its sheet only a box whose words can't answer an on-screen choice). Under the post: the
// session's live answers as coloured links (the same choice the thread's question line sends, session-question.tsx),
// then « Answer », which opens where to write (the sheet on a phone, the conversation beside For you on a computer).
import { Fragment, useEffect, useState } from 'react'
import type { Session } from '../../shared/api.ts'
import type { ForYouItem } from '../../shared/foryou.ts'
import { sessionNoticeKey } from '../../shared/notices.ts'
import { api } from '../api'
import { useT } from '../i18n'
import M from '../i18n/foryou'
import { useApp } from './app-context'
import { dismissNotice } from './notice-store'

/** The session a question post waits on, while it still waits on an answer to tap on its screen. */
export function waitingChoices(item: ForYouItem, sessions: readonly Session[]): { session: Session; choices: { id: string; label: string }[] } | null {
  if (item.kind !== 'session' || item.tone !== 'question' || !item.sessionId) return null
  const s = sessions.find((x) => x.id === item.sessionId)
  // A typed prompt on the screen (« › … ») is not a choice; a question with nothing to tap gets the box only.
  if (!s || s.status !== 'needs_user' || /^[›❯>]\s/.test(s.attention ?? '') || !s.choices?.length) return null
  return { session: s, choices: s.choices.slice(0, 4) }
}

/** Is a post one that waits on the person: a question, from a session or weevboss, that can be answered. */
export const asksYou = (item: ForYouItem): boolean => item.tone === 'question' && (item.reply === 'session' || item.reply === 'boss') && !item.decisions?.length

/** Sends one of the session's answers; the post then says which one went. */
export function useChoose(item: ForYouItem) {
  const { snap } = useApp()
  const live = waitingChoices(item, snap.sessions)
  const [chosen, setChosen] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const key = live?.choices.map((c) => c.id).join(',')
  // A new question on the same session: its answers are tappable again.
  useEffect(() => setChosen(null), [live?.session.attention, key])
  const choose = async (id: string) => {
    if (!live || chosen) return
    navigator.vibrate?.(8)
    setErr('')
    setChosen(id)
    try {
      await api.key(live.session.id, `choice:${id}`)
      dismissNotice(sessionNoticeKey(live.session))
    } catch (e) {
      setChosen(null)
      setErr((e as Error).message)
    }
  }
  return { live, chosen, err, choose }
}

/** Under a « needs you » post: its answers to tap, then « Answer ». */
export function AnswerLine({ item, write }: { item: ForYouItem; write?: () => void }) {
  const t = useT(M)
  const { live, chosen, err, choose } = useChoose(item)
  if (!asksYou(item)) return null
  const picked = chosen ? live?.choices.find((c) => c.id === chosen) : undefined
  return (
    <>
      <p className="in fy-answer">
        {picked ? <span className="fy-answer-sent"><span aria-hidden>✓ </span>{picked.label}</span> : live?.choices.map((c, i) => (
          <Fragment key={c.id}>
            {i > 0 && <span className="fy-answer-sep" aria-hidden> · </span>}
            <button type="button" className="living lk-do" onClick={() => void choose(c.id)}>{c.label}</button>
          </Fragment>
        ))}
        {write && !picked && (
          <>
            {!!live?.choices.length && <span className="fy-answer-sep" aria-hidden> · </span>}
            <button type="button" className="living lk-open" onClick={write} aria-haspopup="dialog">{t.tapAnswer}</button>
          </>
        )}
      </p>
      {err && <p className="in fy-answer-err" role="alert">{err}</p>}
    </>
  )
}
