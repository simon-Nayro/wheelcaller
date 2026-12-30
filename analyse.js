// Dit si les tirages relevés ressemblent au hasard, à partir des comptes de la fonction admin_tirages.
// Trois réponses : 'assez' (rien d'anormal), 'ecart' (à expliquer, puis à vérifier sur de nouveaux tirages), 'peu' (pas assez de tirages).
// Plus on pose de questions, plus le hasard donne de fausses alertes : le seuil est partagé entre toutes les questions.
const WCAnalyse=(()=>{
const NOMS={speed:'Speed Roulette',lightning:'Lightning Roulette',xxxtreme:'XXXtreme Lightning',immersive:'Immersive Roulette',gold:'Gold Saloon',prive:'Salon Privé'};
const JOURS=['','lundi','mardi','mercredi','jeudi','vendredi','samedi','dimanche'],P=18/37,MIN_NUM=4000,MIN=500,ALERTE=.01;
// Queue d'une loi normale, puis d'un khi-deux (Wilson-Hilferty) : largement assez précis ici.
const queue=z=>{const t=1/(1+.3275911*Math.abs(z)/Math.SQRT2),e=t*(.254829592+t*(-.284496736+t*(1.421413741+t*(-1.453152027+t*1.061405429))))*Math.exp(-z*z/2)/2;return z>0?e:1-e};
const khi=(x,k)=>queue((Math.cbrt(x/k)-1+2/(9*k))/Math.sqrt(2/(9*k)));
// Probabilité qu'un hasard pur s'écarte au moins autant de n*p, dans un sens ou dans l'autre.
const taux=(x,n,p)=>Math.min(1,2*queue(Math.max(0,Math.abs(x-n*p)-.5)/Math.sqrt(n*p*(1-p))));
// Pour des événements rares (3 zéros de suite) : au moins x fois quand on en attend m.
const rare=(x,m)=>{let t=Math.exp(-m),s=0;for(let i=0;i<x;i++){s+=t;t*=m/(i+1)}return Math.max(0,1-s)};
const SERIE10=2*P**10*(1-P),SERIE15=2*P**15*(1-P),ZEROS3=(1/37)**3*36/37;
const f=n=>n.toLocaleString('fr-FR'),pc=x=>(100*x).toLocaleString('fr-FR',{maximumFractionDigits:1})+' %';
const somme=L=>L.reduce((a,b)=>{for(const k of['n','rouge','noir','zero','rn','r','s10','s15','z3'])a[k]=(a[k]||0)+(b[k]||0);return a},{n:0,rn:0,r:0,zero:0,rouge:0,noir:0});
const par=(L,k)=>{const o={};for(const c of L)(o[c[k]]??=[]).push(c);return Object.entries(o).map(([v,l])=>[+v,somme(l)])};
function table(t){
 const tout=somme(t.creneaux||[]),Q=[],q=(sujet,ou,n,p,dit,quand,sens)=>Q.push({sujet,ou,n,p,dit,quand,sens});
 if(t.tirages>=MIN_NUM){const m=t.tirages/37,x=t.numeros.reduce((a,c)=>a+(c-m)**2/m,0);
  q('numeros','',t.tirages,khi(x,36),'Certains numéros sortent trop ou pas assez.');
  t.numeros.forEach((c,i)=>q('numero','',t.tirages,taux(c,t.tirages,1/37),`Le ${i} est sorti ${f(c)} fois pour ${f(Math.round(m))} attendues.`))}
 const tr=(g,ou,quand)=>{if(g.n<MIN)return;
  q('series',ou,g.rn,taux(g.r,g.rn,P),`Après un rouge ou un noir, la même couleur revient ${pc(g.r/g.rn)} du temps, pour ${pc(P)} attendus.`,quand,[s=>s.r-s.rn*P,g.r-g.rn*P]);
  q('zeros',ou,g.n,taux(g.zero,g.n,1/37),`Le zéro est sorti ${f(g.zero)} fois pour ${f(Math.round(g.n/37))} attendues.`,quand,[s=>s.zero-s.n/37,g.zero-g.n/37]);
  const c=g.rouge+g.noir;if(c)q('couleurs',ou,c,taux(g.rouge,c,.5),`Rouge ${f(g.rouge)} fois, noir ${f(g.noir)} fois.`,quand,[s=>s.rouge-s.noir,g.rouge-g.noir]);
  if(g.s10!=null)q('longues',ou,g.n,rare(g.s10,g.n*SERIE10),`${f(g.s10)} séries d'au moins 10 fois la même couleur, pour ${f(+(g.n*SERIE10).toFixed(1))} attendues.`);
  if(g.z3!=null)q('zeros3',ou,g.n,rare(g.z3,g.n*ZEROS3),`3 zéros de suite : ${f(g.z3)} fois, pour ${f(+(g.n*ZEROS3).toFixed(2))} attendue.`)};
 tr(tout,'');
 // Tranches de 4 heures, jours de la semaine, puis les deux ensemble (« le lundi de 20 h à minuit »).
 const D=(t.creneaux||[]).map(c=>({...c,de:Math.floor(c.heure/4)*4})),h4=h=>`de ${h} h à ${h===20?'minuit':h+4+' h'}`;
 for(const[h,g]of par(D,'de'))tr(g,h4(h),{de:h});
 for(const[j,g]of par(D,'jour'))tr(g,'le '+JOURS[j],{jour:j});
 for(const j of[1,2,3,4,5,6,7])for(const[h,g]of par(D.filter(c=>c.jour===j),'de'))tr(g,`le ${JOURS[j]} ${h4(h)}`,{jour:j,de:h});
 // Un croupier qui changerait quelque chose se verrait par des groupes plus différents entre eux que le hasard ne le permet.
 const S=(t.services||[]).filter(s=>s.rn>=20);
 if(S.length>9){const n=S.reduce((a,s)=>a+s.rn,0),p=S.reduce((a,s)=>a+s.r,0)/n,x=S.reduce((a,s)=>a+(s.r-s.rn*p)**2/(s.rn*p*(1-p)),0);
  q('croupiers','',n,khi(x,S.length-1),`Les séries de couleurs changent d'un croupier à l'autre plus que prévu (${S.length} passages comparés).`)}
 if(t.multis?.tours>=1000){const L=t.multis.numeros,n=L.reduce((a,b)=>a+b,0),m=n/37,k=n/t.multis.tours;
  // Un numéro n'est frappé qu'une fois par tour : la dispersion est un peu plus faible que celle d'un tirage libre.
  q('multis','',t.multis.tours,khi(L.reduce((a,c)=>a+(c-m)**2/m,0)*36/(37-k),36),'Certains numéros reçoivent trop ou pas assez de multiplicateurs.');
  q('multis_gagnants','',t.multis.tours,taux(t.multis.gagnants,t.multis.tours,k/37),`Un numéro multiplié est sorti ${f(t.multis.gagnants)} fois, pour ${f(Math.round(t.multis.tours*k/37))} attendues.`)}
 // Combien de jours l'écart s'est répété, dans le même sens, à ces heures-là.
 const repete=x=>{if(!x.sens)return null;const o={};for(const s of t.jours||[]){const j=new Date(s.date+'T12:00Z').getUTCDay()||7;if((x.quand?.de??s.de)!==s.de||(x.quand?.jour??j)!==j)continue;o[s.date]=(o[s.date]||0)+x.sens[0](s)}
  const L=Object.values(o);return{jours:L.length,meme_sens:L.filter(v=>v*x.sens[1]>0).length}};
 const seuil=ALERTE/Math.max(1,Q.length),ecarts=Q.filter(x=>x.p<seuil).sort((a,b)=>a.p-b.p);
 const verdict=ecarts.length?'ecart':t.tirages<MIN_NUM?'peu':'assez';
 return{table:t.table,nom:NOMS[t.table]||t.table,tirages:t.tirages,verdict,questions:Q.length,ecarts:ecarts.map(x=>({sujet:x.sujet,ou:x.ou,dit:x.dit,p:x.p,repete:repete(x)})),
  titre:{assez:'Conforme au hasard',ecart:'Écart à expliquer',peu:'Pas assez de tirages'}[verdict],
  texte:verdict==='peu'?`${f(t.tirages)} tirages lus. Il en faut au moins ${f(MIN_NUM)} pour juger.`:verdict==='assez'?`Rien d'anormal sur ${f(t.tirages)} tirages.`:'À vérifier sur de nouveaux tirages avant d\'en conclure quelque chose.',
  series:{dix:tout.s10||0,dix_attendu:tout.n*SERIE10,quinze:tout.s15||0,quinze_attendu:tout.n*SERIE15,zeros3:tout.z3||0,zeros3_attendu:tout.n*ZEROS3,plus_longue:t.plus_longue}}}
return{table,taux,khi,rare,SERIE10,SERIE15,ZEROS3,MIN_NUM}})();
if(typeof module!=='undefined')module.exports=WCAnalyse;
