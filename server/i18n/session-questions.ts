// Messages of server/session-questions.ts: the prompt weevboss reads a session's conversation with, to keep only the
// questions still open for the person.
import { defineMessages } from '../i18n.ts'

/** What the reader is given: the conversation around the question, and what the person told weevboss since. */
export interface QuestionsPrompt {
  user: string
  session: string
  where: string
  brief: string
  /** The exchange before the last message, oldest first, each already labelled (« person: … », « agent: … »). */
  before: string
  last: string
  /** The person's own words to weevboss since that message, newest last (empty: none). */
  since: string
}

export default defineMessages({
  fr: {
    person: 'personne',
    agent: 'agent',
    boss: 'weevboss (pour la personne)',
    prompt: (p: QuestionsPrompt) =>
      [
        `Tu es weevboss, l’assistant de ${p.user}. Une session d’agent de code a fini son tour sur ce qui ressemble à une question pour ${p.user}. Relis la conversation et garde seulement les questions encore ouvertes, que ${p.user} seul peut trancher. Ne lis aucun fichier, ne lance aucune commande : réponds directement.`,
        `Session « ${p.session} » (${p.where}).`,
        `Sa demande de départ :\n"""\n${p.brief}\n"""`,
        p.before ? `L’échange juste avant :\n"""\n${p.before}\n"""` : '',
        `Son dernier message :\n"""\n${p.last}\n"""`,
        p.since ? `Ce que ${p.user} a dit à weevboss depuis :\n"""\n${p.since}\n"""` : '',
        `Écarte : ce qui est déjà répondu ou décidé plus haut dans la conversation ou dans ce que ${p.user} a dit depuis ; une offre ou une suggestion (« tu veux que je… », « je peux aussi… ») ; un choix technique que l’agent peut trancher seul (bibliothèque, fusion, redémarrage, tests), y compris une demande de confirmation pour corriger une panne ordinaire déjà couverte par la demande ; quelque chose à essayer, ouvrir ou vérifier ; une question rhétorique, un compte rendu, une question à un autre agent ; une question déjà posée dans une carte Pour toi. Garde surtout : dépenser de l’argent, publier à l’extérieur, supprimer sans retour, un vrai choix de goût ou de produit, une information que seul ${p.user} a. Dans le doute : écarte.`,
        'Chaque question gardée : en français, une phrase courte (moins de 30 mots), en mots simples, comme un ami la poserait, en texte brut (sans Markdown, sans étiquette comme « Needs you : »), compréhensible sans le fil, qui finit par un point d’interrogation, sans nommer la session ni le projet. options : 2 à 4 réponses très courtes à toucher quand c’est un choix net (sinon []). Trois questions au plus.',
        'Réponds uniquement avec ce JSON, sans rien autour : {"open":[{"question":"…","options":["…","…"]}]} ou {"open":[]}',
      ].filter(Boolean).join('\n'),
  },
  en: {
    person: 'person',
    agent: 'agent',
    boss: 'weevboss (for the person)',
    prompt: (p: QuestionsPrompt) =>
      [
        `You are weevboss, ${p.user}'s assistant. A coding agent's session ended its turn on what looks like a question for ${p.user}. Read the conversation again and keep only the questions still open, the ones only ${p.user} can settle. Read no file, run no command: answer directly.`,
        `Session “${p.session}” (${p.where}).`,
        `Its starting request:\n"""\n${p.brief}\n"""`,
        p.before ? `The exchange just before:\n"""\n${p.before}\n"""` : '',
        `Its last message:\n"""\n${p.last}\n"""`,
        p.since ? `What ${p.user} told weevboss since:\n"""\n${p.since}\n"""` : '',
        `Drop: anything already answered or decided earlier in the conversation or in what ${p.user} said since; an offer or a suggestion (“want me to…”, “I can also…”); a technical choice the agent can settle itself (a library, a merge, a restart, tests), including requests to confirm fixing a routine bug already covered by the original request; something to try, open or check; a rhetorical question, a report, a question to another agent; a question already put in a For you card. Keep above all: spending money, publishing outside, deleting for good, a genuine taste or product choice, a piece of information only ${p.user} has. When in doubt: drop it.`,
        'Each question kept: in English, one short sentence (under 30 words), in plain words, the way a friend would ask it, in plain text (no Markdown, no label like “Needs you:”), understandable without the thread, ending with a question mark, without naming the session or the project. options: 2 to 4 very short answers to tap when it is a clear choice (else []). Three questions at most.',
        'Answer with this JSON only, nothing around it: {"open":[{"question":"…","options":["…","…"]}]} or {"open":[]}',
      ].filter(Boolean).join('\n'),
  },
})
