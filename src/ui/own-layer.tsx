import { useEffect, useState } from 'react'
import { applyLayer, type LayerState } from '../custom-layer'
import { useT } from '../i18n'
import M from '../i18n/own-layer'
import { useApp } from './app-context'

/** How long the calm line stays, unless dismissed. */
const SHOWN_MS = 15_000

/**
 * Mounted once by each app (beside ThemeTryLayer): keeps the person's own layer on this page as the snapshot describes
 * it (src/custom-layer.ts), and when the app opened without it, says so once, low on the screen, in the theme's own
 * colours: never an alert.
 */
export function OwnLayer() {
  const t = useT(M)
  const custom = useApp().snap?.config?.custom
  const [state, setState] = useState<{ s: LayerState; at: number }>({ s: 'off', at: 0 })
  const key = custom ? `${custom.rev}:${custom.style}:${custom.themes.map((x) => `${x.id}=${x.name}=${x.color ?? ''}`).join(',')}` : ''
  useEffect(() => applyLayer(custom, { onState: (s) => setState((p) => (p.s === s ? p : { s, at: Date.now() })) }),
    // The layer as the snapshot describes it: a new object at every snapshot, the same layer as long as this holds.
    [key])
  const [, tick] = useState(0)
  const out = state.s === 'skipped' || state.s === 'safe'
  useEffect(() => {
    if (!out) return
    const id = setTimeout(() => tick((n) => n + 1), Math.max(0, state.at + SHOWN_MS - Date.now()) + 50)
    return () => clearTimeout(id)
  }, [out, state.at])
  if (!out || Date.now() >= state.at + SHOWN_MS) return null
  return (
    <div className="theme-try-line own-layer-line" role="status">
      <span>{state.s === 'safe' ? t.safe : t.leftOut}</span>
      <a className="living lk-preview" href="#" onClick={(e) => { e.preventDefault(); setState({ s: state.s, at: 0 }) }}>{t.ok}</a>
    </div>
  )
}
