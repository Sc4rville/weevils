// Proposal pages (server/proposals.ts, docs/LINKS.md « Proposals »): why `weevils page proposal` refuses, the words a
// choice is sent back with, the question « Explain » asks, and the For you card that points to the page.
import { defineMessages } from '../i18n.ts'

/** The ticked items as the source reads them: one per line, its id and its request in the ledger. */
type Picked = { id: string; title: string; ask?: string }
const list = (items: Picked[]) => items.map((i, n) => `${n + 1}. ${i.title} (${i.id}${i.ask ? ` · ${i.ask}` : ''})`).join('\n')

export default defineMessages({
  fr: {
    invalid: (field: string) => `proposition illisible (${field}). Le format : {"title":"…","why":"une ligne : ce qu’il y a à choisir","items":[{"id":"court-id","title":"l’option en mots simples","what":"une phrase : ce qu’on obtient","cost":"une ligne : coût ou risque (facultatif)","details":"quelques paragraphes pour « Expliquer » (facultatif)"}],"session":"<id> (facultatif : par défaut la session qui publie)","ask":"r12 (facultatif)"}`,
    noSession: (id: string) => `aucune session unique ne commence par ${id}`,
    notFound: 'page introuvable',
    noItem: 'cette option n’est plus sur la page',
    nothing: 'rien de coché à envoyer',
    yours: 'seulement depuis l’app, par toi',
    noTalk: 'les explications ne tournent pas sur ce weevils',
    /** In the source session, as the person's own message. */
    toSession: (o: { title: string; path: string; picked: Picked[]; notNow: string[] }) =>
      `Sur ta page « ${o.title} » (${o.path}), j’ai coché ${o.picked.length === 1 ? 'celle-ci' : `ces ${o.picked.length}`} à construire :\n${list(o.picked)}` +
      `${o.notNow.length ? `\n\nPas maintenant : ${o.notNow.join(' ; ')}.` : ''}` +
      `\n\nConstruis-les. Chacune est une demande du registre (son id entre parenthèses) : si tu en confies une à une autre session, weevils ask link <demande> <session>. La page suit leur état d’elle-même ; weevils page proposal ${o.path.split('/').pop()} la relit.`,
    /** In weevboss's thread when the source is gone: what the person sees. */
    toBoss: (o: { title: string; path: string; picked: Picked[] }) => `Sur la page [${o.title}](${o.path}), construis ${o.picked.length === 1 ? 'celle que j’ai cochée' : `les ${o.picked.length} que j’ai cochées`} :\n${o.picked.map((i) => `- ${i.title}`).join('\n')}`,
    /** …and what weevboss alone reads with it. */
    bossBrief: (o: { from: string; session?: string; asks: string[]; slug: string }) =>
      `l'utilisateur a coché ces options sur une page de proposition publiée par ${o.from}${o.session ? ` (session ${o.session}, qui ne tourne plus)` : ''}. ` +
      `Elles sont déjà dans ton registre (${o.asks.join(', ')}) : ne les recrée pas. Confie-les (weevils new / do / send) et relie chacune à sa session avec weevils ask link <demande> <session>. ` +
      `weevils page proposal ${o.slug} montre la page et l'état de chaque option. C'est son choix : ne le redemande pas, dis en une ligne ce qui part.`,
    /** The first question « Explain » asks, in the language the page is read in. */
    explain: (o: { title: string; why: string; item: string; what: string; cost?: string; details?: string; others: string[] }) =>
      `Explique-moi cette option de la page « ${o.title} » (${o.why}) :\n« ${o.item} » : ${o.what}${o.cost ? ` (${o.cost})` : ''}` +
      `${o.details ? `\n\nCe que la page en dit :\n${o.details}` : ''}` +
      `${o.others.length ? `\n\nLes autres options de la page : ${o.others.join(' ; ')}.` : ''}` +
      `\n\nEn mots simples, pour moi : ce que c'est, ce que j'y gagne, ce que ça coûte ou risque, et si tu le ferais. Quelques phrases courtes, sans jargon, sans liste.`,
    where: (title: string) => `la page « ${title} »`,
    followUp: 'Et ma question :',
  },
  en: {
    invalid: (field: string) => `unreadable proposal (${field}). The format: {"title":"…","why":"one line: what there is to choose","items":[{"id":"short-id","title":"the option in plain words","what":"one sentence: what you get","cost":"one line: cost or risk (optional)","details":"a few paragraphs for « Explain » (optional)"}],"session":"<id> (optional: the publishing session by default)","ask":"r12 (optional)"}`,
    noSession: (id: string) => `no single session starts with ${id}`,
    notFound: 'page not found',
    noItem: 'this option is no longer on the page',
    nothing: 'nothing ticked to send',
    yours: 'only from the app, by you',
    noTalk: 'explanations do not run on this weevils',
    toSession: (o: { title: string; path: string; picked: Picked[]; notNow: string[] }) =>
      `On your page "${o.title}" (${o.path}), I ticked ${o.picked.length === 1 ? 'this one' : `these ${o.picked.length}`} to build:\n${list(o.picked)}` +
      `${o.notNow.length ? `\n\nNot now: ${o.notNow.join('; ')}.` : ''}` +
      `\n\nBuild them. Each one is a request of the ledger (its id in brackets): if you hand one to another session, weevils ask link <request> <session>. The page follows their state by itself; weevils page proposal ${o.path.split('/').pop()} reads it again.`,
    toBoss: (o: { title: string; path: string; picked: Picked[] }) => `On the page [${o.title}](${o.path}), build ${o.picked.length === 1 ? 'the one I ticked' : `the ${o.picked.length} I ticked`}:\n${o.picked.map((i) => `- ${i.title}`).join('\n')}`,
    bossBrief: (o: { from: string; session?: string; asks: string[]; slug: string }) =>
      `the user ticked these options on a proposal page published by ${o.from}${o.session ? ` (session ${o.session}, no longer running)` : ''}. ` +
      `They are already in your ledger (${o.asks.join(', ')}): do not record them again. Hand them out (weevils new / do / send) and link each one to its session with weevils ask link <request> <session>. ` +
      `weevils page proposal ${o.slug} shows the page and the state of each option. It is their choice: do not ask it again, say in one line what is set off.`,
    explain: (o: { title: string; why: string; item: string; what: string; cost?: string; details?: string; others: string[] }) =>
      `Explain this option of the page "${o.title}" (${o.why}):\n"${o.item}": ${o.what}${o.cost ? ` (${o.cost})` : ''}` +
      `${o.details ? `\n\nWhat the page says about it:\n${o.details}` : ''}` +
      `${o.others.length ? `\n\nThe page's other options: ${o.others.join('; ')}.` : ''}` +
      `\n\nIn plain words, for me: what it is, what I get, what it costs or risks, and whether you would do it. A few short sentences, no jargon, no list.`,
    where: (title: string) => `the page "${title}"`,
    followUp: 'And my question:',
  },
})
