// Outils partagés par les fonctions de compte et de paiement.
const env = (k: string) => Deno.env.get(k) ?? "";
export const SB = env("SUPABASE_URL");
const SERVICE = env("SUPABASE_SERVICE_ROLE_KEY");
export const SITES = (env("SITES") || "https://wheelcaller.com,https://www.wheelcaller.com").split(",").map((s) => s.trim());
export const ESSAI_JOURS = 7;
export const VIVANT = ["essai", "abonne", "pause", "impaye"];

// deno-lint-ignore no-explicit-any
export type Obj = Record<string, any>;

// Erreur prévue : le code est renvoyé au site, qui affiche la phrase.
export class Refus extends Error {}

export function repond(b: unknown, status = 200) {
  return new Response(JSON.stringify(b), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    },
  });
}

export function service(f: (req: Request, corps: Obj) => Promise<Obj>) {
  return async (req: Request) => {
    if (req.method === "OPTIONS") return repond({});
    try {
      return repond(await f(req, await req.json().catch(() => ({}))));
    } catch (e) {
      if (e instanceof Refus) return repond({ erreur: e.message });
      console.error(e);
      return repond({ erreur: "technique" }, 500);
    }
  };
}

// Adresse de retour : uniquement un de nos sites.
export function site(req: Request) {
  const o = req.headers.get("origin") ?? "";
  return SITES.includes(o) ? o : SITES[0];
}

// --- Supabase ---------------------------------------------------------------
export function sb(chemin: string, method = "GET", corps?: unknown, cle = SERVICE) {
  return fetch(SB + chemin, {
    method,
    headers: { apikey: cle, Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
    body: corps === undefined ? undefined : JSON.stringify(corps),
  });
}

export async function rpc(nom: string, args: unknown = {}) {
  const r = await sb(`/rest/v1/rpc/${nom}`, "POST", args);
  if (!r.ok) throw new Error(`${nom} ${r.status} ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

export async function profil(filtre: string): Promise<Obj | null> {
  const r = await sb(`/rest/v1/profiles?select=*&${filtre}`);
  if (!r.ok) throw new Error(`profiles ${r.status}`);
  return (await r.json())[0] ?? null;
}

export async function tarif(pack: unknown): Promise<Obj> {
  const r = await sb("/rest/v1/tarifs?select=*");
  if (!r.ok) throw new Error(`tarifs ${r.status}`);
  const t = (await r.json()).find((x: Obj) => x.pack === pack);
  if (!t) throw new Refus("formule_inconnue");
  return t;
}

export async function empreinte(jeton: unknown) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(jeton))));
  return [...h].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// Lien reçu dans un email de relance : à qui il est, et la durée d'essai promise. Null s'il ne vaut plus rien.
export async function lienRelance(jeton: unknown): Promise<Obj | null> {
  return jeton ? await rpc("relance_lien", { p_empreinte: await empreinte(jeton) }) : null;
}

// --- Langue ---------------------------------------------------------------------
export type Langue = "fr" | "en";
export const langueDe = (p?: Obj | null): Langue => p?.langue === "en" ? "en" : "fr";
export const euros = (c: number, l: Langue) => l === "en" ? `€${(c / 100).toFixed(2)}` : (c / 100).toFixed(2).replace(".", ",") + " €";
export const jour = (d: string | number, l: Langue) =>
  new Date(d).toLocaleDateString(l === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });

// Champ « langue » envoyé par le site. Absent ou inconnu : la langue du compte ne change pas (français au départ).
export async function noteLangue(p: Obj, langue: unknown) {
  if ((langue !== "fr" && langue !== "en") || langue === p.langue) return;
  await rpc("langue_compte", { p_user: p.id, p_langue: langue });
  p.langue = langue;
  if (p.stripe_customer_id) await stripe("POST", `customers/${p.stripe_customer_id}`, { "preferred_locales[0]": langue });
}

// Champ « cgv_texte » : version des conditions acceptées, envoyée seulement si la case est cochée. La date est celle du serveur.
export async function noteCgv(p: Obj, texte: unknown) {
  if (typeof texte === "string" && texte) await rpc("accord_cgv", { p_user: p.id, p_texte: texte.slice(0, 20) });
}

// --- Stripe -------------------------------------------------------------------
export class ErreurStripe extends Error {
  constructor(public status: number, public code: string, public type: string) {
    super(`stripe ${status} ${type} ${code}`);
  }
}

export async function stripe(method: string, chemin: string, p: Record<string, unknown> = {}, unique?: string): Promise<Obj> {
  const q = new URLSearchParams(Object.entries(p).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)]));
  const get = method === "GET";
  // Sécurité : une clé réelle est refusée tant que le secret STRIPE_REEL ne vaut pas « oui ».
  if (/^[sr]k_live_/.test(env("STRIPE_SECRET_KEY")) && env("STRIPE_REEL") !== "oui") throw new Error("clé Stripe réelle refusée en mode test");
  const r = await fetch(`https://api.stripe.com/v1/${chemin}${get && q.size ? "?" + q : ""}`, {
    method,
    headers: {
      Authorization: `Bearer ${env("STRIPE_SECRET_KEY")}`,
      "Stripe-Version": "2025-03-31.basil",
      "Content-Type": "application/x-www-form-urlencoded",
      ...(unique ? { "Idempotency-Key": unique } : {}),
    },
    body: get ? undefined : q,
  });
  const j = await r.json();
  if (!r.ok) throw new ErreurStripe(r.status, j.error?.code ?? "", j.error?.type ?? "");
  return j;
}

