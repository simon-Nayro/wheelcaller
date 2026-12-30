// Version d'essai : comptes et paiements inventés, gardés dans ce navigateur. Rien n'atteint la vraie base.
// Actif seulement sur une adresse de test (branche Vercel) ou en local, jamais sur le vrai site.
// ?essai=non utilise la vraie base ; ?compte=essai|abonne|pause|impaye|parti|dejavu|bloque|admin ouvre un compte tout prêt.
(()=>{
const Q=new URLSearchParams(location.search), lit=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}};
if(!/^(localhost|127\.0\.0\.1)$|-git-.*\.vercel\.app$/.test(location.hostname)) return;
window.WC_TEST=1; // adresse de test, avec ou sans la vraie base
// Retour d'un lien d'email (Supabase ou nos relances) : le nouvel onglet doit rester sur la vraie base. « code » est le code promo sur essai-carte.html.
const H=new URLSearchParams(location.hash.slice(1)), RETOUR=['access_token','error_code','token_hash','code','reprise','stop-relances'];
const retour=!/\/essai-carte(\.html)?$/.test(location.pathname)&&RETOUR.some(k=>Q.has(k)||H.has(k));
if(Q.has('essai')) sessionStorage.setItem('wc_essai_non',Q.get('essai')==='non'?'1':'');
else if(Q.has('compte')) sessionStorage.setItem('wc_essai_non','');
else if(retour) sessionStorage.setItem('wc_essai_non','1');
if(sessionStorage.getItem('wc_essai_non')) return;

const J=864e5, iso=j=>new Date(Date.now()+j*J).toISOString(), CLE='wc_essai';
const TARIFS=[{pack:'starter',nom:'Starter',prix:999,premier_mois:499},{pack:'pro',nom:'Pro',prix:1999,premier_mois:999},{pack:'elite',nom:'Elite',prix:2999,premier_mois:1499}];
const tarif=p=>TARIFS.find(t=>t.pack===p);
const VIDE={statut:'inscrit',pack:null,pack_suivant:null,essai_utilise:false,essai_fin:null,prochain_paiement:null,prochain_montant:null,annule:false,acces_fin:null,pause_debut:null,pause_fin:null,code_promo:null,carte_fin:null,is_admin:false};
let D=lit(CLE)||{comptes:[],session:null,codes:[{id:'c1',code:'BIENVENUE20',discount:20,mois:1,limit_uses:100,uses:3,active:true,partenaire_id:null}],partenaires:[]};
const garde=()=>localStorage.setItem(CLE,JSON.stringify(D));
const abonne=(p,j=20)=>({statut:'abonne',pack:p,essai_utilise:true,prochain_paiement:iso(j),prochain_montant:tarif(p).prix,carte_fin:'4242'});
const PERSO={
  essai:{souscrit_le:iso(-2),statut:'essai',pack:'pro',essai_utilise:true,essai_fin:iso(5),prochain_paiement:iso(5),prochain_montant:999,carte_fin:'4242'},
  abonne:abonne('pro'), starter:abonne('starter'), elite:abonne('elite'),
  pause:{...abonne('pro',22),statut:'pause',pause_debut:iso(-8),pause_fin:iso(22)},
  impaye:{...abonne('pro',-2),statut:'impaye'},
  parti:{statut:'parti',essai_utilise:true}, dejavu:{statut:'parti',essai_utilise:true,blocage:'essai'}, bloque:{statut:'parti',essai_utilise:true,renonciations:2},
  admin:{statut:'offert',pack:'elite',is_admin:true}
};
const nouveau=(email,mdp,confirme,etat)=>{ D.comptes=D.comptes.filter(c=>c.email!==email); const c={id:'u'+Math.random().toString(36).slice(2,9),email,mdp,confirme,cree:iso(0),...VIDE,...etat}; D.comptes.push(c); garde(); return c; };
const ouvre=p=>{ D.session=nouveau(p+'@exemple.fr','motdepasse',true,PERSO[p]).id; garde(); };
if(PERSO[Q.get('compte')]){ ouvre(Q.get('compte')); history.replaceState(null,'',location.pathname); }

