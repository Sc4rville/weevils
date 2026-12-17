import { defineMessages } from '../i18n.ts'

/** A session's result card while its work is not live yet (server/foryou-live.ts): its title, what is left. */
export default defineMessages({
  fr: {
    merge: 'Prêt, pas encore dans l’app',
    build: 'Prêt, dans l’app au prochain redémarrage',
    restart: 'Prêt, dans l’app au prochain redémarrage',
    'build+restart': 'Prêt, dans l’app au prochain redémarrage',
  },
  en: {
    merge: 'Ready, not in the app yet',
    build: 'Ready, in the app after the next restart',
    restart: 'Ready, in the app after the next restart',
    'build+restart': 'Ready, in the app after the next restart',
  },
})
