// The « for you » stream (server/foryou.ts): the one-line texts of what weevilsd computes itself (alerts, a cut
// session, the proposals band), the reasons of a refused request, and the hidden notes that go to weevboss with a
// tap or a reply. The curator's prompts (generated items) will live here too.
import { defineMessages } from '../i18n.ts'

const frList = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} et ${xs[xs.length - 1]}` : xs[0] ?? '')
const enList = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0] ?? '')

export default defineMessages({
  fr: {
    intentAmbiguous: 'Plusieurs travaux correspondent. Ouvre la conversation concernée pour préciser lequel, sans relancer la demande.',
    intentUncertain: 'La réception de cette demande reste incertaine. Vérifie la conversation existante avant de la renvoyer.',
    followWork: 'Voir le travail existant',
    invalidVisual: 'proposition visuelle invalide ou destination indisponible',
    // ---- refused requests (shown as is by the app and by « weevils post / show »)
    notFound: 'ce n’est plus dans le flux',
    localOnly: 'réservé à cette machine',
    linkBad: '--link attend une adresse web complète (https://…)',
    followed: 'mis à jour dans « pour toi » : ce nouvel état a pris la place du post d’avant sur la même chose',
    heldThemes: 'gardé en attente : ce post propose d’essayer un thème que l’app en marche n’a pas encore. Il paraîtra tout seul dans « pour toi » quand le thème sera dans l’app en marche, jamais avant. Rien d’autre à faire.',
    linkLocal: '--link : jamais une adresse que seule cette machine ouvre (localhost, 127.0.0.1, réseau privé) ; donne l’adresse publique',
    emptyText: 'rien à dire',
    technicalPost: 'publie le résultat utile, pas le journal technique',
    quietRun: "pas publié : un passage d'automatisation qui n'a rien fait (sauté, arrêté, rien de nouveau) ne va jamais dans « pour toi » ; sa ligne sur la page de l'automatisation le dit déjà",
    noReply: 'on ne peut pas répondre à ça',
    noAction: 'ce bouton n’existe plus',
    cardGone: 'cette proposition n’est plus là',
    mailOff: 'le mail n’est pas branché',
    noMore: 'rien de plus là-dessus pour l’instant',
    noMedia: 'les images et vidéos ne sont pas disponibles ici',
    // ---- sessions
    /** A session waits for the user and its tool gave no question. */
    waiting: 'J’ai besoin de toi pour continuer.',
    /** A finished session whose closing words give no whole sentence to show (only code, paths) and no title yet. */
    resultUntitled: 'Terminé. Ouvre pour lire ce qui a été fait.',
    /** A session cut off mid-work; `why` comes from the core catalog (cutWhy). */
    cut: (why: string) => `En pause en plein travail (${why}). Mon travail est gardé : reprends-moi quand tu veux.`,
    resume: 'Reprendre',
    // ---- quota pace (an insight: a trend and its consequence)
    paceOut: (tool: string, used: number, gone: number, hours: number) => `${tool} : ${used} % de la semaine utilisés en ${gone} % du temps. À ce rythme, plus rien ~${hours} h avant la remise à zéro.`,
    paceRoom: (tool: string, used: number, days: number) => `${tool} : seulement ${used} % de la semaine utilisés, ${days} j avant la remise à zéro. De la place pour un gros chantier.`,
    // ---- alerts (one sober line each)
    usage: (tool: string, window: string, percent: number, spare: string) =>
      `T’es à ${percent} % de ta ${window} ${tool}. ${spare ? `Je garde ${spare} au chaud au cas où.` : 'Je lève le pied sur ce qui peut attendre.'}`,
    window_session: 'fenêtre de 5 h',
    window_week: 'semaine',
    window_model: (label: string) => `semaine ${label}`,
    // The machines pool (server/machine-pick.ts): a saturated machine is a calm line while another takes the new work;
    // an alert only when every machine is full, saying what happens then.
    poolAbsorbs: (cool: string[], hot: string[]) => `Tant que ${frList(hot)} ${hot.length > 1 ? 'tournent' : 'tourne'} à fond, le nouveau travail part sur ${frList(cool)}.`,
    allBusy: (names: string[]) =>
      names.length > 1
        ? `Toutes les machines tournent à fond (${frList(names)}) : les nouvelles sessions vont sur la moins chargée, les tests et les builds attendent leur tour.`
        : `${names[0]} tourne à fond : les nouvelles sessions démarrent quand même, les tests et les builds attendent leur tour.`,
    diskFull: (machine: string, percent: number) => `Le disque de ${machine} est plein à ${percent} %, faudrait faire un peu de ménage.`,
    offline: (machine: string) => `Je n’arrive plus à joindre ${machine}.`,
    // ---- proposals
    deployed: (hash: string) => `La version ${hash} de weevils est en ligne. Tu peux la retrouver ici.`,
    commit: (repo: string, hash: string, subject: string) => `${repo} a un nouveau commit (${hash}) : ${subject}`,
    autoProposed: (title: string) => `J’ai une idée pour toi : « ${title} ». Tu peux la retrouver dans les propositions.`,
    /** An auto task that carries out what the user said themselves: never passed off as weevils' idea. */
    autoOwn: (title: string) => `Ton idée, prête à lancer : « ${title} ». Elle t’attend dans les propositions.`,
    ownWhy: 'Ton idée, prête à lancer.',
    ownProposals: (n: number) => (n > 1 ? `Tes ${n} idées sont prêtes à lancer` : 'Ton idée est prête à lancer'),
    autoGo: (title: string) => `J’ai lancé l’automatisation « ${title} » pendant que la machine souffle un peu.`,
    autoDone: (title: string, note: string) => `L’automatisation « ${title} » est bouclée${note ? ` : ${note}` : '.'}`,
    proposals: (n: number) => (n > 1 ? `J’ai ${n} idées pour toi` : 'J’ai une idée pour toi'),
    // ---- what weevboss receives
    /** The visible message of a tapped button under a post. */
    go: (label: string) => `Vas-y : ${label}`,
    /** Hidden note joined to that message (never shown in the thread). */
    actBrief: (post: string, brief: string) => `l'utilisateur a touché ce bouton sous ton mot dans son flux « pour toi » (« ${post} »). À faire : ${brief}`,
    /** Hidden note joined to a reply typed under a post. */
    replyBrief: (post: string) => `réponds au message ci-dessus : l'utilisateur l'a écrit dans son flux « pour toi », sous le post « ${post} »`,
    invalidDecisions: 'une décision a un id (lettres minuscules, chiffres, tirets), une question courte et au moins deux réponses (une ligne suffit pour une liste à cocher)',
    decisionSession: (id: string) => `aucune session (ou plusieurs) ne commence par ${id}`,
    decisionsNone: 'aucune décision à poster',
    decisionsTitle: (n: number) => (n === 1 ? '1 décision pour toi' : `${n} décisions pour toi`),
    decisionsText: 'Touche une réponse : elle repart tout de suite là où on l’attend.',
    decisionsDone: 'Tout est répondu',
    /** A proposal page's card: its link. */
    pageChoices: (n: number) => (n === 1 ? '1 option à choisir' : `${n} options à choisir`),
    decisionsDoneText: 'Chaque réponse est repartie là où on l’attendait.',
    decisionYours: 'seule la personne peut répondre, depuis l’app',
    decisionAnswered: 'déjà répondu',
    decisionNone: 'Aucun',
    decisionToSession: (question: string, answer: string, asks: string) => `Tu demandais : « ${question} »\nMa réponse : ${answer}${asks ? `\n\n${asks}` : ''}`,
    decisionSaid: (question: string, answer: string) => `${question}\n${answer}`,
    decisionBrief: (o: { from?: string; session?: string; ask?: string; asks: string }) =>
      `l'utilisateur vient de répondre à cette question dans le post « décisions » de son flux « pour toi »${o.from ? ` (elle attendait dans : ${o.from}${o.session ? `, session ${o.session}` : ''})` : o.session ? ` (session ${o.session})` : ''}${o.ask ? `, demande ${o.ask} du registre` : ''}. ` +
      `${o.asks ? `Ce que cette réponse demande : ${o.asks}` : 'Applique sa réponse, ou passe-la à la session qui attend.'} C'est sa décision : ne la redemande pas, et dis en une ligne ce qui part.`,
    /** The prompt that titles a session result card (a light model reads the whole closing message). */
    partial: 'Résultat partiel',
    settledDone: 'Fait : ça n’attend plus rien de toi',
    settledExpired: 'Expiré : ce code ou cette demande ne vaut plus',
    cardWords: (source: string) =>
      `Voici un résultat de travail qui va s'afficher comme une carte dans le fil d'une personne (le propriétaire de ces projets, pas un développeur).\n\n${source}\n\n` +
      `Écris les mots de la carte, en langage humain, comme un ami qui lui raconte ce qui s'est passé, en lui parlant à la deuxième personne (« tu », jamais son prénom) : \n` +
      `- headline : ce qui a été fait ou trouvé (ou ce qui bloque), du point de vue de la personne, 3 à 10 mots, sans point final. Le sujet est la chose (« La barre latérale ne bloque plus le défilement »), jamais « J'ai ». \n` +
      `- Pour un correctif, topic nomme le changement en quelques mots sans annoncer sa disponibilité. Dans how, explique le moyen concret employé en une phrase de 20 mots au plus, uniquement si le compte rendu le précise. Sinon laisse ces champs vides. Ne demande jamais s’il faut réessayer une réparation courante.\n` +
      `- sentence : au plus UNE phrase courte (20 mots au plus) qui dit pourquoi ça compte pour elle ou ce qu'elle peut faire maintenant ; vide si le titre suffit. \n` +
      `Jamais de jargon ni de mécanique : pas d'identifiant de commit, de branche, de chemin de fichier, de nom de commande, « fusionné », « bundle », « worktree », « reconstruction », nombre de tests, « vérification en lecture seule », « pas vérifié », ni mot d'infrastructure (serveur, VPS, push, déploiement, redémarrage, nom de machine). Ne présente jamais une chose comme l'attendant ou comme sa décision si les mots ne le lui demandent pas explicitement. Rien d'inventé, rien de plus fort que ce que disent les mots ; si c'est bloqué ou pas encore en service, dis-le simplement. \n` +
      `- quiet : true seulement s'il n'y a rien à voir pour elle (rien de neuf trouvé, tentative sans livrable, erreur intermédiaire, échange interne, reprise sans action pour la personne. Garde le diagnostic demandé, le résultat partiel et ses limites, la décision humaine ou un impact final important. Une panne réparable en interne reste dans la session). \n` +
      `- glow : true seulement pour un vrai progrès qu'elle remarquera et peut utiliser tout de suite (rare : la plupart des cartes sont false). \n` +
      `En français. Réponds uniquement par un objet JSON : {"headline": "…", "sentence": "…", "topic": "", "how": "", "quiet": false, "glow": false}`,
    resultTitle: (project: string, asked: string, text: string) =>
      `Voici le compte rendu de fin de tour d'un agent de code qui travaille sur le projet « ${project} »${asked ? ` ; l'utilisateur lui avait demandé : ${asked}` : ''}.\n\nCompte rendu :\n${text}\n\n` +
      `Écris le titre de la carte de ce résultat dans le flux de l'utilisateur : UNE phrase complète, qui se suffit à elle-même et dit ce qui a été fait ou trouvé (ou ce qui bloque), compréhensible sans lire le compte rendu. ` +
      `Jamais un fragment, jamais le début ou la fin d'une phrase du compte rendu. Première personne, comme l'agent qui parle à l'utilisateur et le tutoie (« J'ai corrigé… », « La page est en ligne… »), mots simples, 160 caractères au plus. ` +
      `Aucun chemin de fichier, commande, identifiant de commit ni jargon ; pas de guillemets autour, pas d'emoji ; rien d'inventé. En français. Réponds uniquement par la phrase.`,
  },
  en: {
    intentAmbiguous: 'Several existing tasks match. Open the relevant conversation to identify which one, without submitting the work again.',
    intentUncertain: 'Receipt of this request is still uncertain. Check the existing conversation before sending it again.',
    followWork: 'View existing work',
    invalidVisual: 'invalid visual proposal or unavailable destination',
    notFound: 'this is no longer in the stream',
    localOnly: 'only from this machine',
    linkBad: '--link takes a full web address (https://…)',
    followed: 'updated in "for you": this new state took the place of the earlier post about the same thing',
    heldThemes: 'held: this post offers a theme the running app does not have yet. It will appear in For you by itself once the theme is in the running app, never before. Nothing else to do.',
    linkLocal: '--link: never an address only this machine opens (localhost, 127.0.0.1, a private network); give the public address',
    emptyText: 'nothing to say',
    technicalPost: 'publish the useful outcome, not the engineering log',
    quietRun: 'not posted: an automation run that did nothing (skipped, stopped, nothing new) never goes to For you; its run line on the automation page already says so',
    noReply: 'this cannot be replied to',
    noAction: 'this button is gone',
    cardGone: 'this proposal is gone',
    mailOff: 'mail is not set up',
    noMore: 'nothing more on this for now',
    noMedia: 'images and videos are not available here',
    waiting: 'I need you to keep going.',
    /** A finished session whose closing words give no whole sentence to show (only code, paths) and no title yet. */
    resultUntitled: 'Finished. Open it to read what was done.',
    cut: (why: string) => `Paused mid-work (${why}). My work is kept: pick me back up whenever you like.`,
    resume: 'Resume',
    paceOut: (tool: string, used: number, gone: number, hours: number) => `${tool} has used ${used}% of its week in ${gone}% of the time. At this pace it runs dry ~${hours} h before the reset.`,
    paceRoom: (tool: string, used: number, days: number) => `${tool} has only used ${used}% of its week with ${days} days to the reset. Room for a big job.`,
    usage: (tool: string, window: string, percent: number, spare: string) =>
      `You're at ${percent}% of your ${tool ? `${tool} ` : ''}${window}. ${spare ? `I'm keeping ${spare} warm just in case.` : 'I’m easing off what can wait.'}`,
    window_session: '5 h window',
    window_week: 'week',
    window_model: (label: string) => `${label} week`,
    poolAbsorbs: (cool: string[], hot: string[]) => `New work goes to ${enList(cool)} while ${enList(hot)} ${hot.length > 1 ? 'are' : 'is'} busy.`,
    allBusy: (names: string[]) =>
      names.length > 1
        ? `Every machine is at full capacity (${enList(names)}): new sessions go to the least busy one, tests and builds wait their turn.`
        : `${names[0]} is at full capacity: new sessions still start, tests and builds wait their turn.`,
    diskFull: (machine: string, percent: number) => `${machine}'s disk is ${percent}% full, time for a little cleanup.`,
    offline: (machine: string) => `I can't reach ${machine} anymore.`,
    deployed: (hash: string) => `weevils version ${hash} is live. You can use it right here.`,
    commit: (repo: string, hash: string, subject: string) => `${repo} has a new commit (${hash}): ${subject}`,
    autoProposed: (title: string) => `I have an idea for you: "${title}". You can find it in the proposals.`,
    /** An auto task that carries out what the user said themselves: never passed off as weevils' idea. */
    autoOwn: (title: string) => `Your idea, ready to run: "${title}". It’s waiting in the proposals.`,
    ownWhy: 'Your idea, ready to run.',
    ownProposals: (n: number) => (n === 1 ? 'Your idea is ready to run' : `Your ${n} ideas are ready to run`),
    autoGo: (title: string) => `I started the automation "${title}" while the machine catches its breath.`,
    autoDone: (title: string, note: string) => `The automation "${title}" is wrapped up${note ? `: ${note}` : '.'}`,
    proposals: (n: number) => (n === 1 ? 'I have an idea for you' : `I have ${n} ideas for you`),
    go: (label: string) => `Go ahead: ${label}`,
    actBrief: (post: string, brief: string) => `the user tapped this button under your post in their "for you" stream ("${post}"). To do: ${brief}`,
    replyBrief: (post: string) => `answer the message above: the user wrote it in their "for you" stream, under the post "${post}"`,
    invalidDecisions: 'a decision has an id (lowercase letters, digits, dashes), a short question and at least two answers (one line is enough for a list to tick)',
    decisionSession: (id: string) => `no session (or several) starts with ${id}`,
    decisionsNone: 'no decision to post',
    decisionsTitle: (n: number) => (n === 1 ? '1 decision for you' : `${n} decisions for you`),
    decisionsText: 'Tap an answer and it goes straight back to where it waits.',
    decisionsDone: 'All answered',
    pageChoices: (n: number) => (n === 1 ? '1 option to choose' : `${n} options to choose from`),
    decisionsDoneText: 'Each answer went back to where it was waited for.',
    decisionYours: 'only the person can answer this, from the app',
    decisionAnswered: 'already answered',
    decisionNone: 'None of these',
    decisionToSession: (question: string, answer: string, asks: string) => `You asked: "${question}"\nMy answer: ${answer}${asks ? `\n\n${asks}` : ''}`,
    decisionSaid: (question: string, answer: string) => `${question}\n${answer}`,
    decisionBrief: (o: { from?: string; session?: string; ask?: string; asks: string }) =>
      `the user just answered this question in the "decisions" post of their "for you" stream${o.from ? ` (it was waiting in: ${o.from}${o.session ? `, session ${o.session}` : ''})` : o.session ? ` (session ${o.session})` : ''}${o.ask ? `, request ${o.ask} of the ledger` : ''}. ` +
      `${o.asks ? `What this answer asks for: ${o.asks}` : 'Carry their answer out, or pass it on to the session that waits.'} It is their decision: do not ask it again, and say in one line what is set off.`,
    partial: 'Partial result',
    settledDone: 'Done: this no longer waits on you',
    settledExpired: 'Expired: this code or request is no longer valid',
    cardWords: (source: string) =>
      `Here is a result of work that will show as a card in a person's feed (the owner of these projects, not a developer).\n\n${source}\n\n` +
      `Write the card's words in human language, like a friend telling them what happened, speaking to them as "you" (never their name):\n` +
      `- headline: what was done or found (or what is blocking), from the person's point of view, 3 to 10 words, no final period. The subject is the thing ("The side bar no longer blocks scrolling"), never "I".\n` +
      `- For a fix, use topic to name the change briefly without implying availability. Use how for the concrete method in 20 words or fewer, only when supported by the report. Otherwise leave these fields empty. Never ask whether to retry a routine repair.\n` +
      `- sentence: at most ONE short sentence (20 words at most) on why it matters to them or what they can do now; empty if the headline is enough.\n` +
      `Never jargon or plumbing: no commit id, branch, file path, command name, "landed", "merged", "bundle", "worktree", "rebuild", test counts, "read-only check", "not checked", and no infrastructure words (server, VPS, push, deploy, restart, machine names). Never present something as waiting on them or as their decision unless the words explicitly ask them. Nothing made up, nothing stronger than the words say; if it is blocked or not live yet, say so simply.\n` +
      `- quiet: true only when there is nothing for them to see (nothing new found, attempt without a deliverable, intermediate error, internal exchange or retry needing no action. Keep a requested diagnosis, a useful partial result with limits, a human decision or a serious final impact. Routine recoverable failures stay in the session).\n` +
      `- glow: true only for a real improvement they will notice and can use right now (rare: most cards are false).\n` +
      `In English. Answer only with a JSON object: {"headline": "…", "sentence": "…", "topic": "", "how": "", "quiet": false, "glow": false}`,
    resultTitle: (project: string, asked: string, text: string) =>
      `Here is the end-of-turn report of a coding agent working on the project "${project}"${asked ? `; the user had asked it: ${asked}` : ''}.\n\nReport:\n${text}\n\n` +
      `Write the title of this result's card in the user's feed: ONE complete sentence that stands on its own and says what was done or found (or what is blocking), understandable without reading the report. ` +
      `Never a fragment, never the start or the end of a sentence from the report. First person, as the agent talking to the user ("I fixed…", "The page is live…"), plain words, 160 characters at most. ` +
      `No file path, command, commit id or jargon; no surrounding quotes, no emoji; nothing made up. In English. Answer with the sentence only.`,
  },
})
