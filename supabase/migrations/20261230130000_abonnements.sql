-- Essai de 7 jours, abonnements, pause, paiements, codes promo, partenaires.
-- À installer après 20261230105949_comptes_securises. N'efface aucune donnée.
begin;

-- 1. Tarifs (centimes). Lus par le site et par les fonctions : un seul endroit à changer.
create table public.tarifs (
  pack         text primary key check (pack in ('starter','pro','elite')),
  nom          text not null,
  prix         int not null check (prix > 0),
  premier_mois int check (premier_mois > 0 and premier_mois < prix)   -- null = pas de remise
);
insert into public.tarifs values ('starter','Starter',999,499), ('pro','Pro',1999,999), ('elite','Elite',2999,1499);

-- 2. Situation du joueur ----------------------------------------------------
-- inscrit : compte sans carte ; essai ; abonne ; pause (prévue ou en cours) ;
-- impaye : paiement refusé ; parti ; offert : accès donné par l'admin.
alter table public.profiles
  add column statut            text not null default 'inscrit'
    check (statut in ('inscrit','essai','abonne','pause','impaye','parti','offert')),
  add column essai_utilise     boolean not null default false,
  add column essai_fin         timestamptz,
  add column prochain_paiement timestamptz,
  add column prochain_montant  int,
  add column pack_suivant      text,          -- formule choisie pour le prochain paiement
  add column annule            boolean not null default false,
  add column acces_fin         timestamptz,   -- fin de l'accès après une annulation
  add column pause_debut       timestamptz,
  add column pause_fin         timestamptz,
  add column code_promo        text,
  add column carte_fin         text,          -- 4 derniers chiffres
  add column rappel_pour       timestamptz,
  add column stripe_vu         timestamptz;
create index profiles_ref_idx on public.profiles (ref) where ref is not null;
create unique index profiles_customer_key on public.profiles (stripe_customer_id);
update public.profiles set statut = 'offert' where pack <> 'free';

create function private.a_acces(p public.profiles) returns boolean
language sql stable set search_path = '' as $$
  select p.is_admin or p.statut in ('essai','abonne','offert')
    or (p.statut = 'pause' and now() < p.pause_debut);
$$;

-- Tout ce que l'écran « Mon compte » doit savoir. niveau : ce qui est ouvert maintenant.
create function public.mon_compte() returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(p) - array['stripe_customer_id','stripe_subscription_id','stripe_vu','rappel_pour']
    || jsonb_build_object('acces', private.a_acces(p),
         'niveau', case when p.is_admin or p.statut = 'essai' then 'elite'
                        when private.a_acces(p) then p.pack end)
  from public.profiles p where p.id = auth.uid();
$$;

-- 3. Paiements ----------------------------------------------------------------
create table public.paiements (
  id        text primary key,                 -- facture Stripe
  user_id   uuid references public.profiles(id) on delete set null,
  pack      text,
  montant   int not null,
  rembourse int not null default 0,
  statut    text not null check (statut in ('paye','refuse')),
  numero    text,
  facture   text,                             -- lien vers la facture
  le        timestamptz not null
);
create index paiements_user_idx on public.paiements (user_id, le desc);
create index paiements_le_idx on public.paiements (le);

-- 4. Codes promo : un code n'est utilisable que si sa durée est renseignée.
-- Les anciens codes n'en ont pas : ils restent dans la liste, sans effet.
alter table public.promo_codes add column mois int check (mois in (1, 3));
alter table public.promo_codes add constraint promo_reduction check (mois is null or discount between 1 and 90);

-- 5. Partenaires ------------------------------------------------------------
create table public.partenaires (
  id         uuid primary key default gen_random_uuid(),
  nom        text not null check (length(nom) between 1 and 60),
  slug       text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  type       text not null default 'part' check (type in ('part','fixe')),
  -- part : % de chaque paiement, selon le nombre d'abonnés déjà amenés. Négociable pour chaque partenaire ;
  -- un taux unique est une liste d'un seul palier.
  paliers    jsonb not null default '[{"des":1,"taux":20},{"des":11,"taux":25},{"des":26,"taux":30},{"des":51,"taux":35}]',
  duree_mois int default 12 check (duree_mois > 0),          -- depuis le premier paiement de l'abonné ; null = sans limite
  montant    int check (montant > 0),                        -- fixe : centimes par nouvel abonné
  actif      boolean not null default true,
  note       text,
  created_at timestamptz not null default now(),
  check (type = 'part' or montant is not null)
);
create function private.paliers_valides() returns trigger
language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(new.paliers) <> 'array' or new.paliers->0->>'des' is distinct from '1' or exists (
    select 1 from jsonb_array_elements(new.paliers) e
    where not coalesce((e->>'des')::int >= 1 and (e->>'taux')::numeric between 0 and 100, false)) then
    raise exception 'paliers invalides' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger wc_paliers before insert or update of paliers on public.partenaires
  for each row execute function private.paliers_valides();

