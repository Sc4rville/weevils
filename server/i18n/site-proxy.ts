// Messages of server/site-proxy.ts: the short page shown in a site's frame when it cannot be shown.
import { defineMessages } from '../i18n.ts'

export default defineMessages({
  fr: {
    expiredTitle: 'Ce lien a expiré',
    expiredLine: 'Rouvre le site depuis weevils.',
    downTitle: 'Ce site ne répond pas',
    downLine: 'Il s’est peut-être arrêté. Demande à sa conversation de le relancer, puis recharge.',
    awayTitle: 'Son ordinateur est hors d’atteinte',
    awayLine: 'Ce site tourne sur un ordinateur que weevils ne joint pas en ce moment. Il s’ouvrira ici dès son retour.',
    oldTitle: 'Son ordinateur doit se mettre à jour',
    oldLine: 'Le weevils de cet ordinateur est plus ancien que les sites dans l’app : il se met à jour tout seul, puis le site s’ouvre ici.',
  },
  en: {
    expiredTitle: 'This link has expired',
    expiredLine: 'Open the site again from weevils.',
    downTitle: 'This site isn’t answering',
    downLine: 'It may have stopped. Ask its conversation to start it again, then reload.',
    awayTitle: 'Its computer is out of reach',
    awayLine: 'This site runs on a computer weevils can’t reach right now. It opens here again once that computer is back.',
    oldTitle: 'Its computer needs an update',
    oldLine: 'weevils on that computer is older than sites in the app: it updates by itself, then the site opens here.',
  },
})
