-- Torneo La Gambeta: acceso público de consulta y edición exclusiva del organizador.
-- Ejecutar una sola vez en Supabase > SQL Editor.
-- No expone perfiles ni miembros; tampoco concede escritura a usuarios anónimos.

do $$
declare
  tbl text;
  pol record;
begin
  foreach tbl in array array[
    'tournaments','teams','players','matches','scorers',
    'fair_play','match_cards','disciplinary_sanctions'
  ] loop
    for pol in
      select policyname from pg_policies
      where schemaname='public' and tablename=tbl
    loop
      execute format('drop policy %I on public.%I', pol.policyname, tbl);
    end loop;
  end loop;
end $$;

alter table public.tournaments enable row level security;
alter table public.teams enable row level security;
alter table public.players enable row level security;
alter table public.matches enable row level security;
alter table public.scorers enable row level security;
alter table public.fair_play enable row level security;
alter table public.match_cards enable row level security;
alter table public.disciplinary_sanctions enable row level security;

revoke all on table public.tournaments, public.teams, public.players, public.matches,
  public.scorers, public.fair_play, public.match_cards, public.disciplinary_sanctions
  from public, anon, authenticated;

grant select on table public.tournaments, public.players, public.matches,
  public.scorers, public.fair_play, public.match_cards, public.disciplinary_sanctions
  to anon, authenticated;
grant select (id, tournament_id, name, logo_url, crest_url, contact_name, is_approved)
  on public.teams to anon, authenticated;
grant insert, update, delete on table public.tournaments, public.teams, public.players,
  public.matches, public.scorers, public.fair_play, public.match_cards,
  public.disciplinary_sanctions to authenticated;

create policy "public_read_tournaments" on public.tournaments
  for select to anon, authenticated using (true);
create policy "admin_manage_tournaments" on public.tournaments
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id=auth.uid()
    and p.role in ('owner','admin') and p.is_active is distinct from false))
  with check (exists (select 1 from public.profiles p where p.id=auth.uid()
    and p.role in ('owner','admin') and p.is_active is distinct from false));

create policy "public_read_teams" on public.teams
  for select to anon, authenticated using (true);
create policy "admin_manage_teams" on public.teams
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id=auth.uid()
    and p.role in ('owner','admin') and p.is_active is distinct from false))
  with check (exists (select 1 from public.profiles p where p.id=auth.uid()
    and p.role in ('owner','admin') and p.is_active is distinct from false));

create policy "public_read_players" on public.players
  for select to anon, authenticated using (true);
create policy "admin_manage_players" on public.players
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id=auth.uid()
    and p.role in ('owner','admin') and p.is_active is distinct from false))
  with check (exists (select 1 from public.profiles p where p.id=auth.uid()
    and p.role in ('owner','admin') and p.is_active is distinct from false));

create policy "public_read_matches" on public.matches
  for select to anon, authenticated using (true);
create policy "admin_manage_matches" on public.matches
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id=auth.uid()
    and p.role in ('owner','admin') and p.is_active is distinct from false))
  with check (exists (select 1 from public.profiles p where p.id=auth.uid()
    and p.role in ('owner','admin') and p.is_active is distinct from false));

create policy "public_read_scorers" on public.scorers
  for select to anon, authenticated using (true);
create policy "admin_manage_scorers" on public.scorers
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id=auth.uid()
    and p.role in ('owner','admin') and p.is_active is distinct from false))
  with check (exists (select 1 from public.profiles p where p.id=auth.uid()
    and p.role in ('owner','admin') and p.is_active is distinct from false));

create policy "public_read_fair_play" on public.fair_play
  for select to anon, authenticated using (true);
create policy "admin_manage_fair_play" on public.fair_play
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id=auth.uid()
    and p.role in ('owner','admin') and p.is_active is distinct from false))
  with check (exists (select 1 from public.profiles p where p.id=auth.uid()
    and p.role in ('owner','admin') and p.is_active is distinct from false));

create policy "public_read_match_cards" on public.match_cards
  for select to anon, authenticated using (true);
create policy "admin_manage_match_cards" on public.match_cards
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id=auth.uid()
    and p.role in ('owner','admin') and p.is_active is distinct from false))
  with check (exists (select 1 from public.profiles p where p.id=auth.uid()
    and p.role in ('owner','admin') and p.is_active is distinct from false));

create policy "public_read_disciplinary_sanctions" on public.disciplinary_sanctions
  for select to anon, authenticated using (true);
create policy "admin_manage_disciplinary_sanctions" on public.disciplinary_sanctions
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id=auth.uid()
    and p.role in ('owner','admin') and p.is_active is distinct from false))
  with check (exists (select 1 from public.profiles p where p.id=auth.uid()
    and p.role in ('owner','admin') and p.is_active is distinct from false));
