import { defineMessages } from '../i18n.ts'

/** What weevils gives the person's own agent when an update set their changes aside (server/reapply.ts). */
export interface ReapplyFacts {
  /** The branch the update parked them on. */
  kept: string
  /** The weevils version they sat on (a commit), when known: their commits are base..kept. */
  base: string
  /** Their commits, oldest first: « abc1234 their message ». */
  commits: string[]
  /** The branch to commit on, already checked out in the agent’s copy. */
  branch: string
  /** weevils' own checkout (the live one: not for the agent to edit). */
  dir: string
  /** The updater, to hand the branch over with --take. */
  updater: string
  /** The version installed now, as the app names it. */
  version: string
}

const theirs = (f: ReapplyFacts) => (f.base ? `${f.base.slice(0, 7)}..${f.kept}` : f.kept)

export default defineMessages({
  fr: {
    title: 'Remettre tes propres changements',
    brief: (f: ReapplyFacts) =>
      `Remets les propres changements de la personne dans weevils : la dernière mise à jour les a mis de côté.\n\n` +
      `La mise à jour a installé weevils ${f.version} sans eux, parce qu’ils ne tenaient plus avec cette version : ils sont gardés sur la branche ${f.kept}` +
      (f.commits.length ? ` (${f.commits.length} commit${f.commits.length > 1 ? 's' : ''}) :\n${f.commits.map((c) => `- ${c}`).join('\n')}\n` : '.\n') +
      `Tu es dans une copie (un clone) du dépôt de weevils, à la version installée maintenant, sur la branche ${f.branch}. Le dépôt en marche (${f.dir}) est son origin : n’y modifie rien, pousse-y seulement ta branche.\n\n` +
      `1. Lis ce qu’ils faisaient et pourquoi : \`git log -p ${theirs(f)}\`${f.base ? '' : ' (ses commits à elle sont les plus récents, au-dessus de ceux de weevils)'} ; leurs messages disent ce que la personne voulait. Regarde ensuite ce que la nouvelle version a changé aux mêmes endroits.\n` +
      `2. Si un changement ne touche que l’apparence (couleurs, polices, espacements), mets-le plutôt dans sa propre couche (~/.config/weevils/custom/style.css, ou themes/my-<nom>.css : docs/themes.md « A theme of your own ») : une mise à jour n’y touche jamais.\n` +
      `3. Le reste, remets-le sur cette version (${f.base ? `\`git cherry-pick ${theirs(f)}\`` : 'cherry-pick de ses commits'}). En cas de conflit, garde les deux : ce que la personne voulait, et ce que la nouvelle version apporte. Ne défais jamais un changement de la nouvelle version (encore moins un correctif de sécurité) pour faire tenir le sien : adapte le sien.\n` +
      `4. Vérifie : \`npm ci --include=dev\` (cette copie n’a pas encore ses dépendances), puis \`npm run typecheck\`, les tests de ce que tu as touché et \`npm run build\`. Corrige ce qui échoue.\n` +
      `5. Commite tout sur ${f.branch}, pousse-la vers le dépôt en marche (\`git push -q origin ${f.branch}\`), puis passe-la : \`${f.updater} --take ${f.branch}\`. Elle installe ta branche avec la même vérification qu’une mise à jour, et revient seule à la version sans elle si weevils ne démarre pas. weevils redémarre entre-temps : attends la fin de la commande.\n` +
      `6. S’ils ne peuvent pas revenir proprement, arrête-toi là et laisse tout tel quel : la nouvelle version reste, ses changements restent sur ${f.kept}.\n\n` +
      `Termine par une phrase simple pour la personne : ce qui est revenu, ou pourquoi ça n’a pas pu.`,
  },
  en: {
    title: 'Bring back your own changes',
    brief: (f: ReapplyFacts) =>
      `Bring back the person’s own changes to weevils: the last update set them aside.\n\n` +
      `The update installed weevils ${f.version} without them because they no longer fitted that version: they are kept on the branch ${f.kept}` +
      (f.commits.length ? ` (${f.commits.length} commit${f.commits.length > 1 ? 's' : ''}):\n${f.commits.map((c) => `- ${c}`).join('\n')}\n` : '.\n') +
      `You are in a copy (a clone) of weevils’ repository, at the version installed now, on the branch ${f.branch}. The running checkout (${f.dir}) is its origin: change nothing there, only push your branch to it.\n\n` +
      `1. Read what they did and why: \`git log -p ${theirs(f)}\`${f.base ? '' : ' (their own commits are the newest, above weevils’ own)'}; their messages say what the person wanted. Then look at what the new version changed in the same places.\n` +
      `2. If a change is only about how weevils looks (colours, fonts, spacing), put it in their own layer instead (~/.config/weevils/custom/style.css, or themes/my-<name>.css: docs/themes.md « A theme of your own »): an update never touches it.\n` +
      `3. Bring the rest onto this version (${f.base ? `\`git cherry-pick ${theirs(f)}\`` : 'cherry-pick their commits'}). On a conflict keep both: what the person wanted, and what the new version brings. Never undo a change of the new version (a security fix least of all) to make theirs fit: adapt theirs.\n` +
      `4. Check: \`npm ci --include=dev\` (this copy has no dependencies yet), then \`npm run typecheck\`, the tests about what you touched, and \`npm run build\`. Fix what fails.\n` +
      `5. Commit everything on ${f.branch}, push it to the running checkout (\`git push -q origin ${f.branch}\`), then hand it over: \`${f.updater} --take ${f.branch}\`. It installs your branch with the same health check as an update, and goes back to the version without it by itself if weevils does not start. weevils restarts meanwhile: wait for the command to finish.\n` +
      `6. If they can’t come back cleanly, stop there and leave everything as it is: the new version stays, their changes stay on ${f.kept}.\n\n` +
      `End with one plain sentence for the person: what came back, or why it could not.`,
  },
})
