-- Tirages de roulette : tables suivies, sessions des joueurs, tirages.
-- À lancer dans un NOUVEL onglet SQL, APRÈS 20261229120000_comptes_securises.sql.
-- Ne modifie et n'efface aucune table existante.
begin;

do $$ begin
  if to_regclass('public.profiles') is null then
    raise exception 'Lancer d''abord comptes_securises.sql : la table profiles manque';
  end if;
end $$;

-- 1. Tables de casino suivies par le robot ------------------------------------
create table public.roulette_tables (
  id           integer generated always as identity primary key,
  slug         text not null unique,               -- nom de la table chez la source
  name         text not null,
  provider     text not null default 'Evolution',
  active       boolean not null default true,      -- false = le robot l'ignore
  spins_count  bigint not null default 0,
  last_spin_at timestamptz,
  last_ok_at   timestamptz,                        -- dernière lecture réussie
  last_error   text
);

-- 2. Sessions des joueurs --------------------------------------------------------
create table public.sessions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  table_name  text,
  dealer_name text,
  started_at  timestamptz not null default now(),
  ended_at    timestamptz
);
create index sessions_user_idx on public.sessions (user_id, started_at desc);

-- 3. Tirages ------------------------------------------------------------------------
create table public.spins (
  id          bigint generated always as identity primary key,
  spun_at     timestamptz not null default now(),  -- lobby : heure relevée par la source
  session_id  uuid references public.sessions(id) on delete cascade,
  table_id    integer references public.roulette_tables(id),
  number      smallint not null check (number between 0 and 36),
  multiplier  integer,
  source      text not null check (source in ('lobby','camera','manual')),
  color       text not null generated always as (
    case when number = 0 then 'green'
         when number in (1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36) then 'red'
         else 'black' end) stored,
  dealer_name text,
  check ((source = 'lobby' and table_id is not null and session_id is null)
      or (source <> 'lobby' and session_id is not null))
);
-- Empêche les doublons quand le robot relit les mêmes tirages.
create unique index spins_lobby_key on public.spins (table_id, spun_at, number) where source = 'lobby';
create index spins_session_idx on public.spins (session_id, spun_at desc) where session_id is not null;

-- 4. Droits : rien pour les visiteurs non connectés -------------------------------
alter table public.roulette_tables enable row level security;
alter table public.sessions        enable row level security;
alter table public.spins           enable row level security;
revoke all on public.roulette_tables, public.sessions, public.spins from public, anon, authenticated;
grant all on public.roulette_tables, public.sessions, public.spins to service_role;

grant select (id, slug, name, provider, active, spins_count, last_spin_at)
  on public.roulette_tables to authenticated;
grant select, insert, delete on public.sessions to authenticated;
grant update (table_name, dealer_name, ended_at) on public.sessions to authenticated;
grant select, insert, delete on public.spins to authenticated;

create policy "voir les tables suivies" on public.roulette_tables
  for select to authenticated using (true);
create policy "gérer ses sessions" on public.sessions
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "lobby pour starter et plus" on public.spins
  for select to authenticated
  using (source = 'lobby' and exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.pack <> 'free'));
create policy "gérer les tirages de ses sessions" on public.spins
  for all to authenticated
  using (session_id in (select s.id from public.sessions s where s.user_id = (select auth.uid())))
  with check (source in ('camera','manual')
    and session_id in (select s.id from public.sessions s where s.user_id = (select auth.uid())));

-- 5. Enregistrement par le robot (jamais depuis le site) ----------------------------
create function public.ingest_spins(p_table integer, p_rounds jsonb) returns integer
language plpgsql set search_path = '' as $$
declare added integer;
begin
  insert into public.spins (table_id, spun_at, number, multiplier, source)
  select p_table, r.spun_at, r.number, r.multiplier, 'lobby'
  from jsonb_to_recordset(p_rounds) as r(spun_at timestamptz, number smallint, multiplier integer)
  on conflict (table_id, spun_at, number) where source = 'lobby' do nothing;
  get diagnostics added = row_count;

  update public.roulette_tables set
    spins_count  = spins_count + added,
    last_spin_at = greatest(last_spin_at,
      (select max((r->>'spun_at')::timestamptz) from jsonb_array_elements(p_rounds) r)),
    last_ok_at   = now(),
    last_error   = null
  where id = p_table;
  return added;
end $$;
revoke all on function public.ingest_spins(integer, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_spins(integer, jsonb) to service_role;

-- 6. Compteur public du site : un total, aucun tirage --------------------------------
create function public.spins_total() returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(spins_count), 0)::bigint from public.roulette_tables;
$$;
revoke all on function public.spins_total() from public;
grant execute on function public.spins_total() to anon, authenticated, service_role;

-- 7. Tables de départ : 10 au maximum (1 000 lectures par heure chez la source) ------
insert into public.roulette_tables (slug, name) values
  ('lightning-roulette',          'Lightning Roulette'),
  ('xxxtreme-lightning-roulette', 'XXXtreme Lightning Roulette'),
  ('immersive-roulette',          'Immersive Roulette'),
  ('auto-roulette',               'Auto Roulette'),
  ('monopoly-roulette',           'MONOPOLY Roulette'),
  ('red-door-roulette',           'Red Door Roulette'),
  ('gold-vault-roulette',         'Gold Vault Roulette'),
  ('fireball-roulette',           'Fireball Roulette');

commit;
