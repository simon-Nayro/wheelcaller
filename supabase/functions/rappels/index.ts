// Une fois par heure : email 2 jours avant le premier paiement ou la reprise après une pause.
import { type Obj, rpc, SITES } from "../_shared/commun.ts";

const h = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export function message(r: Obj) {
  const jour = new Date(r.le).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });
  const prix = (r.montant / 100).toFixed(2).replace(".", ",") + " €";
  const essai = r.type === "essai";
  const texte = essai
    ? `Ton essai gratuit se termine le ${jour}. Ta formule ${r.formule} démarre ce jour-là : ${prix} seront prélevés sur ta carte.`
    : `Ta pause se termine le ${jour}. Ton écran de jeu rouvre et ta formule ${r.formule} reprend : ${prix} seront prélevés sur ta carte.`;
  return {
    subject: essai ? `Ton essai WheelCaller se termine le ${jour}` : `Ta pause WheelCaller se termine le ${jour}`,
    htmlContent: `<div style="background:#0d1f15;padding:32px 16px;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:480px;margin:auto;background:#12291c;border:1px solid #d4a843;border-radius:8px;padding:32px;color:#f4ecd8">
    <div style="font-size:20px;letter-spacing:3px;color:#d4a843;margin-bottom:24px">WHEELCALLER</div>
    <p style="font-size:16px;line-height:1.6;margin:0 0 16px">${h(texte)}</p>
    <p style="font-size:16px;line-height:1.6;margin:0 0 24px">Tu ne veux pas continuer ? Annule avant cette date dans « Mon compte », puis « Mon abonnement » : tu ne paieras rien.</p>
    <a href="${SITES[0]}/app.html" style="display:inline-block;background:#d4a843;color:#0d1f15;text-decoration:none;font-weight:bold;padding:14px 28px;border-radius:4px">Ouvrir mon compte</a>
  </div>
</div>`,
  };
}

export async function handler(req: Request): Promise<Response> {
  const secret = Deno.env.get("RAPPELS_SECRET");
  if (!secret || req.headers.get("x-rappels") !== secret) return new Response("refusé", { status: 401 });
  let envoyes = 0, rates = 0;
  for (const r of await rpc("rappels_a_envoyer")) {
    const e = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": Deno.env.get("BREVO_API_KEY") ?? "", "Content-Type": "application/json" },
      body: JSON.stringify({ sender: { name: "WheelCaller", email: Deno.env.get("EMAIL_EXPEDITEUR") }, to: [{ email: r.email }], ...message(r) }),
    });
    if (!e.ok) { console.error("rappel", r.id, e.status); rates++; continue; } // réessayé à l'heure suivante
    await rpc("rappel_fait", { p_user: r.id, p_le: r.le });
    envoyes++;
  }
  return Response.json({ envoyes, rates });
}

if (import.meta.main) Deno.serve(handler);
