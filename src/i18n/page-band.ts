// The pages band (next/src/pages.tsx, next/src/factory.tsx « Pages ») and a page's delete (src/ui/page-delete.tsx):
// what waits on the person, what is being built, the settled ones folded, and deleting a page from its own screen.
// Plain words: no slug, no kind names, nothing alarming.
import { defineMessages } from './index'

export default defineMessages({
  fr: {
    // Under a page's name, only when something waits on it.
    waits: (n: number) => (n > 1 ? `${n} choix t’attendent` : 'Un choix t’attend'),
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
    waits: (n: number) => (n > 1 ? `${n} choices wait for you` : 'A choice waits for you'),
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
