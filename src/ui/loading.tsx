import { useEffect, useState } from 'react'
import { Weevil } from './weevil'
import { usePageHidden } from './convo/presence'
import { useT } from '../i18n'
import M from '../i18n/loading'

/** How long content may take before the waiting line says so (calmly). */
export const LONG_WAIT_MS = 20_000

/** true once <on> has held for <ms> without a break (false again as soon as it stops). */
export function useLongWait(on: boolean, ms = LONG_WAIT_MS): boolean {
  const [long, setLong] = useState(false)
  useEffect(() => {
    setLong(false)
    if (!on) return
    const t = setTimeout(() => setLong(true), ms)
    return () => clearTimeout(t)
  }, [on, ms])
  return on && long
}

/** A plain loading status, then a patient long-wait message. */
export function Syncing({ className = '' }: { className?: string }) {
  const t = useT(M)
  const slow = useLongWait(true)
  return (
    <span className={`syncing${className ? ` ${className}` : ''}`} role="status" aria-live="polite">
      <span className="syncing-pulse" aria-hidden><i /><i /><i /></span>
      <span className="syncing-label">{slow ? t.slow : t.loading}</span>
    </span>
  )
}

export function WeevilLoading({ inline = false }: { inline?: boolean }) {
  const hidden = usePageHidden()
  return (
    <div className={`weevil-loading${inline ? ' inline' : ''}${hidden ? ' paused' : ''}`}>
      <div className="weevil-loading-stage" aria-hidden><Weevil walking /></div>
      <Syncing className="weevil-loading-sync" />
      {!inline && <div className="weevil-skeleton" aria-hidden="true">
        {[0, 1].map((n) => <div className="weevil-skeleton-card" key={n}><i /><i /><i /><i /></div>)}
      </div>}
    </div>
  )
}
