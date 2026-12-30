// Page publique : présentation, inscription (compte, formule, carte, email), connexion, mot de passe.
{
const $=i=>document.getElementById(i),MAIL=/^\S+@\S+\.\S+$/,KO='Vérifie ton email : il manque quelque chose.',COURT='Ton mot de passe doit avoir au moins 8 caractères.',PANNE='Un problème est survenu. Réessaie.';
const Q=new URLSearchParams(location.search),eur=wcEur,fr=wcDate;
let T={starter:{nom:'Starter',prix:999,premier_mois:499},pro:{nom:'Pro',prix:1999,premier_mois:999},elite:{nom:'Elite',prix:2999,premier_mois:1499}};
// Ce qu'on sait du visiteur en cours d'inscription. Le mot de passe ne quitte jamais cette page.
let I={mode:'neuf',email:'',password:'',jours:7,reduit:true,jeton:'',promo:null},occupe=false;

const ETAPE={compte:1,formule:2,email:3};
let ici='';
const etape=()=>$('pas').textContent=ETAPE[ici]&&I.mode==='neuf'?tr`Étape ${ETAPE[ici]} sur 3`:'';
const pas=n=>{ici=n;document.querySelectorAll('.et').forEach(e=>e.hidden=e.id!=='s-'+n);$('app').hidden=true;$('sign').hidden=false;etape();scrollTo(0,0);$('s-'+n).querySelector('h1').focus({preventScroll:true})};
const accueil=()=>{ici='';$('app').hidden=false;$('sign').hidden=true;scrollTo(0,0)};
const abo=Q.has('abonnement'),jeu=()=>location.replace('app.html'+(abo?'#abonnement':''));
const note=o=>{try{o?sessionStorage.setItem('wc_insc',JSON.stringify(o)):sessionStorage.removeItem('wc_insc')}catch{}},relit=()=>{try{return JSON.parse(sessionStorage.getItem('wc_insc'))||{}}catch{return{}}};
// Un envoi à la fois. f renvoie le message à afficher, ou rien.
const envoi=async(btn,err,f)=>{if(occupe)return;occupe=true;btn.disabled=true;$(err).textContent='';let m='';try{m=await f()||''}catch(e){console.error(e);m=tr(PANNE)}$(err).textContent=m;occupe=false;btn.disabled=false};
const form=(id,err,f)=>$(id).onsubmit=e=>{e.preventDefault();envoi($(id).querySelector('button.cta,button.tog'),err,f)};

function montants(){const p=document.querySelector('[name=pl]:checked').value,t=T[p],d=new Date(Date.now()+I.jours*864e5),m=new Date(d.getFullYear(),d.getMonth()+1,1);
 m.setDate(Math.min(d.getDate(),new Date(m.getFullYear(),m.getMonth()+1,0).getDate()));
 $('lg').textContent=tr`Pendant ${I.jours} jours, tout est ouvert. Ensuite :`;
 // Un seul cadeau à la fois : après un mois offert, pas de premier mois à prix réduit (Simon, 30/12/2026).
 const red=I.reduit&&t.premier_mois;
 $('d1').parentNode.hidden=!red;$('d1').textContent=tr`Le ${fr(d)}, premier mois à prix réduit`;$('m1').textContent=eur(red||t.prix);
 $('d2').textContent=tr`À partir du ${fr(red?m:d)}`;
 const c=I.promo;$('m2').textContent=c?tr`${eur(Math.round(t.prix*(100-c.reduction)/100))} pendant ${c.mois} mois, puis ${eur(t.prix)} par mois`:eur(t.prix)+tr(' par mois');
 $('d3').textContent=fr(d);$('ps').textContent=tr`0 € aujourd'hui, puis ${eur(red||t.prix)} le ${fr(d)}`;return p}
document.querySelectorAll('[name=pl]').forEach(x=>x.onchange=montants);

const inscrire=()=>{Object.assign(I,{mode:'neuf',jours:7,reduit:true,jeton:''});$('e1').textContent='';pas('compte')};
const connexion=(t,m)=>{$('i3').textContent=t||tr('Content de te revoir.');$('e3').textContent='';if(m)$('em3').value=m;pas('connexion')};
const formule=()=>{$('lmp').hidden=I.mode!=='reprise';$('rin').hidden=I.mode==='neuf';$('e2').textContent='';
 // Avec le mois offert, pas de code promo en plus.
 $('pc').hidden=!I.reduit;if(!I.reduit){I.promo=null;$('co').value='';$('cm').textContent='';$('fc').hidden=true;$('pc').setAttribute('aria-expanded',false)}
 montants();pas('formule')};
const confirme=m=>{$('ad').textContent=m||tr('ton adresse');$('renv').hidden=$('corr').hidden=!m;$('f2').hidden=true;$('rm').textContent='';I.mode='neuf';pas('email')};
$('go').onclick=$('go2').onclick=$('neuf').onclick=inscrire;$('ret').onclick=accueil;$('login').onclick=()=>connexion();
document.querySelectorAll('.rc').forEach(x=>x.onclick=()=>connexion());

form('f1','e1',async()=>{const email=$('em').value.trim(),password=$('mp').value;
 if(!MAIL.test(email))return tr(KO);if(password.length<8)return tr(COURT);if(!$('maj').checked)return tr('Coche la case « J\'ai 18 ans ou plus » pour continuer.');
 const r=await wcCommencer({email,password,majeur:true,...($('sta').checked?{stats_texte:WC_STATS}:{})});if(r.erreur)return r.message;
 Object.assign(I,{email,password});note({email});if(r.confirmer)return confirme(email);formule()});
// Case « bilan et statistiques » : adresse de test seulement, tant que l'email de bilan n'existe pas.
if(window.WC_TEST)$('sta').closest('label').hidden=false;
$('maj').onchange=()=>$('e1').textContent='';

$('pc').onclick=()=>{const o=$('fc').hidden;$('fc').hidden=!o;$('pc').setAttribute('aria-expanded',o);if(o)$('co').focus()};
form('fc','cm',async()=>{const c=$('co').value.trim();I.promo=null;montants();if(!c)return tr('Entre ton code.');const r=await wcCodePromo(c);if(r.erreur)return r.message;I.promo=r;montants();return tr`Code accepté : ${r.reduction} % de réduction pendant ${r.mois} mois, après ton premier mois.`});

$('cgv').onchange=()=>$('e2').textContent='';
$('pay').onclick=()=>envoi($('pay'),'e2',async()=>{if(!$('cgv').checked)return tr('Coche la case « J\'accepte les conditions générales » pour continuer.');const pack=montants(),code=I.promo?.code||'';let r;
 if(I.mode==='connecte')r=await wcAbonnement('demarrer',{pack,code,jeton:I.jeton,cgv_texte:WC_CGV});
 else if(I.mode==='reprise'){const password=$('mp2').value;if(password.length<8)return tr(COURT);r=await wcReprendre({jeton:I.jeton,password,pack,code,cgv_texte:WC_CGV})}
 else r=await wcInscription({email:I.email,password:I.password,majeur:true,pack,code,cgv_texte:WC_CGV});
 if(r.erreur)return r.message;note({email:I.email});
 if(r.confirmer)return confirme(I.email);location.assign(r.url)});

$('conf').onclick=()=>connexion(tr('Ton email est confirmé ? Entre ton mot de passe pour ouvrir ton écran de jeu.'),relit().email||I.email);
$('renv').onclick=()=>envoi($('renv'),'rm',async()=>{const r=await wcRenvoyerEmail($('ad').textContent);return r.erreur?r.message:tr('C\'est renvoyé. Regarde aussi dans les indésirables.')});
$('corr').onclick=()=>{$('rm').textContent='';$('f2').hidden=!$('f2').hidden;if(!$('f2').hidden){$('em2').value=$('ad').textContent;$('em2').focus()}};
form('f2','rm',async()=>{const m=$('em2').value.trim(),a=$('ad').textContent;if(!MAIL.test(m))return tr(KO);if(!$('mp6').value)return tr('Entre ton mot de passe.');if(m===a)return tr('C\'est déjà cette adresse.');
 const r=await wcChangerEmail(a,$('mp6').value,m);if(r.erreur)return r.message;note({email:m});$('ad').textContent=m;$('f2').hidden=true;$('mp6').value='';return tr('Adresse changée. On vient de t\'écrire.')});

form('f3','e3',async()=>{const email=$('em3').value.trim(),password=$('mp3').value;if(!MAIL.test(email))return tr(KO);if(!password)return tr('Entre ton mot de passe.');
 const{error}=await sb.auth.signInWithPassword({email,password});
 if(error?.code==='email_not_confirmed'){
  // Email pas encore validé : soit la carte est donnée et il manque le clic, soit l'inscription s'est arrêtée avant.
  Object.assign(I,{mode:'neuf',email,password,jours:7,reduit:true});note({email});
  const r=await wcCommencer({email,password,majeur:true});if(r.erreur)return r.message;return r.confirmer?confirme(email):formule()}
 if(error)return error.code==='invalid_credentials'?tr('Email ou mot de passe incorrect.'):wcErr(error);
 if(I.jeton){I.mode='connecte';return formule()}jeu()});
$('oubli').onclick=()=>{$('em4').value=$('em3').value;$('e4').textContent='';pas('oubli')};
form('f4','e4',async()=>{const m=$('em4').value.trim();if(!MAIL.test(m))return tr(KO);const{error}=await sb.auth.resetPasswordForEmail(m,{redirectTo:location.origin+'/index.html'});
 if(error)return wcErr(error);$('ad4').textContent=m;pas('envoye')});
form('f5','e5',async()=>{const password=$('wcNewPwd').value;if(password.length<8)return tr(COURT);const{error}=await sb.auth.updateUser({password});if(error)return error.code==='same_password'?tr('C\'est déjà ton mot de passe.'):wcErr(error);jeu()});
$('stp').onclick=()=>envoi($('stp'),'e7',async()=>{const r=await wcStopRelances(I.jeton);if(r.erreur)return r.message;$('stp').hidden=true;$('ist').textContent=tr('C\'est noté, tu ne recevras plus ces emails.')});

$('shot').onclick=()=>$('big').showModal();$('big').querySelector('.x').onclick=()=>$('big').close();
const Z=[['down','etapes'],['prix','formules']];Z.forEach(([b,z])=>$(b).onclick=()=>{const o=$(z).hidden;Z.forEach(([c,y])=>{const v=o&&c===b;$(y).hidden=!v;$(c).setAttribute('aria-expanded',v)});o?$('togs').scrollIntoView():scrollTo(0,0)});

// Prix de la base, dans la page et dans l'étape « formule ».
const tarifs=()=>{document.querySelectorAll('[name=pl]').forEach(x=>{const t=T[x.value];x.closest('.pl').hidden=!t;if(t)x.closest('.pl').querySelector('[data-p]').textContent=eur(t.prix)+tr(' par mois')});
 document.querySelectorAll('.f').forEach(f=>{const t=T[f.dataset.f];if(t){f.querySelector('.pr b').textContent=eur(t.prix);f.querySelector('.of').textContent=t.premier_mois?tr('Premier mois à ')+eur(t.premier_mois):''}});montants()};
const offre=()=>{if(I.mode==='reprise'||I.jeton)$('rin').textContent=I.fin?tr`Ton offre de ${I.jours} jours gratuits est valable jusqu'à ce soir, minuit (heure de Paris).`:tr`Il ne reste qu'à choisir ta formule et donner ta carte : ${I.jours} jours gratuits.`};
wcLangue.quand(()=>{etape();tarifs();offre();document.querySelectorAll('.er').forEach(e=>e.textContent='')});

// Lien « mot de passe oublié » reçu par email.
let nouveau=false;sb.auth.onAuthStateChange(ev=>{if(ev==='PASSWORD_RECOVERY'){nouveau=true;pas('nouveau')}});
(async()=>{
 wcTarifs().then(l=>{if(!l.length)return;T=Object.fromEntries(l.map(t=>[t.pack,t]));tarifs()}).catch(e=>console.error(e));
 const stop=wcJeton('stop-relances'),rep=wcJeton('reprise'),ins=Q.get('inscription'),co=Q.has('connexion'),email=relit().email||'';
 if(stop||rep||ins||co)history.replaceState(null,'',location.pathname);
 if(stop){I.jeton=stop;I.mode='stop';return pas('stop')}
 const{data:{session}}=await sb.auth.getSession();if(nouveau)return;
 if(rep){const r=await wcReprise(rep);if(r.erreur){inscrire();$('e1').textContent=r.message;return}
  wcLangue.compte(r.langue);
  Object.assign(I,{jeton:rep,email:r.email||'',jours:r.essai_jours||7,reduit:r.prix_reduit!==false,mode:'reprise'});if(r.pack&&T[r.pack])document.querySelector(`[name=pl][value=${r.pack}]`).checked=true;
  I.fin=r.offre_fin;offre();
  if(!r.connecter)return formule();
  if(session){I.mode='connecte';return formule()}
  return connexion(tr('Connecte-toi pour reprendre ton inscription.'),r.email)}
 // Retour de la carte avec un autre compte encore connecté sur cet ordinateur : on le ferme, ici seulement, puis on fait confirmer l'email.
 if(ins&&session){if(!email||email.toLowerCase()===(session.user?.email||'').toLowerCase())return jeu();await sb.auth.signOut({scope:'local'})}
 if(ins==='ok')return confirme(email);
 if(ins==='annulee'){inscrire();$('em').value=email;$('maj').checked=true;$('e1').textContent=tr('Ta carte n\'a pas été donnée. Entre ton mot de passe pour reprendre.');return}
 if(session){const a=$('login');a.textContent=tr('Mon écran de jeu');a.onclick=jeu;if(co)jeu();return}
 if(co)connexion(abo?tr('Connecte-toi pour voir ou annuler ton abonnement.'):'');
})();
// Visiteur venu par un lien partenaire : on lui demande avant de garder quoi que ce soit.
if(wcRefDemande)$('refb').hidden=false;
for(const[b,oui]of[['ro',true],['rn',false]])$(b).onclick=()=>{wcRefRepond(oui);$('refb').hidden=true};
montants();
}
