// Connexion partagée par index, app, admin et club.
// La clé ci-dessous est publique par nature : les droits sont vérifiés par la base (RLS).
const SUPABASE_URL = 'https://wpcvyylroslglcexlffp.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndwY3Z5eWxyb3NsZ2xjZXhsZmZwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgwNzAzNzQsImV4cCI6MjA5MzY0NjM3NH0.mNATozEFUtKC486K0JtPr3KWIkjVRs-2crZcEbZOYhI';
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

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
  if(error) return { error: wcErr(error) };
  try {
    const profile = await wcProfile();
    return profile ? { profile } : { error: 'Profil introuvable. Contacte le support.' };
  } catch(e) { console.error(e); return { error: wcErr() }; }
}

// Renvoie {user, confirmed} ou {error: message}.
async function wcSignUp({ email, password, prenom, nom, ref }){
  if(password.length < 8) return { error: WC_ERR.weak_password };
  const { data, error } = await sb.auth.signUp({ email, password, options:{
    data:{ prenom, nom, ref: ref||'' }, emailRedirectTo: location.origin+'/app.html' }});
  if(error) return { error: wcErr(error) };
  // Supabase masque l'existence du compte : pas d'identité = email déjà pris.
  if(data.user && data.user.identities && !data.user.identities.length) return { error: WC_ERR.user_already_exists };
  return { user: data.user, confirmed: !!data.session };
}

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
