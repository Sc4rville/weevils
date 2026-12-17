// Tempo's icons, in one place (src/ui/icons.tsx draws them on weevils' own grid: one square-cut line, System's look):
// each mode a tank filled to its line, and a repo's priority (the star: dim for Normal, lit for Focus; Hold, two bars).
import type { Priority, TempoMode } from '../../shared/tempo.ts'
import type { IconName } from './icons'

export const TEMPO_ICONS: Record<TempoMode, IconName> = {
  pause: 'tempoPause',
  standby: 'tempoStandby',
  cruise: 'tempoCruise',
  turbo: 'tempoTurbo',
  max: 'tempoMax',
  off: 'tempoMax',
}

export const PRIORITY_ICONS: Record<Priority, IconName> = { normal: 'star', focus: 'star', hold: 'pause' }
