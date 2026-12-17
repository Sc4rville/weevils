// Continue here (2026-12-17): a conversation the person runs by hand in a terminal (Session.watchOnly) is read in the
// app, and moves into a weevils pane on one tap (server/core.ts continueHere). Shared by the session pages (pages.tsx,
// calm.tsx).
import { useState } from 'react'
import type { Session } from '../../shared/api.ts'
import { api } from '../api'
import { useT } from '../i18n'
import M from '../i18n/pages'

/** A conversation weevils cannot write to because it runs in a terminal of its own: the box says so, in one line (and,
 *  asked to continue here during a turn, that it will once the turn ends). */
export const terminalPlaceholder = (t: { inTerminal: (m?: string) => string; continuesSoon: string }, s: Session, machines: { id: string; name: string }[]) =>
  [t.inTerminal(machines.find((m) => m.id === s.machineId)?.name), s.continueHere === 'waiting' ? t.continuesSoon : ''].filter(Boolean).join(' ')

/**
 * Continue here, in the box of a conversation run by hand in a terminal (Session.watchOnly): one tap in the tap colours
 * among the box's own buttons, nothing laid over it. The server waits for the turn to end, stops that terminal's
 * process the way closing its window does and resumes the same conversation in a weevils pane; the box then takes
 * messages like any other. While it waits, the same tap cancels.
 */
export function ContinueHere({ session: s, onError }: { session: Session; onError: (e: string | null) => void }) {
  const t = useT(M)
  const [busy, setBusy] = useState(false)
  const waiting = s.continueHere === 'waiting'
  const tap = async () => {
    setBusy(true)
    onError(null)
    try {
      await api.continueHere(s.id, waiting)
    } catch (e) {
      onError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <button type="button" className="link living lk-do continue-here" disabled={busy} aria-busy={busy || undefined} aria-label={waiting ? t.continueCancel : t.continueHereLabel} onClick={() => void tap()}>
      {waiting ? t.continueCancel : t.continueHere}
    </button>
  )
}

