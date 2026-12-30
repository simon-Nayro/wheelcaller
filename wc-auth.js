// Connexion partagée par index, app, admin et club.
// La clé ci-dessous est publique par nature : les droits sont vérifiés par la base (RLS).
const SUPABASE_URL = 'https://wpcvyylroslglcexlffp.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndwY3Z5eWxyb3NsZ2xjZXhsZmZwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgwNzAzNzQsImV4cCI6MjA5MzY0NjM3NH0.mNATozEFUtKC486K0JtPr3KWIkjVRs-2crZcEbZOYhI';
// Lu avant createClient, qui vide l'adresse.
const WC_LINK_ERROR = /[#&?]error_code=/.test(location.hash + location.search);
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// Ancien parcours (liens Stripe, wcSignUp, wcStripeUrl) : à retirer quand les nouvelles pages utilisent wcInscription.
const STRIPE_LINKS = {
  starter: 'https://buy.stripe.com/9B67sM7Hy41qefe8x30ZW00',
  pro:     'https://buy.stripe.com/fZu28sbXO2Xm4EE4gN0ZW01',
  elite:   'https://buy.stripe.com/4gMaEY5zqcxWfji00x0ZW02',
  vip:     'https://buy.stripe.com/14A28s4vmgOc7QQ3cJ0ZW03'
};

// Efface ce que l'ancienne version gardait dans le navigateur (mot de passe, clé API).
['wc_user','wc_pack','wc_apikey','wc_club_admin'].forEach(k=>localStorage.removeItem(k));

const WC_ERR = {
  invalid_credentials: "Email ou mot de passe incorrect. Compte créé avant la mise à jour ? Recrée-le avec le même email.",
  email_not_confirmed: "Confirme d'abord ton email : clique sur le lien que nous t'avons envoyé.",
  user_already_exists: "Tu as déjà un compte avec cet email. Connecte-toi.",
  weak_password: "Mot de passe trop faible (8 caractères minimum).",
  over_email_send_rate_limit: "Trop de demandes. Réessaie dans quelques minutes.",
  over_request_rate_limit: "Trop de tentatives. Réessaie dans quelques minutes.",
};
function wcErr(e){ return WC_ERR[e && e.code] || 'Erreur de connexion. Réessaie.'; }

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
  if(error){
    if(error.code === 'email_not_confirmed') wcCheckEmail(email);
    return { error: wcErr(error) };
  }
  try {
    const profile = await wcProfile();
    return profile ? { profile } : { error: 'Profil introuvable. Contacte le support.' };
  } catch(e) { console.error(e); return { error: wcErr() }; }
}

// Lien de validation : ramène à l'app, avec le pack choisi à payer ensuite.
function wcConfirmUrl(pack){
  return location.origin+'/app.html'+(STRIPE_LINKS[pack] ? '?pack='+pack : '');
}

// Renvoie {confirmed} ou {error: message}. Sans email validé, pas de session : la fenêtre « vérifie tes emails » s'ouvre.
async function wcSignUp({ email, password, prenom, nom, ref, pack }){
  if(password.length < 8) return { error: WC_ERR.weak_password };
  const { data, error } = await sb.auth.signUp({ email, password, options:{
    data:{ prenom, nom, ref: ref||'' }, emailRedirectTo: wcConfirmUrl(pack) }});
  if(error) return { error: wcErr(error) };
  // Supabase masque l'existence du compte : pas d'identité = email déjà pris.
  if(data.user && data.user.identities && !data.user.identities.length) return { error: WC_ERR.user_already_exists };
  if(!data.session) wcCheckEmail(email, pack);
  return { user: data.user, confirmed: !!data.session };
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

function wcCheckEmail(email, pack){
  const d = wcModal('VÉRIFIE TES EMAILS', `
    <p style="font-size:14px;line-height:1.6;margin-bottom:10px">Clique sur le lien envoyé à <strong>${esc(email)}</strong> pour activer ton compte.</p>
    <p style="font-size:12px;line-height:1.6;opacity:.7">Rien reçu ? Regarde dans les spams, ou renvoie l'email.</p>
    <div id="wcMailMsg" role="status" style="font-size:12px;min-height:18px;padding:8px 0"></div>
    <button class="btn-submit btn btn-gold" id="wcResend">RENVOYER L'EMAIL</button>
    <button id="wcMailClose" style="display:block;margin:12px auto 0;background:none;border:0;color:inherit;opacity:.7;font-size:13px;cursor:pointer">Fermer</button>`);
  d.querySelector('#wcMailClose').onclick = ()=>d.remove();
  const btn = d.querySelector('#wcResend'), msg = d.querySelector('#wcMailMsg');
  btn.onclick = async ()=>{
    btn.disabled = true;
    const { error } = await sb.auth.resend({ type:'signup', email, options:{ emailRedirectTo: wcConfirmUrl(pack) }});
    msg.textContent = error ? wcErr(error) : '✓ Email renvoyé.';
    setTimeout(()=>{ btn.disabled = false; }, error ? 5000 : 60000); // Supabase limite à un envoi par minute
  };
}

if(WC_LINK_ERROR) addEventListener('DOMContentLoaded', ()=>{
  const d = wcModal('LIEN EXPIRÉ', `
    <p style="font-size:14px;line-height:1.6;margin-bottom:14px">Ce lien n'est plus valable ou a déjà servi. Connecte-toi : si ton email n'est pas encore validé, tu pourras en recevoir un nouveau.</p>
    <button class="btn-submit btn btn-gold" id="wcLinkOk">OK</button>`);
  d.querySelector('#wcLinkOk').onclick = ()=>d.remove();
});

async function wcForgot(email, notify){
  if(!email){ notify("Entre d'abord ton email."); return; }
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin+'/index.html' });
  notify(error ? wcErr(error) : 'Si ce compte existe, un email de réinitialisation est parti.');
}

