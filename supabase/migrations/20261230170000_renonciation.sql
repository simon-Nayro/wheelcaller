-- Renonciation sous 14 jours (conditions, 2.11) et preuve de l'accord aux conditions.
-- À installer après 20261230153032_langue. N'efface aucune donnée.
begin;

-- 1. Accord aux conditions : une ligne par accord, jamais modifiée. texte = version (date) des conditions affichées.
create table private.accords_cgv (
  user_id uuid not null references public.profiles(id) on delete cascade,
  texte   text not null check (length(texte) between 1 and 20),
  le      timestamptz not null default now()
);
create index accords_cgv_idx on private.accords_cgv (user_id, le desc);
create function public.accord_cgv(p_user uuid, p_texte text) returns void
language sql security definer set search_path = '' as $$
  insert into private.accords_cgv (user_id, texte) values (p_user, p_texte);
$$;

-- 2. Début du contrat = création de l'abonnement chez Stripe.
alter table public.profiles add column souscrit_le timestamptz;

-- Une demande par contrat : un deuxième clic retrouve la même ligne.
create table private.renonciations (
  abonnement  text primary key,
  user_id     uuid references public.profiles(id) on delete set null,
  nom         text not null,
  email       text not null,
  formule     text not null,
  souscrit_le timestamptz not null,
  demande_le  timestamptz not null default now(),
  pris_le     timestamptz,          -- traitement en cours
  termine_le  timestamptz,          -- arrêté et remboursé
  rembourse   int,
  accuse_le   timestamptz           -- email d'accusé parti
);

-- 14 jours pleins après celui de la souscription, heure de Paris. Un dernier jour férié ou de week-end est repoussé
-- (jours fériés à date fixe et lundis de Pâques et de Pentecôte, Ascension jusqu'en 2030).
create function private.renonciation_limite(p_debut timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select (min(j) + 1)::timestamp at time zone 'Europe/Paris'
  from (select (p_debut at time zone 'Europe/Paris')::date + n as j from generate_series(14, 24) n) x
  where extract(isodow from j) < 6
    and to_char(j, 'MM-DD') not in ('01-01','05-01','05-08','07-14','08-15','11-01','11-11','12-25')
    and j not in ('2027-03-29','2027-05-06','2027-05-17','2028-04-17','2028-05-25','2028-06-05',
                  '2029-04-02','2029-05-10','2029-05-21','2030-04-22','2030-05-30','2030-06-10');
$$;

create or replace function public.mon_compte() returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(p) - array['stripe_customer_id','stripe_subscription_id','stripe_vu','rappel_pour']
    || jsonb_build_object('acces', private.a_acces(p),
         'niveau', case when p.is_admin or p.statut = 'essai' then 'elite'
                        when private.a_acces(p) then p.pack end,
         'renonciation_fin', case when not exists (select 1 from private.renonciations r
             where r.abonnement = p.stripe_subscription_id and r.termine_le is not null)
           then private.renonciation_limite(p.souscrit_le) end)
  from public.profiles p where p.id = auth.uid();
$$;

-- Réserve le traitement : deux clics, ou un clic et le rattrapage, ne passent pas en même temps.
create function public.renonciation_prend(p_abonnement text) returns jsonb
language sql security definer set search_path = '' as $$
  with r as (
    update private.renonciations set pris_le = now()
    where abonnement = p_abonnement and (termine_le is null or accuse_le is null)
      and (pris_le is null or pris_le < now() - interval '5 minutes')
    returning *)
  select coalesce((select to_jsonb(r) || jsonb_build_object('langue', p.langue)
    from r left join public.profiles p on p.id = r.user_id), '{}'::jsonb);
$$;

-- null : pas de contrat, ou délai passé. {} : déjà traitée ou en cours. Sinon : à traiter maintenant.
create function public.renonciation_demande(p_user uuid, p_nom text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = p_user for update;
  if p.stripe_subscription_id is null then return null; end if;
  if not exists (select 1 from private.renonciations where abonnement = p.stripe_subscription_id) then
    if coalesce(now() >= private.renonciation_limite(p.souscrit_le), true) then return null; end if;
    insert into private.renonciations (abonnement, user_id, nom, email, formule, souscrit_le)
    values (p.stripe_subscription_id, p.id,
      left(coalesce(nullif(trim(p_nom), ''), trim(coalesce(p.prenom, '') || ' ' || coalesce(p.nom, ''))), 120), p.email,
      coalesce((select nom from public.tarifs where pack = p.pack), p.pack), p.souscrit_le);
  end if;
  return public.renonciation_prend(p.stripe_subscription_id);
end $$;

-- p_rembourse null : raté, on libère pour réessayer.
create function public.renonciation_note(p_abonnement text, p_rembourse int, p_accuse boolean) returns void
language sql security definer set search_path = '' as $$
  update private.renonciations set pris_le = null, rembourse = coalesce(p_rembourse, rembourse),
    termine_le = case when p_rembourse is null then termine_le else coalesce(termine_le, now()) end,
    accuse_le = case when p_accuse then now() else accuse_le end
  where abonnement = p_abonnement;
$$;

create function public.renonciations_a_finir() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(abonnement), '[]'::jsonb) from private.renonciations where termine_le is null or accuse_le is null;
$$;

-- 3. Même fonction qu'avant, avec souscrit_le en plus.
create or replace function public.stripe_sync(p_user uuid, p_vu timestamptz, p jsonb) returns text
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
    carte_fin = coalesce(p->>'carte_fin', carte_fin),
    souscrit_le = coalesce((p->>'souscrit_le')::timestamptz, souscrit_le)
  where id = p_user;
  return 'ok';
end $$;

alter table private.accords_cgv enable row level security;
alter table private.renonciations enable row level security;
revoke all on private.accords_cgv, private.renonciations from public, anon, authenticated;
revoke all on function private.renonciation_limite(timestamptz) from public, anon, authenticated;
revoke all on function public.accord_cgv(uuid, text), public.renonciation_prend(text), public.renonciation_demande(uuid, text),
  public.renonciation_note(text, int, boolean), public.renonciations_a_finir() from public, anon, authenticated;
grant execute on function public.accord_cgv(uuid, text), public.renonciation_prend(text), public.renonciation_demande(uuid, text),
  public.renonciation_note(text, int, boolean), public.renonciations_a_finir() to service_role;

commit;
