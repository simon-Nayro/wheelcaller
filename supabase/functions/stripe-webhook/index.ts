// Seul endroit qui ouvre ou ferme un accès payant, après vérification de la signature Stripe.
import { couponPremierMois, couponPromo, type Obj, rpc, sb, SITES, stripe, synchronise, tarif } from "../_shared/commun.ts";

export async function validSignature(body: string, header: string, secret: string, now = Date.now() / 1000) {
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  if (!secret || !t || !(Math.abs(now - Number(t)) <= 300)) return false;
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  for (const [k, v] of parts) {
    if (k !== "v1" || !/^[0-9a-f]{64}$/.test(v ?? "")) continue;
    const sig = Uint8Array.from(v.match(/../g)!, (h) => parseInt(h, 16));
    if (await crypto.subtle.verify("HMAC", key, sig, new TextEncoder().encode(`${t}.${body}`))) return true;
  }
  return false;
}

const jour = (s: number) => new Date(s * 1000).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });
const euros = (c: number) => (c / 100).toFixed(2).replace(".", ",") + " €";

// Email de confirmation et de bienvenue, envoyé seulement une fois la carte enregistrée.
async function bienvenue(user: string, s: Obj, pack: string) {
  const r = await sb(`/auth/v1/admin/users/${user}`);
  if (!r.ok) throw new Error(`utilisateur ${r.status}`);
  const u = await r.json();
  if (u.email_confirmed_at) return;
  const t = await tarif(pack);
  const essai = s.status === "trialing";
  const m = await sb(`/auth/v1/admin/users/${user}`, "PUT", {
    user_metadata: {
      wc_formule: t.nom, wc_essai_fin: essai ? jour(s.trial_end) : "",
      wc_premier: euros(essai && s.metadata.wc_prix_reduit && t.premier_mois ? t.premier_mois : t.prix), wc_prix: euros(t.prix),
    },
  });
  if (!m.ok) throw new Error(`données email ${m.status}`);
  const e = await sb(`/auth/v1/resend?redirect_to=${encodeURIComponent(SITES[0] + "/app.html")}`, "POST", { type: "signup", email: u.email });
  if (!e.ok && e.status !== 429) throw new Error(`email ${e.status}`); // 429 : déjà envoyé il y a moins d'une minute
}

async function traite(type: string, o: Obj, avant: Obj) {
  if (type === "charge.refunded") {
    const l = await stripe("GET", "invoice_payments", { "payment[type]": "payment_intent", "payment[payment_intent]": o.payment_intent });
    if (l.data[0]) await rpc("stripe_remboursement", { p_facture: l.data[0].invoice, p_montant: o.amount_refunded });
    return;
  }
  if (type === "customer.updated") {
    // Nouvelle carte choisie sur la page Stripe : l'abonnement doit l'utiliser aussi.
    const carte = o.invoice_settings?.default_payment_method;
    if (!carte || !avant?.invoice_settings || !o.metadata?.wc_user) return;
    for (const s of (await stripe("GET", "subscriptions", { customer: o.id, limit: 10 })).data) {
      if (s.metadata?.wc_user) await stripe("POST", `subscriptions/${s.id}`, { default_payment_method: carte });
    }
    return;
  }

  const facture = type.startsWith("invoice.");
  const id = type.startsWith("customer.subscription.") ? o.id
    : facture ? o.parent?.subscription_details?.subscription ?? o.subscription : o.subscription;
  if (!id) return;
  const { s, etat, a } = await synchronise(id);
  if (!a) return; // un autre produit du même compte Stripe
  const m = s.metadata, user = m.wc_user;
  if (etat === "double") {
    console.error("abonnement en double, arrêté", id);
    await stripe("DELETE", `subscriptions/${id}`);
    return;
  }

  if (type === "checkout.session.completed") {
    if (s.status === "trialing" && m.wc_prix_reduit && !m.wc_remise) {
      const t = await tarif(a.pack);
      if (t.premier_mois) {
        await stripe("POST", `subscriptions/${id}`, { "discounts[0][coupon]": await couponPremierMois(t), "metadata[wc_remise]": 1 }, `remise-${id}`);
        await synchronise(id);
      }
    }
    await bienvenue(user, s, a.pack);
  }

  if (facture && o.amount_due > 0) {
    const paye = type === "invoice.paid";
    await rpc("stripe_paiement", { p_user: user, p: {
      id: o.id, pack: a.pack, montant: paye ? o.amount_paid : o.amount_due, statut: paye ? "paye" : "refuse",
      numero: o.number, facture: o.hosted_invoice_url,
      le: new Date(1000 * (o.status_transitions?.paid_at ?? o.created)).toISOString(),
    } });
    // Le code promo commence après le premier mois à prix réduit.
    if (paye && m.wc_promo && !m.wc_promo_ok) {
      const c = await couponPromo(Number(m.wc_promo_reduction), Number(m.wc_promo_mois));
      await stripe("POST", `subscriptions/${id}`, { "discounts[0][coupon]": c, "metadata[wc_promo_ok]": 1 }, `promo-${id}`);
      await synchronise(id);
    }
  }
}

const SUIVIS = ["checkout.session.completed", "customer.subscription.created", "customer.subscription.updated",
  "customer.subscription.deleted", "invoice.paid", "invoice.payment_failed", "charge.refunded", "customer.updated"];

export async function handler(req: Request): Promise<Response> {
  const body = await req.text();
  if (!await validSignature(body, req.headers.get("stripe-signature") ?? "", Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "")) {
    return new Response("signature", { status: 400 });
  }
  const event = JSON.parse(body);
  if (!SUIVIS.includes(event.type)) return new Response("ignoré");
  try {
    await traite(event.type, event.data.object, event.data.previous_attributes);
  } catch (e) {
    console.error(event.type, e);
    return new Response("erreur", { status: 500 }); // Stripe renverra l'événement
  }
  return new Response("ok");
}

if (import.meta.main) Deno.serve(handler);
