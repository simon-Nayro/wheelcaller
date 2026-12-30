-- Après avoir créé et confirmé ton compte sur la nouvelle version du site.
update public.profiles set is_admin = true, pack = 'vip'
where lower(email) = lower('REMPLACER_PAR_TON_EMAIL')
returning email, is_admin;
