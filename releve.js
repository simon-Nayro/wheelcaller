// Enregistre les tirages lus à l'écran, pour des statistiques anonymes. Seulement si le joueur a donné son accord.
// Pour l'instant, uniquement sur une adresse de test : sur le vrai site, ce fichier ne fait rien.
// Une erreur ici ne doit jamais gêner la partie : tout est gardé de côté puis renvoyé, ou abandonné en silence.
window.WCReleve=(()=>{
const TEST=/^(localhost|127\.0\.0\.1)$|-git-.*\.vercel\.app$/.test(location.hostname), id=()=>crypto.randomUUID();
let partie=id(),service=id(),file=[],oui=null,envoi=false,dernier=0,table='',minuterie=0,echecs=0;
const accord=c=>{oui=!!(c&&(c.stats_accord_le||c.stats));if(!oui)file=[]};
function nouvelle(){partie=id();service=id();dernier=0}
// e : événement de lecture.js ; t : la table de l'écran de jeu ; sure : elle a été reconnue à l'écran.
function recu(e,t,sure){
 if(!TEST||!oui)return;
 try{
  if(e.type==='debut'||e.type==='fin'){partir();nouvelle();return}
  if(e.type==='cherche')dernier=0; // la table n'est plus visible : le prochain écart ne veut rien dire
  // Table reconnue après coup : les tirages déjà lus de cette partie sont les siens.
  if(e.type==='table'){for(const f of file)if(f.partie===partie){f.t=e.table;f.sure=true}table=e.table;return}
  if(e.type==='multis'){const d=file.at(-1);if(d&&d.x.n===e.n){d.x.m=e.m;partir()}return}
  if(e.type!=='tirages')return;
  if(table&&t!==table)partir();
  table=t;const le=Date.now(),L=e.tirages,S=e.suite||[];
  for(let i=L.length-1;i>=0;i--){const s=S.slice(i,i+8);
   file.push({le,t,sure:!!sure,partie,service,x:{n:L[i],suite:s.length===8&&!s.includes(null)?s:null,m:null,ecart:!i&&L.length===1&&dernier?Math.round((le-dernier)/1e3):null}})}
  dernier=le;if(file.length>60)file=file.slice(-60);
  // Les multiplicateurs du tour suivent aussitôt : on leur laisse le temps d'arriver.
  clearTimeout(minuterie);minuterie=setTimeout(partir,1500);
 }catch(x){console.warn('relevé',x)}}
async function partir(){
 clearTimeout(minuterie);if(envoi||!file.length||!oui)return;envoi=true;
 try{
  while(file.length){
   const a=file[0],lot=[];for(const f of file){if(lot.length>11||f.t!==a.t||f.partie!==a.partie||f.service!==a.service)break;lot.push(f)}
   const{data,error}=await sb.rpc('tirages_lus',{p_partie:a.partie,p_service:a.service,p_table:a.t,p_table_sure:lot.some(f=>f.sure),p_essai:true,
    p_tirages:lot.map(f=>({...f.x,il_y_a:Math.round((Date.now()-f.le)/1e3)}))});
   if(error)throw error;
   echecs=0;file=file.filter(f=>!lot.includes(f));if(data===-1){oui=false;file=[]}
  }
 }catch(x){console.warn('relevé',x);file=file.filter(f=>Date.now()-f.le<6e5);if(++echecs<6)minuterie=setTimeout(partir,2e4*echecs);else{echecs=0;file=[]}}
 envoi=false}
// Le joueur signale un nouveau croupier : les tirages suivants forment un nouveau groupe.
function croupier(){if(!TEST||!oui)throw new Error('enregistrement inactif');partir();service=id()}
return{recu,accord,croupier,actif:()=>TEST&&!!oui}})();
