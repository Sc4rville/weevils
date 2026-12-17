// Messages of server/index.ts: HTTP API errors shown in the app.
import { defineMessages } from '../i18n.ts'

export default defineMessages({
  fr: {
    startNow: 'Démarrer maintenant',
    startRequest: (id: string) => `Démarre la demande ${id} maintenant.`,
    bodyTooLarge: 'corps trop grand',
    badJson: 'JSON invalide',
    notBuilt: 'l’app n’est pas encore construite : relance l’installation de weevils',
    wrongCode: 'code incorrect',
    sessionNotFound: 'session introuvable',
    secretGone: 'ce secret n’est plus disponible : rouvre la conversation et réessaie',
    subagentNotFound: 'sous-agent introuvable',
    conversationNotFound: 'conversation introuvable',
    fileTooLarge: 'fichier trop gros (1 Go max)',
    signInRequired: 'connexion requise',
    localTokenMissing: 'connexion requise : cette commande de la machine n’envoie pas le jeton local de weevils (~/.local/share/weevils/local-token). Mets weevils à jour (~/weevils/install.sh), ou relance la commande.',
    localTokenWrong: 'connexion requise : le jeton local envoyé n’est pas celui de ce weevils (~/.local/share/weevils/local-token).',
    unknownRoute: 'route inconnue',
    joinOnHub: 'Une autre machine mène weevils en ce moment : une nouvelle machine se branche quand la machine principale reprend la main.',
    /** Siri asked for a voice clip that is no longer kept. */
    clipExpired: 'son expiré',
    /** A script or an automated browser on this machine tried to write to weevboss as the user. */
    bossUserOnly: 'toi seul peux écrire à weevboss : les tests passent par une copie de test',
    /** Agents switched to work on their own by a script or an agent, not from the app. */
    agentsAppOnly: 'ça se change depuis l’app, dans ton usine',
    /** The monthly money cap raised by a script or an agent, not from the app. */
    moneyCapAppOnly: 'le plafond d’argent du mois se change depuis l’app, dans ton usine, par toi seul',
    /** A script or a test browser tried to set the person's time zone (server/user-time.ts). */
    tzAppOnly: 'ton fuseau horaire se règle depuis l’app',
    badTimeZone: 'fuseau horaire inconnu',
    /** weevils runs as root: Claude Code always asks there. */
    agentsRoot: 'cette machine fait tourner weevils en root : Claude Code y demande toujours avant d’agir',
    badMode: 'choix inconnu',
    /** A local command sent a brief or a message that is only an option (« --help »): nothing was started or sent. */
    flagOnly: (t: string) => `rien n’a été fait : « ${t} » est une option, pas un texte`,
    /** weevboss asked to run on an engine the person has not connected (or that is signed out). */
  },
  en: {
    startNow: 'Start now',
    startRequest: (id: string) => `Start request ${id} now.`,
    bodyTooLarge: 'request too large',
    badJson: 'invalid JSON',
    notBuilt: 'the app isn’t built yet: run the weevils installer again',
    wrongCode: 'wrong code',
    sessionNotFound: 'session not found',
    secretGone: 'this secret is no longer available: open the conversation again and retry',
    subagentNotFound: 'subagent not found',
    conversationNotFound: 'conversation not found',
    fileTooLarge: 'file too large (1 GB max)',
    signInRequired: 'sign-in required',
    localTokenMissing: 'sign-in required: this command on the machine does not send weevils’ local token (~/.local/share/weevils/local-token). Update weevils (~/weevils/install.sh), or run the command again.',
    localTokenWrong: 'sign-in required: the local token sent is not this weevils’ (~/.local/share/weevils/local-token).',
    unknownRoute: 'unknown route',
    joinOnHub: 'Another machine leads weevils right now: a new machine joins once the main machine leads again.',
    clipExpired: 'clip expired',
    bossUserOnly: 'only you can write to weevboss: tests and scripts use a test copy',
    agentsAppOnly: 'this is changed from the app, in your factory',
    moneyCapAppOnly: 'the monthly money cap is set from the app, in your factory, by you only',
    tzAppOnly: 'your time zone is set from the app',
    badTimeZone: 'unknown time zone',
    agentsRoot: 'this machine runs weevils as root: Claude Code always asks before acting there',
    badMode: 'unknown choice',
    flagOnly: (t: string) => `nothing was done: "${t}" is an option, not a text`,
  },
})
