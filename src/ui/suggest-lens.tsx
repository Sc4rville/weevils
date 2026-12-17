// The bulb left of weevboss's « + » (2026-12-17): the lens of the reply suggestions (server/reply-suggestions.ts). A tap
// unfolds the choices where the box has clean room: to the bulb's left when the box is wide enough to hold them there
// (a computer: the empty part of the box left of the row), else in the suggestions' own row, under the field's first
// line (a phone), where they take the suggestions' place and the box keeps its height. The choices are the
// suggestions' own soft tone, the one in use a step stronger: no outline, no line, no badge. Off dims the bulb.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { SUGGEST_MODES, type SuggestMode } from '../../shared/suggest-mode.ts'
import { useT } from '../i18n'
import M from '../i18n/bits'
import { Icon } from './icons'

export type LensPlace = 'aside' | 'row'

export function SuggestLens({ mode, onChoose, onPlace }: { mode: SuggestMode; onChoose: (m: SuggestMode) => void; onPlace: (p: LensPlace | null) => void }) {
  const t = useT(M)
  const [open, setOpen] = useState(false)
  const [place, setPlace] = useState<LensPlace>('aside')
  const [at, setAt] = useState<{ right: number; bottom: number } | null>(null)
  const bulb = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const label: Record<SuggestMode, string> = { auto: t.suggestAuto, entrepreneur: t.suggestEntrepreneur, learner: t.suggestLearner, off: t.suggestOff }

  // Where there is room: measured before the frame is painted, so the menu never shows in the wrong place first.
  useLayoutEffect(() => {
    if (!open) {
      setPlace('aside')
      setAt(null)
      onPlace(null)
      return
    }
    const b = bulb.current
    const m = menu.current
    const form = b?.closest('form')
    if (!b || !m || !form || place !== 'aside' || at) return
    const br = b.getBoundingClientRect()
    const fr = form.getBoundingClientRect()
    const room = br.left - fr.left - 12
    if (m.offsetWidth > room) {
      setPlace('row')
      onPlace('row')
    } else {
      setAt({ right: fr.right - br.left + 6, bottom: fr.bottom - br.bottom + (br.height - m.offsetHeight) / 2 })
      onPlace('aside')
    }
  }, [open, place, at])

  // A tap anywhere else, or Escape, folds it back.
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      const n = e.target as Node
      if (!bulb.current?.contains(n) && !menu.current?.contains(n)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', away, true)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  return (
    <>
      <button ref={bulb} type="button" className="tool-btn suggest-bulb" data-off={mode === 'off' || undefined} aria-label={t.suggestLens} title={t.suggestLens}
        aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="bulb" />
      </button>
      {open && (
        <div ref={menu} className="lens-menu" data-place={place} role="menu" aria-label={t.suggestLens}
          style={place === 'aside' ? (at ? { right: at.right, bottom: at.bottom } : { visibility: 'hidden' }) : undefined}
          onTouchStart={(e) => e.stopPropagation()} onTouchMove={(e) => e.stopPropagation()} onTouchEnd={(e) => e.stopPropagation()}>
          {SUGGEST_MODES.map((m, i) => (
            <button key={m} type="button" role="menuitemradio" aria-checked={m === mode} className="suggest lens-choice" data-on={m === mode || undefined}
              style={i ? { animationDelay: `${i * 30}ms` } : undefined}
              onClick={() => { setOpen(false); if (m !== mode) onChoose(m) }}>
              {label[m]}
            </button>
          ))}
        </div>
      )}
    </>
  )
}
