// The pages band (next/src/pages.tsx, next/src/factory.tsx « Pages ») and a page's delete (src/ui/page-delete.tsx):
// a page's sub-pages, what is being built, the settled ones folded, and deleting a page from its own screen.
// Plain words: no slug, no kind names, nothing alarming.
import { defineMessages } from './index'

export default defineMessages({
  fr: {
    // A page's chevron in the side bar: its sub-pages, unfolded or folded (read aloud only).
    showSub: (title: string, n: number) => `Montrer ${n > 1 ? `les ${n} sous-pages` : 'la sous-page'} de ${title}`,
    hideSub: (title: string) => `Replier les sous-pages de ${title}`,
    // Under a choice page's name: its options; the work goes on with the recommended one meanwhile.
    waits: (n: number) => `${n} option${n > 1 ? 's' : ''}, une recommandée`,
    building: (n: number) => (n > 1 ? `${n} en construction` : n === 1 ? 'Un en construction' : 'En construction'),
    // The settled pages, folded at the end.
    earlier: (n: number) => `${n} plus ancienne${n > 1 ? 's' : ''}`,
    hideEarlier: 'Masquer les plus anciennes',
    // Deleting a page, from its own screen: asked once, in place.
    delete: 'Supprimer cette page',
    deleteAsk: 'Supprimer cette page ?',
    deleteYes: 'Supprimer',
    deleteNo: 'Garder',
    deleteFailed: 'Pas pu la supprimer, réessaie.',
  },
  en: {
    showSub: (title: string, n: number) => `Show ${n > 1 ? `the ${n} sub-pages` : 'the sub-page'} of ${title}`,
    hideSub: (title: string) => `Fold the sub-pages of ${title}`,
    waits: (n: number) => `${n} option${n > 1 ? 's' : ''}, one recommended`,
    building: (n: number) => (n > 1 ? `${n} being built` : n === 1 ? 'One being built' : 'Being built'),
    earlier: (n: number) => `${n} earlier`,
    hideEarlier: 'Hide earlier',
    delete: 'Delete this page',
    deleteAsk: 'Delete this page?',
    deleteYes: 'Delete',
    deleteNo: 'Keep it',
    deleteFailed: 'Couldn’t delete it, try again.',
  },
})
