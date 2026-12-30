// Connexion partagée par index, app, admin et club.
// La clé ci-dessous est publique par nature : les droits sont vérifiés par la base (RLS).
const SUPABASE_URL = 'https://wpcvyylroslglcexlffp.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndwY3Z5eWxyb3NsZ2xjZXhsZmZwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgwNzAzNzQsImV4cCI6MjA5MzY0NjM3NH0.mNATozEFUtKC486K0JtPr3KWIkjVRs-2crZcEbZOYhI';
// Sur les pages sans langue.js (admin, club), les messages restent en français.
if(typeof tr === 'undefined') window.tr = s => s;
// Lu avant createClient, qui vide l'adresse.
const WC_LINK_ERROR = /[#&?]error_code=/.test(location.hash + location.search);
// Arrivée depuis le lien « Confirme ton email », sur un téléphone ou une tablette.
const WC_CONFIRME_TEL = /[#&?]type=signup(&|$)/.test(location.hash) && matchMedia('(hover:none) and (pointer:coarse)').matches;
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// Efface ce que l'ancienne version gardait dans le navigateur (mot de passe, clé API).
['wc_user','wc_pack','wc_apikey','wc_club_admin'].forEach(k=>localStorage.removeItem(k));

const WC_ERR = {
  invalid_credentials: "Email ou mot de passe incorrect. Compte créé avant la mise à jour ? Recrée-le avec le même email.",
  email_not_confirmed: "Confirme d'abord ton email : clique sur le lien que nous t'avons envoyé.",
  weak_password: "Mot de passe trop faible (8 caractères minimum).",
  over_email_send_rate_limit: "Trop de demandes. Réessaie dans quelques minutes.",
  over_request_rate_limit: "Trop de tentatives. Réessaie dans quelques minutes.",
};
function wcErr(e){ return tr(WC_ERR[e && e.code] || 'Erreur de connexion. Réessaie.'); }

function esc(s){
  return String(s ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// Profil du compte connecté, ou null.
async function wcProfile(){
  const { data:{ session } } = await sb.auth.getSession();
  if(!session) return null;
  const { data, error } = await sb.from('profiles')
    .select('id,email,prenom,nom,pack,is_admin').eq('id', session.user.id).maybeSingle();
  if(error) throw error;
  return data;
}

// Renvoie {profile} ou {error: message}.
async function wcSignIn(email, password){
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if(error) return { error: wcErr(error) };
  try {
    const profile = await wcProfile();
    return profile ? { profile } : { error: tr('Profil introuvable. Contacte le support.') };
  } catch(e) { console.error(e); return { error: wcErr() }; }
}

function wcModal(title, body){
  document.getElementById('wcModal')?.remove();
  const d = document.createElement('div');
  d.id = 'wcModal';
  d.className = 'overlay show';
  d.style.zIndex = 400;
  d.innerHTML = `<div class="modal"><div class="modal-hdr"><div class="modal-title">${title}</div></div>
    <div class="modal-body">${body}</div></div>`;
  document.body.appendChild(d);
  return d;
}

if(WC_LINK_ERROR) addEventListener('DOMContentLoaded', ()=>{
  const d = wcModal(tr('LIEN EXPIRÉ'), `
    <p style="font-size:14px;line-height:1.6;margin-bottom:14px">${tr("Ce lien n'est plus valable ou a déjà servi. Connecte-toi : si ton email n'est pas encore validé, tu pourras en recevoir un nouveau.")}</p>
    <button class="btn-submit btn btn-gold" id="wcLinkOk">OK</button>`);
  d.querySelector('#wcLinkOk').onclick = ()=>d.remove();
});

// ─── Parcours : compte, puis carte, puis email ───────────────────────
// Codes renvoyés par les fonctions « inscription » et « abonnement ».
const WC_REFUS = {
  renonciation_impossible: "Le délai de 14 jours est passé, ou tu n'as pas de contrat en cours.",
  email_invalide: "Cette adresse email n'est pas valable.",
  mot_de_passe_court: "Le mot de passe doit avoir au moins 8 caractères.",
  majeur: "Tu dois avoir 18 ans ou plus.",
  compte_existe: "Un compte existe déjà avec cet email. Connecte-toi, ou choisis « Mot de passe oublié ».",
  lien_expire: "Ce lien ne marche plus. Recommence ton inscription avec le même email.",
  identifiants: "Email ou mot de passe incorrect.",
  code_invalide: "Ce code promo n'est pas valable.",
  code_avec_offre: "Un code promo ne s'ajoute pas au mois offert.",
  formule_inconnue: "Choisis une formule.",
  deja_abonne: "Tu as déjà une formule en cours.",
  compte_bloque: "Tu as déjà renoncé deux fois à ton contrat : un nouvel abonnement n'est plus possible.",
  pas_abonne: "Tu n'as pas de formule en cours.",
  meme_formule: "C'est déjà ta formule.",
  paiement_a_regler: "Ton dernier paiement a été refusé. Règle-le d'abord.",
  pause_impossible: "La pause est possible une fois ton premier mois commencé.",
  pas_annule: "Ta formule n'est pas annulée.",
  pas_en_pause: "Tu n'es pas en pause.",
  carte_refusee: "Ta carte a été refusée. Change de carte, puis réessaie.",
  trop_de_demandes: "Trop de demandes. Réessaie un peu plus tard.",
  connexion: "Reconnecte-toi pour continuer.",
};

// Renvoie la réponse, avec .message prêt à afficher quand .erreur est présent.
async function wcAppel(fonction, corps){
  const { data, error } = await sb.functions.invoke(fonction, { body: { ...corps, langue: window.wcLangue?.l } });
  if(error){ console.error(fonction, error); return { erreur:'technique', message:tr('Un problème est survenu. Réessaie.') }; }
  return data.erreur ? { ...data, message: tr(WC_REFUS[data.erreur] || 'Un problème est survenu. Réessaie.') } : data;
}

// Partenaire du lien wheelcaller.com/?ref=nom : le dernier lien cliqué compte, pendant WC_REF_JOURS.
// Rien n'est gardé sans l'accord du visiteur (comme un cookie) : accueil.js le demande quand wcRefDemande n'est pas vide.
const WC_REF_JOURS = 30;
let wcRefDemande = '';
function wcRef(){
  try {
    const r = JSON.parse(localStorage.getItem('wc_ref'));
    if(r && r.fin > Date.now()) return r.nom;
    localStorage.removeItem('wc_ref');
  } catch(e) { localStorage.removeItem('wc_ref'); }
  return '';
}
{
  const ref = (new URLSearchParams(location.search).get('ref') || '').toLowerCase();
  if(/^[a-z0-9-]{1,60}$/.test(ref) && ref !== wcRef()) wcRefDemande = ref;
}
function wcRefRepond(oui){
  if(oui && wcRefDemande) try { localStorage.setItem('wc_ref', JSON.stringify({ nom: wcRefDemande, fin: Date.now() + WC_REF_JOURS * 864e5 })); } catch(e) {}
  wcRefDemande = '';
  const u = new URL(location.href); u.searchParams.delete('ref'); history.replaceState(null, '', u); // la question n'est pas reposée au rechargement
}

// Version des conditions acceptées, gardée comme preuve avec la date. À changer à chaque nouvelle version de conditions.html.
const WC_CGV = '2026-12-30-b';
// Version du texte de la case « bilan et statistiques » (index.html, app.html). À changer si la phrase change.
const WC_STATS = '2026-12-30-bilan';

// Étape 1, dès l'email : { email, password, majeur, relance } -> {ok:true}. Ne pas envoyer relance : voir supabase/README.md.
const wcCommencer = d => wcAppel('inscription', { ref: wcRef(), ...d, action:'commencer' });
// Lien d'un email de relance : index.html#reprise=JETON ou #stop-relances=JETON.
const wcJeton = nom => (location.hash.match(new RegExp('^#'+nom+'=([0-9a-f]{64})$')) || [])[1] || '';
const wcReprise = jeton => wcAppel('inscription', { action:'reprise', jeton });           // -> {email, pack, essai_jours, offre_fin, prix_reduit} | {connecter:true, ...}
const wcReprendre = d => wcAppel('inscription', { ...d, action:'reprendre' });            // { jeton, password, pack, code } -> {url}
const wcStopRelances = jeton => wcAppel('inscription', { action:'stop_relances', jeton });

// Étape 2 : { email, password, majeur, pack, code } -> {url} page de carte Stripe | {confirmer:true} carte déjà donnée, email renvoyé
const wcInscription = d => wcAppel('inscription', { ref: wcRef(), ...d, action:'creer' });
const wcCodePromo = code => wcAppel('inscription', { action:'code', code });              // -> {code, reduction, mois}
const wcChangerEmail = (email, password, nouvel_email) => wcAppel('inscription', { action:'changer_email', email, password, nouvel_email });
async function wcRenvoyerEmail(email){
  const { error } = await sb.auth.resend({ type:'signup', email, options:{ emailRedirectTo: location.origin+'/app.html' }});
  return error ? { erreur: error.code, message: wcErr(error) } : { ok:true };
}

// Situation complète du joueur connecté (voir mon_compte dans supabase/README.md), ou null.
async function wcCompte(){
  const { data:{ session } } = await sb.auth.getSession();
  if(!session) return null;
  const { data, error } = await sb.rpc('mon_compte');
  if(error) throw error;
  return data;
}
// demarrer {pack, code, jeton} et carte -> {url} ; changer {pack}, annuler, reprendre, pause, arreter_pause -> {ok}
const wcAbonnement = (action, d) => wcAppel('abonnement', { ...d, action });

async function wcTarifs(){
  const { data, error } = await sb.from('tarifs').select('*').order('prix');
  if(error) throw error;
  return data;
}
async function wcFactures(){
  const { data:{ session } } = await sb.auth.getSession();
  if(!session) return [];
  const { data, error } = await sb.from('paiements').select('*').eq('user_id', session.user.id).order('le', { ascending:false });
  if(error) throw error;
  return data;
}
