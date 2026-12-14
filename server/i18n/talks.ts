// Talks (server/talks.ts, docs/talks.md): the cards' headlines and deks, the team's opening lines, the options, the
// recap's place names, and what the model is told. Plain words, friendly, never alarming. What the model that answers
// in a talk and writes its tellings is told lives at the end (PROMPTS): English only, it writes in the talk's language.
import { defineMessages } from '../i18n.ts'

const n = (k: number) => String(k)

const M = defineMessages({
  en: {
    // ---- first talks (a new user)
    firstBuildingHead: "Tell me what you're building.",
    firstBuildingDek: (project: string) => (project ? `In your own words. It becomes the first page of ${project}'s story.` : 'In your own words. It becomes the first page of your story.'),
    firstBuildingOpen: ["Let's start at the beginning.", 'What are you building, and who is it for?'].join('\n'),
    firstWinningHead: 'What does winning look like in 90 days?',
    firstWinningDek: 'One picture of success, so every later talk measures against it.',
    firstWinningOpen: ['Picture three months from now, and it went well.', "What's true then?"].join('\n'),
    firstNeverHead: 'What do you never want to do again?',
    firstNeverDek: "Your no-go zones. We'll keep you out of them.",
    firstNeverOpen: ['Every team has things it swore off.', 'What do you never want to do again?'].join('\n'),

    // ---- briefing
    briefingHead: (project: string) => `Where ${project} stands`,

    // ---- pattern
    patternAsksHead: (k: number) => `${n(k)} requests say the same thing`,
    patternAsksDek: (sample: string) => `“${sample}” Answer them once, or build something for it?`,
    patternAsksPile: 'requests',
    patternAsksOpen: (k: number, sample: string) => [`${n(k)} of your open requests circle the same thing: “${sample}”`, 'Do we handle them one by one, or turn this into a system?'].join('\n'),
    patternMailHead: (k: number, subject: string) => `${n(k)} messages about “${subject}”`,
    patternMailDek: 'Do we answer them, or build a system for it?',
    patternMailPile: 'messages',
    patternMailOpen: (k: number, subject: string) => [`${n(k)} messages came in about “${subject}”.`, 'Do we answer them one by one, or build something that handles them?'].join('\n'),
    optAnswerOnce: 'Answer them once',
    optBuildSystem: 'Build a system for it',

    // ---- next move
    nextHead: (title: string) => `“${title}” is done. What's next?`,
    nextDek: 'The logical next step, while it is fresh.',
    nextOpen: (title: string) => [`“${title}” is done.`].join('\n'),
    nextFallback: 'Now that it exists, what would you build on top of it?',

    // ---- your idea back
    ideaHead: (date: string) => `On ${date} you wanted this.`,
    ideaOpen: (date: string, quote: string) => [`On ${date}, you said: “${quote}”`, 'It is still waiting. Shall we do it now, or let it go?'].join('\n'),
    optDoNow: 'Do it now',
    optLetGo: 'Let it go',

    // ---- milestone
    milestoneRequests: 'requests done',
    milestoneCommits: (project: string) => `commits on ${project}`,
    milestoneHead: (value: string, label: string) => `${value} ${label}.`,
    milestoneDek: 'What does this unlock?',
    milestoneOpen: (value: string, label: string) => [`${value} ${label}. That's real.`, 'What does this unlock for you?'].join('\n'),

    // ---- is it worth it?
    worthHead: (project: string, share: number) => `${project} took ${n(share)}% of this week's spend`,
    worthDek: (commits: number) => `${n(commits)} ${commits === 1 ? 'commit' : 'commits'} came out of it. Worth it?`,
    worthSpent: 'of the spend',
    worthOut: (k: number) => (k === 1 ? 'commit' : 'commits'),
    worthOpen: (project: string, share: number, commits: number) => [`${project} used ${n(share)}% of what you spent this week.`, `In the same time, ${n(commits)} ${commits === 1 ? 'commit' : 'commits'} came out.`, 'Is that worth it, or should it run leaner?'].join('\n'),
    optWorthIt: "It's worth it",
    optLeaner: 'Run it leaner',

    // ---- let's agree
    agreeEnginesHead: 'Let’s agree on which AI does what.',
    agreeEnginesDek: (engine: string, k: number) => `${engine} ran out ${k === 1 ? 'once' : `${n(k)} times`} this week.`,
    agreeEnginesOpen: (engine: string, other: string, k: number) => [`${engine} ran out ${k === 1 ? 'once' : `${n(k)} times`} this week.`, `${other} is connected too.`, 'When that happens, what should we do?'].join('\n'),
    optRelayAuto: (other: string) => `Switch to ${other} on its own`,
    optRelayAutoDetail: (engine: string, other: string) => `When ${engine} runs out, ${other} picks up without asking.`,
    optRelayAsk: 'Ask me first',
    optRelayAskDetail: 'You approve each handover.',
    optRelayNever: (engine: string) => `Wait for ${engine}`,
    optRelayNeverDetail: 'Nothing moves until it is back.',
    agreeMachinesHead: 'Let’s settle how your machines share the work.',
    agreeMachinesDek: (pc: string, server: string) => `${pc} carried the heavy work while ${server} sat idle.`,
    agreeMachinesOpen: (pc: string, server: string) => [`${pc} kept getting the heavy work.`, `Meanwhile ${server} sat mostly idle.`, 'How should your machines share it?'].join('\n'),
    optHeavyTo: (server: string) => `Heavy work goes to ${server}`,
    optHeavyToDetail: (pc: string) => `${pc} stays light.`,
    optHeavyToRule: (server: string, pc: string) => `Heavy or long jobs run on ${server} by default; ${pc} stays light.`,
    optKeepWhere: 'Spread it: the least busy machine',
    optKeepWhereDetail: 'New work goes wherever there is room.',
    optKeepWhereRule: 'New work goes to the least busy machine.',
    optAskEach: 'Ask me each time',
    optAskEachRule: 'Ask the person which machine should run heavy work, each time.',

    // ---- the thread in the card
    fallbackLine: "I didn't catch my thoughts in time. Say that again, or tell me more?",
    notSentLine: 'I could not hand that to weevboss just now. Try again in a moment.',
    choseLine: (label: string) => `${label}. Done, and written down so nobody asks again.`,
    forkChoseLine: (label: string) => `${label} it is.`,
    settledLine: 'Got it.',
    nothingToWrite: 'Nothing to write down this time.',
    sentSummary: (action: string) => `Sent to weevboss: ${action}`,
    bossSummary: 'Taken to weevboss: the talk goes on in its thread.',
    bossLine: 'Let’s take this to weevboss.',
    bossSaid: (headline: string) => `Let’s continue the talk about “${headline}” here.`,
    actBrief: (o: { headline: string; project: string; thread: string; boss: boolean; id: string }) =>
      [
        `From a talk in For you (${o.id}${o.project ? `, project ${o.project}` : ''}) about: ${o.headline}.`,
        o.boss ? 'The person wants to go on here, with you: pick up where the talk stopped, briefly, then move it forward.' : 'The person chose this action at the end of the talk: handle it as their request (send it to the right session, or do it), and report back as usual.',
        'The talk, last lines (team = the talk agent, you = the person):',
        o.thread,
      ].join('\n'),
    placeBoss: 'weevboss',
    noBoss: 'weevboss is not on this machine.',
    savedSummary: (k: number): string => (k ? 'Saved what you said.' : 'Nothing needed writing.'),

    // ---- where outcomes go (TalkOutcome.written)
    placeDecisions: (project: string) => (project ? `${project} · decision log` : 'decision log'),
    placePurpose: (project: string) => (project ? `${project} · purpose` : 'your purpose notes'),
    placeRequests: 'your requests',
    placeThreads: (project: string) => (project ? `${project} · open threads` : 'open threads'),
    threadNext: 'weevboss picks it up from your requests.',
    placeNotes: "weevboss's notes",
    placeSettings: 'settings',

    // ---- refusals (the command prints them)
    refusedOpen: (k: number) => `Already ${n(k)} open talks: bring it once one is settled.`,
    refusedPlain: 'There is already a "we need to talk" open: one at a time.',
    refusedGap: 'A talk came in less than a day ago: bring it tomorrow, or now with the facts behind it (--fact).',
    refusedSeen: 'That topic was already raised recently.',
    refusedHandled: (line: string, session?: string) => `Already in hand, no talk needed: ${line}${session ? ` (session « ${session} »)` : ''}`,
    refusedQuiet: 'That project has been quiet: talks are only about what is moving.',
    refusedCooldown: 'A talk like this one came recently for that project.',
    refusedEmpty: 'A talk needs a headline.',
    refusedNewsFact: 'News needs at least one checked fact behind it (--fact).',
    refusedSetting: (key: string) => `Not a setting a talk can change: ${key}`,
    notFound: 'This talk is not here anymore.',
    localOnly: 'Only from this machine.',
    personOnly: 'Only you can say this, from the app.',
    doNowSaid: (quote: string) => `Let's do it now: “${quote}”`,
    doNowBrief: (id: string) => `From a talk in For you: the person chose to do their own request ${id} now. Handle it as that request (link the session with weevils ask link ${id}).`,
    notOpen: 'This talk is already settled.',
    emptyLine: 'Say something first.',
    noModel: 'No AI can write this right now.',
    badAge: 'A mental age is a number from 1 to 14.',
    testEnded: 'End of the test talk: nothing was sent or written anywhere.',
    // How the model addresses the person in this language (part of its prompt, never shown).
    modelYou: 'Address the person as "you".',

    // ---- what the model is told (never shown)
    roleName: (r: string) => ({ ceo: 'the CEO', product: 'the product lead', support: 'the support lead', growth: 'the growth lead', critic: 'the critic', finance: 'the finance lead', ops: 'the operations lead', you: 'a teammate who keeps track of your own ideas' } as Record<string, string>)[r] ?? '',
    persona: (r: string) => ({
      ceo: 'You think in macro: the goal, the stretch ahead, what really matters. Calm, direct, warm.',
      product: 'You think about what to build next and for whom. You go one step further than what was asked.',
      support: 'You speak for the people the project serves: what they keep asking, what hurts them.',
      growth: 'You look at what moves the project forward: reach, users, momentum. You celebrate real wins briefly.',
      critic: 'You respectfully challenge priorities with arguments. Never preachy; you accept being overruled.',
      finance: 'You weigh money, quota and time against what came out of it. Plain, never alarming.',
      ops: 'You care about how the setup works day to day: machines, AI subscriptions, what runs where.',
      you: 'You bring back the person’s own earlier words, always credited to them, never as the team’s idea.',
    } as Record<string, string>)[r] ?? '',
    positionPrompt: (o: { facts: string; context: string; lang: string }) =>
      [
        'You are the CEO of a small team that works for the person you are writing to. You did the homework: write this week\'s briefing on the project.',
        'Raw facts (counts may not matter):',
        o.facts,
        'Where things stand now (project docs, goals with their open requests, requests at work, sessions at work):',
        o.context,
        `Write in ${o.lang}, to the person as "you" (never "the owner", "the user", "they"). "position": true only when the state above lets you take one real position backed by facts; else false and leave the rest empty. The position is about what matters most now for what the person wants (what stands between them and their users, what a real person hit, what keeps failing), not where the most requests pile up: counts back a position, they are not one. "headline": the position itself, a plain claim under 80 characters ("The Mac install is the one thing between us and new users"), never a title like "Where X stands". "facts": two or three checked facts from the state above that back it, each one short sentence with a number that means something ("3 of your 5 onboarding requests from 5 Dec are still open"); never commit or request counters unless they change the decision; numbers only from the live lists (never the docs\' estimates, never "about"), and never two different numbers for the same thing; never an empty field or a placeholder, never a bare request id like "(r1068)"; nothing cut. "recommendation": what you would do, with its trade-off, one sentence ("I'd put the next 48 hours on Mac and pause new UI work"). "question": one closed question answerable in a word ("Agree?") or by picking one of two options. "action": the recommendation as the person would ask it, imperative, under 12 words. "options": [] or exactly two short options when the question is a choice.`,
      ].join('\n'),
    handledPrompt: (o: { headline: string; dek: string; facts: string; context: string; lang: string }) =>
      [
        'A team is about to raise a topic with the person (or keeps one on their screen). First check it against where things stand NOW.',
        `Topic: ${o.headline}${o.dek ? ` — ${o.dek}` : ''}`,
        'What the topic was based on (may be stale):',
        o.facts || '(nothing)',
        'Where things stand now (project docs, weevboss’s memory and thread, requests with their state, sessions with their state):',
        o.context,
        `Answer in ${o.lang}. "handled": true only when the state above clearly shows someone is already on this exact subject (a session working on it now, a request on it sent to a session or moving) or that it is already done; a session or request on a merely related subject does not count. "line": when handled, one plain sentence of 20 words at most saying who is on it or what was done, with how long when the state gives it ("A session has been running the full Mac install on cloud Macs for half an hour."); no greeting, no question; else "". "session": the id of the session on it when there is one, else "".`,
      ].join('\n'),
    settlePrompt: (o: { headline: string; kind: string; thread: string; lang: string }) =>
      [
        'A team talked with the person about one topic. Extract what the PERSON decided or asked, strictly from their own words.',
        `Topic: ${o.headline} (kind: ${o.kind})`,
        'Conversation (team / you = the person):',
        o.thread,
        `Write in ${o.lang}. summary: one or two short sentences recapping the talk. decisions: things the person clearly decided (one line each, with why when they said it). asks: concrete things the person asked the team to do. purpose: only for statements of what the project is (summary), who it is for (forWhom), what winning looks like (winning), what to never do (never), principles. Leave a list empty when the person said nothing of the kind. Never include what only the team suggested and the person did not accept.`,
      ].join('\n'),
  },
  fr: {
    firstBuildingHead: 'Dis-moi ce que tu construis.',
    firstBuildingDek: (project: string) => (project ? `Avec tes mots. Ça devient la première page de l’histoire de ${project}.` : 'Avec tes mots. Ça devient la première page de ton histoire.'),
    firstBuildingOpen: ['Commençons par le début.', 'Qu’est-ce que tu construis, et pour qui ?'].join('\n'),
    firstWinningHead: 'À quoi ressemble la réussite dans 90 jours ?',
    firstWinningDek: 'Une image du succès, pour que chaque conversation se mesure à elle.',
    firstWinningOpen: ['Imagine-toi dans trois mois, et tout s’est bien passé.', 'Qu’est-ce qui est vrai à ce moment-là ?'].join('\n'),
    firstNeverHead: 'Qu’est-ce que tu ne veux plus jamais faire ?',
    firstNeverDek: 'Tes zones interdites. On t’en tiendra à l’écart.',
    firstNeverOpen: ['Toute équipe a des choses qu’elle s’est juré de ne plus faire.', 'Qu’est-ce que tu ne veux plus jamais faire ?'].join('\n'),

    briefingHead: (project: string) => `Où en est ${project}`,

    patternAsksHead: (k: number) => `${n(k)} demandes disent la même chose`,
    patternAsksDek: (sample: string) => `« ${sample} » On y répond une fois, ou on construit quelque chose ?`,
    patternAsksPile: 'demandes',
    patternAsksOpen: (k: number, sample: string) => [`${n(k)} de tes demandes ouvertes tournent autour de la même chose : « ${sample} »`, 'On les traite une par une, ou on en fait un système ?'].join('\n'),
    patternMailHead: (k: number, subject: string) => `${n(k)} messages sur « ${subject} »`,
    patternMailDek: 'On y répond, ou on construit un système pour ça ?',
    patternMailPile: 'messages',
    patternMailOpen: (k: number, subject: string) => [`${n(k)} messages sont arrivés sur « ${subject} ».`, 'On répond un par un, ou on construit quelque chose qui s’en charge ?'].join('\n'),
    optAnswerOnce: 'Y répondre une fois',
    optBuildSystem: 'En faire un système',

    nextHead: (title: string) => `« ${title} » est fait. Et maintenant ?`,
    nextDek: 'La suite logique, tant que c’est frais.',
    nextOpen: (title: string) => [`« ${title} » est fait.`].join('\n'),
    nextFallback: 'Maintenant que ça existe, qu’est-ce que tu construirais par-dessus ?',

    ideaHead: (date: string) => `Le ${date}, tu voulais ça.`,
    ideaOpen: (date: string, quote: string) => [`Le ${date}, tu as dit : « ${quote} »`, 'Ça attend toujours. On le fait maintenant, ou on laisse tomber ?'].join('\n'),
    optDoNow: 'Le faire maintenant',
    optLetGo: 'Laisser tomber',

    milestoneRequests: 'demandes faites',
    milestoneCommits: (project: string) => `commits sur ${project}`,
    milestoneHead: (value: string, label: string) => `${value} ${label}.`,
    milestoneDek: 'Qu’est-ce que ça débloque ?',
    milestoneOpen: (value: string, label: string) => [`${value} ${label}. C’est du concret.`, 'Qu’est-ce que ça débloque pour toi ?'].join('\n'),

    worthHead: (project: string, share: number) => `${project} a pris ${n(share)} % des dépenses de la semaine`,
    worthDek: (commits: number) => `${n(commits)} ${commits === 1 ? 'commit en est sorti' : 'commits en sont sortis'}. Ça vaut le coup ?`,
    worthSpent: 'des dépenses',
    worthOut: (k: number) => (k === 1 ? 'commit' : 'commits'),
    worthOpen: (project: string, share: number, commits: number) => [`${project} a utilisé ${n(share)} % de ce que tu as dépensé cette semaine.`, `Dans le même temps, ${n(commits)} ${commits === 1 ? 'commit est sorti' : 'commits sont sortis'}.`, 'Ça vaut le coup, ou il faut le faire tourner plus sobrement ?'].join('\n'),
    optWorthIt: 'Ça vaut le coup',
    optLeaner: 'Plus sobrement',

    agreeEnginesHead: 'Mettons-nous d’accord : quelle IA fait quoi.',
    agreeEnginesDek: (engine: string, k: number) => `${engine} a été à court ${k === 1 ? 'une fois' : `${n(k)} fois`} cette semaine.`,
    agreeEnginesOpen: (engine: string, other: string, k: number) => [`${engine} a été à court ${k === 1 ? 'une fois' : `${n(k)} fois`} cette semaine.`, `${other} est connecté aussi.`, 'Quand ça arrive, on fait quoi ?'].join('\n'),
    optRelayAuto: (other: string) => `Passer à ${other} tout seul`,
    optRelayAutoDetail: (engine: string, other: string) => `Quand ${engine} est à court, ${other} prend le relais sans demander.`,
    optRelayAsk: 'Me demander d’abord',
    optRelayAskDetail: 'Tu valides chaque relais.',
    optRelayNever: (engine: string) => `Attendre ${engine}`,
    optRelayNeverDetail: 'Rien ne bouge avant son retour.',
    agreeMachinesHead: 'Décidons comment tes machines se partagent le travail.',
    agreeMachinesDek: (pc: string, server: string) => `${pc} a porté le travail lourd pendant que ${server} restait au repos.`,
    agreeMachinesOpen: (pc: string, server: string) => [`${pc} récupère sans cesse le travail lourd.`, `Pendant ce temps, ${server} reste presque au repos.`, 'Comment tes machines doivent-elles se le partager ?'].join('\n'),
    optHeavyTo: (server: string) => `Le travail lourd va sur ${server}`,
    optHeavyToDetail: (pc: string) => `${pc} reste léger.`,
    optHeavyToRule: (server: string, pc: string) => `Les travaux lourds ou longs tournent sur ${server} par défaut ; ${pc} reste léger.`,
    optKeepWhere: 'Répartir : la machine la moins chargée',
    optKeepWhereDetail: 'Le nouveau travail va là où il y a de la place.',
    optKeepWhereRule: 'Le nouveau travail va sur la machine la moins chargée.',
    optAskEach: 'Me demander à chaque fois',
    optAskEachRule: 'Demander à la personne quelle machine doit faire le travail lourd, à chaque fois.',

    fallbackLine: 'Je n’ai pas rassemblé mes idées à temps. Tu peux redire, ou m’en dire plus ?',
    notSentLine: 'Je n’ai pas pu passer ça à weevboss à l’instant. Réessaie dans un moment.',
    choseLine: (label: string) => `${label}. C’est fait, et noté pour que personne ne redemande.`,
    forkChoseLine: (label: string) => `Va pour ${label}.`,
    settledLine: 'Compris.',
    sentSummary: (action: string) => `Envoyé à weevboss : ${action}`,
    bossSummary: 'Confié à weevboss : la conversation continue dans son fil.',
    bossLine: 'Continuons avec weevboss.',
    bossSaid: (headline: string) => `Continuons ici la discussion sur « ${headline} ».`,
    actBrief: (o: { headline: string; project: string; thread: string; boss: boolean; id: string }) =>
      [
        `Depuis une discussion de « pour toi » (${o.id}${o.project ? `, projet ${o.project}` : ''}) sur : ${o.headline}.`,
        o.boss ? 'La personne veut continuer ici, avec toi : reprends là où la discussion s’est arrêtée, brièvement, puis fais-la avancer.' : 'La personne a choisi cette action à la fin de la discussion : traite-la comme sa demande (envoie-la à la bonne session, ou fais-la), et rends compte comme d’habitude.',
        'La discussion, dernières lignes (team = l’agent de la discussion, you = la personne) :',
        o.thread,
      ].join('\n'),
    placeBoss: 'weevboss',
    noBoss: 'weevboss n’est pas sur cette machine.',
    nothingToWrite: 'Rien à noter cette fois.',
    savedSummary: (k: number): string => (k ? 'Ce que tu as dit est noté.' : 'Rien à noter.'),

    placeDecisions: (project: string) => (project ? `${project} · journal des décisions` : 'journal des décisions'),
    placePurpose: (project: string) => (project ? `${project} · raison d’être` : 'tes notes de raison d’être'),
    placeRequests: 'tes demandes',
    placeThreads: (project: string) => (project ? `${project} · sujets ouverts` : 'sujets ouverts'),
    threadNext: 'weevboss la reprend depuis tes demandes.',
    placeNotes: 'les notes de weevboss',
    placeSettings: 'réglages',

    refusedOpen: (k: number) => `Déjà ${n(k)} conversations ouvertes : apporte-la quand l’une sera réglée.`,
    refusedPlain: 'Il y a déjà un « il faut qu’on parle » ouvert : un à la fois.',
    refusedGap: 'Une conversation est arrivée il y a moins d’un jour : apporte-la demain, ou dès maintenant avec les faits qui la fondent (--fact).',
    refusedSeen: 'Ce sujet a déjà été abordé récemment.',
    refusedHandled: (line: string, session?: string) => `Déjà pris en main, pas besoin d’en parler : ${line}${session ? ` (session « ${session} »)` : ''}`,
    refusedQuiet: 'Ce projet est calme en ce moment : les conversations ne parlent que de ce qui bouge.',
    refusedCooldown: 'Une conversation de ce genre est venue récemment pour ce projet.',
    refusedEmpty: 'Une conversation a besoin d’un titre.',
    refusedNewsFact: 'Une nouvelle a besoin d’au moins un fait vérifié (--fact).',
    refusedSetting: (key: string) => `Ce n’est pas un réglage qu’une conversation peut changer : ${key}`,
    notFound: 'Cette conversation n’est plus là.',
    localOnly: 'Seulement depuis cette machine.',
    personOnly: 'Toi seul peux dire ça, depuis l’app.',
    doNowSaid: (quote: string) => `On le fait maintenant : « ${quote} »`,
    doNowBrief: (id: string) => `Depuis une conversation dans Pour toi : la personne a choisi de faire maintenant sa propre demande ${id}. Traite-la comme cette demande (relie la session avec weevils ask link ${id}).`,
    notOpen: 'Cette conversation est déjà réglée.',
    emptyLine: 'Dis quelque chose d’abord.',
    noModel: 'Aucune IA ne peut écrire ça pour l’instant.',
    badAge: 'Un âge mental est un nombre de 1 à 14.',
    testEnded: 'Fin de la conversation de test : rien n’a été envoyé ni écrit nulle part.',
    modelYou: 'Tutoie la personne (« tu », jamais « vous »). L’équipe dit « on », jamais « nous ». Une « request » se dit « demande ».',

    roleName: (r: string) => ({ ceo: 'le CEO', product: 'le responsable produit', support: 'le responsable support', growth: 'le responsable croissance', critic: 'la critique', finance: 'le responsable finances', ops: 'le responsable opérations', you: 'un coéquipier qui garde la trace de tes propres idées' } as Record<string, string>)[r] ?? '',
    persona: (r: string) => ({
      ceo: 'Tu penses en macro : l’objectif, la suite, ce qui compte vraiment. Calme, direct, chaleureux.',
      product: 'Tu penses à ce qu’il faut construire ensuite et pour qui. Tu vas un cran plus loin que ce qui a été demandé.',
      support: 'Tu parles pour les gens que le projet sert : ce qu’ils demandent sans cesse, ce qui les gêne.',
      growth: 'Tu regardes ce qui fait avancer le projet : portée, utilisateurs, élan. Tu célèbres brièvement les vraies victoires.',
      critic: 'Tu remets en question les priorités avec respect et arguments. Jamais moralisateur ; tu acceptes d’être contredit.',
      finance: 'Tu pèses argent, quota et temps face à ce qui en est sorti. Simple, jamais alarmant.',
      ops: 'Tu t’occupes de comment l’installation marche au quotidien : machines, abonnements IA, ce qui tourne où.',
      you: 'Tu ramènes les propres mots de la personne, toujours crédités à elle, jamais comme une idée de l’équipe.',
    } as Record<string, string>)[r] ?? '',
    positionPrompt: (o: { facts: string; context: string; lang: string }) =>
      [
        'Tu es le CEO d’une petite équipe qui travaille pour la personne à qui tu écris. Tu as fait tes devoirs : écris le point de la semaine sur le projet.',
        'Faits bruts (les compteurs ne comptent pas forcément) :',
        o.facts,
        'Où en sont les choses maintenant (docs du projet, objectifs et leurs demandes ouvertes, demandes en cours, sessions au travail) :',
        o.context,
        `Écris en ${o.lang}, à la personne en la tutoyant (jamais « le propriétaire », « l’utilisateur », « il »). "position" : true seulement si l’état ci-dessus permet de prendre une vraie position appuyée sur des faits ; sinon false et le reste vide. La position porte sur ce qui compte le plus maintenant pour ce que la personne veut (ce qui la sépare de ses utilisateurs, ce qu’une vraie personne a rencontré, ce qui échoue encore), pas sur l’endroit où s’empilent le plus de demandes : les nombres appuient une position, ils n’en sont pas une. "headline" : la position elle-même, une affirmation simple de moins de 80 caractères (« L’installation Mac est la seule chose entre nous et de nouveaux utilisateurs »), jamais un titre comme « Où en est X ». "facts" : deux ou trois faits vérifiés de l’état ci-dessus qui l’appuient, chacun une phrase courte avec un nombre qui a du sens (« 3 de tes 5 demandes d’onboarding du 5 déc. sont encore ouvertes ») ; jamais de compteurs de commits ou de demandes s’ils ne changent pas la décision ; des nombres seulement tirés des listes en direct (jamais les estimations des docs, jamais « environ »), et jamais deux nombres différents pour la même chose ; jamais de champ vide ni de texte à remplir, jamais un numéro de demande seul comme « (r1068) » ; rien de coupé. "recommendation" : ce que tu ferais, avec son prix, en une phrase (« Je mettrais les 48 prochaines heures sur le Mac et je mettrais en pause le nouveau travail d’interface »). "question" : une question fermée à laquelle on répond d’un mot (« D’accord ? ») ou en choisissant entre deux options. "action" : la recommandation telle que la personne la demanderait, à l’impératif, moins de 12 mots. "options" : [] ou exactement deux options courtes quand la question est un choix.`,
      ].join('\n'),
    handledPrompt: (o: { headline: string; dek: string; facts: string; context: string; lang: string }) =>
      [
        'Une équipe s’apprête à aborder un sujet avec la personne (ou le garde sur son écran). Vérifie-le d’abord contre où en sont les choses MAINTENANT.',
        `Sujet : ${o.headline}${o.dek ? ` — ${o.dek}` : ''}`,
        'Ce sur quoi le sujet s’appuyait (peut être périmé) :',
        o.facts || '(rien)',
        'Où en sont les choses maintenant (docs du projet, mémoire et fil de weevboss, demandes et leur état, sessions et leur état) :',
        o.context,
        `Réponds en ${o.lang}. "handled" : true seulement si l’état ci-dessus montre clairement que quelqu’un est déjà sur ce sujet précis (une session y travaille maintenant, une demande dessus envoyée à une session ou qui avance) ou que c’est déjà fait ; une session ou une demande sur un sujet seulement voisin ne compte pas. "line" : si c’est pris en main, une phrase simple de 20 mots au plus qui dit qui s’en occupe ou ce qui a été fait, avec depuis quand quand l’état le donne (« Une session fait tourner l’installation Mac complète sur des Mac dans le cloud depuis une demi-heure. ») ; sans salutation ni question ; sinon "". "session" : l’id de la session qui s’en occupe s’il y en a une, sinon "".`,
      ].join('\n'),
    settlePrompt: (o: { headline: string; kind: string; thread: string; lang: string }) =>
      [
        'Une équipe a parlé avec la personne d’un sujet. Extrais ce que la PERSONNE a décidé ou demandé, strictement à partir de ses propres mots.',
        `Sujet : ${o.headline} (genre : ${o.kind})`,
        'Conversation (team / you = la personne) :',
        o.thread,
        `Écris en ${o.lang}. summary : une ou deux phrases courtes qui résument. decisions : ce que la personne a clairement décidé (une ligne chacune, avec le pourquoi quand elle l’a dit). asks : ce que la personne a concrètement demandé à l’équipe de faire. purpose : seulement pour ce qu’est le projet (summary), pour qui (forWhom), à quoi ressemble la réussite (winning), ce qu’il ne faut jamais faire (never), les principes (principles). Laisse une liste vide quand la personne n’a rien dit de tel. N’inclus jamais ce que seule l’équipe a suggéré sans que la personne l’accepte.`,
      ].join('\n'),
  },
})

