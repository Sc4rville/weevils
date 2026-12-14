// What a cover weevils drew shows, in one sentence (server/foryou-covers.ts coverAlt): the picture's accessible
// label, written here from the scene, its parameters and its composition, never by a model. One entry per scene of
// server/cover-scenes.mjs; `p` is the scene's cleaned parameters (`plain`: the subject alone), `v` its composition.
import { defineMessages } from '../i18n.ts'

/** The parameters the scenes take (server/cover-scenes.mjs `clean`). */
export interface CoverParams {
  plain?: boolean
  device?: string; part?: string
  total?: number; passed?: number; result?: string; on?: string
  count?: number
  words?: string; figure?: string
  uses?: number; into?: string
  kind?: string; state?: string
  subtitles?: boolean
  object?: string
  marks?: number; fixed?: number
  to?: number; from?: string
  hour?: number; ran?: boolean
  values?: number[]
  pages?: number
  found?: boolean
  branches?: number
  last?: string
  sign?: string
  between?: string
  layers?: number; flow?: string
  options?: number; pick?: boolean
  percent?: number; of?: string
}
type P = CoverParams

/** The filled segments of the gauge of ten (the scene's own rule). */
const tenths = (pc: number) => Math.max(pc > 0 ? 1 : 0, Math.round(pc / 10))
/** The clock face is drawn only at an hour, in its first composition; otherwise the scene is a calendar. */
const calendar = (p: P, v: number) => !!v || !!p.plain || p.hour === undefined

