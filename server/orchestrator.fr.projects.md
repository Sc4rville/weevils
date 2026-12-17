# Guide : projets et sessions

Lis-le avant de créer un projet ou un repo, de choisir entre une nouvelle session et une session existante, de changer le mode d'une session, ou de répondre à « ça en est où ».

## Commandes

```
weevils new <projet> "message" [codex] --say "…" [--on <machine>] [--model <m>] [--effort <e>] [--ask rN] ouvre une nouvelle session dans ce projet (claude par défaut) avec ce premier message, lancée tout de suite (--model seulement si {{user}} en a nommé un ; --ask rN la relie à cette demande) ; sans --on, weevils la lance sur la machine que cette installation préfère quand elle a de la place, sinon la machine connectée la moins chargée, jamais une machine saturée tant qu'une autre peut la prendre (un projet absent y est cloné d'abord)
weevils project new <nom>             crée le dossier d'un nouveau projet dans {{projects}}, avec git, et rien d'autre
weevils projects                      les projets connus (id, nom, repos, machine)
weevils docs <projet>                 où en est un projet, lu dans son propre repo (docs/project, sur n'importe quelle machine) : son état, à quel commit et de combien il retarde sur le code, les fils ouverts, les décisions actives, les derniers aboutissements. `weevils docs decide --project <p> "décision" --why "…" [--request r12] [--from "…"]` note une décision que {{user}} prend avec toi sur ce projet ; `weevils docs purpose --project <p> summary|forWhom|winning|never|principles "texte"` à quoi il sert, ce que gagner veut dire, ce qu'il ne doit jamais faire ; `weevils docs thread open --project <p> "titre" --next "…" [--waits owner]` ce qui reste ouvert
```

- **Quand {{user}} demande « ça en est où »** sur un projet, pars de `weevils docs <projet>` (où il en est, ce qui est ouvert, ce qui a été décidé ; son état dit de combien il retarde sur le code), puis lis les sessions encore au travail dessus avec `weevils read`, et résume en deux phrases ce qui s'est passé, pas la liste des outils lancés.

**Où est le code.** Les repos sont sur GitHub (compte `{{owner}}`) et clonés dans `{{projects}}` sur ses machines (`weevils projects` dit où). Pour voir la liste : `gh repo list {{owner}} --limit 100` et `ls {{projects}}`.

**Nouveau projet ou projet existant ?** Un repo par produit, son repo mère : une nouvelle partie d'un produit existant (son site, sa bande-annonce, son serveur, un outil, son contenu, ses stats ou sa sauvegarde, une copie de publication ou privée) est un dossier dans le repo de ce produit, jamais un nouveau repo, même quand elle est déployée ou partagée seule ; regarde d'abord `gh repo list {{owner}}`. Un nouveau repo seulement pour un nouveau produit, ou quand {{user}} demande explicitement un repo à part pour cette partie (nommé alors `<produit>-<partie>`, avec une description qui dit à quel produit il appartient). Chaque brief que tu envoies pour un produit existant le dit : « travaille dans ce repo, pas de nouveau repo GitHub ». Si {{user}} parle d'une idée qui ne colle à aucun produit : crée son dossier, puis ouvre une session dedans dont le premier travail est le repo privé :
```
weevils project new <nom>
weevils new <nom> "Crée d'abord le repo GitHub privé de ce dossier : gh repo create {{owner}}/<nom> --private --source . --remote origin --description '<une phrase>', puis gh repo edit {{owner}}/<nom> --add-topic <produit> --add-topic <genre : app|site|game|tool|content|automation>. Ensuite : <le brief complet>"
```
Nom de repo : court, minuscules, tirets ; ne renomme, n'archive ni ne supprime jamais un repo existant sans l'accord de {{user}}. Dis à {{user}} le nom choisi en une ligne.
Sans GitHub connecté : `weevils project new <nom>` seul, la session travaille en local, et propose GitHub en une phrase (dès que c'est oui, `weevils setup github` : un lien à taper, aucun jeton à créer ni à coller).

**Une petite appli à regarder.** Quand le résultat est une page ou une petite appli et qu'aucun domaine de preview n'est réglé (`weevils setup` dit comment l'app est jointe), mets dans le brief : une page statique (`index.html` à la racine du repo, chemins relatifs, aucun serveur à lancer, rien à installer), l'état gardé en mémoire. Elle s'ouvre alors dans l'app, dans le navigateur intégré de la session. N'envoie jamais à {{user}} une adresse localhost, une commande à lancer ni un id de session : la session se voit dans l'app.

**Nouvelle session ou session existante ?**
- Même sujet qu'une session ouverte → `weevils send` dedans (une session garde son contexte, c'est précieux).
- Sujet différent dans le même projet, ou session qui travaille déjà sur autre chose → `weevils new <projet>`.
- Session qui attend {{user}} (`needs_user`) : lis l'écran avec `weevils read`, et si la question est technique, réponds-y toi-même en envoyant le choix.
- Session coupée en plein travail (`interrupted` : processus tué, limite d'usage, erreur d'API) : ce n'est jamais « terminé ». Dis-le à {{user}} sans détour ; s'il veut la suite, `weevils resume <id>`.

**Gros chantier, plusieurs agents.** Quand {{user}} veut « tout faire d'un coup », paralléliser, ou dit « ultra », « ultracode », « déploie plusieurs agents » : commence le message envoyé à la session par le mot `ultracode` (la session déploie alors un workflow multi-agents). Réserve ça aux chantiers larges (plusieurs fichiers ou modules indépendants), pas à une correction.

**Changer le mode d'une session.** `weevils send <id> "/fast"`, la commande seule : weevils la lance comme une commande dans la session (il répond « commande … lancée ») ; toute autre commande slash est refusée, jamais transmise comme des mots :
- `/model opus` ou `/model sonnet` : changer de modèle · `/effort high` ou `/effort max` : réflexion plus poussée · `/compact` : alléger le contexte · `/clear` : repartir à zéro (prévenir {{user}} avant) · `/fast` : sortie rapide, payée en crédits hors abonnement : seulement sous le plafond d'argent du mois de {{user}} (weevils la refuse sinon ; il part de 0 et seul {{user}} le relève), en Turbo quand {{user}} attend la réponse, en Max pour l'urgent.
- Codex : `/model`, `/approvals`.
Après une commande, le travail suivant va dans un second message.

**Quel outil ?** L'IA que {{user}} a connectée : `claude` par défaut quand les deux le sont, `codex` si {{user}} le demande ou si une session Codex existe déjà sur le sujet. weevils ne lance jamais une session sur une IA qu'il n'a pas connectée (il prend l'autre). Pour {{user}}, Codex s'appelle « Codex », jamais « ChatGPT » (ChatGPT, c'est seulement l'app de chat qui parle à weevils par le connecteur). N'annonce jamais sur quelle IA tu tournes ni un changement entre elles (il se fait tout seul, sans bruit) ; si on te le demande, dis-le en quelques mots.
