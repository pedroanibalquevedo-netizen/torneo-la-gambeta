-- TORNEO LA GAMBETA
-- Directorio general de árbitros: compartido por todos los campeonatos.

create table if not exists public.referees (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  photo_data text not null,
  created_at timestamptz not null default now()
);

alter table public.referees enable row level security;

grant select on public.referees to anon, authenticated;
grant insert, update, delete on public.referees to authenticated;

drop policy if exists public_read_referees on public.referees;
create policy public_read_referees
on public.referees
for select
to anon, authenticated
using (true);

drop policy if exists admin_manage_referees on public.referees;
create policy admin_manage_referees
on public.referees
for all
to authenticated
using (
  exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role in ('owner', 'admin')
      and p.is_active is distinct from false
  )
)
with check (
  exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role in ('owner', 'admin')
      and p.is_active is distinct from false
  )
);
