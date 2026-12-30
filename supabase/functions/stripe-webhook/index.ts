// Seul endroit qui ouvre ou ferme un accès payant, après vérification de la signature Stripe.
import { abonnementStripe, couponPremierMois, couponPromo, euros, jour, langueDe, type Obj, profil, rpc, sb, SITES, stripe, synchronise, tarif } from "../_shared/commun.ts";
import { envoie, page } from "../_shared/email.ts";
import { rembourse } from "../_shared/renonciation.ts";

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

// Confirmation d'un abonnement pris par un client dont l'email est déjà validé (retour après un arrêt).
export function actif(r: Obj) {
  const l = langueDe(r), prix = euros(r.prix, l), quand = jour(r.le, l), en = l === "en";
  const cgv = `${SITES[0]}/${en ? "terms" : "conditions"}.html`;
  const lien = `<br><a href="${cgv}" style="font-size:12px;color:#b9b29c">${en ? "Terms and conditions" : "Conditions générales"}</a>`;
  return en
    ? {
      subject: "Your WheelCaller subscription is active",
      htmlContent: page([
        `Your ${r.formule} plan is active from today. ${r.essai ? "Your free trial has started, you pay nothing today." : `You paid ${euros(r.paye, l)}.`}`,
        `${r.essai ? "First" : "Next"} payment: ${prix} on ${quand}.`,
        "You can change plan or cancel whenever you want in “My account”.",
      ], "Open WheelCaller", `${SITES[0]}/app.html?lang=en`, lien),
    }
    : {
      subject: "Ton abonnement WheelCaller est actif",
      htmlContent: page([
        `Ta formule ${r.formule} est active depuis aujourd'hui. ${r.essai ? "Ton essai gratuit a commencé, tu ne paies rien aujourd'hui." : `Tu as payé ${euros(r.paye, l)}.`}`,
        `${r.essai ? "Premier" : "Prochain"} paiement : ${prix} le ${quand}.`,
        "Tu peux changer de formule ou annuler quand tu veux dans « Mon compte ».",
      ], "Ouvrir WheelCaller", `${SITES[0]}/app.html?lang=fr`, lien),
    };
}

// Email de confirmation et de bienvenue, envoyé seulement une fois la carte enregistrée.
async function bienvenue(user: string, s: Obj, pack: string, paye: number) {
  const r = await sb(`/auth/v1/admin/users/${user}`);
  if (!r.ok) throw new Error(`utilisateur ${r.status}`);
  const u = await r.json();
  const t = await tarif(pack), p = await profil(`id=eq.${user}`), l = langueDe(p);
  const essai = s.status === "trialing";
  if (u.email_confirmed_at) {
    const ok = await envoie(u.email, actif({
      langue: l, formule: t.nom, essai, paye, prix: p?.prochain_montant ?? t.prix, le: p?.prochain_paiement ?? s.items.data[0].current_period_end * 1000,
    }));
    if (!ok) throw new Error("email non parti"); // Stripe renverra l'événement
    return;
  }
  const m = await sb(`/auth/v1/admin/users/${user}`, "PUT", {
    user_metadata: {
      wc_formule: t.nom, wc_essai_fin: essai ? jour(s.trial_end * 1000, l) : "",
      wc_premier: euros(essai && s.metadata.wc_prix_reduit && t.premier_mois ? t.premier_mois : t.prix, l), wc_prix: euros(t.prix, l),
    },
  });
  if (!m.ok) throw new Error(`données email ${m.status}`);
  const e = await sb(`/auth/v1/resend?redirect_to=${encodeURIComponent(SITES[0] + "/app.html")}`, "POST", { type: "signup", email: u.email });
  if (!e.ok && e.status !== 429) throw new Error(`email ${e.status}`); // 429 : déjà envoyé il y a moins d'une minute
}

