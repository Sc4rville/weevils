// The onboarding journey's own lines (server/journey.ts, said by server/setup.ts in weevboss's name): the hello's pass
// (three steps to put the person's work in order: Claude, their conversations, their projects), the question of what
// they mostly want, then the next steps and the real features to try, one at a time, each with what it brings and a
// tap that does it. Short, concrete, one idea each; actions as links in the sentence (never buttons). `[[win]]**…**`
// marks a real win (confetti once). Asked 2026-12-04 (r961–r965): pedagogical, short, upbeat, never « make a website ».
import { defineMessages } from '../i18n.ts'

const n = (k: number, one: string, many: string) => `${k} ${k > 1 ? many : one}`
/** Up to three names, « (a, b and c) », or « (a, b, c…) » when there are more. */
const named = (names: string[], count: number, and: string) => {
  const shown = names.slice(0, 3)
  if (!shown.length) return ''
  return ` (${shown.length < count ? `${shown.join(', ')}…` : shown.length > 1 ? `${shown.slice(0, -1).join(', ')} ${and} ${shown.at(-1)}` : shown[0]})`
}

export default defineMessages({
  fr: {
    // ---- the pass, in the hello (Setup.welcome, greeting)
    passIntro: (where: string, projects: number, names: string[], convs: number, oldest: string): string =>
      `Sur ${where}, je vois ${[projects ? `**${n(projects, 'projet', 'projets')}**${named(names, projects, 'et')}` : '', convs ? `**${n(convs, 'conversation', 'conversations')}** avec tes agents${oldest ? `, depuis ${oldest}` : ''}` : ''].filter(Boolean).join(' et ')}. Je te propose de tout ranger ici en **3 étapes**, 5 minutes : ensuite tu reprends n’importe lequel de ces travaux, d’ici ou de ton téléphone, et plus rien ne se perd.`,
    passBlank: (where: string): string => `Sur ${where}, on part de zéro : **3 étapes**, 3 minutes, et tes agents bossent pour toi, d’ici ou de ton téléphone.`,
    passFree: 'Tu peux sauter une étape ou m’écrire autre chose à tout moment.',
    step1Claude: (url: string, chatgpt: boolean): string =>
      `**Étape 1 sur 3 : connecter Claude.** C’est ton abonnement Claude qui fait bosser tes agents ; weevils ne voit jamais ton mot de passe.\n1. Ouvre [la page de connexion de Claude](${url}) et accepte.\n2. Claude affiche un code : copie-le en entier.\n3. Colle-le ici, dans la case en bas.\n\nPas d’abonnement Pro ou Max ? [Choisis une offre](https://claude.com/pricing), puis reviens.${chatgpt ? ' Plutôt ChatGPT ? [Connecte-le](/#do=codex) à la place.' : ''}`,
    step1ClaudeSoon: '**Étape 1 sur 3 : connecter Claude**, une seule fois : le lien arrive juste en dessous.',
    step1ClaudeInstall: (where: string): string => `**Étape 1 sur 3 : connecter Claude.** J’installe d’abord Claude Code sur ${where}, une minute, puis le lien de connexion suit.`,
    step1Codex: '**Étape 1 sur 3 : connecter ChatGPT**, par Codex : le code arrive juste en dessous.',
    step1Done: (name: string): string => `**Étape 1 sur 3 : ${name}** ✓ déjà connecté, il vient de me répondre.`,
    verifying: 'Merci, je vérifie avec Claude…',
    // ---- milestones: the win, what it opens, one example
    wonBrain: (name: string): string => `[[win]]**${name} est connecté** ✓ Il vient de me répondre : tes agents peuvent bosser.`,
    wonBrainJob: (name: string): string => `[[win]]**${name} est connecté** ✓ Je lance ce que tu m’as demandé.`,
    wonPhone: '[[win]]**weevils est sur ton téléphone** : tes agents dans ta poche, tu demandes et tu réponds de partout. Essaie : [qu’est-ce que font mes agents ?](/#do=try.status)',
    wonPush: '[[win]]**Notifications activées** : je te préviens dès qu’un agent a fini ou a besoin de toi. Essaie : [préviens-moi quand un petit travail d’une minute est fini](/#do=try.ping)',
    wonRecap: 'Tu peux reprendre n’importe laquelle : [sur quoi je travaillais ces derniers temps ?](/#do=try.recap)',
    wonMachine: (name: string): string => `Essaie : [qu’est-ce que je peux lancer sur ${name} ?](/#do=try.machine)`,
    // ---- the question, once Claude answers
    question: 'Qu’est-ce que tu veux surtout faire avec weevils ? Dis-le en une phrase, ou choisis : [reprendre mes projets](/#do=want.projects) · [piloter mes agents depuis mon téléphone](/#do=want.phone) · [les faire tourner jour et nuit](/#do=want.always).',
    want_projects: 'Compris : on range tes conversations et tes projets, et tu reprends là où tu en étais.',
    want_phone: 'Compris : on range l’essentiel en deux minutes, puis je te mets weevils dans la poche.',
    want_always: 'Compris : on range l’essentiel, puis je te montre comment tes agents tournent jour et nuit.',
    // ---- step 2, the conversations
    convsChoose: (where: string, total: number, recent: number, since: string, sinceCount: number): string =>
      `**Étape 2 sur 3 : tes conversations.** J’en trouve **${total}** sur ${where} (Claude Code et Codex) ; celles du dernier mois sont déjà là (${recent}). Je ramène les autres ? Je les garde chiffrées sur ton GitHub : tu les retrouves sur n’importe quelle machine, même si tu changes d’abonnement.\n\n[Toutes](/#do=convs.all) · [depuis ${since}](/#do=convs.since) (${sinceCount}) · [seulement certains sujets](/#do=convs.topics) · [juste le dernier mois](/#do=convs.recent)`,
    convsAllIn: (total: number): string => `**Étape 2 sur 3 : tes conversations.** ${total > 1 ? `Tes ${total} conversations sont` : 'Ta conversation est'} déjà dans weevils ✓`,
    convsGo: (k: number): string => `C’est parti : je ramène ${k > 1 ? `tes ${k} conversations` : 'ta conversation'}. Continue pendant ce temps, je te dis quand c’est fait.`,
    convsGoSince: (since: string, k: number): string => `C’est parti : je ramène tes conversations depuis ${since} (${k}). Continue pendant ce temps, je te dis quand c’est fait.`,
    convsTopicsAsk: 'Lesquels ? Écris-moi quelques mots, par exemple : boutique, facturation.',
    convsGoTopics: (topics: string): string => `C’est parti : je ramène les conversations qui parlent de ${topics}. Je te dis quand c’est fait.`,
    convsRecent: 'D’accord : je garde le dernier mois. Les autres restent sur ta machine, tu me les demandes quand tu veux.',
    convsDone: (k: number): string => (k ? `C’est fait : **${n(k, 'conversation de plus', 'conversations de plus')}** dans weevils.` : 'C’est fait : rien de plus à ramener, tout était déjà là.'),
    keepGithub: 'Pour les garder sur ton GitHub, [connecte-le](/#do=github) : un code à copier, rien d’autre à taper. Pas de compte ? Il se crée en une minute sur la même page.',
    // ---- step 3, the projects
    reposAsk: (total: number, missing: number, unsaved: number): string =>
      `**Étape 3 sur 3 : tes projets.** Sur ${total > 1 ? `tes ${total} projets` : 'ton projet'}, ${[missing ? `${n(missing, 'n’a pas', 'n’ont pas')} de dépôt GitHub` : '', unsaved ? `${n(unsaved, 'a', 'ont')} du travail pas encore sauvegardé` : ''].filter(Boolean).join(' et ')}. Je peux les ranger : un dépôt privé pour chacun, le travail en cours enregistré. Rien n’est rendu public.\n\n[Range-les](/#do=repos.tidy) · [montre-moi d’abord la liste](/#do=repos.list) · [passer](/#do=repos.skip)`,
    reposAllGood: (total: number): string => `**Étape 3 sur 3 : tes projets.** ${total > 1 ? `Tes ${total} projets sont` : 'Ton projet est'} déjà sur ton GitHub, tout est sauvegardé ✓`,
    reposNone: '**Étape 3 sur 3 : tes projets.** Pas encore de projet : le premier aura son dépôt privé sur ton GitHub, dès sa création.',
    reposList: (lines: string): string => `${lines}\n\n[Range-les](/#do=repos.tidy) · [passer](/#do=repos.skip)`,
    repoLine: (name: string, missing: boolean): string => `- **${name}** : ${missing ? 'pas de dépôt GitHub' : 'du travail pas encore sauvegardé'}`,
    tidyAsk: 'Range mes projets : un dépôt GitHub privé pour chacun, et le travail en cours sauvegardé.',
    reposGo: 'Je m’y mets : un agent range tout ça, en privé. Tu peux suivre sa session, et je te dis quand c’est fini.',
    reposNeedGithub: 'Pour ça, il me faut ton GitHub : [connecte-le](/#do=github), je range dès que c’est fait.',
    reposSkip: 'D’accord, je n’y touche pas.',
    passDone: '[[win]]**L’essentiel est en place** ✓ Écris-moi ce que tu veux faire, sur n’importe lequel de tes projets.',
    // ---- the next steps, one at a time
    tourOffer: 'Ou d’abord, [un tour d’une minute](/#do=tour) de l’app.',
    offer_tour: 'Envie de voir où est quoi ? [Un tour d’une minute](/#do=tour) de l’app.',
    offer_github: 'Prochaine étape, [connecte ton GitHub](/#do=github) : tes conversations y sont gardées, à toi pour de bon, et tes agents y rangent ton code.',
    offer_phone: 'Ensuite, ton téléphone : tu lances un travail dans le train, tu réponds à un agent depuis le canapé. [Mets weevils sur ton téléphone](/#do=phone) : un QR code à scanner, 30 secondes.',
    offer_push: 'Prochaine étape, [active les notifications](/#do=push) : je te préviens dès qu’un agent a fini ou t’attend, même app fermée.',
    offer_computer: 'Un autre ordinateur ? [Ajoute-le](/#do=computer) : ses projets et ses conversations arrivent ici, et tes agents vont sur la machine la plus libre.',
    // ---- the real features to try, one per calm moment: each leaves a trace of the person's own
    offer_side: 'Une question sans encombrer ce fil ? [Ouvre une discussion à côté](/#do=side) : elle s’ouvre à droite, ce fil reste propre.',
    offer_asks: 'Tout ce que tu me demandes est noté, qui s’en occupe et où ça en est : rien ne se perd, même un message envoyé dans le métro. Essaie : [qu’est-ce que je t’ai demandé, et où ça en est ?](/#do=try.asks)',
    offer_auto: 'Je peux aussi travailler tout seul, à heure fixe. Essaie : [chaque matin, fais-moi le point de mes projets en 3 lignes](/#do=try.morning)',
    offer_foryou: '[Pour toi](/#foryou), c’est ce que tes agents ont fait, en images et en deux lignes. Jette un œil après ton premier travail.',
    offer_move: (name: string): string => `Une session lourde ralentit ta machine ? Envoie-la sur ${name} : elle continue là-bas, avec toute sa conversation. Essaie : [envoie ma dernière session sur ${name}](/#do=try.move)`,
    offer_account: 'Deux comptes Claude ? [Ajoute le second](/#do=account) : quand l’un atteint sa limite, je passe sur l’autre tout seul et la session continue.',
    sideClassic: 'Les discussions à côté vivent dans la nouvelle interface : [ouvre-la](/?ui=next), puis touche la bulle avec un + à côté de mon fil.',
    // ---- the examples, as the person's own words
    try_notes: 'Fais-moi une petite app de notes',
    try_recap: 'Sur quoi je travaillais ces derniers temps ?',
    try_status: 'Qu’est-ce que font mes agents ?',
    try_ping: 'Préviens-moi sur mon téléphone quand un petit travail d’une minute est fini',
    try_machine: 'Qu’est-ce que je peux lancer sur ma nouvelle machine ?',
    try_asks: 'Qu’est-ce que je t’ai demandé, et où ça en est ?',
    try_morning: 'Chaque matin, fais-moi le point de mes projets en 3 lignes',
    try_move: 'Envoie ma dernière session sur mon autre machine',
    // ---- the tour
    tourDone: 'Voilà, tu connais les lieux.',
    tourEnd: 'Écris-moi ce que tu veux faire, sur n’importe lequel de tes projets.',
    tourSkip: 'Pas de souci : demande-moi le tour quand tu veux.',
    tourClassic: 'Le tour guidé vit dans la nouvelle interface : [ouvre-la](/?ui=next), puis touche « un tour d’une minute » dans mon fil.',
  },
  en: {
    passIntro: (where: string, projects: number, names: string[], convs: number, oldest: string): string =>
      `On ${where}, I can see ${[projects ? `**${n(projects, 'project', 'projects')}**${named(names, projects, 'and')}` : '', convs ? `**${n(convs, 'conversation', 'conversations')}** with your agents${oldest ? `, going back to ${oldest}` : ''}` : ''].filter(Boolean).join(' and ')}. Let me put it all in order here, in **3 steps**, 5 minutes: then you can pick any of this work back up, from here or from your phone, and nothing gets lost again.`,
    passBlank: (where: string): string => `On ${where}, we start from scratch: **3 steps**, 3 minutes, and your agents work for you, from here or from your phone.`,
    passFree: 'You can skip a step or write me something else at any time.',
    step1Claude: (url: string, chatgpt: boolean): string =>
      `**Step 1 of 3: connect Claude.** Your Claude subscription is what makes your agents work; weevils never sees your password.\n1. Open [Claude’s sign-in page](${url}) and accept.\n2. Claude shows a code: copy all of it.\n3. Paste it here, in the box below.\n\nNo Pro or Max plan? [Pick one](https://claude.com/pricing), then come back.${chatgpt ? ' ChatGPT instead? [Connect it](/#do=codex) instead.' : ''}`,
    step1ClaudeSoon: '**Step 1 of 3: connect Claude**, just once: the link comes right below.',
    step1ClaudeInstall: (where: string): string => `**Step 1 of 3: connect Claude.** First I’m installing Claude Code on ${where}, one minute, then the sign-in link follows.`,
    step1Codex: '**Step 1 of 3: connect ChatGPT**, through Codex: the code comes right below.',
    step1Done: (name: string): string => `**Step 1 of 3: ${name}** ✓ already connected, it just answered me.`,
    verifying: 'Thanks, checking with Claude…',
    wonBrain: (name: string): string => `[[win]]**${name} is connected** ✓ It just answered me: your agents can work now.`,
    wonBrainJob: (name: string): string => `[[win]]**${name} is connected** ✓ I’m starting what you asked.`,
    wonPhone: '[[win]]**weevils is on your phone**: your agents in your pocket, ask and answer from anywhere. Try it: [what are my agents up to?](/#do=try.status)',
    wonPush: '[[win]]**Notifications are on**: I’ll tell you the moment an agent finishes or needs you. Try it: [ping me when a one-minute job is done](/#do=try.ping)',
    wonRecap: 'You can pick any of them up: [what was I working on lately?](/#do=try.recap)',
    wonMachine: (name: string): string => `Try it: [what can I run on ${name}?](/#do=try.machine)`,
    question: 'What do you mostly want to do with weevils? Say it in a sentence, or pick: [pick my projects back up](/#do=want.projects) · [drive my agents from my phone](/#do=want.phone) · [keep them running day and night](/#do=want.always).',
    want_projects: 'Got it: we put your conversations and projects in order, and you pick up where you left off.',
    want_phone: 'Got it: we sort out the essentials in two minutes, then I put weevils in your pocket.',
    want_always: 'Got it: we sort out the essentials, then I show you how your agents keep running day and night.',
    convsChoose: (where: string, total: number, recent: number, since: string, sinceCount: number): string =>
      `**Step 2 of 3: your conversations.** I find **${total}** of them on ${where} (Claude Code and Codex); last month’s are already here (${recent}). Shall I bring in the others? I keep them encrypted on your GitHub: you find them on any machine, even if you change subscription.\n\n[All of them](/#do=convs.all) · [since ${since}](/#do=convs.since) (${sinceCount}) · [only some topics](/#do=convs.topics) · [just last month](/#do=convs.recent)`,
    convsAllIn: (total: number): string => `**Step 2 of 3: your conversations.** ${total > 1 ? `Your ${total} conversations are` : 'Your conversation is'} already in weevils ✓`,
    convsGo: (k: number): string => `On it: bringing in ${k > 1 ? `your ${k} conversations` : 'your conversation'}. Carry on meanwhile, I’ll tell you when it’s done.`,
    convsGoSince: (since: string, k: number): string => `On it: bringing in your conversations since ${since} (${k}). Carry on meanwhile, I’ll tell you when it’s done.`,
    convsTopicsAsk: 'Which ones? Write me a few words, for example: shop, invoicing.',
    convsGoTopics: (topics: string): string => `On it: bringing in the conversations about ${topics}. I’ll tell you when it’s done.`,
    convsRecent: 'All right: I keep last month. The others stay on your machine, ask me for them anytime.',
    convsDone: (k: number): string => (k ? `Done: **${n(k, 'more conversation', 'more conversations')}** in weevils.` : 'Done: nothing more to bring in, it was all here already.'),
    keepGithub: 'To keep them on your GitHub, [connect it](/#do=github): one code to copy, nothing else to type. No account? You can create one in a minute on the same page.',
    reposAsk: (total: number, missing: number, unsaved: number): string =>
      `**Step 3 of 3: your projects.** Of ${total > 1 ? `your ${total} projects` : 'your project'}, ${[missing ? `${missing} ${missing > 1 ? 'have' : 'has'} no GitHub repository` : '', unsaved ? `${unsaved} ${unsaved > 1 ? 'have' : 'has'} work not saved yet` : ''].filter(Boolean).join(' and ')}. I can tidy them: a private repository for each, the work in progress saved. Nothing is made public.\n\n[Tidy them](/#do=repos.tidy) · [show me the list first](/#do=repos.list) · [skip](/#do=repos.skip)`,
    reposAllGood: (total: number): string => `**Step 3 of 3: your projects.** ${total > 1 ? `Your ${total} projects are` : 'Your project is'} already on your GitHub, everything saved ✓`,
    reposNone: '**Step 3 of 3: your projects.** No project yet: the first one gets its private repository on your GitHub as soon as it’s made.',
    reposList: (lines: string): string => `${lines}\n\n[Tidy them](/#do=repos.tidy) · [skip](/#do=repos.skip)`,
    repoLine: (name: string, missing: boolean): string => `- **${name}**: ${missing ? 'no GitHub repository' : 'work not saved yet'}`,
    tidyAsk: 'Tidy my projects: a private GitHub repository for each, and the work in progress saved.',
    reposGo: 'On it: an agent tidies all of this, privately. You can follow its session, and I’ll tell you when it’s done.',
    reposNeedGithub: 'For that I need your GitHub: [connect it](/#do=github), I’ll tidy as soon as it’s done.',
    reposSkip: 'All right, I won’t touch them.',
    passDone: '[[win]]**The essentials are in place** ✓ Tell me what you want to do, on any of your projects.',
    tourOffer: 'Or first, [a one-minute tour](/#do=tour) of the app.',
    offer_tour: 'Want to see where everything is? [A one-minute tour](/#do=tour) of the app.',
    offer_github: 'Next step, [connect your GitHub](/#do=github): your conversations are kept there, yours for good, and your agents save your code to it.',
    offer_phone: 'Next, your phone: start a job on the train, answer an agent from the couch. [Put weevils on your phone](/#do=phone): one QR code to scan, 30 seconds.',
    offer_push: 'Next step, [turn on notifications](/#do=push): I’ll tell you the moment an agent finishes or needs you, even with the app closed.',
    offer_computer: 'Another computer? [Add it](/#do=computer): its projects and conversations show up here, and your agents go to the least busy machine.',
    offer_side: 'A question without cluttering this thread? [Open a side talk](/#do=side): it opens on the right, this thread stays clean.',
    offer_asks: 'Everything you ask me is noted, who’s on it and where it stands: nothing gets lost, even a message sent from the subway. Try it: [what did I ask you, and where does it stand?](/#do=try.asks)',
    offer_auto: 'I can also work on my own, at set times. Try it: [every morning, give me a 3-line update on my projects](/#do=try.morning)',
    offer_foryou: '[For you](/#foryou) is what your agents did, in pictures and two lines. Have a look after your first job.',
    offer_move: (name: string): string => `A heavy session slowing your machine down? Send it to ${name}: it carries on there, with its whole conversation. Try it: [send my last session to ${name}](/#do=try.move)`,
    offer_account: 'Two Claude accounts? [Add the second one](/#do=account): when one hits its limit, I switch to the other on my own and the session carries on.',
    sideClassic: 'Side talks live in the new interface: [open it](/?ui=next), then tap the bubble with a + next to my thread.',
    try_notes: 'Make me a small notes app',
    try_recap: 'What was I working on lately?',
    try_status: 'What are my agents up to?',
    try_ping: 'Ping my phone when a one-minute job is done',
    try_machine: 'What can I run on my new machine?',
    try_asks: 'What did I ask you, and where does it stand?',
    try_morning: 'Every morning, give me a 3-line update on my projects',
    try_move: 'Send my last session to my other machine',
    tourDone: 'That’s it, you know your way around.',
    tourEnd: 'Tell me what you want to do, on any of your projects.',
    tourSkip: 'No problem: ask me for the tour anytime.',
    tourClassic: 'The guided tour lives in the new interface: [open it](/?ui=next), then tap “a one-minute tour” in my thread.',
  },
})
