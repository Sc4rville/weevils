import { defineMessages } from '../i18n.ts'

/** The line beside a reply that says what it answers (server/quote-lines.ts). */
export default defineMessages({
  fr: {
    prompt: (words: string) =>
      [
        'Voici un message qu’une personne a écrit (souvent dicté) à weevboss, l’assistant qui fait travailler ses agents de code.',
        'Réécris-le en UNE ligne courte et propre, en français : 12 mots au plus, fautes et mots de remplissage enlevés, le sens gardé, une demande dite simplement (« Coupe les notifications du soir »).',
        'Pas de guillemets, pas de liste, pas d’identifiant, pas de lien. Ne lis aucun fichier, ne lance aucune commande. Réponds uniquement avec ce JSON : {"line":"…"}',
        'Message :',
        words,
      ].join('\n'),
  },
  en: {
    prompt: (words: string) =>
      [
        'This is a message someone wrote (often dictated) to weevboss, the assistant that runs their coding agents.',
        'Rewrite it as ONE short clean line, in English: 12 words at most, typos and filler removed, its meaning kept, a request said plainly ("Turn off the evening notifications").',
        'No quotes, no list, no ids, no links. Don’t read any file, don’t run any command. Answer with this JSON only: {"line":"…"}',
        'Message:',
        words,
      ].join('\n'),
  },
})
