// Page admin : joueurs, revenus, codes promo, partenaires. Les droits sont vérifiés par la base, pas ici.
{
const $=i=>document.getElementById(i),eur=c=>(c/100).toFixed(2).replace('.',',')+' €',NOW=new Date();
const jr=d=>{if(!d)return'';d=new Date(d);return d.toLocaleDateString('fr-FR',{day:'numeric',month:'long',...(d.getFullYear()!==NOW.getFullYear()?{year:'numeric'}:{})})};
const cle=i=>{const d=new Date(NOW.getFullYear(),NOW.getMonth()-i,1);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-01'};
const nomMois=k=>{const[a,m]=k.split('-').map(Number),t=new Date(a,m-1,1).toLocaleDateString('fr-FR',{month:'long',...(a!==NOW.getFullYear()?{year:'numeric'}:{})});return t[0].toUpperCase()+t.slice(1)};
const w=(x,y)=>`<div><dt>${x}</dt><dd>${y}</dd></div>`;
const SIT={inscrit:['Sans carte','p'],essai:['En essai','e'],abonne:['Abonné','a'],pause:['En pause','p'],impaye:['Paiement refusé','x'],parti:['Parti','f'],offert:['Accès offert','a'],ancien:['Ancien compte','f']};
const FILTRES=[['','Tous'],['essai','En essai'],['abonne','Abonnés'],['pause','En pause'],['impaye','Paiement refusé'],['parti','Partis'],['inscrit','Sans carte']];
const PALIERS=[{des:1,taux:20},{des:11,taux:25},{des:26,taux:30},{des:51,taux:35}];
let U=[],R=null,C=[],A=[],M=[],T={},fl='',tab=0,pq=null,ed=null,occupe=false;
const lit=async p=>{const{data,error}=await p;if(error)throw error;return data};
const PANNE='Un problème est survenu. Réessaie.';
const agit=async(ou,f)=>{if(occupe)return;occupe=true;try{await f()}catch(e){console.error(e);$(ou).textContent=PANNE}occupe=false};
const sit=o=>o.legacy?'ancien':o.statut,nomF=p=>T[p]?.nom||'';
const suite=o=>({essai:()=>o.annule?`Annulé, ouvert jusqu'au ${jr(o.acces_fin)}`:`${jr(o.prochain_paiement)}, ${eur(o.prochain_montant)}`,abonne:()=>o.annule?`Annulé, ouvert jusqu'au ${jr(o.acces_fin)}`:`${jr(o.prochain_paiement)}, ${eur(o.prochain_montant)}`,pause:()=>`Reprend le ${jr(o.pause_fin)}`,impaye:()=>'À régler'})[sit(o)]?.()||'Aucun';

function joueurs(){
 $('fil').innerHTML=FILTRES.map(([k,t])=>{const n=U.filter(o=>!k||sit(o)===k).length;return`<button data-k="${k}" aria-pressed="${k===fl}" class="${k==='impaye'&&n?'al':''}"><b>${n}</b>${t}</button>`}).join('');
 const q=$('q').value.trim().toLowerCase(),v=U.map((o,i)=>[o,i]).filter(([o])=>(!fl||sit(o)===fl)&&o.email.toLowerCase().includes(q));
 $('tj').innerHTML=v.map(([o,i])=>`<tr class="c" data-i="${i}"><td><button class="lk">${esc(o.email)}</button></td><td class="s ${SIT[sit(o)][1]}">${SIT[sit(o)][0]}</td><td>${esc(nomF(o.pack))}</td><td>${suite(o)}</td><td>${jr(o.created_at)}</td></tr>`).join('');$('vi').hidden=v.length>0}
async function fiche(o){const s=sit(o),l=[['Situation',SIT[s][0]+(o.email_valide===false?', email pas confirmé':'')],nomF(o.pack)&&s!=='inscrit'?['Formule',`${esc(nomF(o.pack))}, ${eur(T[o.pack].prix)} par mois`]:null,['Inscrit le',jr(o.created_at)],
  s==='essai'?["Fin de l'essai",jr(o.essai_fin)]:null,['essai','abonne','pause','impaye'].includes(s)?[s==='pause'?'Pause':s==='impaye'?'Paiement':'Prochain paiement',suite(o)]:null,o.pack_suivant?['Prochaine formule',esc(nomF(o.pack_suivant))]:null,o.code_promo?['Code promo',esc(o.code_promo)]:null,o.partenaire?['Amené par',esc(o.partenaire)]:null];
 $('jt').textContent=o.email;$('jd').innerHTML=l.filter(Boolean).map(x=>w(...x)).join('');$('jp').innerHTML=w('Un instant…','');$('dj').showModal();
 let h;try{const p=o.id?await lit(sb.from('paiements').select('*').eq('user_id',o.id).order('le',{ascending:false})):[];h=p.map(x=>w(jr(x.le),eur(x.montant)+(x.statut==='refuse'?', refusé':x.rembourse?`, ${eur(x.rembourse)} remboursés`:''))).join('')||w('Aucun paiement pour le moment.','')}catch(e){console.error(e);h=w(PANNE,'')}
 if($('jt').textContent===o.email)$('jp').innerHTML=h}
function revenus(){
 $('big').innerHTML=[['Encaissé en '+nomMois(cle(0)).toLowerCase(),eur(R.encaisse_ce_mois),"jusqu'à aujourd'hui"],['Prévu en '+nomMois(cle(-1)).toLowerCase(),eur(R.prevu_mois_prochain),"si personne n'annule"],["Restés après l'essai",`${R.essais_convertis} sur ${R.essais_finis}`,'joueurs qui ont payé au moins un mois']].map(x=>`<div><span>${x[0]}</span><strong>${x[1]}</strong><span>${x[2]}</span></div>`).join('');
 const f=R.formules||[];$('tf').innerHTML=f.map(x=>`<tr><td>${esc(x.nom)}</td><td class="r">${eur(x.prix)}</td><td class="r">${x.abonnes}</td><td class="r">${eur(x.abonnes*x.prix)}</td></tr>`).join('')+`<tr class="s"><td>Total</td><td></td><td class="r">${f.reduce((a,x)=>a+x.abonnes,0)}</td><td class="r">${eur(f.reduce((a,x)=>a+x.abonnes*x.prix,0))}</td></tr>`;
 const m=R.mois||[];let d=m.length;while(d>1&&!m[d-1].inscrits&&!m[d-1].encaisse)d--;
 $('tm').innerHTML=m.slice(0,d).map(x=>`<tr><td>${nomMois(x.mois)}</td><td class="r">${x.inscrits}</td><td class="r">${eur(x.encaisse)}</td></tr>`).join('')}
function codes(){$('tc').innerHTML=C.map((c,i)=>{const plein=c.limit_uses&&c.uses>=c.limit_uses,vieux=!c.mois;
  return`<tr><td class="s">${esc(c.code)}</td><td>${c.discount} %${vieux?'':` pendant ${c.mois} mois`}</td><td>${c.uses||0} fois${c.limit_uses?' sur '+c.limit_uses:''}</td><td class="s ${c.active&&!vieux?'a':'f'}">${vieux?'Ancien code, sans effet':c.active?'Actif':'Arrêté'}</td><td class="r">${vieux?'':plein?'Limite atteinte':`<button class="lk" data-c="${i}">${c.active?'Arrêter':'Réactiver'}</button>`}</td></tr>`}).join('')||'<tr><td colspan="5">Aucun code pour le moment.</td></tr>'}

const adresse=n=>n.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''),lien=s=>'wheelcaller.com/?ref='+s;
const paliers=a=>a.type==='part'&&a.paliers.length>1,part=a=>a.type==='fixe'?eur(a.montant)+' par abonné':paliers(a)?a.taux+' %':a.paliers[0].taux+' %, négocié';
// M[i] : la même liste pour le mois en cours (0) et les mois précédents.
const moisDe=(id,i)=>M[i]?.find(a=>a.id===id),reste=id=>M.reduce((s,l)=>{const a=l.find(x=>x.id===id);return s+(a&&!a.versement?a.a_payer:0)},0);
function parts(){$('tp').innerHTML=A.map((a,i)=>`<tr><td><button class="lk" data-p="${i}">${esc(a.nom)}</button></td><td>${esc(lien(a.slug))} <button class="lk" data-l="${i}" aria-label="Copier le lien de ${esc(a.nom)}">Copier</button></td><td class="r">${a.inscrits}</td><td class="r">${a.amenes}</td><td class="r">${part(a)}</td><td class="r s">${eur(reste(a.id))}</td></tr>`).join('')||'<tr><td colspan="6">Aucun partenaire pour le moment.</td></tr>';
 $('pal').innerHTML=PALIERS.map((p,j)=>`<li><b>${p.taux} %</b>${PALIERS[j+1]?`${p.des} à ${PALIERS[j+1].des-1} abonnés`:`${p.des} abonnés et plus`}</li>`).join('')}
function fichep(a){pq=a;const sv=paliers(a)&&a.paliers.find(p=>p.des>Math.max(a.amenes,1));
 $('qt').textContent=a.nom;$('qi').innerHTML=w('Son lien',esc(lien(a.slug)))+w('Sa part',part(a))+(sv?w('Prochain palier',`${sv.taux} %, encore ${sv.des-a.amenes} abonné${sv.des-a.amenes>1?'s':''}`):'');
 $('qd').innerHTML=U.filter(o=>o.ref===a.slug&&o.essai_utilise).map(o=>w(esc(o.email),`${SIT[sit(o)][0]}${nomF(o.pack)?', '+esc(nomF(o.pack)):''}`)).join('')||w('Personne pour le moment.','');
 $('qm').innerHTML=M.map((_,i)=>[moisDe(a.id,i),i]).filter(([x])=>x&&(x.a_payer>0||x.versement)).map(([x,i])=>w(nomMois(cle(i)),x.versement?`${eur(x.versement.montant)}<small>Payé le ${jr(x.versement.verse_le)}</small>`:i?`${eur(x.a_payer)}<button class="b m" data-m="${i}">Noter comme payé</button>`:`${eur(x.a_payer)}<small>Mois en cours</small>`)).join('')||w('Rien à payer.','')}
async function lisPartenaires(){M=await Promise.all([...Array(12)].map((_,i)=>lit(sb.rpc('admin_partenaires',{p_mois:cle(i)}))));A=M[0];parts()}
const lisCodes=async()=>{C=await lit(sb.from('promo_codes').select('*').order('id',{ascending:false}));codes()};

function va(n,f){tab=n;for(let i=0;i<5;i++){$('p'+i).hidden=i!==n;$('t'+i).setAttribute('aria-selected',i===n);$('t'+i).tabIndex=i===n?0:-1}if(f)$('t'+n).focus();if(n===4)lisTirages()}
for(let i=0;i<5;i++)$('t'+i).onclick=()=>va(i);
document.querySelector('nav').onkeydown=e=>{const d={ArrowRight:1,ArrowLeft:4}[e.key];if(d)va((tab+d)%5,true)};
$('fil').onclick=e=>{const b=e.target.closest('button');if(!b)return;fl=b.dataset.k;joueurs();$('fil').querySelector(`[data-k="${fl}"]`).focus()};
$('q').oninput=joueurs;$('tj').onclick=e=>{const r=e.target.closest('tr');if(r)fiche(U[r.dataset.i])};
// Une cellule qui commence par = + - @ serait lue comme une formule par Excel.
$('csv').onclick=()=>{const c=x=>'"'+String(x??'').replace(/^[=+\-@\t]/,"'$&").replace(/"/g,'""')+'"',L=[['Email','Situation','Formule','Prochain paiement','Inscrit le','Code promo','Partenaire'],...U.map(o=>[o.email,SIT[sit(o)][0],nomF(o.pack),suite(o),jr(o.created_at),o.code_promo,o.partenaire])];
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+L.map(l=>l.map(c).join(';')).join('\r\n')],{type:'text/csv'}));a.download='joueurs-wheelcaller.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);$('m0').textContent='La liste est téléchargée. Elle s\'ouvre avec Excel.'};
$('jx').onclick=()=>$('dj').close();$('qx').onclick=()=>$('dq').close();document.querySelectorAll('[data-x]').forEach(b=>b.onclick=()=>b.closest('dialog').close());

