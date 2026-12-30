// Une fois par heure : email 2 jours avant le premier paiement ou la reprise après une pause,
// et relances des inscriptions sans carte.
import { empreinte, euros, jour, langueDe, type Obj, rpc, SITES } from "../_shared/commun.ts";

const h = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

function page(textes: string[], bouton: string, lien: string, pied = "") {
  return `<div style="background:#0d1f15;padding:32px 16px;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:480px;margin:auto;background:#12291c;border:1px solid #d4a843;border-radius:8px;padding:32px;color:#f4ecd8">
    <div style="font-size:20px;letter-spacing:3px;color:#d4a843;margin-bottom:24px">WHEELCALLER</div>
${textes.map((t) => `    <p style="font-size:16px;line-height:1.6;margin:0 0 16px">${h(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")}</p>`).join("\n")}
    <a href="${h(lien)}" style="display:inline-block;margin-top:8px;background:#d4a843;color:#0d1f15;text-decoration:none;font-weight:bold;padding:14px 28px;border-radius:4px">${h(bouton)}</a>
    <p style="font-size:12px;line-height:1.6;color:#b9b29c;margin:28px 0 0"><a href="mailto:contact@wheelcaller.com" style="color:#b9b29c">contact@wheelcaller.com</a></p>${pied}
  </div>
</div>`;
}

export function message(r: Obj) {
  const l = langueDe(r), quand = jour(r.le, l), prix = euros(r.montant, l), essai = r.type === "essai";
  const lien = `${SITES[0]}/app.html?lang=${l}`;
  if (l === "en") {
    return {
      subject: essai ? `Your WheelCaller free trial ends on ${quand}` : `Your WheelCaller pause ends on ${quand}`,
      htmlContent: page([
        essai
          ? `Your free trial ends on ${quand}. Your ${r.formule} plan starts that day: ${prix} will be charged to your card.`
          : `Your pause ends on ${quand}. Your game screen reopens and your ${r.formule} plan resumes: ${prix} will be charged to your card.`,
        "Don't want to continue? Cancel before that date in “My account”, then “My subscription”: you won't pay anything.",
      ], "Open my account", lien),
    };
  }
  return {
    subject: essai ? `Ton essai WheelCaller se termine le ${quand}` : `Ta pause WheelCaller se termine le ${quand}`,
    htmlContent: page([
      essai
        ? `Ton essai gratuit se termine le ${quand}. Ta formule ${r.formule} démarre ce jour-là : ${prix} seront prélevés sur ta carte.`
        : `Ta pause se termine le ${quand}. Ton écran de jeu rouvre et ta formule ${r.formule} reprend : ${prix} seront prélevés sur ta carte.`,
      "Tu ne veux pas continuer ? Annule avant cette date dans « Mon compte », puis « Mon abonnement » : tu ne paieras rien.",
    ], "Ouvrir mon compte", lien),
  };
}

// n° 1 : part sans accord préalable, donc purement pratique : ni prix, ni offre, ni argument de vente. Ne pas en ajouter.
// Mois offert : texte validé par Simon le 30/12/2026. L'offre finit vraiment à minuit (voir relance_lien).
function texteFr(r: Obj) {
  const suite = r.formule
    ? `Ensuite, la formule ${r.formule} est à ${euros(r.premier_mois ?? r.prix, "fr")} le premier mois payé${r.premier_mois ? `, puis ${euros(r.prix, "fr")} par mois` : ""}.`
    : "Ensuite, tu paies chaque mois la formule que tu as choisie.";
  if (r.essai_jours > 7) {
    return {
      objet: "Ton mois offert sur WheelCaller, aujourd'hui seulement", bouton: "J'active mon mois offert",
      textes: [
        "Bonne nouvelle : aujourd'hui, ton essai passe de 7 jours à **un mois entier**.",
        "Tu as tout WheelCaller pendant un mois, à 0 €. Tu annules quand tu veux.", "L'offre s'arrête ce soir à minuit.",
      ],
      pied: "Ensuite, ta formule est payante. La date et le montant sont affichés avant de valider. ",
    };
  }
  if (r.numero === 1) {
    return {
      objet: "Ton inscription WheelCaller n'est pas terminée", bouton: "Terminer mon inscription", pied: "",
      textes: [
        "Une inscription a été commencée sur WheelCaller avec cette adresse email, et elle n'est pas terminée.",
        "Si c'est bien toi, ce bouton te ramène là où tu t'es arrêté.",
        "Si ce n'est pas toi, ne fais rien.",
      ],
    };
  }
  return {
    objet: "Ton inscription WheelCaller t'attend", bouton: "Reprendre mon inscription", pied: "",
    textes: [
      "Ton inscription sur WheelCaller t'attend toujours, là où tu t'es arrêté.",
      `Les ${r.essai_jours} premiers jours sont gratuits, avec tout l'outil ouvert. ${suite} Si tu annules avant la fin de l'essai, tu ne paies rien.`,
    ],
  };
}

function texteEn(r: Obj) {
  const suite = r.formule
    ? `After that, the ${r.formule} plan is ${euros(r.premier_mois ?? r.prix, "en")} for the first paid month${r.premier_mois ? `, then ${euros(r.prix, "en")} per month` : ""}.`
    : "After that, you pay monthly for the plan you chose.";
  if (r.essai_jours > 7) {
    return {
      objet: "Your free month on WheelCaller, today only", bouton: "Activate my free month",
      textes: [
        "Good news: today, your free trial goes from 7 days to **a full month**.",
        "You get all of WheelCaller for a month, for €0. Cancel whenever you want.", "The offer ends tonight at midnight (Paris time).",
      ],
      pied: "After that, your plan is paid. The date and the amount are shown before you confirm. ",
    };
  }
  if (r.numero === 1) {
    return {
      objet: "Your WheelCaller sign-up isn't finished", bouton: "Finish my sign-up", pied: "",
      textes: [
        "A sign-up was started on WheelCaller with this email address, and it isn't finished.",
        "If it was you, this button takes you back to where you stopped.",
        "If it wasn't you, just ignore this email.",
      ],
    };
  }
  return {
    objet: "Your WheelCaller sign-up is waiting for you", bouton: "Resume my sign-up", pied: "",
    textes: [
      "Your WheelCaller sign-up is still waiting for you, right where you stopped.",
      `The first ${r.essai_jours} days are free, with the full tool open. ${suite} If you cancel before the trial ends, you pay nothing.`,
    ],
  };
}

const PIED = {
  fr: {
    risque: "18+. Jouer comporte des risques.", stop: "Ne plus recevoir ces emails",
    pratique: "Tu reçois cet email parce qu'une inscription a été commencée avec cette adresse.",
    accord: "Tu reçois cet email parce que tu as accepté qu'on te rappelle de terminer ton inscription.",
  },
  en: {
    risque: "18+. Gambling involves risk.", stop: "Stop receiving these emails",
    pratique: "You are receiving this email because a sign-up was started with this address.",
    accord: "You are receiving this email because you agreed to be reminded to finish your sign-up.",
  },
};

// Inscription commencée, carte jamais donnée. Le jeton est après le # : il n'apparaît pas dans les journaux des serveurs.
export function relance(r: Obj, jeton: string) {
  const l = langueDe(r), m = l === "en" ? texteEn(r) : texteFr(r), p = PIED[l];
  return {
    subject: m.objet,
    htmlContent: page(m.textes, m.bouton, `${SITES[0]}/index.html?lang=${l}#reprise=${jeton}`, `
    <p style="font-size:12px;line-height:1.6;color:#b9b29c;margin:8px 0 0">${h(m.pied)}${p.risque}<br>
    ${r.numero === 1 ? p.pratique : p.accord} <a href="${SITES[0]}/index.html?lang=${l}#stop-relances=${jeton}" style="color:#b9b29c">${p.stop}</a></p>`),
  };
}

async function envoie(email: string, m: Obj) {
  const e = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": Deno.env.get("BREVO_API_KEY") ?? "", "Content-Type": "application/json" },
    body: JSON.stringify({ sender: { name: "WheelCaller", email: Deno.env.get("EMAIL_EXPEDITEUR") }, to: [{ email }], ...m }),
  }).catch((x) => ({ ok: false, status: String(x) }));
  if (!e.ok) console.error("email", e.status); // réessayé à l'heure suivante
  return e.ok;
}

export async function handler(req: Request): Promise<Response> {
  const secret = Deno.env.get("RAPPELS_SECRET");
  if (!secret || req.headers.get("x-rappels") !== secret) return new Response("refusé", { status: 401 });
  let envoyes = 0, rates = 0;
  for (const r of await rpc("rappels_a_envoyer")) {
    if (!await envoie(r.email, message(r))) { rates++; continue; }
    await rpc("rappel_fait", { p_user: r.id, p_le: r.le });
    envoyes++;
  }
  for (const r of await rpc("relances_a_envoyer")) {
    const jeton = [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, "0")).join("");
    const p_empreinte = await empreinte(jeton);
    if (!await rpc("relance_notee", { p_user: r.id, p_numero: r.numero, p_empreinte, p_email: r.email, p_jours: r.essai_jours, p_offre_fin: r.offre_fin })) continue;
    if (await envoie(r.email, relance(r, jeton))) envoyes++;
    else { rates++; await rpc("relance_ratee", { p_empreinte }); }
  }
  return Response.json({ envoyes, rates });
}

if (import.meta.main) Deno.serve(handler);
