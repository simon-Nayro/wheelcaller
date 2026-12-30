// Écran de jeu : tirages lus sur l'écran partagé (lecture.js) ou saisis à la main, tendance, conseil, partie.
// La partie reste dans le navigateur du joueur. Rien n'est envoyé.
const WCJeu=(()=>{
const $=i=>document.getElementById(i),RED=new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
// Ce que chaque formule ouvre. Pendant l'essai, tout est ouvert.
const NIVEAUX=['starter','pro','elite'],NOMS={starter:'Starter',pro:'Pro',elite:'Elite'};
const OUVRE={strat:{douz:'pro',col:'pro',jb:'elite',t32:'elite'},cov:{70:'pro',80:'pro',90:'pro'},prog:{dal:'pro',par:'elite',fib:'elite'}};
let niveau='starter',cle='',lecteur=null,open='';
const permis=(k,v)=>NIVEAUX.indexOf(OUVRE[k]?.[v]||'starter')<=NIVEAUX.indexOf(niveau);
const NEUF={table:'speed',strat:'num',cov:20,v:2,prog:'flat',base:1,max:300,h:[],step:0,wins:0,ses:0,sh:'off',perdu:0,on:0,last:null,own:0,kept:0,non:[],force:0,ajout:null,vu:0,nb:0,mu:[],real:null};
let s={...NEUF};
const seq=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i),ALL=seq(1,36);
const T={speed:['Speed Roulette','Tirages rapides',35],lightning:['Lightning Roulette','Un numéro simple paie 29 fois, pas 35',29],xxxtreme:['XXXtreme Lightning','Un numéro simple paie 19 fois, pas 35',19],immersive:['Immersive Roulette','Roulette classique filmée de près',35],gold:['Gold Saloon','Roulette classique',35],prive:['Salon Privé','Roulette classique, mises plus élevées',35]};
const S={num:['Numéros','Plusieurs numéros à la fois'],coul:['Couleurs','Rouge ou noir'],douz:['Douzaines','Un groupe de 12 : 1 à 12, 13 à 24 ou 25 à 36'],col:['Colonnes','Une des 3 colonnes de la table'],jb:['James Bond','Trois mises, tout sauf 1 à 12'],t32:['3/2','Une couleur et une colonne']};
const C={10:4,20:7,30:11,60:22,70:25,80:29,90:32};
const F=v=>v.toLocaleString(wcLangue.zone).replace(/\s/g,'\u00a0'),som=v=>tr`${F(v)} €`;
const e=(...a)=>a.map(x=>som(x*s.base)).join(', ');
const P={flat:['Mise fixe',()=>tr`Je mise toujours pareil.<br>Exemple : ${e(1,1,1)}`,'Risque faible'],dal:['Montée douce',()=>tr`Je perds : +${e(1)}. Je gagne : −${e(1)}.<br>Exemple, 2 pertes de suite : ${e(1,2,3)}`,"Risque moyen · méthode D'Alembert"],par:['Double si je gagne',()=>tr`Je gagne : je double. Je perds : je repars à ${e(1)}.<br>Exemple, 2 gains de suite : ${e(1,2,4)}`,'Risque moyen · méthode Paroli'],fib:['Rattrapage',()=>tr`Je perds : je monte de plus en plus vite.<br>5 pertes de suite : ${e(1,1,2,3,5,8)}`,'Risque élevé · méthode Fibonacci']};
// Paliers des boutons − et +. Le joueur peut aussi taper son montant, jusqu'au dernier palier.
const M=[1,2,3,5,10,20,50,100,200,500,1000,2000,5000,10000,20000,30000],L=[50,100,200,300,500,1000,2000,3000,5000,10000,20000,30000,50000,100000];
const FIB=[1,1,2,3,5,8,13,21];
const col=n=>n?RED.has(n)?'R':'N':'Z',ball=n=>`<div class="n ${col(n)}">${n}</div>`;
const eur=v=>(v>0?'+':v<0?'−':'')+som(Math.abs(v));
function best(l,f,ks){const c=ks.map(k=>l.filter(n=>f(n)===k).length),m=Math.max(...c),tied=ks.filter((k,i)=>c[i]===m);
 const k=tied.length>1?f(l.find(n=>tied.includes(f(n)))??ks[0]):tied[0];return[k??ks[0],m]}
const zone=n=>n?Math.ceil(n/12):0,colu=n=>n?(n-1)%3+1:0;
function calc(old){
 const h=s.h.slice(old?1:0),l5=h.slice(0,5),l3=h.slice(0,3),jc=l5.filter(n=>!n||n>12).length,two=new Set(l5).size<5,[z,zc]=best(l5,zone,[1,2,3]),[c,cc]=best(l5,col,['R','N']),[k,kc]=best(l5,colu,[1,2,3]);
 const u=s.base*(s.prog==='dal'?1+s.step:s.prog==='par'?2**s.wins:s.prog==='fib'?FIB[Math.min(s.step,7)]:1);
 // Couleurs : la série en cours suffit (2 fois de suite), pour réagir dès que la couleur change.
 const serie=h.length&&h[0]?(i=>i<0?h.length:i)(h.findIndex(n=>col(n)!==col(h[0]))):0,suite=serie>1,cj=s.strat==='coul'&&suite?col(h[0]):c;
 const nom=x=>x==='R'?tr('Rouge'):tr('Noir'),cn=nom(c),reds=ALL.filter(n=>col(n)===cj),kn=ALL.filter(n=>colu(n)===k),zn=ALL.filter(n=>zone(n)===z),zt=['',tr('1 à 12'),tr('13 à 24'),tr('25 à 36')][z];
 let bets,say,how;
 if(s.strat==='num'){const q={};h.forEach(n=>q[n]=(q[n]||0)+1);
  const sc=n=>(q[n]||0)*.4+(l5.includes(n)?2:0)+(l3.includes(n)?3:0)+(zone(n)===z?1.5:0),N=C[s.cov];
  const p=[...ALL].sort((a,b)=>sc(b)-sc(a)||a-b).slice(0,N).sort((a,b)=>a-b);
  bets=p.map(n=>({n:[n],m:u,p:T[s.table][2]}));say=tr`${N} numéros, ${F(u)} € chacun`;how=tr('Choisis selon les derniers tirages.')}
 if(s.strat==='coul'){bets=[{n:reds,m:u,p:1}];say=suite?tr`Joue ${nom(cj).toLowerCase()}, ${F(u)} €`:tr`${nom(cj)}, ${F(u)} €`;how=suite?tr`Le ${nom(cj).toLowerCase()} est sorti ${serie} fois de suite.`:''}
 if(s.strat==='douz'){bets=[{n:zn,m:u,p:2}];say=tr`Douzaine ${zt}, ${F(u)} €`;how=tr`Cette zone est sortie ${zc} fois sur 5.`}
 if(s.strat==='col'){bets=[{n:kn,m:u,p:2}];say=tr`Colonne ${k}, ${F(u)} €`;how=tr`Cette colonne est sortie ${kc} fois sur 5.`}
 if(s.strat==='jb'){bets=[{n:seq(19,36),m:14*u,p:1},{n:seq(13,18),m:5*u,p:5},{n:[0],m:u,p:T[s.table][2]}];say=tr`James Bond, ${F(20*u)} €`;how=tr`${F(14*u)} € sur 19 à 36, ${F(5*u)} € sur 13 à 18, ${F(u)} € sur le 0.`}
 if(s.strat==='t32'){bets=[{n:reds,m:3*u,p:1},{n:kn,m:2*u,p:2}];say=tr`${cn} + colonne ${k}, ${F(5*u)} €`;how=tr`${F(3*u)} € sur ${cn.toLowerCase()}, ${F(2*u)} € sur la colonne ${k}.`}
 // Tendance nette = au moins 4 fois sur 5, sauf pour Couleurs. Une couleur sort plus souvent qu'une douzaine : à égalité, la plus rare passe devant.
 // Le robot ne propose que des mises simples : la mise totale ne monte jamais à cause d'une tendance.
 // Chaque tendance : [stratégie, texte, texte court, priorité, nom]. Le nom sert à ne pas reproposer celle que le joueur a refusée tant qu'elle dure.
 const vu=[zc>=4&&['douz',tr`La douzaine ${zt} est sortie ${zc} fois sur 5.`,tr`${zt} : ${zc} sur 5`,zc*2+1,'douz'+z],kc>=4&&['col',tr`La colonne ${k} est sortie ${kc} fois sur 5.`,tr`Colonne ${k} : ${kc} sur 5`,kc*2+.9,'col'+k],
  serie>2?['coul',tr`Le ${nom(col(h[0])).toLowerCase()} est sorti ${serie} fois de suite.`,tr`${nom(col(h[0]))} : ${serie} de suite`,serie*2,'coul'+col(h[0])]:cc>=4&&['coul',tr`Le ${cn.toLowerCase()} est sorti ${cc} fois sur 5.`,tr`${cn} : ${cc} sur 5`,cc*2,'coul'+c]].filter(Boolean);
 const tip=vu.filter(x=>x[0]!==s.strat&&permis('strat',x[0])&&!s.non.includes(x[4])).sort((a,b)=>b[3]-a[3])[0];
 // Hors Numéros, on mise sur des cases du tapis : quelques jetons, jamais un par numéro.
 const cq=nom(cj),jet={coul:[tr('Un seul jeton'),tr`sur la case ${cq}`,tr`le ${cq.toLowerCase()} sort`],douz:[tr('Un seul jeton'),tr`sur la case ${['','1st 12','2nd 12','3rd 12'][z]}`,tr('cette douzaine sort')],col:[tr('Un seul jeton'),tr`sur la case 2 to 1, au bout de la ligne ${k}, ${k+3}, ${k+6}…`,tr('cette colonne sort')],jb:[tr('20 jetons'),tr('sur trois cases du tapis'),tr('un de ces numéros sort')],t32:[tr('5 jetons'),tr`: 3 sur la case ${cn}, 2 au bout de la ligne ${k}, ${k+3}, ${k+6}…`,tr('un de ces numéros sort')]}[s.strat];
 // Couleurs, pour qui préfère des numéros : les derniers sortis dans cette couleur, 7 au plus. C'est un constat, ils n'ont pas plus de chances.
 const alt=s.strat==='coul'?[...new Set(h.filter(n=>col(n)===cj))].slice(0,7):[],au=alt.length*u;
 const net=n=>bets.reduce((a,b)=>a+(b.n.includes(n)?b.m*b.p:-b.m),0),cover=[...new Set(bets.flatMap(b=>b.n))].sort((a,b)=>a-b),w=cover.map(net);
 return{vu,jet,alt,au,u,cq,serie,h,l5,zt,zc,cn,cc,go:{num:two,coul:suite,douz:zc>=4,col:kc>=4,jb:jc===5,t32:cc>=4}[s.strat],tip,say,how,cover,net,stake:bets.reduce((a,b)=>a+b.m,0),lo:Math.min(...w),hi:Math.max(...w)}}
const opts={table:()=>Object.entries(T).map(([k,v])=>[k,tr(v[0]),tr(v[1])]),strat:()=>Object.entries(S).map(([k,v])=>[k,...v.map(x=>tr(x))]),prog:()=>Object.entries(P).map(([k,v])=>[k,tr(v[0]),v[1]()+'<br><em>'+tr(v[2])+'</em>']),
 cov:()=>Object.entries(C).map(([k,n])=>{const g=(T[s.table][2]+1-n)*s.base;return[k,tr`${k} % (${n} numéros)`,tr`Sort environ ${k/10} fois sur 10. À ${F(s.base)} € : ${eur(g)} si ça sort, ${eur(-n*s.base)} sinon`]})};
const arrow='<svg width="16" height="10" viewBox="0 0 16 10" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M2 2l6 6 6-6"/></svg>';
const vide=n=>'<div class="n vd"></div>'.repeat(Math.max(0,n));
function draw(){
 const d=calc(),fix=s.strat!=='num',left=s.max+s.ses;
 document.querySelectorAll('.f').forEach(f=>{const k=f.dataset.k,o=opts[k](),lock=k==='cov'&&fix,cur=o.find(x=>x[0]===String(s[k]));
  f.querySelector('.dd')?.remove();f.querySelector('.menu')?.remove();f.querySelector('.fx')?.remove();
  if(lock)return f.insertAdjacentHTML('beforeend',`<div class="fx">${d.jet[0]}</div>`);
  const ligne=x=>permis(k,x[0])?`<button data-v="${x[0]}" class="${x===cur?'on':''}" ${x===cur?'aria-current="true"':''}>${x[1]}<small>${x[2]}</small></button>`:`<button disabled>${x[1]}<small>${tr`Avec la formule ${NOMS[OUVRE[k][x[0]]]}`}</small></button>`;
  f.insertAdjacentHTML('beforeend',`<button class="dd" id="dd-${k}" aria-haspopup="true" aria-expanded="${open===k}" aria-labelledby="l-${k} dd-${k}"><span>${cur[1]}</span>${arrow}</button>`+(open===k?`<div class="menu">${o.map(ligne).join('')}</div>`:''))});
 $('tabhint').textContent=s.reconnue?tr('Reconnue par le robot'):tr('Où je joue');
 $('covhint').textContent=fix?tr('Décidée par la stratégie'):tr('Combien de numéros je joue');
 $('hist').innerHTML=d.h.slice(0,18).map(ball).join('')+vide(18-d.h.length);$('five').innerHTML=d.l5.map(ball).join('')+vide(5-d.l5.length);
 for(const[i,v,l]of[['l',s.max,L],['b',s.base,M]]){const c=$(i+'v');if(c!==document.activeElement)c.value=som(v);c.parentNode.classList.toggle('gros',v>=1e4);$(i+'m').disabled=v<=l[0];$(i+'p').disabled=v>=l.at(-1)}
 $('lh').textContent=s.max>1000?tr('Je peux tout perdre'):tr('Pour toute ma partie');$('bh').textContent={num:tr('Sur chaque numéro'),jb:tr('20 jetons en tout'),t32:tr('5 jetons en tout')}[s.strat]||tr('Un seul jeton');
 const sc=s.strat==='coul';
 // Couleurs : la plus longue série de l'historique affiché. C'est un constat, pas une prévision.
 let lg=0,lc='';d.h.slice(0,18).reduce((a,n)=>{const c=col(n),k=c!=='Z'&&c===a[0]?a[1]+1:c==='Z'?0:1;if(k>lg){lg=k;lc=c}return[c,k]},['',0]);
 $('tzl').textContent=sc?tr('Plus longue série récente'):tr('Zone dominante');$('tz').textContent=sc?tr`${lc==='R'?tr('Rouge'):tr('Noir')} (${lg} de suite)`:tr`${d.zt} (${d.zc} sur 5)`;$('tcl').textContent=sc?tr('Série en cours'):tr('Couleur dominante');$('tc').textContent=sc?d.h[0]?tr`${RED.has(d.h[0])?tr('Rouge'):tr('Noir')} (${d.serie} de suite)`:tr('Zéro'):tr`${d.cn} (${d.cc} sur 5)`;
 const safe=s.prog==='flat'&&(fix||s.cov<=60);
 $('mode').style.visibility=s.real?'hidden':'';$('mode').innerHTML=safe?s.own||!fix&&s.cov!==20?tr('Ta stratégie, réglage prudent'):tr('Réglage choisi par le robot'):`<button class="lk" id="reset">${tr('Revenir au réglage prudent')}</button>`;
 $('say').textContent=d.say;$('how').textContent=d.how;
 if(d.jet){$('nums').style.gridTemplateColumns='1fr';$('nums').innerHTML=`<p class="jt"><strong>${d.jet[0]}</strong> ${d.jet[1]}</p>`}else{$('nums').style.gridTemplateColumns=`repeat(${d.cover.length>22?16:d.cover.length===12?12:Math.min(11,d.cover.length)},minmax(0,${d.cover.length<8?64:44}px))`;$('nums').innerHTML=d.cover.map(ball).join('');}
 $('alt').innerHTML=d.alt.length>1&&d.au<=left?`<p><strong>${tr('Tu préfères des numéros ?')}</strong> ${tr`À la place de la case, les ${d.alt.length} derniers ${d.cq.toLowerCase()}s :`}</p><div>${d.alt.map(ball).join('')}</div><p>${tr`${F(d.u)} € chacun, ${F(d.au)} € en tout. ${d.alt.length} chances sur 37 : ${eur((T[s.table][2]+1)*d.u-d.au)} si l'un sort, ${eur(-d.au)} sinon.`}</p>`:'';
 $('res').innerHTML=`<div>${tr('Mise totale')} <strong>${som(d.stake)}</strong></div><div>${tr`Si ${d.jet?d.jet[2]:tr('un numéro sort')}`} <strong>${d.lo===d.hi?eur(d.lo):tr`${eur(d.lo)} à ${eur(d.hi)}`}</strong></div><div>${tr('Sinon')} <strong>${eur(-d.stake)}</strong></div>`;
 const over=d.stake>left,g=over?'stop':d.go?'go':'wait';
 $('sig').className=g;$('sigt').textContent={go:tr('Joue'),wait:tr('Attends'),stop:tr('Stop')}[g];$('sigw').textContent={go:tr('La tendance est nette.'),wait:tr`Pas de tendance nette ${{num:tr('sur les numéros'),coul:tr('sur les couleurs'),douz:tr('sur les douzaines'),col:tr('sur les colonnes'),jb:tr('pour James Bond'),t32:tr('pour le 3/2')}[s.strat]}.`,stop:left<=0?tr('Ton budget de jeu est épuisé.'):tr('Cette mise dépasse ce qu\'il te reste.')}[g];
 $('bet').textContent=s.on?tr('Annuler'):tr('J\'ai misé');
 // Attends ou Stop : pas de mise affichée, pour ne pas contredire le signal.
 const f=g==='wait'&&s.force,no=g!=='go'&&!f;$('force').hidden=g!=='wait';$('force').textContent=f?tr('Annuler'):tr('Jouer quand même');if(f)$('how').textContent=tr('Le robot conseille d\'attendre. C\'est toi qui décides.');$('nums').hidden=$('res').hidden=$('alt').hidden=no;
 if(no){$('say').textContent=g==='wait'?tr('Ne mise pas ce tour'):tr('Ne mise plus');$('how').textContent=g==='wait'?tr('Le robot te dira quand la tendance sera nette.'):left<=0?tr('Ta partie est finie pour aujourd\'hui.'):tr('Baisse ta mise par jeton ou arrête-toi là.')}
 // Le robot propose dans tous les modes, à chaque nouvelle tendance, même juste après un choix. Seule limite : pas deux fois celle que le joueur vient de refuser.
 const tip=g!=='stop'&&!f&&!s.real&&d.tip;$('tip').hidden=!tip;$('tip').className=g==='wait'?'':'c';
 if(tip){$('how').textContent='';$('tipw').textContent=tip[g==='wait'?1:2];$('yes').textContent=tr`Passer aux ${tr(S[tip[0]][0]).toLowerCase()}`;$('yes').dataset.k=tip[0];$('keep').textContent=g==='wait'?tr`Garder ${tr(S[s.strat][0])}`:tr('Garder');$('keep').dataset.k=tip[4]}
 const kept=!tip&&g==='wait'&&!f&&!s.real&&s.kept;$('how').className=kept?'k':'';if(kept)$('how').textContent=tr`Tu gardes ${tr(S[s.strat][0])}. Le robot te proposera la prochaine tendance.`;
 const ex=!!s.real,hd=document.querySelector('header');$('ban').hidden=!ex;$('sl').textContent=ex?tr('Partie d\'exemple'):tr('Ma partie');hd.inert=$('prev').inert=ex;hd.style.visibility=ex?'hidden':'';
 $('prev').style.visibility=s.last?'':'hidden';
 if(s.last){const w=s.last.v>0;$('pn').textContent=tr`le ${s.last.n} est sorti`;$('msg').className=s.on?w?'won':'lost':'';$('msg').textContent=s.on?w?tr`Gagné : ${eur(s.last.v)}`:tr`Perdu : ${eur(s.last.v)}`:tr('Pas joué ? Ne clique pas.')}
 $('warn').textContent=!no&&d.hi<=0?tr('Attention : sur cette table, tu perds même si un numéro sort.'):'';
 multis();etat(d.h.length);
 $('ses').textContent=s.ses<0?tr`${F(-s.ses)} € perdus`:tr`${F(s.ses)} € gagnés`;$('ses').className=s.ses<0?'neg':'pos';
 garde()}
// Multiplicateurs déjà tombés à cette table : un constat affiché au joueur, jamais utilisé par le conseil.
const ilya=t=>{const n=s.nb-t;return n<1?tr('au dernier tour'):tr`il y a ${n} tour${n>1?'s':''}`};
function multis(){
 const on=/^(lightning|xxxtreme)$/.test(s.table);$('mul').hidden=!on;document.querySelector('.g').classList.toggle('mx',on);if(!on)return;
 const nb={},der={},k=s.mu.length;let gros=null;
 for(const{t,m}of s.mu)for(const[n,x]of m){nb[n]=(nb[n]||0)+1;der[n]??=t;if(x&&x>(gros?.x||0))gros={n,x,t}}
 const max=Math.max(0,...Object.values(nb)),top=Object.keys(nb).filter(n=>nb[n]===max).sort((a,b)=>der[b]-der[a]);
 $('mun').textContent=k?tr`(${k} tour${k>1?'s':''} lu${k>1?'s':''}, pas une prévision)`:'';
 $('mus').textContent=max<2?tr('Pas encore'):top.length>1?tr`${top.slice(0,3).join(', ')} (${max} fois chacun)`:tr`${top[0]} (${max} fois, ${ilya(der[top[0]])})`;
 $('mug').textContent=gros?tr`${F(gros.x)}x sur le ${gros.n} (${ilya(gros.t)})`:tr('Pas encore')}
// Sans tirages sûrs, le robot ne donne aucun signal : il dit ce qui lui manque.
const VIEUX=15e4;let perime=0;setInterval(()=>{const p=s.sh==='on'&&!s.real&&Date.now()-s.vu>VIEUX?1:0;if(p!==perime){perime=p;draw()}},5000);
function etat(n){
 const m=s.real?'on':s.sh,manq=5-n,pl=manq>1?'s':'',lit=m==='on';
 $('sht').className=lit?s.perdu?'':'on':'man';$('sht').textContent=s.real||m==='off'||m==='stop'?'':lit?s.perdu?tr('Partage en cours'):tr('Lecture en cours'):tr('Saisie à la main');
 $('shb').textContent=m==='man'?tr('Ajouter un tirage'):tr('Arrêter');$('shb').hidden=!!s.real||m==='off'||m==='stop';$('shc').hidden=m!=='man';
 $('add').style.visibility=!s.real&&lit&&n?'':'hidden';$('cro').hidden=!(window.WC_TEST&&window.WCReleve?.actif()&&!s.real&&lit&&n);
 if(n<5)$('tz').textContent=$('tc').textContent=tr('Pas encore');
 // [couleur, signal, raison, titre, explication, bouton 1, bouton « Saisir à la main »]
 const e=m==='off'?['idle',tr('Prêt'),tr('Il ne manque que les tirages de ta table.'),tr('Partage ton écran'),tr('Le robot lira chaque tirage de ta table tout seul.'),tr('Partager mon écran'),1]
  :m==='stop'?['idle',tr('Lecture arrêtée'),tr('Le robot ne voit plus ta table.'),tr('Partage ton écran pour reprendre'),tr('Le robot lira chaque tirage de ta table tout seul.'),tr('Partager mon écran'),1]
  :lit&&s.perdu?['idle',tr('Je ne vois pas ta table'),tr('Le robot ne trouve pas les derniers numéros.'),tr('Agrandis la fenêtre de ta table'),tr('La ligne des derniers numéros doit être visible. La lecture reprend toute seule.'),tr('Choisir une autre fenêtre'),1]
  :lit&&n>=5&&Date.now()-s.vu>VIEUX?['idle',tr('Je patiente'),tr('Aucun nouveau numéro depuis plus de 2 minutes.'),tr('J\'attends le prochain tirage'),tr('Vérifie que ta table n\'est pas en pause. Le conseil revient dès le prochain numéro.'),'',0]
  :lit&&!n?['idle',tr('Un instant'),tr('Le robot cherche ta table.'),tr('Je cherche les derniers numéros'),tr('Laisse la fenêtre de ta table bien visible.'),'',0]
  :n<5?['wait',tr('Attends'),tr('Il faut 5 tirages pour voir une tendance.'),tr`Encore ${manq} tirage${pl}`,lit?tr('Le robot attend les prochains tirages.'):tr('Ajoute les derniers numéros sortis à ta table, du plus ancien au plus récent.'),lit?'':tr('Ajouter un tirage'),0]:null;
 $('dem').hidden=!e||!(e[5]||e[6]);if(!e||s.real)return;
 $('force').hidden=$('tip').hidden=$('nums').hidden=$('res').hidden=$('alt').hidden=true;$('warn').textContent='';$('how').className='k';
 $('sig').className=e[0];$('sigt').textContent=e[1];$('sigw').textContent=e[2];$('say').textContent=e[3];$('how').textContent=e[4];$('d1').textContent=e[5];$('d1').hidden=!e[5];$('d2').hidden=!e[6]}

function tirage(n){s.force=s.kept=0;s.last=s.h.length>=5?{n,v:calc().net(n)}:null;s.on=0;s.nb++;s.h=[n,...s.h].slice(0,60);const v=calc().vu.map(x=>x[4]);s.non=s.non.filter(x=>v.includes(x));s.vu=Date.now()}
// Pendant un exemple, la vraie partie continue de s'enregistrer derrière.
function vraie(f){if(!s.real){f();return draw()}const ex=s;s=ex.real;f();garde();ex.real=s;s=ex}
// « J'ai misé » porte sur le tour précédent : le robot connaît son conseil et le numéro sorti, il en déduit gagné ou perdu.
function bet(){if(s.on){Object.assign(s,s.back);s.on=0;return draw()}
 const w=s.last.v>0;s.back={ses:s.ses,step:s.step,wins:s.wins};s.ses+=s.last.v;s.on=1;
 // Réglage changé depuis ce tour : la nouvelle progression part de zéro.
 if(!s.last.vieux){if(s.prog==='dal')s.step=Math.max(0,s.step+(w?-1:1));if(s.prog==='par')s.wins=w?(s.wins+1)%3:0;if(s.prog==='fib')s.step=w?Math.max(0,s.step-2):Math.min(7,s.step+1)}
 draw()}
function redo(){s.step=s.wins=0;if(s.on)s.back={...s.back,step:0,wins:0};if(s.last)s.last.vieux=1}
function set(k,v){if(!permis(k,v))return;s[k]=k==='cov'?+v:v;
 if(k==='strat'){s.force=0;s.cov=20;s.prog='flat';s.own=1;s.kept=0}
 if(k==='table'){s.reconnue=0;s.force=s.kept=0;s.non=[];if(s.sh!=='on'){s.h=[];s.mu=[];s.last=null;s.on=0;if(s.sh==='stop')s.sh='off'}}
 if(k!=='cov')redo()}

document.addEventListener('click',e=>{const dd=e.target.closest('.dd'),o=e.target.closest('.menu button'),f=e.target.closest('.f');
 if(o){if(o.disabled)return;const k=f.dataset.k;set(k,o.dataset.v);open='';draw();$('dd-'+k).focus()}
 else if(dd){const k=f.dataset.k;open=open===k?'':k;draw();$('dd-'+k).focus()}
 else if(e.target.id==='reset'){s.cov=20;s.prog='flat';redo();draw()}
 else if(open&&!e.target.closest('.menu')){open='';draw()}});
document.addEventListener('keydown',e=>{if(!open)return;const k=open,b=[...document.querySelectorAll('.menu button:enabled')],i=b.indexOf(document.activeElement);
 if(e.key==='Escape'){open='';draw();$('dd-'+k).focus()}
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();b[(i+(e.key==='ArrowDown'?1:i<0?0:-1)+b.length)%b.length].focus()}});
$('bet').onclick=bet;$('force').onclick=()=>{s.force=!s.force;draw()};
$('yes').onclick=()=>{set('strat',$('yes').dataset.k);s.own=0;draw()};$('keep').onclick=()=>{s.kept=1;s.non=[...s.non,$('keep').dataset.k];draw()};
const regle=(k,v)=>{s[k]=v;if(k==='base')redo();draw()};
for(const[i,k,l]of[['b','base',M],['l','max',L]]){const c=$(i+'v');
 $(i+'m').onclick=()=>regle(k,l.findLast(x=>x<s[k])??l[0]);$(i+'p').onclick=()=>regle(k,l.find(x=>x>s[k])??l.at(-1));
 c.onfocus=()=>{c.value=s[k];c.select()};c.onkeydown=e=>{if(e.key==='Enter')c.blur();if(e.key==='Escape'){c.value=s[k];c.blur()}};
 // « 30.000 » vaut 30 000 ; les centimes sont ignorés ; un texte sans chiffre ne change rien.
 c.onblur=()=>{const v=parseInt(c.value.replace(/[.,](?=\d{3}(\D|$))/g,'').split(/[.,]/)[0].replace(/\D/g,''),10),n=v?Math.min(l.at(-1),Math.max(l[0],v)):s[k];if(n!==s[k])regle(k,n);else draw()}}
