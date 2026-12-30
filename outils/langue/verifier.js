// Vérifie que chaque texte affiché a son anglais dans langue.js.
// Usage : npm i --no-save acorn acorn-walk && node outils/langue/verifier.js (échoue s'il manque un texte)
const acorn=require('acorn'),walk=require('acorn-walk'),fs=require('fs'),path=require('path');
const R=path.join(__dirname,'../..')+'/',lit=f=>fs.readFileSync(R+f,'utf8'),cle=s=>s.replace(/\s+/g,' ').trim();
const L=lit('langue.js'),EN=new Function(L.slice(0,L.indexOf('const WC_EN_FICHIERS'))+'return WC_EN')();
// Noms propres et termes identiques dans les deux langues.
const MEMES=new Set(['WheelCaller','Evolution Strategy Tool','Starter','Pro','Elite','Speed Roulette','Lightning Roulette','XXXtreme Lightning','Immersive Roulette','Gold Saloon','Salon Privé','James Bond','3/2','1st 12','2nd 12','3rd 12','OK']);
const TECH=/^[.#[]|^(DOMContentLoaded|PASSWORD_RECOVERY|Escape|Enter|ArrowUp|ArrowDown| checked|overlay show)$/;
let n=0;const manque=(f,s)=>{n++;console.log(f+' : '+s)},connu=k=>EN[cle(k)]!==undefined||MEMES.has(cle(k.replace(/<[^>]*>|\{\d+\}/g,' ')));
// Du français : un accent, une majuscule au début ou plusieurs mots, une fois les balises et les valeurs retirées.
const texte=k=>{const s=k.replace(/<[^>]*>/g,' ').replace(/\{\d+\}/g,' ').trim();return/[a-zà-ü]{2}/i.test(s)&&(/[À-ü]/.test(s)||/^[A-Z]/.test(s)||/[a-z] [a-z]/i.test(s))};
for(const f of['accueil.js','compte.js','jeu.js','wc-auth.js'])walk.fullAncestor(acorn.parse(lit(f),{ecmaVersion:'latest'}),(x,_,a)=>{
 const p=a[a.length-2],tag=p?.type==='TaggedTemplateExpression'||p?.type==='CallExpression'&&p.callee.name==='tr';
 const k=x.type==='Literal'&&typeof x.value==='string'?x.value:x.type==='TemplateLiteral'?x.quasis.map((q,i)=>q.value.cooked+(i<x.expressions.length?`{${i}}`:'')).join(''):null;
 if(k===null||TECH.test(k)||a.some(y=>y.type==='CallExpression'&&y.callee.object?.name==='console'))return;
 if((tag||texte(k))&&!connu(k))manque(f,k);
 if(x.type==='TemplateLiteral'&&EN[cle(k)]!==undefined&&!tag)manque(f,'tr oublié devant '+k)});
for(const f of['index.html','app.html']){const s=lit(f).replace(/<!--[\s\S]*?-->|<(script|style)[\s\S]*?<\/\1>/g,'');
 for(const t of[...s.split(/<[^>]*>/),...[...s.matchAll(/(?:alt|aria-label|name="description" content)="([^"]*)"/g)].map(m=>m[1])])if(/[a-zà-ü]{2}/i.test(t)&&!connu(t))manque(f,cle(t))}
console.log(n?n+' texte(s) sans anglais.':'Tout a son anglais.');process.exit(n?1:0);
