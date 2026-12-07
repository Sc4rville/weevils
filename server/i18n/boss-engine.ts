// The engine weevboss runs on, picked by the person (server/boss-engine.ts): the one line it may answer.
import { defineMessages } from '../i18n.ts'

export default defineMessages({
  fr: {
    notConnected: (name: string) => `${name} n’est pas encore connecté : connecte-le d’abord, puis je passe dessus.`,
    unknown: 'Je connais Claude et ChatGPT.',
    switchedOff: (name: string) => `${name} est coupé dans ton usine : rallume-le là-bas d’abord.`,
  },
  en: {
    notConnected: (name: string) => `${name} isn’t connected yet: connect it first, then I’ll switch to it.`,
    unknown: 'I know Claude and ChatGPT.',
    switchedOff: (name: string) => `${name} is turned off in your factory: turn it back on there first.`,
  },
})
