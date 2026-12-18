import type { SideWait } from '../../shared/api.ts'
import { ENGINE_NAME } from '../../shared/engines.ts'
import { defineMessages } from './index'

// weevils next, weevboss's thread (next/src/reactions.tsx, find.tsx, side-talk.tsx): following a request from its
// emoji, finding in the thread, talking aside.
export default defineMessages({
  fr: {
    state: (e: string) => ({ '👀': 'lu', '📤': 'envoyé', '🛠️': 'en cours', '☑️': 'fini, en vérification', '✅': 'fait', '❓': 'attend ta réponse', '💬': 'répondu', '🤷': 'mis de côté' } as Record<string, string>)[e] ?? '',
    peekOf: (title: string) => `suivre : ${title}`,
    open: 'toute la conversation',
    answer: 'répondre',
    steps: (n: number) => `${n} étape${n > 1 ? 's' : ''}`,
    earlier: (n: number) => `${n} avant`,
    find: 'chercher dans le fil',
    findPh: 'chercher',
    earlierMine: 'ton message d’avant',
    earlierMatch: 'le résultat d’avant',
    yours: (i: number, n: number) => (n ? `toi ${i}/${n}` : ''),
    count: (i: number, n: number) => (n ? `${i}/${n}` : '0'),
    prev: 'précédent',
    next: 'suivant',
    close: 'fermer',
    sideWait: (w: SideWait) => [
      ...w.causes.map(c => {
        const name = ENGINE_NAME[c.tool]
        const why = { weekly: `Quota hebdomadaire de ${name} atteint`, quota: `Quota de ${name} atteint`,
          model: `Quota atteint pour le modèle choisi sur ${name}`, disconnected: `${name} est déconnecté ou désactivé`,
          unknown: `Disponibilité de ${name} à confirmer` }[c.reason]
        return why + (c.resetAt ? ` (renouvellement prévu le ${new Date(c.resetAt).toLocaleString('fr-FR', { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' })}).` : '.')
      }),
      { waiting: 'Ton message reste en attente.', consent: 'Le changement de moteur n’est pas autorisé pour ce message.',
        restricted: 'Tes réglages excluent l’autre moteur.', auth: 'Connexion au moteur à vérifier. Ton message est conservé.',
        interrupted: 'Réponse interrompue. Ton message est conservé sans nouvel envoi.',
        unconfirmed: 'Réponse non confirmée. Ton message est conservé.', capacity: 'En attente de la fin d’une autre réponse.' }[w.reason],
    ].join(' '),
    inlinePending: 'Ta question est conservée. En attente de reprise.',
    inlineUncertain: 'La réponse a été interrompue. Ta question est conservée ici.',
    inlinePartial: 'Réponse interrompue',
    inlineFailed: 'La réponse rapide a été interrompue. Tu peux redemander ici.',
    side: 'discussion à côté',
    newSide: 'nouvelle discussion à côté',
    widen: 'lecture plus large',
    moreRecent: 'les autres conversations',
    lessRecent: 'replier',
    narrow: 'lecture plus étroite',
    sidePh: 'on en parle ?',
    newSessionSide: 'discussion à côté : une copie de l’agent répond, sans le déranger ni rien modifier',
    sideSessionPh: 'une question, sans le déranger',
    /** The line a closed side talk leaves in its session's thread. */
    sideNote: 'discussion à côté',
    stoppedHere: 'Arrêté',
    // weevboss's thread folds what piled up while you were away into one card (src/ui/thread-calm.ts): its small line.
    awayNight: 'Pendant la nuit',
    awayDay: 'Pendant ton absence',
    updates: (n: number) => `${n} nouvelle${n > 1 ? 's' : ''}`,
    /** A thread's time, over messages after a pause: « hier 23:19 ». */
    yesterdayAt: (time: string) => `hier ${time}`,
    /** A reply's quote (src/ui/reply-quote.ts): its label for a screen reader, a tap scrolls to that message. */
    replyTo: (text: string) => `répond à : ${text}`,
    /** Before a side talk's topic, in its head: « side talk · about the landing page ». */
    about: 'sur',
    shrink: 'réduire',
    back: 'retour au fil',
    drop: 'fermer cette discussion',
    you: 'toi',
    failed: 'pas de réponse, réessaie',
    stopped: 'arrêté',
    send: 'envoyer',
  },
  en: {
    state: (e: string) => ({ '👀': 'read', '📤': 'sent', '🛠️': 'working', '☑️': 'finished, being checked', '✅': 'done', '❓': 'needs you', '💬': 'answered', '🤷': 'set aside' } as Record<string, string>)[e] ?? '',
    peekOf: (title: string) => `follow: ${title}`,
    open: 'full conversation',
    answer: 'answer it',
    steps: (n: number) => `${n} step${n > 1 ? 's' : ''}`,
    earlier: (n: number) => `${n} earlier`,
    find: 'find in the thread',
    findPh: 'find',
    earlierMine: 'your earlier message',
    earlierMatch: 'the match before',
    yours: (i: number, n: number) => (n ? `you ${i}/${n}` : ''),
    count: (i: number, n: number) => (n ? `${i}/${n}` : '0'),
    prev: 'previous',
    next: 'next',
    close: 'close',
    sideWait: (w: SideWait) => [
      ...w.causes.map(c => {
        const name = ENGINE_NAME[c.tool]
        const why = { weekly: `${name} reached its weekly limit`, quota: `${name} reached its limit`,
          model: `The selected ${name} model reached its limit`, disconnected: `${name} is signed out or disabled`,
          unknown: `${name} availability is unconfirmed` }[c.reason]
        return why + (c.resetAt ? ` (expected reset ${new Date(c.resetAt).toLocaleString('en-US', { day:'numeric', month:'short', hour:'numeric', minute:'2-digit' })}).` : '.')
      }),
      { waiting: 'Your message is waiting.', consent: 'Switching engines is not allowed for this message.',
        restricted: 'Your settings exclude the other engine.', auth: 'Check the engine sign-in. Your message is saved.',
        interrupted: 'The answer was interrupted. Your message is saved and won’t be resent.',
        unconfirmed: 'The answer is unconfirmed. Your message is saved.', capacity: 'Waiting for another answer to finish.' }[w.reason],
    ].join(' '),
    inlinePending: 'Your question is saved. Waiting to continue.',
    inlineUncertain: 'The answer was interrupted. Your question is saved here.',
    inlinePartial: 'Interrupted answer',
    inlineFailed: 'The quick answer was interrupted. You can ask again here.',
    side: 'side talk',
    newSide: 'new side talk',
    widen: 'wider reading',
    moreRecent: 'the other conversations',
    lessRecent: 'fold away',
    narrow: 'narrower reading',
    sidePh: 'talk it through',
    newSessionSide: 'side talk: a copy of the agent answers, without disturbing it or changing anything',
    sideSessionPh: 'ask without disturbing it',
    /** The line a closed side talk leaves in its session's thread. */
    sideNote: 'side talk',
    stoppedHere: 'Stopped',
    awayNight: 'Overnight',
    awayDay: 'While you were away',
    updates: (n: number) => `${n} update${n > 1 ? 's' : ''}`,
    yesterdayAt: (time: string) => `Yesterday ${time}`,
    replyTo: (text: string) => `replying to: ${text}`,
    /** Before a side talk's topic, in its head: « side talk · about the landing page ». */
    about: 'about',
    shrink: 'shrink',
    back: 'back to the thread',
    drop: 'close this side talk',
    you: 'you',
    failed: 'no answer, try again',
    stopped: 'stopped',
    send: 'send',
  },
})
