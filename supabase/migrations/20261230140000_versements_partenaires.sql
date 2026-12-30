-- Partenaires : règles datées (un changement ne touche pas les paiements passés) et versements notés.
-- À installer après 20261230111229_abonnements. N'efface aucune donnée.
begin;

create table private.partenaires_regles (
  partenaire_id uuid not null references public.partenaires(id) on delete cascade,
  depuis        timestamptz not null,
  type          text not null,
  paliers       jsonb not null,
  duree_mois    int,
  montant       int,
  primary key (partenaire_id, depuis)
);
insert into private.partenaires_regles
  select id, '-infinity', type, paliers, duree_mois, montant from public.partenaires;

create function private.garde_regle() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.partenaires_regles values
    (new.id, case when tg_op = 'INSERT' then '-infinity' else now() end, new.type, new.paliers, new.duree_mois, new.montant)
  on conflict (partenaire_id, depuis) do update set type = excluded.type, paliers = excluded.paliers,
    duree_mois = excluded.duree_mois, montant = excluded.montant;
  return new;
end $$;
create trigger wc_regle_creee after insert on public.partenaires
  for each row execute function private.garde_regle();
create trigger wc_regle_changee after update on public.partenaires for each row
  when ((old.type, old.paliers, old.duree_mois, old.montant) is distinct from (new.type, new.paliers, new.duree_mois, new.montant))
  execute function private.garde_regle();

-- Un mois noté comme payé : montant réellement versé (centimes) et date.
create table public.partenaires_versements (
  partenaire_id uuid not null references public.partenaires(id) on delete restrict,
  mois          date not null check (extract(day from mois) = 1),
  montant       int not null check (montant >= 0),
  verse_le      date not null default current_date,
  primary key (partenaire_id, mois)
);
alter table public.partenaires_versements enable row level security;
revoke all on public.partenaires_versements from public, anon, authenticated;
grant select, insert, update, delete on public.partenaires_versements to authenticated;
grant all on public.partenaires_versements to service_role;
create policy "versements : admin" on public.partenaires_versements for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Le palier dépend du nombre de joueurs amenés qui ont payé au moins un mois, à la fin du mois demandé.
-- Chaque paiement est calculé avec les règles en vigueur le jour où il a été fait.
create or replace function public.admin_partenaires(p_mois date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m date := date_trunc('month', coalesce(p_mois, private.mois_paris(now())))::date;
begin
  if not public.is_admin() then raise exception 'accès refusé' using errcode = '42501'; end if;
  return coalesce((
    with pay as (
      select p.ref, p.id, x.le, x.montant - x.rembourse as net, min(x.le) over (partition by p.id) as premier,
        row_number() over (partition by p.id order by x.le, x.id) as rang
      from public.paiements x join public.profiles p on p.id = x.user_id
      where p.ref is not null and x.statut = 'paye' and x.montant > x.rembourse
    ), a as (
      select a.*, (select count(distinct id) from pay
        where ref = a.slug and private.mois_paris(premier) <= m) as amenes
      from public.partenaires a
    ), gain as (
      select a.id, sum(case r.type
        when 'part' then case when r.duree_mois is null or pay.le < pay.premier + make_interval(months => r.duree_mois)
          then pay.net * private.taux(r.paliers, a.amenes) / 100 else 0 end
        else case when pay.rang = 1 then r.montant else 0 end end) as du
      from a join pay on pay.ref = a.slug and private.mois_paris(pay.le) = m
      cross join lateral (select * from private.partenaires_regles g
        where g.partenaire_id = a.id and g.depuis <= pay.le order by g.depuis desc limit 1) r
      group by a.id
    )
    select jsonb_agg(to_jsonb(a) || jsonb_build_object(
      'taux', case when a.type = 'part' then private.taux(a.paliers, a.amenes) end,
      'inscrits', (select count(*) from public.profiles where ref = a.slug and essai_utilise),
      'abonnes', (select count(*) from public.profiles where ref = a.slug and statut = 'abonne'),
      'a_payer', coalesce(round((select du from gain where gain.id = a.id)), 0),
      'versement', (select jsonb_build_object('montant', v.montant, 'verse_le', v.verse_le)
        from public.partenaires_versements v where v.partenaire_id = a.id and v.mois = m))
      order by a.created_at) from a), '[]'::jsonb);
end $$;

create function private.taux(p_paliers jsonb, p_amenes bigint) returns numeric
language sql immutable set search_path = '' as $$
  select (e->>'taux')::numeric from jsonb_array_elements(p_paliers) e
  where (e->>'des')::int <= greatest(p_amenes, 1) order by (e->>'des')::int desc limit 1;
$$;

commit;