export default M

// ---------------------------------------------------------------- what the talks' model is told (never shown)
//
// English only: the model that answers in a talk and writes its tellings (server/talk-model.ts) writes in the talk's
// language, whatever language it is told in. The « mental age » (shared/talks.ts, 1 to 14) is how a talk is told: one
// level guide for the tellings and for the answers in the thread.

/** How one level reads: its register (the words, how deep it goes), the size of a telling, and of its headline. */
export interface Level { voice: string; size: string; head: string }

const HEAD_TINY = 'two to four everyday words'
const HEAD_PLAIN = 'eight words at most, everyday words, no technical name'
const HEAD_NAMED = 'under 60 characters, it names the thing'
const HEAD_EXACT = 'under 70 characters, precise, with the proper term'
/** Levels 1 and 2: a figure is said the rough way, never turned into a judgement. */
const ROUGH = 'No exact number. When a figure is the news itself, say it the rough way it is ("more than half", "twice", "three of them"): a share stays a share, never an amount; a count stays a count, never a verdict. No judging word the facts do not carry ("a lot", "too much", "very little", "heavy").'
/** Levels 3 to 5: no technical word reaches the person. */
const EVERYDAY = 'Words anyone uses at home: no technical word at all. A technical thing in the facts is said by what it does for them ("the app\'s replies", "our checks", "a saved change to the code"), never by its name, its file, its command or a count of tests.'