// Le prix est retrouvé par son nom ; il est créé dans Stripe à la première utilisation.
export async function prix(t: Obj): Promise<string> {
  const nom = `wc_${t.pack}_${t.prix}`;
  const l = await stripe("GET", "prices", { "lookup_keys[0]": nom, active: true });
  if (l.data[0]) return l.data[0].id;
  return (await stripe("POST", "prices", {
    currency: "eur", unit_amount: t.prix, "recurring[interval]": "month", lookup_key: nom,
    "metadata[wc_pack]": t.pack, "product_data[name]": `WheelCaller ${t.nom}`,
  }, nom)).id;
}

async function coupon(id: string, p: Record<string, unknown>) {
  try {
    await stripe("POST", "coupons", { id, ...p });
  } catch (e) {
    if (!(e instanceof ErreurStripe && e.code === "resource_already_exists")) throw e;
  }
  return id;
}

// Le nom d'une réduction est écrit sur la facture : une réduction par langue.
export function couponPremierMois(t: Obj, l: Langue) {
  const moins = t.prix - t.premier_mois;
  return coupon(`wc_premier_mois_${t.pack}_${moins}${l === "en" ? "_en" : ""}`, {
    amount_off: moins, currency: "eur", duration: "once", name: l === "en" ? "First month" : "Premier mois",
  });
}

export function couponPromo(reduction: number, mois: number, l: Langue) {
  return coupon(`wc_promo_${reduction}_${mois}${l === "en" ? "_en" : ""}`, {
    percent_off: reduction, name: l === "en" ? `Promo code ${reduction}%` : `Code promo ${reduction} %`,
    ...(mois === 1 ? { duration: "once" } : { duration: "repeating", duration_in_months: mois }),
  });
}

// Page de paiement Stripe. Essai une seule fois par compte ; ensuite le premier mois est payé tout de suite.
export async function paiement(p: Obj, pack: unknown, code: unknown, retour: string, jours = ESSAI_JOURS, connecte = false): Promise<string> {
  if (VIVANT.includes(p.statut)) throw new Refus("deja_abonne");
  if (await rpc("abonnement_interdit", { p_user: p.id })) throw new Refus("compte_bloque");
  const t = await tarif(pack), l = langueDe(p);
  const essai = !p.essai_utilise;
  // Un seul cadeau à la fois (Simon, 30/12/2026) : avec le mois offert, ni premier mois réduit ni code promo.
  const offre = essai && jours > ESSAI_JOURS;
  if (offre && code) throw new Refus("code_avec_offre");
  let promo: Obj | null = null;
  if (code) {
    promo = await rpc("promo_valide", { p_code: String(code), p_user: p.id });
    if (!promo) throw new Refus("code_invalide");
  }

  let client = p.stripe_customer_id;
  if (!client) {
    client = (await stripe("POST", "customers", { email: p.email, "metadata[wc_user]": p.id, "preferred_locales[0]": l }, `client-${p.id}`)).id;
    const r = await sb(`/rest/v1/profiles?id=eq.${p.id}`, "PATCH", { stripe_customer_id: client });
    if (!r.ok) throw new Error(`client ${r.status}`);
  }
  // Une seule page de paiement ouverte à la fois : pas de double abonnement.
  for (const s of (await stripe("GET", "checkout/sessions", { customer: client, status: "open", limit: 10 })).data) {
    await stripe("POST", `checkout/sessions/${s.id}/expire`);
  }

  const m = "subscription_data[metadata]";
  const remise = essai && !offre && t.premier_mois;
  const s = await stripe("POST", "checkout/sessions", {
    mode: "subscription", customer: client, client_reference_id: p.id, locale: l,
    "payment_method_types[0]": "card", payment_method_collection: "always",
    "line_items[0][price]": await prix(t), "line_items[0][quantity]": 1,
    [`${m}[wc_user]`]: p.id,
    ...(essai ? { "subscription_data[trial_period_days]": jours } : {}),
    ...(remise ? { [`${m}[wc_prix_reduit]`]: 1 } : {}),
    // Offre du jour : la page de carte se ferme après 31 minutes (le minimum de Stripe est 30).
    ...(offre ? { expires_at: Math.floor(Date.now() / 1000) + 1860 } : {}),
    ...(promo ? { [`${m}[wc_promo]`]: promo.code, [`${m}[wc_promo_reduction]`]: promo.reduction, [`${m}[wc_promo_mois]`]: promo.mois } : {}),
    // Pendant l'essai, les réductions sont posées par stripe-webhook (sinon la facture à 0 € les consommerait).
    ...(promo && !essai ? { "discounts[0][coupon]": await couponPromo(promo.reduction, promo.mois, l), [`${m}[wc_promo_ok]`]: 1 } : {}),
    ...(remise ? {
      "custom_text[submit][message]": l === "en"
        ? `First month at ${euros(t.premier_mois, l)} instead of ${euros(t.prix, l)}` +
          (promo ? `, then ${promo.reduction}% off for ${promo.mois} month${promo.mois > 1 ? "s" : ""}.` : ".")
        : `Premier mois à ${euros(t.premier_mois, l)} au lieu de ${euros(t.prix, l)}` +
          (promo ? `, puis ${promo.reduction} % de réduction pendant ${promo.mois} mois.` : "."),
    } : {}),
    // Client déjà connecté (email validé) : retour direct au jeu, rien à confirmer.
    success_url: connecte ? `${retour}/app.html?abonnement=ok` : `${retour}/index.html?inscription=ok`,
    cancel_url: connecte ? `${retour}/app.html` : `${retour}/index.html?inscription=annulee`,
  });
  return s.url;
}

