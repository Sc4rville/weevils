import { defineMessages } from '../i18n.ts'

/** A session's result card while its work is not live yet (server/foryou-live.ts): its title, what is left. */
export default defineMessages({
  fr: {
    merge: 'Prêt, pas encore fusionné',
    build: 'Prêt, pas encore en service : attend une reconstruction de l’app',
    restart: 'Prêt, pas encore en service : attend un redémarrage',
    'build+restart': 'Prêt, pas encore en service : attend une reconstruction et un redémarrage',
  },
  en: {
    merge: 'Ready, not merged yet',
    build: 'Ready, not live yet: waits for a rebuild of the app',
    restart: 'Ready, not live yet: waits for a restart',
    'build+restart': 'Ready, not live yet: waits for a rebuild and a restart',
  },
})
