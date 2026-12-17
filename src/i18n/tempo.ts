import { defineMessages } from './index'

// Tempo (next/src/factory.tsx TempoCells, src/ui/tempo.tsx): the mode, its line on the meters, the seats, a repo's
// priority, the money cap. Three words and two numbers on screen; the rest only when the bar is held.
// Mode names stay the same in both languages (they are names, like Turbo).
export default defineMessages({
  fr: {
    name: (m: string) => ({ pause: 'Pause', standby: 'Standby', cruise: 'Cruise', turbo: 'Turbo', max: 'Max', off: 'Désactivé' })[m] ?? m,
    title: 'Tempo',
    automatic: 'Automatique',
    paused: 'En pause',
    off: 'Désactivé',
    startNow: 'Démarrer maintenant',
    startFailed: 'Le départ n’a pas été confirmé. Réessaie.',
    globalAria: (m: string) => `Tempo : ${m}. Toucher une case pour la ligne de ce mode, la case en cours pour mettre en pause`,
    /** The bar: the meter it shows, in one word. */
    meter: (window: string, provider: string): string => (provider === 'codex' ? 'Codex' : window === 'fable' ? 'Fable' : window === 'five' ? '5 h' : 'semaine'),
    /** Held: one bar per meter, each named. */
    meterLong: (window: string, provider: string, account: string) =>
      `${provider === 'codex' ? 'Codex' : window === 'fable' ? 'Fable' : 'Claude'}${account ? ` ${account}` : ''} · ${window === 'five' ? '5 h' : 'semaine'}`,
    /** A meter that could not be read: estimated from the work done since. */
    estimated: 'estimé',
    barAria: (used: number, line: number, label: string) => `${label} : ${used} % utilisés, ligne à ${line} %. Appui long pour chaque compteur`,
    seatsAria: (working: number, total: number) => `${working} agent${working > 1 ? 's' : ''} au travail sur ${total} place${total > 1 ? 's' : ''}`,
    /** The monthly money cap (fast mode, GPU pods, extra usage). */
    money: 'Argent',
    moneyOf: (spent: string, cap: string) => `${spent} sur ${cap} ce mois-ci`,
    moneyMore: 'Relever le plafond',
    moneyLess: 'Baisser le plafond',
    /** A repo's priority: the star on its page. */
    priority: (p: string) => ({ normal: 'Normal', focus: 'Focus', hold: 'En attente' })[p] ?? p,
    priorityAria: (p: string) => `Priorité du repo : ${p}. Toucher pour la suivante`,
  },
  en: {
    name: (m: string) => ({ pause: 'Pause', standby: 'Standby', cruise: 'Cruise', turbo: 'Turbo', max: 'Max', off: 'Off' })[m] ?? m,
    title: 'Tempo',
    automatic: 'Automatic',
    paused: 'Paused',
    off: 'Off',
    startNow: 'Start now',
    startFailed: 'Start was not confirmed. Try again.',
    globalAria: (m: string) => `Tempo: ${m}. Tap a cell for that mode's line, the current one to pause`,
    meter: (window: string, provider: string): string => (provider === 'codex' ? 'Codex' : window === 'fable' ? 'Fable' : window === 'five' ? '5 h' : 'week'),
    meterLong: (window: string, provider: string, account: string) =>
      `${provider === 'codex' ? 'Codex' : window === 'fable' ? 'Fable' : 'Claude'}${account ? ` ${account}` : ''} · ${window === 'five' ? '5 h' : 'week'}`,
    estimated: 'estimated',
    barAria: (used: number, line: number, label: string) => `${label}: ${used}% used, line at ${line}%. Hold for every meter`,
    seatsAria: (working: number, total: number) => `${working} agent${working === 1 ? '' : 's'} working of ${total} seat${total === 1 ? '' : 's'}`,
    money: 'Money',
    moneyOf: (spent: string, cap: string) => `${spent} of ${cap} this month`,
    moneyMore: 'Raise the cap',
    moneyLess: 'Lower the cap',
    priority: (p: string) => ({ normal: 'Normal', focus: 'Focus', hold: 'Hold' })[p] ?? p,
    priorityAria: (p: string) => `Repo priority: ${p}. Tap for the next`,
  },
})
