// « Mon compte » : ouvre ou ferme l'écran de jeu selon la formule, et gère profil et abonnement.
const WCCompte=(()=>{
const $=i=>document.getElementById(i),J=864e5;
let c=null,T={},jeu=null,occupe=false;
const eur=wcEur,fr=wcDate;
const nom=p=>T[p]?.nom||'Elite',prix=p=>T[p]?.prix||0,jours=()=>Math.max(1,Math.ceil((Date.parse(c.essai_fin)-Date.now())/J)),pl=n=>n>1?'s':'';
const dit=(d,t)=>$(d).querySelector('.cm').textContent=t;
const DETAIL={starter:'Numéros et Couleurs, mise fixe',pro:'Plus Douzaines, Colonnes, couverture au choix, Montée douce',elite:'Tout, avec James Bond, 3/2 et les 4 progressions'};
const VIVANT=['essai','abonne','pause','impaye'];
// Droit de changer d'avis, 14 jours : la base donne la date limite.
const renoncer=()=>!!c.renonciation_fin&&Date.now()<Date.parse(c.renonciation_fin);
const enPause=()=>c.statut==='pause'&&Date.now()>=Date.parse(c.pause_debut);

// Accord pour les statistiques sur la vraie base. Adresse de test seulement ; en démonstration, essai.js s'en charge.
const TEXTE_STATS=WC_STATS,STATS=()=>window.WC_TEST&&!window.WC_ESSAI;
async function accordStats(){const b=$('stm'),oui=b.checked;b.disabled=true;dit('dc',tr('Un instant…'));
 if(!oui)window.WCReleve?.accord(null); // on arrête d'enregistrer sans attendre la réponse
 try{const{data,error}=await sb.rpc('stats_accord',oui?{p_oui:true,p_texte:TEXTE_STATS}:{p_oui:false});if(error)throw error;if(data!==oui)throw new Error('stats_accord');
  c.stats_accord_le=oui?new Date().toISOString():null;c.stats_accord_texte=oui?TEXTE_STATS:null;window.WCReleve?.accord(c);dit('dc',oui?tr('C\'est noté, merci.'):tr('C\'est noté : tes tirages ne seront pas collectés.'))}
 catch(e){console.error(e);b.checked=!oui;dit('dc',tr('Un problème est survenu. Réessaie.'))}b.disabled=false}

function dessine(){
 if(STATS()){document.querySelector('#dc [data-stats]').hidden=false;$('stm').checked=!!c.stats_accord_le&&c.stats_accord_texte===TEXTE_STATS}
 const v=VIVANT.includes(c.statut),essai=c.statut==='essai',pause=c.statut==='pause',imp=c.statut==='impaye',off=c.annule;
 $('mst').textContent=essai?tr`Essai gratuit, il reste ${jours()} jour${pl(jours())}`:pause?tr`Formule ${nom(c.pack)}, en pause`:imp?tr('Paiement à régler'):c.statut==='abonne'?tr`Formule ${nom(c.pack)}`:c.statut==='offert'?tr('Accès offert'):c.is_admin?tr('Admin'):tr('Pas de formule en cours');
 $('adm').hidden=!c.is_admin;$('pe').textContent=c.email;
 $('a1').textContent=v?tr`Ma formule : ${nom(c.pack)}`:c.acces?tr('Accès offert'):tr('Pas de formule');
 $('a2').textContent=pause?tr`En pause du ${fr(c.pause_debut)} au ${fr(c.pause_fin)}`:imp?tr('Paiement refusé'):off?tr`Ouverte jusqu'au ${fr(c.acces_fin)}`:c.pack_suivant?tr`${nom(c.pack_suivant)} à partir du ${fr(c.prochain_paiement)}`:essai?tr`Essai gratuit, tout est ouvert encore ${jours()} jour${pl(jours())}`:v?tr`${eur(prix(c.pack))} par mois`:c.acces?tr('Tu n\'as rien à payer'):tr('Choisis une formule pour jouer');
 const m=c.prochain_montant,p=c.pack_suivant||c.pack;
 $('a3').textContent=imp?tr('À régler maintenant'):off||!c.prochain_paiement?tr('Aucun'):tr`${eur(m??prix(p))} le ${fr(c.prochain_paiement)}`+(m&&m<prix(p)?tr`, puis ${eur(prix(p))} par mois`:'');
 $('a5').textContent=c.carte_fin?tr`Elle finit par ${c.carte_fin}`:tr('Aucune pour l\'instant');$('crt').hidden=!v;
 $('an').hidden=!v;$('an').textContent=off?tr('Reprendre mon abonnement'):essai?tr('Annuler mon essai'):tr('Annuler mon abonnement');
 $('ren').hidden=!renoncer();
 $('chg').hidden=v?off:c.acces||c.blocage==='compte';$('chg').textContent=pause?tr('Arrêter la pause'):imp?tr('Régler'):v?tr('Changer'):tr('Choisir');
 document.querySelectorAll('#ds .x,#dc .x').forEach(b=>b.textContent=c.acces?tr('Revenir au jeu'):tr('Fermer'));
 // Écran fermé : une phrase, un bouton.
 const f=c.acces?null:imp?[tr('Ton paiement a été refusé'),tr('Règle-le et le jeu rouvre tout de suite. Ta partie et ton compte sont gardés.'),tr('Régler mon paiement'),()=>lien('carte',{},'f4')]
  :pause?[tr`Tu es en pause jusqu'au ${fr(c.pause_fin)}`,tr('Ton abonnement reprend tout seul ce jour-là. Tu ne paies rien d\'ici là.'),tr('Arrêter la pause'),arretPause]
  :c.blocage==='compte'?[tr('Abonnement impossible'),tr('Ce compte ou cette carte a déjà servi à deux renonciations. Un nouvel abonnement n\'est plus possible. Si tu penses que c\'est une erreur, écris à contact@wheelcaller.com.')]
  :c.blocage==='essai'?[tr('Essai gratuit déjà utilisé'),tr('Cette carte a déjà servi : l\'essai gratuit n\'est possible qu\'une fois. Tu peux t\'abonner sans essai.'),tr('Choisir une formule'),formules]
  :c.essai_utilise?[tr('Ton accès est fermé'),tr('Ton compte est gardé. Choisis une formule quand tu veux rejouer.'),tr('Choisir une formule'),formules]
  :[tr('Il te reste une étape'),tr('Choisis ta formule et donne ta carte. C\'est 0 € pendant 7 jours, et tu peux annuler avant.'),tr('Choisir ma formule'),formules];
 $('charge').hidden=true;$('ferme').hidden=!f;$('jeu').hidden=!!f;$('help').hidden=!!f;
 if(f){$('f1').textContent=f[0];$('f2').textContent=f[1];$('f3').hidden=!f[2];$('f3').textContent=f[2]||'';$('f3').onclick=f[3]||null;jeu.fermer()}else jeu.ouvrir(c)}

const vue=n=>{$('dsm').hidden=!!n;$('dsc').hidden=n!==1;$('dsa').hidden=n!==2};
const dehors=()=>location.replace('index.html?connexion=1'+(location.hash==='#abonnement'?'&abonnement=1':''));
const ouvre=()=>{if(!$('ds').open)$('ds').showModal()};
async function lis(){const n=await wcCompte();if(!n)return dehors();c=n;dessine()}
// Une action à la fois ; le message s'affiche dans la fenêtre.
async function agit(action,d,bien){if(occupe)return;occupe=true;dit('ds',tr('Un instant…'));
 try{const r=await wcAbonnement(action,d);if(r.erreur){$('dst').textContent=tr('Mon abonnement');vue(0);return dit('ds',r.message)}await lis();$('dst').textContent=tr('Mon abonnement');vue(0);dit('ds',bien())}
 catch(e){console.error(e);vue(0);dit('ds',tr('Un problème est survenu. Réessaie.'))}finally{occupe=false}}
async function lien(action,d,ou){if(occupe)return;occupe=true;const t=x=>ou?$(ou).textContent=x:dit('ds',x);t(tr('J\'ouvre la page sécurisée…'));
 try{const r=await wcAbonnement(action,d);if(r.url)return location.assign(r.url);vue(0);t(r.message)}
 catch(e){console.error(e);vue(0);t(tr('Un problème est survenu. Réessaie.'))}finally{occupe=false}}

// Fenêtre de confirmation : texte, bouton oui, second bouton facultatif.
function confirme(titre,texte,oui,f,non,g){$('dst').textContent=titre;$('aq').textContent=texte;$('apa').textContent=oui;$('apa').onclick=f;$('aan').hidden=!non;$('aan').textContent=non||'';$('aan').onclick=g||null;$('anl').hidden=true;dit('ds','');vue(2);ouvre();$('apa').focus()}
function abonnement(){vue(0);$('dst').textContent=tr('Mon abonnement');ouvre();factures()}
function renonce(){const rien=c.statut==='essai',fini=c.renonciations>0?'\n'+tr('Attention, c\'est ta deuxième renonciation : après, tu ne pourras plus reprendre d\'abonnement.'):'';
 confirme(tr('Renoncer au contrat'),tr`Tu as jusqu'au ${fr(Date.parse(c.renonciation_fin)-1000)} pour changer d'avis, sans donner de raison.`+'\n'+(rien?tr('Tu n\'as rien payé et rien ne sera prélevé. Ton accès s\'arrête tout de suite.'):tr('Nous te remboursons tout ce que tu as payé, sur la même carte, dans les 14 jours. Ton accès s\'arrête tout de suite.'))+fini+'\n'+(c.pack?tr`Formule ${nom(c.pack)}, souscrite le ${fr(c.souscrit_le)}.`+' ':'')+tr`L'accusé de réception part à ${c.email}.`,tr('Confirmer la rétractation'),
  ()=>{const n=$('anm').value.trim();if(n.length<3){dit('ds',tr('Entre ton prénom et ton nom.'));return $('anm').focus()}
   agit('renoncer',{nom:n},()=>rien?tr('C\'est fait, ton contrat est arrêté. L\'accusé de réception part par email.'):tr('C\'est fait, ton contrat est arrêté et ton remboursement est demandé. L\'accusé de réception part par email.'))});
 $('anm').value='';$('anl').hidden=false;$('anm').focus()}
function arretPause(){const com=enPause();confirme(tr('Arrêter la pause'),com?tr`Le jeu rouvre tout de suite et tu paies un nouveau mois aujourd'hui : ${eur(prix(c.pack_suivant||c.pack))}.`:tr('Ta pause est annulée : tu continues à jouer et tu paies ton prochain mois à la date prévue.'),tr('Arrêter la pause'),()=>agit('arreter_pause',{},()=>tr('La pause est arrêtée.')))}
function annule(){
 const a=()=>agit('annuler',{},()=>c.acces_fin?c.statut==='essai'?tr`C'est annulé. Tu ne paieras rien, et ton accès reste ouvert jusqu'au ${fr(c.acces_fin)}.`:tr`C'est annulé. Tu ne paieras plus rien, et ton accès reste ouvert jusqu'au ${fr(c.acces_fin)}.`:tr('C\'est annulé. Tu ne paieras plus rien.'));
 if(c.statut==='essai')return confirme(tr('Tu veux annuler ?'),tr`Tu ne paieras rien. Ton accès reste ouvert jusqu'au ${fr(c.essai_fin)}, et ton compte est gardé.`,tr('Annuler mon essai'),a);
 if(c.statut!=='abonne')return confirme(tr('Tu veux annuler ?'),c.statut==='impaye'||enPause()?tr('Ton abonnement s\'arrête tout de suite. Ton compte est gardé.'):tr`Ton abonnement s'arrête le ${fr(c.pause_debut)}. Ton compte est gardé.`,tr('Annuler mon abonnement'),a);
 const d=new Date(c.prochain_paiement),r=new Date(d.getFullYear(),d.getMonth()+1,1);r.setDate(Math.min(d.getDate(),new Date(r.getFullYear(),r.getMonth()+1,0).getDate()));
 confirme(tr('Tu veux annuler ?'),tr`Tu peux aussi faire une pause d'un mois.\nTu joues jusqu'au ${fr(d)}. Ensuite, tu ne paies rien et tu ne joues pas jusqu'au ${fr(r)}. Ce jour-là, ton abonnement reprend tout seul, à ${eur(prix(c.pack_suivant||c.pack))}. On te prévient par email 2 jours avant.`,tr('Faire une pause d\'un mois'),()=>agit('pause',{},()=>tr('C\'est noté : pause d\'un mois.')),tr('Annuler quand même'),a)}
function formules(){const v=VIVANT.includes(c.statut),ici=c.pack_suivant||c.pack||'starter';
 $('dst').textContent=v?tr('Changer de formule'):tr('Choisir une formule');
 $('cf').innerHTML=Object.values(T).map(t=>`<label><input type="radio" name="cf" value="${t.pack}"${t.pack===ici?' checked':''}><span><strong>${esc(t.nom)}, ${tr`${eur(t.prix)} par mois`}</strong><small>${tr(DETAIL[t.pack]||'')}</small></span></label>`).join('');
 $('cok').textContent=v?tr('Choisir cette formule'):tr('Continuer vers la carte');$('cno').textContent=v?tr('Garder ma formule'):tr('Annuler');$('cgl').hidden=v;$('cgv').checked=false;
 const ph=()=>{const t=T[$('cf').querySelector(':checked').value],r=c.prochain_montant&&c.prochain_montant<prix(c.pack)&&!c.code_promo&&t.premier_mois;
  $('cq').textContent=c.statut==='essai'?tr`Premier paiement le ${fr(c.prochain_paiement||c.essai_fin)} : ${r?tr`${eur(t.premier_mois)}, puis `:''}${eur(t.prix)} par mois.`
  :v?tr`Le changement se fait le ${fr(c.prochain_paiement||c.pause_fin)}, à ton prochain paiement : ${eur(t.prix)}.`
  :c.essai_utilise?tr`Tu paies ${eur(t.prix)} aujourd'hui, puis chaque mois.`:tr`0 € aujourd'hui. Premier paiement le ${fr(Date.now()+7*J)} : ${t.premier_mois?tr`${eur(t.premier_mois)}, puis `:''}${eur(t.prix)} par mois.`};
 $('cf').onchange=ph;ph();dit('ds','');vue(1);ouvre();$('cf').querySelector(':checked').focus()}

function branche(){
 if(STATS())$('stm').onchange=accordStats;
 const menu=o=>{$('menu').hidden=!o;$('acc').setAttribute('aria-expanded',o)};
 $('acc').onclick=()=>menu($('menu').hidden);
 $('menu').onclick=e=>{const b=e.target.closest('button[data-d]');if(!b)return;menu(false);$('dst').textContent=tr('Mon abonnement');$(b.dataset.d).showModal();if(b.dataset.d==='ds')factures()};
 $('dec').onclick=async()=>{jeu.fermer();await sb.auth.signOut();location.href='index.html'};
 document.addEventListener('click',e=>{if(!e.target.closest('.mw'))menu(false)});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('menu').hidden){menu(false);$('acc').focus()}});
 document.querySelectorAll('.mc .x').forEach(b=>b.onclick=()=>b.closest('dialog').close());
 const retour=()=>{vue(0);$('dst').textContent=tr('Mon abonnement');factures()};
 $('chg').onclick=()=>c.statut==='pause'?arretPause():c.statut==='impaye'?lien('carte'):formules();
 $('ren').onclick=renonce;$('abl').onclick=e=>{e.preventDefault();abonnement()};
 $('crt').onclick=()=>lien('carte');
 $('an').onclick=()=>c.annule?agit('reprendre',{},()=>tr('C\'est repris, rien ne change.')):annule();
 $('ano').onclick=$('cno').onclick=()=>c.acces?retour():$('ds').close();
 $('cok').onclick=()=>{const p=$('cf').querySelector(':checked').value;if(!VIVANT.includes(c.statut)){if(!$('cgv').checked)return dit('ds',tr('Coche la case « J\'accepte les conditions générales » pour continuer.'));try{sessionStorage.setItem('wc_blocage',c.blocage||'')}catch{}return lien('demarrer',{pack:p,cgv_texte:WC_CGV})}
  if(p===(c.pack_suivant||c.pack))return retour();agit('changer',{pack:p},()=>tr`C'est noté : formule ${nom(p)}.`)};
 $('ds').addEventListener('close',()=>{vue(0);dit('ds','');$('dst').textContent=tr('Mon abonnement')});
 // Profil
 const plie=()=>{$('fe').hidden=$('fp').hidden=true};
 document.querySelectorAll('[data-o]').forEach(b=>b.onclick=()=>{const x=$(b.dataset.o),o=x.hidden;plie();x.hidden=!o;dit('dc','');if(o){x.reset();x.querySelector('input').focus()}});
 const envoi=(f,g)=>$(f).onsubmit=async e=>{e.preventDefault();if(occupe)return;occupe=true;try{await g()}catch(x){console.error(x);dit('dc',tr('Un problème est survenu. Réessaie.'))}finally{occupe=false}};
 envoi('fe',async()=>{const m=$('ne').value.trim();if(!/^\S+@\S+\.\S+$/.test(m))return dit('dc',tr('Vérifie ton email : il manque quelque chose.'));
  const{error}=await sb.auth.updateUser({email:m},{emailRedirectTo:location.origin+'/app.html'});
  if(error)return dit('dc',error.code==='email_exists'?tr('Cette adresse a déjà un compte.'):wcErr(error));plie();dit('dc',tr`On vient d'écrire à ${m}. Ton adresse changera quand tu auras cliqué sur le lien.`)});
 envoi('fp',async()=>{const a=$('p1').value,b=$('p2').value;if(!a)return dit('dc',tr('Entre ton mot de passe actuel.'));if(b.length<8)return dit('dc',tr('Ton nouveau mot de passe doit avoir au moins 8 caractères.'));
  if((await sb.auth.signInWithPassword({email:c.email,password:a})).error)return dit('dc',tr('Ton mot de passe actuel n\'est pas le bon.'));
  const{error}=await sb.auth.updateUser({password:b});if(error)return dit('dc',error.code==='same_password'?tr('C\'est déjà ton mot de passe.'):wcErr(error));plie();dit('dc',tr('Ton mot de passe est changé.'))});
 $('dc').addEventListener('close',()=>{plie();dit('dc','')})}

