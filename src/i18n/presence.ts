// The presence line (src/ui/convo/presence.tsx): someone at work in a conversation, and the moment a long turn ends.
import { defineMessages } from './index'

export default defineMessages({
  fr: {
    /** Ton message attend la fin du tour en cours (Snapshot.mainQueued, Session.queued). */
    searching: (query: string) => `Recherche : ${query}`,
    queued: 'lira ton message ensuite',
    /** Pour un lecteur d'écran : qui travaille, et ton message en attente. */
    label: (working: string, queued: boolean) => (queued ? `${working}, lira ton message ensuite` : working),
    /** Sur ton dernier message en file : il attend la fin du tour en cours. */
    waits: 'En file',
    /** Le petit geste sur un message en file : couper le tour en cours pour qu'il soit lu tout de suite. */
    now: 'Envoyer maintenant',
    nowAria: (who: string) => `Envoyer maintenant : ${who} s'arrête et lit ton message`,
    sendingNow: 'Envoi…',
    /** Le moment où un long tour se termine, à la place de la ligne. */
    doneIn: (took: string) => `fini en ${took}`,
    /** Durées courtes et calmes : « 40 s », « 3 min », « 1 h 05 ». */
    seconds: (n: number) => `${n} s`,
    minutes: (n: number) => `${n} min`,
    hours: (h: number, m: string) => `${h} h ${m}`,
  },
  en: {
    searching: (query: string) => `Searching: ${query}`,
    queued: 'will read your message next',
    waits: 'Queued',
    now: 'Send now',
    nowAria: (who: string) => `Send now: ${who} stops and reads your message`,
    sendingNow: 'Sending…',
    label: (working: string, queued: boolean) => (queued ? `${working}, will read your message next` : working),
    doneIn: (took: string) => `done in ${took}`,
    seconds: (n: number) => `${n} s`,
    minutes: (n: number) => `${n} min`,
    hours: (h: number, m: string) => `${h} h ${m}`,
  },
})
