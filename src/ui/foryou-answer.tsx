// A « needs you » post answered from For you itself, on a phone as on a computer (2026-12-07: on a phone the post
// offered nothing to tap, and its sheet only a box whose words can't answer an on-screen choice). Under the post: the
// session's live answers as coloured links (the same choice the thread's question line sends, session-question.tsx),
// then « Answer », which opens where to write (the sheet on a phone, the conversation beside For you on a computer).
// A question weevboss read in a finished turn has no screen to tap: its short answers are the post's own (act), each
// sent into the session with the question quoted on top (server/foryou.ts).
import { useEffect, useState } from 'react'
import type { Session } from '../../shared/api.ts'
import type { ForYouItem } from '../../shared/foryou.ts'
import { sessionNoticeKey } from '../../shared/notices.ts'
import { api } from '../api'
import { useT } from '../i18n'
import M from '../i18n/foryou'
import { useApp } from './app-context'
import { ChoiceCard } from './choice-card'
import { dismissNotice } from './notice-store'

/** The session a question post waits on, while it still waits on an answer to tap on its screen. */
export function waitingChoices(item: ForYouItem, sessions: readonly Session[]): { session: Session; choices: { id: string; label: string }[] } | null {
  if (item.kind !== 'session' || item.tone !== 'question' || !item.sessionId) return null
  const s = sessions.find((x) => x.id === item.sessionId)
  // A typed prompt on the screen (« › … ») is not a choice; a question with nothing to tap gets the box only.
  if (!s || s.status !== 'needs_user' || /^[›❯>]\s/.test(s.attention ?? '') || !s.choices?.length) return null
  return { session: s, choices: s.choices.slice(0, 8) }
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

/** A read question's own answers (no live screen to tap): the post's actions, when it has them. */
export const ownAnswers = (item: ForYouItem): { id: string; label: string }[] =>
  item.kind === 'session' && item.tone === 'question' ? (item.actions ?? []).filter((a) => a.id.startsWith('opt:')).slice(0, 4) : []

/** Under a « needs you » post: its answers as one card (choice-card.tsx: an aligned list, ticks when they combine, one
 *  Send), then « Answer ». Answers that combine are toggled on the agent's screen one by one, then its own « Submit ».
 *  A question weevboss read in a finished turn has no screen: its own answers, one pick sent by the post (act). */
export function AnswerLine({ item, write, act }: { item: ForYouItem; write?: () => void; act?: (action: string) => Promise<void> }) {
  const t = useT(M)
  const { live, chosen, err, choose } = useChoose(item)
  const [sentMany, setSentMany] = useState<string[] | null>(null)
  const [manyErr, setManyErr] = useState('')
  if (!asksYou(item)) return null
  const submit = live?.session.multiChoice?.submit
  const many = !!live?.session.multiChoice
  const own = !live && act ? ownAnswers(item) : []
  const options = live ? live.choices.filter((c) => c.id !== submit).map((c) => ({ id: c.id, label: c.label.replace(/^✓\s+/, '') })) : own
  // Ticked already on the agent's screen: shown ticked, and only what changes is toggled there.
  const initial = live ? live.choices.filter((c) => c.id !== submit && /^✓\s/.test(c.label)).map((c) => c.id) : []
  const send = async (ids: string[]) => {
    if (!live) {
      if (!act || !ids[0]) return
      setManyErr('')
      setSentMany(ids.slice(0, 1))
      try {
        await act(ids[0])
      } catch (e) {
        setSentMany(null)
        setManyErr((e as Error).message)
        throw e
      }
      return
    }
    if (!many) return choose(ids[0])
    setManyErr('')
    setSentMany(ids)
    try {
      for (const id of options.map((c) => c.id).filter((id) => ids.includes(id) !== initial.includes(id))) await api.key(live.session.id, `choice:${id}`)
      if (submit) await api.key(live.session.id, `choice:${submit}`)
      dismissNotice(sessionNoticeKey(live.session))
    } catch (e) {
      setSentMany(null)
      setManyErr((e as Error).message)
      throw e
    }
  }
  const said = sentMany ? options.filter((c) => sentMany.includes(c.id)).map((c) => c.label) : chosen ? options.filter((c) => c.id === chosen).map((c) => c.label) : null
  return (
    <>
      {options.length > 0 && (
        <div className="in fy-choose-plain">
          {said ? (
            <ul className="fy-dec-said">{(said.length ? said : [t.decisionNone]).map((l) => <li key={l}><span aria-hidden>✓ </span>{l}</li>)}</ul>
          ) : <ChoiceCard choices={options} many={many} onSend={send} initial={many ? initial : []} />}
        </div>
      )}
      {write && !said && (
        <p className="in fy-answer">
          <button type="button" className="living lk-open" data-look="field" onClick={write} aria-haspopup="dialog">{t.tapAnswer}</button>
        </p>
      )}
      {(err || manyErr) && <p className="in fy-answer-err" role="alert">{err || manyErr}</p>}
    </>
  )
}
