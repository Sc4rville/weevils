// Messages of server/asks-judge.ts: the prompt that decides whether a session's last words ask the human something.
import { defineMessages } from '../i18n.ts'

export default defineMessages({
  fr: {
    prompt: (user: string, session: string, where: string, message: string) =>
      [
        `Tu tries les messages d’agents de code (Claude Code, Codex) pour ${user}. Ne lis aucun fichier, ne lance aucune commande : réponds directement.`,
        `Session « ${session} » (${where}). Fin de son dernier message :`,
        '"""',
        message,
        '"""',
        `real vaut true SEULEMENT si l’agent attend une vraie décision ou une vraie information de ${user} pour continuer (un choix, un accord, une valeur, un lien à ouvrir). false pour un compte rendu, un état en cours, une question rhétorique, un tableau ou du texte technique ou cassé, une question à un autre agent. false aussi pour une offre ou une suggestion (« je peux aussi… », « tu veux que je… »), un choix technique que l’agent peut trancher seul (bibliothèque, fusion, redémarrage, tests), « fusionne / redémarre quand tu veux », quelque chose à essayer ou vérifier, une question déjà posée dans une carte Pour toi. true surtout pour : dépenser de l’argent, publier à l’extérieur, supprimer sans retour, un vrai choix de goût ou de produit. Dans le doute : false.`,
        'Si real vaut true, question : la question en français, courte (moins de 30 mots), en mots simples, comme un ami la poserait, en texte brut (sans Markdown ni astérisques, sans étiquette comme « Needs you : »), compréhensible sans le fil, qui finit par un point d’interrogation. Sans nommer la session ni le projet (le lien les montre déjà), sans les choix répétés entre parenthèses ni de jargon technique (ex. « Ton voisin parlera à son assistant de facturation par WhatsApp, Telegram ou une appli à lui ? »). Sinon question vaut "".',
        'Réponds uniquement avec ce JSON, sans rien autour : {"real":true,"question":"…"}',
      ].join('\n'),
  },
  en: {
    prompt: (user: string, session: string, where: string, message: string) =>
      [
        `You sort coding agents' messages (Claude Code, Codex) for ${user}. Read no file, run no command: answer directly.`,
        `Session “${session}” (${where}). End of its last message:`,
        '"""',
        message,
        '"""',
        `real is true ONLY if the agent waits for a real decision or a real piece of information from ${user} to go on (a choice, an approval, a value, a link to open). false for a report, a transient state, a rhetorical question, a table or technical or broken text, a question to another agent. Also false for an offer or a suggestion (“I can also…”, “want me to…”), a technical choice the agent can settle itself (a library, a merge, a restart, tests), “merge / restart when you like”, something to try or check, a question already put in a For you card. true above all for: spending money, publishing outside, deleting for good, a genuine taste or product choice. When in doubt: false.`,
        'If real is true, question: the question in English, short (under 30 words), in plain words, the way a friend would ask it, in plain text (no Markdown or asterisks, no label like “Needs you:”), understandable without the thread, ending with a question mark. Do not name the session or the project (the link shows them already), no choices repeated in parentheses, no technical jargon (e.g. “Will your neighbour talk to his billing assistant over WhatsApp, Telegram or an app of his own?”). Otherwise question is "".',
        'Answer with this JSON only, nothing around it: {"real":true,"question":"…"}',
      ].join('\n'),
  },
})