-- Un code promo peut appartenir à un partenaire : l'utiliser vaut comme passer par son lien.
alter table public.promo_codes add column partenaire_id uuid references public.partenaires(id) on delete set null;

-- 6. Droits -------------------------------------------------------------------
alter table public.tarifs enable row level security;
alter table public.paiements enable row level security;
alter table public.partenaires enable row level security;
revoke all on public.tarifs, public.paiements, public.partenaires from public, anon, authenticated;
grant all on public.tarifs, public.paiements, public.partenaires to service_role;
grant select on public.tarifs to anon, authenticated;
create policy "tarifs : lecture" on public.tarifs for select to anon, authenticated using (true);
grant select on public.paiements to authenticated;
create policy "ses paiements, ou admin" on public.paiements for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
grant select, insert, update on public.partenaires to authenticated;
create policy "partenaires : admin" on public.partenaires for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- 7. Fonctions appelées par les fonctions Supabase (service_role) -------------
create table private.tentatives (cle text not null, le timestamptz not null default now());
create index tentatives_idx on private.tentatives (cle, le);

-- true si cette clé a fait moins de p_max demandes depuis une heure.
create function public.tentative(p_cle text, p_max int) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext(p_cle));
  delete from private.tentatives where le < now() - interval '1 hour';
  if (select count(*) from private.tentatives where cle = p_cle) >= p_max then return false; end if;
  insert into private.tentatives (cle) values (p_cle);
  return true;
end $$;

-- Réduction d'un code valable, sinon null.
create function public.promo_valide(p_code text, p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('code', c.code, 'reduction', c.discount, 'mois', c.mois)
  from public.promo_codes c
  where upper(c.code) = upper(trim(p_code)) and c.active and c.mois is not null
    and (c.limit_uses is null or coalesce(c.uses, 0) < c.limit_uses)
    and not exists (select 1 from public.profiles where id = p_user and code_promo = c.code)
  limit 1;
$$;

-- Recopie l'état d'un abonnement Stripe, lu à l'instant p_vu.
-- 'ok' | 'inconnu' | 'ancien' (lecture dépassée) | 'double' (le joueur a déjà un autre abonnement en cours)
create function public.stripe_sync(p_user uuid, p_vu timestamptz, p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare c public.profiles; vivant text[] := array['essai','abonne','pause','impaye'];
begin
  select * into c from public.profiles where id = p_user for update;
  if not found then return 'inconnu'; end if;
  if c.stripe_subscription_id <> p->>'abonnement' then
    if c.statut = any(vivant) then
      return case when p->>'statut' = any(vivant) then 'double' else 'ancien' end;
    elsif p->>'statut' = 'parti' then return 'ancien';
    end if;
  elsif c.stripe_vu >= p_vu then return 'ancien';
  end if;

  if p->>'code_promo' is not null and c.code_promo is distinct from p->>'code_promo' then
    update public.promo_codes set uses = coalesce(uses, 0) + 1 where code = p->>'code_promo';
    -- Le partenaire du lien d'inscription garde la priorité.
    update public.profiles set ref = (select a.slug from public.promo_codes k
      join public.partenaires a on a.id = k.partenaire_id where k.code = p->>'code_promo')
    where id = p_user and ref is null;
  end if;
  update public.profiles set
    statut = p->>'statut', pack = p->>'pack', pack_suivant = p->>'pack_suivant',
    stripe_customer_id = p->>'client', stripe_subscription_id = p->>'abonnement', stripe_vu = p_vu,
    essai_utilise = essai_utilise or p->>'essai_fin' is not null,
    essai_fin = coalesce((p->>'essai_fin')::timestamptz, essai_fin),
    prochain_paiement = (p->>'prochain_paiement')::timestamptz,
    prochain_montant = (p->>'prochain_montant')::int,
    annule = coalesce((p->>'annule')::boolean, false),
    acces_fin = (p->>'acces_fin')::timestamptz,
    pause_debut = (p->>'pause_debut')::timestamptz, pause_fin = (p->>'pause_fin')::timestamptz,
    code_promo = coalesce(p->>'code_promo', code_promo),
    carte_fin = coalesce(p->>'carte_fin', carte_fin)
  where id = p_user;
  return 'ok';
end $$;

-- Un paiement réussi n'est jamais remplacé par un refus arrivé en retard.
create function public.stripe_paiement(p_user uuid, p jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.paiements as x (id, user_id, pack, montant, statut, numero, facture, le)
  select p->>'id', (select id from public.profiles where id = p_user), p->>'pack', (p->>'montant')::int,
         p->>'statut', p->>'numero', p->>'facture', (p->>'le')::timestamptz
  on conflict (id) do update set montant = excluded.montant, statut = excluded.statut,
    numero = excluded.numero, facture = excluded.facture, le = excluded.le
    where x.statut = 'refuse';
$$;

create function public.stripe_remboursement(p_facture text, p_montant int) returns void
language sql security definer set search_path = '' as $$
  update public.paiements set rembourse = least(p_montant, montant) where id = p_facture;
$$;

-- Emails à envoyer 2 jours avant un premier paiement ou une reprise après pause.
create function public.rappels_a_envoyer() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'email', p.email, 'type', p.statut,
    'le', p.prochain_paiement, 'montant', coalesce(p.prochain_montant, t.prix), 'formule', t.nom)), '[]'::jsonb)
  from public.profiles p join public.tarifs t on t.pack = coalesce(p.pack_suivant, p.pack)
  where p.statut in ('essai','pause') and not p.annule
    and p.prochain_paiement between now() and now() + interval '2 days'
    and p.rappel_pour is distinct from p.prochain_paiement;
