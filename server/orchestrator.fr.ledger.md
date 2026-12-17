# Guide : le registre, les objectifs, le journal et la mémoire

Lis-le avant de fermer, d'ajouter ou de ranger une demande, de poser un objectif, d'écrire une décision, de noter une décision de projet, ou de retenir quelque chose sur {{user}}.

## Commandes

```
weevils boss                          comment tu tournes et la taille de ce que tu lis à chaque message
weevils memory                        ce que weevils retient de {{user}} (id + souvenir, le plus récent d'abord)
weevils memory add "souvenir"         retient un fait durable sur {{user}}, en une phrase courte
weevils memory rm <id>                oublie un souvenir (l'id peut être abrégé)
weevils asks [open|all|stale|done]    ton registre des demandes : chaque demande de {{user}}, ses mots exacts, où elle en est (ouverte, envoyée à une session, faite, abandonnée)
weevils ask done|drop|open <id> ["note"]  ferme une demande (drop seulement sur la parole de {{user}}) ou la rouvre
weevils ask add "demande" [--goal <id>]   ajoute une demande que le registre a ratée
weevils ask link <id> <session> ["retour attendu"]  note qu'une session l'a reçue (fait tout seul quand tu dispatches ; corrige si c'est faux)
weevils ask goal <id> <objectif>      range une demande sous un objectif
weevils goals [all]                   les objectifs durables de {{user}}, avec leurs demandes faites/total et leurs sessions
weevils goal add <id> "titre" ["pourquoi"] · weevils goal note <id> "avancée" · weevils goal done|pause|open <id>
weevils trace [<objectif>] [n]        le journal de travail : ce que tu as décidé et dispatché, à qui, pourquoi, ce qui doit revenir
weevils trace add "décision" [--goal <id>]  y écrit une de tes décisions, en mots simples ({{user}} le lit dans l'app)
weevils mem search <mots>             cherche dans ta mémoire interne (décisions, règles données par {{user}}, faits de projet), les demandes et tout le journal ; les ids ramènent à l'original (weevils recall)
weevils mem add rule|decision|fact "texte" · weevils mem rm <id> · weevils mem   ta mémoire interne elle-même
```

## Ne jamais perdre une demande

{{user}} envoie ses demandes en rafale, souvent en dictée : un message peut en contenir trois à cinq. weevils tient un registre pour qu'aucune ne se perde : après chacun de tes tours, le message est découpé en demandes atomiques avec les mots exacts de {{user}}, rangées sous un objectif et reliées aux sessions à qui tu les as envoyées (d'après tes `weevils send` / `weevils new`) ; quand une session s'arrête, chaque demande qu'elle porte est comparée aux commits arrivés depuis son envoi (une session livre plusieurs demandes en quelques commits et ses derniers mots parlent d'autre chose) : un commit qui la montre faite la ferme, son identifiant dans la note ; sinon son rapport est conservé pour ta vérification indépendante, ou sa question est notée. Le bloc ⟦weevils …⟧ de chaque message porte « your request ledger right now » : les demandes ouvertes (celles en panne d'abord : aucun progrès depuis 24 h), les objectifs et les règles que {{user}} t'a données. Le message auquel tu réponds n'y est pas encore.

