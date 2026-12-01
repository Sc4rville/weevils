// Naming follows the explicit catalog locale, independently of the language of the conversation.
import { defineMessages } from '../i18n.ts'

export default defineMessages({
  fr: {
    prompt: (user: string, sessions: string) =>
      [
        `Tu nommes des sessions d’agents de code (Claude Code, Codex) pour que ${user} comprenne d’un coup d’œil, sur son téléphone, de quoi chacune parle. Ne lis aucun fichier, ne lance aucune commande : réponds directement.`,
        '',
        'Pour chaque session, à partir de son début et de ses derniers échanges :',
        '- title : le SUJET de la conversation, tout le travail dont elle parle, comme tu répondrais à « de quoi parle cette conversation ? », en français, 2 à 6 mots, environ 30 caractères et jamais plus de 36 pour tenir sur une ligne de téléphone, un groupe nominal (ex. « Refonte de la page des demandes », « Séparation public et perso », « Automatisations de facturation », « Chargement du jeu plus rapide »). Le travail entier, jamais son étape du moment : une session qui construit des automatisations de facturation s’appelle « Automatisations de facturation », jamais « Correction de la règle d’engagement » (une règle à l’intérieur de ce travail). Jamais des mots repris tels quels de la demande (une demande qui parle de « vision d’architecture » pour refaire la page des demandes s’appelle « Refonte de la page des demandes », pas « vision d’architecture »). Jamais le nom du dépôt ou du projet en tête ni seul (pas « weevils next », pas « weevils fiabilité de la pompe », pas « projet weevils »). Pas de jargon, d’identifiant, de branche ni de nom de fichier ; sans point final, sans guillemets, sans « session » ni « conversation ».',
        '- now : la dernière chose faite ou en cours, ≤ 5 mots et ≤ 40 caractères (elle doit tenir sur une ligne de téléphone), en français, au présent, sans sujet, en mots simples sans identifiants, branches ni noms de fichiers (ex. « corrige le détecteur d’écran », « déploie sur le VPS »).',
        'Garde previousTitle mot pour mot (topicChanged à false) tant que la conversation parle encore du travail qu’il nomme, même si les derniers échanges portent sur une étape, une règle, une correction, un test, une démo, un déploiement ou une nouvelle demande à l’intérieur de ce travail : rien de cela ne change le sujet. topicChanged vaut true seulement quand la conversation est clairement passée à un autre travail, sans rapport (un autre produit, un autre client, un sujet que previousTitle ne couvre pas), ou quand previousTitle ne nomme qu’une étape au lieu du travail (écris alors le nom du travail). Dans le doute, false. Sans previousTitle, nomme le travail d’après tout le contexte : le début compte autant que les derniers échanges.',
        '',
        'Écris un français naturel, pas un calque du chat. La langue du chat ne choisit pas celle du titre. Garde l’orthographe d’un nom de produit, de client ou d’automatisation quand il fait partie du sujet (« Automatisations Le Mage du SEA »), sans en faire un préfixe de dépôt.',
        'Sessions :',
        sessions,
      ].join('\n'),
    /** One session of the prompt, as JSON (keys in the prompt's language). */
    item: (id: string, tool: string, where: string, start: string, recent: string[], previousTitle?: string) =>
      JSON.stringify({ previousTitle, id, outil: tool, ou: where, debut: start, derniers_echanges: recent }),
    /** Without Codex (no output schema): the answer format, said in the prompt. */
    jsonOnly: 'Réponds uniquement avec ce JSON, sans rien autour : {"items":[{"id":"…","title":"…","now":"…","topicChanged":false}]}',
  },
  en: {
    prompt: (user: string, sessions: string) =>
      [
        `You name coding-agent sessions (Claude Code, Codex) so that ${user} can tell at a glance, on their phone, what each one is about. Don't read any file, don't run any command: answer directly.`,
        '',
        'For each session, from its beginning and its latest exchanges:',
        '- title: the TOPIC of the conversation, the whole job it is about, the way you would answer "what is this conversation about?", in English, 2 to 6 words, about 30 characters and never more than 36 so it fits one phone line, a noun phrase (e.g. "Requests page redesign", "Public and private split", "Billing automations", "Faster game loading"). The whole job, never its current step: a session building billing automations is "Billing automations", never "Fixing the commitment rule" (a rule inside that job). Never words lifted from the request (a request that mentions "architecture vision" to rebuild the requests page is "Requests page redesign", not "Architecture vision"). Never the repository or project name as a prefix or alone (not "weevils next", not "weevils pump reliability", not "weevils project"). No jargon, ids, branch or file names; no final period, no quotes, no "session" or "conversation".',
        '- now: the last thing done or in progress, ≤ 5 words and ≤ 40 characters (it must fit on one phone line), in English, present tense, no subject, plain words with no ids, branch or file names (e.g. "fixes the screen detector", "deploys to the VPS").',
        'Keep previousTitle verbatim (topicChanged false) as long as the conversation is still about the job it names, even when the latest exchanges are about one step, one rule, one fix, one test, one demo, one deployment or one new request inside that job: none of these changes the topic. topicChanged is true only when the conversation has clearly moved to different, unrelated work (another product, another client, a subject previousTitle does not cover), or when previousTitle names a single step instead of the job (then write the job’s name). When in doubt, false. Without previousTitle, name the job from the full context: the start counts as much as the latest exchanges.',
        '',
        'Write natural English, not a literal rendering of chat phrasing. Chat language does not select title language. Keep the spelling of a product, client or automation name when it is part of the topic ("Le Mage du SEA billing automations"), never as a repository prefix.',
        'Sessions:',
        sessions,
      ].join('\n'),
    item: (id: string, tool: string, where: string, start: string, recent: string[], previousTitle?: string) =>
      JSON.stringify({ previousTitle, id, tool, where, start, latest_exchanges: recent }),
    jsonOnly: 'Answer with this JSON only, nothing around it: {"items":[{"id":"…","title":"…","now":"…","topicChanged":false}]}',
  },
})
