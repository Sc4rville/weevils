import { defineMessages } from './index'

// The person's own column at the top of next's side bar, its page « Just for you », and on weevils' author's install
// what waits for the next version (next/src/own.tsx, next/src/main.tsx OwnGroup, server/own-column.ts).
export default defineMessages({
  fr: {
    /** The column's name when no name is known. */
    you: 'toi',
    openBoss: 'Ouvrir weevboss',
    openOwn: (name: string) => `Ouvrir ${name}`,
    newOwn: 'Nouvelle conversation sans dépôt',
    title: 'Rien que pour toi',
    intro: 'Ce qui n’est qu’à toi sur ce weevils. Ça vit en dehors de son code : aucune mise à jour n’y touche.',
    ownFiles: 'Tes fichiers',
    ownFilesMeta: 'ta config et ta couche à toi',
    memory: 'Mémoire',
    memoryMeta: 'ce que weevboss garde en tête pour toi',
    automations: 'Automatisations',
    pages: 'Pages',
    none: 'aucune pour l’instant',
    look: 'Ton apparence',
    ownThemes: (n: number) => `${n} thème${n > 1 ? 's' : ''} à toi`,
    requests: 'Tes demandes',
    // ---- weevils' author: the product column
    released: (v: string, date: string) => `Version publiée : weevils ${v}${date ? ` · ${date}` : ''}`,
    noRelease: 'Pas encore de version numérotée.',
    waiting: (n: number) => `Sur next, en attente de la prochaine version : ${n} changement${n > 1 ? 's' : ''}`,
    nothing: 'Rien de nouveau sur next depuis cette version.',
    more: (n: number) => `et ${n} de plus`,
    /** The quiet row under « weevils » in the side bar. */
    sideLine: (v: string, n: number) => `${v ? `${v} publiée · ` : ''}${n ? `${n} en attente sur next` : 'rien en attente sur next'}`,
  },
  en: {
    you: 'you',
    openBoss: 'Open weevboss',
    openOwn: (name: string) => `Open ${name}`,
    newOwn: 'New conversation with no repo',
    title: 'Just for you',
    intro: 'What is yours alone on this weevils. It lives outside its code: no update touches it.',
    ownFiles: 'Your files',
    ownFilesMeta: 'your config and your own layer',
    memory: 'Memory',
    memoryMeta: 'what weevboss keeps in mind for you',
    automations: 'Automations',
    pages: 'Pages',
    none: 'none yet',
    look: 'Your look',
    ownThemes: (n: number) => `${n} theme${n > 1 ? 's' : ''} of your own`,
    requests: 'Your requests',
    released: (v: string, date: string) => `Released: weevils ${v}${date ? ` · ${date}` : ''}`,
    noRelease: 'No numbered version yet.',
    waiting: (n: number) => `On next, waiting for the next version: ${n} change${n > 1 ? 's' : ''}`,
    nothing: 'Nothing new on next since this version.',
    more: (n: number) => `and ${n} more`,
    sideLine: (v: string, n: number) => `${v ? `${v} released · ` : ''}${n ? `${n} waiting on next` : 'nothing waiting on next'}`,
  },
})
