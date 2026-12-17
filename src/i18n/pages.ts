import { defineMessages } from './index'

export default defineMessages({
  fr: {
    // Session
    changeModel: 'changer le modèle ou l’effort',
    model: 'modèle',
    queued: (n: number) => (n > 1 ? `${n} messages en attente` : '1 message en attente'),
    since: (d: string) => ` depuis ${d}`,
    /** Le volet qui montre l'appli en cours de construction. */
    seeApp: 'voir l’appli',
    closeApp: 'fermer l’appli',
    /** Surtitre d'une session dont le projet n'est pas (encore) connu. */
    sessionsKicker: 'sessions',
    writeTo: (_tool: string) => 'écris un message',
    resumeWith: (_tool: string) => 'reprends la session',
    /** Une conversation lancée à la main dans un terminal (Session.watchOnly) : pourquoi on ne peut pas lui écrire d'ici. */
    inTerminal: (machine?: string) => (machine ? `Tourne dans un terminal sur ${machine}.` : 'Tourne dans un terminal.'),
    /** La reprendre dans weevils : son processus s'arrête à la fin du tour, la même conversation s'ouvre ici. */
    continueHere: 'Continuer ici',
    continueHereLabel: 'continuer cette conversation ici, dans weevils',
    /** Demandé pendant un tour : elle attend sa fin. */
    continuesSoon: 'Elle continue ici dès la fin de ce tour.',
    continueCancel: 'Annuler',
    /** Une conversation dont la machine ne répond plus : son historique synchronisé, en lecture. */
    offlineOn: (machine: string) => `${machine} est hors ligne : lecture seule`,
    offlineGone: 'sa machine est hors ligne : lecture seule',
    composerLabel: (title: string) => `message à la session ${title}`,
    /** Bande du fil : les sous-agents, étapes de workflow et commandes qui tournent à côté de la session. */
    helpers: 'aides',
    helpersWorking: (n: number) => `${n} au travail`,
    helpersDone: 'tout est fini',
    /** En-tête d'un workflow dans la bande : en cours ou fini. */
    flowWorking: 'travaille',
    flowDone: 'fini',
    /** État d'un sous-agent, d'une étape de workflow ou d'une commande d'arrière-plan. */
    subStatus: (s: 'working' | 'done' | 'failed' | 'stopped') => ({ working: 'travaille', done: 'fini', failed: 'arrêté', stopped: 'en pause' })[s],
    /** Lecteur d'écran, ligne de sous-agent : nom, état, durée, déplié ou non. */
    subAria: (label: string, state: string, d: string, open: boolean) => `${label}, ${state}, ${d}, ${open ? 'replier' : 'déplier'}`,
    waitingForYou: 'la session attend ta réponse',
    askDetails: 'détails',
    /** Session coupée en plein travail : pourquoi, et les deux gestes. */
    // Fichiers
    /** Titre de la liste des dossiers d'un projet qui en a plusieurs. */
    folders: 'Dossiers',
    files: (n: number) => `${n} ${n > 1 ? 'fichiers' : 'fichier'}`,
    emptyDir: 'Dossier vide.',
    /** Fichier trop gros : seul son début est lu. */
    truncated: 'seul le début est affiché',
    reading: 'On prépare tout…',
    binary: 'binaire',
    ownFiles: 'Fichiers techniques',
    ownFilesIntro: 'Ce sur quoi weevils tourne pour toi. Tes réglages n’y montrent que leurs noms, tes clés rien que leur nom.',
    ownFilesCodeIntro: 'Ce sur quoi weevils tourne pour toi, et dans « weevils » le code de ton weevils : à lire, et à changer en le demandant à weevboss. Tes réglages n’y montrent que leurs noms, tes clés rien que leur nom.',
    hiddenFile: 'Une clé ou un secret : weevils n’en montre que le nom.',
    maskedFile: 'Tes réglages : les noms seulement, jamais les valeurs.',
    offline: 'hors ligne',
    // Nouvelle session
    newSession: 'nouvelle session',
    newSessionTitle: 'Nouvelle session',
    pickRepoFirst: 'choisis d’abord un projet',
    firstMessage: 'premier message',
    firstMessageLabel: 'premier message de la session',
    tool: 'qui s’en charge',
    chosen: ', choisi',
    machine: 'machine',
    project: 'projet',
    /** Bouton flottant (lecteur d'écran) : du nouveau est arrivé en bas du fil pendant qu'on relisait plus haut. */
    newBelow: 'du nouveau en bas : y aller',
    /** Idem, quand la session attend une réponse. */
    waitsBelow: 'la session attend ta réponse, en bas : y aller',
    /** Dossier trop long : la liste s'arrête, un bouton montre la tranche suivante. */
    moreFiles: (n: number) => `en voir ${n} de plus`,
  },
  en: {
    changeModel: 'change model or effort',
    model: 'model',
    queued: (n: number) => (n === 1 ? '1 message waiting' : `${n} messages waiting`),
    since: (d: string) => ` for ${d}`,
    seeApp: 'see the app',
    closeApp: 'close the app',
    sessionsKicker: 'sessions',
    writeTo: (_tool: string) => 'write a message',
    resumeWith: (_tool: string) => 'resume the session',
    inTerminal: (machine?: string) => (machine ? `Running in a terminal on ${machine}.` : 'Running in a terminal.'),
    continueHere: 'Continue here',
    continueHereLabel: 'continue this conversation here, in weevils',
    continuesSoon: 'It continues here when this turn ends.',
    continueCancel: 'Cancel',
    offlineOn: (machine: string) => `${machine} is offline: read only`,
    offlineGone: 'its machine is offline: read only',
    composerLabel: (title: string) => `message to session ${title}`,
    helpers: 'helpers',
    helpersWorking: (n: number) => `${n} working`,
    helpersDone: 'all done',
    flowWorking: 'working',
    flowDone: 'done',
    subStatus: (s: 'working' | 'done' | 'failed' | 'stopped') => ({ working: 'working', done: 'done', failed: 'stopped', stopped: 'paused' })[s],
    subAria: (label: string, state: string, d: string, open: boolean) => `${label}, ${state}, ${d}, ${open ? 'collapse' : 'expand'}`,
    waitingForYou: 'the session is waiting for your answer',
    askDetails: 'details',
    folders: 'Folders',
    files: (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`,
    emptyDir: 'Empty folder.',
    truncated: 'only the beginning is shown',
    reading: 'Getting things ready…',
    binary: 'binary file',
    ownFiles: 'Technical files',
    ownFilesIntro: 'What weevils runs on for you. Settings show their names only, keys nothing but their name.',
    ownFilesCodeIntro: 'What weevils runs on for you, and in « weevils » your weevils’ code: read it, and ask weevboss to change it. Settings show their names only, keys nothing but their name.',
    hiddenFile: 'A key or a secret: weevils only shows its name.',
    maskedFile: 'Your settings: names only, never the values.',
    offline: 'offline',
    newSession: 'new session',
    newSessionTitle: 'New session',
    pickRepoFirst: 'pick a project first',
    firstMessage: 'first message',
    firstMessageLabel: 'first message of the session',
    tool: 'who works on it',
    chosen: ', selected',
    machine: 'machine',
    project: 'project',
    newBelow: 'new below: go there',
    waitsBelow: 'the session is waiting for your answer, below: go there',
    moreFiles: (n: number) => `show ${n} more`,
  },
})
