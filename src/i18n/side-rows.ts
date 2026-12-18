// The session rows of a project band in the side bar of weevils next (next/src/main.tsx ProjectGroup, side-rows.ts).
import { defineMessages } from './index'

export default defineMessages({
  fr: {
    untitled: 'Sans titre',
    seeAll: 'Tout voir',
    showLess: 'Voir moins',
    seeAllWaiting: 'Tout voir — une conversation attend votre réponse',
    done: (n: number) => `${n} terminée${n > 1 ? 's' : ''}`,
    hideDone: (n: number): string => (n > 1 ? 'Masquer les terminées' : 'Masquer la terminée'),
    // The pin of a drawer in the side bar (next/src/pin.tsx), shown on hover: a tap unpins.
    unpin: 'Désépingler',
    // The same pin when what it holds waits in Your factory (a category, a repo of Projects): a tap pins it.
    pin: 'Épingler',
    // The rows of conversations started with no repo while they work, under weevboss (next/src/main.tsx LooseRows): their label for screen readers.
    looseRows: 'conversations sans dépôt en cours',
    // The strip at the top of weevboss's screen (next/src/main.tsx RecentStrip): « Revenir à <title> », for screen readers.
    backTo: 'Revenir à',
  },
  en: {
    untitled: 'Untitled',
    seeAll: 'See all',
    showLess: 'Show less',
    seeAllWaiting: 'See all — a conversation needs your reply',
    done: (n: number) => `${n} done`,
    hideDone: (_n: number) => 'Hide done',
    unpin: 'Unpin',
    pin: 'Pin',
    looseRows: 'conversations with no repo, at work',
    backTo: 'Back to',
  },
})
