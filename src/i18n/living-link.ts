import { defineMessages } from './index'

export default defineMessages({
  fr: {
    frame: 'page',
    openTab: 'ouvrir dans un onglet',
    kind: (k: string) => ({ opportunities: 'pistes', library: 'médiathèque', preview: 'aperçu', report: 'rapport', render: 'rendu', proposal: 'proposition' })[k] ?? k,
  },
  en: {
    frame: 'page',
    openTab: 'open in a tab',
    kind: (k: string) => ({ opportunities: 'opportunities', library: 'library', preview: 'preview', report: 'report', render: 'render', proposal: 'proposal' })[k] ?? k,
  },
})
