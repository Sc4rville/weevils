// Reviewed history for the two installed revisions. A commit touching a
// feature is not proof that the exact symptom was fixed and then reintroduced.
{
 const titles={
   access:'Où trouver le code d’accès ?',latency:'Réponse en 5 s ou moins',automation:'Automatisations en 2 s',
   sleep:'Plus de « Sleep mode »',models:'Version exacte de Claude',projects:'Projets GitHub publics',
   requests:'Demandes compréhensibles',feed:'For you clair et fiable',working:'Étoiles et sessions visibles'
 }
 const method={
   access:'Première ouverture sans le lien personnel. Le test du parcours utilise ensuite le lien de l’installation. Le champ du code est masqué.',
   latency:'Du toucher à la réponse exacte visible. Un calcul différent par moteur, dans le même fil, Claude en premier. Cible de 2 à 5 s, plus rapide accepté. Un essai ne mesure pas la vitesse habituelle.',
   automation:'De la sélection de la première automatisation au chargement de ses données et de sa fiche. Seuil de 2 s choisi pour ce test. Le geste pour fermer le menu est compté séparément.',
   sleep:'Recherche du texte anglais sur deux écrans. La proposition de test reste inactive.',
   models:'Les choix Opus et Sonnet doivent indiquer leur version. Aucune version précise n’est présumée disponible.',
   projects:'L’application clone chalk et chalk-template depuis GitHub. Le test compare les révisions, vérifie les dossiers sans modification et leur regroupement à l’écran. La liste privée du compte et la synchronisation entre machines restent à vérifier.',
   requests:'Un nouvel agent Opus examine la liste et, si possible, une demande ouverte. Il doit comprendre ce qui attend une action.',
   working:'Chaque étoile doit correspondre à une ligne de session en cours. Les étoiles des titres de projets répètent une activité déjà comptée. Le test vérifie les étoiles dessinées, le nombre annoncé au lecteur d’écran et le compteur de la machine. Le cas hors ligne rejoue le traitement du serveur sans déconnecter de machine réelle.',
   feed:'Un agent examine le fil avant et après une tâche impossible. Codex confirme que la facture demandée manque. Le test vérifie si For you range cette réponse parmi les résultats. Le texte peut expliquer l’échec même si le classement est faux.'
 }
 const history={
   access:['Déjà livré. Le lien direct évite la saisie. Le texte sans lien ne dit toujours pas où trouver le code.','e8066e33','b415891c'],
   latency:['Déjà livré. La prise en charge des messages venus de ChatGPT a été accélérée. Cela ne garantit pas une réponse complète dans l’application.','76d00eda'],
   automation:['Le nouvel aperçu était déjà livré. Sur next, la fermeture automatique du menu concerne uniquement Connections.','905a6465','3450fe0a'],
   sleep:['Déjà livré. Le changement du déclencheur conserve les horaires de secours. La mention reste dans le texte de la proposition.','cdb263ef','8dccbdb0'],
   models:['Déjà livré. Le sélecteur propose des familles. Le changement sur next permet de préparer un autre moteur, sans ajouter les numéros de version.','af01dc84','b084260a'],
   projects:['Le regroupement était déjà livré. Aucun défaut reproduit avec ces dépôts publics. Sur next, deux correctifs concernent la restauration et les copies sur une machine de secours. Le cas privé reste ouvert.','43707202','a658ad51','121c146f'],
   requests:['La première simplification était livrée. Seul next recalcule les états selon les dernières preuves. Pourtant, sur les deux captures, la copie terminée figure encore sous « About to start ».','3d0ea0a7','bb0c401a'],
   working:['Le compteur lit toutes les sessions en cours non archivées. Le menu sélectionne d’abord les projets à afficher. Depuis le 27 novembre, il écarte aussi une session sans dépôt tant qu’elle a moins de deux messages. Sur next, un projet actif reste visible même désépinglé. Rien ne permet d’identifier la session manquante lors du signalement initial.','7fec1a2a','e88ba794','61f6fd71','64507246','6d96414d','0d4d705d'],
   feed:['Corrigé sur next pour la facture, pas encore livré. Le premier changement écarte explicitement cette tentative du fil. Le second affine le tri des échecs. Les questions prennent toujours la place du résultat.','0b4697a9','ed24dc5f']
 }
 const caption={access:'Code',reply:'Claude',codexreply:'Codex',claudetimeout:'Attente Claude',codextimeout:'Attente Codex',automation:'Fiche',covered:'Menu ouvert',sleep:'Proposition',models:'Modèles',projects:'Projets',requests:'Liste',expanded:'Détail',clutter:'Fil',invoice:'Classement',missing:'Échec',feed:'Carte',session:'Session'}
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
 const section=$('recurrence')
 const pair=data.release?.result.revision==='424a0c7' && data.next?.result.revision==='896415c'
 const failures=Object.keys(titles).filter(key=>linux.length===2 && linux.every(k=>data[k].findings[key].ok===false)).length
 if(failures && count===all.length) $('headline').textContent=failures+' problèmes sur '+Object.keys(titles).length+' se reproduisent sur les deux versions.'
 add(section,'h2','Les neuf points signalés')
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
     add(detail,'p',method[key],'hint')
     if(pair && !os && (key!=='working' || (data.release.findings.working.work.revision==='424a0c7' && data.next.findings.working.work.revision==='9d199af'))){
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
