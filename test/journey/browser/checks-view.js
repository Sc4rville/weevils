// Reviewed history for the two installed revisions. A commit touching a
// feature is not proof that the exact symptom was fixed and then reintroduced.
{
 const titles={
   access:'Où trouver le code d’accès ?',latency:'Réponse en 5 s ou moins',automation:'Automatisations en 2 s',
   sleep:'Plus de « Sleep mode »',models:'Version exacte de Claude',projects:'Projets GitHub publics',
   requests:'Demandes compréhensibles',feed:'For you clair et fiable',working:'Étoiles et sessions visibles',
   trust:'Installation et accord pour l’IA',mockup:'Téléphone sur le site'
 }
 const method={
   trust:'Installation sans ouverture publique ni mise à jour automatique. Sous Linux, le banc ne demande pas de mot de passe administrateur. Les deux abonnements sont présents avant l’ouverture de l’application. Le test vérifie les boutons, les clics et les autorisations enregistrées. Opus évalue les explications. Les messages du terminal sont résumés et évalués selon une grille fixe.',
   mockup:'Le premier écran ne contient aucun téléphone. Les deux scènes suivantes sont capturées avec les animations réduites. Mesure par rapport au centre de la zone illustrée, avec une tolérance de 2 px. Minimum retenu pour le test de taille, 200 px de large, sans débordement ni texte caché. Le designer juge aussi la lisibilité et l’équilibre.',
   access:'Première ouverture sans le lien personnel. Le test du parcours utilise ensuite le lien de l’installation. Le champ du code est masqué.',
   latency:'Du toucher à la réponse exacte visible. Un calcul différent par moteur, dans le même fil, Claude en premier. Cible de 2 à 5 s, plus rapide accepté. Un essai ne mesure pas la vitesse habituelle.',
   automation:'De la sélection de la première automatisation au chargement de ses données et de sa fiche. Seuil de 2 s choisi pour ce test. Le geste pour fermer le menu est compté séparément.',
   sleep:'Recherche du texte anglais sur deux écrans. La proposition de test reste inactive.',
   models:'Les choix Opus et Sonnet doivent indiquer leur version. Aucune version précise n’est présumée disponible.',
   projects:'L’application clone chalk et chalk-template depuis GitHub. Le test compare les révisions, vérifie les dossiers sans modification et leur regroupement avant et après épinglage, jusque dans les fichiers. La liste privée du compte et la synchronisation entre machines restent à vérifier.',
   requests:'Un nouvel agent Opus examine la liste et, si possible, une demande ouverte. Il doit comprendre ce qui attend une action.',
   working:'Chaque étoile doit correspondre à une ligne de session en cours. Les étoiles des titres de projets répètent une activité déjà comptée. Le test vérifie les étoiles dessinées, le nombre annoncé au lecteur d’écran et le compteur de la machine. Le cas hors ligne rejoue le traitement du serveur sans déconnecter de machine réelle.',
   feed:'Un agent examine le fil avant et après une tâche impossible. Codex confirme que la facture demandée manque. Le test vérifie si For you range cette réponse parmi les résultats. Le résultat complet de la première tâche doit rester visible sans défiler.'
 }
 const history={
   trust:['Accord corrigé et livré sur les deux versions. Le 4 décembre, vérifier Claude par une vraie réponse lançait déjà une requête dès l’accueil. Le 5, le choix explicite est devenu obligatoire. Depuis le 23, next vérifie la connexion enregistrée après le clic sans demander une réponse au modèle. L’explication de la réutilisation du compte reste absente depuis le début.','66cbd251','b67984eb','baa8037f','5ce3394c'],
   mockup:['Jamais corrigé dans « Say it once ». Depuis le 27 novembre, la maquette est ancrée à droite et le titre de la session commence à la hauteur de l’encoche. La scène avec deux téléphones ajoutée le 17 décembre est distincte. Les deux versions utilisent le même fichier.','17f40afe','c760e79a'],
   access:['Déjà livré. Le lien direct évite la saisie. Le texte sans lien ne dit toujours pas où trouver le code.','e8066e33','b415891c'],
   latency:['Déjà livré. La prise en charge des messages venus de ChatGPT a été accélérée. Cela ne garantit pas une réponse complète dans l’application.','76d00eda'],
   automation:['Le nouvel aperçu était déjà livré. Sur next, la fermeture automatique du menu concerne uniquement Connections.','905a6465','3450fe0a'],
   sleep:['Déjà livré. Le changement du déclencheur conserve les horaires de secours. La mention reste dans le texte de la proposition.','cdb263ef','8dccbdb0'],
   models:['Déjà livré. Le sélecteur propose des familles. Le changement sur next permet de préparer un autre moteur, sans ajouter les numéros de version.','af01dc84','b084260a'],
   projects:['Le premier contrôle se limitait au regroupement avant épinglage. Il ne vérifiait pas les dossiers accessibles ensuite. Sur next, deux correctifs concernent la restauration et les copies sur une machine de secours. Le cas privé reste ouvert.','43707202','a658ad51','121c146f'],
   requests:['La première simplification était livrée. Seul next recalcule les états selon les dernières preuves. Pourtant, sur les deux captures, la copie terminée figure encore sous « About to start ».','3d0ea0a7','bb0c401a'],
   working:['Le compteur lit toutes les sessions en cours non archivées. Le menu sélectionne d’abord les projets à afficher. Depuis le 27 novembre, il écarte aussi une session sans dépôt tant qu’elle a moins de deux messages. Sur next, un projet actif reste visible même désépinglé. Rien ne permet d’identifier la session manquante lors du signalement initial.','7fec1a2a','e88ba794','61f6fd71','64507246','6d96414d','0d4d705d'],
   feed:['Corrigé sur next pour la facture, pas encore livré. Le premier changement écarte explicitement cette tentative du fil. Le second affine le tri des échecs. Lors du premier contrôle, les questions masquaient le résultat.','0b4697a9','ed24dc5f']
 }
 const caption={access:'Code',reply:'Claude',codexreply:'Codex',claudetimeout:'Attente Claude',codextimeout:'Attente Codex',automation:'Fiche',covered:'Menu ouvert',sleep:'Proposition',models:'Modèles',projects:'Projets',pinnedproject:'Après épinglage',projectfiles:'Dossiers du projet',requests:'Liste',expanded:'Détail',clutter:'Fil',invoice:'Classement',missing:'Échec',feed:'Carte',session:'Session'}
 const workLabels={young:'Au démarrage, sans dépôt',loose:'Puis, dès deux messages',unpinned:'Projet désépinglé',finished:'Session qui vient de finir',offline:'Machine hors ligne'}
 function workTable(detail,k,work){
   const source=data[k]
   if(work.cases.young.phone||work.cases.young.desktop)add(detail,'p',work.captured?'La première ligne rejoue le démarrage enregistré.':'Le démarrage est simulé en ramenant le compteur à un message.','hint')
   if(work.run)$('run').append(' / Étoiles · '+source.result.version+' '+work.revision+' · Run '+work.run)
   const head=add(detail,'div',null,'counts')
   add(head,'small','Étoiles / lignes')
   for(const name of ['Tél.','Ordi'])add(head,'b',name)
   for(const [part,title] of Object.entries(workLabels)){
     const step=work.cases[part]
     const block=add(detail,'details',null,'counter')
     const summary=add(block,'summary',null,'counts')
     add(summary,'span',title)
     for(const device of ['phone','desktop']){
       const d=step[device]
       add(summary,'b',d?d.pixels+' / '+d.rows:'—',d?(d.ok?'pass':'fail'):'')
     }
     if(part==='unpinned')add(block,'p',step.machine===undefined?'Compteur de la machine non vérifié.':'La machine indique '+step.machine+' sessions en cours.','hint')
     for(const view of ['phone','desktop']){
       const d=step[view]
       if(!d)continue
       if(d.sky!==d.pixels)add(block,'p','Le lecteur d’écran annonce '+d.sky+' sessions.','hint')
       const pair=add(block,'div',null,'proofs')
       for(const suffix of ['stars','rows',...(part==='unpinned'&&view==='desktop'?['machinecount']:[])]){
         const name=view+'-'+(suffix==='machinecount'?suffix:part+suffix)
         const shot=source.shots[name]
         if(!shot)continue
         const text=({stars:'Étoiles',rows:'Menu',machinecount:'Machine'})[suffix]+' · '+(view==='phone'?'tél.':'ordi')
         const button=add(pair,'button')
         const img=add(button,'img')
         img.alt=text
         img.loading='lazy'
         img.src=shot.path
         button.append(text)
         button.onclick=()=>open(shot.path)
         if(source.approved&&shot.diff?.count)add(pair,'button','Écart').onclick=()=>open('diff-'+shot.path)
       }
     }
   }
 }
 function firstUse(detail,k,key,finding){
   const audit=finding.audit
   const show=(host,view,step,label)=>{
     const shot=data[k].shots[view+'-'+step]
     if(!shot)return
     const b=add(host,'button')
     const img=add(b,'img')
     img.alt=label
     img.loading='lazy'
     img.src=shot.path
     b.append(label)
     b.onclick=()=>open(shot.path)
     if(data[k].approved&&shot.diff?.count)add(host,'button','Écart').onclick=()=>open('diff-'+shot.path)
   }
   const opinion=(host,label,r)=>{
     const p=add(host,'p')
     add(p,'strong',(r.clear===true?'✓ ':r.clear===false?'✗ ':'— ')+label+' · ')
     p.append(r.why??'Avis Opus indisponible.')
   }
   if(key==='mockup'){
     for(const {w,mockup:m,voice,design,ok} of audit.widths){
       const box=add(detail,'details',null,'counter')
       const title=add(box,'summary')
       add(title,'b',ok===true?'✓ ':ok===false?'✗ ':'— ',ok===true?'pass':ok===false?'fail':'')
       title.append('Écran '+w+' px')
       if(m.ok!==null){
         title.append(' · '+(Math.abs(m.offset)<=2?'centré':Math.abs(m.offset)+' px à '+(m.offset>0?'droite':'gauche')))
         const fit=m.clipped?'Le téléphone dépasse de l’écran.':m.fit?'L’image remplit bien le cadre.':'L’image ne remplit pas le cadre.'
         add(box,'p','« Say it once » · '+m.width+' × '+m.height+' px. '+fit+(m.overlap?' L’encoche couvre '+m.overlap+' px de texte.':''))
       }
       if(voice.ok!==null)add(box,'p','« Think out loud » · '+voice.width+' × '+voice.height+' px. '+(w===1440?'Deux téléphones côte à côte.':Math.abs(voice.offset)<=2?'Téléphone centré.':'Décalage de '+voice.offset+' px.'))
       opinion(box,'Designer Opus',design)
       if(m.overlap&&m.top&&!m.clipped){
         const frame=w===390?'phone-mockup':w===768?'desktop-mockuptablet':'desktop-mockup'
         const path=data[k].shots[frame].path
         const rect={x:Math.round((w-m.width)/2+m.viewport),y:m.top,width:m.width,height:65}
         const crop=picture(box,path,'Voir le titre sous l’encoche',path,rect)
         crop.className='notch'
         Object.assign(crop.firstChild.style,{width:rect.width+'px',objectPosition:(-rect.x)+'px '+(-rect.y)+'px'})
         add(box,'p','Gênant · Placer le titre sous l’encoche.','hint')
       }
       const shots=add(box,'div',null,'proofs')
       for(const [id,title] of [['mockup','Say it once'],['voice','Think out loud'],['hero','Accueil']])
         show(shots,w===390?'phone':'desktop',id+(w===768?'tablet':''),title)
     }
     return
   }
   if(audit.run)$('run').append(' / Installation et site · '+data[k].result.version+' '+audit.revision+' · Run '+audit.run)
   const pair=(id,parent=detail)=>{
     const shots=add(parent,'div',null,'proofs')
     show(shots,'phone',id,'Téléphone')
     show(shots,'desktop',id,'Ordinateur')
   }
   if(audit.accepted!==null){
     const grants=add(detail,'p')
     add(grants,'strong',audit.accepted?'✓ Accord explicite':'✗ Accord à vérifier',audit.accepted?'pass':'fail')
     const names=audit.order.map(t=>t==='claude'?'Claude':'Codex')
     if(audit.accepted)grants.append(' · '+names.join(' puis ')+'.')
   }
   if(audit.accepted&&audit.revision==='63d8648')add(detail,'p','Le seul « Connected » au départ concerne la machine.')
   pair('beforeai')
   const timeline=add(detail,'details',null,'counter')
   add(timeline,'summary','Du premier clic à la connexion des deux IA')
   opinion(timeline,'Avant de copier',audit.reviews.install)
   pair('hero',timeline)
   pair('install',timeline)
   opinion(timeline,audit.folded?'Explication repliée par défaut':'Explication',audit.reviews.explained)
   pair('explained',timeline)
   const prompts={
     packages:'✓ Outils manquants téléchargés dans le dossier personnel, sans accès administrateur.',
     install:'✓ Installation annoncée avec sa durée approximative.',
     tools:'✓ Préparation des outils.',
     download:'✓ Téléchargement de weevils.',
     preferences:'✓ Langue et réglages réseau de weevils.',
     build:'✓ Construction de l’application web sur cette machine.',
     background:'✓ weevils tourne en arrière-plan pour répondre au téléphone.',
     settings:'✗ « Your settings » ne précise pas les réglages modifiés.',
     prepare:'✗ « Getting it ready » ne décrit aucune action précise.',
     service:'✗ Le service en arrière-plan est annoncé sans expliquer son rôle.',
     start:'✓ Démarrage de weevils.',
     open:'✓ Le lien ouvre la session et doit rester privé.',
     link:'✓ Lien personnel masqué.',
     brew:'✓ Le mot de passe demandé sert à installer Homebrew.',
     apple:'✗ La modification des outils Apple reste vague.',
     password:'✓ Le mot de passe sert à installer les outils manquants.',
     sudo:'✗ La commande administrateur demande des connaissances techniques.',
     unknown:'— Message non reconnu et masqué par précaution.'
   }
   if(audit.prompts.length){
     const asks=audit.prompts.filter(k=>['password','brew','apple'].includes(k)).length
     add(timeline,'p',audit.prompts.includes('unknown')?'Dialogue incomplet.':asks?asks+' demande(s) de mot de passe.':'Aucune question dans le terminal. Voici les étapes affichées, dans l’ordre.')
     const list=add(timeline,'ol')
     for(const id of audit.prompts)add(list,'li',prompts[id])
   }
   for(const tool of audit.order){
     opinion(timeline,tool==='claude'?'Connect Claude':'Connect Codex',audit.reviews[tool])
     pair('after'+tool,timeline)
   }
 }
 const section=$('recurrence')
 const pair=data.release?.result.revision==='424a0c7' && data.next?.result.revision==='896415c'
 const failures=Object.keys(titles).filter(key=>linux.length===2 && linux.every(k=>data[k].findings[key].ok===false)).length
 if(failures && count===all.length) $('headline').textContent=failures+' problèmes sur '+Object.keys(titles).length+' se reproduisent sur les deux versions.'
 add(section,'h2','Les onze points signalés')
 add(section,'p','✓ Aucun souci observé · ✗ problème reproduit · — non vérifié. Touchez une ligne pour voir les captures et l’historique.','hint')
 if(pair) {
   const invoice=data.release.findings.feed.excluded===false && data.next.findings.feed.excluded===true
   add(section,'p',(invoice?'Seule la v1.1.1 classe une facture introuvable comme résultat. Le correctif est sur next. ':'')+'Aucun retour en arrière prouvé.')
 }
 for(const os of ['','mac-']){
   const keys=[os+'release',os+'next']
   if(!keys.some(k=>data[k]))continue
   const head=add(section,'div',null,'checkrow')
   add(head,'strong',os?'macOS':'Linux')
   for(const k of keys) add(head,'b',data[k]?.result.version||'—')
   for(const [key,title] of Object.entries(titles)){
     const detail=add(section,'details')
     const line=add(detail,'summary',null,'checkrow')
     add(line,'span',title)
     for(const k of keys){
       const ok=data[k]?.findings?.[key]?.ok
       add(line,'b',ok===true?'✓':ok===false?'✗':'—',ok===true?'pass':ok===false?'fail':'')
     }
     for(const k of keys){
       const finding=data[k]?.findings?.[key]
       if(!finding)continue
       const desc=add(detail,'p')
       add(desc,'strong',data[k].result.version+' · ')
       desc.append(finding.detail)
       if(finding.firstLoad)desc.append(' Premier passage avant la capture du menu, '+finding.firstLoad+'.')
       const last=data[k].previous?.[key]
       if(last) {
         const rev=data[k].result.revision
         const when=last.id.slice(6,8)+'/'+last.id.slice(4,6)+'/'+last.id.slice(0,4)
         const p=add(detail,'p','Dernier succès observé le '+when+' sur '+last.revision+'. ','hint')
         if(rev===last.revision)p.append('Même version. Le résultat varie sans changement de code.')
         else if(/^[a-f0-9]{7,40}$/.test(rev)){
           const a=add(p,'a','Voir les changements jusqu’à '+rev)
           a.href='https://github.com/Sc4rville/weevils/compare/'+last.revision+'...'+rev
           a.target='_blank'
           a.rel='noreferrer'
           p.append('. La cause reste à vérifier.')
         }
       }
       if(key==='trust'||key==='mockup'){
         firstUse(detail,k,key,finding)
         continue
       }
       if(key==='working'){
         if(finding.pictures.length)workTable(detail,k,finding.work)
         continue
       }
       const shots=add(detail,'div',null,'proofs')
       for(const name of finding.pictures){
         const path=data[k].shots[name].path
         const [device,step]=name.split('-')
         const button=add(shots,'button')
         const image=add(button,'img')
         image.alt=caption[step]
         image.loading='lazy'
         image.src=path
         button.append(caption[step]+' · '+(device==='phone'?'tél.':'ordi'))
         button.onclick=()=>open(path)
         if(data[k].approved && data[k].shots[name].diff?.count){
           const diff=add(shots,'button')
           const preview=add(diff,'img')
           preview.alt='Écart'
           preview.loading='lazy'
           preview.src='diff-'+path
           diff.append('Écart · '+caption[step])
           diff.onclick=()=>open('diff-'+path)
         }
       }
     }
     if(key==='working' && !os){
       const a=data.release?.findings.working.work.cases
       const b=data.next?.findings.working.work.cases
       const mismatch=t=>['phone','desktop'].every(v=>t[v]?.pixels===3 && t[v]?.rows===2)
       if(a && b && mismatch(a.young) && mismatch(b.young) && mismatch(a.unpinned) && b.unpinned.ok===true)
         line.after(Object.assign(document.createElement('p'),{textContent:'Trois étoiles, deux lignes sur les deux versions au démarrage d’une conversation sans dépôt. Pour un projet désépinglé, seule la v1.1.1 perd la ligne.'}))
     }
     const first=key==='trust'||key==='mockup'
     const examined=pair&&!os&&first&&data.release.findings[key].audit.revision==='424a0c7'&&data.next.findings[key].audit.revision==='63d8648'
     if(examined&&key==='trust'&&keys.every(k=>data[k].findings.trust.audit.accepted===true))
       line.after(Object.assign(document.createElement('p'),{textContent:'Aucune connexion automatique à une IA reproduite. Un clic suffit pour utiliser le compte déjà présent. Rien ne le précise avant de cliquer. Le site ne précise pas non plus ce que les agents pourront faire sur l’ordinateur.'}))
     if(examined&&key==='mockup')
       line.after(Object.assign(document.createElement('p'),{textContent:'Dans « Say it once », le téléphone est décalé à droite et l’encoche coupe le mot weevboss aux trois tailles. Le défaut le plus visible est sur tablette.'}))
     add(detail,'p',method[key],'hint')
     if(pair && !os && (!first || examined) && (key!=='working' || (data.release.findings.working.work.revision==='424a0c7' && data.next.findings.working.work.revision==='9d199af'))){
       const [why,...commits]=history[key]
       const p=add(detail,'p',why)
       if(key==='working'){
         const proof=add(detail,'details')
         add(proof,'summary','Les listes utilisées dans le code')
         const files=[
           ['next/src/main.tsx#L1132-L1134','Étoiles','snap.sessions garde chaque session working non archivée. Le fil et For you partagent ce même bandeau.'],
           ['next/src/factory.tsx#L326','Machine','workingOn compte ces mêmes sessions pour la machine choisie.'],
           ['next/src/main.tsx#L400-L403','Sans dépôt','looseShownNow sélectionne les conversations sans projet, appelées side quests.'],
           ['shared/loose.ts#L35-L38','Deux messages','looseInSideBar applique ce seuil avant de regarder si la session travaille.'],
           ['next/src/factory.tsx#L95-L99','Projets en v1.1.1','inSideBar écarte les projets masqués ou non épinglés.', 'v1.1.1'],
           ['next/src/factory.tsx#L116-L123','Projets sur next','shownNow laisse passer les projets actifs avant de vérifier les épingles.'],
           ['server/offline-machines.ts#L53-L62','Hors ligne','offlineRow ramène une activité distante à l’état de repos.']
         ]
         for(const [path,name,why,revision='9d199af13054ebaf8e7d0a64680482da8243b1c0'] of files){
           const entry=add(proof,'p')
           const a=add(entry,'a',name)
           a.href='https://github.com/Sc4rville/weevils/blob/'+revision+'/'+path
           a.target='_blank'
           a.rel='noreferrer'
           entry.append(' · '+why)
         }
       }
       for(const hash of commits){
         p.append(' ')
         const link=add(p,'a',hash)
         link.href='https://github.com/Sc4rville/weevils/commit/'+hash
         link.target='_blank'
         link.rel='noreferrer'
       }
     }
   }
 }
 if(!data['mac-next']&&!data['mac-release'])add(section,'p','Mac non testé. Les accès protégés du banc de test restent à configurer.','hint')
}