// Carte déjà vue (essai refusé) ou deux renonciations (abonnement refusé) : règle dans la migration anti_abus.
export function refus(r: Obj) {
  const l = langueDe(r), en = l === "en", somme = r.rembourse ? euros(r.rembourse, l) : "";
  if (r.verdict === "bloque") {
    return en
      ? { subject: "Your WheelCaller subscription could not be opened", htmlContent: page([
        "This account or this card has already been used for two contract withdrawals. A new subscription is no longer possible.",
        somme ? `The ${somme} you just paid are being refunded to the same card.` : "You have not been charged.",
        "If you think this is a mistake, write to us.",
      ]) }
      : { subject: "Ton abonnement WheelCaller n'a pas pu être ouvert", htmlContent: page([
        "Ce compte ou cette carte a déjà servi à deux renonciations. Un nouvel abonnement n'est plus possible.",
        somme ? `Les ${somme} que tu viens de payer te sont remboursés sur la même carte.` : "Rien n'a été prélevé.",
        "Si tu penses que c'est une erreur, écris-nous.",
      ]) };
  }
  return en
    ? { subject: "Your free trial has already been used", htmlContent: page([
      "This card has already been used on WheelCaller, and the free trial is only available once. You have not been charged.",
      "You can still subscribe, without a free trial.",
    ], "Choose my plan", r.lien) }
    : { subject: "Ton essai gratuit a déjà été utilisé", htmlContent: page([
      "Cette carte a déjà servi sur WheelCaller, et l'essai gratuit n'est possible qu'une fois. Rien n'a été prélevé.",
      "Tu peux quand même t'abonner, sans essai gratuit.",
    ], "Choisir ma formule", r.lien) };
}

// Vrai : abonnement arrêté, rien d'autre à faire. Peut être relancé sans risque.
async function carteRefusee(id: string, prevenir: boolean): Promise<boolean> {
  const { s } = await abonnementStripe(id), user = s.metadata?.wc_user, empreinte = s.default_payment_method?.card?.fingerprint;
  if (!user || !empreinte || s.status === "incomplete") return false;
  const verdict = await rpc("carte_controle", { p_user: user, p_abonnement: id, p_empreinte: empreinte, p_essai: !!s.trial_end });
  if (verdict === "ok") return false;
  if (s.status !== "canceled") await stripe("DELETE", `subscriptions/${id}`);
  await synchronise(id);
  const somme = await rembourse(id);
  if (!prevenir) return true;
  const r = await sb(`/auth/v1/admin/users/${user}`);
  if (!r.ok) throw new Error(`utilisateur ${r.status}`);
  const u = await r.json(), langue = langueDe(await profil(`id=eq.${user}`));
  let lien = `${SITES[0]}/app.html?lang=${langue}`;
  if (verdict === "deja_essaye" && !u.email_confirmed_at) {
    // Email pas encore validé : ce lien le valide et connecte, à la place de l'email de bienvenue.
    const g = await sb("/auth/v1/admin/generate_link", "POST", { type: "magiclink", email: u.email, redirect_to: `${SITES[0]}/app.html` });
    if (!g.ok) throw new Error(`lien ${g.status}`);
    lien = (await g.json()).action_link;
  }
  if (!await envoie(u.email, refus({ verdict, langue, rembourse: somme, lien }))) throw new Error("email non parti");
  return true;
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
  // Avant toute ouverture d'accès. L'email part avec la fin de la page de paiement, une seule fois.
  const fini = type === "checkout.session.completed";
  if ((fini || type === "customer.subscription.created") && await carteRefusee(id, fini)) return;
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
        await stripe("POST", `subscriptions/${id}`, { "discounts[0][coupon]": await couponPremierMois(t, langueDe(await profil(`id=eq.${user}`))), "metadata[wc_remise]": 1 }, `remise-${id}`);
        await synchronise(id);
      }
    }
    await bienvenue(user, s, a.pack, o.amount_total ?? 0);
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
      const c = await couponPromo(Number(m.wc_promo_reduction), Number(m.wc_promo_mois), langueDe(await profil(`id=eq.${user}`)));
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
