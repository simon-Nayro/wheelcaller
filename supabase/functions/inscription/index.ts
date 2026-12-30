// Inscription : compte, puis formule et carte. L'email de confirmation part après la carte (stripe-webhook).
import { empreinte, ESSAI_JOURS, lienRelance, noteCgv, noteLangue, type Obj, paiement, profil, Refus, rpc, sb, service, SITES, site, stripe, tarif, VIVANT } from "../_shared/commun.ts";

const EMAIL = /^[^\s@,()"<>]+@[^\s@,()"<>]+\.[^\s@,()"<>]+$/;

async function limite(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "?").split(",")[0].trim();
  const cle = (await empreinte(ip)).slice(0, 24);
  if (!await rpc("tentative", { p_cle: cle, p_max: 20 })) throw new Refus("trop_de_demandes");
}

// 'bon' (mot de passe juste, email validé) | 'a_confirmer' (juste, pas validé) | 'faux'
async function verifie(email: string, password: string) {
  const r = await sb("/auth/v1/token?grant_type=password", "POST", { email, password }, Deno.env.get("SUPABASE_ANON_KEY")!);
  if (r.ok) return "bon";
  const j = await r.json().catch(() => ({}));
  if (r.status === 429) throw new Refus("trop_de_demandes");
  return j.error_code === "email_not_confirmed" ? "a_confirmer" : "faux";
}

async function renvoie(email: string) {
  const r = await sb(`/auth/v1/resend?redirect_to=${encodeURIComponent(SITES[0] + "/app.html")}`, "POST", { type: "signup", email });
  if (r.status === 429) throw new Refus("trop_de_demandes");
  if (!r.ok) throw new Error(`resend ${r.status}`);
}

// Case « statistiques » cochée à l'inscription : le site envoie la version du texte accepté. Absente : rien ne change.
async function noteStats(p: Obj, texte: unknown) {
  const t = typeof texte === "string" ? texte.trim().slice(0, 40) : "";
  if (!t || (p.stats_accord_le && p.stats_accord_texte === t)) return;
  const r = await sb(`/rest/v1/profiles?id=eq.${p.id}`, "PATCH", { stats_accord_le: new Date().toISOString(), stats_accord_texte: t });
  if (!r.ok) throw new Error(`accord stats ${r.status}`);
}

export const handler = service(async (req, c: Obj) => {
  await limite(req);
  if (c.action === "code") {
    const promo = await rpc("promo_valide", { p_code: String(c.code ?? ""), p_user: null });
    if (!promo) throw new Refus("code_invalide");
    return promo;
  }

  // Lien d'un email de relance : retour à l'étape « formule et carte ».
  if (c.action === "stop_relances") {
    await rpc("relance_stop", { p_empreinte: await empreinte(c.jeton) });
    return { ok: true };
  }
  if (c.action === "reprise" || c.action === "reprendre") {
    const l = await lienRelance(c.jeton);
    if (!l) throw new Refus("lien_expire");
    // prix_reduit : premier mois payé à prix réduit, sauf avec le mois offert.
    const vue = { email: l.email, langue: l.langue, pack: l.pack, essai_jours: l.essai_jours, offre_fin: l.offre_fin, prix_reduit: l.essai_jours <= ESSAI_JOURS };
    if (l.confirme) return { connecter: true, ...vue };
    if (c.action === "reprise") return vue;

    const t = await tarif(c.pack), mdp = String(c.password ?? "");
    if (mdp.length < 8 || mdp.length > 72) throw new Refus("mot_de_passe_court");
    // Nouveau mot de passe obligatoire : si un autre avait commencé l'inscription avec cette adresse, le sien ne marche plus.
    const r = await sb(`/auth/v1/admin/users/${l.user}`, "PUT", { password: mdp });
    if (r.status === 422) throw new Refus("mot_de_passe_court");
    if (!r.ok) throw new Error(`reprendre ${r.status}`);
    await rpc("relance_suivi", { p_user: l.user, p_accord: null, p_pack: t.pack });
    const p = (await profil(`id=eq.${l.user}`))!;
    await noteLangue(p, c.langue);
    await noteCgv(p, c.cgv_texte);
    return { url: await paiement(p, t.pack, c.code, site(req), l.essai_jours) };
  }

  const email = String(c.email ?? "").trim().toLowerCase(), password = String(c.password ?? "");
  if (!EMAIL.test(email) || email.length > 200) throw new Refus("email_invalide");
  if (password.length < 8 || password.length > 72) throw new Refus("mot_de_passe_court");

  if (c.action === "changer_email") {
    const nouvel = String(c.nouvel_email ?? "").trim().toLowerCase();
    if (!EMAIL.test(nouvel) || nouvel.length > 200) throw new Refus("email_invalide");
    if (await verifie(email, password) !== "a_confirmer") throw new Refus("identifiants");
    const p = await profil(`email=eq.${encodeURIComponent(email)}`);
    if (!p) throw new Refus("identifiants");
    const r = await sb(`/auth/v1/admin/users/${p.id}`, "PUT", { email: nouvel });
    if (r.status === 422) throw new Refus("compte_existe");
    if (!r.ok) throw new Error(`changer_email ${r.status}`);
    if (p.stripe_customer_id) await stripe("POST", `customers/${p.stripe_customer_id}`, { email: nouvel });
    await noteLangue(p, c.langue);
    await renvoie(nouvel);
    return { ok: true };
  }

  if (c.majeur !== true) throw new Refus("majeur");
  const r = await sb("/auth/v1/admin/users", "POST", {
    email, password, email_confirm: false,
    user_metadata: { prenom: String(c.prenom ?? ""), nom: String(c.nom ?? ""), ref: String(c.ref ?? ""), majeur_le: new Date().toISOString() },
  });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    if (j.error_code === "weak_password") throw new Refus("mot_de_passe_court");
    if (j.error_code !== "email_exists") throw new Error(`création ${r.status} ${j.error_code}`);
    // Compte commencé sans carte : on ne continue qu'avec le bon mot de passe.
    if (await verifie(email, password) !== "a_confirmer") throw new Refus("compte_existe");
  }
  const p = await profil(`email=eq.${encodeURIComponent(email)}`);
  if (!p) throw new Error("profil absent");
  await noteLangue(p, c.langue);
  await noteStats(p, c.stats_texte);
  if (VIVANT.includes(p.statut)) {
    await renvoie(email);
    return { confirmer: true };
  }
  // « commencer » : première étape, sans formule. « relance » : vrai seulement si le joueur a clairement accepté les relances n° 2 et 3.
  const t = c.action === "commencer" ? null : await tarif(c.pack);
  await rpc("relance_suivi", { p_user: p.id, p_accord: typeof c.relance === "boolean" ? c.relance : null, p_pack: t?.pack ?? null });
  if (t) await noteCgv(p, c.cgv_texte);
  return t ? { url: await paiement(p, t.pack, c.code, site(req)) } : { ok: true };
});

if (import.meta.main) Deno.serve(handler);