// Trois exemples : chacun remet des réglages simples pour que son signal s'affiche à coup sûr.
const X={go:{ses:12,h:[14,23,30,14,17]},wait:{ses:4,h:[5,20,33,10,14]},stop:{ses:-300,h:[31,0,26,8,29]}},rest=[28,36,0,12,5,33,17,26,3,9,31,20,11],XM=[[[8,100],[21,50]],[[17,200],[30,50],[4,100]],[[11,50]],[[17,100],[26,500]],[[2,50],[33,150]],[[17,50],[9,100]]].map((m,i)=>({t:-i,m}));
document.querySelector('.ex').onclick=e=>{const x=X[e.target.dataset.x];if(!x)return;open='';
 s={...NEUF,table:s.table,strat:x===X.stop||s.strat==='num'?s.strat:'num',ses:x.ses,h:[...x.h,...rest],mu:XM,sh:'on',real:s.real||s};
 s.last={n:s.h[0],v:calc(1).net(s.h[0])};draw()};
$('home').onclick=()=>{s=s.real;draw();document.querySelector('.ex button').focus()};
$('help').onclick=()=>$('dh').showModal();$('dhx').onclick=()=>$('dh').close();$('dtx').onclick=()=>$('dt').close();

// --- Saisie à la main
$('pad').innerHTML=seq(0,36).map(n=>`<button class="n ${col(n)}" data-n="${n}">${n}</button>`).join('');
$('pad').onclick=e=>{const n=e.target.dataset.n;if(!n)return;$('da').close();if(s.sh==='on')s.ajout=+n;tirage(+n);draw()};
const pad=()=>{const m=s.sh==='man';$('dat').textContent=m?tr('Ajouter un tirage'):tr('Le robot a raté un tirage ?');$('dap').textContent=m?tr('Clique sur le numéro qui est sorti : il s\'ajoute à l\'historique.'):tr('Ça peut arriver, par exemple si internet a coupé. Clique sur le numéro qui est sorti : il s\'ajoute à l\'historique.');$('da').showModal()};
// Version de test : le changement de croupier est noté avec les tirages, pour l'analyse.
$('cro').onclick=()=>{const b=$('cro');let ok=1;try{window.WCReleve?.croupier()}catch(e){console.error(e);ok=0}b.disabled=true;b.textContent=ok?tr('C\'est noté'):tr('Pas noté');setTimeout(()=>{b.disabled=false;b.textContent=tr('Nouveau croupier')},2500)};
$('add').onclick=pad;$('dax').onclick=()=>$('da').close();
$('d2').onclick=()=>{coupe();if(s.sh==='off'){s.h=[];s.last=null}s.sh='man';s.perdu=0;nouvelle();draw();pad()};

