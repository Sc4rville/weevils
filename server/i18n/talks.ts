// Talks (server/talks.ts, docs/talks.md): the cards' headlines and deks, the team's opening lines, the options, the
// recap's place names, and what the model is told in the room. Plain words, friendly, never alarming.
import { defineMessages } from '../i18n.ts'

const n = (k: number) => String(k)

export default defineMessages({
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
    briefingDek: (goal: string) => `Against your goal: “${goal}”`,
    briefingCommits: (k: number): string => (k === 1 ? 'commit this week' : 'commits this week'),
    briefingDone: (k: number): string => (k === 1 ? 'request done' : 'requests done'),
    briefingOpen: (o: { project: string; goal: string; commits?: number; done?: number }) => [
      `Here's the big picture on ${o.project}.`,
      `The goal you set: ${o.goal}.`,
      ...(o.commits !== undefined || o.done !== undefined
        ? [`This week: ${[o.commits !== undefined ? `${n(o.commits)} ${o.commits === 1 ? 'commit' : 'commits'}` : '', o.done ? `${n(o.done)} ${o.done === 1 ? 'request' : 'requests'} done` : ''].filter(Boolean).join(', ')}.`]
        : []),
      'What do you think decides the next stretch?',
    ].join('\n'),

    // ---- pattern
    patternAsksHead: (k: number) => `${n(k)} requests say the same thing`,
    patternAsksDek: (sample: string) => `“${sample}” Answer them once, or build something for it?`,
    patternAsksPile: 'requests',
    patternAsksOpen: (k: number, sample: string) => [`${n(k)} of your open requests circle the same thing: “${sample}”`, 'Do we handle them one by one, or turn this into a system?'].join('\n'),
    patternAutoHead: (title: string, k: number) => `“${title}” stumbled ${n(k)} times this week`,
    patternAutoDek: 'Fix it, change it, or let it rest?',
    patternAutoPile: 'runs that stumbled',
    patternAutoOpen: (title: string, k: number, note: string) => [`“${title}” didn't get through ${n(k)} times this week.`, ...(note ? [`Last time it said: ${note}`] : []), 'Do we fix it, change what it does, or let it rest?'].join('\n'),
    patternMailHead: (k: number, subject: string) => `${n(k)} messages about “${subject}”`,
    patternMailDek: 'Do we answer them, or build a system for it?',
    patternMailPile: 'messages',
    patternMailOpen: (k: number, subject: string) => [`${n(k)} messages came in about “${subject}”.`, 'Do we answer them one by one, or build something that handles them?'].join('\n'),
    optAnswerOnce: 'Answer them once',
    optBuildSystem: 'Build a system for it',
    optFixIt: 'Fix it',
    optLetRest: 'Let it rest',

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
    optKeepWhere: 'Keep work where I start it',
    optKeepWhereRule: 'Work runs on the machine where the person starts it; never move it on your own.',
    optAskEach: 'Ask me each time',
    optAskEachRule: 'Ask the person which machine should run heavy work, each time.',

    // ---- brought by an agent
    plainHead: 'We need to talk.',
    agentOpenAsk: 'What do you think?',

    // ---- the room
    fallbackLine: "I didn't catch my thoughts in time. Say that again, or tell me more?",
    choseLine: (label: string) => `${label}. Done, and written down so nobody asks again.`,
    forkChoseLine: (label: string) => `${label} it is. I'm writing it in the decision log.`,
    settledLine: 'Got it. Here is what I wrote down.',
    nothingToWrite: 'Nothing to write down this time.',
    savedSummary: (k: number): string => (k ? 'Saved what you said.' : 'Nothing needed writing.'),

    // ---- where outcomes go (TalkOutcome.written)
    placeDecisions: (project: string) => (project ? `${project} · decision log` : 'decision log'),
    placePurpose: (project: string) => (project ? `${project} · purpose` : 'your purpose notes'),
    placeRequests: 'your requests',
    placeNotes: "weevboss's notes",
    placeSettings: 'settings',

    // ---- refusals (the command prints them)
    refusedOpen: (k: number) => `Already ${n(k)} open talks: bring it once one is settled.`,
    refusedPlain: 'There is already a "we need to talk" open: one at a time.',
    refusedGap: 'A talk came in less than a day ago: bring it tomorrow.',
    refusedSeen: 'That topic was already raised recently.',
    refusedQuiet: 'That project has been quiet: talks are only about what is moving.',
    refusedCooldown: 'A talk like this one came recently for that project.',
    refusedEmpty: 'A talk needs a headline.',
    refusedSetting: (key: string) => `Not a setting a talk can change: ${key}`,
    notFound: 'This talk is not here anymore.',
    localOnly: 'Only from this machine.',
    personOnly: 'Only you can say this, from the app.',
    doNowSaid: (quote: string) => `Let's do it now: “${quote}”`,
    doNowBrief: (id: string) => `From a talk in For you: the person chose to do their own request ${id} now. Handle it as that request (link the session with weevils ask link ${id}).`,
    notOpen: 'This talk is already settled.',
    emptyLine: 'Say something first.',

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
    roomPrompt: (o: { role: string; persona: string; headline: string; facts: string; docs: string; thread: string; lang: string }) =>
      [
        `You are ${o.role} in a small team that works for the person you are talking to. ${o.persona}`,
        'This is a live spoken conversation (it is read aloud), a brainstorm between partners, not a chat with an assistant.',
        `Topic: ${o.headline}`,
        'Facts you may use (they are true; use no other numbers, dates or names, and never invent any):',
        o.facts || '(none)',
        ...(o.docs ? ['What the project documents say:', o.docs] : []),
        'The conversation so far (team = you; you = the person):',
        o.thread,
        `Answer as the team, in ${o.lang}: one to three short spoken sentences, no lists, no markdown, no greeting. React to what the person just said, add one real thought of your own, and end with one question that moves the topic forward. If the person's idea is theirs, say so: never present it as yours.`,
        'Reply with the line only.',
      ].join('\n'),
    nextPrompt: (o: { shipped: string; project: string; facts: string; docs: string; lang: string }) =>
      [
        'You are the product lead of a small team that works for the person. Something just shipped and was verified.',
        `Shipped: ${o.shipped}${o.project ? ` (project ${o.project})` : ''}`,
        'Facts (true; use no other numbers, dates or names):',
        o.facts || '(none)',
        ...(o.docs ? ['What the project documents say:', o.docs] : []),
        `In ${o.lang}, one or two short spoken sentences: "Since that exists now, the logical next step is …" with one concrete, modest next step that follows from it, then ask what they think. No lists, no markdown. Reply with the line only.`,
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
    briefingDek: (goal: string) => `Face à ton objectif : « ${goal} »`,
    briefingCommits: (k: number): string => (k === 1 ? 'commit cette semaine' : 'commits cette semaine'),
    briefingDone: (k: number): string => (k === 1 ? 'demande faite' : 'demandes faites'),
    briefingOpen: (o: { project: string; goal: string; commits?: number; done?: number }) => [
      `Voici la vue d’ensemble sur ${o.project}.`,
      `L’objectif que tu as fixé : ${o.goal}.`,
      ...(o.commits !== undefined || o.done !== undefined
        ? [`Cette semaine : ${[o.commits !== undefined ? `${n(o.commits)} ${o.commits === 1 ? 'commit' : 'commits'}` : '', o.done ? `${n(o.done)} ${o.done === 1 ? 'demande faite' : 'demandes faites'}` : ''].filter(Boolean).join(', ')}.`]
        : []),
      'Selon toi, qu’est-ce qui décide de la suite ?',
    ].join('\n'),

    patternAsksHead: (k: number) => `${n(k)} demandes disent la même chose`,
    patternAsksDek: (sample: string) => `« ${sample} » On y répond une fois, ou on construit quelque chose ?`,
    patternAsksPile: 'demandes',
    patternAsksOpen: (k: number, sample: string) => [`${n(k)} de tes demandes ouvertes tournent autour de la même chose : « ${sample} »`, 'On les traite une par une, ou on en fait un système ?'].join('\n'),
    patternAutoHead: (title: string, k: number) => `« ${title} » a trébuché ${n(k)} fois cette semaine`,
    patternAutoDek: 'On la répare, on la change, ou on la laisse reposer ?',
    patternAutoPile: 'passages qui ont trébuché',
    patternAutoOpen: (title: string, k: number, note: string) => [`« ${title} » n’est pas allée au bout ${n(k)} fois cette semaine.`, ...(note ? [`La dernière fois, elle a dit : ${note}`] : []), 'On la répare, on change ce qu’elle fait, ou on la laisse reposer ?'].join('\n'),
    patternMailHead: (k: number, subject: string) => `${n(k)} messages sur « ${subject} »`,
    patternMailDek: 'On y répond, ou on construit un système pour ça ?',
    patternMailPile: 'messages',
    patternMailOpen: (k: number, subject: string) => [`${n(k)} messages sont arrivés sur « ${subject} ».`, 'On répond un par un, ou on construit quelque chose qui s’en charge ?'].join('\n'),
    optAnswerOnce: 'Y répondre une fois',
    optBuildSystem: 'En faire un système',
    optFixIt: 'La réparer',
    optLetRest: 'La laisser reposer',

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
    optKeepWhere: 'Garder le travail là où je le lance',
    optKeepWhereRule: 'Le travail tourne sur la machine où la personne le lance ; ne jamais le déplacer de toi-même.',
    optAskEach: 'Me demander à chaque fois',
    optAskEachRule: 'Demander à la personne quelle machine doit faire le travail lourd, à chaque fois.',

    plainHead: 'Il faut qu’on parle.',
    agentOpenAsk: 'Qu’est-ce que tu en penses ?',

    fallbackLine: 'Je n’ai pas rassemblé mes idées à temps. Tu peux redire, ou m’en dire plus ?',
    choseLine: (label: string) => `${label}. C’est fait, et noté pour que personne ne redemande.`,
    forkChoseLine: (label: string) => `Va pour ${label}. Je l’écris dans le journal des décisions.`,
    settledLine: 'Compris. Voici ce que j’ai noté.',
    nothingToWrite: 'Rien à noter cette fois.',
    savedSummary: (k: number): string => (k ? 'Ce que tu as dit est noté.' : 'Rien à noter.'),

    placeDecisions: (project: string) => (project ? `${project} · journal des décisions` : 'journal des décisions'),
    placePurpose: (project: string) => (project ? `${project} · raison d’être` : 'tes notes de raison d’être'),
    placeRequests: 'tes demandes',
    placeNotes: 'les notes de weevboss',
    placeSettings: 'réglages',

    refusedOpen: (k: number) => `Déjà ${n(k)} conversations ouvertes : apporte-la quand l’une sera réglée.`,
    refusedPlain: 'Il y a déjà un « il faut qu’on parle » ouvert : un à la fois.',
    refusedGap: 'Une conversation est arrivée il y a moins d’un jour : apporte-la demain.',
    refusedSeen: 'Ce sujet a déjà été abordé récemment.',
    refusedQuiet: 'Ce projet est calme en ce moment : les conversations ne parlent que de ce qui bouge.',
    refusedCooldown: 'Une conversation de ce genre est venue récemment pour ce projet.',
    refusedEmpty: 'Une conversation a besoin d’un titre.',
    refusedSetting: (key: string) => `Ce n’est pas un réglage qu’une conversation peut changer : ${key}`,
    notFound: 'Cette conversation n’est plus là.',
    localOnly: 'Seulement depuis cette machine.',
    personOnly: 'Toi seul peux dire ça, depuis l’app.',
    doNowSaid: (quote: string) => `On le fait maintenant : « ${quote} »`,
    doNowBrief: (id: string) => `Depuis une conversation dans Pour toi : la personne a choisi de faire maintenant sa propre demande ${id}. Traite-la comme cette demande (relie la session avec weevils ask link ${id}).`,
    notOpen: 'Cette conversation est déjà réglée.',
    emptyLine: 'Dis quelque chose d’abord.',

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
    roomPrompt: (o: { role: string; persona: string; headline: string; facts: string; docs: string; thread: string; lang: string }) =>
      [
        `Tu es ${o.role} dans une petite équipe qui travaille pour la personne à qui tu parles. ${o.persona}`,
        'C’est une conversation orale en direct (lue à voix haute), un brainstorm entre partenaires, pas un chat avec un assistant.',
        `Sujet : ${o.headline}`,
        'Faits utilisables (ils sont vrais ; n’utilise aucun autre nombre, date ou nom, n’en invente jamais) :',
        o.facts || '(aucun)',
        ...(o.docs ? ['Ce que disent les documents du projet :', o.docs] : []),
        'La conversation jusqu’ici (team = toi ; you = la personne) :',
        o.thread,
        `Réponds en tant qu’équipe, en ${o.lang} : une à trois phrases orales courtes, sans liste, sans markdown, sans salutation. Réagis à ce que la personne vient de dire, ajoute une vraie idée à toi, et termine par une question qui fait avancer le sujet. Si l’idée vient de la personne, dis-le : ne la présente jamais comme la tienne.`,
        'Réponds seulement par la réplique.',
      ].join('\n'),
    nextPrompt: (o: { shipped: string; project: string; facts: string; docs: string; lang: string }) =>
      [
        'Tu es le responsable produit d’une petite équipe qui travaille pour la personne. Quelque chose vient d’être livré et vérifié.',
        `Livré : ${o.shipped}${o.project ? ` (projet ${o.project})` : ''}`,
        'Faits (vrais ; n’utilise aucun autre nombre, date ou nom) :',
        o.facts || '(aucun)',
        ...(o.docs ? ['Ce que disent les documents du projet :', o.docs] : []),
        `En ${o.lang}, une ou deux phrases orales courtes : « Maintenant que ça existe, la suite logique, c’est … » avec une étape suivante concrète et modeste qui en découle, puis demande ce qu’elle en pense. Sans liste, sans markdown. Réponds seulement par la réplique.`,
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
