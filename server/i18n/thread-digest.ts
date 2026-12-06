import { defineMessages } from '../i18n.ts'

/** The few words weevboss's thread shows for what happened while the person was away (server/thread-digest.ts). */
export default defineMessages({
  fr: {
    prompt: (messages: string) =>
      [
        'Voici les messages que weevboss, l’assistant qui fait travailler les agents de code de quelqu’un, a écrits dans leur conversation pendant que cette personne n’était pas là, du plus ancien au plus récent.',
        'Écris ce qu’elle lit en premier en revenant, en français : 1 à 3 phrases courtes, 45 mots au plus, simples et chaleureuses, comme un collègue qui la met au courant.',
        'Commence par ce qui l’attend, s’il y a quelque chose (une question, une clé, une décision) ; puis ce qui a été fait. Un souci qui s’est réglé tout seul vaut quelques mots au plus, ou rien.',
        'Pas de liste, pas de titre, pas d’identifiant, pas de commande, pas de chemin de fichier, pas de lien. Tu peux mettre en **gras** la seule chose la plus importante.',
        'Ne lis aucun fichier, ne lance aucune commande. Réponds uniquement avec ce JSON : {"summary":"…"}',
        'Messages :',
        messages,
      ].join('\n'),
  },
  en: {
    prompt: (messages: string) =>
      [
        'These are the messages weevboss, the assistant that runs someone’s coding agents, wrote in their chat while that person was away, oldest first.',
        'Write what they read first when they come back, in English: 1 to 3 short sentences, 45 words at most, plain and warm, like a colleague catching them up.',
        'Start with anything that waits for them, if there is something (a question, a key, a decision); then what got done. A problem that sorted itself out is worth a few words at most, or nothing.',
        'No list, no heading, no ids, no commands, no file paths, no links. You may put the single most important thing in **bold**.',
        'Don’t read any file, don’t run any command. Answer with this JSON only: {"summary":"…"}',
        'Messages:',
        messages,
      ].join('\n'),
  },
})
