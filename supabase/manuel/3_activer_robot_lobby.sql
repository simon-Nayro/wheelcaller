-- À lancer une fois la fonction collect-spins déployée et son secret COLLECT_SECRET créé.
-- Remplacer le texte entre guillemets par la même valeur que COLLECT_SECRET.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select vault.create_secret('REMPLACER_PAR_COLLECT_SECRET', 'collect_secret');

select cron.schedule('robot-lobby', '* * * * *', $$
  select net.http_post(
    url := 'https://wpcvyylroslglcexlffp.supabase.co/functions/v1/collect-spins',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-collect-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'collect_secret')),
    timeout_milliseconds := 50000);
$$);

-- Le journal de pg_cron ne se vide pas tout seul.
select cron.schedule('robot-lobby-menage', '0 4 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '3 days'$$);

-- Arrêter le robot :   select cron.unschedule('robot-lobby');
-- État du robot :      select name, spins_count, last_ok_at, last_error from public.roulette_tables;
