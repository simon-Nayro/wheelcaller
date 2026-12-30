-- DÉFINITIF : à lancer seulement quand la nouvelle version tourne et a été vérifiée.
alter table public.users drop column if exists pwd_hash;
delete from public.config where key = 'camera_api_key';
