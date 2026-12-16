-- La Gambeta v63: videos, galería pública, FAQ y premios editables.
update storage.buckets set file_size_limit=10485760 where id='venue-photos';
alter table public.marketing_settings
 add column if not exists venue_video_urls text[] not null default '{}',
 add column if not exists faq jsonb not null default '[]'::jsonb,
 add column if not exists prizes jsonb not null default '{"team":[],"individual":[]}'::jsonb;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('venue-videos','venue-videos',true,52428800,array['video/mp4','video/webm','video/quicktime'])
on conflict (id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "public_read_venue_videos" on storage.objects;
create policy "public_read_venue_videos" on storage.objects for select to anon, authenticated using (bucket_id='venue-videos');
drop policy if exists "admin_upload_venue_videos" on storage.objects;
create policy "admin_upload_venue_videos" on storage.objects for insert to authenticated with check (bucket_id='venue-videos' and exists (select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false));
drop policy if exists "admin_update_venue_videos" on storage.objects;
create policy "admin_update_venue_videos" on storage.objects for update to authenticated using (bucket_id='venue-videos' and exists (select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false)) with check (bucket_id='venue-videos' and exists (select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false));
drop policy if exists "admin_delete_venue_videos" on storage.objects;
create policy "admin_delete_venue_videos" on storage.objects for delete to authenticated using (bucket_id='venue-videos' and exists (select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false));
