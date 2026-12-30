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

const teinte=(r,g,b)=>r>48&&Math.max(g,b)<r*.76||r>26&&Math.max(g,b)<r*.55?'R':g>60&&Math.max(r,b)<g*.8?'V':'N';
// Fond rouge ou vert d'une case. Un brun ou un orange de la vidéo n'en est pas un.
const teinteFond=(r,g,b)=>{ const c=teinte(r,g,b); return c==='R'&&(r<70||Math.abs(g-b)>r*.2)?'N':c; };
// Case dorée des tables Lightning : un numéro sorti avec un multiplicateur.
const dore=(r,g,b)=>r>105&&g>r*.72&&b<g*.72;
const mediane=a=>a.sort((x,y)=>x-y)[a.length>>1];

// Lit une case de la ligne : {n, p} ou null.
// filtre : 0 = tout ce qui se détache du fond ; 1 = seulement le rouge ; 2 = seulement le blanc (utile quand la vidéo bouge derrière).
function lireCase(img,cx,cy,h,pas,filtre=0){
  const {width:IW,height:IH,data:D}=img;
  const x0=Math.max(0,Math.round(cx-pas/2)), x1=Math.min(IW,Math.round(cx+pas/2)), y0=Math.max(0,Math.round(cy-h*.8)), y1=Math.min(IH,Math.round(cy+h*.8));
  const w=x1-x0, hh=y1-y0; if(w<6||hh<6) return null;
  // Fond de la case : juste autour du nombre, pour marcher aussi sur un fond coloré.
  const f=[[],[],[]], fh=[[],[],[]], fb=[[],[],[]], yh=Math.max(0,Math.round(cy-h*.6-1)-y0), yb=Math.min(hh-1,Math.round(cy+h*.6+1)-y0);
  for(const y of [yh,yb]) for(let x=Math.round(w*.25);x<w*.75;x++){ const q=((y+y0)*IW+x+x0)*4; for(let k=0;k<3;k++){ f[k].push(D[q+k]); (y===yh?fh:fb)[k].push(D[q+k]); } }
  const F=f.map(mediane), sig=new Float32Array(w*hh); let max=0;
  // Les cases colorées sont en dégradé : leur fond se calcule ligne par ligne.
  const Fh=fh.map(mediane), Fb=fb.map(mediane), or=dore(...F), degrade=or||teinteFond(...F)!=='N';
  // Image de la vidéo derrière le nombre : quand elle varie, le fond se calcule aussi colonne par colonne.
  const varie=!degrade&&[0,1,2].some(k=>{ const v=[...f[k]].sort((a,b)=>a-b); return v[Math.floor(v.length*.85)]-v[Math.floor(v.length*.15)]>22; });
  let H2=null, B2=null;
  if(varie){ const ray=Math.max(1,Math.round(h*.22)), lisse=y=>{ const o=new Float32Array(w*3); for(let x=0;x<w;x++) for(let k=0;k<3;k++){ let t=0,n=0; for(let e=-ray;e<=ray;e++){ const X=x+x0+e; if(X>=0&&X<IW){ t+=D[((y+y0)*IW+X)*4+k]; n++; } } o[x*3+k]=t/n; } return o; }; H2=lisse(yh); B2=lisse(yb); }
  for(let y=0;y<hh;y++){
    if(varie){ const t=Math.min(1,Math.max(0,(y-yh)/(yb-yh))); for(let x=0;x<w;x++){ const q=((y+y0)*IW+x+x0)*4; let m=0; for(let k=0;k<3;k++) m=Math.max(m,Math.abs(D[q+k]-H2[x*3+k]*(1-t)-B2[x*3+k]*t)); sig[y*w+x]=m; } continue; }
    const t=degrade?Math.min(1,Math.max(0,(y-yh)/(yb-yh))):0, G=degrade?Fh.map((v,k)=>v*(1-t)+Fb[k]*t):F;
    for(let x=0;x<w;x++){
      const q=((y+y0)*IW+x+x0)*4, a=D[q]-G[0], b=D[q+1]-G[1], c=D[q+2]-G[2];
      sig[y*w+x]=Math.max(Math.abs(a),Math.abs(b),Math.abs(c));
    }
  }
  if(filtre){
    const v=q=>filtre===1?D[q]-Math.max(D[q+1],D[q+2]):Math.min(D[q],D[q+1],D[q+2]), bord=[];
    for(const y of [yh,yb]) for(let x=0;x<w;x++) bord.push(v(((y+y0)*IW+x+x0)*4));
    const m=mediane(bord); max=0;
    for(let y=0;y<hh;y++) for(let x=0;x<w;x++) sig[y*w+x]=Math.max(0,v(((y+y0)*IW+x+x0)*4)-m);
  }
  // Le maximum se mesure sur la bande du nombre, pas sur le bord d'une case voisine.
  const ya=Math.max(0,Math.round(cy-h*.6)-y0), yz=Math.min(hh,Math.round(cy+h*.6)-y0+1);
  for(let y=ya;y<yz;y++) for(let x=Math.round(w*.2);x<w*.8;x++) if(sig[y*w+x]>max) max=sig[y*w+x];
  if(max<(filtre===1?16:filtre?70:40)) return null;
  for(let i=0;i<sig.length;i++) sig[i]=Math.min(1,Math.max(0,(sig[i]/max-.1)/.9));
  // Colonnes du nombre : on part du centre et on s'arrête au premier vrai vide.
  const plein=x=>{ for(let y=ya;y<yz;y++) if(sig[y*w+x]>.4) return true; return false; };
  const cols=[]; for(let x=0;x<w;x++) cols.push(x>=w*.07&&x<=w*.93&&Math.abs(x+.5-w/2)<=h*.95&&plein(x)); // le bord du cadre ne compte pas
  const vide=Math.max(2,Math.round(h*.45)); let m=-1;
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
  let c=teinte(r/nb,g/nb,bl/nb), fond=false; if(c==='N'||Math.max(...F)>120&&teinteFond(...F)!=='N'){ c=teinteFond(...F); fond=c!=='N'; }
  // Moyenne de plusieurs cadrages : le bord d'un petit texte flou est incertain.
  const p=new Float32Array(38), e=h/16;
  for(const [g,k,d,l] of [[0,0,0,0],[-1,-1,1,1],[.6,.6,-.6,-.6],[0,-1,0,0],[0,0,0,1]]) classer(vignette(sig,w,hh,a+g*e,t+k*e,b+1+d*e,z+1+l*e)).forEach((v,i)=>p[i]+=v/5);
  let n=0; for(let i=1;i<38;i++) if(p[i]>p[n]) n=i;
  // Case à multiplicateur : dorée, ou colorée avec « 50x », « 600x »... écrit juste au-dessus. Son texte ne dit pas la couleur.
  const mult=or?'or':fond&&auDessus(img,cx,cy,h,pas)?'rouge':false;
  if(mult){ c=null; fond=false; }
  const centre=(a+b+1)/2+x0, ecart=Math.abs(centre-cx)/pas;
  if(n===37) return {n:null,p:0,c,fond,mult,F,ecart,centre}; // du texte, mais pas un nombre lisible
  // La couleur départage deux nombres proches ; elle sert aussi à vérifier toute la ligne.
  if(c&&couleur(n)!==c) for(let i=0;i<37;i++) if(couleur(i)===c&&p[i]>.25) n=i;
  // Sur une case pleine, la couleur est certaine : un nombre de l'autre couleur est une erreur, on prend le meilleur de la bonne.
  if(fond&&couleur(n)!==c){ let t=0,m=0; for(let i=0;i<37;i++) if(couleur(i)===c){ t+=p[i]; if(!(p[i]<=p[m])||couleur(m)!==c) m=i; } if(t>.02){ n=m; p[n]/=t; } else p[n]=0; }
  return {n,p:p[n],c,accord:!c||couleur(n)===c,fond,mult,F,ecart,centre};
}