const iso = (s?: number | null) => s ? new Date(s * 1000).toISOString() : null;

// Lecture d'un abonnement Stripe dans nos mots.
export function lire(s: Obj): Obj {
  const it = s.items.data[0], m = s.metadata ?? {};
  const fin: number = it.current_period_end;
  const statut = ({ trialing: "essai", active: s.pause_collection ? "pause" : "abonne", past_due: "impaye", unpaid: "impaye" } as Obj)[s.status] ?? "parti";
  // Changement de formule en attente : l'ancienne reste ouverte jusqu'à la fin de la période payée.
  const attente = !!m.wc_pack_actuel && Number(m.wc_pack_jusqua) === fin;
  const pack = it.price.metadata?.wc_pack;
  const annule = statut !== "parti" && !!(s.cancel_at_period_end || s.cancel_at);
  const pause = statut === "pause";
  return {
    abonnement: s.id, client: typeof s.customer === "string" ? s.customer : s.customer?.id, statut,
    pack: attente ? m.wc_pack_actuel : pack, pack_suivant: attente ? pack : null,
    essai_fin: iso(s.trial_end), annule,
    prochain_paiement: annule || statut === "parti" ? null : pause ? iso(Number(m.wc_pause_fin)) : iso(fin),
    acces_fin: statut === "parti" ? iso(s.ended_at ?? s.canceled_at) : annule ? iso(s.cancel_at ?? fin) : null,
    pause_debut: pause ? iso(Number(m.wc_pause_debut)) : null, pause_fin: pause ? iso(Number(m.wc_pause_fin)) : null,
    code_promo: m.wc_promo || null, carte_fin: s.default_payment_method?.card?.last4 ?? null,
    souscrit_le: iso(s.created), _fin: fin, _attente: attente, _article: it.id,
  };
}

export async function abonnementStripe(id: string) {
  const vu = new Date().toISOString();
  return { vu, s: await stripe("GET", `subscriptions/${id}`, { "expand[0]": "default_payment_method" }) };
}

// Relit l'abonnement chez Stripe (jamais l'événement, qui peut arriver dans le désordre) et met la base à jour.
export async function synchronise(id: string) {
  const { vu, s } = await abonnementStripe(id);
  const user = s.metadata?.wc_user;
  if (!user || s.status === "incomplete") return { s, etat: "autre", a: null };
  const a = lire(s);
  let montant: number | null = null;
  if (a.prochain_paiement) {
    if (a.statut === "pause") montant = (await tarif(a.pack_suivant ?? a.pack)).prix;
    else montant = (await stripe("POST", "invoices/create_preview", { subscription: id })).total;
  }
  const { _fin, _attente, _article, ...p } = a;
  const etat = await rpc("stripe_sync", { p_user: user, p_vu: vu, p: { ...p, prochain_montant: montant } });
  return { s, etat, a };
}