// --- Lecture de l'écran partagé
const coupe=()=>{const l=lecteur;lecteur=null;l?.arreter()};
const part=()=>{$('pm').textContent=navigator.mediaDevices?.getDisplayMedia?'':tr('Ce navigateur ne permet pas le partage. Utilise Chrome ou Edge sur un ordinateur, ou saisis les tirages à la main.');$('pgo').disabled=!navigator.mediaDevices?.getDisplayMedia;$('dp').showModal()};
function lu(e){
 window.WCReleve?.recu(e,s.table,!!s.reconnue);
 if(e.type==='debut'){const h=e.tirages.filter(n=>n!==null);s.perdu=0;s.ajout=null;s.vu=Date.now();
  if(h.slice(0,8).join()===s.h.slice(0,8).join())return;
  s.h=h;s.last=null;s.on=s.force=0;s.non=[];s.mu=[]}
 if(e.type==='tirages'){const t=e.tirages.filter(n=>n!==null).reverse();if(s.ajout!==null&&t[0]===s.ajout)t.shift();s.ajout=null;s.perdu=0;t.forEach(tirage)}
 if(e.type==='complete'&&s.ajout===null)s.h=e.tirages.filter(n=>n!==null);
 // La table se reconnaît à ses multiplicateurs : les gains affichés doivent être les siens.
 if(e.type==='table'&&s.table!==e.table){s.table=e.table;s.reconnue=1;s.force=0;s.mu=[];redo()}
 // Un tour lu avec ses numéros multipliés, envoyé juste après son tirage : m = [[numéro, valeur ou null], ...].
 if(e.type==='multis'&&e.m?.length)s.mu=[{t:s.nb,m:e.m},...s.mu].slice(0,60);
 if(e.type==='cherche')s.perdu=1;
 if(e.type==='vu')s.perdu=0;
 if(e.type==='fin'){lecteur=null;s.sh='stop';s.perdu=s.force=0}}
