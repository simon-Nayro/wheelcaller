// « Mon compte » : ouvre ou ferme l'écran de jeu selon la formule, et gère profil et abonnement.
const WCCompte=(()=>{
const $=i=>document.getElementById(i),J=864e5;
let c=null,T={},jeu=null,occupe=false;
const eur=x=>(x/100).toFixed(2).replace('.',',')+' €';
const fr=x=>{const d=new Date(x);return(d.getDate()===1?'1er':d.getDate())+' '+d.toLocaleDateString('fr-FR',{month:'long',...(d.getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{})})};
const nom=p=>T[p]?.nom||'Elite',prix=p=>T[p]?.prix||0,jours=()=>Math.max(1,Math.ceil((Date.parse(c.essai_fin)-Date.now())/J)),pl=n=>n>1?'s':'';
const dit=(d,t)=>$(d).querySelector('.cm').textContent=t;
const DETAIL={starter:'Numéros et Couleurs, mise fixe',pro:'Plus Douzaines, Colonnes, couverture au choix, Montée douce',elite:'Tout, avec James Bond, 3/2 et les 4 progressions'};
const VIVANT=['essai','abonne','pause','impaye'];
const enPause=()=>c.statut==='pause'&&Date.now()>=Date.parse(c.pause_debut);

function dessine(){
 const v=VIVANT.includes(c.statut),essai=c.statut==='essai',pause=c.statut==='pause',imp=c.statut==='impaye',off=c.annule;
 $('mst').textContent=essai?`Essai gratuit, il reste ${jours()} jour${pl(jours())}`:pause?'Formule '+nom(c.pack)+', en pause':imp?'Paiement à régler':c.statut==='abonne'?'Formule '+nom(c.pack):c.statut==='offert'?'Accès offert':c.is_admin?'Admin':'Pas de formule en cours';
 $('adm').hidden=!c.is_admin;$('pe').textContent=c.email;
 $('a1').textContent=v?'Ma formule : '+nom(c.pack):c.acces?'Accès offert':'Pas de formule';
 $('a2').textContent=pause?`En pause du ${fr(c.pause_debut)} au ${fr(c.pause_fin)}`:imp?'Paiement refusé':off?`Ouverte jusqu'au ${fr(c.acces_fin)}`:c.pack_suivant?`${nom(c.pack_suivant)} à partir du ${fr(c.prochain_paiement)}`:essai?`Essai gratuit, tout est ouvert encore ${jours()} jour${pl(jours())}`:v?`${eur(prix(c.pack))} par mois`:c.acces?'Tu n\'as rien à payer':'Choisis une formule pour jouer';
 const m=c.prochain_montant,p=c.pack_suivant||c.pack;
 $('a3').textContent=imp?'À régler maintenant':off||!c.prochain_paiement?'Aucun':`${eur(m??prix(p))} le ${fr(c.prochain_paiement)}`+(m&&m<prix(p)?`, puis ${eur(prix(p))} par mois`:'');
 $('a5').textContent=c.carte_fin?'Elle finit par '+c.carte_fin:'Aucune pour l\'instant';$('crt').hidden=!v;
 $('an').hidden=!v;$('an').textContent=off?'Reprendre mon abonnement':essai?'Annuler mon essai':'Annuler mon abonnement';
 $('chg').hidden=v?off:c.acces;$('chg').textContent=pause?'Arrêter la pause':imp?'Régler':v?'Changer':'Choisir';
 document.querySelectorAll('#ds .x,#dc .x').forEach(b=>b.textContent=c.acces?'Revenir au jeu':'Fermer');
 // Écran fermé : une phrase, un bouton.
 const f=c.acces?null:imp?['Ton paiement a été refusé','Règle-le et le jeu rouvre tout de suite. Ta partie et ton compte sont gardés.','Régler mon paiement',()=>lien('carte',{},'f4')]
  :pause?[`Tu es en pause jusqu'au ${fr(c.pause_fin)}`,'Ton abonnement reprend tout seul ce jour-là. Tu ne paies rien d\'ici là.','Arrêter la pause',arretPause]
  :c.essai_utilise?['Ton accès est fermé','Ton compte est gardé. Choisis une formule quand tu veux rejouer.','Choisir une formule',formules]
  :['Il te reste une étape','Choisis ta formule et donne ta carte. C\'est 0 € pendant 7 jours, et tu peux annuler avant.','Choisir ma formule',formules];
 $('charge').hidden=true;$('ferme').hidden=!f;$('jeu').hidden=!!f;$('help').hidden=!!f;
 if(f){$('f1').textContent=f[0];$('f2').textContent=f[1];$('f3').textContent=f[2];$('f3').onclick=f[3];jeu.fermer()}else jeu.ouvrir(c)}

const vue=n=>{$('dsm').hidden=!!n;$('dsc').hidden=n!==1;$('dsa').hidden=n!==2};
const ouvre=()=>{if(!$('ds').open)$('ds').showModal()};
async function lis(){const n=await wcCompte();if(!n)return location.replace('index.html?connexion=1');c=n;dessine()}
// Une action à la fois ; le message s'affiche dans la fenêtre.
async function agit(action,d,bien){if(occupe)return;occupe=true;dit('ds','Un instant…');
 try{const r=await wcAbonnement(action,d);if(r.erreur){vue(0);return dit('ds',r.message)}await lis();vue(0);dit('ds',bien())}
 catch(e){console.error(e);vue(0);dit('ds','Un problème est survenu. Réessaie.')}finally{occupe=false}}
async function lien(action,d,ou){if(occupe)return;occupe=true;const t=x=>ou?$(ou).textContent=x:dit('ds',x);t('J\'ouvre la page sécurisée…');
 try{const r=await wcAbonnement(action,d);if(r.url)return location.assign(r.url);vue(0);t(r.message)}
 catch(e){console.error(e);vue(0);t('Un problème est survenu. Réessaie.')}finally{occupe=false}}

// Fenêtre de confirmation : texte, bouton oui, second bouton facultatif.
function confirme(titre,texte,oui,f,non,g){$('dst').textContent=titre;$('aq').textContent=texte;$('apa').textContent=oui;$('apa').onclick=f;$('aan').hidden=!non;$('aan').textContent=non||'';$('aan').onclick=g||null;dit('ds','');vue(2);ouvre();$('apa').focus()}
function arretPause(){const com=enPause();confirme('Arrêter la pause',com?`Le jeu rouvre tout de suite et tu paies un nouveau mois aujourd'hui : ${eur(prix(c.pack_suivant||c.pack))}.`:'Ta pause est annulée : tu continues à jouer et tu paies ton prochain mois à la date prévue.','Arrêter la pause',()=>agit('arreter_pause',{},()=>'La pause est arrêtée.'))}
function annule(){
 const a=()=>agit('annuler',{},()=>c.acces_fin?`C'est annulé. Tu ne paieras ${c.statut==='essai'?'':'plus '}rien, et ton accès reste ouvert jusqu'au ${fr(c.acces_fin)}.`:'C\'est annulé. Tu ne paieras plus rien.');
 if(c.statut==='essai')return confirme('Tu veux annuler ?',`Tu ne paieras rien. Ton accès reste ouvert jusqu'au ${fr(c.essai_fin)}, et ton compte est gardé.`,'Annuler mon essai',a);
 if(c.statut!=='abonne')return confirme('Tu veux annuler ?',c.statut==='impaye'||enPause()?'Ton abonnement s\'arrête tout de suite. Ton compte est gardé.':`Ton abonnement s'arrête le ${fr(c.pause_debut)}. Ton compte est gardé.`,'Annuler mon abonnement',a);
 const d=new Date(c.prochain_paiement),r=new Date(d.getFullYear(),d.getMonth()+1,1);r.setDate(Math.min(d.getDate(),new Date(r.getFullYear(),r.getMonth()+1,0).getDate()));
 confirme('Tu veux annuler ?',`Tu peux aussi faire une pause d'un mois.\nTu joues jusqu'au ${fr(d)}. Ensuite, tu ne paies rien et tu ne joues pas jusqu'au ${fr(r)}. Ce jour-là, ton abonnement reprend tout seul, à ${eur(prix(c.pack_suivant||c.pack))}. On te prévient par email 2 jours avant.`,'Faire une pause d\'un mois',()=>agit('pause',{},()=>'C\'est noté : pause d\'un mois.'),'Annuler quand même',a)}
function formules(){const v=VIVANT.includes(c.statut),ici=c.pack_suivant||c.pack||'starter';
 $('dst').textContent=v?'Changer de formule':'Choisir une formule';
 $('cf').innerHTML=Object.values(T).map(t=>`<label><input type="radio" name="cf" value="${t.pack}"${t.pack===ici?' checked':''}><span><strong>${esc(t.nom)}, ${eur(t.prix)} par mois</strong><small>${DETAIL[t.pack]||''}</small></span></label>`).join('');
 $('cok').textContent=v?'Choisir cette formule':'Continuer vers la carte';$('cno').textContent=v?'Garder ma formule':'Annuler';
 const ph=()=>{const t=T[$('cf').querySelector(':checked').value],r=c.prochain_montant&&c.prochain_montant<prix(c.pack)&&!c.code_promo&&t.premier_mois;
  $('cq').textContent=c.statut==='essai'?`Premier paiement le ${fr(c.prochain_paiement||c.essai_fin)} : ${r?eur(t.premier_mois)+', puis ':''}${eur(t.prix)} par mois.`
  :v?`Le changement se fait le ${fr(c.prochain_paiement||c.pause_fin)}, à ton prochain paiement : ${eur(t.prix)}.`
  :c.essai_utilise?`Tu paies ${eur(t.prix)} aujourd'hui, puis chaque mois.`:`0 € aujourd'hui. Premier paiement le ${fr(Date.now()+7*J)} : ${t.premier_mois?eur(t.premier_mois)+', puis ':''}${eur(t.prix)} par mois.`};
 $('cf').onchange=ph;ph();dit('ds','');vue(1);ouvre();$('cf').querySelector(':checked').focus()}

function branche(){
 const menu=o=>{$('menu').hidden=!o;$('acc').setAttribute('aria-expanded',o)};
 $('acc').onclick=()=>menu($('menu').hidden);
 $('menu').onclick=e=>{const b=e.target.closest('button[data-d]');if(!b)return;menu(false);$('dst').textContent='Mon abonnement';$(b.dataset.d).showModal();if(b.dataset.d==='ds')factures()};
 $('dec').onclick=async()=>{jeu.fermer();await sb.auth.signOut();location.href='index.html'};
 document.addEventListener('click',e=>{if(!e.target.closest('.mw'))menu(false)});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('menu').hidden){menu(false);$('acc').focus()}});
 document.querySelectorAll('.mc .x').forEach(b=>b.onclick=()=>b.closest('dialog').close());
 const retour=()=>{vue(0);$('dst').textContent='Mon abonnement';factures()};
 $('chg').onclick=()=>c.statut==='pause'?arretPause():c.statut==='impaye'?lien('carte'):formules();
 $('crt').onclick=()=>lien('carte');
 $('an').onclick=()=>c.annule?agit('reprendre',{},()=>'C\'est repris, rien ne change.'):annule();
 $('ano').onclick=$('cno').onclick=()=>c.acces?retour():$('ds').close();
 $('cok').onclick=()=>{const p=$('cf').querySelector(':checked').value;if(!VIVANT.includes(c.statut))return lien('demarrer',{pack:p});
  if(p===(c.pack_suivant||c.pack))return retour();agit('changer',{pack:p},()=>'C\'est noté : formule '+nom(p)+'.')};
 $('ds').addEventListener('close',()=>{vue(0);dit('ds','');$('dst').textContent='Mon abonnement'});
 // Profil
 const plie=()=>{$('fe').hidden=$('fp').hidden=true};
 document.querySelectorAll('[data-o]').forEach(b=>b.onclick=()=>{const x=$(b.dataset.o),o=x.hidden;plie();x.hidden=!o;dit('dc','');if(o){x.reset();x.querySelector('input').focus()}});
 const envoi=(f,g)=>$(f).onsubmit=async e=>{e.preventDefault();if(occupe)return;occupe=true;try{await g()}catch(x){console.error(x);dit('dc','Un problème est survenu. Réessaie.')}finally{occupe=false}};
 envoi('fe',async()=>{const m=$('ne').value.trim();if(!/^\S+@\S+\.\S+$/.test(m))return dit('dc','Vérifie ton email : il manque quelque chose.');
  const{error}=await sb.auth.updateUser({email:m},{emailRedirectTo:location.origin+'/app.html'});
  if(error)return dit('dc',error.code==='email_exists'?'Cette adresse a déjà un compte.':wcErr(error));plie();dit('dc',`On vient d'écrire à ${m}. Ton adresse changera quand tu auras cliqué sur le lien.`)});
 envoi('fp',async()=>{const a=$('p1').value,b=$('p2').value;if(!a)return dit('dc','Entre ton mot de passe actuel.');if(b.length<8)return dit('dc','Ton nouveau mot de passe doit avoir au moins 8 caractères.');
  if((await sb.auth.signInWithPassword({email:c.email,password:a})).error)return dit('dc','Ton mot de passe actuel n\'est pas le bon.');
  const{error}=await sb.auth.updateUser({password:b});if(error)return dit('dc',error.code==='same_password'?'C\'est déjà ton mot de passe.':wcErr(error));plie();dit('dc','Ton mot de passe est changé.')});
 $('dc').addEventListener('close',()=>{plie();dit('dc','')})}