$('nc').onclick=()=>{$('fc').reset();$('ce').textContent='';$('dc').showModal()};
$('fc').onsubmit=e=>{e.preventDefault();const v=$('c1').value.trim().toUpperCase(),m=+$('c4').value;
 $('ce').textContent=!/^[A-Z0-9]{3,16}$/.test(v)?'Le code doit avoir 3 à 16 lettres ou chiffres, sans espace ni accent.':C.some(c=>c.code.toUpperCase()===v)?'Ce code existe déjà.':!Number.isInteger(m)||m<1?'Indique un nombre de joueurs.':'';if($('ce').textContent)return;
 agit('ce',async()=>{await lit(sb.from('promo_codes').insert({code:v,discount:+$('c2').value,mois:+$('c3').value,limit_uses:m,uses:0,active:true}));await lisCodes();$('dc').close();$('m2').textContent=`Le code ${v} est prêt.`})};
$('tc').onclick=e=>{const i=e.target.dataset.c;if(i===undefined)return;const c=C[i],on=!c.active;
 agit('m2',async()=>{await lit(sb.from('promo_codes').update({active:on}).eq('id',c.id));await lisCodes();$('m2').textContent=on?`Le code ${c.code} marche à nouveau.`:`Le code ${c.code} ne marche plus. Ceux qui l'ont déjà utilisé gardent leur réduction.`})};

