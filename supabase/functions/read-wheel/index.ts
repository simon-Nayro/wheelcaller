// Lit les numéros sur une image de la table. La clé Claude reste côté serveur.
// Secrets : ANTHROPIC_API_KEY (obligatoire), CLAUDE_MODEL et CAMERA_MAX_PER_DAY (facultatifs).
import Anthropic from "npm:@anthropic-ai/sdk@^1.25.0";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MODEL = Deno.env.get("CLAUDE_MODEL") ?? "claude-sonnet-4-6";
const MAX_PER_DAY = Number(Deno.env.get("CAMERA_MAX_PER_DAY") ?? 1500);
const MAX_IMAGE = 2_000_000; // caractères base64

const PROMPT = `You are analyzing an Evolution Gaming live roulette screen.
Look at the recent results panel (usually a horizontal row of colored circles/numbers at the top or side of the screen).
List ALL visible winning numbers from the MOST RECENT to the OLDEST, separated by commas.
Include up to 15 numbers maximum.
Reply with ONLY the numbers separated by commas, nothing else.
Example: 17,3,25,0,12,8,36,14,2,19
If you can only see 1 number, reply with just that number.`;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

export function parseNumbers(raw: string): number[] {
  if (!/^\s*\d{1,2}(\s*,\s*\d{1,2})*\s*,?\s*$/.test(raw)) return [];
  return raw.split(",").filter((s) => s.trim()).map(Number).filter((n) => n <= 36).slice(0, 15);
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json(405, { error: "method" });

  const who = await fetch(`${URL_}/auth/v1/user`, {
    headers: { apikey: SERVICE, Authorization: req.headers.get("Authorization") ?? "" },
  });
  if (!who.ok) return json(401, { error: "auth" });
  const { id } = await who.json();

  let image: unknown;
  try {
    ({ image } = await req.json());
  } catch {
    return json(400, { error: "image" });
  }
  if (typeof image !== "string" || !image || image.length > MAX_IMAGE) return json(400, { error: "image" });

  const quota = await fetch(`${URL_}/rest/v1/rpc/camera_take`, {
    method: "POST",
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_user: id, p_max: MAX_PER_DAY }),
  });
  if (!quota.ok) return json(500, { error: "quota" });
  const verdict = await quota.json();
  if (verdict === "pack") return json(403, { error: "pack" });
  if (verdict !== "ok") return json(429, { error: "limit" });

  try {
    const claude = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY"), timeout: 20_000, maxRetries: 1 });
    const msg = await claude.messages.create({
      model: MODEL,
      max_tokens: 100,
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
          { type: "text", text: PROMPT },
        ],
      }],
    });
    const text = msg.content.find((b) => b.type === "text");
    return json(200, { numbers: parseNumbers(text?.type === "text" ? text.text : "") });
  } catch (e) {
    console.error("claude", e instanceof Anthropic.APIError ? e.status : e);
    return json(502, { error: "lecture" });
  }
}

if (import.meta.main) Deno.serve(handler);
