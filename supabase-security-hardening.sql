-- Torneo La Gambeta: hardening del rol administrativo en Supabase
-- Ejecutar desde Supabase Dashboard > SQL Editor con una cuenta propietaria.
-- Los usuarios Auth nuevos no reciben permisos administrativos por registrarse.
-- Los perfiles/roles se gestionan desde Dashboard o backend confiable (service_role).
REVOKE INSERT, UPDATE, DELETE ON TABLE public.profiles FROM anon, authenticated;
SELECT grantee, privilege_type FROM information_schema.role_table_grants
WHERE table_schema='public' AND table_name='profiles'
AND grantee IN ('anon','authenticated') ORDER BY grantee, privilege_type;
-- No otorgar role=owner/admin desde el cliente. Gestionar roles desde Supabase Dashboard.
