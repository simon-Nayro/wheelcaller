// Emails envoyés par Brevo : mise en page et envoi.
import type { Obj } from "./commun.ts";

export const h = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export function page(textes: string[], bouton = "", lien = "", pied = "") {
  return `<div style="background:#0d1f15;padding:32px 16px;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:480px;margin:auto;background:#12291c;border:1px solid #d4a843;border-radius:8px;padding:32px;color:#f4ecd8">
    <div style="font-size:20px;letter-spacing:3px;color:#d4a843;margin-bottom:24px">WHEELCALLER</div>
${textes.map((t) => `    <p style="font-size:16px;line-height:1.6;margin:0 0 16px">${h(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")}</p>`).join("\n")}
${bouton && `    <a href="${h(lien)}" style="display:inline-block;margin-top:8px;background:#d4a843;color:#0d1f15;text-decoration:none;font-weight:bold;padding:14px 28px;border-radius:4px">${h(bouton)}</a>`}
    <p style="font-size:12px;line-height:1.6;color:#b9b29c;margin:28px 0 0"><a href="mailto:contact@wheelcaller.com" style="color:#b9b29c">contact@wheelcaller.com</a></p>${pied}
  </div>
</div>`;
}

export async function envoie(email: string, m: Obj) {
  const e = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": Deno.env.get("BREVO_API_KEY") ?? "", "Content-Type": "application/json" },
    body: JSON.stringify({ sender: { name: "WheelCaller", email: Deno.env.get("EMAIL_EXPEDITEUR") }, to: [{ email }], ...m }),
  }).catch((x) => ({ ok: false, status: String(x) }));
  if (!e.ok) console.error("email", e.status); // réessayé à l'heure suivante
  return e.ok;
}
