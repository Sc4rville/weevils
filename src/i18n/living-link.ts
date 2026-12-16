import { defineMessages } from './index'

export default defineMessages({
  fr: {
    frame: 'page',
    openTab: 'ouvrir dans un onglet',
    chat: 'conversation enregistrée',
    chatFrame: 'la conversation',
    kind: (k: string) => ({ opportunities: 'pistes', library: 'médiathèque', preview: 'aperçu', report: 'rapport', render: 'rendu', proposal: 'proposition' })[k] ?? k,
  },
  en: {
    frame: 'page',
    openTab: 'open in a tab',
    chat: 'saved chat',
    chatFrame: 'the chat',
    kind: (k: string) => ({ opportunities: 'opportunities', library: 'library', preview: 'preview', report: 'report', render: 'render', proposal: 'proposal' })[k] ?? k,
  },
})