const moi=()=>D.comptes.find(c=>c.id===D.session)||null, parEmail=e=>D.comptes.find(c=>c.email===String(e).trim().toLowerCase());
const acces=c=>c.is_admin||['essai','abonne','offert'].includes(c.statut)||c.statut==='pause'&&Date.now()<Date.parse(c.pause_debut);
const vue=c=>{ const {mdp,confirme,...r}=c; return {...r,renonciation_fin:c.souscrit_le&&!c.renonce?new Date(Date.parse(c.souscrit_le)+14*J).toISOString():null,renonciations:c.renonciations||0,blocage:acces(c)?null:c.renonciations>1?'compte':c.blocage||null,acces:acces(c),niveau:c.is_admin||c.statut==='essai'?'elite':acces(c)?c.pack:null}; };
const factures=c=>c.pays?c.pays.map((p,i)=>({id:c.id+i,user_id:c.id,pack:c.pack,montant:p[1],rembourse:0,statut:p[2],le:p[0],facture:null})):c.statut==='inscrit'||c.statut==='essai'||!c.pack?[]:[{id:'f2',montant:tarif(c.pack).prix,j:-10},{id:'f1',montant:tarif(c.pack).premier_mois,j:-40}].map(f=>({id:f.id+c.id,user_id:c.id,pack:c.pack,montant:f.montant,rembourse:0,statut:'paye',le:iso(f.j),facture:null}));
const err=code=>({data:{session:null},error:{code}}), ok=data=>({data,error:null}), non=erreur=>ok({erreur});
const carte=(c,pack,code,j=7)=>{ const q=new URLSearchParams({u:c.id,pack,j}); if(code)q.set('code',code); return {url:'essai-carte.html?'+q}; };

