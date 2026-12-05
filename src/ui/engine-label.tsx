// Which AI subscription works where (r1008, Reported 2026-12-05): a quiet word, « Claude » or « ChatGPT », on a session
// that works (its row's line in the side bar, its thread's model line) and on weevboss, where one tap offers the other
// engine as a link (« use ChatGPT »), only when the person connected it. Nothing at all before the person connected an
// engine: a sign-in found on the machine is never named (server/engines-view.ts).
import { useEffect, useRef, useState } from 'react'
import type { Session, Snapshot, Tool } from '../../shared/api.ts'
import { ENGINE_NAME, otherEngine } from '../../shared/engines.ts'
import { api } from '../api'
import { useT } from '../i18n'
import M from '../i18n/engine'
import { useApp } from './app-context'

/** The engines the person connected (absent from an older weevilsd: none, so nothing is named). */
export const connectedEngines = (snap: Pick<Snapshot, 'engines'>): Tool[] => snap.engines ?? []

type BossSnap = Pick<Snapshot, 'engines' | 'setup'> & { bossEngine?: Tool }

/** The engine weevboss runs on, read in this one place: the server's own word for it when it says it (`bossEngine`),
 *  else the chosen provider; always one the person connected, never one before the first tap. */
export function bossEngine(snap: BossSnap): Tool | undefined {
  const on = connectedEngines(snap)
  if (!on.length) return undefined
  const t = snap.bossEngine ?? snap.setup?.provider
  return t && on.includes(t) ? t : on[0]
}

/** The engine to name on a session: its own, once the person connected an engine. */
export const sessionEngine = (snap: Pick<Snapshot, 'engines'>, s: Pick<Session, 'tool'>): Tool | undefined =>
  connectedEngines(snap).length ? s.tool : undefined

/** The word itself: small, the ink of the meta lines, no box. */
export function EngineName({ tool }: { tool: Tool }) {
  return <span className="engine-name">{ENGINE_NAME[tool]}</span>
}

/** weevboss's engine. With the other engine connected too, a tap on the word offers it, as one link; without, the word
 *  only says it (nothing to tap that leads nowhere). */
export function BossEngine({ className = '' }: { className?: string }) {
  const { snap } = useApp()
  const t = useT(M)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const box = useRef<HTMLSpanElement>(null)
  // Open, a tap anywhere else puts the offer away: it never stays over the thread.
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    addEventListener('pointerdown', away)
    return () => removeEventListener('pointerdown', away)
  }, [open])
  const on = bossEngine(snap)
  if (!on) return null
  const other = otherEngine(on)
  const offer = connectedEngines(snap).includes(other)
  const name = ENGINE_NAME[on]
  const use = async () => {
    setBusy(true)
    setErr('')
    try {
      await api.bossEngine(other)
      setOpen(false)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <span ref={box} className={`boss-engine ${className}`}>
      {offer ? (
        <button type="button" className="engine-name engine-tap" aria-label={t.bossOn(name)} aria-expanded={open} onClick={() => (setOpen((v) => !v), setErr(''))}>
          {name}
        </button>
      ) : (
        <span className="engine-name" aria-label={t.bossOn(name)}>{name}</span>
      )}
      {offer && open && (
        <span className="engine-offer">
          <span className="engine-sep" aria-hidden> · </span>
          {err ? <span className="engine-err" role="status">{err}</span> : (
            <button type="button" className="living lk-preview engine-use" disabled={busy} onClick={() => void use()}>{t.use(ENGINE_NAME[other])}</button>
          )}
        </span>
      )}
    </span>
  )
}
