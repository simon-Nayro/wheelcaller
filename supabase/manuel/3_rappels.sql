-- Lance la fonction « rappels » toutes les heures. Remplacer A_REMPLIR par le secret RAPPELS_SECRET
-- (dans l'onglet SQL uniquement, jamais dans ce fichier : le dépôt est public).
create extension if not exists pg_cron;
create extension if not exists pg_net;
select vault.create_secret('A_REMPLIR', 'rappels_secret');
select cron.schedule('wc-rappels', '5 * * * *', $$
  select net.http_post(
    url := 'https://wpcvyylroslglcexlffp.supabase.co/functions/v1/rappels',
    headers := jsonb_build_object('x-rappels',
      (select decrypted_secret from vault.decrypted_secrets where name = 'rappels_secret')));
$$);