function wcStripeUrl(plan, user){
  return STRIPE_LINKS[plan]+'?client_reference_id='+encodeURIComponent(user.id)+'&prefilled_email='+encodeURIComponent(user.email);
}

// Retour depuis l'email "mot de passe oublié".
sb.auth.onAuthStateChange(ev=>{
  if(ev !== 'PASSWORD_RECOVERY' || document.getElementById('wcNewPwd')) return;
  const d = document.createElement('div');
  d.className = 'overlay show';
  d.innerHTML = `<div class="modal"><div class="modal-hdr"><div class="modal-title">NOUVEAU MOT DE PASSE</div></div>
    <div class="modal-body"><input type="password" class="fi" id="wcNewPwd" placeholder="8 caractères minimum" autocomplete="new-password">
    <div id="wcNewMsg" style="font-size:12px;color:#ff6060;padding:8px 0"></div>
    <button class="btn-submit btn btn-gold" id="wcNewBtn">ENREGISTRER</button></div></div>`;
  const show = ()=>{
    document.body.appendChild(d);
    document.getElementById('wcNewBtn').onclick = async ()=>{
      const password = document.getElementById('wcNewPwd').value;
      const msg = document.getElementById('wcNewMsg');
      if(password.length < 8){ msg.textContent = WC_ERR.weak_password; return; }
      const { error } = await sb.auth.updateUser({ password });
      if(error){ msg.textContent = wcErr(error); return; }
      location.href = 'app.html';
    };
  };
  document.body ? show() : addEventListener('DOMContentLoaded', show);
});

// ─── Nouveau parcours : compte, puis carte, puis email ───────────────────────
// Codes renvoyés par les fonctions « inscription » et « abonnement ».
const WC_REFUS = {
  email_invalide: "Cette adresse email n'est pas valable.",
  mot_de_passe_court: "Le mot de passe doit avoir au moins 8 caractères.",
  majeur: "Tu dois avoir 18 ans ou plus.",
  compte_existe: "Un compte existe déjà avec cet email. Connecte-toi, ou choisis « Mot de passe oublié ».",
  lien_expire: "Ce lien ne marche plus. Recommence ton inscription avec le même email.",
  identifiants: "Email ou mot de passe incorrect.",
  code_invalide: "Ce code promo n'est pas valable.",
  formule_inconnue: "Choisis une formule.",
  deja_abonne: "Tu as déjà une formule en cours.",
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
  const { data, error } = await sb.functions.invoke(fonction, { body: corps });
  if(error){ console.error(fonction, error); return { erreur:'technique', message:'Un problème est survenu. Réessaie.' }; }
  return data.erreur ? { ...data, message: WC_REFUS[data.erreur] || 'Un problème est survenu. Réessaie.' } : data;
}

// Partenaire du lien wheelcaller.com/?ref=nom : le dernier lien cliqué compte, pendant WC_REF_JOURS.
// Avant la mise en ligne : vérifier si l'accord du visiteur est nécessaire (cookies).
const WC_REF_JOURS = 30;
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
  if(/^[a-z0-9-]{1,60}$/.test(ref)) 
    localStorage.setItem('wc_ref', JSON.stringify({ nom: ref, fin: Date.now() + WC_REF_JOURS * 864e5 }));
}

// Étape 1, dès l'email : { email, password, majeur, relance } -> {ok:true}. relance : case facultative, jamais cochée d'avance.
const wcCommencer = d => wcAppel('inscription', { ref: wcRef(), ...d, action:'commencer' });
// Lien d'un email de relance : index.html#reprise=JETON ou #stop-relances=JETON.
const wcJeton = nom => (location.hash.match(new RegExp('^#'+nom+'=([0-9a-f]{64})$')) || [])[1] || '';
const wcReprise = jeton => wcAppel('inscription', { action:'reprise', jeton });           // -> {email, pack, essai_jours, offre_fin} | {connecter:true, ...}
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