async function factures(){$('a4').textContent=tr('Un instant…');
 try{const l=await wcFactures();$('a4').innerHTML=l.length?l.map(f=>`<span class="fa">${tr`${fr(f.le)} : ${eur(f.montant)}`}${f.statut==='refuse'?tr(' (refusé)'):f.rembourse?tr(' (remboursé)'):''}${/^https:\/\//.test(f.facture||'')?`<a class="lq" href="${esc(f.facture)}" target="_blank" rel="noopener">${tr('Voir')}</a>`:''}</span>`).join(''):tr('Aucune pour l\'instant')}
 catch(e){console.error(e);$('a4').textContent=tr('Impossible de les afficher. Réessaie plus tard.')}}

// Retour de la carte : la confirmation de Stripe peut arriver un peu après le client. On relit le compte pendant 20 secondes.
// Un blocage déjà là avant le paiement peut être périmé : on ne le croit que s'il vient de changer.
async function paye(n){let avant=null;try{avant=sessionStorage.getItem('wc_blocage')}catch{}
 const su=n=>n&&(n.acces||n.blocage==='compte'||n.blocage&&avant!==null&&n.blocage!==avant);
 for(let i=0;!su(n)&&i<10;i++){$('charge').textContent=tr('On ouvre ton jeu…');await new Promise(r=>setTimeout(r,2000));n=await wcCompte().catch(()=>null)}return su(n)?n:null}