const F={
  inscription(d){
    if(d.action==='code'){ const p=D.codes.find(x=>x.active&&x.mois&&x.code===String(d.code).trim().toUpperCase()); return p?{code:p.code,reduction:p.discount,mois:p.mois}:{erreur:'code_invalide'}; }
    const email=String(d.email||'').trim().toLowerCase(), c=parEmail(email);
    if(d.action==='changer_email'){ if(!c||c.mdp!==d.password) return {erreur:'identifiants'}; if(parEmail(d.nouvel_email)) return {erreur:'compte_existe'}; c.email=d.nouvel_email.trim().toLowerCase(); garde(); return {ok:true}; }
    const jeton=/^a{64}$/.test(d.jeton||'')&&D.comptes.filter(x=>x.statut==='inscrit').pop();
    if(d.action==='reprise') return jeton?{email:jeton.email,pack:'pro',essai_jours:30,offre_fin:iso(.5),prix_reduit:false,...(jeton.confirme?{connecter:true}:{})}:{erreur:'lien_expire'};
    if(d.action==='stop_relances') return {ok:true};
    if(d.action==='reprendre'){ if(!jeton) return {erreur:'lien_expire'}; if(String(d.password||'').length<8) return {erreur:'mot_de_passe_court'}; jeton.mdp=d.password; garde(); return carte(jeton,d.pack,d.code,30); }
    if(!/^\S+@\S+\.\S+$/.test(email)) return {erreur:'email_invalide'};
    if(String(d.password||'').length<8) return {erreur:'mot_de_passe_court'};
    if(!d.majeur) return {erreur:'majeur'};
    if(c&&(c.confirme||c.mdp!==d.password)) return {erreur:'compte_existe'};
    if(c&&c.statut!=='inscrit') return {confirmer:true};
    if(d.action==='commencer'){ if(!c) nouveau(email,d.password,false,{stats:!!document.getElementById('sta')?.checked}); return {ok:true}; }
    if(d.code&&F.inscription({action:'code',code:d.code}).erreur) return {erreur:'code_invalide'};
    return carte(c||nouveau(email,d.password,false,{}),d.pack,d.code);
  },
  abonnement(d){
    const c=moi(); if(!c) return {erreur:'connexion'};
    if(d.action==='demarrer') return c.renonciations>1?{erreur:'compte_bloque'}:carte(c,d.pack,d.code,d.jeton?30:7);
    if(d.action==='renoncer'){ if(!c.souscrit_le||c.renonce||Date.parse(c.souscrit_le)+14*J<Date.now()) return {erreur:'pas_abonne'}; Object.assign(c,VIDE,{statut:'parti',essai_utilise:true,renonce:d.nom,renonciations:(c.renonciations||0)+1,is_admin:c.is_admin}); garde(); return {ok:true}; }
    if(d.action==='carte') return {url:'essai-carte.html?u='+c.id+'&carte=1'};
    if(!['essai','abonne','pause','impaye'].includes(c.statut)) return {erreur:'pas_abonne'};
    const commence=c.statut==='pause'&&Date.now()>=Date.parse(c.pause_debut);
    if(d.action==='changer'){
      if(c.statut==='impaye') return {erreur:'paiement_a_regler'};
      if(d.pack===(c.pack_suivant||c.pack)) return {erreur:'meme_formule'};
      if(c.statut==='essai'){ c.pack=d.pack; c.prochain_montant=tarif(d.pack).premier_mois; }
      else { c.pack_suivant=d.pack===c.pack?null:d.pack; c.prochain_montant=tarif(d.pack).prix; }
    }
    if(d.action==='annuler'){
      if(c.statut==='impaye'||commence) Object.assign(c,VIDE,{statut:'parti',essai_utilise:true,is_admin:c.is_admin});
      else Object.assign(c,{annule:true,acces_fin:c.statut==='pause'?c.pause_debut:c.prochain_paiement,prochain_paiement:null,prochain_montant:null,statut:c.statut==='pause'?'abonne':c.statut,pause_debut:null,pause_fin:null});
    }
    if(d.action==='reprendre'){ if(!c.annule) return {erreur:'pas_annule'}; Object.assign(c,{annule:false,prochain_paiement:c.acces_fin,prochain_montant:c.statut==='essai'?tarif(c.pack).premier_mois:tarif(c.pack_suivant||c.pack).prix,acces_fin:null}); }
    if(d.action==='pause'){ if(c.statut!=='abonne') return {erreur:'pause_impossible'}; const f=new Date(c.prochain_paiement); f.setMonth(f.getMonth()+1); Object.assign(c,{statut:'pause',pause_debut:c.prochain_paiement,pause_fin:f.toISOString(),prochain_paiement:f.toISOString()}); }
    if(d.action==='arreter_pause') Object.assign(c,{statut:'abonne',prochain_paiement:commence?iso(30):c.pause_debut,pause_debut:null,pause_fin:null});
    garde(); return {ok:true};
  }
};
const TABLES={tarifs:()=>TARIFS,paiements:()=>D.comptes.flatMap(factures),profiles:()=>D.comptes.map(vue),promo_codes:()=>D.codes,partenaires:()=>D.partenaires,partenaires_versements:()=>D.versements||=[]};
function table(nom){
  let L=TABLES[nom]?.()||[], un=false; const q={
    select:()=>q, order:(k,o)=>{L=[...L].sort((a,b)=>(a[k]>b[k]?1:-1)*(o?.ascending===false?-1:1));return q;}, limit:n=>{L=L.slice(0,n);return q;},
    eq:(k,v)=>{L=L.filter(x=>x[k]===v);if(q.maj){L.forEach(x=>Object.assign(x,q.maj));garde();}return q;},
    insert:x=>{L=[].concat(x).map(y=>({id:'n'+Math.random().toString(36).slice(2,9),created_at:iso(0),uses:0,active:true,actif:true,...y}));TABLES[nom]().push(...L);garde();return q;},
    upsert:x=>q.insert(x), update:x=>{q.maj=x;return q;}, maybeSingle:()=>{un=true;return q;}, single:()=>{un=true;return q;},
    then:(a,b)=>Promise.resolve(ok(un?L[0]||null:L)).then(a,b)};
  return q;
}
// Joueurs inventés, pour la page admin : nom, formule, inscrit il y a n jours, situation, code, partenaire.
const FAUX=[['lucas.martin','pro',1],['ines.b','starter',2,'','','studio-roulette'],['karim.d','elite',3],['sofia.r','pro',4,'','BIENVENUE20'],['paul.g','starter',5,'inscrit'],['nadia.k','pro',6,'','','paul-direct'],['hugo.p','pro',10,'parti'],['julie.v','starter',12],['marc.o','pro',14,'impaye'],['yanis.t','elite',17,'','','studio-roulette'],['clara.m','starter',21],['david.s','pro',25,'','','studio-roulette'],['emma.g','pro',31],['bruno.c','elite',38],['lea.f','starter',42,'pause'],['omar.h','pro',45,'','BIENVENUE20','paul-direct'],['alice.n','starter',49],['victor.j','pro',53],['sarah.l','elite',60,'','','studio-roulette'],['farid.a','pro',70]];
function seme(){
  if(D.seme) return; D.seme=1;
  D.partenaires=[{id:'p1',nom:'Studio Roulette',slug:'studio-roulette',type:'part',paliers:null,montant:null},{id:'p2',nom:'Paul Direct',slug:'paul-direct',type:'part',paliers:[{des:1,taux:30}],montant:null}].map(p=>({duree_mois:12,actif:true,created_at:iso(-70),...p,paliers:p.paliers||PALIERS}));
  FAUX.forEach(([n,pack,j,s,code,ref])=>{const t=tarif(pack),c=nouveau(n+'@exemple.fr','motdepasse',true,{pack,cree:iso(-j),code_promo:code||null,ref:ref||null,carte_fin:'4242',essai_utilise:true,essai_fin:iso(7-j)});
    c.pays=[];for(let k=0;7-j+30*k<=0;k++)c.pays.push([iso(7-j+30*k),k?t.prix:t.premier_mois,'paye']);const suite=7-j+30*c.pays.length;
    c.statut=s||(j<7?'essai':'abonne');Object.assign(c,{prochain_paiement:iso(suite),prochain_montant:c.pays.length?t.prix:t.premier_mois});
    if(s==='inscrit')Object.assign(c,{...VIDE,ref:c.ref,pays:[]});if(s==='parti')Object.assign(c,{pays:[],prochain_paiement:null,prochain_montant:null,acces_fin:iso(7-j)});
    if(s==='impaye')c.pays[c.pays.length-1][2]='refuse';if(s==='pause')Object.assign(c,{pause_debut:iso(suite-30),pause_fin:iso(suite)})});
  garde();
}
const PALIERS=[{des:1,taux:20},{des:11,taux:25},{des:26,taux:30},{des:51,taux:35}], mo=d=>{d=new Date(d);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-01';}, som=l=>l.reduce((a,b)=>a+b,0);
const admin=f=>a=>{if(!moi()?.is_admin)throw 0;seme();return f(a||{});}, joueurs=()=>D.comptes.filter(c=>!c.is_admin), paye=c=>factures(c).filter(f=>f.statut==='paye');
const RPC={mon_compte:()=>moi()&&vue(moi()),
  admin_list_users:admin(()=>joueurs().map(c=>({...vue(c),created_at:c.cree,email_valide:c.confirme,partenaire:D.partenaires.find(p=>p.slug===c.ref)?.nom||null,legacy:false})).sort((a,b)=>a.created_at<b.created_at?1:-1)),
  admin_revenus:admin(()=>{const J=joueurs(),P=J.flatMap(paye),n=new Date(),fini=J.filter(c=>c.essai_utilise&&Date.parse(c.essai_fin)<=Date.now()),mm=i=>mo(new Date(n.getFullYear(),n.getMonth()-i,1));return {
    encaisse_ce_mois:som(P.filter(f=>mo(f.le)===mm(0)).map(f=>f.montant)),prevu_mois_prochain:som(J.filter(c=>c.prochain_paiement&&c.statut!=='impaye'&&mo(c.prochain_paiement)===mm(-1)).map(c=>c.prochain_montant)),
    essais_finis:fini.length,essais_convertis:fini.filter(c=>paye(c).length).length,formules:TARIFS.map(t=>({...t,abonnes:J.filter(c=>c.statut==='abonne'&&c.pack===t.pack).length})),
    mois:[0,1,2,3,4,5,6,7,8,9,10,11].map(i=>({mois:mm(i),inscrits:J.filter(c=>c.essai_utilise&&mo(c.cree)===mm(i)).length,encaisse:som(P.filter(f=>mo(f.le)===mm(i)).map(f=>f.montant))}))};}),
  admin_partenaires:admin(({p_mois})=>{const m=p_mois||mo(Date.now());return D.partenaires.map(p=>{const S=joueurs().filter(c=>c.ref===p.slug),prem=c=>paye(c).map(f=>f.le).sort()[0],am=S.filter(c=>prem(c)&&mo(prem(c))<=m).length,taux=[...p.paliers].reverse().find(x=>x.des<=Math.max(am,1)).taux;
    return {...p,taux:p.type==='part'?taux:null,inscrits:S.length,abonnes:S.filter(c=>c.statut==='abonne').length,amenes:am,a_payer:p.type==='part'?Math.round(som(S.flatMap(paye).filter(f=>mo(f.le)===m).map(f=>f.montant))*taux/100):S.filter(c=>prem(c)&&mo(prem(c))===m).length*p.montant,versement:(D.versements||[]).find(v=>v.partenaire_id===p.id&&v.mois===m)||null};});})};
window.WC_ESSAI={donnees:()=>D,garde,moi,vue,factures,tarif,TARIFS,RPC,iso};
const session=()=>{const c=moi();return c?{user:{id:c.id,email:c.email}}:null;};
window.supabase={createClient:()=>({
  auth:{
    getSession:async()=>ok({session:session()}), getUser:async()=>ok({user:session()?.user||null}),
    signInWithPassword:async({email,password})=>{const c=parEmail(email);if(!c||c.mdp!==password)return err('invalid_credentials');if(!c.confirme)return err('email_not_confirmed');D.session=c.id;garde();return ok({session:session(),user:session().user});},
    resend:async()=>ok({}), resetPasswordForEmail:async()=>ok({}), signOut:async()=>{D.session=null;garde();return ok({});},
    updateUser:async x=>{const c=moi();if(!c)return err('session_not_found');if(x.password)c.mdp=x.password;if(x.email&&parEmail(x.email))return err('email_exists');garde();return ok({user:session().user});},
    onAuthStateChange:()=>ok({subscription:{unsubscribe(){}}})
  },
  from:table, rpc:async(n,a)=>{try{return ok(RPC[n](a));}catch(e){return {data:null,error:{code:'42501',message:n}};}},
  functions:{invoke:async(n,{body})=>{await new Promise(r=>setTimeout(r,250));return F[n]?ok(F[n](body)):non('technique');}}
})};

// Petit onglet à gauche : dit que c'est un essai et permet de changer de compte.
addEventListener('DOMContentLoaded',()=>{
  const d=document.createElement('details');
  d.innerHTML=`<summary>Essai</summary><div><b>Version d'essai</b><p>Comptes et paiements inventés, aucun argent en jeu.</p><p data-m hidden>Ici, aucun vrai email ne part. Clique sur ce bouton pour continuer :<button type="button" data-ok>J'ai cliqué sur le lien reçu par email</button></p><label>Voir le site comme<select><option value="">Choisir…</option><option value="essai">Joueur en essai gratuit (tout ouvert)</option><option value="starter">Abonné Starter (après les 7 jours)</option><option value="abonne">Abonné Pro (après les 7 jours)</option><option value="elite">Abonné Elite (après les 7 jours)</option><option value="pause">Joueur en pause</option><option value="impaye">Paiement refusé</option><option value="parti">Ancien joueur</option><option value="admin">Admin</option><option value="zero">Visiteur, sans compte</option></select></label></div>`;
  const css=document.createElement('style');
  css.textContent=`.wcess{position:fixed;left:0;top:45%;z-index:99;font:15px/1.35 Barlow,Arial,sans-serif;color:#16241b}.wcess summary{list-style:none;cursor:pointer;background:#f3ead6;padding:10px 3px;border-radius:0 6px 6px 0;writing-mode:vertical-rl;font-size:12px;font-weight:700;width:max-content}.wcess summary::-webkit-details-marker{display:none}.wcess>div{position:absolute;left:28px;top:0;width:260px;background:#f3ead6;border-radius:8px;padding:12px 14px;box-shadow:0 10px 30px #000a}.wcess p{margin:4px 0 10px}.wcess select,.wcess button{display:block;width:100%;margin-top:4px;padding:8px;font:inherit;color:#16241b;background:#fff;border:1px solid #16241b;border-radius:6px}`;
  document.head.append(css); d.className='wcess'; document.body.append(d);
  // Accord pour les statistiques : montré ici seulement. Les tirages lus restent dans ce navigateur (essai-tirages.js).
  document.querySelectorAll('[data-stats]').forEach(x=>x.hidden=false);
  const st=document.getElementById('stm');if(st){st.checked=!!moi()?.stats;st.onchange=()=>{const c=moi();if(!c)return;c.stats=st.checked;garde();window.WCReleve?.accord(c);st.closest('dialog').querySelector('.cm').textContent=st.checked?tr('C\'est noté, merci.'):tr('C\'est noté : tes tirages ne seront pas collectés.');};}
  const m=d.querySelector('[data-m]'), a=()=>D.comptes.filter(c=>!c.confirme&&c.statut!=='inscrit').pop();
  d.ontoggle=()=>{D=lit(CLE)||D;m.hidden=!a();};
  // Aucun vrai email ne part : à l'étape « Confirme ton email », le panneau s'ouvre seul avec le bouton qui remplace le lien.
  const mail=document.getElementById('s-email');if(mail){const v=()=>{if(!mail.hidden)d.open=true;};v();new MutationObserver(v).observe(mail,{attributes:true,attributeFilter:['hidden']});}
  d.querySelector('[data-ok]').onclick=()=>{const c=a();c.confirme=true;D.session=c.id;garde();location.href='app.html';};
  d.querySelector('select').onchange=e=>{const v=e.target.value;if(!v)return;if(v==='zero'){localStorage.removeItem(CLE);location.href='index.html';return;}ouvre(v);location.href=v==='admin'?'admin.html':'app.html';};
});
})();