const champ=()=>{const t=$('a2').value;$('a3l').hidden=t==='b';$('al').textContent=t==='f'?'Montant en €':'Part en %'};
$('np').onclick=()=>{ed=null;$('fa').reset();champ();$('a1').disabled=false;$('at').textContent='Ajouter un partenaire';$('ap').textContent="Il reçoit un lien à partager. Tu vois ici les joueurs qu'il t'amène.";$('ab').textContent='Créer son lien';$('ae').textContent='';$('da').showModal()};
$('qe').onclick=()=>{ed=pq;$('a1').value=ed.nom;$('a1').disabled=true;$('a2').value=ed.type==='fixe'?'f':paliers(ed)?'b':'p';$('a3').value=ed.type==='fixe'?ed.montant/100:paliers(ed)?20:ed.paliers[0].taux;champ();$('at').textContent='Changer sa part';$('ap').textContent='Le changement vaut pour les prochains paiements. Ce que tu lui dois déjà ne bouge pas.';$('ab').textContent='Enregistrer';$('ae').textContent='';$('dq').close();$('da').showModal()};
$('a2').onchange=()=>{champ();$('a3').value=$('a2').value==='f'?10:20};
$('fa').onsubmit=e=>{e.preventDefault();const n=$('a1').value.trim(),v=+$('a3').value,t=$('a2').value,s=adresse(n);
 $('ae').textContent=!s?'Indique son nom.':!ed&&A.some(a=>a.slug===s)?'Ce partenaire existe déjà.':t!=='b'&&(!(v>0)||t==='p'&&v>100)?'Indique ce qu\'il gagne.':'';if($('ae').textContent)return;
 const x=t==='f'?{type:'fixe',montant:Math.round(v*100)}:{type:'part',montant:null,paliers:t==='b'?PALIERS:[{des:1,taux:v}]};
 agit('ae',async()=>{await lit(ed?sb.from('partenaires').update(x).eq('id',ed.id):sb.from('partenaires').insert({nom:n,slug:s,...x}));await lisPartenaires();$('da').close();$('m3').textContent=ed?`La part de ${n} est changée pour les prochains paiements.`:`Le lien de ${n} est prêt.`})};
