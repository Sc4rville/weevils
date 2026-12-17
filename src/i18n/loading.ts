import { defineMessages } from './index'

// While content is on its way (src/ui/loading.tsx): a plain status, then, after a long wait, a calm word.
// A conversation whose thread did not load (src/ui/thread-trouble.tsx): one plain line under what it shows.
export default defineMessages({
  fr: {
    loading: 'On prépare tout…',
    opening: 'Ouverture de weevils…',
    feed: 'Recherche de nouveaux posts…',
    messages: 'Chargement des messages…',
    slow: 'Ça prend plus de temps que prévu…',
    threadBehind: 'Pas à jour : les derniers messages n’ont pas pu se charger. Nouvel essai…',
    threadFailed: 'Cette conversation n’a pas pu se charger. Nouvel essai…',
    lastSaid: 'Dernier message',
  },
  en: {
    loading: 'Getting things ready…',
    opening: 'Opening weevils…',
    feed: 'Checking for new posts…',
    messages: 'Loading messages…',
    slow: 'This is taking longer than usual…',
    threadBehind: 'Not up to date: the latest messages didn’t load. Trying again…',
    threadFailed: 'This conversation didn’t load. Trying again…',
    lastSaid: 'Last message',
  },
})
