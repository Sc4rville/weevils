// Messages of server/blocking-asks.ts: the line weevils writes in weevboss's thread, in its name, when a session, an
// automation run or a For you decision is blocked on a question only the person can answer.
import { defineMessages } from '../i18n.ts'

export default defineMessages({
  fr: {
    /** « La session [Pli](/#s=…) a besoin de toi : … » */
    waits: (who: string) => `La session ${who} a besoin de toi :`,
    /** A For you decision, with where it comes from when it says it. */
    choice: (forYou: string, from: string) => (from ? `Un choix pour toi dans ${forYou} (${from}) :` : `Un choix pour toi dans ${forYou} :`),
    forYou: 'Pour toi',
    pickThere: (forYou: string) => `Coche ta réponse dans ${forYou}.`,
    several: (n: number) => `${n} questions t’attendent :`,
    answered: 'répondu ✓',
    /** A single line, settled. */
    settled: (who: string) => `✓ La session ${who} a sa réponse :`,
    allSettled: (n: number) => `✓ Les ${n} questions qui t’attendaient ont leur réponse :`,
    session: 'une session',
    /** A proposal page waiting for a choice: its name is the link. */
    page: (page: string, n: number) => `À toi de choisir sur la page ${page} : ${n === 1 ? 'une option' : `${n} options`} à cocher.`,
    pageOptions: (n: number) => `${n === 1 ? 'une option' : `${n} options`} à cocher`,
    pageSettled: (page: string) => `✓ Ton choix est parti depuis la page ${page}.`,
  },
  en: {
    waits: (who: string) => `The session ${who} needs you:`,
    choice: (forYou: string, from: string) => (from ? `A choice for you in ${forYou} (${from}):` : `A choice for you in ${forYou}:`),
    forYou: 'For you',
    pickThere: (forYou: string) => `Tick your answer in ${forYou}.`,
    several: (n: number) => `${n} questions are waiting for you:`,
    answered: 'answered ✓',
    settled: (who: string) => `✓ The session ${who} has its answer:`,
    allSettled: (n: number) => `✓ The ${n} questions that waited for you are answered:`,
    session: 'a session',
    page: (page: string, n: number) => `Your choice on the page ${page}: ${n === 1 ? 'one option' : `${n} options`} to tick.`,
    pageOptions: (n: number) => `${n === 1 ? 'one option' : `${n} options`} to tick`,
    pageSettled: (page: string) => `✓ Your choice went out from the page ${page}.`,
  },
})
