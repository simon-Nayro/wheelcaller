// « Mon abonnement » : démarrer, changer de formule, annuler, pause d'un mois, carte.
import {
  abonnementStripe, couponPremierMois, ErreurStripe, langueDe, lienRelance, lire, noteCgv, noteLangue, type Obj, paiement, prix, profil, Refus, rpc, SB,
  service, site, stripe, synchronise, tarif, VIVANT,
} from "../_shared/commun.ts";
import { finisRenonciation } from "../_shared/renonciation.ts";

// Même jour le mois suivant, en suivant le jour d'origine (31 janvier, 28 février, 31 mars).
export function moisSuivant(s: number, ancre: number) {
  const d = new Date(s * 1000);
  const jour = new Date(ancre * 1000).getUTCDate();
  const dernier = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 0)).getUTCDate();
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, Math.min(jour, dernier), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()) / 1000;
}

const SANS_PAUSE = { pause_collection: "", "metadata[wc_pause_debut]": "", "metadata[wc_pause_fin]": "" };
const SANS_ATTENTE = { "metadata[wc_pack_actuel]": "", "metadata[wc_pack_jusqua]": "" };

export const handler = service(async (req, c: Obj) => {
  const r = await fetch(`${SB}/auth/v1/user`, {
    headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY")!, Authorization: req.headers.get("authorization") ?? "" },
  });
  if (!r.ok) throw new Refus("connexion");
  const p = await profil(`id=eq.${(await r.json()).id}`);
  if (!p) throw new Refus("connexion");

  await noteLangue(p, c.langue);
  if (c.action === "langue") return { ok: true }; // le joueur a changé la langue du site
  if (c.action === "demarrer") {
    await noteCgv(p, c.cgv_texte);
    const lien = await lienRelance(c.jeton);
    return { url: await paiement(p, c.pack, c.code, site(req), lien?.user === p.id ? lien?.essai_jours : undefined, true) };
  }
  // Avant le contrôle suivant : le droit de renoncer reste ouvert même si l'abonnement est déjà annulé.
  if (c.action === "renoncer") {
    const r = await rpc("renonciation_demande", { p_user: p.id, p_nom: String(c.nom ?? "") });
    if (!r) throw new Refus("renonciation_impossible");
    if (r.abonnement) {
      try {
        await finisRenonciation(r);
      } catch (e) {
        console.error("renonciation", r.abonnement, e);
        // Déjà arrêté : la demande est gardée, « rappels » finit le remboursement et l'accusé.
        if ((await profil(`id=eq.${p.id}`))?.statut !== "parti") throw e;
      }
    }
    return { ok: true };
  }
  if (!VIVANT.includes(p.statut)) throw new Refus("pas_abonne");

  const id = p.stripe_subscription_id;
  const { s } = await abonnementStripe(id);
  const a = lire(s);
  const maintenant = Date.now() / 1000;
  const pauseCommencee = a.statut === "pause" && maintenant >= Number(s.metadata.wc_pause_debut);
  const modifie = (x: Record<string, unknown>) => stripe("POST", `subscriptions/${id}`, x);
  if (a.statut === "parti") {
    await synchronise(id);
    throw new Refus("pas_abonne");
  }

  switch (c.action) {
    case "changer": {
      if (a.statut === "impaye") throw new Refus("paiement_a_regler");
      const t = await tarif(c.pack);
      if (t.pack === (a.pack_suivant ?? a.pack)) throw new Refus("meme_formule");
      const base = { "items[0][id]": a._article, "items[0][price]": await prix(t), proration_behavior: "none" };
      if (a.statut === "essai") {
        await modifie({ ...base, ...SANS_ATTENTE, ...(s.metadata.wc_prix_reduit && t.premier_mois ? { "discounts[0][coupon]": await couponPremierMois(t, langueDe(p)), "metadata[wc_remise]": 1 } : {}) });
      } else if (t.pack === a.pack) {
        await modifie({ ...base, ...SANS_ATTENTE }); // il revient à sa formule actuelle
      } else {
        await modifie({ ...base, "metadata[wc_pack_actuel]": a.pack, "metadata[wc_pack_jusqua]": a._fin });
      }
      break;
    }
    case "annuler":
      // Rien de payé pour la période en cours : arrêt immédiat. Sinon, à la fin de la période (ou de l'essai).
      if (a.statut === "impaye" || pauseCommencee) await stripe("DELETE", `subscriptions/${id}`);
      else await modifie({ cancel_at_period_end: true, ...(a.statut === "pause" ? SANS_PAUSE : {}) });
      break;
    case "reprendre":
      if (!a.annule) throw new Refus("pas_annule");
      await modifie({ cancel_at_period_end: false });
      break;
    case "pause": {
      if (a.statut !== "abonne") throw new Refus("pause_impossible");
      const fin = moisSuivant(a._fin, s.billing_cycle_anchor);
      // La facture du mois de pause est annulée ; Stripe reprend une heure avant la suivante.
      await modifie({
        ...(a.annule ? { cancel_at_period_end: false } : {}),
        "pause_collection[behavior]": "void", "pause_collection[resumes_at]": fin - 3600,
        "metadata[wc_pause_debut]": a._fin, "metadata[wc_pause_fin]": fin,
      });
      break;
    }
    case "arreter_pause":
      if (a.statut !== "pause") throw new Refus("pas_en_pause");
      // Pause commencée : le jeu rouvre et un nouveau mois est payé aujourd'hui.
      await modifie({
        ...SANS_PAUSE,
        ...(pauseCommencee ? { billing_cycle_anchor: "now", proration_behavior: "none", payment_behavior: "error_if_incomplete" } : {}),
      }).catch((e) => {
        throw e instanceof ErreurStripe && e.status === 402 ? new Refus("carte_refusee") : e;
      });
      break;
    case "carte": {
      if (a.statut === "impaye") {
        const f = (await stripe("GET", "invoices", { subscription: id, status: "open", limit: 1 })).data[0];
        if (f?.hosted_invoice_url) return { url: f.hosted_invoice_url };
      }
      return {
        url: (await stripe("POST", "billing_portal/sessions", {
          customer: p.stripe_customer_id, locale: langueDe(p), return_url: `${site(req)}/app.html`, "flow_data[type]": "payment_method_update",
        })).url,
      };
    }
    default:
      throw new Refus("action_inconnue");
  }
  await synchronise(id);
  return { ok: true };
});

if (import.meta.main) Deno.serve(handler);