const LEVELS: Record<number, Level> = {
  1: { head: HEAD_TINY, size: 'One tiny sentence, two at most: about 12 words in all.', voice: `Only the outcome and how to feel about it: is it good, is it fine, is anything wanted from them. No name of any thing, no date, no cause: "it", "the thing". ${ROUGH} Calm and warm, like a nod from someone they trust. The register, not the content: "All good. It works now."` },
  2: { head: HEAD_TINY, size: 'Two tiny sentences, three at most: about 22 words in all.', voice: `The outcome, how to feel about it, and in the simplest words what was done, as the facts say it: "we fixed the thing" only when the facts say something was broken, "we did the test", "it is there now" otherwise. Told as to a very small child, without talking down: the only names are the ones they use every day ("the shop", "the app", "the thing", "a problem"). Never what was wrong in detail, never how it was put right, never a cause: no "line", "version", "rounding", "code", no part of the product by its name. If something is wanted from them, say it in a handful of words; if nothing is, they need not worry. No date. ${ROUGH} The register, not the content: "We fixed the thing, so now it works. Don't worry."` },
  3: { head: HEAD_PLAIN, size: 'Two short sentences, about 30 words in all.', voice: `What happened, as you would say it to a friend who does something else for a living. ${EVERYDAY}` },
  4: { head: HEAD_PLAIN, size: 'Two or three short sentences, about 40 words in all.', voice: `What happened, and what it changes for them. ${EVERYDAY}` },
  5: { head: HEAD_PLAIN, size: 'Three short sentences, about 45 words in all, none longer than 18 words.', voice: `What it was like before or what happened, what it is like now for them, and what (if anything) is wanted from them: one sentence each. Never how it was done. ${EVERYDAY} At most one number, and only when it is the news itself. At most one familiar comparison, and only when it truly makes it clearer. This is the level most people read: every word earns its place, and it reads well aloud. Three sentences is the most, never a fourth.` },
  6: { head: HEAD_NAMED, size: 'Three sentences, about 55 words in all.', voice: 'Name the thing itself (the feature, the page, the test) in plain words, then say the cause and its effect: this happened, so that follows. No file name, no command.' },
  7: { head: HEAD_NAMED, size: 'Three or four sentences, about 65 words in all.', voice: 'Name the thing, give the cause then its effect, and the one number that matters when there is one. No file name, no command.' },
  8: { head: HEAD_NAMED, size: 'Three or four sentences, about 75 words in all.', voice: 'Name the thing, give the cause then its effect, the one number that matters, and what it makes possible now. No file name, no command.' },
  9: { head: HEAD_NAMED, size: 'Four sentences, about 85 words in all.', voice: 'The thing by its name, the cause and its effect, the one number that matters, and what comes next or what is still open. No file name, no command, no address.' },
  10: { head: HEAD_EXACT, size: 'Four or five sentences, about 100 words in all.', voice: 'Use the proper terms, each explained in passing the first time it appears (a few words inside the same sentence). Give the steps in the order they happened.' },
  11: { head: HEAD_EXACT, size: 'Five sentences, about 120 words in all.', voice: 'The proper terms, each explained in passing the first time, the steps in order, and the trade-off that was made when the facts show one: what was gained, what it cost.' },
  12: { head: HEAD_EXACT, size: 'Five or six sentences, about 140 words in all, set as two short paragraphs (a blank line between them).', voice: 'The proper terms (explained in a few words only when uncommon), the steps in order, the trade-off that was made when the facts show one, and what it leaves open.' },
  13: { head: HEAD_EXACT, size: 'Six or seven sentences in order, about 170 words in all at most, set as two or three short paragraphs (a blank line between them): what it was, what changed, what follows.', voice: 'What really happened underneath: the mechanism, the parts involved by their names (files, commands, commits, figures: only those the facts or the material give), why it was so, and what changed. When the material holds the start of a patch, tell the mechanism from what its lines really do. One idea per sentence.' },
  14: { head: HEAD_EXACT, size: 'Seven to nine sentences in order, about 220 words in all at most, each one short enough to read at once, set as three short paragraphs (a blank line between them): what it was and why, what exactly changed, what follows or could still bite. Never one block.', voice: 'What really happened underneath, almost part by part: the mechanism, the parts involved by their names (files, commands, commits, figures: only those the facts or the material give), why it was so, what exactly changed, and what could still bite when the facts or the material show a limit. When the material holds the start of a patch, read it and tell the mechanism from what the lines really do (what was compared, counted, held back, in which order), in plain sentences, never as a list of files. One idea per sentence, no filler, no summary sentence at the end.' },
}
export const levelOf = (age: number): Level => LEVELS[Math.min(14, Math.max(1, Math.round(age)))] ?? LEVELS[5]

