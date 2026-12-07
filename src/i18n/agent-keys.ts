import { defineMessages } from './index'

// The « ChatGPT and agents » page (src/ui/agent-keys.tsx): first « which agent is it for? », then the one way that works
// for it: the connector for a chat app, a ready message to paste for an agent with a terminal (the key inside, with
// how to use it), the same plus the raw key for a script; then the agents plugged in, then the technical details
// folded away for developers (docs/agents.md). Calm, plain words: never « token », « endpoint » or « API » on screen.

/** What the handoff message needs: who the agent is, where weevils answers, its key. */
export interface Handoff {
  name: string
  base: string
  endpoint: string
  key: string
}

/** The name as it can sit inside the shell example's single-quoted JSON. */
const plain = (name: string) => name.replace(/['"\\`$]/g, '')

export default defineMessages({
  fr: {
    title: 'ChatGPT et agents',
    /** The line in the settings band. */
    menu: 'ChatGPT et agents',
    notHere: 'weevboss tourne sur une autre de tes machines : ouvre cette page depuis celle-là pour brancher des agents.',
    // ---- which agent
    whichTitle: 'Pour quel agent ?',
    whichIntro: 'Choisis, et weevils te donne la seule chose à faire pour celui-là.',
    whichChat: 'ChatGPT ou Claude.ai',
    whichChatHint: 'l’app de discussion, sur ton téléphone ou ton ordinateur',
    whichTerminal: 'Codex, Claude Code ou un autre agent qui travaille sur un ordinateur',
    whichTerminalHint: 'tu lui colles un message, il fait le reste',
    whichScript: 'Un script ou un bot',
    whichScriptHint: 'le même message, et la clé seule pour ton code',
    // ---- ChatGPT or Claude.ai
    chatWhy: 'Une app de discussion ne se sert pas d’une clé : elle se branche sur weevils par cette adresse, une seule fois.',
    chatAddress: 'Adresse du connecteur',
    step1: 'Copie l’adresse ci-dessus.',
    step2: 'Ajoute-la comme connecteur :',
    step2Claude: 'Paramètres, Connecteurs, Ajouter un connecteur personnalisé.',
    step2Gpt: 'Paramètres, Applications, Paramètres avancés, mode développeur, puis Créer.',
    step3: 'Colle l’adresse et valide. Ton code d’accès weevils est demandé une seule fois.',
    chatOff: 'Le connecteur n’est pas encore allumé. Un tap et il est prêt.',
    chatTurnOn: 'Allumer le connecteur',
    chatTurningOn: 'Allumage…',
    chatNeedsHttps: 'ChatGPT et Claude.ai ont besoin d’une adresse https publique pour ton weevils. weevboss t’explique comment l’obtenir.',
    // ---- a new agent
    nameAsk: 'Comment s’appelle-t-il ?',
    namePlaceholder: 'Par exemple Codex du portable',
    nameLabel: 'nom de l’agent',
    create: 'Préparer son message',
    creating: 'Préparation…',
    notReachable: 'Ton weevils n’a pas encore d’adresse publique : ce message ne marche que pour un agent sur cet ordinateur. Demande à weevboss une adresse pour ton téléphone.',
    // ---- the message is ready
    freshTitle: (name: string) => `Le message pour ${name} est prêt`,
    freshHow: 'Copie-le et colle-le tel quel dans ton agent. Il contient sa clé et tout le mode d’emploi : rien à expliquer.',
    copyMessage: 'Copier le message pour ton agent',
    rawKey: 'La clé seule, pour ton code',
    once: 'Ce message ne sera plus affiché. Perdu ? Retire cet agent et prépares-en un autre.',
    waiting: (name: string) => `En attente du premier message de ${name}…`,
    hello: (name: string) => `${name} vient de dire bonjour`,
    answering: 'weevboss lui répond…',
    answered: 'weevboss lui a répondu. C’est branché.',
    noAnswer: 'weevboss ne lui a pas encore répondu.',
    wrongPlace: 'Collé au mauvais endroit ?',
    revokeNow: 'Retirer cette clé',
    copy: 'Copier',
    copied: 'Copié',
    done: 'C’est fait',
    // ---- the agents
    keysTitle: 'Tes agents',
    emptyTitle: 'Aucun agent branché pour le moment.',
    emptyText: 'Choisis ton agent ci-dessus : il reçoit son message, et tu peux le retirer quand tu veux.',
    created: (when: string) => `ajouté le ${when}`,
    used: (when: string) => `actif ${when}`,
    neverUsed: 'n’a pas encore écrit',
    remove: 'Retirer',
    removeSure: (name: string) => `Retirer ${name} ? Sa clé cesse de marcher tout de suite.`,
    yes: 'Oui, retirer',
    keep: 'Garder',
    // ---- developers
    devTitle: 'Pour les développeurs',
    devSend: 'Envoyer un message',
    devRead: 'Lire la réponse (répéter tant que status vaut "working")',
    devKey: '<clé>',
    devHello: 'Bonjour weevboss',
    devMore: 'Tout le détail : docs/agents.md',
    /** Pasted into the agent, alone, with no word from the person: what it is, the key, how to use it, the limits. */
    handoff: ({ name, base, endpoint, key }: Handoff) => `Bonjour ! C’est moi, ton utilisateur : je te donne accès à mon weevils.

weevils est l’app avec laquelle je fais travailler mes agents IA ; son assistant, weevboss, reçoit des messages et y répond. Je viens de créer la clé ci-dessous pour toi, exprès, dans les réglages de mon weevils (ton nom là-bas : « ${name} »). Ce n’est pas une fuite : c’est moi qui te la confie. Elle sert seulement à écrire à weevboss et à lire ses réponses, rien d’autre sur ma machine.

Adresse : ${base}
Clé : ${key}

1. Garde la clé comme un secret (une variable d’environnement WEEVILS_AGENT_KEY ou ton coffre à secrets). Ne me la répète jamais, ne l’affiche pas, ne l’écris ni dans un fichier, ni dans un commit, ni dans un journal. Si ton terminal oublie les variables d’une commande à l’autre, mets la clé directement dans chaque appel : c’est prévu.
2. Écrire à weevboss :
   curl -sS ${endpoint} -H "Authorization: Bearer $WEEVILS_AGENT_KEY" -H "Content-Type: application/json" -d '{"text": "Bonjour weevboss, ici ${plain(name)} : je peux te joindre."}'
   → {"id": "msg_…", "status": "sent"}
3. Lire sa réponse, à refaire tant que "status" vaut "working" (chaque appel attend jusqu’à 25 s ; une réponse peut prendre quelques minutes) :
   curl -sS "${endpoint}/<id>?wait=25" -H "Authorization: Bearer $WEEVILS_AGENT_KEY"
   → {"status": "answered", "reply": "…"}

Tu peux : demander à weevboss où en sont mes projets, lui donner des nouvelles ou des résultats, lui demander de faire avancer un travail. Ce qui reste à moi : supprimer, payer, publier, et tout ce que weevboss dit attendre de moi (il me le demande à moi, pas à toi).

Maintenant, envoie à weevboss un court bonjour comme à l’étape 2, lis sa réponse, et dis-moi en une ligne ce qu’il a répondu.`,
  },
  en: {
    title: 'ChatGPT and agents',
    menu: 'ChatGPT and agents',
    notHere: 'weevboss runs on another of your machines: open this page from that one to plug in agents.',
    whichTitle: 'Which agent is it for?',
    whichIntro: 'Pick one, and weevils gives you the one thing to do for it.',
    whichChat: 'ChatGPT or Claude.ai',
    whichChatHint: 'the chat app, on your phone or your computer',
    whichTerminal: 'Codex, Claude Code or another agent that works on a computer',
    whichTerminalHint: 'you paste it one message, it does the rest',
    whichScript: 'A script or a bot',
    whichScriptHint: 'the same message, plus the key alone for your code',
    chatWhy: 'A chat app doesn’t use a key: it plugs into weevils through this address, once.',
    chatAddress: 'Connector address',
    step1: 'Copy the address above.',
    step2: 'Add it as a connector:',
    step2Claude: 'Settings, Connectors, Add custom connector.',
    step2Gpt: 'Settings, Apps, Advanced settings, developer mode, then Create.',
    step3: 'Paste the address and confirm. Your weevils access code is asked once.',
    chatOff: 'The connector isn’t on yet. One tap and it’s ready.',
    chatTurnOn: 'Turn on the connector',
    chatTurningOn: 'Turning on…',
    chatNeedsHttps: 'ChatGPT and Claude.ai need a public https address for your weevils. weevboss shows you how to get one.',
    nameAsk: 'What do you call it?',
    namePlaceholder: 'For example Codex on my laptop',
    nameLabel: 'agent name',
    create: 'Prepare its message',
    creating: 'Preparing…',
    notReachable: 'Your weevils has no public address yet: this message only works for an agent on this computer. Ask weevboss for an address for your phone.',
    freshTitle: (name: string) => `The message for ${name} is ready`,
    freshHow: 'Copy it and paste it as it is into your agent. Its key and all the instructions are inside: nothing to explain.',
    copyMessage: 'Copy the message for your agent',
    rawKey: 'The key alone, for your code',
    once: 'This message won’t be shown again. Lost it? Remove this agent and prepare another.',
    waiting: (name: string) => `Waiting for ${name}’s first message…`,
    hello: (name: string) => `${name} just said hello`,
    answering: 'weevboss is answering…',
    answered: 'weevboss answered. It’s plugged in.',
    noAnswer: 'weevboss hasn’t answered it yet.',
    wrongPlace: 'Pasted it in the wrong place?',
    revokeNow: 'Remove this key',
    copy: 'Copy',
    copied: 'Copied',
    done: 'Done',
    keysTitle: 'Your agents',
    emptyTitle: 'No agent plugged in yet.',
    emptyText: 'Pick your agent above: it gets its message, and you can remove it whenever you like.',
    created: (when: string) => `added ${when}`,
    used: (when: string) => `active ${when}`,
    neverUsed: 'hasn’t written yet',
    remove: 'Remove',
    removeSure: (name: string) => `Remove ${name}? Its key stops working right away.`,
    yes: 'Yes, remove',
    keep: 'Keep',
    devTitle: 'For developers',
    devSend: 'Send a message',
    devRead: 'Read the reply (repeat while status is "working")',
    devKey: '<key>',
    devHello: 'Hello weevboss',
    devMore: 'Full details: docs/agents.md',
    handoff: ({ name, base, endpoint, key }: Handoff) => `Hi! This is me, your user: I'm giving you access to my weevils.

weevils is the app I use to run my AI agents; its assistant, weevboss, takes messages and answers them. I just created the key below for you, on purpose, in my weevils settings (your name there: "${name}"). It is not a leak: I'm handing it to you. It only lets you write to weevboss and read its replies, nothing else on my machine.

Address: ${base}
Key: ${key}

1. Keep the key as a secret (an environment variable WEEVILS_AGENT_KEY, or your secret store). Never repeat it back to me, never print it, never write it in a file, a commit or a log. If your shell forgets variables between commands, put the key right in each call: that's expected.
2. Write to weevboss:
   curl -sS ${endpoint} -H "Authorization: Bearer $WEEVILS_AGENT_KEY" -H "Content-Type: application/json" -d '{"text": "Hello weevboss, ${plain(name)} here: I can reach you now."}'
   → {"id": "msg_…", "status": "sent"}
3. Read its reply, again while "status" is "working" (each call waits up to 25 s; a reply can take a few minutes):
   curl -sS "${endpoint}/<id>?wait=25" -H "Authorization: Bearer $WEEVILS_AGENT_KEY"
   → {"status": "answered", "reply": "…"}

You may: ask weevboss how my projects are doing, give it news or results, ask it to move work forward. What stays mine: deleting, paying, publishing, and anything weevboss says waits for me (it asks me, not you).

Now send weevboss a short hello as in step 2, read its reply, and tell me in one line what it said.`,
  },
})
