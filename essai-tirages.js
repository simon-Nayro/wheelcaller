// Version d'essai : les tirages relevés restent dans ce navigateur, comptés comme le fait la vraie base (tirages_lus et admin_tirages).
if(window.WC_ESSAI)(()=>{
const CLE='wc_essai_tirages',E=window.WC_ESSAI,lit=()=>{try{return JSON.parse(localStorage.getItem(CLE))||[]}catch{return[]}},col=n=>n===0?'V':[1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36].includes(n)?'R':'N';
E.RPC.tirages_lus=({p_partie,p_service,p_table,p_table_sure,p_tirages})=>{
 if(!E.moi()?.stats)return-1;const L=lit();let ok=0;
 if(p_table_sure)for(const x of L)if(x.p===p_partie&&!x.sure){x.table=p_table;x.sure=true}
 for(const t of p_tirages){
  if(t.n!==null&&!t.suite)continue;const vu=t.suite&&L.find(x=>x.suite&&x.suite.join()===t.suite.join());
  if(vu){vu.m??=t.m;if(p_table_sure&&!vu.sure){vu.table=p_table;vu.sure=true}ok++;continue}
  let serie=null;if(t.suite){serie=1;while(serie<8&&col(t.suite[serie])===col(t.n))serie++;if(serie===8){const a=L.findLast(x=>x.table===p_table&&x.suite&&x.suite.slice(0,7).join()===t.suite.slice(1).join());serie=Math.max(8,(a?.serie||0)+1)}}
  L.push({le:new Date(Date.now()-t.il_y_a*1e3).toISOString(),table:p_table,sure:p_table_sure,n:t.n,suite:t.suite,serie,m:t.m,s:p_service,p:p_partie});ok++}
 localStorage.setItem(CLE,JSON.stringify(L.slice(-5000)));return ok};
// Pour voir la page admin remplie : tirages inventés, jamais gardés. Une table normale, une avec un défaut ajouté exprès, une avec trop peu de tirages.
let invente=null;
E.inventeTirages=()=>{let g=7;const al=()=>{g=(g*16807)%2147483647;return g/2147483647},rd=()=>Math.floor(al()*37);invente=[];E.tiragesInventes=true;
 for(const[table,n,defaut]of[['lightning',5200,0],['immersive',4600,.12],['xxxtreme',900,0]]){let S=Array.from({length:8},rd),serie=1,t=Date.now()-n*110e3,s=0;
  for(let i=0;i<n;i++){let x=rd();if(al()<defaut)while(col(x)!==col(S[0]))x=rd();serie=col(x)===col(S[0])?serie+1:1;S=[x,...S.slice(0,7)];t+=110e3;if(i%30===0)s++;
   let m=null;if(table!=='immersive'){const K=new Set();while(K.size<1+al()*4)K.add(rd());m=[...K].map(k=>[k,[50,100,200,300,400,500][Math.floor(al()*6)]])}
   invente.push({le:new Date(t).toISOString(),table,n:x,suite:S,serie,m,s:table+s})}}};
E.RPC.admin_tirages=()=>{
 if(!E.moi()?.is_admin)throw 0;
 const groupe=(L,f)=>{const o=new Map();for(const x of L){const k=JSON.stringify(f(x));o.has(k)?o.get(k).push(x):o.set(k,[x])}return[...o].map(([k,l])=>[JSON.parse(k),l])},nb=(L,f)=>L.filter(f).length;
 const compte=L=>({n:L.length,rouge:nb(L,x=>col(x.n)==='R'),noir:nb(L,x=>col(x.n)==='N'),zero:nb(L,x=>x.n===0),rn:nb(L,x=>x.suite[1]!==0),r:nb(L,x=>x.suite[1]!==0&&col(x.n)===col(x.suite[1]))});
 const h=x=>new Date(x.le).getHours(),j=x=>new Date(x.le).getDay()||7;
 return groupe(invente||lit(),x=>x.table).map(([table,T])=>{const L=T.filter(x=>x.n!==null),M=L.filter(x=>x.m),K=M.flatMap(x=>x.m.map(([k,v])=>({k,v,n:x.n,le:x.le}))),val=K.filter(x=>x.v),num=(A,f)=>Array.from({length:37},(_,i)=>nb(A,x=>f(x)===i)),pl=L.filter(x=>x.n).sort((a,b)=>b.serie-a.serie)[0],g=val.sort((a,b)=>b.v-a.v)[0];
  return{table,tirages:L.length,rates:T.length-L.length,depuis:T[0].le,jusqua:T.at(-1).le,numeros:num(L,x=>x.n),
   creneaux:groupe(L,x=>[j(x),h(x)]).map(([[jour,heure],l])=>({jour,heure,...compte(l),s10:nb(l,x=>x.n&&x.serie===10),s15:nb(l,x=>x.n&&x.serie===15),z3:nb(l,x=>x.n===0&&x.serie===3)})),
   jours:groupe(L,x=>[x.le.slice(0,10),Math.floor(h(x)/4)*4]).filter(([,l])=>l.length>19).map(([[date,de],l])=>({date,de,...compte(l)})),
   services:groupe(L,x=>x.s).filter(([,l])=>l.length>19).map(([,l])=>({debut:l[0].le,fin:l.at(-1).le,...compte(l)})).reverse(),
   plus_longue:pl?{couleur:col(pl.n),fois:pl.serie,le:pl.le}:null,
   multis:M.length?{tours:M.length,numeros:num(K,x=>x.k),valeurs:val.reduce((o,x)=>(o[x.v]=(o[x.v]||0)+1,o),{}),gagnants:nb(K,x=>x.k===x.n),gros:g?{n:g.k,v:g.v,le:g.le}:null}:null}}).sort((a,b)=>b.tirages-a.tirages)};
})();
