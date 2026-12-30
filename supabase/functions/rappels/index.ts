// Une fois par heure : email 2 jours avant le premier paiement ou la reprise après une pause,
// et relances des inscriptions sans carte.
import { empreinte, type Obj, rpc, SITES } from "../_shared/commun.ts";

const h = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

const date = (d: string) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });
const euros = (c: number) => (c / 100).toFixed(2).replace(".", ",") + " €";

function page(textes: string[], bouton: string, lien: string, pied = "") {
  return `<div style="background:#0d1f15;padding:32px 16px;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:480px;margin:auto;background:#12291c;border:1px solid #d4a843;border-radius:8px;padding:32px;color:#f4ecd8">
    <div style="font-size:20px;letter-spacing:3px;color:#d4a843;margin-bottom:24px">WHEELCALLER</div>
${textes.map((t) => `    <p style="font-size:16px;line-height:1.6;margin:0 0 16px">${h(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")}</p>`).join("\n")}
    <a href="${h(lien)}" style="display:inline-block;margin-top:8px;background:#d4a843;color:#0d1f15;text-decoration:none;font-weight:bold;padding:14px 28px;border-radius:4px">${h(bouton)}</a>${pied}
  </div>
</div>`;
}

export function message(r: Obj) {
  const jour = date(r.le), prix = euros(r.montant);
  const essai = r.type === "essai";
  const texte = essai
    ? `Ton essai gratuit se termine le ${jour}. Ta formule ${r.formule} démarre ce jour-là : ${prix} seront prélevés sur ta carte.`
    : `Ta pause se termine le ${jour}. Ton écran de jeu rouvre et ta formule ${r.formule} reprend : ${prix} seront prélevés sur ta carte.`;
  return {
    subject: essai ? `Ton essai WheelCaller se termine le ${jour}` : `Ta pause WheelCaller se termine le ${jour}`,
    htmlContent: page([
      texte, "Tu ne veux pas continuer ? Annule avant cette date dans « Mon compte », puis « Mon abonnement » : tu ne paieras rien.",
    ], "Ouvrir mon compte", `${SITES[0]}/app.html`),
  };
}

// Inscription commencée, carte jamais donnée. Le jeton est après le # : il n'apparaît pas dans les journaux des serveurs.
export function relance(r: Obj, jeton: string) {
  const suite = r.formule
    ? `Ensuite, la formule ${r.formule} est à ${euros(r.premier_mois ?? r.prix)} le premier mois payé${r.premier_mois ? `, puis ${euros(r.prix)} par mois` : ""}.`
    : "Ensuite, tu paies chaque mois la formule que tu as choisie.";
  const m = r.essai_jours > 7
    // Texte validé par Simon le 30/12/2026. L'offre finit vraiment à minuit (voir relance_lien).
    ? {
      objet: "Ton mois offert sur WheelCaller, aujourd'hui seulement", bouton: "J'active mon mois offert",
      textes: [
        "Bonne nouvelle : aujourd'hui, ton essai passe de 7 jours à **un mois entier**.",
        "Tu as tout WheelCaller pendant un mois, à 0 €. Tu annules quand tu veux.", "L'offre s'arrête ce soir à minuit.",
      ],
      pied: "Ensuite, ta formule est payante. La date et le montant sont affichés avant de valider. ",
    }
    : r.numero === 1
    ? {
      // Part sans accord préalable : purement pratique, ni prix, ni offre, ni argument de vente. Ne pas en ajouter.
      objet: "Ton inscription WheelCaller n'est pas terminée", bouton: "Terminer mon inscription", pied: "",
      textes: [
        "Une inscription a été commencée sur WheelCaller avec cette adresse email, et elle n'est pas terminée.",
        "Si c'est bien toi, ce bouton te ramène là où tu t'es arrêté.",
        "Si ce n'est pas toi, ne fais rien.",
      ],
    }
    : {
      objet: "Ton inscription WheelCaller t'attend", bouton: "Reprendre mon inscription", pied: "",
      textes: [
        "Ton inscription sur WheelCaller t'attend toujours, là où tu t'es arrêté.",
        `Les ${r.essai_jours} premiers jours sont gratuits, avec tout l'outil ouvert. ${suite} Si tu annules avant la fin de l'essai, tu ne paies rien.`,
      ],
    };
  return {
    subject: m.objet,
    htmlContent: page(m.textes, m.bouton, `${SITES[0]}/index.html#reprise=${jeton}`, `
    <p style="font-size:12px;line-height:1.6;color:#b9b29c;margin:28px 0 0">${h(m.pied)}18+. Jouer comporte des risques.<br>
    ${r.numero === 1 ? "Tu reçois cet email parce qu'une inscription a été commencée avec cette adresse." : "Tu reçois cet email parce que tu as accepté qu'on te rappelle de terminer ton inscription."} <a href="${SITES[0]}/index.html#stop-relances=${jeton}" style="color:#b9b29c">Ne plus recevoir ces emails</a></p>`),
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