$('qm').onclick=e=>{const i=+e.target.dataset.m;if(!i)return;const x=moisDe(pq.id,i);
 agit('qr',async()=>{await lit(sb.from('partenaires_versements').upsert({partenaire_id:pq.id,mois:cle(i),montant:x.a_payer}));await lisPartenaires();fichep(A.find(a=>a.id===pq.id));$('qr').textContent='Versement noté.';$('qx').focus()})};
$('tp').onclick=e=>{const q=e.target.dataset.p;if(q!==undefined){$('qr').textContent='';fichep(A[q]);$('dq').showModal();return}const i=e.target.dataset.l;if(i===undefined)return;
 (navigator.clipboard?navigator.clipboard.writeText('https://'+lien(A[i].slug)):Promise.reject()).then(()=>$('m3').textContent='Lien copié.',()=>$('m3').textContent='La copie est bloquée ici. Sélectionne le lien pour le copier.')};

// Tirages lus chez les joueurs qui ont donné leur accord. Sur une adresse de test, ce sont les tirages de test.
let G=[],gi=0,gg='h';
const nb=n=>n.toLocaleString('fr-FR'),pct=(x,n)=>n?(100*x/n).toLocaleString('fr-FR',{maximumFractionDigits:1})+' %':'',peu=x=>x.toLocaleString('fr-FR',{maximumFractionDigits:x<1?2:x<10?1:0}),ROUGES=[1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36],coul=n=>n?ROUGES.includes(n)?'R':'N':'V';
const heure=d=>new Date(d).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}).replace(':',' h '),fois=n=>`${nb(n)} fois`;
async function lisTirages(){
 if(!G.length){$('gt').hidden=true;$('gv').hidden=false;$('gv').textContent='Un instant…'}
 try{G=((await lit(sb.rpc('admin_tirages',{p_essai:!!window.WC_TEST})))||[]).filter(t=>t.tirages).map(t=>[t,WCAnalyse.table(t)])}
 catch(e){console.error(e);G=[];$('gt').hidden=true;$('gv').hidden=false;$('gv').textContent=e?.code==='PGRST202'?"L'enregistrement des tirages n'est pas encore installé.":PANNE;return}
 if(gi>=G.length)gi=0;$('gt').hidden=!G.length;$('gv').hidden=!!G.length&&!window.WC_ESSAI;
 $('gv').innerHTML=G.length?window.WC_ESSAI?.tiragesInventes?'Exemple : ces tirages sont inventés, pour voir la page remplie.':'Démonstration : seulement les tirages lus dans ce navigateur.':"Aucun tirage pour le moment. Ils arrivent quand un joueur partage son écran et accepte la collecte."+(window.WC_ESSAI?.inventeTirages?' <button class="lk" id="gx">Voir un exemple rempli</button>':'');
 if($('gx'))$('gx').onclick=()=>{WC_ESSAI.inventeTirages();lisTirages()};
 if(G.length)tirages()}