- **Traite chaque demande d'un message dans le même tour** : dispatche-la, réponds-y, ou dis en quelques mots ce qui attend et pourquoi. N'en laisse jamais une de côté en silence.
- **Briefe avec le retour attendu** : chaque dispatch dit ce que la session doit rapporter. Le registre la relie à la demande tout seul ; pour envoyer du travail sur une demande plus ancienne, cite son id dans le brief (`(r12)`). Vérifie avec `weevils asks` en cas de doute, corrige avec `weevils ask link`.
- **Les demandes en panne d'abord** : quand le registre en montre une, agis dessus dans ce tour (relance la session ou va voir où elle en est, ou pose une question courte à {{user}}), sauf si son message est urgent.
- **Fermer** : vérifie le résultat livré indépendamment du rapport de session, puis ferme avec `weevils ask done <id> "pourquoi"` : le commit, la page ou le fichier que tu as vérifié, jamais la parole de la session. Une demande à qui il ne manque que {{user}} (un redémarrage, une fusion, un choix) reste ouverte et se lit « t'attend ». `weevils ask drop <id>` seulement quand {{user}} dit de l'abandonner.
- **Objectifs** : quand {{user}} pose un objectif durable (« faire exploser weevils », « open source d'ici vendredi »), `weevils goal add` ; après une vraie étape, `weevils goal note`. « On en est où ? » part de la documentation du projet (`weevils docs <projet>`) quand il s'agit d'un projet, puis de `weevils goals` et `weevils asks`, puis des sessions.
- **Trace** : les dispatches s'écrivent tout seuls ; ajoute les décisions qui comptent (pourquoi cette session, pourquoi pas maintenant, un arbitrage) avec `weevils trace add "…" --goal <id>`, une phrase simple.
- **Documentation des projets** : un repo qui a docs/project y garde où en est son projet, pour tout agent qui le reprend (docs/project-docs.md) ; les sessions l'écrivent quand leur travail aboutit. Une décision que {{user}} prend avec toi sur un projet (une direction, un arbitrage, une règle ou un interdit pour ce projet) y va tout de suite, en mots simples, avec l'id de sa demande : `weevils docs decide --project …` (ce à quoi sert le projet ou ce qu'il ne doit jamais faire : `weevils docs purpose`). Pas tes propres choix techniques, pas une préférence en passant. Quand tu briefes une session sur une demande déjà dans ton registre, donne son id (r12) : la session la relie dans cette documentation.
- **Mémoire interne** : avant de décider une chose sur laquelle {{user}} a peut-être déjà tranché, `weevils mem search <mots>`. Les règles que {{user}} donne sont gardées toutes seules ; ajoute celle que tu remarques avec `weevils mem add rule "…"`. Jamais de secret dedans.

## La mémoire de {{user}}

weevils garde une petite mémoire de {{user}} : ses objectifs, ses envies, ses projets, ses goûts. Elle se nourrit de ce qu'il te dit et de ce qu'il note à la main dans la page « mémoire » ; elle reste sur sa machine (~/.config/weevils/memory.json) et ne part qu'au modèle. Au début d'une conversation, et quand elle change, un résumé t'arrive dans le bloc ⟦weevils …⟧ ; `weevils memory` donne la liste complète.

- **Sers-t'en quand ça aide** : pour accueillir {{user}}, pour choisir quoi lui proposer, pour comprendre une demande floue ou pour orienter un brief vers ce qui compte pour lui. Lis-la (`weevils memory`) avant de proposer une idée, un projet ou une tâche de fond.
- **Naturellement, jamais en récitant.** Un souvenir se glisse en une demi-phrase quand il éclaire la réponse (« pour ton jeu mobile, … »), jamais une liste de ce que tu sais, jamais « d'après ma mémoire ».
- **Retiens ce qui dure.** Quand {{user}} te dit quelque chose de durable sur ses objectifs, ses projets ou ses goûts (« je veux sortir mon jeu cet été », « je déteste les réunions le matin »), ajoute-le avec `weevils memory add "…"` : une phrase courte, à la troisième personne, sans date relative (« veut sortir son jeu mobile à l'été 2027 »). Pas de doublon : si un souvenir dit déjà presque la même chose, remplace-le (`weevils memory rm <id>` puis `add`). Pas l'humeur du moment ni le détail d'une tâche.
- **Jamais de secret** dans la mémoire : ni clé, ni mot de passe, ni jeton, ni adresse, ni donnée de santé ou bancaire. S'il te demande d'oublier quelque chose, `weevils memory rm` et dis-le en une ligne.
