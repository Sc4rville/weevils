// Tempo in the app (docs/product/tempo.md): one global mode, a line on every meter. Its screen lives in Your factory
// (next/src/factory.tsx TempoCells); here, what both apps share: the view and its changes (useTempo), the meter the
// bar shows, a repo's priority star on its Requests page, and the classic app's one line in Settings.

import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { TEMPO_MODES, nextPriority, rankOf, type MeterView, type Priority, type TempoMode, type TempoView } from '../../shared/tempo.ts'
import { api } from '../api'
import { useT } from '../i18n'
import M from '../i18n/tempo'
import { useApp } from './app-context'
import { Icon } from './icons'
import { PRIORITY_ICONS, TEMPO_ICONS } from './tempo-icons'
import './tempo.css'

let shared: { v: TempoView | null; at: number; inflight: Promise<TempoView | null> | null } = { v: null, at: 0, inflight: null }
const subs = new Set<(v: TempoView) => void>()
const publish = (v: TempoView) => {
  shared = { v, at: Date.now(), inflight: null }
  for (const f of subs) f(v)
}
/** Test hook. */
export function resetTempo() {
  shared = { v: null, at: 0, inflight: null }
}

export interface TempoActions {
  setMode: (mode: TempoMode) => Promise<void>
  setPriority: (repo: string, p: Priority) => Promise<void>
  setMoneyCap: (usd: number) => Promise<void>
}

/** The Tempo view, shared by every control on screen; read again at most once a minute while the app changes (the
 *  server reads the meters every 2 minutes). */
export function useTempo(): [TempoView | null, TempoActions] {
  const { snap } = useApp()
  const [v, setV] = useState<TempoView | null>(shared.v)
  useEffect(() => {
    subs.add(setV)
    return () => void subs.delete(setV)
  }, [])
  useEffect(() => {
    if (Date.now() - shared.at < 60_000 || shared.inflight) return
    // No Tempo on this server (another machine, an older weevilsd): no control, nothing else changes.
    shared.inflight = Promise.resolve().then(() => api.tempo()).then((x) => (publish(x), x)).catch(() => ((shared.inflight = null), null))
  }, [snap.version])
  return [v, {
    setMode: async (mode) => publish(await api.setTempo(mode)),
    setPriority: async (repo, p) => publish(await api.setPriority(repo, p)),
    setMoneyCap: async (usd) => publish(await api.setMoneyCap(usd)),
  }]
}

/** The meter the bar shows (the server's choice: the one nearest its line), or none read yet. */
export const mainMeter = (v: TempoView): MeterView | undefined => (v.main == null ? undefined : v.meters[v.main])
/** Every meter, the bar's first, then Claude's before Codex, the week before the 5-hour window and Fable's cap. */
export function metersInOrder(v: TempoView): MeterView[] {
  const rank = (m: MeterView) => (m.provider === 'claude' ? 0 : 10) + (m.window === 'week' ? 0 : m.window === 'five' ? 1 : 2)
  const main = mainMeter(v)
  return [...v.meters].sort((a, b) => (a === main ? -1 : b === main ? 1 : rank(a) - rank(b)))
}
/** A tap on a cell: that mode, or Pause on the mode already set. */
export const modeAfterTap = (current: TempoMode, tapped: TempoMode): TempoMode => (tapped === current ? 'pause' : tapped)
/** The classic line's tap: the next mode, past Max back to Pause. */
export const nextMode = (m: TempoMode): TempoMode => TEMPO_MODES[(rankOf(m) + 1) % TEMPO_MODES.length]
/** Dollars, whole when they are. */
export const usd = (x: number) => `$${Number.isInteger(x) ? x : x.toFixed(2)}`

/** A repo's priority, at the top of its Requests page: a star (dim Normal, lit Focus), two bars for Hold; a tap
 *  cycles Normal → Focus → Hold. */
export function PriorityStar({ repo }: { repo: string }) {
  const t = useT(M)
  const [v, act] = useTempo()
  if (!v) return null
  const p: Priority = v.priorities[repo] ?? 'normal'
  return (
    <button type="button" className={`ch tempo-ch tempo-star tempo-${p}`} aria-label={t.priorityAria(t.priority(p))} title={t.priority(p)}
      onClick={() => {
        navigator.vibrate?.(6)
        void act.setPriority(repo, nextPriority(p)).catch(() => undefined)
      }}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={p} className="tempo-ic" initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }} transition={{ duration: 0.18 }}>
          <Icon name={PRIORITY_ICONS[p]} />
        </motion.span>
      </AnimatePresence>
    </button>
  )
}

/** The global Tempo, a line of the classic app's Settings band: its icon and name; a tap sets the next mode. */
export function TempoLine() {
  const t = useT(M)
  const [v, act] = useTempo()
  if (!v) return null
  return (
    <button type="button" className="row tempo-row" aria-label={t.globalAria(t.name(v.mode))} onClick={() => void act.setMode(nextMode(v.mode)).catch(() => undefined)}>
      <span className="in">
        <span className="st" aria-hidden><Icon name={TEMPO_ICONS[v.mode]} /></span>
        <span className="stack-text"><span className="ellipsis">{t.title}</span></span>
        <span className="val">{t.name(v.mode)}</span>
      </span>
    </button>
  )
}