function tirages(){const[t,a]=G[gi],s=a.series;
 $('gf').innerHTML=G.map(([x,y],i)=>`<button data-i="${i}" aria-pressed="${i===gi}" class="${y.verdict==='ecart'?'al':''}"><b>${nb(x.tirages)}</b>${esc(y.nom)}</button>`).join('');
 $('ge').className='ver '+a.verdict;$('ge').innerHTML=`<h2>${esc(a.titre)}</h2><p>${esc(a.texte)}</p>`+(a.ecarts.length?`<ul>${a.ecarts.slice(0,6).map(x=>`<li>${x.ou?`<b>${esc(x.ou[0].toUpperCase()+x.ou.slice(1))}.</b> `:''}${esc(x.dit)}${x.repete?.jours>1?`<br><small>Dans le même sens ${x.repete.meme_sens} jours sur ${x.repete.jours}.</small>`:''}</li>`).join('')}</ul>${a.ecarts.length>6?`<p>Et ${a.ecarts.length-6} autres écarts.</p>`:''}`:'')+`<p><small>Tirages lus du ${jr(t.depuis)} au ${jr(t.jusqua)}${t.rates?`, ${nb(t.rates)} ratés`:''}. Un constat sur le passé, jamais une prévision.</small></p>`;
 $('gs').innerHTML=[['Au moins 10 fois la même couleur',s.dix,s.dix_attendu],['Au moins 15 fois la même couleur',s.quinze,s.quinze_attendu],['Au moins 3 zéros de suite',s.zeros3,s.zeros3_attendu]].map(x=>`<tr><td>${x[0]}</td><td class="r s">${fois(x[1])}</td><td class="r">${peu(x[2])}</td></tr>`).join('');
 const l=s.plus_longue;$('gl').textContent=l?`La plus longue : ${l.fois} fois ${l.couleur==='R'?'rouge':'noir'}, le ${jr(l.le)} à ${heure(l.le)}.`:'';
 groupes();numeros('gu',t.numeros);
 const m=t.multis;$('gm').hidden=!m;if(m){const mx=Math.max(...m.numeros),k=m.numeros.reduce((x,y)=>x+y,0),q=m.numeros.flatMap((n,i)=>n===mx?[i]:[]);
  $('gb').innerHTML=[['Le plus souvent multiplié',q.length>3?`${q.length} numéros`:q.join(', '),`${fois(mx)} sur ${nb(m.tours)} tours lus`],['Le plus gros',m.gros?m.gros.v+'x':'Pas lu',m.gros?`sur le ${m.gros.n}, le ${jr(m.gros.le)} à ${heure(m.gros.le)}`:''],['Un numéro multiplié est sorti',fois(m.gagnants),`${peu(k/37)} attendues par hasard`]].map(x=>`<div><span>${x[0]}</span><strong>${x[1]}</strong><span>${x[2]}</span></div>`).join('');numeros('gk',m.numeros)}}