function auDessus(img,cx,cy,h,pas){
  const {width:W,data:D}=img, x0=Math.max(0,Math.round(cx-pas*.45)), x1=Math.min(W,Math.round(cx+pas*.45)), y0=Math.max(0,Math.round(cy-h*1.6)), y1=Math.max(0,Math.round(cy-h*.85));
  let n=0,t=0; for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++){ const q=(y*W+x)*4; t++; if(Math.min(D[q],D[q+1],D[q+2])>165) n++; }
  return t>0&&n>t*.08&&n<t*.7;
}

// Le dernier tirage est souvent dans un cadre ou une case claire : un bord horizontal au-dessus et un autre en dessous.
function encadre(img,cx,cy,h){
  const {width:W,height:H0,data:D}=img, x0=Math.max(0,Math.round(cx-h*.8)), x1=Math.min(W,Math.round(cx+h*.8));
  const trait=s=>{
    for(let e=.65;e<1.35;e+=.5/h){
      const y=Math.round(cy+s*e*h), ec=Math.max(2,h*.2), yi=Math.round(cy+s*(e*h-ec)), ye=Math.min(H0-1,Math.max(0,Math.round(cy+s*(e*h+ec)))); if(y<0||y>=H0||x1<=x0) return false;
      let n=0; for(let x=x0;x<x1;x++){ const q=(y*W+x)*4, k=(yi*W+x)*4, o=(ye*W+x)*4; if(Math.min(D[q]-D[k],D[q+1]-D[k+1],D[q+2]-D[k+2])>17||Math.min(D[q]-D[o],D[q+1]-D[o+1],D[q+2]-D[o+2])>17) n++; }
      if(n>(x1-x0)*.85) return true;
    }
    return false;
  };
  return trait(-1)&&trait(1);
}

