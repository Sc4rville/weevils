// Messages of server/downloads.ts (shared downloads), read by agents through `weevils downloads` and `weevils fetch`.
import { defineMessages } from '../i18n.ts'

export default defineMessages({
  fr: {
    none: 'aucune autre machine connectée',
    off: 'le partage des téléchargements est éteint sur cette machine (weevils config set WEEVILS_SHARE_DOWNLOADS 1 le rallume)',
    offThere: (m: string) => `${m} : partage des téléchargements éteint sur cette machine-là`,
    offline: (m: string, since: string) => `${m} : hors ligne${since ? ` depuis ${since}` : ''}. Ses fichiers sont inaccessibles tant qu’elle n’est pas rallumée : dis-le à la personne et demande-lui de la rallumer, ne mets rien d’autre à la place.`,
    unknown: (m: string) => `aucune machine « ${m} » (weevils downloads les liste)`,
    online: (m: string) => `${m} (en ligne), son dossier Téléchargements, les plus récents d’abord :`,
    empty: (m: string) => `${m} (en ligne) : rien dans son dossier Téléchargements`,
    here: (p: string) => `ici : ${p}`,
    fetchIt: (m: string, n: string) => `weevils fetch ${m}:${n}`,
    notFound: (m: string, n: string) => `${m} n’a pas « ${n} » dans ses téléchargements (weevils downloads ${m} les liste)`,
    failed: (m: string, why: string) => `${m} : transfert impossible (${why})`,
    rule: 'Sers-toi du fichier lui-même, jamais d’un substitut (voix générée, image de banque). Les fichiers copiés sont ici dans ~/Downloads/<machine>/ ; weevils fetch <machine>:<nom> en rapporte un autre, binaire compris. Un travail lourd sur de gros fichiers, ou des fichiers qui doivent rester là-bas : lance-le sur cette machine (weevils do --on <machine> "…"). Une machine hors ligne : dis-le à la personne et demande-lui de la rallumer.',
    old: (m: string) => `${m} répond, mais son weevils est trop ancien pour partager ses téléchargements : il se met à jour seul dans la demi-heure`,
  },
  en: {
    none: 'no other machine connected',
    off: 'sharing downloads is off on this machine (weevils config set WEEVILS_SHARE_DOWNLOADS 1 turns it back on)',
    offThere: (m: string) => `${m}: sharing downloads is off on that machine`,
    offline: (m: string, since: string) => `${m}: offline${since ? ` since ${since}` : ''}. Its files cannot be reached until it is back online: tell the person so and ask them to turn it on; never use something else in its place.`,
    unknown: (m: string) => `no machine called "${m}" (weevils downloads lists them)`,
    online: (m: string) => `${m} (online), its Downloads folder, newest first:`,
    empty: (m: string) => `${m} (online): nothing in its Downloads folder`,
    here: (p: string) => `here: ${p}`,
    fetchIt: (m: string, n: string) => `weevils fetch ${m}:${n}`,
    notFound: (m: string, n: string) => `${m} has no "${n}" in its downloads (weevils downloads ${m} lists them)`,
    failed: (m: string, why: string) => `${m}: transfer failed (${why})`,
    rule: 'Use the file itself, never a stand-in (a generated voice, a stock image). Copied files are here in ~/Downloads/<machine>/; weevils fetch <machine>:<name> brings another, binary included. Heavy work on big files, or files that must stay there: run it on that machine (weevils do --on <machine> "…"). A machine offline: tell the person and ask them to turn it on.',
    old: (m: string) => `${m} answers, but its weevils is too old to share its downloads: it updates itself within half an hour`,
  },
})
