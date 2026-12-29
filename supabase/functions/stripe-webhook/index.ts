// Seul endroit qui donne ou retire un pack payant, après vérification de la signature Stripe.
// Secrets : STRIPE_WEBHOOK_SECRET, STRIPE_SECRET_KEY (clé restreinte, lecture des Checkout Sessions).
const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const PACKS: Record<string, string> = {
  price_1TU7QrJFY5pNVb1ZcNyerWwO: "starter",
  price_1TU7RWJFY5pNVb1ZGugPsWZz: "pro",
  price_1TU7S2JFY5pNVb1ZLl4VhhvE: "elite",
  price_1TU7SVJFY5pNVb1Zy2TOHYry: "vip",
};
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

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

async function rpc(name: string, args: unknown) {
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!r.ok) throw new Error(`${name} ${r.status}`);
}

export async function handler(req: Request): Promise<Response> {
  const body = await req.text();
  if (!await validSignature(body, req.headers.get("stripe-signature") ?? "", Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "")) {
    return new Response("signature", { status: 400 });
  }
  const event = JSON.parse(body);
  const o = event.data.object;
  try {
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      if (o.payment_status === "unpaid") return new Response("en attente");
      const r = await fetch(`https://api.stripe.com/v1/checkout/sessions/${o.id}/line_items?limit=10`, {
        headers: { Authorization: `Bearer ${Deno.env.get("STRIPE_SECRET_KEY")}` },
      });
      if (!r.ok) throw new Error(`stripe ${r.status}`);
      const pack = (await r.json()).data.map((l: { price?: { id: string } }) => PACKS[l.price?.id ?? ""]).find(Boolean);
      if (!pack) return new Response("autre produit"); // un autre produit du même compte Stripe
      await rpc("stripe_paid", {
        p_user: UUID.test(o.client_reference_id ?? "") ? o.client_reference_id : null,
        p_email: o.customer_details?.email ?? o.customer_email ?? null,
        p_pack: pack,
        p_customer: o.customer ?? null,
        p_subscription: o.subscription ?? null,
      });
    } else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      const pack = PACKS[o.items?.data?.[0]?.price?.id ?? ""];
      if (!pack) return new Response("autre produit");
      // past_due : Stripe relance encore le paiement, on ne coupe pas tout de suite.
      const active = event.type.endsWith("updated") && ["active", "trialing", "past_due"].includes(o.status);
      await rpc("stripe_subscription_changed", { p_subscription: o.id, p_pack: active ? pack : "free" });
    }
  } catch (e) {
    console.error(event.type, e);
    return new Response("erreur", { status: 500 }); // Stripe renverra l'événement
  }
  return new Response("ok");
}

if (import.meta.main) Deno.serve(handler);
