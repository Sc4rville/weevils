// The presence line (src/ui/convo/presence.tsx): someone at work in a conversation, and the moment a long turn ends.
import { defineMessages } from './index'
import type { BossDoing } from '../../shared/api.ts'

export default defineMessages({
  fr: {
    /** Ton message attend la fin du tour en cours (Snapshot.mainQueued, Session.queued). */
    searching: (query: string) => `Recherche : ${query}`,
    /** Ce que weevboss fait là, d'après ses actions enregistrées (server/boss-doing.ts). */
    doing: (d: BossDoing): string => d.kind === 'search' ? `Recherche « ${d.detail} »` : d.kind === 'web' ? `Lit ${d.detail}` : d.kind === 'read' ? `Lit ${d.detail}` : d.kind === 'edit' ? `Modifie ${d.detail}` : d.kind === 'code' ? (d.detail ? `Cherche « ${d.detail} » dans le code` : 'Cherche dans le code') : d.kind === 'helper' ? 'Demande à un assistant' : d.kind === 'say' ? d.detail : d.kind === 'tool' ? `Utilise ${d.detail}` : d.detail ? `Lance ${d.detail}` : 'Lance une commande',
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
    doing: (d: BossDoing): string => d.kind === 'search' ? `Searching "${d.detail}"` : d.kind === 'web' ? `Reading ${d.detail}` : d.kind === 'read' ? `Reading ${d.detail}` : d.kind === 'edit' ? `Editing ${d.detail}` : d.kind === 'code' ? (d.detail ? `Searching the code for "${d.detail}"` : 'Searching the code') : d.kind === 'helper' ? 'Asking a helper' : d.kind === 'say' ? d.detail : d.kind === 'tool' ? `Using ${d.detail}` : d.detail ? `Running ${d.detail}` : 'Running a command',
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