async function factures(){$('a4').textContent='Un instant…';
 try{const l=await wcFactures();$('a4').innerHTML=l.length?l.map(f=>`<span class="fa">${fr(f.le)} : ${eur(f.montant)}${f.statut==='refuse'?' (refusé)':f.rembourse?' (remboursé)':''}${/^https:\/\//.test(f.facture||'')?`<a class="lq" href="${esc(f.facture)}" target="_blank" rel="noopener">Voir</a>`:''}</span>`).join(''):'Aucune pour l\'instant'}
 catch(e){console.error(e);$('a4').textContent='Impossible de les afficher. Réessaie plus tard.'}}

async function demarrer(j){jeu=j;branche();
 try{const[n,t]=await Promise.all([wcCompte(),wcTarifs().catch(()=>[])]);if(!n)return location.replace('index.html?connexion=1');
  T=Object.fromEntries(t.map(x=>[x.pack,x]));c=n;dessine();
  // L'accès peut se fermer pendant que la page reste ouverte.
  setInterval(()=>{if(!occupe&&!document.querySelector('dialog[open]'))lis().catch(()=>{})},6e5)}
 catch(e){console.error(e);$('charge').innerHTML='Je n\'arrive pas à ouvrir ton compte. <button class="lk" onclick="location.reload()">Réessayer</button>'}}
return{demarrer}})();
