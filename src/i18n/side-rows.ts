// The session rows of a project band in the side bar of weevils next (next/src/main.tsx ProjectGroup, side-rows.ts).
import { defineMessages } from './index'

export default defineMessages({
  fr: {
    untitled: 'Sans titre',
    // After an automation's name when its row holds several runs: « Veille des prix · 5 passages ».
    runs: (n: number) => `${n} passages`,
    done: (n: number) => `${n} terminée${n > 1 ? 's' : ''}`,
    hideDone: (n: number): string => (n > 1 ? 'Masquer les terminées' : 'Masquer la terminée'),
    // The pin of a drawer in the side bar (next/src/pin.tsx), shown on hover: a tap unpins.
    unpin: 'Désépingler',
    // The strip of recent conversations started with no repo, under the projects (next/src/main.tsx LooseStrip).
    looseStrip: 'sessions isolées',
  },
  en: {
    untitled: 'Untitled',
    runs: (n: number) => `${n} runs`,
    done: (n: number) => `${n} done`,
    hideDone: (_n: number) => 'Hide done',
    unpin: 'Unpin',
    looseStrip: 'standalone sessions',
  },
})
