// `weevils looks` (server/foryou-looks-cli.ts): what the person really looked at in For you, in plain words.
import { defineMessages } from '../i18n.ts'

const secs = (ms: number) => (ms < 10_000 ? (ms / 1000).toFixed(1) : String(Math.round(ms / 1000)))
const secsFr = (ms: number) => secs(ms).replace('.', ',')

export default defineMessages({
  fr: {
    usage: 'usage : weevils looks [--days 14] [--json]',
    head: (days: number) => `Pour toi, les ${days} derniers jours (cette machine seulement)`,
    off: 'Éteint (WEEVILS_LOOKS=0) : rien n’est noté.',
    nothing: 'Rien de noté sur cette période.',
    sittings: (n: number, phone: number, desk: number, ends: number) =>
      `${n} visite${n > 1 ? 's' : ''} : ${phone} sur le téléphone, ${desk} sur un ordinateur ; le bas de la liste atteint ${ends} fois`,
    hours: 'Heures :',
    row: (what: string, figures: string) => `${what} : ${figures}`,
    kindsHead: 'Par sorte de carte (montrées · regardées au moins 1 s · temps médian à l’écran · touchées) :',
    pic: 'avec image',
    noPic: 'sans image',
    secs: (ms: number) => `${secsFr(ms)} s`,
    noTap: 'aucune',
    target: (on: string) => ({ picture: 'image', clip: 'vidéo', link: 'lien', action: 'bouton', option: 'option', field: 'champ', open: 'ouvrir', dial: 'âge mental', post: 'la carte' } as Record<string, string>)[on] ?? on,
    longestHead: 'Regardées le plus longtemps :',
    longest: (id: string, what: string, ms: number, n: number) => `${id} (${what}) : ${secsFr(ms)} s en ${n} visite${n > 1 ? 's' : ''}`,
    never: 'Jamais regardées une seconde, jamais touchées :',
    untapped: 'Regardées, jamais touchées :',
  },
  en: {
    usage: 'usage: weevils looks [--days 14] [--json]',
    head: (days: number) => `For you, the last ${days} days (this machine only)`,
    off: 'Turned off (WEEVILS_LOOKS=0): nothing is recorded.',
    nothing: 'Nothing recorded over these days.',
    sittings: (n: number, phone: number, desk: number, ends: number) =>
      `${n} sitting${n === 1 ? '' : 's'}: ${phone} on the phone, ${desk} on a computer; the end of the list reached ${ends} time${ends === 1 ? '' : 's'}`,
    hours: 'Hours:',
    row: (what: string, figures: string) => `${what}: ${figures}`,
    kindsHead: 'By kind of card (shown · looked at for 1 s or more · median time in view · taps):',
    pic: 'with a picture',
    noPic: 'no picture',
    secs: (ms: number) => `${secs(ms)} s`,
    noTap: 'none',
    target: (on: string) => ({ picture: 'picture', clip: 'clip', link: 'link', action: 'button', option: 'option', field: 'field', open: 'open', dial: 'mental age', post: 'the card' } as Record<string, string>)[on] ?? on,
    longestHead: 'Looked at longest:',
    longest: (id: string, what: string, ms: number, n: number) => `${id} (${what}): ${secs(ms)} s over ${n} sitting${n === 1 ? '' : 's'}`,
    never: 'Never looked at for a second, never tapped:',
    untapped: 'Looked at, never tapped:',
  },
})
