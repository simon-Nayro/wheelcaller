// Renonciation sous 14 jours : arrêt immédiat, remboursement de tout ce qui a été payé, accusé par email.
// Peut être relancée sans risque : rien n'est remboursé deux fois.
import { ErreurStripe, euros, langueDe, type Obj, rpc, stripe, synchronise } from "./commun.ts";
import { envoie, page } from "./email.ts";

// Contenu exigé : la demande elle-même, avec la date et l'heure d'envoi (Code de la consommation, D221-5).
export function accuse(r: Obj, rembourse: number) {
  const l = langueDe(r), en = l === "en";
  const date = (d: string, heure = false) =>
    new Date(d).toLocaleString(en ? "en-GB" : "fr-FR", { dateStyle: "long", ...(heure ? { timeStyle: "short" } : {}), timeZone: "Europe/Paris" });
  const somme = euros(rembourse, l), quand = date(r.demande_le, true), debut = date(r.souscrit_le);
  return en
    ? {
      subject: "We have received your withdrawal request",
      htmlContent: page([
        `We received your request on ${quand} (Paris time).`,
        `**Your request:** I withdraw from my WheelCaller contract, ${r.formule} plan, started on ${debut}. Name: ${r.nom}. Email: ${r.email}.`,
        "Your access is now closed and your subscription is stopped.",
        rembourse ? `We are refunding everything you paid, **${somme}**, to the same card, within 14 days at most.` : "You had not paid anything, so there is nothing to refund. Nothing will be charged.",
      ]),
    }
    : {
      subject: "Ta demande de renonciation est bien reçue",
      htmlContent: page([
        `Nous avons reçu ta demande le ${quand} (heure de Paris).`,
        `**Ta demande :** je renonce à mon contrat WheelCaller, formule ${r.formule}, souscrit le ${debut}. Nom : ${r.nom}. Email : ${r.email}.`,
        "Ton accès est fermé et ton abonnement est arrêté.",
        rembourse ? `Nous te remboursons tout ce que tu as payé, soit **${somme}**, sur la même carte, sous 14 jours au plus.` : "Tu n'avais rien payé : il n'y a rien à rembourser, et rien ne sera prélevé.",
      ]),
    };
}

export async function rembourse(id: string) {
  let total = 0;
  for (const f of (await stripe("GET", "invoices", { subscription: id, limit: 100 })).data) {
    if (f.status === "open") await stripe("POST", `invoices/${f.id}/void`); // facture refusée : plus rien à payer
    if (f.status !== "paid" || !f.amount_paid) continue;
    for (const x of (await stripe("GET", "invoice_payments", { invoice: f.id, status: "paid" })).data) {
      const pi = x.payment.payment_intent;
      await stripe("POST", "refunds", { payment_intent: pi, reason: "requested_by_customer" }, `renonce-${pi}`).catch((e) => {
        if (!(e instanceof ErreurStripe && e.code === "charge_already_refunded")) throw e;
      });
    }
    total += f.amount_paid;
  }
  return total;
}

// r : ligne réservée par renonciation_demande ou renonciation_prend. Renvoie vrai si l'accusé est parti.
export async function finisRenonciation(r: Obj): Promise<boolean> {
  const id = r.abonnement;
  let total: number | null = r.termine_le ? r.rembourse : null, parti = false;
  try {
    if (total === null) {
      if ((await stripe("GET", `subscriptions/${id}`)).status !== "canceled") await stripe("DELETE", `subscriptions/${id}`);
      await synchronise(id); // l'accès se ferme d'abord
      total = await rembourse(id);
    }
    parti = await envoie(r.email, accuse(r, total!));
  } finally {
    await rpc("renonciation_note", { p_abonnement: id, p_rembourse: total, p_accuse: parti });
  }
  return parti;
}
