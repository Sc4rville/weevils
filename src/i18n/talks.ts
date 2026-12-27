// Talks (shared/talks.ts): the card in For you that holds the whole conversation, and its mental age dial
// (src/ui/talk-card.tsx, talk-age.tsx).
import { defineMessages } from './index'

export default defineMessages({
  en: {
    roleCeo: 'CEO', roleProduct: 'Product', roleSupport: 'Support', roleGrowth: 'Growth', roleCritic: 'The critic', roleFinance: 'Money', roleOps: 'Ops', roleYou: 'You',
    briefing: 'The briefing',
    // An idea's quote: « You, 2 Dec » (the name is set in bold by the card).
    onDate: (when: string) => `, ${when}`,
    // The mental age dial: its name, and what each band of ages tells.
    mentalAge: 'Detail level',
    ageFeeling: 'Just the feeling',
    ageEveryday: 'In everyday words',
    ageCause: 'What happened, and why',
    ageTerms: 'The proper terms, explained',
    ageDeep: 'All the way down',
    ageValue: (age: number, words: string) => `${age}: ${words}`,
    // The thread in the card.
    writeHere: 'Write to the team',
    thinking: 'Thinking',
    writing: 'Writing',
    notNow: 'Not now',
    wrapUp: 'Wrap up',
    earlier: 'Earlier in this talk',
    wrapping: 'Writing down what we keep',
    notReached: 'That did not reach the team. Your words are back just below.',
    notDone: 'That did not go through. Try once more.',
    continueIn: (name: string) => `Continue in ${name}`,
    takeToBoss: 'Take it to weevboss',
    // How a talk ended, under its last line.
    sentToBoss: 'Sent to weevboss',
    bossTakesIt: 'weevboss takes it from here',
    wrappedUp: 'Wrapped up',
  },
  fr: {
    roleCeo: 'PDG', roleProduct: 'Produit', roleSupport: 'Support', roleGrowth: 'Croissance', roleCritic: 'La critique', roleFinance: 'Finances', roleOps: 'Ops', roleYou: 'Toi',
    briefing: 'Le point',
    onDate: (when: string) => `, le ${when}`,
    mentalAge: 'Niveau de détail',
    ageFeeling: 'Juste le ressenti',
    ageEveryday: 'Avec des mots de tous les jours',
    ageCause: 'Ce qui s’est passé, et pourquoi',
    ageTerms: 'Les vrais termes, expliqués',
    ageDeep: 'Jusqu’au fond des choses',
    ageValue: (age: number, words: string) => `${age} : ${words}`,
    writeHere: 'Écrire à l’équipe',
    thinking: 'On réfléchit',
    writing: 'On écrit',
    notNow: 'Pas maintenant',
    wrapUp: 'Conclure',
    earlier: 'Plus tôt dans cet échange',
    wrapping: 'On note ce qu’on garde',
    notReached: 'Ce n’est pas arrivé à l’équipe. Tes mots sont de retour juste en dessous.',
    notDone: 'Ça n’est pas passé. Réessaie.',
    continueIn: (name: string) => `Continuer dans ${name}`,
    takeToBoss: 'Confier à weevboss',
    sentToBoss: 'Envoyé à weevboss',
    bossTakesIt: 'weevboss prend le relais',
    wrappedUp: 'C’est conclu',
  },
})
