-- Torneo La Gambeta: noticias con fotos y videos.
-- Ejecutar una sola vez en Supabase > SQL Editor.
-- Agrega únicamente la columna de publicaciones y el bucket de medios de noticias.
alter table public.marketing_settings
 add column if not exists news_posts jsonb not null default '[]'::jsonb;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('news-media','news-media',true,104857600,array['image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime'])
on conflict (id) do update
set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "public_read_news_media" on storage.objects;
create policy "public_read_news_media" on storage.objects for select to anon, authenticated using (bucket_id='news-media');

drop policy if exists "admin_upload_news_media" on storage.objects;
create policy "admin_upload_news_media" on storage.objects for insert to authenticated with check (
 bucket_id='news-media' and exists (
  select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false
 )
);

drop policy if exists "admin_update_news_media" on storage.objects;
create policy "admin_update_news_media" on storage.objects for update to authenticated using (
 bucket_id='news-media' and exists (
  select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false
 )
) with check (
 bucket_id='news-media' and exists (
  select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false
 )
);

drop policy if exists "admin_delete_news_media" on storage.objects;
create policy "admin_delete_news_media" on storage.objects for delete to authenticated using (
 bucket_id='news-media' and exists (
  select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false
 )
);
