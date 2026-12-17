// Wide reading (2026-12-17): on a large screen, a thread's column can take more of the width. One small sign at the
// top of the thread (two arrows apart, or together once wide) switches it, remembered on this device. A phone never
// sees it (next.css hides it and keeps the column as it is). The width itself is one token, --read-w (next.css).
import { useSyncExternalStore } from 'react'
import { Icon } from '../../src/ui/icons.tsx'
import { useT } from '../../src/i18n/index.ts'
import M from '../../src/i18n/thread.ts'

const KEY = 'weevils-wide'
const listeners = new Set<() => void>()
const read = () => { try { return localStorage.getItem(KEY) === '1' } catch { return false } }
const apply = (on: boolean) => { if (on) document.documentElement.dataset.wide = '1'; else delete document.documentElement.dataset.wide }
if (typeof document !== 'undefined') apply(read())

export function setWide(on: boolean) {
  try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY) } catch { /* private mode: this visit only */ }
  apply(on)
  listeners.forEach((l) => l())
}
export const useWide = () => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), read, () => false)

/** The sign itself, in the row it sits in (weevboss's rail, a session's header), with that row's own button class. */
export function WideToggle({ className }: { className: string }) {
  const wide = useWide()
  const t = useT(M)
  const label = wide ? t.narrow : t.widen
  return (
    <button type="button" className={`${className} nx-wide-btn`} aria-pressed={wide} aria-label={label} title={label} onClick={() => setWide(!wide)}>
      <Icon name={wide ? 'narrow' : 'widen'} />
    </button>
  )
}
