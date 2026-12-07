import { defineMessages } from '../i18n.ts'

/** The one calm line in « for you » when this install stops getting new versions (server/updates.ts stuckNotice). */
export default defineMessages({
  fr: {
    title: 'weevils ne se met plus à jour',
    text: (since: string, why: string) => `Depuis le ${since}, ${why}. Réglages → Version le règle en un tap.`,
    unreachable: 'il n’arrive plus à joindre l’endroit d’où viennent les nouvelles versions',
    checks: 'les nouvelles versions ne passent pas leurs vérifications ici',
    ownChanges: 'tes propres changements bloquent la mise à jour',
    nodir: 'il ne retrouve plus son propre dossier',
    failed: 'les dernières versions ne démarrent pas ici : il reste sur celle qui marche',
    busy: 'tes agents ne s’arrêtent jamais assez longtemps pour qu’une nouvelle version passe',
    noCheck: 'sa vérification des nouvelles versions ne tourne plus',
  },
  en: {
    title: 'weevils isn’t updating',
    text: (since: string, why: string) => `Since ${since}, ${why}. Settings → Version fixes it in one tap.`,
    unreachable: 'it can’t reach where new versions come from',
    checks: 'new versions don’t pass their checks here',
    ownChanges: 'your own changes are in the way of the update',
    nodir: 'it can’t find its own folder',
    failed: 'the latest versions don’t start here, so it stays on the one that works',
    busy: 'your agents never pause long enough for a new version to go in',
    noCheck: 'its check for new versions stopped running',
  },
})
