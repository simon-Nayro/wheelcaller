// Robot lobby : lit chaque minute les derniers tirages de l'API publique LiveCasinoData
// (CC BY 4.0, mention de la source obligatoire) et les enregistre dans `spins`.
// Secret : COLLECT_SECRET. À déployer sans vérification JWT : l'appel vient de pg_cron.
const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SECRET = Deno.env.get("COLLECT_SECRET") ?? "";
const SOURCE = Deno.env.get("LOBBY_API") ?? "https://livecasinodata.com/api/v1";
const MAX_PAGES = 5; // 50 tirages, puis jusqu'à 4 pages de 500 pour rattraper une coupure (plus d'un jour)

type Table = { id: number; slug: string; last_spin_at: string | null };
type Spin = { spun_at: string; number: number; multiplier: number | null };

const db = (path: string, method = "GET", body?: unknown) =>
  fetch(`${URL_}/rest/v1/${path}`, {
    method,
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

// Un tirage illisible est ignoré, jamais deviné.
export function parseRounds(rounds: unknown): Spin[] {
  if (!Array.isArray(rounds)) throw new Error("format inattendu");
  const spins = rounds.flatMap((r) =>
    /^\d{1,2}$/.test(String(r?.result)) && Number(r.result) <= 36 && !Number.isNaN(Date.parse(r?.created_at))
      ? [{
        spun_at: r.created_at,
        number: Number(r.result),
        multiplier: Number.isInteger(r.multiplier) && r.multiplier > 1 ? r.multiplier : null,
      }]
      : []
  );
  if (rounds.length && !spins.length) throw new Error("aucun numéro lisible");
  return spins;
}

async function readTable(t: Table): Promise<number> {
  const since = t.last_spin_at ? Date.parse(t.last_spin_at) : null;
  const spins: Spin[] = [];
  let before = "";
  for (let page = 0; page < MAX_PAGES; page++) {
    const r = await fetch(
      `${SOURCE}/games/${t.slug}/rounds${before && `?limit=500&before=${encodeURIComponent(before)}`}`,
      { signal: AbortSignal.timeout(10_000) },
    );
    if (!r.ok) throw new Error(`source ${r.status}`);
    const data = await r.json();
    const batch = parseRounds(data.rounds);
    spins.push(...batch);
    // Premier passage : une page suffit. Ensuite, on remonte jusqu'au dernier tirage connu.
    if (since === null || !batch.length || !data.next_before || data.next_before === before) break;
    if (Math.min(...batch.map((s) => Date.parse(s.spun_at))) <= since) break;
    before = data.next_before;
  }
  const r = await db("rpc/ingest_spins", "POST", { p_table: t.id, p_rounds: spins });
  if (!r.ok) throw new Error(`base ${r.status}`);
  return await r.json();
}

export async function handler(req: Request): Promise<Response> {
  if (!SECRET || req.headers.get("x-collect-secret") !== SECRET) return new Response("refusé", { status: 401 });

  const r = await db("roulette_tables?active=is.true&select=id,slug,last_spin_at&order=id");
  if (!r.ok) return new Response("base", { status: 500 });
  const tables: Table[] = await r.json();

  const result: Record<string, number | string> = {};
  await Promise.all(tables.map(async (t) => {
    try {
      result[t.slug] = await readTable(t);
    } catch (e) { // une table en panne n'arrête pas les autres
      const message = String(e instanceof Error ? e.message : e).slice(0, 200);
      result[t.slug] = message;
      console.error(t.slug, message);
      await db(`roulette_tables?id=eq.${t.id}`, "PATCH", { last_error: message }).catch(() => {});
    }
  }));
  return Response.json(result);
}

if (import.meta.main) Deno.serve(handler);
