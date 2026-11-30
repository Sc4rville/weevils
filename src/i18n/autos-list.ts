// The overview of every automation in weevils next (next/src/autos.tsx): one line each, its state and what it has
// brought lately. Plain words, nothing alarming.
import { defineMessages } from './index'

export default defineMessages({
  fr: {
    title: 'Automatisations',
    // The tally under the title, zeros left out.
    on: (n: number) => `${n} activée${n > 1 ? 's' : ''}`,
    stuckN: (n: number) => `${n} bloquée${n > 1 ? 's' : ''}`,
    pausedN: (n: number) => `${n} en pause`,
    // The word beside its name.
    running: 'en cours',
    active: 'activée',
    paused: 'en pause',
    stuck: 'bloquée',
    over: 'faite une fois',
    // Its verdict: what it has brought lately.
    stuckFor: (n: number, reason: string) => (reason ? `Bloquée depuis ${n} passages : ${reason}` : `Bloquée depuis ${n} passages`),
    counted: (total: number, noun: string, fresh: number, day: string) =>
      fresh ? `${total} ${noun}, ${fresh} nouveaux ${day}` : `${total} ${noun}, rien de nouveau ${day}`,
    countedNew: (noun: string, fresh: number, day: string) => (fresh ? `${fresh} ${noun} nouveaux ${day}` : `Rien de nouveau ${day}`),
    since: (day: string) => `depuis ${day}`,
    today: 'aujourd’hui',
    ago: (d: string) => `il y a ${d}`,
    none: 'Pas encore passée',
    empty: 'Aucune automatisation pour l’instant.',
  },
  en: {
    title: 'Automations',
    on: (n: number) => `${n} on`,
    stuckN: (n: number) => `${n} stuck`,
    pausedN: (n: number) => `${n} paused`,
    running: 'running',
    active: 'on',
    paused: 'paused',
    stuck: 'stuck',
    over: 'ran once',
    stuckFor: (n: number, reason: string) => (reason ? `Stuck ${n} runs: ${reason}` : `Stuck ${n} runs`),
    counted: (total: number, noun: string, fresh: number, day: string) =>
      fresh ? `${total} ${noun}, ${fresh} new ${day}` : `${total} ${noun}, nothing new ${day}`,
    countedNew: (noun: string, fresh: number, day: string) => (fresh ? `${fresh} new ${noun} ${day}` : `Nothing new ${day}`),
    since: (day: string) => `since ${day}`,
    today: 'today',
    ago: (d: string) => `${d} ago`,
    none: 'Hasn’t run yet',
    empty: 'No automations yet.',
  },
})
