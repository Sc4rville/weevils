// Messages of server/blocking-asks.ts: the line weevils writes in weevboss's thread, in its name, when a session, an
// automation run or a For you decision is blocked on a question only the person can answer.
import { defineMessages } from '../i18n.ts'

export default defineMessages({
  fr: {
    /** « [Pli](/#s=…) t'attend : … » */
    waits: (who: string) => `${who} t’attend :`,
    /** A For you decision, with where it comes from when it says it. */
    choice: (forYou: string, from: string) => (from ? `Un choix pour toi dans ${forYou} (${from}) :` : `Un choix pour toi dans ${forYou} :`),
    forYou: 'Pour toi',
    /** No answer to tap here: where to answer. */
    replyThere: 'Réponds-lui là-bas, ou dis-le-moi simplement ici.',
    pickThere: (forYou: string) => `Coche ta réponse dans ${forYou}.`,
    several: (n: number) => `${n} questions t’attendent :`,
    answered: 'répondu ✓',
    /** A single line, settled. */
    settled: (who: string) => `✓ ${who} a sa réponse :`,
    allSettled: (n: number) => `✓ Les ${n} questions qui t’attendaient ont leur réponse :`,
    session: 'une session',
  },
  en: {
    waits: (who: string) => `${who} is waiting for you:`,
    choice: (forYou: string, from: string) => (from ? `A choice for you in ${forYou} (${from}):` : `A choice for you in ${forYou}:`),
    forYou: 'For you',
    replyThere: 'Reply there, or just tell me here.',
    pickThere: (forYou: string) => `Tick your answer in ${forYou}.`,
    several: (n: number) => `${n} questions are waiting for you:`,
    answered: 'answered ✓',
    settled: (who: string) => `✓ ${who} has its answer:`,
    allSettled: (n: number) => `✓ The ${n} questions that waited for you are answered:`,
    session: 'a session',
  },
})
