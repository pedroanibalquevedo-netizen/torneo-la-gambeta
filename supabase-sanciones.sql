create table if not exists public.disciplinary_sanctions (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  player_name text not null,
  reason text,
  total_dates integer not null check (total_dates between 1 and 30),
  served_dates integer not null default 0 check (served_dates >= 0 and served_dates <= total_dates),
  created_at timestamptz not null default now()
);

create index if not exists disciplinary_sanctions_tournament_idx
  on public.disciplinary_sanctions(tournament_id);
create index if not exists disciplinary_sanctions_team_idx
  on public.disciplinary_sanctions(team_id);

alter table public.disciplinary_sanctions enable row level security;

drop policy if exists "sanctions_read_for_tournament_members" on public.disciplinary_sanctions;
create policy "sanctions_read_for_tournament_members"
on public.disciplinary_sanctions for select to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_active is distinct from false
      and p.role in ('owner','admin')
  )
  or exists (
    select 1 from public.team_members tm
    where tm.user_id = auth.uid() and tm.team_id = disciplinary_sanctions.team_id
      and tm.role = 'delegate'
  )
);

drop policy if exists "sanctions_admin_insert" on public.disciplinary_sanctions;
create policy "sanctions_admin_insert"
on public.disciplinary_sanctions for insert to authenticated
with check (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_active is distinct from false
      and p.role in ('owner','admin')
  )
);

drop policy if exists "sanctions_admin_update" on public.disciplinary_sanctions;
create policy "sanctions_admin_update"
on public.disciplinary_sanctions for update to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_active is distinct from false
      and p.role in ('owner','admin')
  )
)
with check (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_active is distinct from false
      and p.role in ('owner','admin')
  )
);

drop policy if exists "sanctions_admin_delete" on public.disciplinary_sanctions;
create policy "sanctions_admin_delete"
on public.disciplinary_sanctions for delete to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_active is distinct from false
      and p.role in ('owner','admin')
  )
);