export default defineMessages({
  en: {
    'screen-detail': (p: P, v: number): string => {
      if (p.plain) return v ? 'A desktop window showing a page: a picture, a heading, a few lines.' : 'A phone showing a page: a picture, a heading, a few lines.'
      const where = p.device === 'window' ? 'A desktop window' : 'A phone screen'
      return p.part === 'button' ? `${where} with a few lines and one button in colour.` : p.part === 'text' ? `${where} with lines of text, one of them in colour.` : `${where} with a list of rows, one of them in colour.`
    },
    checks: (p: P): string => {
      const what = p.on === 'list' ? 'boxes on a checklist' : 'computer screens'
      if (!p.plain && p.total && p.passed !== undefined) return p.passed >= p.total ? `${p.total} ${what}, each with a tick.` : `${p.total} ${what}: ${p.passed} with a tick, ${p.total - p.passed} with a dash.`
      if (!p.plain && p.total) return p.on === 'list' ? `A checklist of ${p.total} empty boxes.` : `${p.total} computer screens, with no mark on them.`
      if (!p.plain && p.result) return p.result === 'passed' ? 'A sheet on a clipboard with one large tick.' : 'A sheet on a clipboard with one large dash.'
      return 'A checklist on a clipboard, its boxes empty.'
    },
    'mail-in': (p: P, v: number): string => {
      if (p.plain) return 'An envelope.'
      const n = p.count ?? 1
      if (v) return n === 1 ? 'An envelope dropping into a letter tray.' : `${n} envelopes dropping into a letter tray.`
      return n === 1 ? 'One envelope, just arrived.' : `${n} envelopes, just arrived.`
    },
    'inbox-empty': (_p: P, v: number): string => (v ? 'An empty letter tray, and above it the outline of a letter that is not there.' : 'A mailbox with its flag down: nothing in it.'),
    'question-door': (p: P): string => (p.plain ? 'An open door.' : 'An open door with a question mark in it.'),
    'files-in': (p: P, v: number): string => (v ? (p.plain ? 'Sheets of paper above an open cardboard box.' : 'Sheets of paper dropping into an open cardboard box.') : p.plain ? 'A few files of different kinds.' : 'A few files above a writing box with a plus button.'),
    'link-jump': (p: P, v: number): string => (p.plain ? 'A finger on a link in a text.' : v ? 'A finger on a link, and an arrow to the page it opens.' : 'A finger on a link, and an arrow to the panel it leads to.'),
    rename: (p: P): string => {
      const what = p.figure === 'agent' ? 'an agent' : p.figure === 'devil' ? 'a little devil' : p.figure === 'file' ? 'a file' : 'a box'
      return p.plain || !p.words ? `A blank name tag tied to ${what}.` : `A name tag that reads « ${p.words} », tied to ${what}.`
    },
    'build-once': (p: P): string => (p.plain ? 'A single cube.' : `One cube, and ${p.uses ?? 2} ${p.into === 'frames' ? 'film frames' : 'screens'} that each show it.`),
    machine: (p: P): string => {
      const what = p.kind === 'computer' ? 'A computer screen' : 'A server'
      if (p.plain) return `${what}.`
      return p.state === 'waiting' ? `${what}, and a sign that says it waits.` : p.state === 'costing' ? `${what} next to a pile of coins.` : p.state === 'busy' ? `${what} at work, its lights on.` : p.state === 'asleep' ? `${what}, and a sign that says it sleeps.` : p.state === 'ready' ? `${what} next to a large tick.` : `${what}.`
    },
    playing: (p: P, v: number): string => `${v ? 'A phone held sideways' : 'A screen'} playing a video${p.subtitles ? ' with subtitles' : ''}.`,
    'light-dark': (_p: P, v: number): string => (v ? 'Two phones side by side: one light under a sun, one dark under a moon.' : 'One screen split in two: light on the side of the sun, dark on the side of the moon.'),
    idea: (p: P, v: number): string => `${p.object === 'gift' ? 'A gift box' : p.object === 'plant' ? 'A young plant in a pot' : p.object === 'box' ? 'A cube' : 'A light bulb'} on ${v ? 'a stand' : 'a table'}.`,
    audit: (p: P, v: number): string => {
      const phone = p.plain ? !!v : p.device === 'phone'
      const marks = p.plain ? 0 : p.marks ?? 0, fixed = p.plain ? 0 : p.fixed ?? 0
      return `${phone ? 'A phone screen' : 'A desktop window'} made of blocks${marks ? `, ${marks} of them framed` : ''}${fixed ? `, and ${fixed} ${fixed === 1 ? 'tick' : 'ticks'} beside it` : ''}.`
    },
    route: (p: P): string => {
      const to = (p.to ?? 1) === 1 ? 'a server' : `${p.to} servers`
      const from = p.from === 'server' ? 'A server' : 'A computer'
      return p.plain ? `${from} and ${to}.` : `${from} sending its work to ${to}.`
    },
    lock: (p: P, v: number): string => `${v ? 'A password field with a padlock' : 'A door with a padlock'}${p.plain || p.state === 'locked' ? '' : p.state === 'open' ? ', open' : ' and a key'}.`,
    clock: (p: P, v: number): string => {
      const ran = !p.plain && p.ran
      if (calendar(p, v)) return `A calendar with one day in colour${ran ? ', ticked' : ''}.`
      return `A clock showing ${(p.hour ?? 0) % 12 || 12} o’clock${ran ? ', and a tick' : ''}.`
    },
    bars: (p: P): string => `A chart of ${p.values?.length ?? 2} bars, one of them in colour.`,
    document: (p: P, v: number): string => `${(p.pages ?? 1) === 1 ? 'A page' : 'A few pages'} holding ${p.kind === 'table' ? 'a table' : p.kind === 'list' ? 'a list' : 'text'}${v && !p.plain ? ', with a marker on one line' : ''}.`,
    magnifier: (p: P, v: number): string => {
      const machine = p.plain ? !!v : p.on === 'machine', found = !p.plain && p.found
      return machine ? `A magnifying glass over a server${found ? ', one part of it in colour' : ''}.` : `A magnifying glass over a list of lines${found ? ', one of them in colour' : ''}.`
    },
    merge: (p: P): string => (p.plain ? 'A main line and a branch that comes back to it.' : (p.branches ?? 1) === 1 ? 'A branch joining the main line.' : `${p.branches} branches joining the main line.`),
    parcel: (p: P): string => {
      const n = p.count ?? 1, shipped = !p.plain && p.state === 'shipped'
      return `${n === 1 ? 'A box' : `${n} boxes`}${shipped ? ', and an arrow: on the way out' : ', packed'}.`
    },
    speech: (p: P, v: number): string => (v ? 'A speech bubble with quotation marks.' : `Two messages, one from each side${p.plain ? '' : p.last === 'you' ? ', yours in colour' : ', the other one in colour'}.`),
    pause: (p: P, v: number): string => {
      const sign = p.sign === 'stop' ? 'A stop sign' : 'A pause sign'
      return p.plain ? `${sign}.` : v ? `${sign} on a laptop’s screen.` : `${sign} above a line of work cut partway.`
    },
    sync: (p: P): string => `${p.between === 'machines' ? 'Two servers' : p.between === 'phone-computer' ? 'A phone and a computer' : 'A phone and a server'}, with one arrow each way.`,
    'data-stack': (p: P): string => `A stack of ${p.layers ?? 3} drawers of data${p.plain || p.flow === 'none' ? '' : p.flow === 'in' ? ', and an arrow going in' : ', and an arrow coming out'}.`,
    'two-into-one': (p: P): string => (p.plain ? 'Two cards that look the same.' : 'Two cards that look the same, joined into one.'),
    blocked: (p: P, v: number): string => (!v ? 'A barrier across the way, under a cross.' : p.on === 'machine' ? 'A server with a cross on it.' : p.on === 'page' ? 'A window with a cross on it.' : 'A laptop with a cross on its screen.'),
    online: (p: P, v: number): string => (v ? (p.plain ? 'A screen showing a page, and a cardboard box beside it.' : 'A box sent up to a screen that shows the page, a green light at its address.') : p.plain ? 'A browser window showing a page and its address.' : 'A browser window showing a page, a green light at its address.'),
    cleanup: (p: P, v: number): string => {
      const n = p.plain ? 1 : p.count ?? 1
      return v ? (n === 1 ? 'A list where one row is only an outline.' : `A list where ${n} rows are only outlines.`) : n === 1 ? 'A sheet of paper above a bin.' : `${n} sheets of paper above a bin.`
    },
    money: (p: P, v: number): string => (p.kind === 'invoice' ? 'An invoice with its total.' : p.kind === 'card' ? 'A payment card.' : v ? 'A pile of coins on a stand.' : 'A pile of coins.'),
    research: (p: P, v: number): string => {
      const n = p.plain ? 2 : p.options ?? 2, pick = !p.plain && p.pick
      return v ? `A table comparing ${n} options${pick ? ', the first one in colour' : ''}.` : `${n} cards side by side under a magnifying glass${pick ? ', one of them picked' : ''}.`
    },
    level: (p: P, v: number): string => {
      const pc = p.plain ? undefined : p.percent
      if (v) return `A gauge of ten segments${pc === undefined ? ', none filled' : `, ${tenths(pc)} filled`}, under ${p.of === 'disk' ? 'a server' : 'a laptop'}.`
      return pc === undefined ? 'A tall tank with its marks, no level shown.' : `A tall tank filled to ${pc} %.`
    },
    'all-clear': (_p: P, v: number): string => (v ? 'A window whose list is empty: outlines only.' : 'A clipboard whose list is empty: outlines only.'),
    subject: (p: P): string => (p.object === 'agent' ? 'A small agent figure.' : p.object === 'phone' ? 'A phone.' : p.object === 'window' ? 'A desktop window.' : p.object === 'server' ? 'A server.' : p.object === 'box' ? 'A cardboard box.' : 'A sheet of text.'),
  },
  fr: {
    'screen-detail': (p: P, v: number): string => {
      if (p.plain) return v ? 'Une fenêtre d’ordinateur qui montre une page : une image, un titre, quelques lignes.' : 'Un téléphone qui montre une page : une image, un titre, quelques lignes.'
      const where = p.device === 'window' ? 'Une fenêtre d’ordinateur' : 'Un écran de téléphone'
      return p.part === 'button' ? `${where} avec quelques lignes et un bouton en couleur.` : p.part === 'text' ? `${where} avec des lignes de texte, dont une en couleur.` : `${where} avec une liste de lignes, dont une en couleur.`
    },
    checks: (p: P): string => {
      const what = p.on === 'list' ? 'cases d’une liste de contrôle' : 'écrans d’ordinateur'
      if (!p.plain && p.total && p.passed !== undefined) return p.passed >= p.total ? `${p.total} ${what}, chacun avec une coche.` : `${p.total} ${what} : ${p.passed} avec une coche, ${p.total - p.passed} avec un tiret.`
      if (!p.plain && p.total) return p.on === 'list' ? `Une liste de contrôle de ${p.total} cases vides.` : `${p.total} écrans d’ordinateur, sans aucune marque.`
      if (!p.plain && p.result) return p.result === 'passed' ? 'Une feuille sur une planchette, avec une grande coche.' : 'Une feuille sur une planchette, avec un grand tiret.'
      return 'Une liste de contrôle sur une planchette, ses cases vides.'
    },
    'mail-in': (p: P, v: number): string => {
      if (p.plain) return 'Une enveloppe.'
      const n = p.count ?? 1
      if (v) return n === 1 ? 'Une enveloppe qui tombe dans une corbeille à courrier.' : `${n} enveloppes qui tombent dans une corbeille à courrier.`
      return n === 1 ? 'Une enveloppe, tout juste arrivée.' : `${n} enveloppes, tout juste arrivées.`
    },
    'inbox-empty': (_p: P, v: number): string => (v ? 'Une corbeille à courrier vide, et au-dessus le contour d’une lettre qui n’est pas là.' : 'Une boîte aux lettres au drapeau baissé : rien dedans.'),
    'question-door': (p: P): string => (p.plain ? 'Une porte ouverte.' : 'Une porte ouverte, avec un point d’interrogation dans l’ouverture.'),
    'files-in': (p: P, v: number): string => (v ? (p.plain ? 'Des feuilles au-dessus d’un carton ouvert.' : 'Des feuilles qui tombent dans un carton ouvert.') : p.plain ? 'Quelques fichiers de sortes différentes.' : 'Quelques fichiers au-dessus d’une boîte d’écriture avec un bouton plus.'),
    'link-jump': (p: P, v: number): string => (p.plain ? 'Un doigt sur un lien dans un texte.' : v ? 'Un doigt sur un lien, et une flèche vers la page qu’il ouvre.' : 'Un doigt sur un lien, et une flèche vers le panneau où il mène.'),
    rename: (p: P): string => {
      const what = p.figure === 'agent' ? 'un agent' : p.figure === 'devil' ? 'un petit diable' : p.figure === 'file' ? 'un fichier' : 'une boîte'
      return p.plain || !p.words ? `Une étiquette vierge attachée à ${what}.` : `Une étiquette où on lit « ${p.words} », attachée à ${what}.`
    },
    'build-once': (p: P): string => (p.plain ? 'Un seul cube.' : `Un cube, et ${p.uses ?? 2} ${p.into === 'frames' ? 'images de film' : 'écrans'} qui le montrent chacun.`),
    machine: (p: P): string => {
      const what = p.kind === 'computer' ? 'Un écran d’ordinateur' : 'Un serveur'
      if (p.plain) return `${what}.`
      return p.state === 'waiting' ? `${what}, et un signe qui dit qu’il attend.` : p.state === 'costing' ? `${what} à côté d’une pile de pièces.` : p.state === 'busy' ? `${what} au travail, ses voyants allumés.` : p.state === 'asleep' ? `${what}, et un signe qui dit qu’il dort.` : p.state === 'ready' ? `${what} à côté d’une grande coche.` : `${what}.`
    },
    playing: (p: P, v: number): string => `${v ? 'Un téléphone tenu à l’horizontale' : 'Un écran'} qui joue une vidéo${p.subtitles ? ' avec des sous-titres' : ''}.`,
    'light-dark': (_p: P, v: number): string => (v ? 'Deux téléphones côte à côte : un clair sous un soleil, un sombre sous une lune.' : 'Un écran coupé en deux : clair du côté du soleil, sombre du côté de la lune.'),
    idea: (p: P, v: number): string => `${p.object === 'gift' ? 'Un paquet cadeau' : p.object === 'plant' ? 'Une jeune plante en pot' : p.object === 'box' ? 'Un cube' : 'Une ampoule'} sur ${v ? 'un socle' : 'une table'}.`,
    audit: (p: P, v: number): string => {
      const phone = p.plain ? !!v : p.device === 'phone'
      const marks = p.plain ? 0 : p.marks ?? 0, fixed = p.plain ? 0 : p.fixed ?? 0
      return `${phone ? 'Un écran de téléphone' : 'Une fenêtre d’ordinateur'} en blocs${marks ? `, dont ${marks} ${marks === 1 ? 'encadré' : 'encadrés'}` : ''}${fixed ? `, et ${fixed} ${fixed === 1 ? 'coche' : 'coches'} à côté` : ''}.`
    },
    route: (p: P): string => {
      const to = (p.to ?? 1) === 1 ? 'un serveur' : `${p.to} serveurs`
      const from = p.from === 'server' ? 'Un serveur' : 'Un ordinateur'
      return p.plain ? `${from} et ${to}.` : `${from} qui envoie son travail à ${to}.`
    },
    lock: (p: P, v: number): string => `${v ? 'Un champ de mot de passe avec un cadenas' : 'Une porte avec un cadenas'}${p.plain || p.state === 'locked' ? '' : p.state === 'open' ? ', ouvert' : ' et une clé'}.`,
    clock: (p: P, v: number): string => {
      const ran = !p.plain && p.ran
      if (calendar(p, v)) return `Un calendrier avec un jour en couleur${ran ? ', coché' : ''}.`
      return `Une horloge qui indique ${(p.hour ?? 0) % 12 || 12} heures${ran ? ', et une coche' : ''}.`
    },
    bars: (p: P): string => `Un graphique de ${p.values?.length ?? 2} barres, dont une en couleur.`,
    document: (p: P, v: number): string => `${(p.pages ?? 1) === 1 ? 'Une page' : 'Quelques pages'} qui ${(p.pages ?? 1) === 1 ? 'porte' : 'portent'} ${p.kind === 'table' ? 'un tableau' : p.kind === 'list' ? 'une liste' : 'du texte'}${v && !p.plain ? ', avec un repère sur une ligne' : ''}.`,
    magnifier: (p: P, v: number): string => {
      const machine = p.plain ? !!v : p.on === 'machine', found = !p.plain && p.found
      return machine ? `Une loupe sur un serveur${found ? ', une de ses parties en couleur' : ''}.` : `Une loupe sur une liste de lignes${found ? ', dont une en couleur' : ''}.`
    },
    merge: (p: P): string => (p.plain ? 'Une ligne principale et une branche qui y revient.' : (p.branches ?? 1) === 1 ? 'Une branche qui rejoint la ligne principale.' : `${p.branches} branches qui rejoignent la ligne principale.`),
    parcel: (p: P): string => {
      const n = p.count ?? 1, shipped = !p.plain && p.state === 'shipped'
      return `${n === 1 ? 'Un carton' : `${n} cartons`}${shipped ? ', et une flèche : en partance' : n === 1 ? ', fermé' : ', fermés'}.`
    },
    speech: (p: P, v: number): string => (v ? 'Une bulle de parole avec des guillemets.' : `Deux messages, un de chaque côté${p.plain ? '' : p.last === 'you' ? ', le tien en couleur' : ', l’autre en couleur'}.`),
    pause: (p: P, v: number): string => {
      const sign = p.sign === 'stop' ? 'Un signe stop' : 'Un signe pause'
      return p.plain ? `${sign}.` : v ? `${sign} sur l’écran d’un ordinateur portable.` : `${sign} au-dessus d’une ligne de travail coupée en route.`
    },
    sync: (p: P): string => `${p.between === 'machines' ? 'Deux serveurs' : p.between === 'phone-computer' ? 'Un téléphone et un ordinateur' : 'Un téléphone et un serveur'}, avec une flèche dans chaque sens.`,
    'data-stack': (p: P): string => `Une pile de ${p.layers ?? 3} tiroirs de données${p.plain || p.flow === 'none' ? '' : p.flow === 'in' ? ', et une flèche qui entre' : ', et une flèche qui sort'}.`,
    'two-into-one': (p: P): string => (p.plain ? 'Deux cartes identiques.' : 'Deux cartes identiques, réunies en une seule.'),
    blocked: (p: P, v: number): string => (!v ? 'Une barrière en travers du chemin, sous une croix.' : p.on === 'machine' ? 'Un serveur avec une croix dessus.' : p.on === 'page' ? 'Une fenêtre avec une croix dessus.' : 'Un ordinateur portable avec une croix sur son écran.'),
    online: (p: P, v: number): string => (v ? (p.plain ? 'Un écran qui montre une page, et un carton à côté.' : 'Un carton envoyé vers un écran qui montre la page, un voyant vert à son adresse.') : p.plain ? 'Une fenêtre de navigateur qui montre une page et son adresse.' : 'Une fenêtre de navigateur qui montre une page, un voyant vert à son adresse.'),
    cleanup: (p: P, v: number): string => {
      const n = p.plain ? 1 : p.count ?? 1
      return v ? (n === 1 ? 'Une liste où une ligne n’est plus qu’un contour.' : `Une liste où ${n} lignes ne sont plus que des contours.`) : n === 1 ? 'Une feuille au-dessus d’une corbeille.' : `${n} feuilles au-dessus d’une corbeille.`
    },
    money: (p: P, v: number): string => (p.kind === 'invoice' ? 'Une facture avec son total.' : p.kind === 'card' ? 'Une carte de paiement.' : v ? 'Une pile de pièces sur un socle.' : 'Une pile de pièces.'),
    research: (p: P, v: number): string => {
      const n = p.plain ? 2 : p.options ?? 2, pick = !p.plain && p.pick
      return v ? `Un tableau qui compare ${n} options${pick ? ', la première en couleur' : ''}.` : `${n} fiches côte à côte sous une loupe${pick ? ', dont une retenue' : ''}.`
    },
    level: (p: P, v: number): string => {
      const pc = p.plain ? undefined : p.percent
      if (v) return `Une jauge de dix segments${pc === undefined ? ', aucun rempli' : `, dont ${tenths(pc)} ${tenths(pc) === 1 ? 'rempli' : 'remplis'}`}, sous ${p.of === 'disk' ? 'un serveur' : 'un ordinateur portable'}.`
      return pc === undefined ? 'Une haute cuve avec ses repères, sans niveau indiqué.' : `Une haute cuve remplie à ${pc} %.`
    },
    'all-clear': (_p: P, v: number): string => (v ? 'Une fenêtre dont la liste est vide : seulement des contours.' : 'Une planchette dont la liste est vide : seulement des contours.'),
    subject: (p: P): string => (p.object === 'agent' ? 'Une petite figure d’agent.' : p.object === 'phone' ? 'Un téléphone.' : p.object === 'window' ? 'Une fenêtre d’ordinateur.' : p.object === 'server' ? 'Un serveur.' : p.object === 'box' ? 'Un carton.' : 'Une feuille de texte.'),
  },
})