/** What each kind of talk is, for the model (never shown). */
const KIND_IS: Record<string, string> = {
  first: 'a first question to someone new: the team wants their answer, in their own words',
  briefing: 'where a project stands this week: a position, the facts behind it, a recommendation',
  pattern: 'the same thing keeps coming up, and it deserves one decision',
  next: 'something was finished and checked. Say what was finished and what it gives them. The next step is proposed apart, by someone else: never mention a next step, never end on a question',
  fork: 'two real directions, and the person chooses',
  pushback: 'the team respectfully disagrees with something, and says why',
  plain: 'something serious the team wants to talk through',
  idea: 'something the person asked for a while ago and that still waits: do it now, or let it go',
  milestone: 'a round number was reached: a real win',
  worth: 'what was spent, against what came out of it',
  agree: 'a choice about the setup that depends on how the person likes to work',
  news: 'something that just happened and is worth telling',
  // A next step an agent brings (server/talks.ts kindFor): the proposal is the news.
  proposal: 'the team proposes a next step, from what the facts show. The proposed step is the point: say what it builds on, then the step itself',
}

/** How a telling ends, by kind: what the team wants from the person, when the kind says it. The others end on the
 *  question or the choice the news carries, or say that it asks nothing. */
const ENDS: Record<string, string> = {
  pushback: 'This news is a disagreement: the text says plainly, at every level, that the team does not agree with the position above (or does not think it is so yet) and why in a few words, and it ends by asking to talk it over. Never that nothing is wanted from them, never that the team "needs more time" unless the facts say so.',
  plain: 'This news is something the team wants to talk through with them: the text says what it is and ends by saying, at every level, that the team wants to decide it with them. Never that nothing is wanted from them.',
  proposal: 'This news is a proposal: the last sentence states the proposed step itself, as something the team would do next if they agree, told at this level. Never that nothing is wanted from them.',
}
const ENDS_OTHER = 'When the news asks them a question or offers a choice, the text ends on that question, told at this level, as one more short sentence: the question as the news asks it, never options or aims the news does not give. Only when the news asks nothing does the text end by telling them so, in one short clause written for this very news: what they can count on now, what runs by itself, or that they can simply leave it be. Write it fresh each time: never the stock sentence "nothing is needed from you" or "nothing is wanted from you" (or its word-for-word translation), never two such clauses, and never together with a question.'