// Repère les suites de petits textes alignés et régulièrement espacés.
function lignes(img){
  const {width:w,height:h,data:D}=img, vu=new Uint8Array(w*h), pile=new Int32Array(w*h), res=[];
  // Seuil 0 : contraste avec les alentours, pour les rouges très sombres et les fonds changeants de la vidéo.
  const somme=new Float64Array((w+1)*(h+1)), V=new Uint8Array(w*h);
  for(let y=0;y<h;y++) for(let x=0,t=0;x<w;x++){ const i=y*w+x, v=Math.max(D[i*4],D[i*4+1],D[i*4+2]); V[i]=v; t+=v; somme[(y+1)*(w+1)+x+1]=somme[y*(w+1)+x+1]+t; }
  for(const seuil of [75,105,150,0]){
    vu.fill(0);
    if(seuil){ for(let i=0;i<w*h;i++) if(V[i]>seuil) vu[i]=1; }
    else for(let y=0;y<h;y++){ const a=Math.max(0,y-9)*(w+1), b=Math.min(h,y+10)*(w+1), ny=(b-a)/(w+1);
      for(let x=0;x<w;x++){ const c=Math.max(0,x-14), d=Math.min(w,x+15), m=(somme[b+d]-somme[b+c]-somme[a+d]+somme[a+c])/(ny*(d-c)); if(V[y*w+x]>m*1.12+9) vu[y*w+x]=1; } }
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

// Recale la ligne sur le vrai centre des nombres lus : un petit écart d'espacement fait vite rater les plus éloignés.
function recale(img,l){
  // Tri rapide : une ligne de texte quelconque est écartée sans être fouillée.
  let ok=0; for(let k=0;k<5;k++){ const c=lireCase(img,l.cx+k*l.pas,l.cy,l.h,l.pas); if(c&&c.n!==null&&c.p>.5) ok++; }
  if(ok<2) return null;
  for(let t=0;t<2;t++){
    const P=[]; let vides=0;
    for(const s of [1,-1]) for(let k=s>0?0:-1,v=0,x=l.cx+k*l.pas;Math.abs(k)<15&&v<3;k+=s,x+=s*l.pas){
      const c=lireCase(img,x,l.cy,l.h,l.pas);
      if(c&&c.n!==null&&c.p>.6&&c.ecart<.3){ P.push([k,c.centre]); x+=(c.centre-x)*.6; v=0; } else { v++; vides++; }
    }
    if(P.length<4) return l;
    const pentes=[]; for(let i=0;i<P.length;i++) for(let j=0;j<i;j++) pentes.push((P[i][1]-P[j][1])/(P[i][0]-P[j][0]));
    const pas=mediane(pentes); if(Math.abs(pas-l.pas)>l.pas*.12) return l;
    l={...l,pas,cx:mediane(P.map(([k,x])=>x-k*pas))};
  }
  return l;
}

function lireLigne(img,l,connue){
  if(!connue&&!(l=recale(img,l))) return null;
  let lu=[], tete=false; const lus=[]; let i=0, g=0, cases=[];
  // La case la plus récente a souvent un fond coloré : elle est à gauche de ce qui a été repéré.
  // Un nombre décalé dans sa case (dernier tirage encadré, plus large) est relu bien centré.
  const un=k=>{ const x=l.cx+k*l.pas; let c=lireCase(img,x,l.cy,l.h,l.pas); 
    // Première case : son cadre peut toucher la zone lue, et elle est parfois un peu plus à gauche.
    if(k<=(connue?0:2)&&!(c?.p>.5&&c.ecart<.07)) for(const [e,z] of [[0,.85],[.2,1],[.2,.85]]){ const o=lireCase(img,x-l.pas*e,l.cy,l.h*z,l.pas); if(o?.p>.5&&(k>=0&&g===0||connue||encadre(img,o.centre,l.cy,l.h))&&(!(c?.p>.5)||Math.abs(o.centre-x+l.pas*e)<l.pas*.07&&o.p>c.p-.1)) c=o; }
    if(c&&c.n!==null&&Math.abs(c.centre-x)>l.pas*.07&&Math.abs(c.centre-x)<l.pas*.4) { const o=lireCase(img,c.centre,l.cy,l.h,l.pas); if(o&&o.n!==null&&o.p>c.p-.1) c=o; }
    // Nombre brouillé par la vidéo : on le relit en ne gardant que le rouge, puis que le blanc.
    if(!c?.mult&&!c?.fond&&!(c?.p>.7&&c.accord)) for(const f of [1,2]){ const o=lireCase(img,x,l.cy,l.h,l.pas,f); if(o&&o.n!==null&&o.p>.75&&couleur(o.n)===(f===1?'R':'N')&&o.p>(c?.p||0)&&Math.abs(o.centre-x)<l.pas*.15){ c={...o,c:couleur(o.n),accord:true,F:c?.F||o.F}; break; } }
    return c&&{...c,ecart:Math.abs(c.centre-x)/l.pas}; };
  if(!connue) for(let k=-1;k>=-8;k--){ const c=un(k); if(c&&c.p>.5&&c.ecart<.3&&(k>g-4||c.p>.85&&c.fond&&encadre(img,c.centre,l.cy,l.h))) g=k; else if(k<=g-6) break; }
  const fonds=[]; let trous=0;
  for(i=g;i<60&&trous<3;i++){ const c=un(i), bon=c&&c.p>.45&&(c.accord||c.p>.7)&&c.ecart<.3; cases.push(bon?c.n:null); fonds.push(c?c.F:null); lus.push(c); if(bon){ lu.push(c); trous=0; } else if(i>0) trous++; }
  // Un nombre isolé après un vide, tout au bout : ce n'est plus la ligne.
  while(cases.length>1&&(cases.at(-1)===null||cases.at(-2)===null&&cases.length>6)) cases.pop();
  while(cases.length&&cases[0]===null){ cases.shift(); lus.shift(); fonds.shift(); g++; }
  // Le dernier tirage est encadré, les autres non : c'est ce qui distingue l'historique du tapis et de la roue.
  if(!connue){
    const ecart=(f,m)=>f?Math.max(...f.map((x,q)=>Math.abs(x-m[q]))):0, fin=cases.length-4;
    let d=-1, debut=0, fort=22;
    const cadre=k=>cases[k]!==null&&lus[k]&&!lus[k].mult&&encadre(img,lus[k].centre,l.cy,l.h);
    const lightning=lus.slice(0,cases.length).filter(c=>c?.mult).length;
    let c0=-1; for(let k=0;k<Math.min(fin,9);k++) if(cadre(k)&&!cadre(k+1)&&!cadre(k+2)&&!cadre(k+3)){ c0=k; }
    if(c0>=0) d=c0;
    // Table Lightning sans cadre : la ligne commence à son premier nombre, s'il n'y a rien de lisible à gauche.
    else if(lightning&&lightning<=cases.length*.5&&g>-8&&!cadre(0)) d=lus.findIndex((c,k)=>cases[k]!=null&&!(cases[k+1]==null&&cases[k+2]==null)&&c.p>.85&&c.accord&&(c.mult||c.ecart<.1));
    else {
    // Dernier nombre blanc sur fond rouge ou vert : c'est le dernier tirage, ou le bord du tapis s'il est suivi d'un vide.
    for(let k=0;k<fin;k++) if(lus[k]?.fond&&cases[k]!==null) d=k;
    if(d>=0){ const v=lus.findIndex((c,k)=>k>d&&(!c||c.ecart>=.18)); if(v>0&&v<=d+3){ debut=v+1; d=-1; } }
    // Sinon c'est un noir, sur fond gris : la case qui se détache le plus des suivantes.
    if(d<0) for(let k=debut;k<fin;k++){
      const apres=fonds.slice(k+1,cases.length).filter(Boolean); if(!fonds[k]||cases[k]===null||apres.length<4) continue;
      const e=ecart(fonds[k],[0,1,2].map(q=>mediane(apres.map(f=>f[q])))); if(e>fort){ d=k; fort=e; }
    }
    }
    if(d<0) return null;
    // Un nombre isolé à gauche, suivi de deux vides, appartient au tapis voisin, sauf le dernier tirage dans son cadre rouge ou vert : les rouges qui le suivent peuvent être trop sombres.
    tete=c0>=0&&d===c0&&lus[d].fond&&lus[d].p>.85;
    if(!tete) while(d<fin&&cases[d+1]===null&&cases[d+2]===null){ d+=3; while(d<fin&&cases[d]===null) d++; }
    cases=cases.slice(d); lu=lus.slice(d,d+cases.length).filter(c=>c&&c.p>.45); g+=d;
    if(lu.slice(1).filter(c=>c.fond).length>(lightning?1:0)) return null;
    // Un nombre entre deux cases : l'espacement trouvé est le double du vrai.
    if([.5,1.5,2.5,3.5].filter(k=>{ const c=un(g+k); return c&&c.p>.6&&c.ecart<.2; }).length>1) return null;
  }
  // Derrière un dernier tirage bien encadré, des rouges trop sombres peuvent manquer.
  if(lu.length<5||lu.length<cases.length*(tete||connue&&lu[0]===lus[0]&&lu[0].fond?.5:.7)) return null;
  const n=lu.map(c=>c.n), sur=lu.filter(c=>c.p>.6).length/lu.length, couleurs=new Set(n.map(couleur)), sus=lu.filter(c=>c.c), accord=sus.length?sus.filter(c=>c.accord).length/sus.length:0;
  if(sur<.75||accord<.7||couleurs.size<2||!connue&&decor(cases)) return null;
  return {nombres:cases, sur, ligne:{...l,cx:l.cx+g*l.pas}, note:(sur+accord)*Math.min(12,n.length),
    // Les multiplicateurs n'existent que sur les tables Lightning ; les rouges, que sur XXXtreme.
    table:lu.some((c,i)=>i&&c.mult==='rouge'&&c.p>.8)?'xxxtreme':lu.some(c=>c.mult==='or'&&c.p>.8)?'lightning':null};
}

// Renvoie {nombres (du plus récent au plus ancien), ligne} ou null.
function lire(img,connue){
  if(connue){ const r=lireLigne(img,connue,true); if(r) return r; }
  let m=null; const L=lignes(img);
  // Le tableau des 500 derniers tirages : des lignes empilées, toutes au même pas. On préfère la vraie ligne, sinon celle du haut.
  const grille=l=>L.filter(o=>Math.abs(o.pas-l.pas)<l.pas*.04&&Math.abs(o.h-l.h)<l.h*.25&&Math.abs(o.cy-l.cy)>l.h*.8&&Math.abs(o.cy-l.cy)<l.h*9).length>=3;
  for(const l of L){ const r=lireLigne(img,l); if(!r) continue; r.grille=grille(l);
    if(!m||(r.grille!==m.grille?m.grille:r.grille?r.ligne.cy<m.ligne.cy-l.h*.5:r.note>m.note)) m=r;
    if(!m.grille&&m.sur>.9&&m.nombres.length>9&&m.note>18) break; }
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

// Fusionne deux lectures proches : null si elles se contredisent. Les cases vides de l'une sont prises dans l'autre.
function accorde(a,b){
  let n=0,ok=0; for(let i=0;i<Math.min(a.length,b.length);i++) if(a[i]!==null&&b[i]!==null){ n++; if(a[i]===b[i]) ok++; }
  return a[0]===b[0]&&n>=4&&ok>=n*.8?b.map((v,i)=>v??a[i]??null):null;
}

// Une ligne de tirages suivie dans le temps.
// Le numéro le plus récent est pris dès qu'il est lu deux fois de suite, même si d'autres ont été ratés avant.
// Les tirages déjà lus restent en mémoire : le reste de la ligne sert seulement à vérifier que le nouveau numéro en est bien un.
class Piste{
  constructor(L,t){ this.H=L.slice(); this.quand=t; this.vues=1; this.sans=0; this.sur=false; this.doute=''; this.fois=0; }
  // Une correction n'est retenue que si la même lecture revient plusieurs fois.
  confirme(cle,n){ if(cle===this.doute) this.fois++; else { this.doute=cle; this.fois=1; } if(this.fois<n) return false; this.doute=''; this.fois=0; return true; }
  // undefined : cette lecture n'a rien à voir avec cette ligne.
  suivre(L,t,rythme){
    const k=decalage(L,this.H);
    if(k===0){
      this.vues++; const vieux=this.H, touche=i=>!this.sur||i<2, faux=vieux.map((n,i)=>n!==null&&touche(i)&&L[i]!=null&&L[i]!==n?i+':'+L[i]:'').filter(Boolean).join();
      const corrige=faux?this.confirme(faux,4):(this.doute='',false), trous=vieux.some((n,i)=>n===null&&L[i]!=null);
      this.H=vieux.map((n,i)=>corrige&&touche(i)?L[i]??n:n??L[i]??null);
      return trous||corrige?{type:'complete',tirages:this.H.slice()}:null;
    }
    if(k>0){
      // Plus de nouveaux tirages que le temps écoulé n'en permet : mauvaise lecture.
      this.vues++; if(k>Math.floor((t-this.quand)/rythme)+(this.sur?0:1)) return null;
      if(k>1&&!this.confirme('+'+L.slice(0,k),3)) return null;
      const n=L.slice(0,k); this.H=n.concat(this.H).slice(0,60); this.quand=t; this.sur=true; return {type:'tirages',tirages:n};
    }
    // Le début de la ligne a été mal repéré : ce sont d'anciens tirages, déjà connus. On cherche mieux.
    for(let d=1;d<Math.min(this.H.length-4,14);d++) if(accorde(this.H.slice(d),L)) return {type:'ancien'};
  }
}

// L'historique affiché ne revient jamais en arrière et n'est pas remplacé par une autre ligne de passage :
// en fin de tour, la vidéo montre la roue, un gros plan ou une animation. Les autres lignes sont suivies à part.
// On n'en change que si l'autre fait ses preuves (un tirage s'y est ajouté), ou si elle dure : le joueur a changé de table.
// rythme : durée minimale d'un tour, en ms.
class Suivi{
  constructor(rythme=15e3){ this.rythme=rythme; this.essai=null; this.a=null; this.autres=[]; }
  get H(){ return this.a&&this.a.H; }
  voir(L,t=Date.now()){
    if(!L||L[0]===null) return null;
    const m=this.essai&&accorde(this.essai,L); this.essai=L; if(!m) return null; L=m;
    const a=this.a; if(!a){ this.a=new Piste(L,t); return {type:'debut',tirages:L.slice()}; }
    const e=a.suivre(L,t,this.rythme); if(e!==undefined){ a.sans=0; return e; }
    a.sans++;
    let o=this.autres.find(p=>p.suivre(L,t,this.rythme)!==undefined);
    if(!o) this.autres.push(o=new Piste(L,t)); else this.autres=this.autres.filter(p=>p!==o).concat(o);
    if(this.autres.length>6) this.autres.shift();
    if(o.vues<25||!(a.sur?a.sans>=(o.sur?40:110)&&o.vues>=30:o.sur||o.vues>a.vues)) return null;
    a.sans=0; this.autres=this.autres.filter(p=>p!==o).concat(a); this.a=o; o.sans=0; return {type:'debut',tirages:o.H.slice()};
  }
}

// --- Multiplicateurs du tour, sur les tables Lightning : des cartes en bas à gauche, un numéro et sa valeur dessous (« 27 », « 50x »).
// Taches plus claires que le seuil, dans un cadre de l'image.
function taches(img,X0,Y0,X1,Y1,seuil,hmin,hmax){
  const {width:W,data:D}=img, w=X1-X0, h=Y1-Y0, vu=new Uint8Array(w*h), pile=new Int32Array(w*h), L=[];
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){ const q=((y+Y0)*W+x+X0)*4; if(Math.max(D[q],D[q+1],D[q+2])>seuil) vu[y*w+x]=1; }
  for(let i=0;i<w*h;i++) if(vu[i]===1){
    let n=0,x0=w,x1=0,y0=h,y1=0; pile[n++]=i; vu[i]=2;
    while(n){ const k=pile[--n],x=k%w,y=(k-x)/w;
      if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y;
      for(let dy=-1;dy<2;dy++) for(let dx=-1;dx<2;dx++){ const a=x+dx,b=y+dy; if(a>=0&&b>=0&&a<w&&b<h&&vu[b*w+a]===1){ vu[b*w+a]=2; pile[n++]=b*w+a; } } }
    const t={x0:x0+X0,x1:x1+X0+1,y0:y0+Y0,y1:y1+Y0+1}; t.h=t.y1-t.y0; t.w=t.x1-t.x0; if(t.h>=hmin&&t.h<=hmax&&t.w<=t.h*3.6) L.push(t);
  }
  return L.sort((a,b)=>a.x0-b.x0);
}
const boite=T=>{ const b={x0:Math.min(...T.map(t=>t.x0)),x1:Math.max(...T.map(t=>t.x1)),y0:Math.min(...T.map(t=>t.y0)),y1:Math.max(...T.map(t=>t.y1))}; b.h=b.y1-b.y0; b.w=b.x1-b.x0; b.cx=(b.x0+b.x1)/2; return b; };
// Chances de chaque nombre pour un morceau de texte clair sur fond sombre, en moyenne sur plusieurs cadrages.
function chances(img,b){
  const {width:W,height:H1,data:D}=img, m=Math.ceil(b.h*.15)+1, X=Math.max(0,b.x0-m), Y=Math.max(0,b.y0-m), w=Math.min(W,b.x1+m)-X, h=Math.min(H1,b.y1+m)-Y, sig=new Float32Array(w*h);
  let max=0,r=0,g=0,bl=0,nb=0;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){ if(x+X<b.x0-1||x+X>b.x1) continue; const q=((y+Y)*W+x+X)*4; max=Math.max(max,sig[y*w+x]=Math.max(D[q],D[q+1],D[q+2])); }
  for(let i=0;i<sig.length;i++){ const v=sig[i]=Math.max(0,(sig[i]/max-.2)/.8); if(v>.7){ const q=((Math.floor(i/w)+Y)*W+i%w+X)*4; r+=D[q];g+=D[q+1];bl+=D[q+2];nb++; } }
  const p=new Float32Array(38), e=b.h/16, x0=b.x0-X, y0=b.y0-Y;
  for(const [a,t,d,z] of [[0,0,0,0],[-1,-1,1,1],[.6,.6,-.6,-.6]]) classer(vignette(sig,w,h,x0+a*e,y0+t*e,x0+b.w+d*e,y0+b.h+z*e)).forEach((v,i)=>p[i]+=v/3);
  return {p,c:teinte(r/nb,g/nb,bl/nb)};
}
// « 50x » à « 2000x » : toujours un multiple de 50. Les chiffres se touchent souvent ; on les sépare d'après la largeur du texte.
function valeur(img,b){
  const {width:W,data:D}=img, col=[]; for(let x=b.x0;x<b.x1;x++){ let t=0; for(let y=b.y0;y<b.y1;y++){ const q=(y*W+x)*4; t+=Math.max(D[q],D[q+1],D[q+2]); } col.push(t/b.h); }
  const R=[];
  for(let n=2;n<5;n++) for(const un of [0,1]){
    // Le « 1 » est plus étroit que les autres chiffres.
    const l=[...Array(n)].map((_,i)=>un&&!i?.72:1).concat(.95), tot=l.reduce((a,c)=>a+c,0), u=b.w/tot; if(u<b.h*.52||u>b.h*.74) continue;
    const S=[0]; let x=0; for(const v of l.slice(0,-1)){ x+=v*u; let m=Math.round(x); for(let k=Math.floor(x-u*.22);k<=x+u*.22;k++) if(col[k]<col[m]) m=k; S.push(m); }
    const P=[]; for(let i=0;i<n;i++) P.push(chances(img,serre(img,{x0:b.x0+S[i],x1:b.x0+S[i+1],y0:b.y0,y1:b.y1})).p);
    for(let v=50;v<=2000;v+=50){ const s=String(v); if(s.length!==n||(s[0]==='1')!==!!un) continue; R.push([v,[...s].reduce((a,c,i)=>a*Math.max(.02,P[i][+c]),1)**(1/n)]); }
  }
  R.sort((a,c)=>c[1]-a[1]); return R.length&&R[0][1]>.3&&R[0][1]>(R[1]?.[1]||0)*1.25?R[0]:null;
}
// Retire les bords sombres d'un morceau.
function serre(img,b){
  const {width:W,data:D}=img, v=(x,y)=>{ const q=(y*W+x)*4; return Math.max(D[q],D[q+1],D[q+2]); }; let m=0; for(let y=b.y0;y<b.y1;y++) for(let x=b.x0;x<b.x1;x++) m=Math.max(m,v(x,y));
  const c=x=>{ for(let y=b.y0;y<b.y1;y++) if(v(x,y)>m*.55) return true; }, l=y=>{ for(let x=b.x0;x<b.x1;x++) if(v(x,y)>m*.55) return true; };
  let {x0,x1,y0,y1}=b; while(x1-x0>2&&!c(x0)) x0++; while(x1-x0>2&&!c(x1-1)) x1--; while(y1-y0>4&&!l(y0)) y0++; while(y1-y0>4&&!l(y1-1)) y1--;
  return {x0,x1,y0,y1,h:y1-y0,w:x1-x0};
}
// l : la ligne des tirages, qui donne la taille et l'endroit. zoom : agrandissement de l'image ; trop petite, la valeur n'est pas sûre.
// Renvoie [[numéro, valeur ou null], …], [] s'il n'y a pas de carte, null si une carte est douteuse.
function cartes(img,l,zoom=1){
  const {width:W,height:H1}=img, p=l.pas, X1=Math.min(W,Math.round(l.cx-p*3)), Y0=Math.max(0,Math.round(l.cy-p*4)), Y1=Math.min(H1,Math.round(l.cy+p*7)); if(X1<p*4||Y1-Y0<p) return [];
  // Un même texte n'est net qu'à certains seuils (blanc, rouge, dégradé) : on les essaie tous et on garde la meilleure lecture.
  const TT=[65,90,125,160].map(s=>taches(img,0,Y0,X1,Y1,s,p*.22,p*1.3)), R=[];
  const sous=(n,T)=>T.filter(o=>o.h>n.h*.42&&o.h<n.h*.86&&o.y0>n.y1+n.h*.1&&o.y1<n.y1+n.h*1.9&&o.x0>n.cx-n.h*1.35&&o.x1<n.cx+n.h*1.35);
  for(const T of TT){
    const N=[]; for(const t of T){ if(t.h<p*.4||t.w>t.h*1.9) continue;
      const g=N.find(g=>t.x0-g.x1<t.h*.45&&t.x0-g.x1>-2&&Math.abs(t.y0-g.y0)<=t.h*.16&&Math.abs(t.y1-g.y1)<=t.h*.16&&t.x1-g.x0<t.h*2); if(g) Object.assign(g,boite([g,t])); else N.push(boite([t])); }
    for(const n of N){
      let texte=false; const voix={};
      for(const U of TT){
        let V=sous(n,U); if(!V.length) continue;
        const haut=Math.max(...V.map(o=>o.h)), ref=V.find(o=>o.h===haut); V=V.filter(o=>Math.abs(o.y1-ref.y1)<=Math.max(1,haut*.15)); const b=boite(V);
        if(b.w<b.h*1.4||b.w>b.h*3.4||Math.abs(b.cx-n.cx)>n.h*.35) continue;
        texte=true;
        // La valeur est centrée sous le numéro : décalée, il lui manque un chiffre.
        if(Math.abs(b.cx-n.cx)>n.h*.17) continue;
        const r=valeur(img,b); if(r) voix[r[0]]=(voix[r[0]]||0)+r[1];
      }
      if(!texte) continue;
      const {p:q,c}=chances(img,n); let k=0; for(let i=1;i<38;i++) if(q[i]>q[k]) k=i;
      const o={n:k,p:q[k],ok:k<37&&q[k]>.6&&(c==='R')===(couleur(k)==='R'),voix,cx:n.cx,cy:(n.y0+n.y1)/2,h:n.h};
      const d=R.find(r=>Math.abs(r.cx-o.cx)<o.h*.6&&Math.abs(r.cy-o.cy)<o.h*.4);
      if(!d) R.push(o); else { for(const k in voix) d.voix[k]=(d.voix[k]||0)+voix[k]; if(o.ok&&!d.ok||o.ok===d.ok&&o.p>d.p) Object.assign(d,{n:o.n,p:o.p,ok:o.ok}); }
    }
  }
  // La valeur doit faire l'unanimité ou presque, sinon elle reste inconnue.
  for(const r of R){ const [a,b]=Object.entries(r.voix).sort((x,y)=>y[1]-x[1]); r.v=a&&a[1]>.8&&a[1]>(b?.[1]||0)*3?+a[0]:null; }
  // Les cartes sont alignées et de même taille : on garde le plus grand groupe.
  let G=[]; for(const a of R){ const g=R.filter(o=>Math.abs(o.cy-a.cy)<=a.h*.2&&Math.abs(o.h-a.h)<=a.h*.2); if(g.length>G.length) G=g; }
  if(!G.some(g=>g.ok&&g.v)) return [];
  G.sort((a,b)=>a.cx-b.cx);
  // Elles sont à intervalle régulier : un trou, c'est une carte pas lue.
  const pas=Math.min(...G.slice(1).map((g,i)=>g.cx-G[i].cx)), trou=G.slice(1).some((g,i)=>Math.abs(g.cx-G[i].cx-pas)>pas*.25);
  return trou||G.some(g=>!g.ok)||new Set(G.map(g=>g.n)).size<G.length?null:G.map(g=>[g.n,g.h/zoom<9.3?null:g.v]);
}

// Les cartes d'un tour, suivies jusqu'au numéro sorti. Elles arrivent une par une et leur valeur peut encore monter (XXXtreme).
class Tour{
  constructor(){ this.zero(); this.fige=null; }
  zero(){ this.vues={}; this.quand=0; this.vides=0; }
  voir(m,t=Date.now()){
    if(!m) return;
    if(!m.length){ if(++this.vides>3) this.fige=null; return; }
    // Les cartes du tour fini restent un moment à l'écran : elles ne comptent pas pour le suivant.
    if(this.fige){ if(m.every(([n])=>this.fige.has(n))) return; this.fige=null; }
    if(this.vides>3||t-this.quand>9e4) this.zero();
    this.vides=0; this.quand=t;
    const v=this.vues[m.map(x=>x[0])]??={n:m.map(x=>x[0]),fois:0,L:[]}; v.fois++; v.t=t; v.L.push(m.map(x=>x[1])); if(v.L.length>7) v.L.shift();
  }
  // À la sortie du numéro : [[numéro, valeur ou null], …], ou null si le tour n'a pas été bien lu.
  fin(t=Date.now()){
    const v=Object.values(this.vues).filter(v=>v.fois>1&&t-v.t<9e4).sort((a,b)=>b.n.length-a.n.length||b.t-a.t)[0]; this.zero(); if(!v) return null;
    this.fige=new Set(v.n);
    return v.n.map((n,i)=>{ const c={}; let k=0; for(const l of v.L) if(l[i]){ c[l[i]]=(c[l[i]]||0)+1; k++; } const [a]=Object.entries(c).sort((x,y)=>y[1]-x[1]); return [n,a&&a[1]>1&&a[1]>k*.6?+a[0]:null]; });
  }
}
// Plus de 5 numéros, ou une valeur que Lightning n'a pas : c'est XXXtreme.
const estXxx=m=>m.length>5||m.some(([,v])=>v&&![50,100,200,300,400,500].includes(v));

// Demande l'écran au joueur puis prévient à chaque tirage.
// sur({type:'debut'|'tirages'|'complete'|'table'|'multis'|'cherche'|'vu'|'fin', tirages}), avec null pour un tirage pas encore lu ; rejette si le joueur refuse.
// 'tirages' donne aussi suite : la ligne après ces tirages. 'multis' suit le 'tirages' de son tour : {n: numéro sorti, m: [[numéro, valeur ou null], …]}.
async function demarrer(sur,rythme){
  const flux=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:5,max:10}},audio:false});
  const piste=flux.getVideoTracks()[0], v=document.createElement('video'), c=document.createElement('canvas'), x=c.getContext('2d',{willReadFrequently:true});
  v.srcObject=flux; v.muted=true; await v.play().catch(()=>{});
  // Une minuterie de page ralentit quand l'onglet est caché ; pas celle d'un worker.
  const url=URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),400)'],{type:'text/javascript'})), w=new Worker(url); URL.revokeObjectURL(url);
  const prise=window.ImageCapture?new ImageCapture(piste):null;
  let suivi=new Suivi(rythme), tours=0, ligne=null, occupe=false, sans=0, fini=false, prevenu=false, vus={}, connue='', W1=0, H1=0, tour=new Tour(), top=0, vueCartes=0, tours2=0, zoom=1;
  const arreter=()=>{ if(fini) return; fini=true; w.terminate(); piste.stop(); v.srcObject=null; };
  piste.addEventListener('ended',()=>{ if(!fini){ arreter(); sur({type:'fin'}); } });
  // Une fois la ligne trouvée, on ne lit plus que la bande autour d'elle : c'est immédiat.
  const bande=()=>{
    const y0=Math.max(0,Math.floor(ligne.cy-ligne.h*4)), d=x.getImageData(0,y0,W1,Math.min(H1-y0,Math.ceil(ligne.h*8))), ici={...ligne,cy:ligne.cy-y0};
    let r=lireLigne(d,ici,true);
    // Souvent, on revérifie où la ligne commence : c'est là qu'arrive le nouveau tirage.
    if(!r||r.nombres[0]===null||++tours%4===0){ const t=lire(d); if(t&&(!r||r.nombres[0]===null||t.ligne.cx<ligne.cx-ligne.pas*.5)) r=t; }
    if(r) r.ligne={...r.ligne,cy:r.ligne.cy+y0};
    return r;
  };
  // Les cartes sont cherchées à part, moins souvent, et jamais au moment où un nouveau numéro s'affiche.
  const chercheCartes=()=>{
    const t=Date.now(); if(++top%(connue||t-vueCartes<18e4?3:8)) return;
    const y0=Math.max(0,Math.floor(ligne.cy-ligne.pas*4)), h=Math.min(H1-y0,Math.ceil(ligne.pas*11)), l=Math.min(W1,Math.ceil(ligne.cx)); if(l<20||h<20) return;
    const m=cartes(x.getImageData(0,y0,l,h),{...ligne,cy:ligne.cy-y0},zoom); if(m?.length) vueCartes=t; tour.voir(m,t);
  };
  const finTour=e=>{
    const m=tour.fin(); if(!m||e.tirages.length>1) return; // plusieurs tirages d'un coup : on ne sait pas duquel sont les cartes
    const xxx=estXxx(m); tours2++;
    if(connue!=='xxxtreme'&&(xxx||!connue&&tours2>1)){ connue=xxx?'xxxtreme':'lightning'; sur({type:'table',table:connue}); }
    sur({type:'multis',n:e.tirages[0],m});
  };
  w.onmessage=async()=>{
    if(occupe||fini) return; occupe=true;
    try{
      let im=v; if(document.hidden&&prise) im=await prise.grabFrame().catch(()=>v);
      const W0=im.videoWidth||im.width, H0=im.videoHeight||im.height; if(!W0) return;
      // Une petite fenêtre est agrandie : les numéros y sont trop fins pour être repérés.
      const z=zoom=Math.max(1,Math.min(2.4,1900/W0)); W1=Math.round(W0*z); H1=Math.round(H0*z);
      if(c.width!==W1||c.height!==H1){ c.width=W1; c.height=H1; ligne=null; }
      x.imageSmoothingQuality='high'; x.drawImage(im,0,0,W1,H1); im.close?.();
      let r=ligne?bande():null;
      // Ligne perdue : on ne refouille l'image entière qu'une fois sur trois.
      if(!r&&sans%3===0) r=lire(x.getImageData(0,0,W1,H1));
      if(r) ligne=r.ligne;
      if(r&&r.nombres[0]!==null){
        sans=0; if(prevenu){ prevenu=false; sur({type:'vu'}); }
        if(r.table&&(vus[r.table]=(vus[r.table]||0)+1)>=3&&connue!=='xxxtreme'&&connue!==r.table){ connue=r.table; sur({type:'table',table:connue}); }
        const e=suivi.voir(r.nombres); if(e?.type==='ancien') ligne=null;
        else if(e){ sur(e.type==='tirages'?{...e,suite:suivi.H.slice(0,12)}:e); if(e.type==='tirages') finTour(e); if(e.type==='debut'){ tour=new Tour(); tours2=0; } }
        else chercheCartes();
      } else { if(++sans>20) ligne=null; if(sans>(suivi.H?30:20)&&!prevenu){ prevenu=true; sur({type:'cherche'}); } }
    } finally { occupe=false; }
  };
  return {arreter, image:()=>c};
}
return {demarrer,lire,cartes,Tour,decalage,Suivi,couleur};
})();
