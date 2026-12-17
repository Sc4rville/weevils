import { useEffect, useState } from 'react'
import { Weevil } from './weevil'
import './convo/life.css'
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
type LoadingKind = 'loading' | 'feed' | 'messages' | 'opening'

export function Syncing({ className = '', kind = 'loading' }: { className?: string; kind?: LoadingKind }) {
  const t = useT(M)
  const slow = useLongWait(true)
  return (
    <span className={`syncing${className ? ` ${className}` : ''}`} role="status" aria-live="polite">
      <span className="syncing-label">{slow ? t.slow : t[kind]}</span>
    </span>
  )
}

export function WeevilLoading({ inline = false, kind = 'loading' }: { inline?: boolean; kind?: LoadingKind }) {
  return (
    <div className={`weevil-loading${inline ? ' inline' : ''}`}>
      <Weevil walking />
      <Syncing className="weevil-loading-sync" kind={kind} />
      {!inline && <div className="weevil-skeleton" aria-hidden="true">
        <div className="weevil-skeleton-card"><i /><i /><i /></div>
        <div className="weevil-skeleton-card"><i /><i /><i /></div>
      </div>}
    </div>
  )
}
