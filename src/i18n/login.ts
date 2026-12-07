import { defineMessages } from './index'

// src/ui/login.tsx: sign-in with an access code.
export default defineMessages({
  fr: {
    summary: 'connexion à weevils sur ta machine',
    code: 'code d’accès',
    signIn: 'se connecter',
    // weevils next (next/src/main.tsx): the sign-in screen, and the screen of a machine that doesn't answer.
    intro: 'Ouvre ton lien de connexion weevils, ou tape ton code d’accès.',
    codeField: 'Code d’accès',
    wrong: 'Ce code ne correspond pas. Vérifie-le, ou ouvre ton lien de connexion.',
    linkFailed: 'Ce lien de connexion ne marche plus. Tape ton code d’accès.',
    tooMany: 'Trop d’essais d’un coup. Attends une minute, puis réessaie.',
    away: 'Ta machine ne répond pas pour l’instant.',
    awayMore: 'weevils réessaie tout seul et revient dès qu’elle répond.',
    tryNow: 'Réessayer maintenant',
    reconnecting: 'reconnexion…',
  },
  en: {
    summary: 'sign in to weevils on your machine',
    code: 'access code',
    signIn: 'sign in',
    // weevils next (next/src/main.tsx): the sign-in screen, and the screen of a machine that doesn't answer.
    intro: 'Open your weevils login link, or type your access code.',
    codeField: 'Access code',
    wrong: 'That code doesn’t match. Check it, or open your login link.',
    linkFailed: 'That login link no longer works. Type your access code.',
    tooMany: 'Too many tries at once. Wait a minute, then try again.',
    away: 'Your machine isn’t answering right now.',
    awayMore: 'weevils keeps trying and comes back as soon as it answers.',
    tryNow: 'Try now',
    reconnecting: 'reconnecting…',
  },
})