// Toujours rien : ne pas renvoyer vers les formules, le client paierait deux fois.
const tard=()=>{$('charge').innerHTML=`${tr('Ton jeu met plus de temps que prévu à s\'ouvrir. Ne paie pas une deuxième fois : réessaie dans une minute.')} <button class="lk" onclick="location.reload()">${tr('Réessayer')}</button>`};

async function demarrer(j){jeu=j;branche();wcLangue.quand(()=>{if(c)dessine()});
 // Garde la langue choisie dans le compte, pour les emails. Un échec ne gêne pas le joueur.
 document.addEventListener('wc-langue',()=>{if(c)wcAbonnement('langue').catch(()=>{})});
 try{const[n,t]=await Promise.all([wcCompte(),wcTarifs().catch(()=>[])]);if(!n)return dehors();
  T=Object.fromEntries(t.map(x=>[x.pack,x]));wcLangue.compte(n.langue);
  const u=new URL(location.href);
  if(u.searchParams.get('abonnement')==='ok'){const vu=await paye(n);u.searchParams.delete('abonnement');history.replaceState(null,'',u);if(!vu)return tard();c=vu}else c=n;
  dessine();
  if(location.hash==='#abonnement'){history.replaceState(null,'',location.pathname+location.search);abonnement()}
  // L'accès peut se fermer pendant que la page reste ouverte.
  setInterval(()=>{if(!occupe&&!document.querySelector('dialog[open]'))lis().catch(()=>{})},6e5)}
 catch(e){console.error(e);$('charge').innerHTML=`${tr('Je n\'arrive pas à ouvrir ton compte.')} <button class="lk" onclick="location.reload()">${tr('Réessayer')}</button>`}}
return{demarrer}})();
