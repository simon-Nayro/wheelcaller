-- Règle de Simon (30/12/2026) : un seul essai gratuit par compte et par carte ; un seul retour après une renonciation.
-- À la deuxième (même compte ou même carte), plus de nouvel abonnement. Annuler normalement ne compte pas.
begin;

-- Empreinte donnée par Stripe : reconnaît une carte sans connaître son numéro. Gardée si le compte est supprimé.
create table private.cartes (
  abonnement text primary key,
  user_id    uuid references public.profiles(id) on delete set null,
  empreinte  text not null,
  essai      boolean not null,
  verdict    text not null check (verdict in ('ok', 'deja_essaye', 'bloque')),
  le         timestamptz not null default now()
);
create index cartes_empreinte_idx on private.cartes (empreinte);
create index cartes_user_idx on private.cartes (user_id);
create index renonciations_user_idx on private.renonciations (user_id);
alter table private.cartes enable row level security;
revoke all on private.cartes from public, anon, authenticated;

-- Renonciations du compte, et de toutes ses cartes.
create function private.compte_bloque(p_user uuid, p_empreinte text default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) >= 2 from private.renonciations r
  where r.user_id = p_user or r.abonnement in (
    select a.abonnement from private.cartes a
    where a.empreinte = p_empreinte or a.empreinte in (select b.empreinte from private.cartes b where b.user_id = p_user));
$$;
create function public.abonnement_interdit(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$ select private.compte_bloque(p_user) $$;

-- Décidé une seule fois par abonnement : Stripe peut renvoyer le même événement.
create function public.carte_controle(p_user uuid, p_abonnement text, p_empreinte text, p_essai boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  perform pg_advisory_xact_lock(hashtext(p_empreinte)); -- deux comptes ouverts en même temps avec la même carte
  select verdict into v from private.cartes where abonnement = p_abonnement;
  if found then return v; end if;
  v := case
    when private.compte_bloque(p_user, p_empreinte) then 'bloque'
    when p_essai and exists (select 1 from private.cartes where empreinte = p_empreinte) then 'deja_essaye'
    else 'ok' end;
  insert into private.cartes (abonnement, user_id, empreinte, essai, verdict) values (p_abonnement, p_user, p_empreinte, p_essai, v);
  return v;
end $$;

-- Comme avant, sauf : pas de renonciation sur un abonnement refusé, déjà arrêté et remboursé.
create or replace function public.renonciation_demande(p_user uuid, p_nom text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = p_user for update;
  if p.stripe_subscription_id is null then return null; end if;
  if not exists (select 1 from private.renonciations where abonnement = p.stripe_subscription_id) then
    if coalesce(now() >= private.renonciation_limite(p.souscrit_le), true)
      or exists (select 1 from private.cartes where abonnement = p.stripe_subscription_id and verdict <> 'ok') then return null; end if;
    insert into private.renonciations (abonnement, user_id, nom, email, formule, souscrit_le)
    values (p.stripe_subscription_id, p.id,
      left(coalesce(nullif(trim(p_nom), ''), trim(coalesce(p.prenom, '') || ' ' || coalesce(p.nom, ''))), 120), p.email,
      coalesce((select nom from public.tarifs where pack = p.pack), p.pack), p.souscrit_le);
  end if;
  return public.renonciation_prend(p.stripe_subscription_id);
end $$;

-- blocage : 'compte' (plus d'abonnement possible), 'essai' (carte déjà vue : abonnement sans essai), sinon null.
create or replace function public.mon_compte() returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(p) - array['stripe_customer_id','stripe_subscription_id','stripe_vu','rappel_pour']
    || jsonb_build_object('acces', private.a_acces(p),
         'niveau', case when p.is_admin or p.statut = 'essai' then 'elite'
                        when private.a_acces(p) then p.pack end,
         'renonciation_fin', case when not exists (select 1 from private.renonciations r
             where r.abonnement = p.stripe_subscription_id and r.termine_le is not null)
             and coalesce(v.verdict, 'ok') = 'ok'
           then private.renonciation_limite(p.souscrit_le) end,
         'renonciations', (select count(*) from private.renonciations r where r.user_id = p.id),
         'blocage', case
           when p.statut in ('essai','abonne','pause','impaye') then null
           when private.compte_bloque(p.id) or v.verdict = 'bloque' then 'compte'
           when v.verdict = 'deja_essaye' then 'essai' end)
  from public.profiles p left join private.cartes v on v.abonnement = p.stripe_subscription_id
  where p.id = auth.uid();
$$;

revoke all on function private.compte_bloque(uuid, text) from public, anon, authenticated;
revoke all on function public.abonnement_interdit(uuid), public.carte_controle(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.abonnement_interdit(uuid), public.carte_controle(uuid, text, text, boolean) to service_role;

commit;