$$;
create function public.rappel_fait(p_user uuid, p_le timestamptz) returns void
language sql security definer set search_path = '' as $$
  update public.profiles set rappel_pour = p_le where id = p_user;
$$;

-- 8. Fonctions de la première migration à adapter -----------------------------
create or replace function private.sync_profile() returns trigger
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
    if found and g.pack <> 'free' then
      update public.profiles set pack = g.pack, statut = 'offert'
      where id = new.id and statut in ('inscrit','parti');
    end if;
  end if;
  return new;
end $$;

create or replace function public.camera_take(p_user uuid, p_max int) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = p_user and private.a_acces(p)) then
    return 'pack';
  end if;
  insert into private.camera_usage as c (user_id) values (p_user)
  on conflict (user_id, day) do update set reads = c.reads + 1, last_at = clock_timestamp()
    where c.reads < p_max and c.last_at < clock_timestamp() - interval '4 seconds';
  return case when found then 'ok' else 'limit' end;
end $$;

create or replace function public.admin_list_users() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'accès refusé' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(r order by r->>'created_at' desc) from (
      select (to_jsonb(p) - array['stripe_vu','rappel_pour']) || jsonb_build_object(
        'acces', private.a_acces(p), 'last_login', a.last_sign_in_at,
        'email_valide', a.email_confirmed_at is not null,
        'partenaire', (select nom from public.partenaires where slug = p.ref), 'legacy', false) as r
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

-- Accès offert. Un abonné Stripe change de formule depuis son compte, pas ici.
create or replace function public.admin_set_pack(p_email text, p_pack text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.profiles;
begin
  if not public.is_admin() then raise exception 'accès refusé' using errcode = '42501'; end if;
  select * into c from public.profiles where lower(email) = lower(p_email) for update;
  if not found then
    insert into private.pack_grants (email, pack) values (lower(p_email), p_pack)
    on conflict (email) do update set pack = excluded.pack;
  elsif c.statut in ('essai','abonne','pause','impaye') then
    raise exception 'ce joueur a un abonnement en cours';
  else
    update public.profiles set pack = p_pack, statut = case when p_pack <> 'free' then 'offert'
      when essai_utilise then 'parti' else 'inscrit' end where id = c.id;
  end if;
end $$;

-- Supprimer un compte n'arrête pas les prélèvements : l'abonnement doit être fini avant.
create or replace function public.admin_delete_user(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.profiles;
begin
  if not public.is_admin() then raise exception 'accès refusé' using errcode = '42501'; end if;
  select * into c from public.profiles where lower(email) = lower(p_email) for update;
  if c.is_admin then raise exception 'un compte admin ne peut pas être supprimé ici'; end if;
  if c.statut in ('essai','abonne','pause','impaye') then
    raise exception 'ce joueur a un abonnement en cours : il faut d''abord l''arrêter';
  end if;
  delete from auth.users where id = c.id;
  delete from public.users where lower(email) = lower(p_email);
  delete from private.pack_grants where email = lower(p_email);
end $$;

-- Remplacées par stripe_sync ; jamais utilisées.
drop function public.stripe_paid(uuid, text, text, text, text);
drop function public.stripe_subscription_changed(text, text);

-- 9. Admin : revenus et partenaires (montants en centimes, mois de Paris) -----
create function private.mois_paris(d timestamptz) returns date
language sql stable set search_path = '' as $$ select date_trunc('month', d at time zone 'Europe/Paris')::date $$;

create function public.admin_revenus() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare ce_mois date := private.mois_paris(now());
begin
  if not public.is_admin() then raise exception 'accès refusé' using errcode = '42501'; end if;
  return jsonb_build_object(
    'encaisse_ce_mois', (select coalesce(sum(montant - rembourse), 0) from public.paiements
       where statut = 'paye' and private.mois_paris(le) = ce_mois),
    'prevu_mois_prochain', (select coalesce(sum(prochain_montant), 0) from public.profiles
       where statut in ('essai','abonne','pause') and not annule
         and private.mois_paris(prochain_paiement) = (ce_mois + interval '1 month')::date),
    'essais_finis', (select count(*) from public.profiles where essai_utilise and essai_fin <= now()),
    'essais_convertis', (select count(*) from public.profiles p where essai_utilise and essai_fin <= now()
       and exists (select 1 from public.paiements where user_id = p.id and statut = 'paye' and montant > 0)),
    'formules', (select jsonb_agg(jsonb_build_object('pack', t.pack, 'nom', t.nom, 'prix', t.prix, 'abonnes',
         (select count(*) from public.profiles where statut = 'abonne' and pack = t.pack)) order by t.prix)
       from public.tarifs t),
    'mois', (select jsonb_agg(jsonb_build_object('mois', m::date,
         'inscrits', (select count(*) from public.profiles
            where essai_utilise and private.mois_paris(created_at) = m::date),
         'encaisse', (select coalesce(sum(montant - rembourse), 0) from public.paiements
            where statut = 'paye' and private.mois_paris(le) = m::date)) order by m desc)
       from generate_series(ce_mois - interval '11 months', ce_mois, interval '1 month') m));
end $$;

-- a_payer : ce que le partenaire a gagné pendant le mois demandé. Le palier dépend du nombre de joueurs
-- amenés qui ont payé au moins un mois, à la fin de ce mois ; son taux vaut pour tous les paiements du mois.
create function public.admin_partenaires(p_mois date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m date := date_trunc('month', coalesce(p_mois, private.mois_paris(now())))::date;
begin
  if not public.is_admin() then raise exception 'accès refusé' using errcode = '42501'; end if;
  return coalesce((
    with pay as (
      select p.ref, p.id, x.le, x.montant - x.rembourse as net, min(x.le) over (partition by p.id) as premier
      from public.paiements x join public.profiles p on p.id = x.user_id
      where p.ref is not null and x.statut = 'paye' and x.montant > x.rembourse
    ), c as (
      select a.*,
        (select count(distinct id) from pay where ref = a.slug and private.mois_paris(premier) <= m) as amenes,
        (select count(distinct id) from pay where ref = a.slug and private.mois_paris(premier) = m) as nouveaux,
        (select coalesce(sum(net), 0) from pay where ref = a.slug and private.mois_paris(le) = m
           and (a.duree_mois is null or le < premier + make_interval(months => a.duree_mois))) as base
      from public.partenaires a
    ), t as (
      select c.*, (select (e->>'taux')::numeric from jsonb_array_elements(c.paliers) e
        where (e->>'des')::int <= greatest(c.amenes, 1) order by (e->>'des')::int desc limit 1) as taux
      from c
    )
    select jsonb_agg((to_jsonb(t) - array['base','taux']) || jsonb_build_object(
      'taux', case when type = 'part' then taux end,
      'inscrits', (select count(*) from public.profiles where ref = t.slug and essai_utilise),
      'abonnes', (select count(*) from public.profiles where ref = t.slug and statut = 'abonne'),
      'a_payer', case type when 'part' then round(base * taux / 100) else nouveaux * montant end)
      order by created_at) from t), '[]'::jsonb);
end $$;

-- 10. Qui peut appeler quoi ---------------------------------------------------
revoke all on function public.mon_compte(), public.tentative(text, int), public.promo_valide(text, uuid),
  public.stripe_sync(uuid, timestamptz, jsonb), public.stripe_paiement(uuid, jsonb),
  public.stripe_remboursement(text, int), public.rappels_a_envoyer(), public.rappel_fait(uuid, timestamptz),
  public.admin_revenus(), public.admin_partenaires(date)
  from public, anon, authenticated;
grant execute on function public.mon_compte(), public.admin_revenus(), public.admin_partenaires(date) to authenticated;
grant execute on function public.tentative(text, int), public.promo_valide(text, uuid),
  public.stripe_sync(uuid, timestamptz, jsonb), public.stripe_paiement(uuid, jsonb),
  public.stripe_remboursement(text, int), public.rappels_a_envoyer(), public.rappel_fait(uuid, timestamptz)
  to service_role;

commit;
