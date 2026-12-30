-- Lance la fonction « rappels » toutes les heures. Sa clé est tirée au sort ici et reste dans le coffre : personne ne la voit.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'rappels_secret');

create function public.rappels_cle_ok(p_cle text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'rappels_secret' and decrypted_secret = p_cle);
$$;
revoke all on function public.rappels_cle_ok(text) from public, anon, authenticated;
grant execute on function public.rappels_cle_ok(text) to service_role;

select cron.schedule('wc-rappels', '5 * * * *', $$
  select net.http_post(
    url := 'https://wpcvyylroslglcexlffp.supabase.co/functions/v1/rappels',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-rappels',
      (select decrypted_secret from vault.decrypted_secrets where name = 'rappels_secret')));
$$);