$('shc').onclick=part;$('pno').onclick=()=>$('dp').close();
$('pgo').onclick=async()=>{$('pgo').disabled=true;
 try{let moi;const l=await WCLecture.demarrer(e=>{if(!moi||moi===lecteur)vraie(()=>lu(e))});
  coupe();lecteur=moi=l;$('dp').close();
  s.sh='on';s.perdu=0;s.ajout=null;if(Date.now()-s.vu>6e5){s.h=[];s.mu=[];s.last=null}nouvelle();draw();$('shb').focus()}
 catch(e){console.error(e);$('pm').textContent=tr('Le partage n\'a pas démarré. Clique sur « Continuer » et choisis la fenêtre de ta table.')}
 $('pgo').disabled=false};
$('d1').onclick=()=>s.sh==='man'?pad():part();
$('shb').onclick=()=>{if(s.sh==='man')return pad();coupe();s.sh='stop';s.perdu=s.force=0;draw();$('d1').focus()};

// --- Partie gardée dans le navigateur
function garde(){if(cle)try{localStorage.setItem(cle,JSON.stringify({...(s.real||s),real:null,jour:s.jour}))}catch{}}
// Un nouveau jour ouvre une nouvelle partie : le compteur et la progression repartent de zéro.
function nouvelle(){const j=new Date().toDateString();if(s.jour===j||Date.now()-s.vu<36e5)return;s.jour=j;s.ses=s.step=s.wins=s.on=0}
function ouvrir(c){
 window.WCReleve?.accord(c);
 // Tout est ouvert jusqu'à la date de fin d'essai, quelle que soit la formule, même si le paiement a déjà démarré.
 niveau=Date.parse(c.essai_fin)>Date.now()?'elite':NIVEAUX.includes(c.niveau)?c.niveau:'elite';
 if(!cle){cle='wc_partie_'+c.id;try{const g=JSON.parse(localStorage.getItem(cle))||{};if(g.v!==2&&g.cov===60)g.cov=20;s={...NEUF,...g,v:2,non:Array.isArray(g.non)?g.non:[],real:null}}catch{s={...NEUF}}
  if(s.sh==='on')s.sh='stop';s.perdu=0;
  // Des tirages trop vieux ne disent plus rien de la table.
  if(Date.now()-s.vu>9e5){s.h=[];s.mu=[];s.last=null;s.on=0;s.sh='off'}
  nouvelle();
  const v='wc_aide_'+c.id;if(WC_CONFIRME_TEL)$('dt').showModal();else if(!localStorage.getItem(v)){localStorage.setItem(v,'1');$('dh').showModal()}}
 for(const k of['strat','cov','prog'])if(!permis(k,s[k]))s[k]=NEUF[k];
 draw()}
function fermer(){coupe();if(s.real)s=s.real;if(s.sh==='on')s.sh='stop'}
wcLangue.quand(()=>{if(cle)draw()});
return{ouvrir,fermer}})();
WCCompte.demarrer(WCJeu);
