// Lecture des tirages sur l'écran partagé. Tout se passe dans le navigateur : aucune image n'est envoyée.
const WCLecture = (()=>{
const H=16, W=24, ROUGES=new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
const couleur=n=>n===0?'V':ROUGES.has(n)?'R':'N';
const ROUE=[0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26];

let reseau;
function charger(){
  reseau=WC_MODELE.map(([a,b,s,w,biais])=>{
    const o=Uint8Array.from(atob(w),c=>c.charCodeAt(0)), p=new Float32Array(o.length), v=new Int8Array(o.buffer);
    for(let i=0;i<p.length;i++) p[i]=v[i]*s;
    return {a,b,p,biais};
  });
}
function classer(x){
  if(!reseau) charger();
  reseau.forEach((c,k)=>{
    const y=Float32Array.from(c.biais);
    for(let i=0;i<c.a;i++){ const v=x[i]; if(v) for(let j=0,q=i*c.b;j<c.b;j++) y[j]+=v*c.p[q+j]; }
    if(k<reseau.length-1) for(let j=0;j<c.b;j++) if(y[j]<0) y[j]=0;
    x=y;
  });
  const m=Math.max(...x); let t=0;
  for(let i=0;i<x.length;i++) t+=x[i]=Math.exp(x[i]-m);
  return x.map(v=>v/t);
}

// Même mise à l'échelle que dans entrainer.py.
function vignette(sig,w,h,x0,y0,x1,y1){
  const out=new Float32Array(H*W), bh=y1-y0, bw=x1-x0, tw=Math.min(W,bw*H/bh), off=(W-tw)/2;
  const at=(x,y)=>x<0||y<0||x>=w||y>=h?0:sig[y*w+x];
  let max=0;
  for(let i=0;i<H;i++){
    const y=(i+.5)/H*bh+y0-.5, a=Math.floor(y), fy=y-a;
    for(let j=0;j<W;j++){
      if(j+.5<off||j+.5>W-off) continue;
      const x=(j+.5-off)/tw*bw+x0-.5, b=Math.floor(x), fx=x-b;
      const v=(at(b,a)*(1-fy)+at(b,a+1)*fy)*(1-fx)+(at(b+1,a)*(1-fy)+at(b+1,a+1)*fy)*fx;
      out[i*W+j]=v; if(v>max) max=v;
    }
  }
  if(max>0) for(let i=0;i<out.length;i++) out[i]/=max;
  return out;
}

const teinte=(r,g,b)=>r>70&&Math.max(g,b)<r*.76?'R':g>60&&Math.max(r,b)<g*.8?'V':'N';
const mediane=a=>a.sort((x,y)=>x-y)[a.length>>1];

// Lit une case de la ligne : {n, p} ou null.
function lireCase(img,cx,cy,h,pas){
  const {width:IW,height:IH,data:D}=img;
  const x0=Math.max(0,Math.round(cx-pas/2)), x1=Math.min(IW,Math.round(cx+pas/2)), y0=Math.max(0,Math.round(cy-h*.8)), y1=Math.min(IH,Math.round(cy+h*.8));
  const w=x1-x0, hh=y1-y0; if(w<6||hh<6) return null;
  // Fond de la case : juste autour du nombre, pour marcher aussi sur un fond coloré.
  const f=[[],[],[]], yh=Math.max(0,Math.round(cy-h*.6-1)-y0), yb=Math.min(hh-1,Math.round(cy+h*.6+1)-y0);
  for(const y of [yh,yb]) for(let x=Math.round(w*.25);x<w*.75;x++){ const q=((y+y0)*IW+x+x0)*4; f[0].push(D[q]);f[1].push(D[q+1]);f[2].push(D[q+2]); }
  const F=f.map(mediane), sig=new Float32Array(w*hh); let max=0;
  for(let y=0;y<hh;y++) for(let x=0;x<w;x++){
    const q=((y+y0)*IW+x+x0)*4, s=Math.max(Math.abs(D[q]-F[0]),Math.abs(D[q+1]-F[1]),Math.abs(D[q+2]-F[2]));
    sig[y*w+x]=s;
  }
  // Le maximum se mesure sur la bande du nombre, pas sur le bord d'une case voisine.
  const ya=Math.max(0,Math.round(cy-h*.6)-y0), yz=Math.min(hh,Math.round(cy+h*.6)-y0+1);
  for(let y=ya;y<yz;y++) for(let x=Math.round(w*.2);x<w*.8;x++) if(sig[y*w+x]>max) max=sig[y*w+x];
  if(max<55) return null;
  for(let i=0;i<sig.length;i++) sig[i]=Math.min(1,Math.max(0,(sig[i]/max-.1)/.9));
  // Colonnes du nombre : on part du centre et on s'arrête au premier vrai vide.
  const plein=x=>{ for(let y=ya;y<yz;y++) if(sig[y*w+x]>.4) return true; return false; };
  const cols=[]; for(let x=0;x<w;x++) cols.push(x>=w*.07&&x<=w*.93&&plein(x)); // le bord du cadre ne compte pas
  const vide=Math.max(2,Math.round(h*.55)); let m=-1;
  for(let d=0;d<w*.4&&m<0;d++) for(const x of [Math.floor(w/2)-d,Math.floor(w/2)+d]) if(m<0&&cols[x]) m=x;
  if(m<0) return null;
  let a=m,b=m;
  for(let x=m,v=0;x>=0&&v<vide;x--) if(cols[x]){a=x;v=0}else v++;
  for(let x=m,v=0;x<w&&v<vide;x++) if(cols[x]){b=x;v=0}else v++;
  let t=-1,z=-1;
  for(let y=ya;y<yz;y++){ let p=false; for(let x=a;x<=b;x++) if(sig[y*w+x]>.4) p=true; if(p){ if(t<0)t=y; z=y; } }
  if(z-t+1<h*.6||b-a+1>h*2.4) return null;
  let r=0,g=0,bl=0,nb=0;
  for(let y=t;y<=z;y++) for(let x=a;x<=b;x++) if(sig[y*w+x]>.72){ const q=((y+y0)*IW+x+x0)*4; r+=D[q];g+=D[q+1];bl+=D[q+2];nb++; }
  let c=teinte(r/nb,g/nb,bl/nb), fond=false; if(c==='N'||Math.max(...F)>120&&teinte(...F)!=='N'){ c=teinte(...F); fond=c!=='N'; }
  // Moyenne de plusieurs cadrages : le bord d'un petit texte flou est incertain.
  const p=new Float32Array(38), e=h/16;
  for(const [g,k,d,l] of [[0,0,0,0],[-1,-1,1,1],[.6,.6,-.6,-.6],[0,-1,0,0],[0,0,0,1]]) classer(vignette(sig,w,hh,a+g*e,t+k*e,b+1+d*e,z+1+l*e)).forEach((v,i)=>p[i]+=v/5);
  let n=0; for(let i=1;i<38;i++) if(p[i]>p[n]) n=i;
  const ecart=Math.abs((a+b+1)/2+x0-cx)/pas;
  if(n===37) return {n:null,p:0,c,fond,F,ecart}; // du texte, mais pas un nombre lisible
  // La couleur départage deux nombres proches ; elle sert aussi à vérifier toute la ligne.
  if(couleur(n)!==c) for(let i=0;i<37;i++) if(couleur(i)===c&&p[i]>.25) n=i;
  return {n,p:p[n],c,accord:couleur(n)===c,fond,F,ecart};
}

// Repère les suites de petits textes alignés et régulièrement espacés.
function lignes(img){
  const {width:w,height:h,data:D}=img, vu=new Uint8Array(w*h), pile=new Int32Array(w*h), res=[];
  for(const seuil of [75,105,150]){
    vu.fill(0);
    for(let i=0;i<w*h;i++) if(Math.max(D[i*4],D[i*4+1],D[i*4+2])>seuil) vu[i]=1;
    const L=[];
    for(let i=0;i<w*h;i++) if(vu[i]===1){
      let n=0,x0=w,x1=0,y0=h,y1=0; pile[n++]=i; vu[i]=2;
      while(n){ const k=pile[--n],x=k%w,y=(k-x)/w;
        if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y;
        for(let dy=-1;dy<2;dy++) for(let dx=-1;dx<2;dx++){ const X=x+dx,Y=y+dy; if(X>=0&&Y>=0&&X<w&&Y<h&&vu[Y*w+X]===1){ vu[Y*w+X]=2; pile[n++]=Y*w+X; } } }
      const ch=y1-y0+1,cw=x1-x0+1;
      if(ch>=5&&ch<=60&&cw<=ch*2.2) L.push({x0,x1,y0,y1});
    }
    L.sort((a,b)=>a.x0-b.x0);
    // Deux chiffres voisins forment un nombre.
    const T=[];
    for(const c of L){
      const ch=c.y1-c.y0+1, t=T.findLast(t=>c.x0-t.x1<ch*.42&&c.x0-t.x1>-2&&Math.abs(c.y0-t.y0)<=Math.max(1,ch*.2)&&Math.abs(c.y1-t.y1)<=Math.max(1,ch*.2)&&c.x1-t.x0<ch*2.2);
      if(t){ t.x1=c.x1; t.y0=Math.min(t.y0,c.y0); t.y1=Math.max(t.y1,c.y1); } else T.push({...c});
    }
    for(const t of T){ t.h=t.y1-t.y0+1; t.cx=(t.x0+t.x1+1)/2; t.cy=(t.y0+t.y1+1)/2; }
    for(let i=0;i<T.length;i++){
      const a=T[i], R=T.filter(t=>Math.abs(t.cy-a.cy)<=Math.max(1,a.h*.15)&&Math.abs(t.h-a.h)<=Math.max(2,a.h*.25)&&t.cx>=a.cx);
      for(let k=1;k<R.length&&k<4;k++){
        const pas=R[k].cx-a.cx; if(pas<a.h*1.2||pas>a.h*6) continue;
        const S=[a]; let p=pas;
        for(const t of R){ const e=(t.cx-S.at(-1).cx)/p; if(S.at(-1)!==t&&Math.abs(e-Math.round(e))<.16&&Math.round(e)>0&&Math.round(e)<4){ S.push(t); p=(t.cx-a.cx)/Math.round((t.cx-a.cx)/p); } }
        if(S.length>=5) res.push({cx:a.cx,cy:mediane(S.map(t=>t.cy)),h:S.map(t=>t.h).sort((x,y)=>x-y)[Math.floor(S.length*.7)],pas:p,nb:S.length});
      }
    }
  }
  res.sort((a,b)=>b.nb-a.nb);
  const u=[]; for(const r of res) if(!u.some(o=>Math.abs(o.cy-r.cy)<r.h*.4&&Math.abs(o.pas-r.pas)<r.pas*.06&&Math.abs((o.cx-r.cx)/r.pas-Math.round((o.cx-r.cx)/r.pas))<.2)) u.push(r);
  return u.slice(0,60);
}

// Le tapis et la roue sont aussi des lignes de nombres : leur ordre est toujours le même.
const TAPIS=[1,2,3].flatMap(d=>[3,6].map(p=>Array.from({length:60},(_,i)=>i*p+d).filter(n=>n<37)));
const FIXES=[...TAPIS,...TAPIS.map(l=>[...l].reverse()),[...ROUE,...ROUE],[...ROUE,...ROUE].reverse(),
  ...[0,1].flatMap(k=>{ const l=[...ROUE,...ROUE].filter((_,i)=>i%2===k); return [l,[...l].reverse()]; })];
function decor(L){
  // Quatre voisins de roue de suite dans une ligne : c'est la roue.
  let v=0; for(let i=1;i<L.length;i++) if(L[i]!==null&&L[i-1]!==null){ const e=Math.abs(ROUE.indexOf(L[i])-ROUE.indexOf(L[i-1])); if(e===1||e===36) v++; }
  if(v>=4&&v>=L.length*.3) return true;
  return FIXES.some(F=>{
    for(let d=-L.length+3;d<F.length-2;d++){ let ok=0; for(let i=0;i<L.length;i++) if(L[i]!==null&&F[i+d]===L[i]) ok++; if(ok>=Math.max(3,L.length*.42)) return true; }
    return false;
  });
}

function lireLigne(img,l,connue){
  let lu=[]; const lus=[]; let i=0;
  // La case la plus récente a souvent un fond coloré : elle est à gauche de ce qui a été repéré.
  const un=k=>lireCase(img,l.cx+k*l.pas,l.cy,l.h,l.pas);
  let g=0; if(!connue) for(let k=-1;k>=-8;k--){ const c=un(k); if(c&&c.p>.5) g=k; else if(g>k+1||k===-2&&g===0) break; }
  let cases=[]; const fonds=[]; let trous=0;
  for(i=g;i<60&&trous<2;i++){ const c=un(i), bon=c&&c.p>.45&&c.ecart<.3; cases.push(bon?c.n:null); fonds.push(c?c.F:null); lus.push(c); if(bon){ lu.push(c); trous=0; } else if(i>0) trous++; }
  while(cases.length&&cases.at(-1)===null) cases.pop();
  // Le dernier tirage est encadré, les autres non : c'est ce qui distingue l'historique du tapis et de la roue.
  if(!connue){
    const ecart=(f,m)=>f?Math.max(...f.map((x,q)=>Math.abs(x-m[q]))):0, fin=cases.length-4;
    let d=-1, debut=0, fort=22;
    // Dernier nombre blanc sur fond rouge ou vert : c'est le dernier tirage, ou le bord du tapis s'il est suivi d'un vide.
    for(let k=0;k<fin;k++) if(lus[k]?.fond&&cases[k]!==null) d=k;
    if(d>=0){ const v=lus.findIndex((c,k)=>k>d&&(!c||c.ecart>=.18)); if(v>0&&v<=d+3){ debut=v+1; d=-1; } }
    // Sinon c'est un noir, sur fond gris : la case qui se détache le plus des suivantes.
    if(d<0) for(let k=debut;k<fin;k++){
      const apres=fonds.slice(k+1,cases.length).filter(Boolean); if(!fonds[k]||cases[k]===null||apres.length<4) continue;
      const e=ecart(fonds[k],[0,1,2].map(q=>mediane(apres.map(f=>f[q])))); if(e>fort){ d=k; fort=e; }
    }
    if(d<0) return null;
    cases=cases.slice(d); lu=lus.slice(d,d+cases.length).filter(c=>c&&c.p>.45); g+=d;
    if(lu.slice(1).some(c=>c.fond)) return null;
    // Un nombre entre deux cases : l'espacement trouvé est le double du vrai.
    if([.5,1.5,2.5,3.5].filter(k=>{ const c=un(g+k); return c&&c.p>.6&&c.ecart<.2; }).length>1) return null;
  }
  if(lu.length<5||lu.length<cases.length*.7) return null;
  const n=lu.map(c=>c.n), sur=lu.filter(c=>c.p>.6).length/lu.length, couleurs=new Set(n.map(couleur)), accord=lu.filter(c=>c.accord).length/lu.length;
  if(sur<.75||accord<.7||couleurs.size<2||!connue&&decor(cases)) return null;
  return {nombres:cases, sur, ligne:{...l,cx:l.cx+g*l.pas}, note:(sur+accord)*Math.min(12,n.length)};
}

// Renvoie {nombres (du plus récent au plus ancien), ligne} ou null.
function lire(img,connue){
  if(connue){ const r=lireLigne(img,connue,true); if(r) return r; }
  let m=null;
  for(const l of lignes(img)){ const r=lireLigne(img,l); if(r&&(!m||r.note>m.note)) m=r; }
  return m;
}

// Combien de nouveaux tirages entre deux lectures ? -1 si les deux ne se suivent pas.
function decalage(neuf,vieux){
  const max=Math.min(neuf.length-4,8);
  for(let k=0;k<=max;k++){
    let n=0,ok=0;
    for(let i=0;i+k<neuf.length&&i<vieux.length;i++) if(neuf[i+k]!==null&&vieux[i]!==null){ n++; if(neuf[i+k]===vieux[i]) ok++; }
    if(n>=4&&ok>=n*.8) return k;
  }
  return -1;
}

// Un tirage n'est retenu que s'il est lu deux fois de suite et que le reste de la ligne suit l'historique.
class Suivi{
  constructor(){ this.H=null; this.essai=''; this.perdu=0; }
  voir(L){
    if(!L||L[0]===null) return null;
    const cle=L.slice(0,8).join(); if(cle!==this.essai){ this.essai=cle; return null; }
    if(!this.H){ this.H=L.slice(); return {type:'debut',tirages:L.slice()}; }
    const k=decalage(L,this.H);
    if(k===0){ this.perdu=0; this.H=this.H.map((n,i)=>n??L[i]??null); return null; }
    if(k>0&&L.slice(0,k).includes(null)) return null;
    if(k>0){ this.perdu=0; const t=L.slice(0,k); this.H=t.concat(this.H).slice(0,60); return {type:'tirages',tirages:t}; }
    if(++this.perdu<4) return null;
    this.perdu=0; this.H=L.slice(); return {type:'debut',tirages:L.slice()};
  }
}

// Demande l'écran au joueur puis prévient à chaque tirage.
// sur({type:'debut'|'tirages'|'cherche'|'vu'|'fin', tirages}) ; rejette si le joueur refuse.
async function demarrer(sur){
  const flux=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:5,max:10}},audio:false});
  const piste=flux.getVideoTracks()[0], v=document.createElement('video'), c=document.createElement('canvas'), x=c.getContext('2d',{willReadFrequently:true});
  v.srcObject=flux; v.muted=true; await v.play().catch(()=>{});
  // Une minuterie de page ralentit quand l'onglet est caché ; pas celle d'un worker.
  const url=URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),700)'],{type:'text/javascript'})), w=new Worker(url); URL.revokeObjectURL(url);
  const prise=window.ImageCapture?new ImageCapture(piste):null;
  let suivi=new Suivi(), tours=0, ligne=null, occupe=false, sans=0, fini=false, prevenu=false;
  const arreter=()=>{ if(fini) return; fini=true; w.terminate(); piste.stop(); v.srcObject=null; };
  piste.addEventListener('ended',()=>{ if(!fini){ arreter(); sur({type:'fin'}); } });
  w.onmessage=async()=>{
    if(occupe||fini) return; occupe=true;
    try{
      let im=v; if(document.hidden&&prise) im=await prise.grabFrame().catch(()=>v);
      const W0=im.videoWidth||im.width, H0=im.videoHeight||im.height; if(!W0) return;
      // Une petite fenêtre est agrandie : les numéros y sont trop fins pour être repérés.
      const z=Math.max(1,Math.min(2.4,1900/W0)), W1=Math.round(W0*z), H1=Math.round(H0*z);
      if(c.width!==W1||c.height!==H1){ c.width=W1; c.height=H1; ligne=null; }
      x.imageSmoothingQuality='high'; x.drawImage(im,0,0,W1,H1); im.close?.();
      // Ligne perdue : on ne refouille l'image entière qu'une fois sur trois.
      if(!ligne&&sans%3) { sans++; return; }
      const d=x.getImageData(0,0,W1,H1); let r=lire(d,ligne);
      // De temps en temps, on revérifie que la ligne commence bien au dernier tirage.
      if(r&&ligne&&++tours%25===0){ const t=lire(d); if(t&&Math.abs(t.ligne.cx-ligne.cx)>ligne.pas*.5&&t.sur>=r.sur)r=t; }
      if(r){ ligne=r.ligne; sans=0; if(prevenu){ prevenu=false; sur({type:'vu'}); } const e=suivi.voir(r.nombres); if(e) sur(e); }
      else { ligne=null; if(++sans>15&&!prevenu){ prevenu=true; sur({type:'cherche'}); } }
    } finally { occupe=false; }
  };
  return {arreter, image:()=>c};
}
return {demarrer,lire,decalage,Suivi,couleur};
})();
