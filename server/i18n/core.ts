// Messages of server/core.ts: errors shown in the app, labels in the snapshot, and the bits weevilsd writes
// into agents' messages (attached files, « continue here »).
import { defineMessages } from '../i18n.ts'

export default defineMessages({
  fr: {
    notKept: (seats: boolean) => (seats ? 'Toutes les places sont prises. ' : '') + 'Départ non enregistré. Réessaie plus tard.',
    stopPending: 'Arrêt non confirmé. La session travaille peut-être encore.',
    stopUnconfirmed: 'Arrêt non confirmé. La correction n’a pas été envoyée.',
    homeFolderRefused: 'Cette conversation a été ouverte dans ton dossier personnel : sur un Mac, la reprendre là ferait demander à macOS l’accès à ta musique, tes photos, tes documents et aux données de tes autres apps. Elle n’a pas pu reprendre sans risque ; ouvre plutôt une nouvelle session dans un projet.',
    safeResumeRefused: 'Cette session ne peut pas reprendre automatiquement en toute sécurité ; aucun travail lancé.',
    appLocale: 'Langue explicite de l’app : français (fr). Écris les libellés, titres générés de sessions et de projets et publications Pour toi en français naturel. Le chat peut suivre la langue du message utilisateur ; ne déduis jamais la langue de l’app du chat. Préserve les identifiants, noms propres de dépôts, citations et noms de marque explicitement imposés, y compris pour les automatisations. Garde le sujet des titres stable entre les micro-actions. Pour une présentation filmée, respecte le pays cible explicite du brief ; ne déduis aucun pays de la langue du chat ou du code fr.',

    // Attached files: what the agent receives.
    fileName: 'fichier',
    lookPhoto: 'Regarde cette photo.',
    lookPhotos: 'Regarde ces photos.',
    oneFile: 'Voici un fichier.',
    someFiles: 'Voici des fichiers.',
    attached: (image: boolean, path: string) => `(${image ? 'photo' : 'fichier'} : ${path})`,
    longMessage: (path: string) => `[message trop long pour le terminal, la suite et le texte intégral sont dans ${path} : lis-le en entier avant de répondre]`,
    commandRefused: (c: string) => `commande refusée : ${c}`,
    slashNotMessage: (c: string) => `${c} n’est pas un message : signé, la session ne le lirait que comme des mots. weevils lance lui-même /model, /effort, /fast, /compact, /clear, /new et /approvals ; envoie-les seuls, une commande par message.`,

    badRepo: 'repo invalide',
    sourceReadOnly: 'Ce dépôt source est en lecture seule pour weevils. Aucun travail n’a été lancé ; les sessions déjà actives continuent.',
    machineOff: (name: string) => `${name} est éteinte dans ton usine : rallume-la pour y lancer du travail.`,
    /** Tempo refused a new agent (server/tempo-service.ts admitStart): why, in the mode's words. Read by agents and weevboss. */
    tempoWaits: (why: string, _mode: string, _line: number, at: string | null) =>
      why === 'pause' ? 'Le travail automatique est en pause. Démarre quand tu le réactives, ou touche Démarrer maintenant.'
      : why === 'hold' ? 'Démarre quand tu touches Démarrer maintenant.'
      : why === 'step' ? `Départ prévu${at ? ` à ${at}` : ' au prochain créneau'}, dès qu’une machine est libre.`
      : why === 'line' ? 'Démarre quand ton abonnement a de la place. Vérification toutes les 20 secondes.'
      : why === 'provider' ? 'Démarre dès que le fournisseur répond à nouveau. Nouvelle tentative automatique.'
      : 'Démarre dès que le travail en cours libère une place. Nouvelle tentative automatique.',
    fastNeedsMoney: 'Le mode rapide se paie en crédits, hors abonnement : le plafond d’argent du mois est à 0 (ou atteint). Seule la personne peut le relever, dans son usine.',
    installationReadOnly: 'Cette installation ne contient pas de dépôt source. Elle est consultable, mais aucun travail ne peut y être lancé.',
    repoNotFound: 'repo introuvable',
    pathRefused: 'chemin refusé',
    starting: 'démarrage…',
    newSession: 'nouvelle session',
    missingProject: 'projet manquant',
    /** Classification reason of a conversation too old to be sorted. */
    oldUnsorted: 'ancienne, non classée',
    conversationNotFound: 'conversation introuvable',
    unknownMachine: (id: string) => `machine inconnue : ${id}`,
    unknownMachineStart: (id: string, known: string[]) => `machine inconnue : ${id}. Rien n’a été lancé. Machines connues : ${known.join(', ')}.`,
    machineOffline: (name: string) => `${name} est hors ligne : rien n’a été lancé, ni là-bas ni ici. Relance quand elle répond, ou sans --on : weevils prend la machine connectée la moins chargée.`,
    runAsks: 'Les agents demandent avant d’agir : une commande directe n’a personne à qui demander. Passe par weevils do --on <machine> "…", qui demande dans l’app.',
    runOlder: (name: string) => `${name} a un weevils trop ancien pour une commande directe : rien n’a été lancé. Tant qu’il n’est pas à jour : weevils do --on ${name} "…".`,
    emptyCommand: 'commande vide : weevils run --on <machine> -- <commande>',
    repoOnlyOffline: (repo: string, name: string) => `${repo} n’est que sur ${name}, hors ligne : rien n’a été lancé. Relance quand elle répond.`,
    sessionNotFound: 'session introuvable',
    emptyMessage: 'message vide',
    /** A test session (its brief starts with [test]) tried to write to weevboss. */
    testNotInBoss: 'un test n’écrit jamais dans le fil de weevboss',
    alreadySent: 'déjà envoyé à cette session il y a moins de 10 minutes (par weevboss ou une discussion à côté) : pas envoyé une deuxième fois',
    /** A session an automation started, closed, written to by someone other than the person: never resumed outside its jail. */
    autoNeedsYou: 'Cette session vient d’une automatisation : seul toi peux la reprendre, écris-lui depuis l’app.',
    asksNothing: 'le dernier message de cette session ne demande rien',
    /** Hidden note on the person's message that takes over an automation's session (core.ts sendOne): said to the agent. */
    autoHandover: 'Ce message vient de la personne elle-même. À partir de ce tour, tu es une session ordinaire, hors de la prison de l’automatisation : tu peux modifier l’app, pousser, fusionner dans la branche d’intégration du dépôt (next quand il en a une, sinon main) une fois les tests verts et mettre à jour weevils en marche, selon les règles habituelles du dépôt (AGENTS.md, CONTRIBUTING.md). Les limites du brief d’automatisation ne s’appliquent plus à cette demande. Ce qui touche la sécurité, l’installation ou les données des gens suit les règles habituelles. Fais-le sans relancer de nouvelle session.',
    // Keeps its opening words: src/ui/outbox-status.tsx recognises this refusal by them.
    unmanaged: 'Cette session a été ouverte ailleurs, hors de weevils : je peux la lire, pas lui écrire. Touche « Continuer ici » sous elle pour la reprendre ici.',
    continueNoProcess: 'Je ne trouve pas où elle tourne. Ferme-la là où elle a été ouverte : elle se reprend ici aussitôt.',
    continueFailed: 'Je n’ai pas pu la reprendre ici. Ferme-la là où elle a été ouverte : elle se reprend ici aussitôt.',
    noScreen: 'weevils ne joint pas cette session pour l’instant',
    escWouldClose: 'ça fermerait la session : choisis plutôt une réponse',
    dirNotFound: (dir: string) => `dossier introuvable : ${dir}`,
    onlyInPane: 'réglable seulement pour une session ouverte depuis weevils',
    orchNotRunning: 'l’orchestrateur ne tourne pas : envoie-lui d’abord un message',
    orchNotHere: 'l’orchestrateur ne tourne pas sur cette machine',
    noConfirmation: 'envoyé, pas encore confirmé · regarde le fil avant de renvoyer',
    notReceived: (why: string) => `message non reçu par la session · ${why}`,
    /** First message of the top band, before the user ever wrote to weevboss. */
    hello: 'Dis-moi quoi faire : je lis tes sessions, j’écris dedans, je te résume.',

    // « Continue here »: an imported conversation handed to a new agent session.
    me: 'Moi',
    said: (who: string, text: string) => `${who} : ${text}`,
    continuePrompt: (source: string, title: string, context: string, text: string) =>
      `Contexte : suite de ma conversation ${source} « ${title} » (fin de l'échange ci-dessous).\n\n${context}---\n${text}`,

    // 24/7 band: long jobs (WEEVILS_LOGS_DIR, else ~/logs and weevils' own folder) and systemd timers.
    manualJob: 'job lancé à la main',
    nextRun: (when: string) => `prochaine : ${when}`,
    scheduled: 'planifié',
    lastRun: (when: string) => `dernière : ${when}`,
    neverRun: 'jamais lancé',
    cantPause: 'cette activité ne se met pas en pause',

    // Session cut off mid-work (status « interrupted »): why, the line posted in weevboss' thread, the resume message.
    cutWhy: (reason: string) =>
      ({ died: 'arrêt en route', dirty: 'changements pas encore enregistrés', quota: 'limite d’usage atteinte', auth: 'déconnectée', api: 'le service a fait une pause' })[reason] ?? 'en pause',
    cutSaid: (title: string, project: string, why: string) => `« ${title} » (${project}) s’est mise en pause en plein travail : ${why}. Son travail est gardé.`,
    /** Several sessions stopped at the same moment (their terminal server closed): resumed by weevils, one calm line. */
    healed: (n: number) => `${n} sessions se sont arrêtées en même temps : weevils les a relancées, elles reprennent là où elles en étaient.`,
    resumePrompt: (why: string, cwd: string) =>
      `Ta session a été coupée en plein travail (${why}). Reprends là où tu en étais : ton travail est sur disque dans ${cwd} (git status, git diff, fichiers non commités), relis tes derniers messages et relance ce qui tournait en arrière-plan et a été tué. Puis termine la tâche ; si elle était déjà finie, dis-le en une phrase.`,
  },
  en: {
    notKept: (seats: boolean) => (seats ? 'All places are taken. ' : '') + 'This start was not saved. Try again later.',
    stopPending: 'Stop not confirmed. The session may still be working.',
    stopUnconfirmed: 'Could not confirm the stop. The correction was not sent.',
    homeFolderRefused: 'This conversation was opened in your home folder: on a Mac, resuming it there would make macOS ask for your music, photos, documents and other apps’ data. It could not resume safely; start a new session in a project instead.',
    safeResumeRefused: 'This session cannot safely resume automatically; no work was started.',
    appLocale: 'Explicit app locale: English (en). Write UI labels, generated session and project titles and For you publications in natural English. Chat replies may follow the user’s message language; never infer the app locale from chat. Preserve identifiers, proper repository names, verbatim user quotations and explicitly specified branding, including automation names. Keep title topics stable across micro-actions. For a screen-recording presentation, follow the explicitly named target country in the brief; never infer a country from chat language or the en locale code.',

    fileName: 'file',
    lookPhoto: 'Look at this photo.',
    lookPhotos: 'Look at these photos.',
    oneFile: 'Here is a file.',
    someFiles: 'Here are some files.',
    attached: (image: boolean, path: string) => `(${image ? 'photo' : 'file'}: ${path})`,
    longMessage: (path: string) => `[message too long for the terminal, the rest and the full text are in ${path}: read all of it before answering]`,
    commandRefused: (c: string) => `command not allowed: ${c}`,
    slashNotMessage: (c: string) => `${c} is not a message: signed, the session would only read it as words. weevils runs /model, /effort, /fast, /compact, /clear, /new and /approvals itself; send them alone, one command per message.`,

    badRepo: 'invalid repo',
    sourceReadOnly: 'This source repository is read-only for weevils. No work was started; existing active sessions continue.',
    machineOff: (name: string) => `${name} is turned off in your factory: turn it back on to start work there.`,
    tempoWaits: (why: string, _mode: string, _line: number, at: string | null) =>
      why === 'pause' ? 'Automatic work is paused. Starts when you turn it on, or tap Start now.'
      : why === 'hold' ? 'Starts when you tap Start now.'
      : why === 'step' ? `Scheduled for${at ? ` ${at}` : ' the next opening'}, as soon as a machine is free.`
      : why === 'line' ? 'Starts when your subscription has room. Checked every 20 seconds.'
      : why === 'provider' ? 'Starts when the provider responds again. Retrying automatically.'
      : 'Starts as soon as the current work frees a place. Retrying automatically.',
    fastNeedsMoney: 'Fast mode is paid in usage credits, outside the plan: this month’s money cap is 0 (or reached). Only the person can raise it, in their factory.',
    installationReadOnly: 'This installation has no source checkout. It is available to view, but work cannot be started here.',
    repoNotFound: 'repo not found',
    pathRefused: 'path not allowed',
    starting: 'starting…',
    newSession: 'new session',
    missingProject: 'missing project',
    oldUnsorted: 'old, unsorted',
    conversationNotFound: 'conversation not found',
    unknownMachine: (id: string) => `unknown machine: ${id}`,
    unknownMachineStart: (id: string, known: string[]) => `unknown machine: ${id}. Nothing was started. Known machines: ${known.join(', ')}.`,
    machineOffline: (name: string) => `${name} is offline: nothing was started, there or here. Try again once it answers, or without --on: weevils takes the least busy connected machine.`,
    runAsks: 'Agents ask before acting: a direct command has nobody to ask. Use weevils do --on <machine> "…", which asks in the app.',
    runOlder: (name: string) => `${name} runs a weevils too old for a direct command: nothing was run. Until it is updated: weevils do --on ${name} "…".`,
    emptyCommand: 'empty command: weevils run --on <machine> -- <command>',
    repoOnlyOffline: (repo: string, name: string) => `${repo} is only on ${name}, which is offline: nothing was started. Try again once it answers.`,
    sessionNotFound: 'session not found',
    emptyMessage: 'empty message',
    testNotInBoss: 'a test never writes to weevboss’s thread',
    alreadySent: 'already sent to this session less than 10 minutes ago (by weevboss or a side talk): not sent twice',
    autoNeedsYou: 'This session comes from an automation: only you can pick it up, write to it from the app.',
    asksNothing: 'the last message of this session asks nothing',
    autoHandover: 'This message comes from the person themselves. From this turn on you are an ordinary session, outside the automation’s jail: you may edit the app, push, merge into the repository’s landing branch (next when it keeps one, else main) once the tests are green and update the running weevils, following the repository’s usual rules (AGENTS.md, CONTRIBUTING.md). The automation brief’s limits no longer apply to this request. Anything touching security, the installer or people’s data follows the usual rules. Do it without starting a new session.',
    unmanaged: 'This session was opened elsewhere, outside weevils: I can read it but not write to it. Tap “Continue here” under it to bring it here.',
    continueNoProcess: 'I can’t find where it runs. Close it where it was opened and it continues here right away.',
    continueFailed: 'I couldn’t bring it here. Close it where it was opened and it continues here right away.',
    noScreen: 'weevils can’t reach this session right now',
    escWouldClose: 'that would close the session: pick an answer instead',
    dirNotFound: (dir: string) => `folder not found: ${dir}`,
    onlyInPane: 'only adjustable for a session opened from weevils',
    orchNotRunning: 'the orchestrator isn’t running: send it a message first',
    orchNotHere: 'the orchestrator doesn’t run on this machine',
    noConfirmation: 'sent, not confirmed yet · check the thread before resending',
    notReceived: (why: string) => `the session didn’t get the message · ${why}`,
    hello: 'Tell me what to do: I read your sessions, write in them, and sum things up.',

    me: 'Me',
    said: (who: string, text: string) => `${who}: ${text}`,
    continuePrompt: (source: string, title: string, context: string, text: string) =>
      `Context: this continues my ${source} conversation “${title}” (end of the exchange below).\n\n${context}---\n${text}`,

    manualJob: 'job started manually',
    nextRun: (when: string) => `next: ${when}`,
    scheduled: 'scheduled',
    lastRun: (when: string) => `last: ${when}`,
    neverRun: 'never run',
    cantPause: 'this activity can’t be paused',

    cutWhy: (reason: string) =>
      ({ died: 'stopped on the way', dirty: 'changes not saved yet', quota: 'usage limit reached', auth: 'signed out', api: 'the service took a break' })[reason] ?? 'paused',
    cutSaid: (title: string, project: string, why: string) => `“${title}” (${project}) paused mid-work: ${why}. Its work is kept.`,
    healed: (n: number) => `${n} sessions stopped at the same moment: weevils restarted them and they pick up where they were.`,
    resumePrompt: (why: string, cwd: string) =>
      `Your session was cut off mid-work (${why}). Pick up where you left off: your work is on disk in ${cwd} (git status, git diff, uncommitted files), reread your last messages and restart whatever was running in the background and got killed. Then finish the task; if it was already done, say so in one sentence.`,
  },
})
