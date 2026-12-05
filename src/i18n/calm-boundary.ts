import { defineMessages } from './index'

// src/ui/calm-boundary.tsx: what the person sees when the screen itself trips over a bug. Never a red wall, never a
// stack trace: weevils reloads quietly, and only when that already happened a moment ago, one friendly line.
export default defineMessages({
  fr: {
    /** Shown the instant before the quiet reload. */
    reloading: 'Un instant, je remets l’écran d’aplomb…',
    /** A reload already happened a moment ago: one line, and the way on as a link in it. */
    snag: 'Cet écran a besoin d’un nouveau départ. Tes agents continuent de travailler pendant ce temps : ',
    again: 'rouvrir weevils',
  },
  en: {
    reloading: 'One moment, getting the screen back on its feet…',
    snag: 'This screen needs a fresh start. Your agents keep working meanwhile: ',
    again: 'open weevils again',
  },
})
