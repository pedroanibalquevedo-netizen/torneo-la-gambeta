-- Torneo La Gambeta: configuración pública del predio (horarios y fotos).
-- Ejecutar una sola vez en Supabase > SQL Editor.
-- No modifica tablas, datos, autenticación ni permisos deportivos existentes.
create table if not exists public.marketing_settings (
 id text primary key check (id='main'),
 days_and_times text not null default 'A confirmar',
 venue_photo_urls text[] not null default '{}',
 updated_at timestamptz not null default now()
);
alter table public.marketing_settings enable row level security;
revoke all on table public.marketing_settings from public, anon, authenticated;
grant select on table public.marketing_settings to anon, authenticated;
grant insert, update on table public.marketing_settings to authenticated;
drop policy if exists "public_read_marketing_settings" on public.marketing_settings;
create policy "public_read_marketing_settings" on public.marketing_settings for select to anon, authenticated using (true);
drop policy if exists "admin_insert_marketing_settings" on public.marketing_settings;
create policy "admin_insert_marketing_settings" on public.marketing_settings for insert to authenticated with check (id='main' and exists (select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false));
drop policy if exists "admin_update_marketing_settings" on public.marketing_settings;
create policy "admin_update_marketing_settings" on public.marketing_settings for update to authenticated using (exists (select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false)) with check (id='main' and exists (select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false));
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types) values ('venue-photos','venue-photos',true,5242880,array['image/jpeg','image/png','image/webp']) on conflict (id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "public_read_venue_photos" on storage.objects;
create policy "public_read_venue_photos" on storage.objects for select to anon, authenticated using (bucket_id='venue-photos');
drop policy if exists "admin_upload_venue_photos" on storage.objects;
create policy "admin_upload_venue_photos" on storage.objects for insert to authenticated with check (bucket_id='venue-photos' and exists (select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false));
drop policy if exists "admin_update_venue_photos" on storage.objects;
create policy "admin_update_venue_photos" on storage.objects for update to authenticated using (bucket_id='venue-photos' and exists (select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false)) with check (bucket_id='venue-photos' and exists (select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false));
drop policy if exists "admin_delete_venue_photos" on storage.objects;
create policy "admin_delete_venue_photos" on storage.objects for delete to authenticated using (bucket_id='venue-photos' and exists (select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false));
