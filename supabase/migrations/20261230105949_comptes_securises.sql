-- Comptes gérés par Supabase Auth, droits vérifiés par la base.
-- À lancer dans un NOUVEL onglet SQL. N'efface aucune donnée :
-- les anciennes politiques sont copiées dans private.policies_backup.
begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- 1. Fermer les anciennes tables au public -------------------------------
create table if not exists private.policies_backup as
  select now() as saved_at, p.* from pg_policies p where schemaname = 'public';

do $$
declare t text; pol record;
begin
  foreach t in array array['users','subscriptions','sessions','promo_codes','affiliate_links','config'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    for pol in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', pol.policyname, t);
    end loop;
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- 2. Profils ----------------------------------------------------------------
create table public.profiles (
  id                     uuid primary key references auth.users(id) on delete cascade,
  email                  text not null,
  prenom                 text not null default '',
  nom                    text not null default '',
  ref                    text,
  pack                   text not null default 'free' check (pack in ('free','starter','pro','elite','vip')),
  is_admin               boolean not null default false,
  stripe_customer_id     text,
  stripe_subscription_id text,
  created_at             timestamptz not null default now()
);
create unique index profiles_email_key on public.profiles (lower(email));
create index profiles_subscription_idx on public.profiles (stripe_subscription_id);

alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;            -- lecture seule
grant all on public.profiles to service_role;
create policy "lire son profil" on public.profiles
  for select to authenticated using (id = (select auth.uid()));

-- Pack accordé à un email qui n'a pas encore de compte confirmé.
create table private.pack_grants (
  email                  text primary key,
  pack                   text not null check (pack in ('free','starter','pro','elite','vip')),
  stripe_customer_id     text,
  stripe_subscription_id text
);

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_admin);
$$;

-- Création du profil. Le pack n'est jamais lu dans les données envoyées par le visiteur.
create function private.sync_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare g private.pack_grants;
begin
  if new.email is null then return new; end if;

  insert into public.profiles (id, email, prenom, nom, ref)
  values (new.id, new.email,
          left(coalesce(new.raw_user_meta_data->>'prenom', ''), 80),
          left(coalesce(new.raw_user_meta_data->>'nom', ''), 80),
          left(nullif(new.raw_user_meta_data->>'ref', ''), 80))
  on conflict (id) do update set email = excluded.email;

  if new.email_confirmed_at is not null then
    delete from private.pack_grants where email = lower(new.email) returning * into g;
    if found then
      update public.profiles set pack = g.pack,
        stripe_customer_id = g.stripe_customer_id,
        stripe_subscription_id = g.stripe_subscription_id
      where id = new.id;
    end if;
  end if;
  return new;
end $$;

create trigger wc_sync_profile
  after insert or update of email, email_confirmed_at on auth.users
  for each row execute function private.sync_profile();

-- 3. Admin ------------------------------------------------------------------
-- Comptes actuels + anciens comptes pas encore recréés (legacy = true).
create function public.admin_list_users() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'accès refusé' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(r order by r->>'created_at' desc) from (
      select jsonb_build_object('email', p.email, 'prenom', p.prenom, 'nom', p.nom,
        'pack', p.pack, 'is_admin', p.is_admin, 'created_at', p.created_at,
        'last_login', a.last_sign_in_at, 'ref', p.ref, 'legacy', false) as r
      from public.profiles p join auth.users a on a.id = p.id
      union all
      select jsonb_build_object('email', j->>'email', 'prenom', coalesce(j->>'prenom', j->>'name', ''),
        'nom', coalesce(j->>'nom', ''), 'pack', coalesce(g.pack, 'free'),
        'ancien_pack', coalesce(j->>'pack', j->>'plan', 'free'), 'is_admin', false,
        'created_at', j->>'created_at', 'last_login', j->>'last_login', 'ref', j->>'ref', 'legacy', true)
      from (select to_jsonb(u) as j from public.users u) l
      left join private.pack_grants g on g.email = lower(j->>'email')
      where j->>'email' is not null
        and not exists (select 1 from public.profiles p where lower(p.email) = lower(j->>'email'))
    ) s), '[]'::jsonb);