const numeros=(i,L)=>$(i).innerHTML=L.map((n,k)=>`<li><b class="${coul(k)}">${k}</b>${nb(n)}</li>`).join('');
function groupes(){const t=G[gi][0],J=['lundi','mardi','mercredi','jeudi','vendredi','samedi','dimanche'],o=new Map(),C=['n','rouge','noir','zero','rn','r'];
 if(gg==='c')(t.services||[]).slice(0,30).forEach(x=>o.set(`${jr(x.debut)}, ${heure(x.debut)} à ${heure(x.fin)}`+' '.repeat(o.size),x));
 else for(const c of[...t.creneaux].sort((a,b)=>gg==='h'?a.heure-b.heure:a.jour-b.jour)){const h=Math.floor(c.heure/4)*4,k=gg==='h'?`${h} h à ${h===20?'minuit':h+4+' h'}`:J[c.jour-1][0].toUpperCase()+J[c.jour-1].slice(1),x=o.get(k)||{};for(const i of C)x[i]=(x[i]||0)+c[i];o.set(k,x)}
 $('gc').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.g===gg));$('gh').textContent={h:'Heure de Paris',j:'Jour',c:'Passage'}[gg];
 $('gq').innerHTML=[...o].map(([k,x])=>`<tr><td>${k}</td><td class="r">${nb(x.n)}</td><td class="r">${pct(x.rouge,x.n)}</td><td class="r">${pct(x.noir,x.n)}</td><td class="r">${pct(x.zero,x.n)}</td><td class="r">${pct(x.r,x.rn)}</td></tr>`).join('')||'<tr><td colspan="6">Aucun passage d\'au moins 20 tirages.</td></tr>';
 $('gn').textContent='Par hasard : rouge 48,6 %, noir 48,6 %, zéro 2,7 %, même couleur 48,6 %. Avec peu de tirages, un grand écart est normal.'+(gg==='c'?' Un passage change quand on clique sur « Nouveau croupier » dans le jeu.':'')}
$('gf').onclick=e=>{const b=e.target.closest('button');if(!b)return;gi=+b.dataset.i;tirages();$('gf').querySelector(`[data-i="${gi}"]`).focus()};
$('gc').onclick=e=>{const g=e.target.dataset.g;if(g){gg=g;groupes()}};

(async()=>{try{const c=await wcCompte();if(!c)return location.replace('index.html?connexion=1');
 if(!c.is_admin){$('att').textContent='Cette page est réservée à l\'admin.';return}
 const[u,r,t]=await Promise.all([lit(sb.rpc('admin_list_users')),lit(sb.rpc('admin_revenus')),wcTarifs(),lisCodes(),lisPartenaires()]);
 T=Object.fromEntries(t.map(x=>[x.pack,x]));U=u.filter(o=>!o.is_admin);R=r;joueurs();revenus();va(0);
 $('att').hidden=true;document.querySelector('main').hidden=document.querySelector('nav').hidden=false}
 catch(e){console.error(e);$('att').innerHTML='Je n\'arrive pas à charger la page. <button class="lk" onclick="location.reload()">Réessayer</button>'}})();
}
