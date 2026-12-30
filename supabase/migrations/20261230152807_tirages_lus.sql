-- Tirages lus à l'écran par les joueurs qui ont donné leur accord, et leurs multiplicateurs.
-- Rien ne relie un tirage à un joueur : ni compte, ni email, seulement un identifiant de partie tiré au hasard.
-- À installer après 20261230131631_relances. N'efface et ne modifie aucune donnée existante.
begin;

-- Accord du joueur. null = pas d'accord. stats_accord_texte : version du texte accepté.
alter table public.profiles
  add column stats_accord_le    timestamptz,
  add column stats_accord_texte text;

create function public.stats_accord(p_oui boolean, p_texte text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  p_texte := left(nullif(trim(p_texte), ''), 40);
  -- Un accord sans la version du texte accepté ne prouve rien.
  if auth.uid() is null or (p_oui and p_texte is null) then return false; end if;
  -- Un nouveau texte est un nouvel accord : la date repart d'aujourd'hui.
  update public.profiles set
    stats_accord_le = case when p_oui then case when stats_accord_texte = p_texte then coalesce(stats_accord_le, now()) else now() end end,
    stats_accord_texte = case when p_oui then p_texte end
  where id = auth.uid();
  return found and coalesce(p_oui, false);
end $$;

create function private.couleur(n int) returns text
language sql immutable set search_path = '' as $$
  select case when n = 0 then 'V' when n in (1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36) then 'R' when n between 1 and 36 then 'N' end;
$$;

create table private.tirages (
  id          bigint generated always as identity primary key,
  le          timestamptz not null,           -- heure du serveur
  table_jeu   text not null check (table_jeu in ('speed','lightning','xxxtreme','immersive','gold','prive')),
  table_sure  boolean not null,               -- reconnue à l'écran ; sinon, choisie par le joueur
  numero      smallint check (numero between 0 and 36),   -- null : tirage raté par la lecture
  suite       smallint[],                     -- ce numéro et les 7 d'avant : la signature du tirage
  serie       smallint,                       -- combien de fois de suite la même couleur (ou le zéro), ce tirage compris
  multis      jsonb,                          -- [[numéro, valeur ou null], …] ; null : tour sans multiplicateur lu
  ecart_s     smallint,                       -- secondes depuis le tirage d'avant
  partie      uuid not null,
  service     uuid not null,                  -- change quand le joueur signale un nouveau croupier
  essai       boolean not null                -- lu depuis une adresse de test (vidéos comprises) : à part des vrais
);
-- Deux joueurs devant la même table voient le même tirage : il ne compte qu'une fois.
create unique index tirages_suite_key on private.tirages (essai, suite) where suite is not null;
create index tirages_le_idx on private.tirages (table_jeu, le);
create index tirages_partie_idx on private.tirages (partie) where not table_sure;
alter table private.tirages enable row level security;
revoke all on private.tirages from public, anon, authenticated;

-- Nombre d'envois d'un joueur dans l'heure, arrondi à l'heure : rien qui permette de le rapprocher d'un tirage.
create table private.tirages_debit (
  user_id uuid primary key references auth.users(id) on delete cascade,
  heure   timestamptz not null,
  n       int not null
);
alter table private.tirages_debit enable row level security;
revoke all on private.tirages_debit from public, anon, authenticated;

create function private.multis_valides(m jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare x jsonb;
begin
  if jsonb_typeof(m) <> 'array' or jsonb_array_length(m) not between 1 and 20 then return false; end if;
  for x in select * from jsonb_array_elements(m) loop
    if jsonb_typeof(x) <> 'array' or jsonb_array_length(x) <> 2 or jsonb_typeof(x->0) <> 'number' or jsonb_typeof(x->1) not in ('number','null') then return false; end if;
    if (x->>0)::numeric not between 0 and 36 or (x->>0)::numeric % 1 <> 0 then return false; end if;
    if (x->>1)::numeric not between 50 and 2000 or (x->>1)::numeric % 50 <> 0 then return false; end if;
  end loop;
  return (select count(distinct y->>0) from jsonb_array_elements(m) y) = jsonb_array_length(m);
end $$;

-- p_tirages : [{n, suite:[8 numéros, le plus récent d'abord] ou null, m, il_y_a: secondes, ecart: secondes}], 12 au plus, du plus ancien au plus récent.
-- Renvoie le nombre de tirages acceptés ; -1 sans accord ou sans accès : le site arrête alors d'envoyer.
create function public.tirages_lus(p_partie uuid, p_service uuid, p_table text, p_table_sure boolean, p_essai boolean, p_tirages jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare
  t jsonb; s smallint[]; m jsonb; v_n int; v_c text; v_serie int; v_avant int; v_le timestamptz; v_appels int; ok int := 0;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.stats_accord_le is not null and private.a_acces(p)) then return -1; end if;
  p_essai := coalesce(p_essai, true);
  if p_partie is null or p_service is null or p_table is null or p_table not in ('speed','lightning','xxxtreme','immersive','gold','prive')
    or jsonb_typeof(p_tirages) is distinct from 'array' or jsonb_array_length(p_tirages) not between 1 and 12 then return 0; end if;
  insert into private.tirages_debit as d (user_id, heure, n) values (auth.uid(), date_trunc('hour', now()), 1)
  on conflict (user_id) do update set n = case when d.heure = excluded.heure then d.n + 1 else 1 end, heure = excluded.heure
  returning n into v_appels;
  if v_appels > 300 then return 0; end if;

  -- Table reconnue après coup : les tirages précédents de la même partie sont les siens.
  if p_table_sure then
    update private.tirages set table_jeu = p_table, table_sure = true where partie = p_partie and not table_sure and essai = p_essai;
  end if;

  for t in select * from jsonb_array_elements(p_tirages) loop
    continue when jsonb_typeof(t) <> 'object';
    v_n := case when jsonb_typeof(t->'n') = 'number' and (t->>'n') ~ '^\d{1,2}$' and (t->>'n')::int <= 36 then (t->>'n')::int end;
    continue when v_n is null and jsonb_typeof(t->'n') is distinct from 'null';
    s := null; m := null; v_serie := null;
    if v_n is not null and jsonb_typeof(t->'suite') = 'array' and jsonb_array_length(t->'suite') = 8
      and not exists (select 1 from jsonb_array_elements_text(t->'suite') x where x is null or x !~ '^\d{1,2}$' or x::int > 36) then
      s := array(select x::smallint from jsonb_array_elements_text(t->'suite') with ordinality o(x, i) order by i);
      if s[1] <> v_n then s := null; end if;
    end if;
    -- Un numéro sans signature pourrait être compté deux fois : il n'est pas gardé. Un tirage raté l'est, comme un trou.
    continue when v_n is not null and s is null;
    if jsonb_typeof(t->'m') = 'array' and p_table in ('lightning','xxxtreme') and private.multis_valides(t->'m') then m := t->'m'; end if;
    v_le := now() - make_interval(secs => case when jsonb_typeof(t->'il_y_a') = 'number' then least(greatest((t->>'il_y_a')::numeric, 0), 600)::float8 else 0 end);

    if s is not null then
      v_c := private.couleur(v_n); v_serie := 1;
      while v_serie < 8 and private.couleur(s[v_serie + 1]) = v_c loop v_serie := v_serie + 1; end loop;
      -- Toute la signature est de la même couleur : la série a commencé avant, le tirage précédent dit où elle en était.
      if v_serie = 8 then
        select x.serie into v_avant from private.tirages x
        where x.essai = p_essai and x.table_jeu = p_table and x.le > v_le - interval '15 minutes' and x.suite[1:7] = s[2:8] order by x.le desc limit 1;
        v_serie := greatest(8, least(coalesce(v_avant, 0) + 1, 200));
      end if;
    end if;

    insert into private.tirages as a (le, table_jeu, table_sure, numero, suite, serie, multis, ecart_s, partie, service, essai)
    values (v_le, p_table, coalesce(p_table_sure, false), v_n, s, v_serie, m,
      case when jsonb_typeof(t->'ecart') = 'number' and (t->>'ecart')::numeric between 1 and 600 then (t->>'ecart')::numeric::smallint end, p_partie, p_service, coalesce(p_essai, true))
    on conflict (essai, suite) where suite is not null do update set
      multis = coalesce(a.multis, excluded.multis),
      table_jeu = case when excluded.table_sure and not a.table_sure then excluded.table_jeu else a.table_jeu end,
      table_sure = a.table_sure or excluded.table_sure;
    ok := ok + 1;
  end loop;
  return ok;
end $$;

-- Tout ce qu'il faut pour l'analyse, déjà compté. Aucun tirage isolé, aucun joueur. p_essai : les données de test, ou les vraies.
create function public.admin_tirages(p_essai boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admin requis' using errcode = '42501'; end if;
  return (with b as materialized (
    select t.*, private.couleur(numero) as c, private.couleur(suite[2]) as c2, le at time zone 'Europe/Paris' as ici
    from private.tirages t where essai = p_essai
  ), n as (select * from b where numero is not null),
  -- r : même couleur que le tirage d'avant ; rn : tirages où la question se pose (celui d'avant n'est pas un zéro).
  g as (
    select table_jeu, extract(hour from ici)::int as heure, extract(isodow from ici)::int as jour, count(*) as n,
      count(*) filter (where c = 'R') as rouge, count(*) filter (where c = 'N') as noir, count(*) filter (where c = 'V') as zero,
      count(*) filter (where c2 <> 'V') as rn, count(*) filter (where c2 <> 'V' and c = c2) as r,
      count(*) filter (where c <> 'V' and serie = 10) as s10, count(*) filter (where c <> 'V' and serie = 15) as s15,
      count(*) filter (where c = 'V' and serie = 3) as z3
    from n group by 1, 2, 3
  ), s as (
    select table_jeu, service, min(le) as debut, max(le) as fin, count(*) as n, count(*) filter (where c = 'R') as rouge, count(*) filter (where c = 'N') as noir,
      count(*) filter (where c = 'V') as zero, count(*) filter (where c2 <> 'V') as rn, count(*) filter (where c2 <> 'V' and c = c2) as r
    from n group by 1, 2 having count(*) >= 20
  ), d as (
    -- Par jour et par tranche de 4 heures : une vraie habitude se répète d'un jour à l'autre.
    select table_jeu, ici::date as date, (extract(hour from ici)::int / 4) * 4 as de, count(*) as n, count(*) filter (where c = 'R') as rouge,
      count(*) filter (where c = 'N') as noir, count(*) filter (where c = 'V') as zero, count(*) filter (where c2 <> 'V') as rn, count(*) filter (where c2 <> 'V' and c = c2) as r
    from n where le > now() - interval '90 days' group by 1, 2, 3 having count(*) >= 20
  ), mu as (
    select b.table_jeu, b.le, b.numero, (x->>0)::int as k, (x->>1)::int as v from b, jsonb_array_elements(b.multis) x where b.numero is not null
  ), nk as (select table_jeu, numero as k, count(*) as q from n group by 1, 2
  ), mk as (select table_jeu, k, count(*) as q from mu group by 1, 2
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'table', a.table_jeu, 'tirages', a.n, 'rates', a.rates, 'depuis', a.depuis, 'jusqua', a.jusqua,
    'numeros', (select jsonb_agg(coalesce(q, 0) order by i) from generate_series(0, 36) i left join nk on nk.table_jeu = a.table_jeu and nk.k = i),
    'creneaux', (select coalesce(jsonb_agg(to_jsonb(g) - 'table_jeu' order by jour, heure), '[]') from g where g.table_jeu = a.table_jeu),
    'jours', (select coalesce(jsonb_agg(to_jsonb(d) - 'table_jeu' order by date, de), '[]') from d where d.table_jeu = a.table_jeu),
    'services', (select coalesce(jsonb_agg(to_jsonb(z) - 'table_jeu' - 'service' order by debut desc), '[]') from (select * from s where s.table_jeu = a.table_jeu order by debut desc limit 200) z),
    'plus_longue', (select jsonb_build_object('couleur', c, 'fois', serie, 'le', le) from n where n.table_jeu = a.table_jeu and c <> 'V' order by serie desc, le limit 1),
    'multis', case when a.tours > 0 then jsonb_build_object('tours', a.tours,
      'numeros', (select jsonb_agg(coalesce(q, 0) order by i) from generate_series(0, 36) i left join mk on mk.table_jeu = a.table_jeu and mk.k = i),
      'valeurs', (select jsonb_object_agg(v, q) from (select v, count(*) as q from mu where mu.table_jeu = a.table_jeu and v is not null group by v) y),
      'gagnants', (select count(*) from mu where mu.table_jeu = a.table_jeu and mu.k = mu.numero),
      'gros', (select jsonb_build_object('n', k, 'v', v, 'le', le) from mu where mu.table_jeu = a.table_jeu and v is not null order by v desc, le desc limit 1)) end
  ) order by a.n desc), '[]')
  from (select table_jeu, count(numero) as n, count(*) filter (where numero is null) as rates, count(*) filter (where multis is not null and numero is not null) as tours,
      min(le) as depuis, max(le) as jusqua from b group by 1) a);
end $$;

revoke all on function public.stats_accord(boolean, text), public.tirages_lus(uuid, uuid, text, boolean, boolean, jsonb), public.admin_tirages(boolean),
  private.couleur(int), private.multis_valides(jsonb) from public, anon, authenticated;
grant execute on function public.stats_accord(boolean, text), public.tirages_lus(uuid, uuid, text, boolean, boolean, jsonb), public.admin_tirages(boolean) to authenticated;

commit;
