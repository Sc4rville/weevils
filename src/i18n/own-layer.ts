import { defineMessages } from './index'

// The person's own layer (src/custom-layer.ts): the one calm line when the app opened without it.
export default defineMessages({
  fr: {
    leftOut: 'Tes retouches ont été laissées de côté cette fois : elles empêchaient weevils de s’ouvrir. Demande à weevboss d’y jeter un œil.',
    safe: 'Ouvert sans tes retouches.',
    ok: 'OK',
  },
  en: {
    leftOut: 'Your own touches were left out this time: they kept weevils from opening. Ask weevboss to look at them.',
    safe: 'Opened without your own touches.',
    ok: 'OK',
  },
})
