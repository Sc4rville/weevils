import { sessionNoticeKey } from '../../shared/notices.ts'
import { dismissNotice } from './notice-store'
import { Notice } from './notice'
import { useEffect, useState } from 'react'
import type { Session } from '../../shared/api.ts'
import { cleanAsk } from '../../shared/asks.ts'
import { api } from '../api'
import { useT } from '../i18n'
import M from '../i18n/pages'

const TOOL_NAME: Record<string, string> = { claude: 'Claude', codex: 'Codex' }

/** A real question and its labeled answers. Terminal input and key names never belong here. */
export function SessionQuestion({ session: s, onError }: { session: Session; onError: (text: string) => void }) {
  const t = useT(M)
  const [busy, setBusy] = useState(false)
  const choices = s.choices?.map((c) => c.id).join(',')
  useEffect(() => setBusy(false), [s.id, s.status, choices])
  if (s.status !== 'needs_user' || /^[›❯>]\s/.test(s.attention ?? '')) return null
  // The question read in the agent's own last message (a « Needs you: » line, a « ? » at its end): that message is
  // right above, its words are the question. A second card repeating it, reworded, only confused (2026-12-01:
  // « la conclusion écrite était suffisante »). The card stays for what the thread does not show: a live dialog on the
  // agent's screen, a permission, answers to tap. The side bar's « ? » and weevboss's thread line are unchanged.
  if (s.ask && !s.choices?.length) return null
  const choose = async (id: string) => {
    if (busy) return
    setBusy(true)
    onError('')
    try { await api.key(s.id, `choice:${id}`); dismissNotice(sessionNoticeKey(s)) }
    catch (e) { setBusy(false); onError((e as Error).message) }
  }
  return (
    <Notice closable={false} eventId={sessionNoticeKey(s)} about={s.title} className="msg band tone ask">
      <div className="in">
        <span className="who">{t.asks(TOOL_NAME[s.tool] ?? s.tool)}</span>
        {/* What the screen asks (a dialog's question, a permission in plain words), whole and without Markdown. */}
        <div className="text">{cleanAsk(s.attention || s.ask?.text || '') || t.waitingForYou}</div>
        {s.attentionDetail && (
          <details className="step-detail ask-detail">
            <summary className="step-head meta">{t.askDetails}</summary>
            <div className="step-content meta">{s.attentionDetail}</div>
          </details>
        )}
        {s.choices?.map((choice) => (
          <button key={choice.id} disabled={busy} className="choice-band" onClick={() => void choose(choice.id)}>{choice.label}</button>
        ))}
      </div>
    </Notice>
  )
}
