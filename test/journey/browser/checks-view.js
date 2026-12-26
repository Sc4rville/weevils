// Reviewed history for the two installed revisions. A commit touching a
// feature is not proof that the exact symptom was fixed and then reintroduced.
{
 const titles={
   access:'Où trouver le code d’accès ?',latency:'Réponse en 5 s ou moins',automation:'Automatisations en 2 s',
   sleep:'Plus de « Sleep mode »',models:'Version exacte de Claude',projects:'Projets GitHub publics',
   requests:'Demandes compréhensibles',feed:'For you clair et fiable'
 }
 const method={
   access:'Première ouverture sans le lien personnel. Le test du parcours utilise ensuite le lien de l’installation. Le champ du code est masqué.',
   latency:'Du toucher à la réponse exacte visible. Un calcul différent par moteur, dans le même fil, Claude en premier. Cible de 2 à 5 s, plus rapide accepté. Un essai ne mesure pas la vitesse habituelle.',
   automation:'De la sélection de la première automatisation au chargement de ses données et de sa fiche. Seuil de 2 s choisi pour ce test. Le geste pour fermer le menu est compté séparément.',
   sleep:'Recherche du texte anglais sur deux écrans. La proposition de test reste inactive.',
   models:'Les choix Opus et Sonnet doivent indiquer leur version. Aucune version précise n’est présumée disponible.',
   projects:'L’application clone chalk et chalk-template depuis GitHub. Le test compare les révisions, vérifie les dossiers sans modification et leur regroupement à l’écran. La liste privée du compte et la synchronisation entre machines restent à vérifier.',
   requests:'Un nouvel agent Opus examine la liste et, si possible, une demande ouverte. Il doit comprendre ce qui attend une action.',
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
   feed:['Corrigé sur next pour la facture, pas encore livré. Le premier changement écarte explicitement cette tentative du fil. Le second affine le tri des échecs. Les questions prennent toujours la place du résultat.','0b4697a9','ed24dc5f']
 }
 const caption={access:'Code',reply:'Claude',codexreply:'Codex',claudetimeout:'Attente Claude',codextimeout:'Attente Codex',automation:'Fiche',covered:'Menu ouvert',sleep:'Proposition',models:'Modèles',projects:'Projets',requests:'Liste',expanded:'Détail',clutter:'Fil',invoice:'Classement',missing:'Échec',feed:'Carte',session:'Session'}
 const section=$('recurrence')
 const pair=data.release?.result.revision==='424a0c7' && data.next?.result.revision==='896415c'
 const failures=Object.keys(titles).filter(key=>linux.length===2 && linux.every(k=>data[k].findings[key].ok===false)).length
 if(failures && count===all.length) $('headline').textContent=failures+' problèmes sur 8 se reproduisent sur les deux versions.'
 add(section,'h2','Les huit points signalés')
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
     add(detail,'p',method[key],'hint')
     if(pair && !os){
       const [why,...commits]=history[key]
       const p=add(detail,'p',why)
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
