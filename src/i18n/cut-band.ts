import { defineMessages } from './index'

// A paused session (it stopped on its own: a crash, a limit, signed out): said calmly, in the theme's colours, never as
// an alarm (2026-11-26). The reason only when it tells the person something to do or to expect. Never a question and
// never a button (2026-12-05, « never feel blocked »): one plain sentence, its way on as coloured links inside it.
export default defineMessages({
  fr: {
    /** The plain statement: paused, and why when it helps. */
    pausedWhy: (why: string) => (why ? `En pause : ${why}.` : 'En pause.'),
    cutWhy: (reason: string) =>
      ({ died: '', dirty: 'des changements attendent d’être enregistrés', quota: 'la limite d’usage est atteinte pour l’instant', auth: 'il faut se reconnecter', api: 'le service a fait une petite pause' })[reason] ?? '',
    /** « Son travail est gardé : [reprends-la] quand tu veux. » */
    kept: 'Son travail est gardé : ',
    resumeLink: 'reprends-la',
    whenever: ' quand tu veux.',
    /** Le message brut de l'outil, replié. */
    cutDetail: 'détails',
    dismiss: 'laisser',
    /** Compte déconnecté : « [Reconnecte Claude], puis [reprends-la]. » La connexion se fait dans le fil de weevboss. */
    signInAgain: (engine: string) => `Reconnecte ${engine}`,
    then: ', puis ',
    end: '.',
    signInAria: (engine: string) => `reconnecter ${engine} dans le fil de weevboss`,
  },
  en: {
    pausedWhy: (why: string) => (why ? `Paused: ${why}.` : 'Paused.'),
    cutWhy: (reason: string) =>
      ({ died: '', dirty: 'some changes are waiting to be saved', quota: 'the usage limit is reached for now', auth: 'it needs a fresh sign-in', api: 'the service took a short break' })[reason] ?? '',
    kept: 'Its work is kept: ',
    resumeLink: 'pick it back up',
    whenever: ' whenever you like.',
    cutDetail: 'details',
    dismiss: 'dismiss',
    signInAgain: (engine: string) => `Sign in to ${engine} again`,
    then: ', then ',
    end: '.',
    signInAria: (engine: string) => `sign ${engine} in again in weevboss’s thread`,
  },
})
