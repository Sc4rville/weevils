import { defineMessages } from './index'

// While content is on its way (src/ui/loading.tsx): a plain status, then, after a long wait, a calm word.
// A conversation whose thread did not load (src/ui/thread-trouble.tsx): one plain line under what it shows.
export default defineMessages({
  fr: {
    loading: 'On prépare tout…',
    slow: 'ça prend un peu plus de temps que d’habitude, ça arrive',
    threadBehind: 'Pas à jour : les derniers messages n’ont pas pu se charger. Nouvel essai…',
    threadFailed: 'Cette conversation n’a pas pu se charger. Nouvel essai…',
    lastSaid: 'Dernier message',
  },
  en: {
    loading: 'Getting things ready…',
    slow: 'taking a little longer than usual, it’s on its way',
    threadBehind: 'Not up to date: the latest messages didn’t load. Trying again…',
    threadFailed: 'This conversation didn’t load. Trying again…',
    lastSaid: 'Last message',
  },
})
