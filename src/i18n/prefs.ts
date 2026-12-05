import { defineMessages } from './index'

export default defineMessages({
  fr: {
    language: 'langue',
    closeLanguage: 'fermer le choix de langue',
    followDefault: (name: string) => `par défaut (${name})`,
    timeZone: 'fuseau horaire',
    tzAuto: (city: string) => `automatique (${city})`,
    tzOther: 'un autre fuseau',
    updates: 'mises à jour',
    updatesOn: 'automatiques',
    updatesOff: 'coupées',
    updatesOnMeta: 'toutes seules, quand rien ne travaille',
    updatesOffMeta: 'weevils reste sur sa version',
    engine: 'weevboss tourne sur',
    connect: 'connecter',
  },
  en: {
    language: 'language',
    closeLanguage: 'close language choices',
    followDefault: (name: string) => `default (${name})`,
    timeZone: 'time zone',
    tzAuto: (city: string) => `automatic (${city})`,
    tzOther: 'another zone',
    updates: 'updates',
    updatesOn: 'automatic',
    updatesOff: 'off',
    updatesOnMeta: 'by itself, when nothing is working',
    updatesOffMeta: 'weevils stays on its version',
    engine: 'weevboss runs on',
    connect: 'connect',
  },
})
