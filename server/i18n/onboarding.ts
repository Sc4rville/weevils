// The onboarding's own lines (server/onboarding.ts, said by server/setup.ts in weevboss's name): the welcome, then
// Claude, the phone, the conversations, then the first request. Each step is one sentence and one tap, its other
// choices on a line of their own (skip among them); actions are links in the sentence, the phone's code and the
// notifications' tap are the app's own ([[setup:phone]], [[setup:push]]). `[[win]]**…**` marks a real win (confetti
// once). Decided 2026-12-04 21:55: complete, and quick for the person; nothing of it comes back on later days.
import { defineMessages } from '../i18n.ts'

/** « Step 2 of 3: » (« Étape 2 sur 3 : »), or nothing for a single step. */
const step = (n: number, of: number, fr: boolean) => (of > 1 ? (fr ? `Étape ${n} sur ${of} : ` : `Step ${n} of ${of}: `) : '')
/** The words after the step's number, capitalised when there is none. */
const head = (label: string, words: string) => (label ? `${label}${words}` : `${words[0].toUpperCase()}${words.slice(1)}`)

export default defineMessages({
  fr: {
    // ---- the welcome (Setup.welcome, greeting)
    hello: (name: string, steps: number): string =>
      `Bienvenue sur weevils${name ? `, ${name}` : ''} 👋 Je suis weevboss : tes agents IA bossent pour toi sur tes machines, même quand tu dors. ${steps > 1 ? `**${steps} étapes rapides**` : '**Une étape rapide**'}, une minute environ, et c’est prêt.`,
    label: (n: number, of: number): string => step(n, of, true),
    // ---- Claude
    claudeLink: (label: string, url: string, chatgpt: boolean, guest: boolean): string =>
      `**${head(label, 'connecte Claude.')}** Ouvre [la page de connexion de Claude](${url}), accepte, puis colle ici le code qu’elle affiche.${guest ? ' Une question en attendant ? Demande.' : ''}\n\n${[chatgpt ? '[plutôt ChatGPT](/#do=codex)' : '', '[prendre une offre Claude](https://claude.com/pricing)', '[passer](/#do=skip.claude)'].filter(Boolean).join(' · ')}`,
    claudeSoon: (label: string): string => `**${head(label, 'connecte Claude')}** : le lien de connexion arrive juste en dessous.\n\n[passer](/#do=skip.claude)`,
    claudeInstall: (label: string, where: string): string => `**${head(label, 'connecte Claude.')}** J’installe d’abord Claude Code sur ${where}, une minute environ ; le lien de connexion suit.\n\n[passer](/#do=skip.claude)`,
    codexSoon: (label: string): string => `**${head(label, 'connecte ChatGPT')}**, par Codex : le code arrive juste en dessous.\n\n[passer](/#do=skip.claude)`,
    claudeDone: (label: string, name: string, answered: boolean, also: string): string =>
      `**${label}${name}** ✓ déjà connecté${answered ? ', il vient de me répondre' : ''}.${also ? ` ${also} aussi ✓` : ''}`,
    claudeChecking: (label: string): string => `**${label}Claude.** Claude Code a déjà une connexion ici : je vérifie que Claude me répond, quelques secondes…`,
    verifying: 'Merci, je vérifie avec Claude…',
    wonBrain: (name: string): string => `[[win]]**${name} est connecté** ✓ Il vient de me répondre : tes agents peuvent bosser.`,
    wonBrainJob: (name: string): string => `[[win]]**${name} est connecté** ✓ Je lance ce que tu m’as demandé.`,
    // ---- the phone
    phoneScan: (label: string, local: boolean): string =>
      `**${head(label, 'ton téléphone.')}** Scanne ce code avec ton téléphone : weevils s’y ouvre, déjà connecté.${local ? ' Attention : cette adresse ne marche que sur cette machine, le téléphone ne la joint pas encore. [[setup:reach]]' : ''} [[setup:phone]]\n\n[passer](/#do=skip.phone)`,
    phoneIn: (label: string, push: boolean): string =>
      push
        ? `**${label}weevils est sur ton téléphone** ✓ Active les notifications dessus, un tap : [[setup:push]] (sur iPhone, depuis l’app ajoutée à l’écran d’accueil).\n\n[passer](/#do=skip.phone)`
        : `**${label}weevils est sur ton téléphone** ✓ Ajoute-le à l’écran d’accueil pour l’ouvrir comme une app.`,
    pushStep: (label: string, iosBrowser: boolean): string =>
      iosBrowser
        ? `**${head(label, 'les notifications.')}** Sur iPhone, elles passent par l’app de l’écran d’accueil : Partager → Sur l’écran d’accueil, ouvre-la de là, puis touche [[setup:push]]\n\n[passer](/#do=skip.phone)`
        : `**${head(label, 'les notifications.')}** Un tap, et je te préviens dès qu’un agent a fini ou a besoin de toi, même app fermée : [[setup:push]]\n\n[passer](/#do=skip.phone)`,
    // ---- the conversations: nothing is copied before this answer (server/weevbook/consent.ts)
    convsChoose: (label: string, total: number, since: string, sinceCount: number): string =>
      `**${head(label, 'tes conversations.')}** La synchro les garde toutes${total ? ` (**${total}** ici)` : ''}, pour reprendre n’importe laquelle avec n’importe quel agent. Elles sont rangées chiffrées sur ton propre GitHub : personne d’autre ne peut les lire.\n\n[Tout synchroniser](/#do=convs.all)${total ? ` · [depuis ${since}](/#do=convs.since) (${sinceCount}) · [choisir les conversations](/#do=convs.pick)` : ''} · [pas maintenant](/#do=convs.skip)`,
    convsKeptNow: 'Tes conversations sont gardées ✓ Les réglages montrent où en est la synchro, à la ligne Conversations.',
    convsGoAll: (k: number): string => (k ? `C’est noté : je synchronise ${k > 1 ? `tes ${k} conversations` : 'ta conversation'}, et les nouvelles au fur et à mesure.` : 'C’est noté : je garde tes conversations au fur et à mesure.'),
    convsGoSince: (since: string, k: number): string => `C’est noté : je synchronise celles depuis ${since} (${k}), et les nouvelles au fur et à mesure.`,
    convsGoPick: (k: number): string => `C’est noté : je synchronise ${k > 1 ? `ces ${k} conversations` : 'cette conversation'}, et les nouvelles au fur et à mesure.`,
    convsPickAsk: 'Touche celles à garder, puis **Synchroniser**. [[setup:sync]]',
    convsLater: 'D’accord : rien n’est copié. Quand tu veux, c’est dans les réglages, à la ligne Conversations.',
    keepGithub: 'Pour les garder sur ton GitHub, [connecte-le](/#do=github) : un code à copier. Pas de compte ? Il se crée sur la même page.\n\n[passer](/#do=skip.github)',
    // ---- the end: the first request
    endReady: (label: string, id: string): string => `[[win]]**C’est prêt** ✓ Qu’est-ce que tes agents font en premier ? Écris-le en bas, ou essaie : [${label}](/#do=try.${id})`,
    endWait: (name: string): string => `**C’est tout.** Tes agents ont besoin de ${name} pour bosser : [connecte-le](/#do=${name === 'ChatGPT' ? 'codex' : 'claude'}) quand tu veux, puis dis-moi quoi faire.`,
    tryLabel_recap: 'sur quoi je travaillais ces derniers temps ?',
    tryLabel_notes: 'fais-moi une petite app de notes',
    // ---- the examples, as the person's own words (older threads carry the others)
    try_notes: 'Fais-moi une petite app de notes',
    try_recap: 'Sur quoi je travaillais ces derniers temps ?',
    try_status: 'Qu’est-ce que font mes agents ?',
    try_ping: 'Préviens-moi sur mon téléphone quand un petit travail d’une minute est fini',
    try_machine: 'Qu’est-ce que je peux lancer sur ma nouvelle machine ?',
    try_asks: 'Qu’est-ce que je t’ai demandé, et où ça en est ?',
    try_morning: 'Chaque matin, fais-moi le point de mes projets en 3 lignes',
    try_move: 'Envoie ma dernière session sur mon autre machine',
    // ---- the tour and side talks, only when asked
    sideClassic: 'Les discussions à côté vivent dans la nouvelle interface : [ouvre-la](/?ui=next), puis touche la bulle avec un + à côté de mon fil.',
    tourDone: 'Voilà, tu connais les lieux.',
    tourEnd: 'Écris-moi ce que tu veux faire, sur n’importe lequel de tes projets.',
    tourSkip: 'Pas de souci : demande-moi le tour quand tu veux.',
    tourClassic: 'Le tour guidé vit dans la nouvelle interface : [ouvre-la](/?ui=next), puis demande-moi « un tour d’une minute ».',
  },
  en: {
    hello: (name: string, steps: number): string =>
      `Welcome to weevils${name ? `, ${name}` : ''} 👋 I’m weevboss: your AI agents work for you on your machines, even while you sleep. ${steps > 1 ? `**${steps} quick steps**` : '**One quick step**'}, about a minute, and you’re set.`,
    label: (n: number, of: number): string => step(n, of, false),
    claudeLink: (label: string, url: string, chatgpt: boolean, guest: boolean): string =>
      `**${head(label, 'connect Claude.')}** Open [Claude’s sign-in page](${url}), accept, then paste the code it shows here.${guest ? ' Any question meanwhile? Just ask.' : ''}\n\n${[chatgpt ? '[ChatGPT instead](/#do=codex)' : '', '[get a Claude plan](https://claude.com/pricing)', '[skip](/#do=skip.claude)'].filter(Boolean).join(' · ')}`,
    claudeSoon: (label: string): string => `**${head(label, 'connect Claude')}**: the sign-in link comes right below.\n\n[skip](/#do=skip.claude)`,
    claudeInstall: (label: string, where: string): string => `**${head(label, 'connect Claude.')}** First I’m installing Claude Code on ${where}, about a minute; the sign-in link follows.\n\n[skip](/#do=skip.claude)`,
    codexSoon: (label: string): string => `**${head(label, 'connect ChatGPT')}**, through Codex: the code comes right below.\n\n[skip](/#do=skip.claude)`,
    claudeDone: (label: string, name: string, answered: boolean, also: string): string =>
      `**${label}${name}** ✓ already connected${answered ? ', it just answered me' : ''}.${also ? ` ${also} too ✓` : ''}`,
    claudeChecking: (label: string): string => `**${label}Claude.** Claude Code already holds a sign-in here: I’m checking that Claude answers me, a few seconds…`,
    verifying: 'Thanks, checking with Claude…',
    wonBrain: (name: string): string => `[[win]]**${name} is connected** ✓ It just answered me: your agents can work now.`,
    wonBrainJob: (name: string): string => `[[win]]**${name} is connected** ✓ I’m starting what you asked.`,
    phoneScan: (label: string, local: boolean): string =>
      `**${head(label, 'your phone.')}** Scan this code with your phone: weevils opens there, already signed in.${local ? ' Careful: this address only works on this machine, so the phone can’t reach it yet. [[setup:reach]]' : ''} [[setup:phone]]\n\n[skip](/#do=skip.phone)`,
    phoneIn: (label: string, push: boolean): string =>
      push
        ? `**${label}weevils is on your phone** ✓ Now turn on notifications there, one tap: [[setup:push]] (on an iPhone, from the app added to your Home Screen).\n\n[skip](/#do=skip.phone)`
        : `**${label}weevils is on your phone** ✓ Add it to your Home Screen to open it like an app.`,
    pushStep: (label: string, iosBrowser: boolean): string =>
      iosBrowser
        ? `**${head(label, 'notifications.')}** On an iPhone they come from the app on your Home Screen: Share → Add to Home Screen, open it from there, then tap [[setup:push]]\n\n[skip](/#do=skip.phone)`
        : `**${head(label, 'notifications.')}** One tap, and I tell you the moment an agent finishes or needs you, even with the app closed: [[setup:push]]\n\n[skip](/#do=skip.phone)`,
    convsChoose: (label: string, total: number, since: string, sinceCount: number): string =>
      `**${head(label, 'your conversations.')}** Syncing keeps all of them${total ? ` (**${total}** here)` : ''}, so you can pick any one up again, with any agent. They’re stored encrypted on your own GitHub: nobody else can read them.\n\n[Sync everything](/#do=convs.all)${total ? ` · [since ${since}](/#do=convs.since) (${sinceCount}) · [pick conversations](/#do=convs.pick)` : ''} · [not now](/#do=convs.skip)`,
    convsKeptNow: 'Your conversations are kept ✓ Settings shows where the sync stands, under Conversations.',
    convsGoAll: (k: number): string => (k ? `Got it: I’ll sync ${k > 1 ? `your ${k} conversations` : 'your conversation'}, and new ones as they come.` : 'Got it: I’ll keep your conversations as they come.'),
    convsGoSince: (since: string, k: number): string => `Got it: I’ll sync the ones since ${since} (${k}), and new ones as they come.`,
    convsGoPick: (k: number): string => `Got it: I’ll sync ${k > 1 ? `these ${k} conversations` : 'this conversation'}, and new ones as they come.`,
    convsPickAsk: 'Tap the ones to keep, then **Sync**. [[setup:sync]]',
    convsLater: 'All right: nothing is copied. Whenever you want, it’s in Settings, under Conversations.',
    keepGithub: 'To keep them on your GitHub, [connect it](/#do=github): one code to copy. No account? You can create one on the same page.\n\n[skip](/#do=skip.github)',
    endReady: (label: string, id: string): string => `[[win]]**You’re set** ✓ What should your agents do first? Write it below, or try: [${label}](/#do=try.${id})`,
    endWait: (name: string): string => `**That’s it.** Your agents need ${name} to work: [connect it](/#do=${name === 'ChatGPT' ? 'codex' : 'claude'}) whenever you’re ready, then tell me what to do.`,
    tryLabel_recap: 'what was I working on lately?',
    tryLabel_notes: 'make me a small notes app',
    try_notes: 'Make me a small notes app',
    try_recap: 'What was I working on lately?',
    try_status: 'What are my agents up to?',
    try_ping: 'Ping my phone when a one-minute job is done',
    try_machine: 'What can I run on my new machine?',
    try_asks: 'What did I ask you, and where does it stand?',
    try_morning: 'Every morning, give me a 3-line update on my projects',
    try_move: 'Send my last session to my other machine',
    sideClassic: 'Side talks live in the new interface: [open it](/?ui=next), then tap the bubble with a + next to my thread.',
    tourDone: 'That’s it, you know your way around.',
    tourEnd: 'Tell me what you want to do, on any of your projects.',
    tourSkip: 'No problem: ask me for the tour anytime.',
    tourClassic: 'The guided tour lives in the new interface: [open it](/?ui=next), then ask me for “a one-minute tour”.',
  },
})
