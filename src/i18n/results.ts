import { defineMessages } from './index'

export default defineMessages({
  fr: {
    fresh: (n: number) => (n === 1 ? '1 nouveau résultat' : `${n} nouveaux résultats`),
    allSeen: 'Tout est vu',
    show: 'voir les nouveaux résultats',
    hide: 'replier les résultats',
    digest: 'ce qui est revenu',
    more: (n: number) => (n === 1 ? '1 de plus' : `${n} de plus`),
  },
  en: {
    fresh: (n: number) => (n === 1 ? '1 new result' : `${n} new results`),
    allSeen: 'All seen',
    show: 'show the new results',
    hide: 'fold the results',
    digest: 'what came back',
    more: (n: number) => `${n} more`,
  },
})
