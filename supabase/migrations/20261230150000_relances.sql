-- Relances des inscriptions sans carte. Le n° 1 (pratique, sans offre) part tout seul, une fois.
-- Les n° 2 et 3 (commerciaux) demandent l'accord du joueur : règle CNIL, relance = prospection.
-- Rien ne part tant que « actif » est faux dans public.relances.
begin;

create table public.relances (
  numero      int primary key check (numero between 1 and 3),
  apres_jours int not null check (apres_jours between 1 and 60),   -- depuis le début de l'inscription
  essai_jours int not null default 7 check (essai_jours between 1 and 60),
  sans_accord boolean not null default false,
  actif       boolean not null default false,
  check (not sans_accord or numero = 1)
);
insert into public.relances (numero, apres_jours, essai_jours, sans_accord) values (1, 1, 7, true), (2, 4, 7, false), (3, 10, 30, false);
alter table public.relances enable row level security;
revoke all on public.relances from anon, authenticated;
grant select, update on public.relances to authenticated;
create policy "admin" on public.relances for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create table private.relances_suivi (
  user_id  uuid primary key references public.profiles(id) on delete cascade,
  accord_le timestamptz,                    -- null : pas d'accord pour les n° 2 et 3
  arret_le timestamptz,                     -- désinscrit : plus aucun email
  pack     text,                            -- dernière formule choisie
  debut    timestamptz not null default now(),
  vu_le    timestamptz not null default now()
);
create table private.relances_envois (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  numero      int not null,
  empreinte   text not null unique,         -- SHA-256 du lien : le lien lui-même n'est pas gardé
  email       text not null,                -- le lien ne vaut plus rien si l'adresse change
  essai_jours int not null,                 -- promesse faite dans l'email, tenue même si le réglage change
  le          timestamptz not null default now(),
  offre_fin   timestamptz,                  -- offre du jour : ensuite le lien marche encore, avec l'essai normal
  fin         timestamptz not null default now() + interval '14 days',
  primary key (user_id, numero)
);

-- p_accord null : inchangé.
create function public.relance_suivi(p_user uuid, p_accord boolean, p_pack text) returns void
language sql security definer set search_path = '' as $$
  insert into private.relances_suivi as s (user_id, accord_le, pack)
  values (p_user, case when p_accord then now() end, p_pack)
  on conflict (user_id) do update set vu_le = now(), pack = coalesce(p_pack, s.pack),
    arret_le = case when p_accord then null else s.arret_le end,
    accord_le = case when p_accord is null then s.accord_le when p_accord then coalesce(s.accord_le, now()) end;
$$;

-- La prochaine relance de chacun, au plus une tous les deux jours, jamais après 30 jours.
create function public.relances_a_envoyer() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
    select p.id, p.email, r.numero, r.essai_jours, t.nom as formule, t.prix, t.premier_mois,
      -- Un essai plus long que 7 jours est une offre du jour : elle finit à minuit, heure de Paris.
      case when r.essai_jours > 7 then (date_trunc('day', now() at time zone 'Europe/Paris') + interval '1 day') at time zone 'Europe/Paris' end as offre_fin
    from private.relances_suivi s
    join public.profiles p on p.id = s.user_id
    left join public.tarifs t on t.pack = s.pack
    cross join lateral (select coalesce(max(numero), 0) as dernier, max(le) as le
      from private.relances_envois where user_id = s.user_id) e
    cross join lateral (select * from public.relances
      where actif and numero > e.dernier and (sans_accord or s.accord_le is not null) order by numero limit 1) r
    where s.arret_le is null and p.statut = 'inscrit' and not p.essai_utilise
      and now() >= s.debut + make_interval(days => r.apres_jours)
      and now() < s.debut + interval '30 days'
      and s.vu_le < now() - interval '1 day'
      and (e.le is null or e.le < now() - interval '2 days')
      -- L'offre du jour part le matin, pour laisser la journée au joueur.
      and (r.essai_jours <= 7 or extract(hour from now() at time zone 'Europe/Paris') between 9 and 11)
    order by s.debut limit 100) x;
$$;

-- Noté avant l'envoi (jamais deux fois le même email) ; effacé si l'envoi échoue. Faux : ne pas envoyer.
create function public.relance_notee(p_user uuid, p_numero int, p_empreinte text, p_email text, p_jours int, p_offre_fin timestamptz)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  insert into private.relances_envois (user_id, numero, empreinte, email, essai_jours, offre_fin)
  select s.user_id, p_numero, p_empreinte, p.email, p_jours, p_offre_fin
  from private.relances_suivi s join public.profiles p on p.id = s.user_id
  join public.relances r on r.numero = p_numero
  where s.user_id = p_user and s.arret_le is null and (r.sans_accord or s.accord_le is not null) and p.email = p_email and p.statut = 'inscrit'
  on conflict do nothing;
  return found;
end $$;
create function public.relance_ratee(p_empreinte text) returns void
language sql security definer set search_path = '' as $$
  delete from private.relances_envois where empreinte = p_empreinte;
$$;

create function public.relance_lien(p_empreinte text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('user', p.id, 'email', p.email, 'pack', s.pack, 'essai_jours', case when e.offre_fin is null or now() < e.offre_fin then e.essai_jours else 7 end,
    'offre_fin', case when now() < e.offre_fin then e.offre_fin end, 'confirme', u.email_confirmed_at is not null)
  from private.relances_envois e
  join public.profiles p on p.id = e.user_id and p.email = e.email
  join private.relances_suivi s on s.user_id = e.user_id
  join auth.users u on u.id = e.user_id
  where e.empreinte = p_empreinte and e.fin > now() and p.statut = 'inscrit' and not p.essai_utilise;
$$;

create function public.relance_stop(p_empreinte text) returns void
language sql security definer set search_path = '' as $$
  update private.relances_suivi s set accord_le = null, arret_le = now()
  from private.relances_envois e where e.empreinte = p_empreinte and s.user_id = e.user_id;
$$;

revoke all on function public.relance_suivi(uuid, boolean, text), public.relances_a_envoyer(),
  public.relance_notee(uuid, int, text, text, int, timestamptz), public.relance_ratee(text),
  public.relance_lien(text), public.relance_stop(text) from public, anon, authenticated;
grant execute on function public.relance_suivi(uuid, boolean, text), public.relances_a_envoyer(),
  public.relance_notee(uuid, int, text, text, int, timestamptz), public.relance_ratee(text),
  public.relance_lien(text), public.relance_stop(text) to service_role;

commit;
