-- Torneo La Gambeta: tablas de goleadores y Fair Play
create table if not exists public.scorers (
 id uuid primary key,
 tournament_id uuid not null references public.tournaments(id) on delete cascade,
 team_id uuid not null references public.teams(id) on delete cascade,
 player_name text not null,
 goals integer not null default 0 check (goals >= 0),
 photo_data text,
 created_at timestamptz not null default now()
);
create table if not exists public.fair_play (
 id uuid primary key,
 tournament_id uuid not null references public.tournaments(id) on delete cascade,
 team_id uuid not null references public.teams(id) on delete cascade,
 yellow_cards integer not null default 0 check (yellow_cards >= 0),
 red_cards integer not null default 0 check (red_cards >= 0),
 created_at timestamptz not null default now()
);
create index if not exists scorers_tournament_idx on public.scorers(tournament_id);
create index if not exists fair_play_tournament_idx on public.fair_play(tournament_id);
alter table public.scorers enable row level security;
alter table public.fair_play enable row level security;
create policy "Public can read scorers" on public.scorers for select using (true);
create policy "Admins manage scorers" on public.scorers for all to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false))
with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false));
create policy "Public can read fair play" on public.fair_play for select using (true);
create policy "Admins manage fair play" on public.fair_play for all to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false))
with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','admin') and p.is_active is distinct from false));
