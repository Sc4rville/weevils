import { defineMessages } from './index'

export default defineMessages({
  fr: {
    frame: 'page',
    openTab: 'ouvrir dans un onglet',
    chat: 'conversation enregistrée',
    chatFrame: 'la conversation',
    chatApp: 'l’assistant',
    chatWith: (app: string) => `conversation avec ${app}`,
    chatEmpty: 'Cette conversation n’a encore aucun message enregistré.',
    chatGone: 'Conversation introuvable',
    chatGoneLine: 'Cette conversation n’est pas (ou plus) dans ton weevbook.',
    kind: (k: string) => ({ opportunities: 'pistes', library: 'médiathèque', preview: 'aperçu', report: 'rapport', render: 'rendu', proposal: 'proposition' })[k] ?? k,
  },
  en: {
    frame: 'page',
    openTab: 'open in a tab',
    chat: 'saved chat',
    chatFrame: 'the chat',
    chatApp: 'the assistant',
    chatWith: (app: string) => `chat with ${app}`,
    chatEmpty: 'This chat has no saved messages yet.',
    chatGone: 'Chat not found',
    chatGoneLine: 'This chat is not (or no longer) in your weevbook.',
    kind: (k: string) => ({ opportunities: 'opportunities', library: 'library', preview: 'preview', report: 'report', render: 'render', proposal: 'proposal' })[k] ?? k,
  },
})