end $$;

create function public.admin_set_pack(p_email text, p_pack text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'accès refusé' using errcode = '42501'; end if;
  update public.profiles set pack = p_pack where lower(email) = lower(p_email);
  if not found then
    insert into private.pack_grants (email, pack) values (lower(p_email), p_pack)
    on conflict (email) do update set pack = excluded.pack;
  end if;
end $$;

create function public.admin_delete_user(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'accès refusé' using errcode = '42501'; end if;
  if exists (select 1 from public.profiles where lower(email) = lower(p_email) and is_admin) then
    raise exception 'un compte admin ne peut pas être supprimé ici';
  end if;
  delete from auth.users a using public.profiles p where p.id = a.id and lower(p.email) = lower(p_email);
  delete from public.users where lower(email) = lower(p_email);
  delete from private.pack_grants where email = lower(p_email);
end $$;

do $$
declare seq text;
begin
  if to_regclass('public.promo_codes') is not null then
    grant select, insert, update, delete on public.promo_codes to authenticated;
    seq := pg_get_serial_sequence('public.promo_codes', 'id');
    if seq is not null then execute format('grant usage on sequence %s to authenticated', seq); end if;
    create policy "codes promo : admin" on public.promo_codes
      for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
  end if;
end $$;

-- 4. Stripe (appelé uniquement par la fonction stripe-webhook) --------------
create function public.stripe_paid(p_user uuid, p_email text, p_pack text, p_customer text, p_subscription text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set pack = p_pack, stripe_customer_id = p_customer, stripe_subscription_id = p_subscription
  where id = coalesce((select id from public.profiles where id = p_user),
                      (select id from public.profiles where lower(email) = lower(p_email)));
  if not found and p_email is not null then
    insert into private.pack_grants values (lower(p_email), p_pack, p_customer, p_subscription)
    on conflict (email) do update set pack = excluded.pack,
      stripe_customer_id = excluded.stripe_customer_id, stripe_subscription_id = excluded.stripe_subscription_id;
  end if;
end $$;

-- Ne touche que l'abonnement en cours : la fin d'un ancien abonnement ne retire pas le nouveau pack.
create function public.stripe_subscription_changed(p_subscription text, p_pack text)
returns void language sql security definer set search_path = '' as $$
  update public.profiles set pack = p_pack where stripe_subscription_id = p_subscription;
  update private.pack_grants set pack = p_pack where stripe_subscription_id = p_subscription;
$$;

-- 5. Caméra (appelé uniquement par la fonction read-wheel) ------------------
create table private.camera_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day     date not null default current_date,
  reads   int not null default 1,
  last_at timestamptz not null default clock_timestamp(),
  primary key (user_id, day)
);

-- 'ok' | 'pack' (pack gratuit) | 'limit' (quota du jour ou lectures trop rapprochées)
create function public.camera_take(p_user uuid, p_max int) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = p_user and (is_admin or pack <> 'free')) then
    return 'pack';
  end if;
  insert into private.camera_usage as c (user_id) values (p_user)
  on conflict (user_id, day) do update set reads = c.reads + 1, last_at = clock_timestamp()
    where c.reads < p_max and c.last_at < clock_timestamp() - interval '4 seconds';
  return case when found then 'ok' else 'limit' end;
end $$;

-- 6. Qui peut appeler quoi ----------------------------------------------------
revoke all on function public.is_admin(), public.admin_list_users(), public.admin_set_pack(text, text),
  public.admin_delete_user(text), public.stripe_paid(uuid, text, text, text, text),
  public.stripe_subscription_changed(text, text), public.camera_take(uuid, int)
  from public, anon, authenticated;
grant execute on function public.is_admin(), public.admin_list_users(), public.admin_set_pack(text, text),
  public.admin_delete_user(text) to authenticated;
grant execute on function public.stripe_paid(uuid, text, text, text, text),
  public.stripe_subscription_changed(text, text), public.camera_take(uuid, int) to service_role;

commit;
