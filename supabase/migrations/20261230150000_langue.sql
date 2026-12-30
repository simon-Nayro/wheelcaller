-- Langue du compte (fr ou en), pour les emails, la page de paiement et les factures.
-- À installer après 20261230131631_relances. Les comptes existants restent en français.
begin;

alter table public.profiles add column langue text not null default 'fr' check (langue in ('fr','en'));

-- Copiée dans les données du compte : les modèles d'email de Supabase ne voient que celles-là.
create function public.langue_compte(p_user uuid, p_langue text) returns void
language sql security definer set search_path = '' as $$
  update public.profiles set langue = p_langue where id = p_user;
  update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('langue', p_langue)
  where id = p_user;
$$;
revoke all on function public.langue_compte(uuid, text) from public, anon, authenticated;
grant execute on function public.langue_compte(uuid, text) to service_role;

-- Mêmes fonctions qu'avant, avec la langue en plus.
create or replace function public.rappels_a_envoyer() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'email', p.email, 'type', p.statut,
    'le', p.prochain_paiement, 'montant', coalesce(p.prochain_montant, t.prix), 'formule', t.nom, 'langue', p.langue)), '[]'::jsonb)
  from public.profiles p join public.tarifs t on t.pack = coalesce(p.pack_suivant, p.pack)
  where p.statut in ('essai','pause') and not p.annule
    and p.prochain_paiement between now() and now() + interval '2 days'
    and p.rappel_pour is distinct from p.prochain_paiement;
$$;

create or replace function public.relances_a_envoyer() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
    select p.id, p.email, p.langue, r.numero, r.essai_jours, t.nom as formule, t.prix, t.premier_mois,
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

create or replace function public.relance_lien(p_empreinte text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('user', p.id, 'email', p.email, 'langue', p.langue, 'pack', s.pack, 'essai_jours', case when e.offre_fin is null or now() < e.offre_fin then e.essai_jours else 7 end,
    'offre_fin', case when now() < e.offre_fin then e.offre_fin end, 'confirme', u.email_confirmed_at is not null)
  from private.relances_envois e
  join public.profiles p on p.id = e.user_id and p.email = e.email
  join private.relances_suivi s on s.user_id = e.user_id
  join auth.users u on u.id = e.user_id
  where e.empreinte = p_empreinte and e.fin > now() and p.statut = 'inscrit' and not p.essai_utilise;
$$;

commit;
