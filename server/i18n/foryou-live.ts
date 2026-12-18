import { defineMessages } from '../i18n.ts'

/** A session's result card while its work is not live yet (server/foryou-live.ts): its title, what is left. */
export default defineMessages({
  fr: {
    next: 'Disponible dans Next',
    integrated: 'Intégré au code · pas encore en service',
    nextSplit: 'Interface Next disponible · serveur inchangé',
    split: 'Interface intégrée · moteur en préparation',
    preview: 'Aperçu · pas encore dans votre app',
    preparing: 'Intégration en cours · pas encore dans votre app',
    running: 'Intégré à votre app',
    unknown: 'Disponibilité dans votre app non confirmée',
    merge: 'Intégration en attente',
    build: 'Préparation en cours',
    restart: 'Préparation en cours',
    'build+restart': 'Préparation en cours',
  },
  en: {
    next: 'Available in Next',
    integrated: 'Integrated into the code · not live yet',
    nextSplit: 'Next interface available · server unchanged',
    split: 'Interface included · backend being prepared',
    preview: 'Preview · not in your app yet',
    preparing: 'Being integrated · not in your app yet',
    running: 'Included in your app',
    unknown: 'Availability in your app unconfirmed',
    merge: 'Awaiting integration',
    build: 'Being prepared',
    restart: 'Being prepared',
    'build+restart': 'Being prepared',
  },
})
