import { useEffect, useState } from 'react'
import { Weevil } from './weevil'
import './convo/life.css'
import { useT } from '../i18n'
import M from '../i18n/loading'

/** How long to wait before announcing a delay to assistive technology. */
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

// A sighted reader sees only the scene. The live region stays in the accessibility tree,
// including when the request runs long or motion is disabled.
type LoadingKind = 'loading' | 'feed' | 'messages' | 'opening'

function Announcement({ label }: { label: string }) {
  return <span className="wv-announcement" role="status">{label}</span>
}

export function Syncing({ kind = 'loading' }: { kind?: LoadingKind }) {
  const t = useT(M)
  const slow = useLongWait(true)
  return <Announcement label={slow ? t.slow : t[kind]} />
}

/** Fits a single row without covering a conversation or moving its controls. Still: the weevil walks in one place
 *  only, under the last message of the thread being written (convo/presence.tsx, 2026-12-18: « l'animation … marche
 *  dans des endroits random »); a wait elsewhere shows it resting, its words said to the screen reader. */
export function WeevilMark({ label }: { label: string; resting?: boolean }) {
  return (
    <span className="wv-mark">
      <Weevil miniature walking={false} />
      <Announcement label={label} />
    </span>
  )
}

export function WeevilEmpty({ label, className = '', inline = false }: { label: string; className?: string; inline?: boolean }) {
  return (
    <div className={`weevil-empty${inline ? ' inline' : ''} ${className}`}>
      <Weevil />
      <Announcement label={label} />
    </div>
  )
}

export function WeevilLoading({ inline = false, kind = 'loading' }: { inline?: boolean; kind?: LoadingKind }) {
  return (
    <div className={`weevil-loading${inline ? ' inline' : ''}`}>
      {/* A page that opens walks; a thread or a list loading inside a screen rests (the walk is the writing's own). */}
      <Weevil walking={!inline} />
      <Syncing kind={kind} />
      {!inline && <div className="weevil-skeleton" aria-hidden="true">
        <div className="weevil-skeleton-card"><i /><i /><i /></div>
        <div className="weevil-skeleton-card"><i /><i /><i /></div>
      </div>}
    </div>
  )
}