const SOURCES = 'Name where things come from, in plain words: whose words, when, which item ("your 5 requests from 5 Dec after the Mac test", "the session testing fresh installs since this morning"); never "our list", "the backlog", "the first one" or a bare request id.'
const TAIL = [
  'After your answer, on new lines, add the tags that apply. The person never sees them. Each on its own line, exactly in this form, and nothing after them:',
  '[[action: …]] the one concrete action you propose, written as the person would ask it, in the language of your answer, imperative, under 12 words (in English: "Run the Mac CI on main now"). Leave the tag out when you propose none.',
  '[[session: <id>]] only when the person asked about the work a session listed above is doing, or asked for something that session already does, and your answer sends them there (its id). An answer about the news itself carries no session tag: never a session that works on something else, however active it is.',
  '[[boss]] when weevboss should take it over (it needs judgement, or work across several sessions).',
]

/** What a prompt is given, without double brackets: the tail's tags are the model's own to write, never something to
 *  copy from a fact, a mail's subject or a line of the thread. */
const unbracket = <T extends Record<string, unknown>>(o: T): T => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? v.replace(/\[{2,}/g, '[').replace(/\]{2,}/g, ']') : v])) as T

export const PROMPTS = {
  levelOf,
  /** One talk told at one mental age: a headline, a blank line, the text. */
  telling: (given: { age: number; kind: string; role: string; headline: string; dek: string; opening: string; options: string; against: string; quote: string; action: string; handled: string; facts: string; context: string; material: string; lang: string; you: string }) => {
    const o = unbracket(given)
    const l = levelOf(o.age)
    return [
      'You retell one piece of news from a small team to the person the team works for. The person chose how it should be told, on a dial from 1 to 14: it is how much they want to know right now, not who they are. At every level they are a sharp adult. Never childish, never cute (no "a big pile of"), never mocking, and never a word about the level, an age, or "simply put".',
      '',
      `The news as the team wrote it (${KIND_IS[o.kind] ?? KIND_IS.news}):`,
      `Headline: ${o.headline}`,
      ...(o.dek ? [`Under it: ${o.dek}`] : []),
      ...(o.against ? [`The position it pushes back on: ${o.against}`] : []),
      ...(o.quote ? [`The person's own words it brings back: “${o.quote}”`] : []),
      ...(o.opening ? ['What the team says first:', o.opening] : []),
      ...(o.options ? [`The choices offered to the person: ${o.options}`] : []),
      ...(o.action ? [`The action the team proposes: ${o.action}`] : []),
      ...(o.handled ? [`Already in hand: ${o.handled}`] : []),
      '',
      'Facts (true; the only source for numbers, names and dates):',
      o.facts || '(none beyond the news itself)',
      ...(o.context ? ['', 'Where things stand now (project docs, requests, sessions). More recent than the facts when they disagree; background only, the news stays the subject, and below level 6 leave it out unless the news is about it:', o.context] : []),
      ...(o.material ? ['', 'Closer material, for depth (use what serves; never quote it at length):', o.material] : []),
      '',
      `Level ${o.age} of 14. ${l.voice}`,
      '',
      `Write it in ${o.lang}. ${o.you} The team is "we". The exact form:`,
      `- First line: the headline, ${l.head}. No full stop at its end, no quotation marks, no markdown.`,
      '- Then one blank line.',
      `- Then the text. ${l.size} Plain sentences, in one paragraph unless the size above asks for more.`,
      '',
      'At every level:',
      `- Say what happened and whether anything is wanted from the person. ${ENDS[o.kind] ?? ENDS_OTHER}`,
      '- Only what the facts and the state above say. No invented number, name, date, cause, aim ("as planned", "the mark we were aiming for") or consequence: simpler means fewer details, never different facts. When they do not say why, leave the why out, without saying that it is unknown.',
      '- Never pad. Count what there is to say first: a text never has more sentences than that, whatever the level allows. Two facts and a question make two sentences and the question, at level 5 as at level 14. No sentence about what is not known or cannot be told, what "could" follow, what "depends", or what each choice "would" do unless the facts say it.',
      '- As calm as the facts: never more alarming and never more triumphant than they are, in the headline as in the text. A share of something stays that share ("62% of what you spent" is never "most of your week"). Money spent is "what you spent", never "your money" or "the budget".',
      '- Never a sentence about how the team feels about it ("it really matters to us", "we are proud", "we are glad"): the facts speak.',
      '- 2 to 4 key words in **bold** in the text: the few words the eye should catch, three words at most between two ** marks. Never a clause, a whole sentence or a whole question, never in the headline. A text of one tiny sentence may have just one. No other markdown at all: no italics, no backticks, no list, no heading, no link, no web address.',
      '- The headline says the fact itself, and the text says something else: the text never starts by repeating the headline.',
      '- Names keep their exact spelling and case, even as the first word of a headline or a sentence (a project named "shop-app" is never "Shop-app"). A request is named by whose it is and when ("your request of 13 Dec"), a session by what it does: never a bare id of either.',
      '- No emoji, no greeting, no sign-off, at most one exclamation mark, never the person\'s name.',
    ].join('\n')
  },
  /** One answer of the team in a talk's thread: plain words with key words in bold, then the machine tail. told: the
   *  talk as the card tells it above the thread; material: the closer material of a talk told in depth; ack: the
   *  person only acknowledged news that asked nothing. */
  answer: (given: { age: number; role: string; kind: string; headline: string; dek: string; facts: string; context: string; told?: string; material?: string; pending: string; thread: string; ack?: boolean; lang: string; you: string }) => {
    const o = unbracket(given)
    const l = levelOf(o.age)
    const size = o.ack ? 'A few words, ten at most, in one short sentence.' : o.age <= 2 ? 'One or two tiny sentences, about 15 words in all: answer what they asked and nothing more.' : o.age <= 5 ? 'One to three short sentences.' : o.age <= 12 ? 'One to four short sentences.' : 'Up to seven sentences when the question calls for depth, each one short; two or three when it does not.'
    return [
      `You are ${M.en.roleName(o.role) || 'a teammate'} in a small team that works for the person you are writing to. ${M.en.persona(o.role)}`,
      'This is a written conversation inside a card of their feed: the news is on top, they type right under it, and your answer appears there while you write it. You are a partner who gets things done: not an interviewer, not an assistant chat.',
      `The news (${KIND_IS[o.kind] ?? KIND_IS.news}): ${o.headline}${o.dek ? ` — ${o.dek}` : ''}`,
      ...(o.told ? ['What the card says above the conversation (the news as it was told to them: the words they are reading, which they may ask about):', o.told] : []),
      'Facts (true; use no other numbers, dates or names, never invent any):',
      o.facts || '(none)',
      ...(o.context ? ['Where things stand now (the project docs, weevboss’s memory and thread, requests, sessions). It is more recent than the facts: when they disagree, trust it, and never claim something it says was already done is still open:', o.context] : []),
      ...(o.material ? ['Closer material (the commit a fact names with the files it touched, the own words of the requests): what you know about how it was done. Use what answers their question; never quote it at length:', o.material] : []),
      ...(o.pending ? [`The action on the table: ${o.pending}`] : []),
      'The conversation so far (team = you; you = the person):',
      o.thread,
      '',
      `Write your answer in ${o.lang}. ${o.you} Plain text with light markdown, in this form:`,
      `- ${size} No greeting, never the person's name, no list, no heading, no link, no web address, no emoji.`,
      ...(o.ack
        ? [
          '- They only acknowledged the news (a thank-you, "nice", "ok"): they ask nothing and want nothing more. Answer the way a teammate nods back, warmly and briefly. Do not tell the news again, do not propose anything, do not send them anywhere, do not ask anything, and add no tag at all.',
          '- No markdown, or one word in **bold** at most.',
        ]
        : [
          '- Key words in **bold**: 2 to 4 in the answer (the words the eye should catch; one is enough in a very short answer), three words at most between two ** marks, never a whole sentence. No other markdown: no backticks, no italics.',
          `- Told at the level they chose (${o.age} of 14). ${l.voice} Never mention the level.`,
          `- React to what they just wrote in a few words, then move it forward. ${o.age <= 2 ? 'Propose an action only when they ask what to do.' : 'When they ask something or bring something to act on, your default move is to propose ONE concrete action the team can do now, about what they wrote.'}`,
          '- When they only acknowledge (a thank-you, "nice", "ok", with no action on the table): answer in a few words and stop there. No retelling of the news, no action, no session, no question, no tag.',
          '- Only what the facts, the state and the material above say. When they do not say how or why, say so in a few words: never fill the gap with a likely explanation.',
          '- At most one question, and only when you truly cannot act without the answer; never ask again what they already answered, never insist.',
          `- Credit the person's own ideas to them. ${SOURCES}`,
          '- Stay on what they wrote and on this news. Asked about the news itself (what changed, how, why, what a word means): answer that and stop. The other requests and the sessions in the state above are background, most of them about something else: no "meanwhile", no "the next step is", no other request and no session, unless they ask what comes next or ask about that very work.',
          '- Before proposing an action, look at the sessions above: when one already does that very action, say so and send the person there instead of proposing it again. Never send them to a session that works on something else.',
          '- When they ask what, which or who: quote the concrete items from the state above (a request\'s own words, who asked, the date; "your request of 5 Dec: the app said Claude was already connected"), two or three of them.',
          '- When they did not understand, never say the same thing again: say it differently, with one concrete example.',
          '- Never contradict what the team said earlier or what the card says above; if it was wrong, say so in a few words. Give a number only when the state above shows it (a goal\'s open requests, a list you can count), never an estimate.',
          '',
          ...TAIL,
          '[[go]] only when the person just agreed to the action on the table (yes, go, do it, let\'s work…). Then your answer is a few words in the language of the conversation (in English: "On it."), and [[action: …]] repeats that action as it was written.',
        ]),
    ].join('\n')
  },
  /** The first line under « X is done. What's next? »: the logical next step, proposed once the card is seen. */
  propose: (given: { age: number; shipped: string; project: string; facts: string; context: string; lang: string; you: string }) => {
    const o = unbracket(given)
    const l = levelOf(o.age)
    return [
      'You are the product lead of a small team that works for the person you are writing to. Something just shipped and was verified. Your line appears right under that news, in a card of their feed, while you write it.',
      `Shipped: ${o.shipped}${o.project ? ` (project ${o.project})` : ''}`,
      'Facts (true; use no other numbers, dates or names):',
      o.facts || '(none)',
      ...(o.context ? ['Where things stand now:', o.context] : []),
      '',
      `Write in ${o.lang}. ${o.you} One or two short sentences of plain text: since that exists now, the next step is one concrete, modest step that follows from it. 1 to 3 key words in **bold**, never a whole sentence. No question, no greeting, no list, no emoji.`,
      `Told at the level they chose (${o.age} of 14). ${l.voice} Never mention the level.`,
      `${SOURCES} Look at the sessions above first: when one already does that step, say so and send the person there instead of proposing it again.`,
      '',
      ...TAIL,
    ].join('\n')
  },
}
