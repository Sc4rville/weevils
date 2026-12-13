import { defineMessages } from './index'

// A project's running site, opened inside the app (next/src/sites.tsx, server/site-proxy.ts).
export default defineMessages({
  fr: {
    /** The link inside an unfolded project with one site running. */
    open: 'Voir le site',
    /** The row when the project runs several. */
    openNamed: (name: string) => `Voir ${name}`,
    kicker: 'site',
    frame: 'site',
    reload: 'recharger',
    openTab: 'ouvrir dans un onglet',
    opening: 'Ouverture du site…',
    goneTitle: 'Ce site ne tourne plus',
    goneLine: 'Il s’est arrêté. Demande à sa conversation de le relancer : il revient ici tout seul.',
  },
  en: {
    open: 'See the site',
    openNamed: (name: string) => `See ${name}`,
    kicker: 'site',
    frame: 'site',
    reload: 'reload',
    openTab: 'open in a tab',
    opening: 'Opening the site…',
    goneTitle: 'This site isn’t running anymore',
    goneLine: 'It stopped. Ask its conversation to start it again: it comes back here by itself.',
  },
})
